import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { getDb } from "../db/client";
import { user as users } from "../db/schema";
import { requireOwner, requireUser } from "../middleware";
import type { App } from "../types";
import { userRoleInput } from "../validation";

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
  const rows = await getDb(c.env.DB).select(userColumns).from(users);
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
  return c.json({ user: updated });
});

adminRoutes.post("/users/:id/suspend", async (c) => {
  const id = c.req.param("id");
  if (id === c.get("user").id) return c.json({ error: "cannot_suspend_self" }, 400);

  const [updated] = await getDb(c.env.DB)
    .update(users)
    .set({ status: "suspended", updatedAt: new Date() })
    .where(eq(users.id, id))
    .returning(userColumns);

  if (!updated) return c.json({ error: "not_found" }, 404);
  return c.json({ user: updated });
});
