import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { getDb } from "../db/client";
import { groupMembers, user } from "../db/schema";
import {
  assigneeSelectors,
  canAccessGroup,
  organizationMemberDisplay,
  parseGroupId,
  visibleMemberIds,
} from "../groups";
import { requireUser } from "../middleware";
import { includesOwner, membershipRolesFor } from "../orgs";
import type { App } from "../types";

export const memberRoutes = new Hono<App>();

memberRoutes.use("*", requireUser);

/**
 * 担当者やメンバー選択の候補一覧。
 * groupId を渡すとそのグループのメンバー、無ければ自分の組織のメンバーを返す。
 * owner アカウントは owner 自身が見るとき以外は含めない。
 */
memberRoutes.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const me = c.get("user");
  const groupId = parseGroupId(c.req.query("groupId"));

  if (groupId) {
    if (!(await canAccessGroup(db, me, groupId))) {
      return c.json({ error: "forbidden" }, 403);
    }
    const rows = await db
      .select({ id: user.id, name: user.name, userRole: user.role })
      .from(groupMembers)
      .innerJoin(user, eq(user.id, groupMembers.userId))
      .where(and(eq(groupMembers.groupId, groupId), eq(user.status, "active")))
      .orderBy(asc(user.name));
    const visible = await visibleMemberIds(db, me);
    const visibleSet = visible ? new Set(visible) : null;
    const visibleRows = rows
      .filter((row) => includesOwner(me) || row.userRole !== "owner")
      .filter((row) => !visibleSet || visibleSet.has(row.id));
    const roles = await membershipRolesFor(db, visibleRows.map((row) => row.id));
    return c.json({
      members: visibleRows.map((row) => {
        const role = roles.get(row.id);
        return {
          id: row.id,
          name: row.name,
          role: row.userRole === "owner" ? "オーナー" : (role?.roleName ?? "メンバー"),
          selectors: assigneeSelectors(row.userRole, role?.isAdmin),
        };
      }),
    });
  }

  const membership = c.get("membership");
  if (!membership) return c.json({ members: [] });
  const members = await organizationMemberDisplay(db, membership.orgId, me);
  return c.json({ members });
});
