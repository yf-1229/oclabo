import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { recordAudit } from "../audit";
import { getDb } from "../db/client";
import {
  groupMemberLevels,
  groupMembers,
  groups,
  news,
  organizationMembers,
  organizationRoles,
  organizations,
  user,
} from "../db/schema";
import { requireUser, requireVerified } from "../middleware";
import { notify } from "../notify";
import {
  activeMembership,
  createOrganization,
  currentMembership,
  generalRoleOf,
  isLastActiveAdmin,
  isPreviewGuest,
  listOrganizationMembers,
  myOrganizationSummary,
  parseRolePermissions,
  serializeRolePermissions,
} from "../orgs";
import { can } from "../permissions";
import { broadcast } from "../realtime";
import type { App } from "../types";
import {
  orgCreateInput,
  orgJoinInput,
  orgMemberRoleInput,
  orgPatchInput,
  orgRoleInput,
} from "../validation";
import type { OrganizationRole } from "../../shared/orgs";
import { extractInviteCode, generateInviteCode, joinMembershipStatus } from "../../shared/orgs";
import type { PermissionKey } from "../../shared/permissions";

export const orgRoutes = new Hono<App>();

type Db = ReturnType<typeof getDb>;

function toRole(row: typeof organizationRoles.$inferSelect): OrganizationRole {
  return {
    id: row.id,
    orgId: row.orgId,
    name: row.name,
    permissions: parseRolePermissions(row.permissions),
    position: row.position,
    isAdmin: row.isAdmin,
  };
}

orgRoutes.get("/me", requireVerified, async (c) => {
  const db = getDb(c.env.DB);
  return c.json({ org: await myOrganizationSummary(db, c.get("user").id) });
});

/**
 * 招待リンクの下見。コードを持つ人にだけ、参加先のグループ名を返す。
 * 参加画面で「「◯◯」に参加します」と出して、不安なく押せるようにするため。
 */
orgRoutes.get("/invite/:code", requireVerified, async (c) => {
  const code = extractInviteCode(c.req.param("code"));
  if (!code) return c.json({ error: "invalid_code" }, 400);
  const db = getDb(c.env.DB);
  const [org] = await db
    .select({ name: organizations.name, inviteApproval: organizations.inviteApproval })
    .from(organizations)
    .where(eq(organizations.inviteCode, code))
    .limit(1);
  if (!org) return c.json({ error: "invalid_code" }, 404);
  return c.json({ orgName: org.name, autoApproved: org.inviteApproval === "auto" });
});

orgRoutes.post("/", requireVerified, async (c) => {
  const parsed = orgCreateInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);

  const db = getDb(c.env.DB);
  const me = c.get("user");
  // 共有プレビュー用のアカウントは組織を作れない (デモ専用)。
  if (isPreviewGuest(c.env, me.email)) return c.json({ error: "preview_guest" }, 403);
  // v1 は 1 ユーザー 1 組織。owner も同じ扱い (運営用の全社ビューは履歴から辿る)。
  if (await currentMembership(db, me.id)) return c.json({ error: "already_joined" }, 409);

  const { orgId, inviteCode } = await createOrganization(db, {
    userId: me.id,
    name: parsed.data.name,
    description: parsed.data.description ?? null,
  });

  // アカウント状態を active にそろえる (承認は組織単位になったため)。
  if (me.status !== "active") {
    await db.update(user).set({ status: "active", updatedAt: new Date() }).where(eq(user.id, me.id));
  }

  await recordAudit(db, me.id, "create", "organization", orgId, null, {
    name: parsed.data.name,
    description: parsed.data.description ?? null,
  });
  await broadcast(c.env, { entity: "organization", id: orgId, action: "create" });
  return c.json({ org: await myOrganizationSummary(db, me.id), inviteCode }, 201);
});

