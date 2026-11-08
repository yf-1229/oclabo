import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { Hono } from "hono";
import { getDb } from "../db/client";
import { groupMembers, user } from "../db/schema";
import { canAccessGroup, parseGroupId, visibleMemberIds } from "../groups";
import { requireUser } from "../middleware";
import type { App } from "../types";

export const memberRoutes = new Hono<App>();

memberRoutes.use("*", requireUser);

memberRoutes.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const groupId = parseGroupId(c.req.query("groupId"));
  if (groupId) {
    if (!(await canAccessGroup(db, c.get("user"), groupId))) {
      return c.json({ error: "forbidden" }, 403);
    }
    const rows = await db
      .select({ id: user.id, name: user.name, role: user.role })
      .from(groupMembers)
      .leftJoin(user, eq(user.id, groupMembers.userId))
      .where(
        and(
          eq(groupMembers.groupId, groupId),
          eq(user.status, "active"),
          ne(user.role, "guest"),
        ),
      )
      .orderBy(asc(user.name));
    return c.json({
      members: rows.map((row) => ({
        id: row.id,
        name: row.name ?? "不明",
        role: row.role ?? "member",
      })),
    });
  }
  const visible = await visibleMemberIds(db, c.get("user"));
  const filters = [eq(user.status, "active"), ne(user.role, "guest")];
  if (visible) filters.push(inArray(user.id, visible));
  const rows = await db
    .select({ id: user.id, name: user.name, role: user.role })
    .from(user)
    .where(and(...filters));
  return c.json({ members: rows });
});
