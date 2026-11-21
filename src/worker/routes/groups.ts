import { and, asc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { recordAudit } from "../audit";
import { getDb } from "../db/client";
import {
  groupMemberLevels,
  groupMembers,
  groups,
  organizationMembers,
  taskAssignees,
  tasks,
  user,
} from "../db/schema";
import { assignedGroupIds, groupInOrg, orgGroupIds, seesAllGroups } from "../groups";
import { requireUser } from "../middleware";
import { activeMembership, includesOwner, membershipRolesFor } from "../orgs";
import { can, canManageGroup } from "../permissions";
import { broadcast } from "../realtime";
import type { App } from "../types";
import { groupInput, groupMemberInput, memberLevelInput } from "../validation";

export const groupRoutes = new Hono<App>();

groupRoutes.use("*", requireUser);

type Group = typeof groups.$inferSelect;

function toGroup(row: Group) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    position: row.position,
    isPublic: row.isPublic,
  };
}

/** 自分の組織のグループだけを返す。owner は全組織。 */
export async function visibleGroups(env: App["Bindings"], current: App["Variables"]["user"]) {
  const db = getDb(env.DB);
  const all = await db.select().from(groups).orderBy(asc(groups.position), asc(groups.createdAt));
  const scoped = await orgGroupIds(db, current);
  const inOrg =
    scoped === null
      ? all
      : all.filter((group) => group.orgId !== null && scoped.includes(group.id));
  if (await seesAllGroups(db, current)) return inOrg;
  const ids = new Set(await assignedGroupIds(db, current.id));
  // 全員に公開のグループは未所属でも見せる
  return inOrg.filter((group) => ids.has(group.id) || group.isPublic);
}

groupRoutes.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const rows = await visibleGroups(c.env, c.get("user"));
  const counts = await db
    .select({ groupId: groupMembers.groupId, userId: groupMembers.userId })
    .from(groupMembers);
  const byGroup = new Map<string, number>();
  for (const row of counts) byGroup.set(row.groupId, (byGroup.get(row.groupId) ?? 0) + 1);
  return c.json({ groups: rows.map((row) => ({ ...toGroup(row), memberCount: byGroup.get(row.id) ?? 0 })) });
});

groupRoutes.get("/:id", async (c) => {
  const db = getDb(c.env.DB);
  const me = c.get("user");
  const id = c.req.param("id");
  const [group] = await db.select().from(groups).where(eq(groups.id, id)).limit(1);
  if (!group) return c.json({ error: "not_found" }, 404);
  if (!(await groupInOrg(db, me, id))) return c.json({ error: "not_found" }, 404);

  if (!(await seesAllGroups(db, me)) && !group.isPublic) {
    const ids = await assignedGroupIds(db, me.id);
    if (!ids.includes(id)) return c.json({ error: "forbidden" }, 403);
  }

  const rows = await db
    .select({ userId: groupMembers.userId, name: user.name, email: user.email, userRole: user.role })
    .from(groupMembers)
    .innerJoin(user, eq(user.id, groupMembers.userId))
    .where(eq(groupMembers.groupId, id))
    .orderBy(asc(user.name));
  const visible = rows.filter((row) => includesOwner(me) || row.userRole !== "owner");
  const roles = await membershipRolesFor(db, visible.map((row) => row.userId));

  return c.json({
    group: toGroup(group),
    members: visible.map((row) => ({
      userId: row.userId,
      name: row.name ?? "不明",
      email: row.email ?? "",
      role:
        row.userRole === "owner"
          ? "オーナー"
          : (roles.get(row.userId)?.roleName ?? "メンバー"),
    })),
  });
});