orgRoutes.post("/join", requireVerified, async (c) => {
  const parsed = orgJoinInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  // リンクをそのまま貼り付けても受け付ける (スマホでのコピペを取りこぼさない)。
  const code = extractInviteCode(parsed.data.inviteCode);
  if (!code) return c.json({ error: "invalid_code" }, 400);

  const db = getDb(c.env.DB);
  const me = c.get("user");
  if (isPreviewGuest(c.env, me.email)) return c.json({ error: "preview_guest" }, 403);
  if (await currentMembership(db, me.id)) return c.json({ error: "already_joined" }, 409);

  const [org] = await db
    .select()
    .from(organizations)
    .where(eq(organizations.inviteCode, code))
    .limit(1);
  if (!org) return c.json({ error: "invalid_code" }, 404);

  // 身内だけで使う小さいグループは、招待リンクを開いた時点で使い始められる (invite_approval=auto)。
  const status = joinMembershipStatus(org.inviteApproval);
  const autoJoin = status === "active";
  const general = await generalRoleOf(db, org.id);
  const now = new Date();
  await db.insert(organizationMembers).values({
    orgId: org.id,
    userId: me.id,
    roleId: general?.id ?? null,
    status,
    createdAt: now,
    updatedAt: now,
  });
  if (autoJoin && me.status !== "active") {
    await db.update(user).set({ status: "active", updatedAt: now }).where(eq(user.id, me.id));
  }
  await recordAudit(db, me.id, "create", "organizationMember", `${org.id}:${me.id}`, null, {
    orgId: org.id,
    status,
  });

  // 承認できる人 (Admin / owner) に知らせる。承認なしなら承認依頼ではなく事後の合図を送る。
  const admins = await db
    .select({ userId: organizationMembers.userId, email: user.email })
    .from(organizationMembers)
    .innerJoin(user, eq(user.id, organizationMembers.userId))
    .leftJoin(organizationRoles, eq(organizationRoles.id, organizationMembers.roleId))
    .where(and(eq(organizationMembers.orgId, org.id), eq(organizationMembers.status, "active")));
  const approvers = admins.filter((row) => row.userId !== me.id);
  const ownerRows = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.role, "owner"), eq(user.status, "active")));
  const targets = new Set([...approvers.map((row) => row.userId), ...ownerRows.map((row) => row.id)]);
  for (const target of targets) {
    if (target === me.id) continue;
    await notify(db, c.env, target, autoJoin ? "org_member_joined" : "org_join_request", {
      orgId: org.id,
      orgName: org.name,
      userId: me.id,
      userName: me.name,
      auto: autoJoin,
    });
  }

  await broadcast(c.env, { entity: "organization", id: org.id, action: "update" });
  return c.json({ org: await myOrganizationSummary(db, me.id), autoApproved: autoJoin }, 201);
});

/**
 * 自分の所属を取り消す。参加待ちなら「リクエストの取り消し」、承認済みなら「退出」。
 * 組織の最後の Admin は退出できない (管理できなくなるため)。
 */
orgRoutes.delete("/me/membership", requireVerified, async (c) => {
  const db = getDb(c.env.DB);
  const me = c.get("user");
  const membership = await currentMembership(db, me.id);
  if (!membership) return c.json({ error: "not_found" }, 404);

  if (membership.status === "active" && membership.isAdmin) {
    if (await isLastActiveAdmin(db, membership.orgId, me.id)) {
      return c.json({ error: "last_admin" }, 400);
    }
  }

  const orgGroups = await db
    .select({ id: groups.id })
    .from(groups)
    .where(eq(groups.orgId, membership.orgId));
  const groupIds = orgGroups.map((row) => row.id);
  if (groupIds.length > 0) {
    await db
      .delete(groupMembers)
      .where(and(eq(groupMembers.userId, me.id), inArray(groupMembers.groupId, groupIds)));
    await db
      .delete(groupMemberLevels)
      .where(and(eq(groupMemberLevels.userId, me.id), inArray(groupMemberLevels.groupId, groupIds)));
  }
  await db
    .delete(organizationMembers)
    .where(
      and(eq(organizationMembers.orgId, membership.orgId), eq(organizationMembers.userId, me.id)),
    );

  await recordAudit(
    db,
    me.id,
    "delete",
    "organizationMember",
    `${membership.orgId}:${me.id}`,
    { status: membership.status, roleId: membership.roleId },
    null,
  );
  await broadcast(c.env, { entity: "organization", id: membership.orgId, action: "update" });
  return c.body(null, 204);
});

