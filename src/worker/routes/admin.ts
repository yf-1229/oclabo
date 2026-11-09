import { eq, inArray, notLike } from "drizzle-orm";
import { Hono } from "hono";
import { DEFAULT_ROLE_PERMISSIONS, diffPermissions } from "../../shared/permissions";
import { DELETED_USER_EMAIL_SUFFIX } from "../../shared/domain";
import { recordAudit } from "../audit";
import { getDb } from "../db/client";
import { rolePermissions, groupMembers, user as users } from "../db/schema";
import { requireOwner, requireUser } from "../middleware";
import { roleOverrides } from "../permissions";
import { broadcast } from "../realtime";
import type { App } from "../types";
import { permissionMatrixInput, userRoleInput } from "../validation";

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
    .set({
      status: "active",
      // 承認前の guest は member に昇格させる。共有プレビュー guest は active のまま。
      ...(target.role === "guest" && target.status === "pending" ? { role: "member" } : {}),
      updatedAt: new Date(),
    })
    .where(eq(users.id, id))
    .returning(userColumns);

  await recordAudit(db, c.get("user").id, "approve", "user", id, {
    status: target.status,
    role: target.role,
  }, { status: updated!.status, role: updated!.role });
  await broadcast(c.env, { entity: "user", id, action: "update" });
  return c.json({ user: updated });
});

adminRoutes.patch("/users/:id/role", async (c) => {
  const parsed = userRoleInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }

  const db = getDb(c.env.DB);
  const id = c.req.param("id");
  const [target] = await db
    .select({ role: users.role })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  if (!target) return c.json({ error: "not_found" }, 404);
  if (target.role === "owner" || target.role === "guest") {
    return c.json({ error: "cannot_change_role" }, 400);
  }

  const [updated] = await db
    .update(users)
    .set({ role: parsed.data.role, updatedAt: new Date() })
    .where(eq(users.id, id))
    .returning(userColumns);
  // グループ内のロール表記もアカウントに統一する (owner/facilitator → facilitator)
  await getDb(c.env.DB)
    .update(groupMembers)
    .set({ role: parsed.data.role === "facilitator" ? "facilitator" : "member" })
    .where(eq(groupMembers.userId, id));
  await recordAudit(db, c.get("user").id, "role", "user", id, {
    role: target.role,
  }, { role: updated!.role });
  await broadcast(c.env, { entity: "permission", id: "global", action: "update" });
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

  const [updated] = await db
    .update(users)
    .set({ status: "suspended", updatedAt: new Date() })
    .where(eq(users.id, id))
    .returning(userColumns);

  await recordAudit(db, c.get("user").id, "suspend", "user", id, {
    status: target.status,
  }, { status: updated!.status });
  await broadcast(c.env, { entity: "user", id, action: "update" });
  return c.json({ user: updated });
});

adminRoutes.get("/permissions", async (c) => {
  const db = getDb(c.env.DB);
  const overrides = await roleOverrides(db);
  return c.json({
    facilitator: overrides.facilitator ?? DEFAULT_ROLE_PERMISSIONS.facilitator,
    member: overrides.member ?? DEFAULT_ROLE_PERMISSIONS.member,
  });
});

adminRoutes.put("/permissions", async (c) => {
  const parsed = permissionMatrixInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  const roles = ["facilitator", "member"] as const;
  // group.permission はロール設定で扱わない（グループ facilitator が常に持つ）。
  if (roles.some((role) => parsed.data[role].includes("group.permission"))) {
    return c.json({ error: "invalid_body" }, 400);
  }
  const db = getDb(c.env.DB);
  // 初期値と違う行だけ保存する。差分が無いロールは行を残さず既定値にフォールバックする。
  const before = await roleOverrides(db);
  const inserts = roles.flatMap((role) => {
    const diffs = diffPermissions(DEFAULT_ROLE_PERMISSIONS[role], parsed.data[role]);
    if (diffs.length === 0) return [];
    return [db.insert(rolePermissions).values(diffs.map((row) => ({ role, ...row })))];
  });
  await db.batch([
    db.delete(rolePermissions).where(inArray(rolePermissions.role, [...roles])),
    ...inserts,
  ]);
  await recordAudit(db, c.get("user").id, "update", "permission", "global", {
    facilitator: before.facilitator ?? DEFAULT_ROLE_PERMISSIONS.facilitator,
    member: before.member ?? DEFAULT_ROLE_PERMISSIONS.member,
  }, parsed.data);
  await broadcast(c.env, { entity: "permission", id: "global", action: "update" });
  return c.json({ ok: true });
});