groupRoutes.post("/", async (c) => {
  const me = c.get("user");
  const db = getDb(c.env.DB);
  if (!(await can(db, me, null, "group.permission"))) return c.json({ error: "forbidden" }, 403);

  const parsed = groupInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }
  const now = new Date();
  const [created] = await db
    .insert(groups)
    .values({
      id: crypto.randomUUID(),
      orgId: c.get("membership")?.orgId ?? null,
      name: parsed.data.name,
      description: parsed.data.description,
      position: Date.now(),
      isPublic: parsed.data.isPublic ?? false,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  await recordAudit(db, me.id, "create", "group", created!.id, null, toGroup(created!));
  await broadcast(c.env, { entity: "group", id: created!.id, action: "create" });
  return c.json({ group: toGroup(created!) }, 201);
});

groupRoutes.patch("/:id", async (c) => {
  const me = c.get("user");
  const db = getDb(c.env.DB);
  if (!(await can(db, me, null, "group.permission"))) return c.json({ error: "forbidden" }, 403);

  const parsed = groupInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }
  const [before] = await db
    .select({ name: groups.name, description: groups.description, isPublic: groups.isPublic })
    .from(groups)
    .where(eq(groups.id, c.req.param("id")))
    .limit(1);
  if (!before) return c.json({ error: "not_found" }, 404);
  const [updated] = await db
    .update(groups)
    .set({
      name: parsed.data.name,
      description: parsed.data.description,
      ...(parsed.data.isPublic === undefined ? {} : { isPublic: parsed.data.isPublic }),
      updatedAt: new Date(),
    })
    .where(eq(groups.id, c.req.param("id")))
    .returning();
  if (!updated) return c.json({ error: "not_found" }, 404);
  await recordAudit(db, me.id, "update", "group", updated.id, before, toGroup(updated));
  await broadcast(c.env, { entity: "group", id: updated.id, action: "update" });
  return c.json({ group: toGroup(updated) });
});

groupRoutes.delete("/:id", async (c) => {
  const me = c.get("user");
  const db = getDb(c.env.DB);
  if (!(await can(db, me, null, "group.permission"))) return c.json({ error: "forbidden" }, 403);

  const id = c.req.param("id");
  const [before] = await db
    .select({ name: groups.name, description: groups.description, isPublic: groups.isPublic })
    .from(groups)
    .where(eq(groups.id, id))
    .limit(1);
  if (!before) return c.json({ error: "not_found" }, 404);
  const [deleted] = await db.delete(groups).where(eq(groups.id, id)).returning({ id: groups.id });
  if (!deleted) return c.json({ error: "not_found" }, 404);
  await recordAudit(db, me.id, "delete", "group", id, before, null);
  await broadcast(c.env, { entity: "group", id, action: "delete" });
  return c.body(null, 204);
});

groupRoutes.post("/:id/members", async (c) => {
  const me = c.get("user");
  const db = getDb(c.env.DB);
  if (!(await can(db, me, null, "group.permission"))) return c.json({ error: "forbidden" }, 403);

  const parsed = groupMemberInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }
  const groupId = c.req.param("id");
  const [group] = await db.select({ id: groups.id }).from(groups).where(eq(groups.id, groupId)).limit(1);
  if (!group) return c.json({ error: "not_found" }, 404);
  const [member] = await db
    .select({ id: user.id, role: user.role, status: user.status, emailVerified: user.emailVerified })
    .from(user)
    .where(eq(user.id, parsed.data.userId))
    .limit(1);
  if (!member || member.status !== "active" || !member.emailVerified) {
    return c.json({ error: "invalid_user" }, 400);
  }
  // 同じ組織のメンバーだけを追加できる (owner は全組織を見られる)。
  if (me.role !== "owner") {
    const membership = await activeMembership(db, me.id);
    const [target] = membership
      ? await db
          .select({ orgId: organizationMembers.orgId, status: organizationMembers.status })
          .from(organizationMembers)
          .where(eq(organizationMembers.userId, parsed.data.userId))
          .limit(1)
      : [];
    if (!membership || !target || target.orgId !== membership.orgId || target.status !== "active") {
      return c.json({ error: "invalid_user" }, 400);
    }
  }

  await db
    .insert(groupMembers)
    .values({ groupId, userId: parsed.data.userId })
    .onConflictDoUpdate({
      target: [groupMembers.groupId, groupMembers.userId],
      set: { userId: parsed.data.userId },
    });
  await recordAudit(db, me.id, "create", "groupMember", `${groupId}:${parsed.data.userId}`, null, {
    groupId,
    userId: parsed.data.userId,
  });
  await broadcast(c.env, { entity: "permission", id: groupId, action: "update" });
  return c.json({ ok: true });
});

