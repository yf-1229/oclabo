import { and, asc, eq, inArray } from "drizzle-orm";
import {
  ADMIN_ROLE_NAME,
  ADMIN_ROLE_PERMISSIONS,
  GENERAL_ROLE_NAME,
  GENERAL_ROLE_PERMISSIONS,
  isOrgPermission,
  PERMISSION_KEYS,
  type PermissionKey,
} from "../shared/permissions";
import {
  generateInviteCode,
  type InviteApproval,
  type MembershipStatus,
  type MyOrg,
} from "../shared/orgs";
import type { AppRole } from "../shared/tasks";
import type { getDb } from "./db/client";
import {
  groupMemberLevels,
  groupMembers,
  groups,
  organizationMembers,
  organizationRoles,
  organizations,
  user,
} from "./db/schema";

export type Db = ReturnType<typeof getDb>;
type User = { id: string; role: AppRole };

/** 共有プレビュー用ゲスト (`GUEST_EMAIL`、既定 guest@example.com) か。 */
export function isPreviewGuest(env: { GUEST_EMAIL?: string }, email: string): boolean {
  const guestEmail = (env.GUEST_EMAIL ?? "guest@example.com").trim().toLowerCase();
  return email.trim().toLowerCase() === guestEmail;
}

/** リクエスト中に参照する組織コンテキスト。 */
export type MembershipContext = {
  orgId: string;
  orgName: string;
  status: MembershipStatus;
  roleId: string | null;
  roleName: string | null;
  isAdmin: boolean;
  permissions: PermissionKey[];
};

/** 役職の permissions 列 (JSON) を安全に読む。未知のキーは落とす。 */
export function parseRolePermissions(value: string | null | undefined): PermissionKey[] {
  if (!value) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const keys = PERMISSION_KEYS.filter((key) => parsed.includes(key) && !isOrgPermission(key));
  return keys;
}

export function serializeRolePermissions(keys: readonly PermissionKey[]): string {
  // 組織管理権限は Admin 固定なので、カスタム役職には保存しない。
  return JSON.stringify(PERMISSION_KEYS.filter((key) => keys.includes(key) && !isOrgPermission(key)));
}

function toMembership(row: {
  orgId: string;
  orgName: string;
  status: MembershipStatus;
  roleId: string | null;
  roleName: string | null;
  isAdmin: boolean;
  permissions: string | null;
}): MembershipContext {
  return {
    orgId: row.orgId,
    orgName: row.orgName,
    status: row.status,
    roleId: row.roleId,
    roleName: row.roleName,
    isAdmin: row.isAdmin,
    permissions: parseRolePermissions(row.permissions),
  };
}

const membershipColumns = {
  orgId: organizationMembers.orgId,
  orgName: organizations.name,
  status: organizationMembers.status,
  roleId: organizationMembers.roleId,
  roleName: organizationRoles.name,
  isAdmin: organizationRoles.isAdmin,
  permissions: organizationRoles.permissions,
};

/**
 * 所属組織の membership。v1 は 1 ユーザー 1 組織だが、スキーマ上は複数入りうるため
 * 一番古い行を代表として扱う。status を指定するとその状態の行だけを見る。
 */
export async function findMembership(
  db: Db,
  userId: string,
  status?: MembershipStatus,
): Promise<MembershipContext | null> {
  const filters = [eq(organizationMembers.userId, userId)];
  if (status) filters.push(eq(organizationMembers.status, status));
  const [row] = await db
    .select(membershipColumns)
    .from(organizationMembers)
    .innerJoin(organizations, eq(organizations.id, organizationMembers.orgId))
    .leftJoin(organizationRoles, eq(organizationRoles.id, organizationMembers.roleId))
    .where(and(...filters))
    .orderBy(asc(organizationMembers.createdAt))
    .limit(1);
  if (!row) return null;
  return toMembership({ ...row, isAdmin: !!row.isAdmin });
}

