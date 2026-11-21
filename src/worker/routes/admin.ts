import { eq, notLike } from "drizzle-orm";
import { Hono } from "hono";
import { DELETED_USER_EMAIL_SUFFIX } from "../../shared/domain";
import { recordAudit } from "../audit";
import { getDb } from "../db/client";
import { session, user as users } from "../db/schema";
import { requireOwner, requireUser } from "../middleware";
import { broadcast } from "../realtime";
import type { App } from "../types";

/**
 * アカウント全体の管理 (オーナー専用)。組織内のメンバー承認・役職は
 * /api/orgs 側で扱う。ここに残すのはアカウントの停止・再開だけ。
 */
export const adminRoutes = new Hono<App>();

adminRoutes.use("*", requireUser, requireOwner);

const userColumns = {
  id: users.id,
  email: users.email,
  name: users.name,
  role: users.role,
  status: users.status,
  emailVerified: users.emailVerified,
  createdAt: users.createdAt,
};

adminRoutes.get("/users", async (c) => {
  const rows = await getDb(c.env.DB)
    .select(userColumns)
    .from(users)
    // 退会済み (匿名化された) ユーザーは管理対象から外す
    .where(notLike(users.email, `%${DELETED_USER_EMAIL_SUFFIX}`));
  return c.json({ users: rows });
});

adminRoutes.post("/users/:id/approve", async (c) => {
  const db = getDb(c.env.DB);
  const id = c.req.param("id");

  const [target] = await db
    .select({ emailVerified: users.emailVerified, role: users.role, status: users.status })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);

  if (!target) return c.json({ error: "not_found" }, 404);
  if (!target.emailVerified) return c.json({ error: "email_not_verified" }, 400);

  const [updated] = await db
    .update(users)
    .set({ status: "active", updatedAt: new Date() })
    .where(eq(users.id, id))
    .returning(userColumns);

  await recordAudit(db, c.get("user").id, "approve", "user", id, {
    status: target.status,
  }, { status: updated!.status });
  await broadcast(c.env, { entity: "user", id, action: "update" });
  return c.json({ user: updated });
});

adminRoutes.post("/users/:id/suspend", async (c) => {
  const id = c.req.param("id");
  if (id === c.get("user").id) return c.json({ error: "cannot_suspend_self" }, 400);

  const db = getDb(c.env.DB);
  const [target] = await db
    .select({ status: users.status, role: users.role })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  if (!target) return c.json({ error: "not_found" }, 404);
  if (target.role === "owner") return c.json({ error: "cannot_suspend_owner" }, 400);

  const [updated] = await db
    .update(users)
    .set({ status: "suspended", updatedAt: new Date() })
    .where(eq(users.id, id))
    .returning(userColumns);
  // 停止したら即座にログアウトさせる。
  await db.delete(session).where(eq(session.userId, id));

  await recordAudit(db, c.get("user").id, "suspend", "user", id, {
    status: target.status,
  }, { status: updated!.status });
  await broadcast(c.env, { entity: "user", id, action: "update" });
  return c.json({ user: updated });
});