/** 対象の組織を操作してよいか。owner は全組織、それ以外は自分の所属組織のみ。 */
async function orgForActor(db: Db, c: Context<App>) {
  const me = c.get("user");
  const orgId = c.req.param("id");
  if (!orgId) return null;
  if (me.role !== "owner") {
    const membership = await activeMembership(db, me.id);
    if (!membership || membership.orgId !== orgId) return null;
  }
  const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1);
  return org ?? null;
}

orgRoutes.get("/:id", requireUser, async (c) => {
  const db = getDb(c.env.DB);
  const org = await orgForActor(db, c);
  if (!org) return c.json({ error: "not_found" }, 404);
  const allowed = await can(db, c.get("user"), null, "org.manage");
  return c.json({
    org: {
      id: org.id,
      name: org.name,
      description: org.description,
      createdAt: org.createdAt.toISOString(),
    },
    inviteCode: allowed ? org.inviteCode : null,
    inviteApproval: allowed ? org.inviteApproval : null,
  });
});

orgRoutes.patch("/:id", requireUser, async (c) => {
  const db = getDb(c.env.DB);
  const me = c.get("user");
  const org = await orgForActor(db, c);
  if (!org) return c.json({ error: "not_found" }, 404);
  if (!(await can(db, me, null, "org.manage"))) return c.json({ error: "forbidden" }, 403);
  const parsed = orgPatchInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);

  const [updated] = await db
    .update(organizations)
    .set({
      ...(parsed.data.name === undefined ? {} : { name: parsed.data.name }),
      ...(parsed.data.description === undefined ? {} : { description: parsed.data.description }),
      ...(parsed.data.inviteApproval === undefined ? {} : { inviteApproval: parsed.data.inviteApproval }),
      updatedAt: new Date(),
    })
    .where(eq(organizations.id, org.id))
    .returning();
  await recordAudit(
    db,
    me.id,
    "update",
    "organization",
    org.id,
    { name: org.name, description: org.description, inviteApproval: org.inviteApproval },
    {
      name: updated!.name,
      description: updated!.description,
      inviteApproval: updated!.inviteApproval,
    },
  );
  await broadcast(c.env, { entity: "organization", id: org.id, action: "update" });
  return c.json({ ok: true });
});

/**
 * 組織の削除。誤って作った組織を片付けるためのもの。
 * 他のメンバー (承認待ち・停止中も含む) が残っていると 400 `org_not_empty` を返し、
 * 先に退出・削除してもらう。owner は任意の組織を削除できる (プラットフォーム管理)。
 * グループ・お知らせ・役職・所属は一緒に消す。グループに紐づくコンテンツ (タスク等) は
 * 既存のグループ削除と同じく行を残す (到達不能になるだけ)。
 */
orgRoutes.delete("/:id", requireUser, async (c) => {
  const db = getDb(c.env.DB);
  const me = c.get("user");
  const org = await orgForActor(db, c);
  if (!org) return c.json({ error: "not_found" }, 404);

  if (me.role !== "owner") {
    if (!(await can(db, me, null, "org.manage"))) return c.json({ error: "forbidden" }, 403);
    const others = await db
      .select({ userId: organizationMembers.userId })
      .from(organizationMembers)
      .where(
        and(eq(organizationMembers.orgId, org.id), ne(organizationMembers.userId, me.id)),
      );
    if (others.length > 0) return c.json({ error: "org_not_empty" }, 400);
  }

  const orgGroups = await db
    .select({ id: groups.id })
    .from(groups)
    .where(eq(groups.orgId, org.id));
  const groupIds = orgGroups.map((row) => row.id);
  if (groupIds.length > 0) {
    await db.delete(groupMembers).where(inArray(groupMembers.groupId, groupIds));
    await db.delete(groupMemberLevels).where(inArray(groupMemberLevels.groupId, groupIds));
  }
  await db.batch([
    db.delete(groups).where(eq(groups.orgId, org.id)),
    db.delete(news).where(eq(news.orgId, org.id)),
    db.delete(organizationMembers).where(eq(organizationMembers.orgId, org.id)),
    db.delete(organizationRoles).where(eq(organizationRoles.orgId, org.id)),
    db.delete(organizations).where(eq(organizations.id, org.id)),
  ]);

  await recordAudit(
    db,
    me.id,
    "delete",
    "organization",
    org.id,
    { name: org.name, description: org.description, inviteCode: org.inviteCode },
    null,
  );
  await broadcast(c.env, { entity: "organization", id: org.id, action: "delete" });
  return c.body(null, 204);
});

