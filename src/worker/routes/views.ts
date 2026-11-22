import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import type { SavedView } from "../../shared/views";
import { EMPTY_BOARD_FILTER, type BoardFilter } from "../../shared/views";
import { recordAudit } from "../audit";
import { getDb } from "../db/client";
import { savedViews } from "../db/schema";
import { canAccessGroup, parseGroupId } from "../groups";
import { requireUser } from "../middleware";
import { broadcast } from "../realtime";
import type { App } from "../types";
import { boardFilterInput, savedViewInput } from "../validation";

export const viewRoutes = new Hono<App>();

viewRoutes.use("*", requireUser);

const MAX_VIEWS = 30;

type Row = typeof savedViews.$inferSelect;

function toSavedView(row: Row): SavedView {
  let config: BoardFilter = EMPTY_BOARD_FILTER;
  try {
    const parsed = boardFilterInput.safeParse(JSON.parse(row.config));
    if (parsed.success) config = parsed.data;
  } catch {
    // 壊れた設定は空のフィルタとして扱う
  }
  return {
    id: row.id,
    groupId: row.groupId,
    name: row.name,
    config,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

viewRoutes.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const current = c.get("user");
  const groupId = parseGroupId(c.req.query("groupId"));
  if (!groupId) return c.json({ error: "group_required" }, 400);
  if (!(await canAccessGroup(db, current, groupId))) {
    return c.json({ error: "forbidden" }, 403);
  }
  const rows = await db
    .select()
    .from(savedViews)
    .where(and(eq(savedViews.userId, current.id), eq(savedViews.groupId, groupId)))
    .orderBy(asc(savedViews.createdAt));
  return c.json({ views: rows.map(toSavedView) });
});

viewRoutes.post("/", async (c) => {
  const parsed = savedViewInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }
  const db = getDb(c.env.DB);
  const current = c.get("user");
  if (!(await canAccessGroup(db, current, parsed.data.groupId))) {
    return c.json({ error: "forbidden" }, 403);
  }
  const existing = await db
    .select({ id: savedViews.id, name: savedViews.name })
    .from(savedViews)
    .where(and(eq(savedViews.userId, current.id), eq(savedViews.groupId, parsed.data.groupId)));
  if (existing.some((row) => row.name === parsed.data.name)) {
    return c.json({ error: "duplicate_name" }, 409);
  }
  if (existing.length >= MAX_VIEWS) return c.json({ error: "too_many_views" }, 400);

  const now = new Date();
  const [created] = await db
    .insert(savedViews)
    .values({
      id: crypto.randomUUID(),
      userId: current.id,
      groupId: parsed.data.groupId,
      name: parsed.data.name,
      config: JSON.stringify(parsed.data.config),
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  if (!created) return c.json({ error: "internal_error" }, 500);

  await recordAudit(db, current.id, "create", "savedView", created.id, null, created);
  await broadcast(c.env, { entity: "savedView", id: created.id, action: "create" });
  return c.json({ view: toSavedView(created) }, 201);
});

viewRoutes.delete("/:id", async (c) => {
  const db = getDb(c.env.DB);
  const current = c.get("user");
  const id = c.req.param("id");
  const [before] = await db
    .select()
    .from(savedViews)
    .where(and(eq(savedViews.id, id), eq(savedViews.userId, current.id)))
    .limit(1);
  if (!before) return c.json({ error: "not_found" }, 404);

  await db.delete(savedViews).where(eq(savedViews.id, id));
  await recordAudit(db, current.id, "delete", "savedView", id, before, null);
  await broadcast(c.env, { entity: "savedView", id, action: "delete" });
  return c.body(null, 204);
});
