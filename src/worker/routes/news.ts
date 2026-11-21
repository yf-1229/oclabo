import { and, desc, eq, isNull, ne } from "drizzle-orm";
import { Hono } from "hono";
import { getDb } from "../db/client";
import { news, notifications, organizationMembers, user } from "../db/schema";
import { scrubUserId, visibleUserIdSet } from "../groups";
import { requireUser } from "../middleware";
import type { MembershipContext } from "../orgs";
import { can } from "../permissions";
import { pushToUser, pushTitle } from "../push";
import { broadcast } from "../realtime";
import type { App } from "../types";
import { newsInput, newsPatch } from "../validation";

export const newsRoutes = new Hono<App>();

newsRoutes.use("*", requireUser);

/** お知らせは組織ごとに分ける。owner は全組織のものを横断して見られる。 */
function orgScope(current: App["Variables"]["user"], membership: MembershipContext | null) {
  if (current.role === "owner" && !membership) return undefined;
  if (!membership) return eq(news.orgId, "");
  return eq(news.orgId, membership.orgId);
}

newsRoutes.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const scope = orgScope(c.get("user"), c.get("membership"));
  const rows = await db
    .select()
    .from(news)
    .where(scope ? and(isNull(news.deletedAt), scope) : isNull(news.deletedAt))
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
      orgId: c.get("membership")?.orgId ?? null,
      ...parsed.data,
      createdBy: c.get("user").id,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  if (!created) return c.json({ error: "internal_error" }, 500);

  try {
    // 通知は同じ組織のメンバーだけに送る。
    const orgId = c.get("membership")?.orgId;
    const recipients = orgId
      ? await db
          .select({ id: user.id })
          .from(organizationMembers)
          .innerJoin(user, eq(user.id, organizationMembers.userId))
          .where(
            and(
              eq(organizationMembers.orgId, orgId),
              eq(organizationMembers.status, "active"),
              eq(user.status, "active"),
              ne(user.id, c.get("user").id),
            ),
          )
      : [];
    if (recipients.length > 0) {
      const payload = JSON.stringify({ newsId: created.id, title: created.title });
      const createdAt = new Date();
      const rows = recipients.map((recipient) => ({
        id: crypto.randomUUID(),
        userId: recipient.id,
        type: "news_posted",
        payload,
        createdAt,
      }));
      // D1 allows 100 bound parameters per statement; 5 columns x 20 rows = 100.
      for (let start = 0; start < rows.length; start += 20) {
        await db.insert(notifications).values(rows.slice(start, start + 20));
      }
      await broadcast(c.env, { entity: "notification", id: "news", action: "create" });
      const message = {
        type: "news_posted",
        title: pushTitle("news_posted"),
        body: created.title,
        url: "/home",
      };
      for (const recipient of recipients) {
        await pushToUser(db, c.env, recipient.id, message);
      }
    }
  } catch {
    // 通知失敗で投稿を失敗させない
  }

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
  const scope = orgScope(c.get("user"), c.get("membership"));
  const [updated] = await db
    .update(news)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(
      scope
        ? and(eq(news.id, c.req.param("id")), isNull(news.deletedAt), scope)
        : and(eq(news.id, c.req.param("id")), isNull(news.deletedAt)),
    )
    .returning();
  if (!updated) return c.json({ error: "not_found" }, 404);
  await broadcast(c.env, { entity: "news", id: updated.id, action: "update" });
  const visible = await visibleUserIdSet(db, c.get("user"));
  return c.json({ news: { ...updated, createdBy: scrubUserId(updated.createdBy, visible) } });
});

newsRoutes.delete("/:id", async (c) => {
  const db = getDb(c.env.DB);
  if (!(await can(db, c.get("user"), null, "news.delete"))) {
    return c.json({ error: "forbidden" }, 403);
  }
  const scope = orgScope(c.get("user"), c.get("membership"));
  const [deleted] = await db
    .update(news)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      scope
        ? and(eq(news.id, c.req.param("id")), isNull(news.deletedAt), scope)
        : and(eq(news.id, c.req.param("id")), isNull(news.deletedAt)),
    )
    .returning({ id: news.id });
  if (!deleted) return c.json({ error: "not_found" }, 404);
  await broadcast(c.env, { entity: "news", id: deleted.id, action: "delete" });
  return c.body(null, 204);
});
