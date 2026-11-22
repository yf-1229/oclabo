import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { getDb } from "../db/client";
import {
  groupMembers,
  organizationMembers,
  organizationRoles,
  user,
} from "../db/schema";
import { canAccessGroup, parseGroupId } from "../groups";
import { requireUser } from "../middleware";
import type { App } from "../types";

export const memberRoutes = new Hono<App>();

memberRoutes.use("*", requireUser);

type MemberRow = {
  id: string;
  name: string;
  accountRole: string;
  isAdmin: boolean | null;
};

function toMember(row: MemberRow) {
  return {
    id: row.id,
    name: row.name,
    role:
      row.accountRole === "owner" ? ("owner" as const) : row.isAdmin ? ("admin" as const) : ("member" as const),
  };
}

memberRoutes.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const me = c.get("user");
  const groupId = parseGroupId(c.req.query("groupId"));

  if (groupId) {
    if (!(await canAccessGroup(db, me, groupId))) {
      return c.json({ error: "forbidden" }, 403);
    }
    const rows = await db
      .select({
        id: user.id,
        name: user.name,
        accountRole: user.role,
        isAdmin: organizationRoles.isAdmin,
      })
      .from(groupMembers)
      .innerJoin(user, eq(user.id, groupMembers.userId))
      .innerJoin(
        organizationMembers,
        and(
          eq(organizationMembers.userId, user.id),
          eq(organizationMembers.status, "active"),
          me.orgId ? eq(organizationMembers.orgId, me.orgId) : undefined,
        ),
      )
      .leftJoin(organizationRoles, eq(organizationRoles.id, organizationMembers.roleId))
      .where(and(eq(groupMembers.groupId, groupId), eq(user.status, "active")))
      .orderBy(asc(user.name));
    const visible = me.role === "owner" ? rows : rows.filter((row) => row.accountRole !== "owner");
    return c.json({ members: visible.map(toMember) });
  }

  if (!me.orgId) return c.json({ members: [] });
  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      accountRole: user.role,
      isAdmin: organizationRoles.isAdmin,
    })
    .from(user)
    .innerJoin(
      organizationMembers,
      and(
        eq(organizationMembers.userId, user.id),
        eq(organizationMembers.status, "active"),
        eq(organizationMembers.orgId, me.orgId),
      ),
    )
    .leftJoin(organizationRoles, eq(organizationRoles.id, organizationMembers.roleId))
    .orderBy(asc(user.name));
  const visible = me.role === "owner" ? rows : rows.filter((row) => row.accountRole !== "owner");
  return c.json({ members: visible.map(toMember) });
});
