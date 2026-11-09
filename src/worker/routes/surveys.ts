import { and, desc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { recordAudit, currentRow } from "../audit";
import { getDb } from "../db/client";
import { surveys } from "../db/schema";
import { canAccessGroup, parseGroupId } from "../groups";
import { requireUser } from "../middleware";
import { can } from "../permissions";
import { uploadRateLimited } from "../ratelimit";
import { broadcast } from "../realtime";
import type { App } from "../types";
import { parseSurveyCsv } from "../../shared/csv";
import { MAX_SURVEY_BYTES, MAX_SURVEY_TITLE_CHARS } from "../../shared/limits";

export const surveyRoutes = new Hono<App>();

surveyRoutes.use("*", requireUser);

function serialize(row: typeof surveys.$inferSelect) {
  return {
    id: row.id,
    title: row.title,
    fileName: row.fileName,
    columns: JSON.parse(row.columns) as string[],
    rowCount: row.rowCount,
    groupId: row.groupId,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    deletedAt: row.deletedAt?.toISOString() ?? null,
  };
}

async function groupCondition(
  db: ReturnType<typeof getDb>,
  user: App["Variables"]["user"],
  groupId: string | null,
) {
  if (groupId) {
    if (!(await canAccessGroup(db, user, groupId))) return null;
    return eq(surveys.groupId, groupId);
  }
  return undefined;
}

surveyRoutes.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const groupId = parseGroupId(c.req.query("groupId"));
  const group = await groupCondition(db, c.get("user"), groupId);
  if (group === null) return c.json({ error: "forbidden" }, 403);

  const rows = await db
    .select()
    .from(surveys)
    .where(group ? and(group, isNull(surveys.deletedAt)) : isNull(surveys.deletedAt))
    .orderBy(desc(surveys.createdAt));
  return c.json({ surveys: rows.map(serialize) });
});

surveyRoutes.post("/", async (c) => {
  if (await uploadRateLimited(c)) return c.json({ error: "rate_limited" }, 429);
  const declared = Number(c.req.header("content-length") ?? 0);
  if (declared > MAX_SURVEY_BYTES + 1024 * 1024) return c.json({ error: "file_too_large" }, 413);
  const form = await c.req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return c.json({ error: "file_required" }, 400);
  if (file.size > MAX_SURVEY_BYTES) return c.json({ error: "file_too_large" }, 413);
  if (!/\.csv$/i.test(file.name)) return c.json({ error: "unsupported_file_type" }, 400);

  const groupId = parseGroupId(form?.get("groupId"));
  if (!groupId) return c.json({ error: "group_required" }, 400);
  const db = getDb(c.env.DB);
  if (!(await can(db, c.get("user"), groupId, "survey.import"))) {
    return c.json({ error: "forbidden" }, 403);
  }

  const text = new TextDecoder().decode(await file.arrayBuffer());
  const parsed = parseSurveyCsv(text);
  if (!parsed) return c.json({ error: "invalid_csv" }, 400);

  const title = String(form?.get("title") ?? file.name.replace(/\.csv$/i, ""))
    .trim()
    .slice(0, MAX_SURVEY_TITLE_CHARS);

  const id = crypto.randomUUID();
  const r2Key = `surveys/${id}.csv`;
  await c.env.FILES.put(r2Key, text, {
    httpMetadata: { contentType: "text/csv; charset=utf-8" },
  });
  const [created] = await db
    .insert(surveys)
    .values({
      id,
      title: title || file.name,
      fileName: file.name,
      rowCount: parsed.rows.length,
      columns: JSON.stringify(parsed.columns),
      r2Key,
      groupId,
      createdBy: c.get("user").id,
      createdAt: new Date(),
    })
    .returning();

  await recordAudit(db, c.get("user").id, "create", "survey", id, null, {
    title: created!.title,
    fileName: created!.fileName,
    groupId,
  });
  await broadcast(c.env, { entity: "survey", id, action: "create" });
  return c.json({ survey: serialize(created!) }, 201);
});

surveyRoutes.get("/:id", async (c) => {
  const db = getDb(c.env.DB);
  const id = c.req.param("id");
  const [row] = await db
    .select()
    .from(surveys)
    .where(and(eq(surveys.id, id), isNull(surveys.deletedAt)))
    .limit(1);
  if (!row) return c.json({ error: "not_found" }, 404);
  if (!(await canAccessGroup(db, c.get("user"), row.groupId))) {
    return c.json({ error: "forbidden" }, 403);
  }

  const object = await c.env.FILES.get(row.r2Key);
  if (!object) return c.json({ error: "csv_missing" }, 410);
  return c.json({ survey: serialize(row), csv: await object.text() });
});

surveyRoutes.delete("/:id", async (c) => {
  const db = getDb(c.env.DB);
  const id = c.req.param("id");
  const [row] = await db
    .select()
    .from(surveys)
    .where(and(eq(surveys.id, id), isNull(surveys.deletedAt)))
    .limit(1);
  if (!row) return c.json({ error: "not_found" }, 404);
  if (!(await can(db, c.get("user"), row.groupId, "survey.delete"))) {
    return c.json({ error: "forbidden" }, 403);
  }

  const before = await currentRow(db, "survey", id);
  const [deleted] = await db
    .update(surveys)
    .set({ deletedAt: new Date() })
    .where(and(eq(surveys.id, id), isNull(surveys.deletedAt)))
    .returning({ id: surveys.id });
  if (!deleted) return c.json({ error: "not_found" }, 404);

  await recordAudit(db, c.get("user").id, "delete", "survey", id, before, null);
  await broadcast(c.env, { entity: "survey", id, action: "delete" });
  return c.body(null, 204);
});