orgRoutes.post("/:id/invite-code/rotate", requireUser, async (c) => {
  const db = getDb(c.env.DB);
  const me = c.get("user");
  const org = await orgForActor(db, c);
  if (!org) return c.json({ error: "not_found" }, 404);
  if (!(await can(db, me, null, "org.manage"))) return c.json({ error: "forbidden" }, 403);

  let code = generateInviteCode();
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const [existing] = await db
      .select({ id: organizations.id })
      .from(organizations)
      .where(and(eq(organizations.inviteCode, code), ne(organizations.id, org.id)))
      .limit(1);
    if (!existing) break;
    code = generateInviteCode();
  }
  await db
    .update(organizations)
    .set({ inviteCode: code, updatedAt: new Date() })
    .where(eq(organizations.id, org.id));
  await recordAudit(db, me.id, "update", "organization", org.id, {
    inviteCode: org.inviteCode,
  }, { inviteCode: code });
  return c.json({ inviteCode: code });
});

orgRoutes.get("/:id/members", requireUser, async (c) => {
  const db = getDb(c.env.DB);
  const me = c.get("user");
  const org = await orgForActor(db, c);
  if (!org) return c.json({ error: "not_found" }, 404);
  const allowed =
    (await can(db, me, null, "member.approve")) || (await can(db, me, null, "member.suspend"));
  if (!allowed) return c.json({ error: "forbidden" }, 403);
  return c.json({ members: await listOrganizationMembers(db, org.id, me) });
});

orgRoutes.post("/:id/members/:userId/approve", requireUser, async (c) => {
  const db = getDb(c.env.DB);
  const me = c.get("user");
  const org = await orgForActor(db, c);
  if (!org) return c.json({ error: "not_found" }, 404);
  if (!(await can(db, me, null, "member.approve"))) return c.json({ error: "forbidden" }, 403);

  const userId = c.req.param("userId");
  const parsed = orgMemberRoleInput.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);

  const [target] = await db
    .select({
      status: organizationMembers.status,
      roleId: organizationMembers.roleId,
      userStatus: user.status,
      emailVerified: user.emailVerified,
      userRole: user.role,
    })
    .from(organizationMembers)
    .innerJoin(user, eq(user.id, organizationMembers.userId))
    .where(
      and(eq(organizationMembers.orgId, org.id), eq(organizationMembers.userId, userId)),
    )
    .limit(1);
  if (!target) return c.json({ error: "not_found" }, 404);
  if (!target.emailVerified) return c.json({ error: "email_not_verified" }, 400);
  if (target.userRole === "owner" && me.role !== "owner") {
    return c.json({ error: "forbidden" }, 403);
  }

  // v1 は 1 ユーザー 1 組織。他の組織で active なら承認しない。
  const other = await db
    .select({ orgId: organizationMembers.orgId })
    .from(organizationMembers)
    .where(
      and(
        eq(organizationMembers.userId, userId),
        eq(organizationMembers.status, "active"),
        ne(organizationMembers.orgId, org.id),
      ),
    )
    .limit(1);
  if (other.length > 0) return c.json({ error: "already_member_of_other_org" }, 409);

  let roleId = parsed.data?.roleId ?? target.roleId ?? null;
  if (roleId) {
    const [role] = await db
      .select({ id: organizationRoles.id })
      .from(organizationRoles)
      .where(and(eq(organizationRoles.id, roleId), eq(organizationRoles.orgId, org.id)))
      .limit(1);
    if (!role) return c.json({ error: "invalid_role" }, 400);
  } else {
    const general = await generalRoleOf(db, org.id);
    roleId = general?.id ?? null;
  }

  const now = new Date();
  await db
    .update(organizationMembers)
    .set({ status: "active", roleId, updatedAt: now })
    .where(and(eq(organizationMembers.orgId, org.id), eq(organizationMembers.userId, userId)));
  if (target.userStatus === "pending") {
    await db.update(user).set({ status: "active", updatedAt: now }).where(eq(user.id, userId));
  }

  await recordAudit(
    db,
    me.id,
    "approve",
    "organizationMember",
    `${org.id}:${userId}`,
    { status: target.status, roleId: target.roleId },
    { status: "active", roleId },
  );
  await notify(db, c.env, userId, "org_approved", {
    orgId: org.id,
    orgName: org.name,
  });
  await broadcast(c.env, { entity: "organization", id: org.id, action: "update" });
  return c.json({ ok: true });
});

