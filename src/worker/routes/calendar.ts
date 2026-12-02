import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { PRODUCT_NAME } from "../../shared/brand";
import {
  contentHash,
  desiredCalendarItems,
  ensureFeedToken,
  exchangeGoogleCode,
  feedTokenUser,
  googleCalendarConfigured,
  googleConsentUrl,
  rotateFeedToken,
  syncUserCalendar,
} from "../calendar";
import { getDb } from "../db/client";
import { calendarConnections } from "../db/schema";
import { renderIcsFeed } from "../ics";
import { requireUser } from "../middleware";
import type { App } from "../types";

/**
 * ICS フィード本体。URL のトークンだけで認証する (Google の定期取得にセッションはない)。
 * requireUser を付けないので calendarRoutes とは別に mount する。
 */
export const calendarFeedRoutes = new Hono<App>();

function etagMatches(header: string, etag: string): boolean {
  return header
    .split(",")
    .some((part) => part.trim().replace(/^W\//, "") === etag);
}

calendarFeedRoutes.get("/feed.ics", async (c) => {
  const db = getDb(c.env.DB);
  const userId = await feedTokenUser(db, c.req.query("token") ?? "");
  if (!userId) return c.json({ error: "not_found" }, 404);

  const items = await desiredCalendarItems(db, c.env, userId);
  const body = renderIcsFeed(items, { calendarName: `${PRODUCT_NAME} (タスクとイベント)` });
  const etag = `"${contentHash([body])}"`;
  if (etagMatches(c.req.header("if-none-match") ?? "", etag)) {
    return c.body(null, 304, { ETag: etag });
  }
  return c.body(body, 200, {
    "content-type": "text/calendar; charset=utf-8",
    ETag: etag,
  });
});

export const calendarRoutes = new Hono<App>();

calendarRoutes.use("*", requireUser);

function feedUrl(env: App["Bindings"], token: string): string {
  return `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/api/calendar/feed.ics?token=${encodeURIComponent(token)}`;
}

/** 連携タブが表示するフィード URL。初回はトークンを発行する。 */
calendarRoutes.get("/feed", async (c) => {
  const token = await ensureFeedToken(getDb(c.env.DB), c.get("user").id);
  return c.json({ url: feedUrl(c.env, token) });
});

/** トークン再生成。旧 URL は即座に 404 になる。 */
calendarRoutes.post("/feed", async (c) => {
  const token = await rotateFeedToken(getDb(c.env.DB), c.get("user").id);
  return c.json({ url: feedUrl(c.env, token) });
});

function integrationsUrl(env: App["Bindings"], outcome: "connected" | "error") {
  return `${env.BETTER_AUTH_URL}/home?tab=integrations&calendar=${outcome}`;
}

calendarRoutes.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const [row] = await db
    .select()
    .from(calendarConnections)
    .where(eq(calendarConnections.userId, c.get("user").id))
    .limit(1);
  return c.json({
    available: googleCalendarConfigured(c.env),
    connected: !!row,
    googleEmail: row?.googleEmail ?? null,
    syncedAt: row?.syncedAt ?? null,
  });
});

calendarRoutes.get("/connect", async (c) => {
  if (!googleCalendarConfigured(c.env)) return c.json({ error: "google_not_configured" }, 400);
  return c.redirect(googleConsentUrl(c.env), 302);
});

calendarRoutes.get("/callback", async (c) => {
  if (!googleCalendarConfigured(c.env)) return c.json({ error: "google_not_configured" }, 400);
  const code = c.req.query("code");
  if (c.req.query("error") || !code) {
    return c.redirect(integrationsUrl(c.env, "error"), 303);
  }
  const tokens = await exchangeGoogleCode(c.env, code);
  if (!tokens?.refreshToken) {
    return c.redirect(integrationsUrl(c.env, "error"), 303);
  }
  const userId = c.get("user").id;
  const now = new Date();
  await getDb(c.env.DB)
    .insert(calendarConnections)
    .values({
      userId,
      googleEmail: tokens.email,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: calendarConnections.userId,
      set: {
        googleEmail: tokens.email,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: tokens.expiresAt,
        updatedAt: now,
      },
    });
  return c.redirect(integrationsUrl(c.env, "connected"), 303);
});

calendarRoutes.post("/sync", async (c) => {
  const userId = c.get("user").id;
  const db = getDb(c.env.DB);
  const [row] = await db
    .select()
    .from(calendarConnections)
    .where(eq(calendarConnections.userId, userId))
    .limit(1);
  if (!row) return c.json({ error: "calendar_not_connected" }, 400);

  const result = await syncUserCalendar(c.env, userId);
  if (result.failed) return c.json({ error: "calendar_sync_failed" }, 502);
  const [after] = await db
    .select()
    .from(calendarConnections)
    .where(eq(calendarConnections.userId, userId))
    .limit(1);
  return c.json({
    connected: true,
    googleEmail: after?.googleEmail ?? row.googleEmail,
    syncedAt: after?.syncedAt ?? null,
    inserted: result.inserted,
    updated: result.updated,
    removed: result.removed,
  });
});

calendarRoutes.delete("/", async (c) => {
  const db = getDb(c.env.DB);
  await db
    .delete(calendarConnections)
    .where(eq(calendarConnections.userId, c.get("user").id));
  return c.json({ connected: false, googleEmail: null, syncedAt: null });
});
