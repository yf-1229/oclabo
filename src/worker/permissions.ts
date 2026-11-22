import { and, eq } from "drizzle-orm";
import {
  isAdminOnlyPermission,
  isGlobalPermission,
  resolvePermissions,
  type PermissionKey,
  type PermissionLevel,
} from "../shared/permissions";
import type { AppRole, MembershipStatus } from "../shared/tasks";
import type { AppDb } from "./db/client";
import { groupMemberLevels } from "./db/schema";
import { canAccessGroup } from "./groups";
import { resolveMembership, type Membership } from "./orgs";

type User = {
  id: string;
  role?: AppRole;
  orgId?: string | null;
  roleId?: string | null;
  roleName?: string | null;
  isAdmin?: boolean;
  membershipStatus?: MembershipStatus | null;
  rolePermissions?: PermissionKey[];
};

/** ミドルウェアが解決済みならそれを、部分ユーザー (DO など) なら DB から引く。 */
async function membershipOf(db: AppDb, user: User): Promise<Membership | null> {
  if (user.orgId !== undefined) {
    if (!user.orgId || !user.membershipStatus) return null;
    return {
      orgId: user.orgId,
      orgName: "",
      inviteCode: "",
      roleId: user.roleId ?? null,
      roleName: user.roleName ?? null,
      isAdmin: !!user.isAdmin,
      status: user.membershipStatus,
      permissions: user.rolePermissions ?? [],
    };
  }
  return resolveMembership(db, user.id);
}

export async function groupLevel(
  db: AppDb,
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
  return row?.level ?? "manage";
}

/** owner と Admin 役職は全グループを管理できる。それ以外は不可。 */
export async function canManageGroup(
  db: AppDb,
  user: User,
  groupId: string | null,
): Promise<boolean> {
  const membership = await membershipOf(db, user);
  if (user.role === "owner" || membership?.isAdmin) return true;
  return false;
}

export async function can(
  db: AppDb,
  user: User,
  groupId: string | null,
  key: PermissionKey,
): Promise<boolean> {
  if (user.role === "owner") return true;

  const membership = await membershipOf(db, user);
  if (!membership || membership.status !== "active") return false;
  if (membership.isAdmin) return true;
  if (isAdminOnlyPermission(key)) return false;

  const effective = resolvePermissions({
    role: "guest",
    rolePermissions: membership.permissions,
    level: groupId ? await groupLevel(db, groupId, user.id) : null,
  });
  if (!effective.includes(key)) return false;
  if (isGlobalPermission(key) || !groupId) return isGlobalPermission(key);
  return canAccessGroup(db, { ...user, isAdmin: false }, groupId);
}

export async function effectivePermissions(
  db: AppDb,
  user: User,
  groupId: string | null,
): Promise<{
  permissions: PermissionKey[];
  canManageGroup: boolean;
  level: PermissionLevel | null;
}> {
  const membership = await membershipOf(db, user);
  const canManage = user.role === "owner" || !!membership?.isAdmin;
  if (user.role === "owner") {
    return { permissions: [...resolvePermissions({ role: "owner" })], canManageGroup: true, level: null };
  }
  const level = groupId ? await groupLevel(db, groupId, user.id) : null;
  if (!membership || membership.status !== "active") {
    return { permissions: [], canManageGroup: canManage, level };
  }
  return {
    permissions: resolvePermissions({
      role: "guest",
      isAdmin: membership.isAdmin,
      rolePermissions: membership.permissions,
      level,
    }),
    canManageGroup: canManage,
    level,
  };
}
