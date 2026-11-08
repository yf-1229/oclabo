import { desc } from "drizzle-orm";
import { Hono } from "hono";
import { getDb } from "../db/client";
import { tallySnapshots } from "../db/schema";
import { requireOwner, requireUser } from "../middleware";
import type { App } from "../types";
import { MAX_IMPORT_BYTES } from "../../shared/limits";

export const tallyRoutes = new Hono<App>();

tallyRoutes.use("*", requireUser, requireOwner);

async function latest(env: App["Bindings"]) {
  const db = getDb(env.DB);
  const [row] = await db
    .select()
    .from(tallySnapshots)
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
  return c.json({
    configured: !!(c.env.TALLY_API_KEY && c.env.TALLY_FORM_ID),
    snapshot: await latest(c.env),
  });
});

tallyRoutes.post("/refresh", async (c) => {
  const formId = c.env.TALLY_FORM_ID;
  if (!c.env.TALLY_API_KEY || !formId) {
    return c.json({ error: "tally_not_configured" }, 503);
  }

  const res = await fetch(
    `https://api.tally.so/forms/${encodeURIComponent(formId)}/submissions?limit=100`,
    { headers: { authorization: `Bearer ${c.env.TALLY_API_KEY}` } },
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
  await getDb(c.env.DB).insert(tallySnapshots).values({
    id: crypto.randomUUID(),
    formId,
    fetchedAt: new Date(),
    payload,
  });

  let parsedPayload: unknown = null;
  try {
    parsedPayload = JSON.parse(payload);
  } catch {
    return c.json({ error: "invalid_tally_response" }, 502);
  }
  return c.json({ configured: true, snapshot: { formId, fetchedAt: new Date(), payload: parsedPayload } });
});