/** 自分から見た所属組織。Admin のときだけ招待コードを返す。 */
export async function myOrganizationSummary(db: Db, userId: string): Promise<MyOrg | null> {
  const membership = await findMembership(db, userId);
  if (!membership) return null;
  const [org] = await db
    .select()
    .from(organizations)
    .where(eq(organizations.id, membership.orgId))
    .limit(1);
  if (!org) return null;
  return {
    org: {
      id: org.id,
      name: org.name,
      description: org.description,
      createdAt: org.createdAt.toISOString(),
    },
    membership: {
      status: membership.status,
      roleId: membership.roleId,
      roleName: membership.roleName,
      isAdmin: membership.isAdmin,
    },
    // 招待コードと参加の扱いは承認済みの Admin にだけ返す (参加待ちの人には渡さない)。
    inviteCode:
      membership.status === "active" && membership.isAdmin ? org.inviteCode : null,
    inviteApproval:
      membership.status === "active" && membership.isAdmin
        ? (org.inviteApproval as InviteApproval)
        : null,
  };
}

/** 有効な (active な) 所属。無ければ null。 */
export async function activeMembership(db: Db, userId: string): Promise<MembershipContext | null> {
  return findMembership(db, userId, "active");
}

/** 承認待ちや停止中も含めた所属。 */
export async function currentMembership(db: Db, userId: string): Promise<MembershipContext | null> {
  return findMembership(db, userId);
}

/**
 * その組織で自分以外に active な Admin がいないか。最後の Admin が退出・退会すると
 * 誰も管理できない組織が残るため、呼び出し側で 400 `last_admin` にする。
 */
export async function isLastActiveAdmin(db: Db, orgId: string, userId: string): Promise<boolean> {
  const admins = await db
    .select({ userId: organizationMembers.userId })
    .from(organizationMembers)
    .innerJoin(organizationRoles, eq(organizationRoles.id, organizationMembers.roleId))
    .where(
      and(
        eq(organizationMembers.orgId, orgId),
        eq(organizationMembers.status, "active"),
        eq(organizationRoles.isAdmin, true),
      ),
    );
  return admins.filter((row) => row.userId !== userId).length === 0;
}

/** owner または組織の Admin 役職は全グループを見られる。 */
export async function seesAllGroups(db: Db, user: User): Promise<boolean> {
  if (user.role === "owner") return true;
  const membership = await activeMembership(db, user.id);
  return !!membership?.isAdmin;
}

/** owner アカウントは、owner 自身が一覧を見るとき以外は返さない。 */
export function includesOwner(viewer: { role: AppRole }): boolean {
  return viewer.role === "owner";
}

/** メンバー一覧の表示用ロール名。owner は「オーナー」、それ以外は役職名。 */
export function displayRoleName(
  userRole: AppRole,
  roleName: string | null,
  isAdmin: boolean,
): string {
  if (userRole === "owner") return "オーナー";
  if (!roleName) return "未承認";
  if (isAdmin) return "Admin";
  return roleName;
}

/** 招待コードを作る。既存と衝突したら作り直す。 */
async function uniqueInviteCode(db: Db): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = generateInviteCode();
    const [existing] = await db
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.inviteCode, code))
      .limit(1);
    if (!existing) return code;
  }
  throw new Error("invite_code_generation_failed");
}

export type CreateOrganizationInput = {
  userId: string;
  name: string;
  description?: string | null;
};

/**
 * 組織を作る。Admin / 一般 の 2 役職、作成者の active membership、
 * 「全体」グループ (作成者を所属させる) までを 1 つのバッチで作る。
 */
export async function createOrganization(
  db: Db,
  input: CreateOrganizationInput,
): Promise<{ orgId: string; inviteCode: string }> {
  const now = new Date();
  const orgId = crypto.randomUUID();
  const adminRoleId = crypto.randomUUID();
  const generalRoleId = crypto.randomUUID();
  const groupId = crypto.randomUUID();
  const inviteCode = await uniqueInviteCode(db);

  await db.batch([
    db.insert(organizations).values({
      id: orgId,
      name: input.name,
      description: input.description ?? null,
      inviteCode,
      createdBy: input.userId,
      createdAt: now,
      updatedAt: now,
    }),
    db.insert(organizationRoles).values([
      {
        id: adminRoleId,
        orgId,
        name: ADMIN_ROLE_NAME,
        permissions: serializeRolePermissions(ADMIN_ROLE_PERMISSIONS),
        position: 0,
        isAdmin: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: generalRoleId,
        orgId,
        name: GENERAL_ROLE_NAME,
        permissions: serializeRolePermissions(GENERAL_ROLE_PERMISSIONS),
        position: 1,
        isAdmin: false,
        createdAt: now,
        updatedAt: now,
      },
    ]),
    db.insert(organizationMembers).values({
      orgId,
      userId: input.userId,
      roleId: adminRoleId,
      status: "active",
      createdAt: now,
      updatedAt: now,
    }),
    db.insert(groups).values({
      id: groupId,
      orgId,
      name: "全体",
      description: "組織全体のグループです。",
      position: 0,
      // 組織の全メンバーが最初から使えるグループ。メンバー追加の操作なしで見える。
      isPublic: true,
      createdAt: now,
      updatedAt: now,
    }),
    db.insert(groupMembers).values({ groupId, userId: input.userId }),
    db.insert(groupMemberLevels).values({ groupId, userId: input.userId, level: "manage" }),
  ]);

  return { orgId, inviteCode };
}

