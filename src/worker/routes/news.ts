import { and, desc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { getDb } from "../db/client";
import { news } from "../db/schema";
import { scrubUserId, visibleUserIdSet } from "../groups";
import { requireUser } from "../middleware";
import { can } from "../permissions";
import type { App } from "../types";
import { newsInput, newsPatch } from "../validation";

export const newsRoutes = new Hono<App>();

newsRoutes.use("*", requireUser);

newsRoutes.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const rows = await db
    .select()
    .from(news)
    .where(isNull(news.deletedAt))
    .orderBy(desc(news.createdAt))
    .limit(100);
  const visible = await visibleUserIdSet(db, c.get("user"));
  return c.json({
    news: rows.map((row) => ({ ...row, createdBy: scrubUserId(row.createdBy, visible) })),
  });
});

newsRoutes.post("/", async (c) => {
  const parsed = newsInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }
  const db = getDb(c.env.DB);
  if (!(await can(db, c.get("user"), null, "news.create"))) {
    return c.json({ error: "forbidden" }, 403);
  }
  const now = new Date();
  const [created] = await db
    .insert(news)
    .values({
      id: crypto.randomUUID(),
      ...parsed.data,
      createdBy: c.get("user").id,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  return c.json({ news: created }, 201);
});

newsRoutes.patch("/:id", async (c) => {
  const parsed = newsPatch.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }
  const db = getDb(c.env.DB);
  if (!(await can(db, c.get("user"), null, "news.edit"))) {
    return c.json({ error: "forbidden" }, 403);
  }
  const [updated] = await db
    .update(news)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(and(eq(news.id, c.req.param("id")), isNull(news.deletedAt)))
    .returning();
  if (!updated) return c.json({ error: "not_found" }, 404);
  const visible = await visibleUserIdSet(db, c.get("user"));
  return c.json({ news: { ...updated, createdBy: scrubUserId(updated.createdBy, visible) } });
});

newsRoutes.delete("/:id", async (c) => {
  const db = getDb(c.env.DB);
  if (!(await can(db, c.get("user"), null, "news.delete"))) {
    return c.json({ error: "forbidden" }, 403);
  }
  const [deleted] = await db
    .update(news)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(news.id, c.req.param("id")), isNull(news.deletedAt)))
    .returning({ id: news.id });
  if (!deleted) return c.json({ error: "not_found" }, 404);
  return c.body(null, 204);
});
