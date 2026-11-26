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
 * ユーザーの組織参加をすべて解決する。active → pending → suspended の順、
 * 同じ状態内は参加が古い順。アクティブ組織が未指定のときは先頭を使う。
 */
export async function resolveMemberships(db: AppDb, userId: string): Promise<Membership[]> {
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
    );

  return rows.map((row) => ({
    orgId: row.orgId,
    orgName: row.orgName,
    inviteCode: row.inviteCode,
    roleId: row.roleId,
    roleName: row.roleName,
    isAdmin: !!row.isAdmin,
    status: row.status,
    permissions: parseRolePermissions(row.permissions),
  }));
}

/** セッションに保存された組織を優先し、無ければ既存どおり active の最古を選ぶ。 */
export function pickActiveMembership(
  memberships: Membership[],
  activeOrgId: string | null | undefined,
): Membership | null {
  if (activeOrgId) {
    const chosen = memberships.find((membership) => membership.orgId === activeOrgId);
    if (chosen) return chosen;
  }
  return memberships[0] ?? null;
}

/**
 * 既定の 1 組織だけを解決する旧来の入口。カレンダー同期・ダイジェストなど、
 * リクエスト外でアクティブ組織が決まらないバックグラウンド処理用。
 */
export async function resolveMembership(db: AppDb, userId: string): Promise<Membership | null> {
  return pickActiveMembership(await resolveMemberships(db, userId), null);
}
