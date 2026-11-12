import { eq } from "drizzle-orm";
import { Hono } from "hono";
import {
  exchangeGoogleCode,
  googleCalendarConfigured,
  googleConsentUrl,
  syncUserCalendar,
} from "../calendar";
import { getDb } from "../db/client";
import { calendarConnections } from "../db/schema";
import { requireUser } from "../middleware";
import type { App } from "../types";

export const calendarRoutes = new Hono<App>();

calendarRoutes.use("*", requireUser);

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