/** 有効なメンバーの役職を付け替える。 */
orgRoutes.post("/:id/members/:userId/role", requireUser, async (c) => {
  const db = getDb(c.env.DB);
  const me = c.get("user");
  const org = await orgForActor(db, c);
  if (!org) return c.json({ error: "not_found" }, 404);
  if (!(await can(db, me, null, "member.approve"))) return c.json({ error: "forbidden" }, 403);

  const userId = c.req.param("userId");
  const parsed = orgMemberRoleInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  const roleId = parsed.data.roleId ?? null;
  if (!roleId) return c.json({ error: "invalid_role" }, 400);

  const [role] = await db
    .select()
    .from(organizationRoles)
    .where(and(eq(organizationRoles.id, roleId), eq(organizationRoles.orgId, org.id)))
    .limit(1);
  if (!role) return c.json({ error: "invalid_role" }, 400);

  const [target] = await db
    .select({
      status: organizationMembers.status,
      roleId: organizationMembers.roleId,
      userRole: user.role,
      isAdmin: organizationRoles.isAdmin,
    })
    .from(organizationMembers)
    .innerJoin(user, eq(user.id, organizationMembers.userId))
    .leftJoin(organizationRoles, eq(organizationRoles.id, organizationMembers.roleId))
    .where(and(eq(organizationMembers.orgId, org.id), eq(organizationMembers.userId, userId)))
    .limit(1);
  if (!target) return c.json({ error: "not_found" }, 404);
  if (target.userRole === "owner" && me.role !== "owner") {
    return c.json({ error: "forbidden" }, 403);
  }
  if (target.isAdmin && !role.isAdmin && me.role !== "owner") {
    return c.json({ error: "cannot_demote_admin" }, 403);
  }
  if (userId === me.id && target.isAdmin && !role.isAdmin && me.role !== "owner") {
    return c.json({ error: "cannot_demote_self" }, 400);
  }

  await db
    .update(organizationMembers)
    .set({ roleId, updatedAt: new Date() })
    .where(and(eq(organizationMembers.orgId, org.id), eq(organizationMembers.userId, userId)));
  await recordAudit(
    db,
    me.id,
    "role",
    "organizationMember",
    `${org.id}:${userId}`,
    { roleId: target.roleId },
    { roleId },
  );
  await broadcast(c.env, { entity: "permission", id: org.id, action: "update" });
  return c.json({ ok: true });
});

