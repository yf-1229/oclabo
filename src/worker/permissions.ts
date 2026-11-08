import { and, eq } from "drizzle-orm";
import {
  applyOverrides,
  DEFAULT_ROLE_PERMISSIONS,
  isGlobalPermission,
  resolvePermissions,
  type PermissionKey,
  type PermissionLevel,
} from "../shared/permissions";
import type { AppRole } from "../shared/tasks";
import type { getDb } from "./db/client";
import { groupMemberLevels, groupMembers, rolePermissions } from "./db/schema";
import { canAccessGroup, seesAllGroups } from "./groups";

type Db = ReturnType<typeof getDb>;
type User = { id: string; role: AppRole };
type Role = "facilitator" | "member";

export async function roleOverrides(
  db: Db,
): Promise<Partial<Record<Role, PermissionKey[]>>> {
  const rows = await db
    .select({
      role: rolePermissions.role,
      permission: rolePermissions.permission,
      allowed: rolePermissions.allowed,
    })
    .from(rolePermissions);

  const result: Partial<Record<Role, PermissionKey[]>> = {};
  for (const role of ["facilitator", "member"] as const) {
    const roleRows = rows.filter((row) => row.role === role);
    if (roleRows.length === 0) continue;
    result[role] = applyOverrides(
      DEFAULT_ROLE_PERMISSIONS[role],
      roleRows.map((row) => ({
        permission: row.permission as PermissionKey,
        allowed: row.allowed,
      })),
    );
  }
  return result;
}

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
  return row?.level ?? "manage";
}

export async function groupRoleOf(
  db: Db,
  groupId: string,
  userId: string,
): Promise<Role | null> {
  const [row] = await db
    .select({ role: groupMembers.role })
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
    .limit(1);
  return row?.role ?? null;
}

export async function canManageGroup(
  db: Db,
  user: User,
  groupId: string | null,
): Promise<boolean> {
  if (seesAllGroups(user)) return true;
  if (!groupId) return false;
  return (await groupRoleOf(db, groupId, user.id)) === "facilitator";
}

export async function can(
  db: Db,
  user: User,
  groupId: string | null,
  key: PermissionKey,
): Promise<boolean> {
  if (user.role === "owner") return true;
  if (key === "group.permission") return canManageGroup(db, user, groupId);

  const overrides = await roleOverrides(db);
  if (isGlobalPermission(key)) {
    return resolvePermissions({ role: user.role, overrides }).includes(key);
  }

  if (!groupId) return false;
  if (!(await canAccessGroup(db, user, groupId))) return false;
  // 全体 facilitator は group_members 行が無くても manage 相当として扱う。
  const groupRole = seesAllGroups(user)
    ? "facilitator"
    : await groupRoleOf(db, groupId, user.id);
  const level = groupRole === "facilitator" ? "manage" : await groupLevel(db, groupId, user.id);
  return resolvePermissions({ role: user.role, groupRole, level, overrides }).includes(key);
}

export async function effectivePermissions(
  db: Db,
  user: User,
  groupId: string | null,
): Promise<{
  permissions: PermissionKey[];
  canManageGroup: boolean;
  level: PermissionLevel | null;
}> {
  const overrides = await roleOverrides(db);
  const canManage = await canManageGroup(db, user, groupId);
  if (!groupId) {
    return {
      permissions: resolvePermissions({ role: user.role, overrides }),
      canManageGroup: canManage,
      level: null,
    };
  }
  // 全体 facilitator は group_members 行が無くても manage 相当として扱う。
  const groupRole = seesAllGroups(user)
    ? "facilitator"
    : await groupRoleOf(db, groupId, user.id);
  const level = groupRole === "facilitator" ? "manage" : await groupLevel(db, groupId, user.id);
  return {
    permissions: resolvePermissions({ role: user.role, groupRole, level, overrides }),
    canManageGroup: canManage,
    level,
  };
}
