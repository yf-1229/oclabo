import { and, asc, eq, inArray, ne } from "drizzle-orm";
import type { AssigneeSelector } from "../shared/tasks";
import type { AppRole } from "../shared/tasks";
import type { getDb } from "./db/client";
import {
  groupMembers,
  groups,
  organizationMembers,
  organizationRoles,
  user,
} from "./db/schema";
import { activeMembership, includesOwner, seesAllGroups as orgSeesAllGroups } from "./orgs";

type Db = ReturnType<typeof getDb>;
type User = { id: string; role: AppRole };

/** owner と組織の Admin は組織内の全グループを見られる。 */
export async function seesAllGroups(db: Db, user: User) {
  return orgSeesAllGroups(db, user);
}

/**
 * そのユーザーが見てよいグループ ID。null は全グループ (owner)。
 * 所属組織が無ければ空配列 (何も見えない)。
 */
export async function orgGroupIds(db: Db, user: User): Promise<string[] | null> {
  const membership = await activeMembership(db, user.id);
  // owner も自分の所属組織があればその組織のグループだけを見る (運営用の全社ビューは
  // 履歴や監査から辿る)。所属が無い owner だけが全グループを見られる。
  if (!membership) return user.role === "owner" ? null : [];
  const rows = await db
    .select({ id: groups.id })
    .from(groups)
    .where(eq(groups.orgId, membership.orgId));
  return rows.map((row) => row.id);
}

export async function assignedGroupIds(db: Db, userId: string) {
  const rows = await db
    .select({ groupId: groupMembers.groupId })
    .from(groupMembers)
    .where(eq(groupMembers.userId, userId));
  return rows.map((row) => row.groupId);
}

/** owner/Admin は null (全員)、それ以外は自分と同じグループの人だけ。 */
export async function visibleMemberIds(db: Db, user: User): Promise<string[] | null> {
  if (await seesAllGroups(db, user)) return null;
  const groupIds = await assignedGroupIds(db, user.id);
  if (groupIds.length === 0) return [user.id];
  const rows = await db
    .select({ userId: groupMembers.userId })
    .from(groupMembers)
    .where(inArray(groupMembers.groupId, groupIds));
  return [...new Set([user.id, ...rows.map((row) => row.userId)])];
}

export async function visibleUserIdSet(db: Db, user: User): Promise<Set<string> | null> {
  const ids = await visibleMemberIds(db, user);
  return ids ? new Set(ids) : null;
}

/** 可視範囲外のユーザー ID は返さない。null は全員可視。 */
export function scrubUserId(id: string, visible: Set<string> | null): string | null {
  return !visible || visible.has(id) ? id : null;
}

/** グループがそのユーザーの所属組織のものか。owner は常に true。 */
export async function groupInOrg(db: Db, user: User, groupId: string): Promise<boolean> {
  if (user.role === "owner") return true;
  const membership = await activeMembership(db, user.id);
  if (!membership) return false;
  const [row] = await db
    .select({ orgId: groups.orgId })
    .from(groups)
    .where(eq(groups.id, groupId))
    .limit(1);
  return !!row && row.orgId === membership.orgId;
}

export async function isPublicGroup(db: Db, groupId: string): Promise<boolean> {
  const [row] = await db
    .select({ isPublic: groups.isPublic })
    .from(groups)
    .where(eq(groups.id, groupId))
    .limit(1);
  return !!row?.isPublic;
}

export async function canAccessGroup(db: Db, user: User, groupId: string | null) {
  if (!groupId) return true;
  // 組織外のグループには触れない (owner は全組織を見られる)。
  if (!(await groupInOrg(db, user, groupId))) return false;
  if (await seesAllGroups(db, user)) return true;
  const [row] = await db
    .select({ groupId: groupMembers.groupId })
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, user.id)))
    .limit(1);
  if (row) return true;
  return isPublicGroup(db, groupId);
}

export function parseGroupId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 100) : null;
}

/**
 * 担当者のワイルドカード。owner は owner、Admin 役職は facilitator、
 * それ以外の組織メンバーは member として扱う。
 */
export function assigneeSelectors(
  userRole: AppRole,
  isAdmin: boolean | null | undefined,
): AssigneeSelector[] {
  if (userRole === "owner") return ["owner"];
  return [isAdmin ? "facilitator" : "member"];
}

/** グループのメンバー一覧 (ID・名前)。外部 LLM 操作 API の担当者解決にも使う。 */
export async function groupMemberSummaries(
  db: Db,
  current: User,
  groupId: string,
): Promise<Array<{ id: string; name: string }> | null> {
  if (!(await canAccessGroup(db, current, groupId))) return null;
  const rows = await db
    .select({ id: user.id, name: user.name, userRole: user.role })
    .from(groupMembers)
    .innerJoin(user, eq(user.id, groupMembers.userId))
    .where(and(eq(groupMembers.groupId, groupId), eq(user.status, "active")))
    .orderBy(asc(user.name));
  // owner アカウントは owner 自身が見るとき以外は出さない。
  return rows
    .filter((row) => includesOwner(current) || row.userRole !== "owner")
    .map((row) => ({ id: row.id, name: row.name }));
}

/** 組織のメンバー (表示用) を引く。owner は owner 自身が見るときだけ含める。 */
export async function organizationMemberDisplay(
  db: Db,
  orgId: string,
  viewer: User,
): Promise<Array<{ id: string; name: string; role: string; selectors: AssigneeSelector[] }>> {
  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      userRole: user.role,
      roleName: organizationRoles.name,
      isAdmin: organizationRoles.isAdmin,
    })
    .from(organizationMembers)
    .innerJoin(user, eq(user.id, organizationMembers.userId))
    .leftJoin(organizationRoles, eq(organizationRoles.id, organizationMembers.roleId))
    .where(
      and(
        eq(organizationMembers.orgId, orgId),
        eq(organizationMembers.status, "active"),
        eq(user.status, "active"),
        ne(user.email, ""),
      ),
    )
    .orderBy(asc(user.name));
  return rows
    .filter((row) => includesOwner(viewer) || row.userRole !== "owner")
    .map((row) => ({
      id: row.id,
      name: row.name,
      role:
        row.userRole === "owner" ? "オーナー" : row.isAdmin ? "Admin" : (row.roleName ?? "メンバー"),
      selectors: assigneeSelectors(row.userRole, row.isAdmin),
    }));
}