orgRoutes.post("/:id/members/:userId/suspend", requireUser, async (c) => {
  const db = getDb(c.env.DB);
  const me = c.get("user");
  const org = await orgForActor(db, c);
  if (!org) return c.json({ error: "not_found" }, 404);
  if (!(await can(db, me, null, "member.suspend"))) return c.json({ error: "forbidden" }, 403);

  const userId = c.req.param("userId");
  if (userId === me.id) return c.json({ error: "cannot_suspend_self" }, 400);

  const [target] = await db
    .select({
      status: organizationMembers.status,
      userRole: user.role,
      isAdmin: organizationRoles.isAdmin,
    })
    .from(organizationMembers)
    .innerJoin(user, eq(user.id, organizationMembers.userId))
    .leftJoin(organizationRoles, eq(organizationRoles.id, organizationMembers.roleId))
    .where(and(eq(organizationMembers.orgId, org.id), eq(organizationMembers.userId, userId)))
    .limit(1);
  if (!target) return c.json({ error: "not_found" }, 404);
  if (target.userRole === "owner") return c.json({ error: "cannot_suspend_owner" }, 400);
  if (target.isAdmin && me.role !== "owner") {
    return c.json({ error: "cannot_suspend_admin" }, 403);
  }

  await db
    .update(organizationMembers)
    .set({ status: "suspended", updatedAt: new Date() })
    .where(and(eq(organizationMembers.orgId, org.id), eq(organizationMembers.userId, userId)));
  await recordAudit(
    db,
    me.id,
    "suspend",
    "organizationMember",
    `${org.id}:${userId}`,
    { status: target.status },
    { status: "suspended" },
  );
  await broadcast(c.env, { entity: "organization", id: org.id, action: "update" });
  return c.json({ ok: true });
});

/** メンバーを組織から外す。停止ではなく削除 (招待し直しは join から)。 */
orgRoutes.delete("/:id/members/:userId", requireUser, async (c) => {
  const db = getDb(c.env.DB);
  const me = c.get("user");
  const org = await orgForActor(db, c);
  if (!org) return c.json({ error: "not_found" }, 404);
  if (!(await can(db, me, null, "member.suspend"))) return c.json({ error: "forbidden" }, 403);
  const userId = c.req.param("userId");
  if (userId === me.id) return c.json({ error: "cannot_remove_self" }, 400);

  const [target] = await db
    .select({ status: organizationMembers.status, userRole: user.role })
    .from(organizationMembers)
    .innerJoin(user, eq(user.id, organizationMembers.userId))
    .where(and(eq(organizationMembers.orgId, org.id), eq(organizationMembers.userId, userId)))
    .limit(1);
  if (!target) return c.json({ error: "not_found" }, 404);
  if (target.userRole === "owner") return c.json({ error: "cannot_remove_owner" }, 400);

  await db
    .delete(organizationMembers)
    .where(and(eq(organizationMembers.orgId, org.id), eq(organizationMembers.userId, userId)));
  await recordAudit(
    db,
    me.id,
    "delete",
    "organizationMember",
    `${org.id}:${userId}`,
    { status: target.status },
    null,
  );
  await broadcast(c.env, { entity: "organization", id: org.id, action: "update" });
  return c.body(null, 204);
});

orgRoutes.get("/:id/roles", requireUser, async (c) => {
  const db = getDb(c.env.DB);
  const org = await orgForActor(db, c);
  if (!org) return c.json({ error: "not_found" }, 404);
  const rows = await db
    .select()
    .from(organizationRoles)
    .where(eq(organizationRoles.orgId, org.id))
    .orderBy(asc(organizationRoles.position), asc(organizationRoles.name));
  return c.json({ roles: rows.map(toRole) });
});

