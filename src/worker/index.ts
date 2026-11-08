import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { getAuth, signInGuest } from "./auth";
import { getDb } from "./db/client";
import { user } from "./db/schema";
import { requireSession, requireUser } from "./middleware";
import { securityHeaders, verifyOrigin } from "./security";
import { adminRoutes } from "./routes/admin";
import { decisionRoutes } from "./routes/decisions";
import { eventRoutes } from "./routes/events";
import { exportRoutes } from "./routes/export";
import { fileRoutes } from "./routes/files";
import { goWithMeRoutes } from "./routes/go-with-me";
import { groupRoutes } from "./routes/groups";
import { historyRoutes } from "./routes/history";
import { labelRoutes } from "./routes/labels";
import { logRoutes } from "./routes/logs";
import { memberRoutes } from "./routes/members";
import { newsRoutes } from "./routes/news";
import { notificationRoutes } from "./routes/notifications";
import { permissionRoutes } from "./routes/permissions";
import { tallyRoutes } from "./routes/tally";
import { taskRoutes } from "./routes/tasks";
import type { App } from "./types";
import { meSettingsInput } from "./validation";

export { TeamRoom } from "./room";

const app = new Hono<App>();

app.use("/api/*", securityHeaders, verifyOrigin);

app.get("/api/health", (c) => c.json({ ok: true }));

app.post("/api/auth/guest", async (c) => {
  const key = `guest:${c.req.header("cf-connecting-ip") ?? "unknown"}`;
  const { success } = await c.env.GUEST_RATE_LIMIT.limit({ key });
  if (!success) return c.json({ error: "rate_limited" }, 429);
  return signInGuest(c.env);
});

app.on(["GET", "POST"], "/api/auth/*", (c) => getAuth(c.env).handler(c.req.raw));

app.get("/api/me", requireSession, (c) => c.json({ user: c.get("user") }));

app.patch("/api/me", requireUser, async (c) => {
  const parsed = meSettingsInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  const [updated] = await getDb(c.env.DB)
    .update(user)
    .set({ aiEnabled: parsed.data.aiEnabled, updatedAt: new Date() })
    .where(eq(user.id, c.get("user").id))
    .returning();
  return c.json({ user: updated });
});

app.get("/api/ws", requireUser, async (c) => {
  if (c.req.header("upgrade") !== "websocket") {
    return c.json({ error: "upgrade_required" }, 426);
  }
  const origin = c.req.header("origin");
  if (origin) {
    const allowed = new Set<string>();
    try {
      allowed.add(new URL(c.req.url).host);
      allowed.add(new URL(c.env.BETTER_AUTH_URL).host);
    } catch {
      // ignore malformed URLs
    }
    try {
      if (!allowed.has(new URL(origin).host)) return c.json({ error: "invalid_origin" }, 403);
    } catch {
      return c.json({ error: "invalid_origin" }, 403);
    }
  }
  const room = c.env.TEAM_ROOM.get(c.env.TEAM_ROOM.idFromName("team"));
  return room.fetch(c.req.raw);
});

app.route("/api/tasks", taskRoutes);
app.route("/api/decisions", decisionRoutes);
app.route("/api/events", eventRoutes);
app.route("/api/logs", logRoutes);
app.route("/api/files", fileRoutes);
app.route("/api/go-with-me", goWithMeRoutes);
app.route("/api/history", historyRoutes);
app.route("/api/notifications", notificationRoutes);
app.route("/api/tally", tallyRoutes);
app.route("/api/export", exportRoutes);
app.route("/api/members", memberRoutes);
app.route("/api/groups", groupRoutes);
app.route("/api/permissions", permissionRoutes);
app.route("/api/news", newsRoutes);
app.route("/api/labels", labelRoutes);
app.route("/api/admin", adminRoutes);

app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));

app.onError((err, c) => {
  console.error(JSON.stringify({ message: err.message, stack: err.stack }));
  return c.json({ error: "internal" }, 500);
});

export default app;