groupRoutes.delete("/:id/members/:userId", async (c) => {
  const me = c.get("user");
  const db = getDb(c.env.DB);
  if (!(await can(db, me, null, "group.permission"))) return c.json({ error: "forbidden" }, 403);

  const groupId = c.req.param("id");
  const userId = c.req.param("userId");
  const [before] = await db
    .select({ level: groupMemberLevels.level })
    .from(groupMembers)
    .leftJoin(
      groupMemberLevels,
      and(
        eq(groupMemberLevels.groupId, groupId),
        eq(groupMemberLevels.userId, userId),
      ),
    )
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
    .limit(1);
  if (!before) return c.json({ error: "not_found" }, 404);
  const groupTaskIds = db.select({ id: tasks.id }).from(tasks).where(eq(tasks.groupId, groupId));
  await db.batch([
    db.delete(groupMembers).where(
      and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)),
    ),
    db.delete(groupMemberLevels).where(
      and(eq(groupMemberLevels.groupId, groupId), eq(groupMemberLevels.userId, userId)),
    ),
    db.delete(taskAssignees).where(
      and(eq(taskAssignees.userId, userId), inArray(taskAssignees.taskId, groupTaskIds)),
    ),
  ]);
  await recordAudit(db, me.id, "delete", "groupMember", `${groupId}:${userId}`, {
    groupId,
    userId,
    level: before.level,
  }, null);
  await broadcast(c.env, { entity: "permission", id: groupId, action: "update" });
  return c.body(null, 204);
});

groupRoutes.get("/:id/permissions", async (c) => {
  const db = getDb(c.env.DB);
  const me = c.get("user");
  const groupId = c.req.param("id");
  if (!(await canManageGroup(db, me, groupId))) return c.json({ error: "forbidden" }, 403);
  const rows = await db
    .select({ userId: groupMembers.userId, name: user.name, email: user.email, userRole: user.role })
    .from(groupMembers)
    .innerJoin(user, eq(user.id, groupMembers.userId))
    .where(eq(groupMembers.groupId, groupId))
    .orderBy(asc(user.name));
  const visible = rows.filter((row) => includesOwner(me) || row.userRole !== "owner");
  const roles = await membershipRolesFor(db, visible.map((row) => row.userId));
  const levels = await db.select().from(groupMemberLevels).where(eq(groupMemberLevels.groupId, groupId));
  const levelByUser = new Map(levels.map((row) => [row.userId, row.level]));
  return c.json({
    members: visible.map((row) => ({
      userId: row.userId,
      name: row.name ?? "不明",
      email: row.email ?? "",
      role: row.userRole === "owner" ? "オーナー" : (roles.get(row.userId)?.roleName ?? "メンバー"),
      isAdmin: !!roles.get(row.userId)?.isAdmin,
      level: levelByUser.get(row.userId) ?? "edit",
      editable: row.userId !== me.id,
    })),
  });
});

groupRoutes.put("/:id/members/:userId/level", async (c) => {
  const parsed = memberLevelInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  const db = getDb(c.env.DB);
  const groupId = c.req.param("id");
  const userId = c.req.param("userId");
  const actor = c.get("user");
  if (!(await canManageGroup(db, actor, groupId))) return c.json({ error: "forbidden" }, 403);
  if (userId === actor.id) return c.json({ error: "cannot_change_self" }, 400);
  const [target] = await db
    .select({ userId: groupMembers.userId })
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
    .limit(1);
  if (!target) return c.json({ error: "not_found" }, 404);
  const [before] = await db
    .select({ level: groupMemberLevels.level })
    .from(groupMemberLevels)
    .where(and(eq(groupMemberLevels.groupId, groupId), eq(groupMemberLevels.userId, userId)))
    .limit(1);
  await db
    .insert(groupMemberLevels)
    .values({ groupId, userId, level: parsed.data.level })
    .onConflictDoUpdate({
      target: [groupMemberLevels.groupId, groupMemberLevels.userId],
      set: { level: parsed.data.level },
    });
  await recordAudit(db, actor.id, "update", "groupMember", `${groupId}:${userId}`, {
    groupId,
    userId,
    level: before?.level ?? "edit",
  }, { groupId, userId, level: parsed.data.level });
  await broadcast(c.env, { entity: "permission", id: groupId, action: "update" });
  return c.json({ ok: true });
});
