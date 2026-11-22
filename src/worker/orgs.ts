import { asc, eq, sql } from "drizzle-orm";
import {
  PERMISSION_KEYS,
  type PermissionKey,
} from "../shared/permissions";
import type { AppDb } from "./db/client";
import { organizationMembers, organizationRoles, organizations } from "./db/schema";

export type Membership = {
  orgId: string;
  orgName: string;
  inviteCode: string;
  roleId: string | null;
  roleName: string | null;
  isAdmin: boolean;
  status: "pending" | "active" | "suspended";
  permissions: PermissionKey[];
};

/** 保存された JSON 配列から既知の権限キーだけを取り出す。 */
export function parseRolePermissions(value: string | null | undefined): PermissionKey[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return PERMISSION_KEYS.filter((key) => parsed.includes(key));
  } catch {
    return [];
  }
}

/**
 * ユーザーの組織参加を解決する。v1 は 1 ユーザー 1 組織だが、
 * スキーマは複数参加できるため active を優先して 1 件返す。
 */
export async function resolveMembership(db: AppDb, userId: string): Promise<Membership | null> {
  const rows = await db
    .select({
      orgId: organizationMembers.orgId,
      orgName: sql<string>`${organizations.name}`.as("org_name"),
      inviteCode: organizations.inviteCode,
      roleId: organizationMembers.roleId,
      roleName: sql<string>`${organizationRoles.name}`.as("role_name"),
      isAdmin: organizationRoles.isAdmin,
      permissions: organizationRoles.permissions,
      status: organizationMembers.status,
    })
    .from(organizationMembers)
    .innerJoin(organizations, eq(organizations.id, organizationMembers.orgId))
    .leftJoin(organizationRoles, eq(organizationRoles.id, organizationMembers.roleId))
    .where(eq(organizationMembers.userId, userId))
    .orderBy(
      sql`CASE ${organizationMembers.status} WHEN 'active' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END`,
      asc(organizationMembers.createdAt),
    )
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  return {
    orgId: row.orgId,
    orgName: row.orgName,
    inviteCode: row.inviteCode,
    roleId: row.roleId,
    roleName: row.roleName,
    isAdmin: !!row.isAdmin,
    status: row.status,
    permissions: parseRolePermissions(row.permissions),
  };
}
