import { desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { tallyEnabled } from "../features";
import { getDb } from "../db/client";
import { tallyConnections, tallySnapshots } from "../db/schema";
import { requireUser } from "../middleware";
import type { App } from "../types";
import { MAX_IMPORT_BYTES } from "../../shared/limits";

export const tallyRoutes = new Hono<App>();

// 機能フラグが無効のときは Tally 連携全体を封鎖する。
tallyRoutes.use("*", async (c, next) => {
  if (!tallyEnabled(c.env)) return c.notFound();
  await next();
});

tallyRoutes.use("*", requireUser);

async function getConnection(env: App["Bindings"], userId: string) {
  const db = getDb(env.DB);
  const [row] = await db
    .select()
    .from(tallyConnections)
    .where(eq(tallyConnections.userId, userId))
    .limit(1);
  return row ?? null;
}

async function latest(env: App["Bindings"], userId: string) {
  const db = getDb(env.DB);
  const [row] = await db
    .select()
    .from(tallySnapshots)
    .where(eq(tallySnapshots.userId, userId))
    .orderBy(desc(tallySnapshots.fetchedAt))
    .limit(1);
  if (!row) return null;
  try {
    return { id: row.id, formId: row.formId, fetchedAt: row.fetchedAt, payload: JSON.parse(row.payload) };
  } catch {
    return { id: row.id, formId: row.formId, fetchedAt: row.fetchedAt, payload: null };
  }
}

tallyRoutes.get("/", async (c) => {
  const userId = c.get("user").id;
  const connection = await getConnection(c.env, userId);
  return c.json({
    configured: !!connection,
    formId: connection?.formId ?? null,
    snapshot: await latest(c.env, userId),
  });
});

tallyRoutes.post("/settings", async (c) => {
  const userId = c.get("user").id;
  const body = await c.req.json().catch(() => null);
  const apiKey = (body as { apiKey?: unknown } | null)?.apiKey;
  const formId = (body as { formId?: unknown } | null)?.formId;
  if (typeof formId !== "string" || !formId.trim()) {
    return c.json({ error: "invalid_request" }, 400);
  }
  if (typeof apiKey !== "string" && apiKey !== undefined) {
    return c.json({ error: "invalid_request" }, 400);
  }

  const db = getDb(c.env.DB);
  const existing = await getConnection(c.env, userId);
  const nextApiKey = typeof apiKey === "string" && apiKey.trim() ? apiKey.trim() : existing?.apiKey;
  if (!nextApiKey) return c.json({ error: "invalid_request" }, 400);

  const now = new Date();
  await db
    .insert(tallyConnections)
    .values({
      userId,
      apiKey: nextApiKey,
      formId: formId.trim(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: tallyConnections.userId,
      set: { apiKey: nextApiKey, formId: formId.trim(), updatedAt: now },
    });

  return c.json({ configured: true, formId: formId.trim() });
});

tallyRoutes.delete("/settings", async (c) => {
  const userId = c.get("user").id;
  const db = getDb(c.env.DB);
  await db.delete(tallyConnections).where(eq(tallyConnections.userId, userId));
  await db.delete(tallySnapshots).where(eq(tallySnapshots.userId, userId));
  return c.json({ configured: false, formId: null, snapshot: null });
});

tallyRoutes.post("/refresh", async (c) => {
  const userId = c.get("user").id;
  const connection = await getConnection(c.env, userId);
  const { apiKey, formId } = connection ?? {};
  if (!apiKey || !formId) {
    return c.json({ error: "tally_not_configured" }, 400);
  }

  const res = await fetch(
    `https://api.tally.so/forms/${encodeURIComponent(formId)}/submissions?limit=100`,
    { headers: { authorization: `Bearer ${apiKey}` } },
  );
  if (!res.ok) {
    console.error(JSON.stringify({ event: "tally_fetch_failed", status: res.status }));
    return c.json({ error: "tally_fetch_failed" }, 502);
  }

  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > MAX_IMPORT_BYTES) {
    console.error(JSON.stringify({ event: "tally_response_too_large", declared }));
    return c.json({ error: "tally_response_too_large" }, 502);
  }
  const payload = await res.text();
  if (payload.length > MAX_IMPORT_BYTES) {
    console.error(JSON.stringify({ event: "tally_response_too_large", length: payload.length }));
    return c.json({ error: "tally_response_too_large" }, 502);
  }
  const fetchedAt = new Date();
  await getDb(c.env.DB).insert(tallySnapshots).values({
    id: crypto.randomUUID(),
    userId,
    formId,
    fetchedAt,
    payload,
  });

  let parsedPayload: unknown = null;
  try {
    parsedPayload = JSON.parse(payload);
  } catch {
    return c.json({ error: "invalid_tally_response" }, 502);
  }
  return c.json({
    configured: true,
    formId,
    snapshot: { formId, fetchedAt, payload: parsedPayload },
  });
});