/** 組織の Admin 役職を探す。 */
export async function adminRoleOf(db: Db, orgId: string) {
  const [row] = await db
    .select()
    .from(organizationRoles)
    .where(and(eq(organizationRoles.orgId, orgId), eq(organizationRoles.isAdmin, true)))
    .limit(1);
  return row ?? null;
}

/** 組織の既定の役職 (一般)。 */
export async function generalRoleOf(db: Db, orgId: string) {
  const [row] = await db
    .select()
    .from(organizationRoles)
    .where(and(eq(organizationRoles.orgId, orgId), eq(organizationRoles.isAdmin, false)))
    .orderBy(asc(organizationRoles.position), asc(organizationRoles.name))
    .limit(1);
  return row ?? null;
}

/**
 * 複数ユーザーの組織上の役職名をまとめて引く。グループメンバー一覧の表示用。
 * 複数組織に所属していても最初の 1 件だけを使う (v1 は 1 組織)。
 */
export async function membershipRolesFor(
  db: Db,
  userIds: string[],
): Promise<Map<string, { roleName: string | null; isAdmin: boolean }>> {
  const map = new Map<string, { roleName: string | null; isAdmin: boolean }>();
  const unique = [...new Set(userIds)];
  for (let i = 0; i < unique.length; i += 100) {
    const rows = await db
      .select({
        userId: organizationMembers.userId,
        roleName: organizationRoles.name,
        isAdmin: organizationRoles.isAdmin,
      })
      .from(organizationMembers)
      .leftJoin(organizationRoles, eq(organizationRoles.id, organizationMembers.roleId))
      .where(
        and(
          inArray(organizationMembers.userId, unique.slice(i, i + 100)),
          eq(organizationMembers.status, "active"),
        ),
      );
    for (const row of rows) {
      if (map.has(row.userId)) continue;
      map.set(row.userId, { roleName: row.roleName ?? null, isAdmin: !!row.isAdmin });
    }
  }
  return map;
}

/**
 * メンバー一覧の行。owner アカウントは viewer が owner のときだけ含める。
 * メール未確認のユーザーは一覧に出さない (承認しても使えないため)。
 */
export async function listOrganizationMembers(
  db: Db,
  orgId: string,
  viewer: { role: AppRole },
) {
  const rows = await db
    .select({
      userId: user.id,
      name: user.name,
      email: user.email,
      userStatus: user.status,
      emailVerified: user.emailVerified,
      userRole: user.role,
      status: organizationMembers.status,
      roleId: organizationMembers.roleId,
      roleName: organizationRoles.name,
      isAdmin: organizationRoles.isAdmin,
      createdAt: organizationMembers.createdAt,
    })
    .from(organizationMembers)
    .innerJoin(user, eq(user.id, organizationMembers.userId))
    .leftJoin(organizationRoles, eq(organizationRoles.id, organizationMembers.roleId))
    .where(eq(organizationMembers.orgId, orgId))
    .orderBy(asc(user.name));

  return rows
    .filter((row) => row.emailVerified)
    .filter((row) => includesOwner(viewer) || row.userRole !== "owner")
    .map((row) => ({
      userId: row.userId,
      name: row.name,
      email: row.email,
      status: row.status,
      emailVerified: row.emailVerified,
      roleId: row.roleId,
      roleName: displayRoleName(row.userRole, row.roleName, !!row.isAdmin),
      isAdmin: !!row.isAdmin,
      createdAt: row.createdAt.toISOString(),
    }));
}
