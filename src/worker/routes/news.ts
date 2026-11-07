import { and, desc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { getDb } from "../db/client";
import { news } from "../db/schema";
import { requireStaff, requireUser } from "../middleware";
import type { App } from "../types";
import { newsInput, newsPatch } from "../validation";

export const newsRoutes = new Hono<App>();

newsRoutes.use("*", requireUser);

newsRoutes.get("/", async (c) => {
  const rows = await getDb(c.env.DB)
    .select()
    .from(news)
    .where(isNull(news.deletedAt))
    .orderBy(desc(news.createdAt))
    .limit(100);
  return c.json({ news: rows });
});

newsRoutes.post("/", requireStaff, async (c) => {
  const parsed = newsInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }
  const now = new Date();
  const [created] = await getDb(c.env.DB)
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

newsRoutes.patch("/:id", requireStaff, async (c) => {
  const parsed = newsPatch.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }
  const [updated] = await getDb(c.env.DB)
    .update(news)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(and(eq(news.id, c.req.param("id")), isNull(news.deletedAt)))
    .returning();
  if (!updated) return c.json({ error: "not_found" }, 404);
  return c.json({ news: updated });
});

newsRoutes.delete("/:id", requireStaff, async (c) => {
  const [deleted] = await getDb(c.env.DB)
    .update(news)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(news.id, c.req.param("id")), isNull(news.deletedAt)))
    .returning({ id: news.id });
  if (!deleted) return c.json({ error: "not_found" }, 404);
  return c.body(null, 204);
});
