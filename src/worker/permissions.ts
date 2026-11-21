import { and, eq } from "drizzle-orm";
import {
  isGlobalPermission,
  isOrgPermission,
  resolvePermissions,
  type PermissionKey,
  type PermissionLevel,
} from "../shared/permissions";
import type { AppRole } from "../shared/tasks";
import type { getDb } from "./db/client";
import { groupMemberLevels } from "./db/schema";
import { canAccessGroup } from "./groups";
import { activeMembership, type MembershipContext } from "./orgs";

type Db = ReturnType<typeof getDb>;
type User = { id: string; role: AppRole };

/**
 * グループ内の段階。行が無い場合は `edit` (画面の初期表示と揃える)。
 * グループの管理は役職の `group.permission` で判定するので、段階の既定値では与えない。
 */
export async function groupLevel(
  db: Db,
  groupId: string,
  userId: string,
): Promise<PermissionLevel> {
  const [row] = await db
    .select({ level: groupMemberLevels.level })
    .from(groupMemberLevels)
    .where(
      and(eq(groupMemberLevels.groupId, groupId), eq(groupMemberLevels.userId, userId)),
    )
    .limit(1);
  return row?.level ?? "edit";
}

/** グループの管理 (作成・削除・メンバー編成)。owner と group.permission を持つ役職。 */
export async function canManageGroup(
  db: Db,
  user: User,
  _groupId: string | null,
): Promise<boolean> {
  if (user.role === "owner") return true;
  const membership = await activeMembership(db, user.id);
  if (!membership) return false;
  return membership.isAdmin || membership.permissions.includes("group.permission");
}

/** 現在のユーザーの membership。requireUser で解決済みならそれを返す。 */
export async function membershipOf(
  db: Db,
  user: User,
  resolved?: MembershipContext | null,
): Promise<MembershipContext | null> {
  if (resolved !== undefined) return resolved;
  return activeMembership(db, user.id);
}

export async function can(
  db: Db,
  user: User,
  groupId: string | null,
  key: PermissionKey,
  resolved?: MembershipContext | null,
): Promise<boolean> {
  if (user.role === "owner") return true;
  const membership = await membershipOf(db, user, resolved);
  if (!membership) return false;
  if (membership.isAdmin) return true;
  if (isOrgPermission(key)) return false;
  if (key === "group.permission") return membership.permissions.includes(key);
  if (isGlobalPermission(key)) return membership.permissions.includes(key);

  if (!groupId) return false;
  if (!(await canAccessGroup(db, user, groupId))) return false;
  const level = await groupLevel(db, groupId, user.id);
  return resolvePermissions({
    role: user.role,
    rolePermissions: membership.permissions,
    level,
    hasGroup: true,
  }).includes(key);
}

export type EffectivePermissions = {
  permissions: PermissionKey[];
  canManageGroup: boolean;
  level: PermissionLevel | null;
  /** 所属組織の概要。未所属 (guest) は null。 */
  org: { id: string; name: string; roleName: string | null; isAdmin: boolean } | null;
};

export async function effectivePermissions(
  db: Db,
  user: User,
  groupId: string | null,
  resolved?: MembershipContext | null,
): Promise<EffectivePermissions> {
  const membership = await membershipOf(db, user, resolved);
  const canManage = await canManageGroup(db, user, groupId);
  const org = membership
    ? {
        id: membership.orgId,
        name: membership.orgName,
        roleName: membership.roleName,
        isAdmin: membership.isAdmin,
      }
    : null;

  if (user.role === "owner") {
    return {
      permissions: [...resolvePermissions({ role: "owner" })],
      canManageGroup: true,
      level: groupId ? await groupLevel(db, groupId, user.id) : null,
      org,
    };
  }

  if (!membership) {
    return { permissions: [], canManageGroup: false, level: null, org: null };
  }

  if (!groupId) {
    return {
      permissions: resolvePermissions({
        role: user.role,
        rolePermissions: membership.permissions,
        isAdmin: membership.isAdmin,
      }),
      canManageGroup: canManage,
      level: null,
      org,
    };
  }

  const level = await groupLevel(db, groupId, user.id);
  return {
    permissions: resolvePermissions({
      role: user.role,
      rolePermissions: membership.permissions,
      isAdmin: membership.isAdmin,
      level,
      hasGroup: true,
    }),
    canManageGroup: canManage,
    level,
    org,
  };
}
