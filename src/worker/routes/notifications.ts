import { and, desc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { getDb } from "../db/client";
import { notifications } from "../db/schema";
import { requireUser } from "../middleware";
import { syncDueNotifications } from "../notify";
import type { App } from "../types";

function toApi(row: typeof notifications.$inferSelect) {
  return { ...row, payload: JSON.parse(row.payload) as Record<string, unknown> };
}

export const notificationRoutes = new Hono<App>();

notificationRoutes.use("*", requireUser);

notificationRoutes.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const userId = c.get("user").id;
  await syncDueNotifications(db, c.env, userId);

  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt))
    .limit(100);
  return c.json({
    notifications: rows.map(toApi),
    unread: rows.filter((row) => !row.readAt).length,
  });
});

notificationRoutes.post("/:id/read", async (c) => {
  const [updated] = await getDb(c.env.DB)
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.id, c.req.param("id")),
        eq(notifications.userId, c.get("user").id),
        isNull(notifications.readAt),
      ),
    )
    .returning({ id: notifications.id });
  return c.json({ ok: !!updated });
});

notificationRoutes.post("/read-all", async (c) => {
  await getDb(c.env.DB)
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, c.get("user").id), isNull(notifications.readAt)));
  return c.json({ ok: true });
});