orgRoutes.post("/:id/roles", requireUser, async (c) => {
  const db = getDb(c.env.DB);
  const me = c.get("user");
  const org = await orgForActor(db, c);
  if (!org) return c.json({ error: "not_found" }, 404);
  if (!(await can(db, me, null, "role.manage"))) return c.json({ error: "forbidden" }, 403);
  const parsed = orgRoleInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);

  const [existing] = await db
    .select({ id: organizationRoles.id })
    .from(organizationRoles)
    .where(
      and(eq(organizationRoles.orgId, org.id), eq(organizationRoles.name, parsed.data.name)),
    )
    .limit(1);
  if (existing) return c.json({ error: "role_name_taken" }, 409);

  const now = new Date();
  const [created] = await db
    .insert(organizationRoles)
    .values({
      id: crypto.randomUUID(),
      orgId: org.id,
      name: parsed.data.name,
      permissions: serializeRolePermissions(parsed.data.permissions as PermissionKey[]),
      position: parsed.data.position ?? 100,
      isAdmin: false,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  await recordAudit(db, me.id, "create", "organizationRole", created!.id, null, {
    name: created!.name,
    permissions: parseRolePermissions(created!.permissions),
  });
  await broadcast(c.env, { entity: "permission", id: org.id, action: "update" });
  return c.json({ role: toRole(created!) }, 201);
});

orgRoutes.put("/:id/roles/:roleId", requireUser, async (c) => {
  const db = getDb(c.env.DB);
  const me = c.get("user");
  const org = await orgForActor(db, c);
  if (!org) return c.json({ error: "not_found" }, 404);
  if (!(await can(db, me, null, "role.manage"))) return c.json({ error: "forbidden" }, 403);
  const parsed = orgRoleInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);

  const [role] = await db
    .select()
    .from(organizationRoles)
    .where(
      and(eq(organizationRoles.id, c.req.param("roleId")), eq(organizationRoles.orgId, org.id)),
    )
    .limit(1);
  if (!role) return c.json({ error: "not_found" }, 404);
  if (role.isAdmin) return c.json({ error: "cannot_edit_admin_role" }, 400);

  if (parsed.data.name !== role.name) {
    const [dup] = await db
      .select({ id: organizationRoles.id })
      .from(organizationRoles)
      .where(
        and(eq(organizationRoles.orgId, org.id), eq(organizationRoles.name, parsed.data.name)),
      )
      .limit(1);
    if (dup) return c.json({ error: "role_name_taken" }, 409);
  }

  const [updated] = await db
    .update(organizationRoles)
    .set({
      name: parsed.data.name,
      permissions: serializeRolePermissions(parsed.data.permissions as PermissionKey[]),
      ...(parsed.data.position === undefined ? {} : { position: parsed.data.position }),
      updatedAt: new Date(),
    })
    .where(eq(organizationRoles.id, role.id))
    .returning();
  await recordAudit(
    db,
    me.id,
    "update",
    "organizationRole",
    role.id,
    { name: role.name, permissions: parseRolePermissions(role.permissions) },
    { name: updated!.name, permissions: parseRolePermissions(updated!.permissions) },
  );
  await broadcast(c.env, { entity: "permission", id: org.id, action: "update" });
  return c.json({ role: toRole(updated!) });
});

orgRoutes.delete("/:id/roles/:roleId", requireUser, async (c) => {
  const db = getDb(c.env.DB);
  const me = c.get("user");
  const org = await orgForActor(db, c);
  if (!org) return c.json({ error: "not_found" }, 404);
  if (!(await can(db, me, null, "role.manage"))) return c.json({ error: "forbidden" }, 403);

  const roleId = c.req.param("roleId");
  const [role] = await db
    .select()
    .from(organizationRoles)
    .where(and(eq(organizationRoles.id, roleId), eq(organizationRoles.orgId, org.id)))
    .limit(1);
  if (!role) return c.json({ error: "not_found" }, 404);
  if (role.isAdmin) return c.json({ error: "cannot_delete_admin_role" }, 400);

  const [inUse] = await db
    .select({ userId: organizationMembers.userId })
    .from(organizationMembers)
    .where(
      and(eq(organizationMembers.orgId, org.id), eq(organizationMembers.roleId, role.id)),
    )
    .limit(1);
  if (inUse) return c.json({ error: "role_in_use" }, 409);

  await db.delete(organizationRoles).where(eq(organizationRoles.id, role.id));
  await recordAudit(db, me.id, "delete", "organizationRole", role.id, {
    name: role.name,
    permissions: parseRolePermissions(role.permissions),
  }, null);
  await broadcast(c.env, { entity: "permission", id: org.id, action: "update" });
  return c.body(null, 204);
});
