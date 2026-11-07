import { and, desc, eq, gte, isNull, like, lte, or, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { getDb } from "../db/client";
import { messages, minutes, events } from "../db/schema";
import { parseLineHistory } from "../logs/line";
import { requireUser } from "../middleware";
import { broadcast } from "../realtime";
import type { App } from "../types";
import { minuteInput, minutePatch } from "../validation";

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const MAX_MINUTE_BYTES = 1024 * 1024;

export const logRoutes = new Hono<App>();

logRoutes.use("*", requireUser);

async function sha256Hex(data: ArrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function dateFilter(from: string | undefined, to: string | undefined, column: typeof messages.sentAt) {
  const filters: SQL[] = [];
  if (from) filters.push(gte(column, from));
  if (to) filters.push(lte(column, `${to}T99`));
  return filters;
}

async function eventExists(db: ReturnType<typeof getDb>, eventId: string | null) {
  if (!eventId) return true;
  const [row] = await db
    .select({ id: events.id })
    .from(events)
    .where(and(eq(events.id, eventId), isNull(events.deletedAt)))
    .limit(1);
  return !!row;
}

logRoutes.get("/messages", async (c) => {
  const from = c.req.query("from");
  const to = c.req.query("to");
  const sender = c.req.query("sender");
  const q = c.req.query("q");
  const limit = Math.min(Number(c.req.query("limit") ?? 200) || 200, 500);

  const filters = dateFilter(from, to, messages.sentAt);
  if (sender) filters.push(eq(messages.senderName, sender));
  if (q) {
    const pattern = `%${q}%`;
    const search = or(like(messages.body, pattern), like(messages.senderName, pattern));
    if (search) filters.push(search);
  }

  const rows = await getDb(c.env.DB)
    .select()
    .from(messages)
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(messages.sentAt))
    .limit(limit);
  return c.json({ messages: rows });
});

logRoutes.get("/messages/senders", async (c) => {
  const rows = await getDb(c.env.DB)
    .selectDistinct({ senderName: messages.senderName })
    .from(messages)
    .orderBy(messages.senderName);
  return c.json({ senders: rows.map((row) => row.senderName) });
});

logRoutes.post("/messages/import", async (c) => {
  const declared = Number(c.req.header("content-length") ?? 0);
  if (declared > MAX_IMPORT_BYTES + 1024 * 1024) return c.json({ error: "file_too_large" }, 413);
  const form = await c.req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return c.json({ error: "file_required" }, 400);
  if (file.size > MAX_IMPORT_BYTES) return c.json({ error: "file_too_large" }, 413);

  const raw = await file.arrayBuffer();
  const hash = await sha256Hex(raw);
  const db = getDb(c.env.DB);

  const [duplicate] = await db
    .select({ id: messages.id })
    .from(messages)
    .where(eq(messages.sourceHash, hash))
    .limit(1);
  if (duplicate) return c.json({ error: "duplicate_file", hash }, 409);

  const text = new TextDecoder().decode(raw);
  const parsed = parseLineHistory(text);
  if (parsed.length === 0) return c.json({ error: "no_messages_found" }, 400);

  const conversationId =
    (file.name || "line")
      .replace(/\.[^.]+$/, "")
      .trim()
      .slice(0, 100) || hash.slice(0, 12);
  const sourceFileKey = `line/${hash}.txt`;
  await c.env.FILES.put(sourceFileKey, raw, {
    httpMetadata: { contentType: "text/plain; charset=utf-8" },
  });

  const now = new Date();
  const rows = parsed.map((message) => ({
    id: crypto.randomUUID(),
    conversationId,
    senderName: message.senderName.slice(0, 100),
    body: message.body.slice(0, 20000),
    sentAt: message.sentAt,
    sourceFileKey,
    sourceHash: hash,
    importedBy: c.get("user").id,
    createdAt: now,
  }));

  try {
    // D1 allows 100 bound parameters per statement; each message binds 10 columns.
    for (let index = 0; index < rows.length; index += 9) {
      await db.insert(messages).values(rows.slice(index, index + 9));
    }
  } catch (error) {
    await db.delete(messages).where(eq(messages.sourceHash, hash));
    await c.env.FILES.delete(sourceFileKey);
    throw error;
  }

  await broadcast(c.env, { entity: "message", id: hash, action: "create" });
  return c.json({ imported: rows.length, conversationId, hash }, 201);
});

logRoutes.get("/minutes", async (c) => {
  const q = c.req.query("q");
  const eventId = c.req.query("eventId");
  const from = c.req.query("from");
  const to = c.req.query("to");

  const filters: SQL[] = [isNull(minutes.deletedAt)];
  if (eventId) filters.push(eq(minutes.eventId, eventId));
  if (from) filters.push(gte(minutes.heldAt, from));
  if (to) filters.push(lte(minutes.heldAt, to));
  if (q) {
    const pattern = `%${q}%`;
    const search = or(like(minutes.title, pattern), like(minutes.bodyMarkdown, pattern));
    if (search) filters.push(search);
  }

  const rows = await getDb(c.env.DB)
    .select()
    .from(minutes)
    .where(and(...filters))
    .orderBy(desc(minutes.heldAt));
  return c.json({ minutes: rows });
});

logRoutes.post("/minutes", async (c) => {
  const contentType = c.req.header("content-type") ?? "";
  const db = getDb(c.env.DB);
  const now = new Date();

  if (contentType.includes("multipart/form-data")) {
    const declared = Number(c.req.header("content-length") ?? 0);
    if (declared > MAX_MINUTE_BYTES + 1024 * 1024) return c.json({ error: "file_too_large" }, 413);
    const form = await c.req.formData().catch(() => null);
    if (!form) return c.json({ error: "invalid_body" }, 400);
    const file = form.get("file");
    if (!(file instanceof File)) return c.json({ error: "file_required" }, 400);
    if (file.size > MAX_MINUTE_BYTES) return c.json({ error: "file_too_large" }, 413);
    if (!/\.(md|txt|markdown)$/i.test(file.name)) {
      return c.json({ error: "unsupported_file_type" }, 400);
    }

    const bodyMarkdown = await file.text();
    const parsed = minuteInput.safeParse({
      title: form.get("title") ?? file.name.replace(/\.[^.]+$/, ""),
      heldAt: form.get("heldAt") ?? now.toISOString().slice(0, 10),
      eventId: form.get("eventId") || null,
      bodyMarkdown,
    });
    if (!parsed.success) {
      return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
    }
    if (!(await eventExists(db, parsed.data.eventId))) return c.json({ error: "invalid_event" }, 400);

    const sourceFileKey = `minutes/${crypto.randomUUID()}.md`;
    await c.env.FILES.put(sourceFileKey, bodyMarkdown, {
      httpMetadata: { contentType: "text/markdown; charset=utf-8" },
    });
    const [created] = await db
      .insert(minutes)
      .values({
        id: crypto.randomUUID(),
        ...parsed.data,
        sourceFileKey,
        createdBy: c.get("user").id,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    await broadcast(c.env, { entity: "minute", id: created!.id, action: "create" });
    return c.json({ minute: created }, 201);
  }

  const parsed = minuteInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }
  if (!(await eventExists(db, parsed.data.eventId))) return c.json({ error: "invalid_event" }, 400);
  const [created] = await db
    .insert(minutes)
    .values({
      id: crypto.randomUUID(),
      ...parsed.data,
      createdBy: c.get("user").id,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  await broadcast(c.env, { entity: "minute", id: created!.id, action: "create" });
  return c.json({ minute: created }, 201);
});

logRoutes.patch("/minutes/:id", async (c) => {
  const parsed = minutePatch.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }
  const db = getDb(c.env.DB);
  const id = c.req.param("id");
  if (!(await eventExists(db, parsed.data.eventId ?? null))) {
    return c.json({ error: "invalid_event" }, 400);
  }
  const [updated] = await db
    .update(minutes)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(and(eq(minutes.id, id), isNull(minutes.deletedAt)))
    .returning();
  if (!updated) return c.json({ error: "not_found" }, 404);
  await broadcast(c.env, { entity: "minute", id, action: "update" });
  return c.json({ minute: updated });
});

logRoutes.delete("/minutes/:id", async (c) => {
  const id = c.req.param("id");
  const [deleted] = await getDb(c.env.DB)
    .update(minutes)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(minutes.id, id), isNull(minutes.deletedAt)))
    .returning({ id: minutes.id });
  if (!deleted) return c.json({ error: "not_found" }, 404);
  await broadcast(c.env, { entity: "minute", id, action: "delete" });
  return c.body(null, 204);
});
