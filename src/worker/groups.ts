import { and, asc, eq, inArray, type AnyColumn } from "drizzle-orm";
import type { AppDb } from "./db/client";
import { groupMembers, groups, user } from "./db/schema";

type User = { id: string; role?: string; isAdmin?: boolean; orgId?: string | null };

/** owner and Admin see every group; other members only their own. */
export function seesAllGroups(user: User) {
  return user.role === "owner" || user.isAdmin === true;
}

export async function assignedGroupIds(db: AppDb, userId: string, orgId?: string | null) {
  if (orgId) {
    const rows = await db
      .select({ groupId: groupMembers.groupId })
      .from(groupMembers)
      .innerJoin(groups, eq(groups.id, groupMembers.groupId))
      .where(and(eq(groupMembers.userId, userId), eq(groups.orgId, orgId)));
    return rows.map((row) => row.groupId);
  }
  const rows = await db
    .select({ groupId: groupMembers.groupId })
    .from(groupMembers)
    .where(eq(groupMembers.userId, userId));
  return rows.map((row) => row.groupId);
}

/**
 * 行の org_id をアクティブ組織で絞る。組織が未解決 (バックグラウンド/内部呼び出し)
 * なら絞らない。一覧クエリにそのまま足せる。
 */
export function orgScope(column: AnyColumn, orgId: string | null | undefined) {
  return orgId ? eq(column, orgId) : undefined;
}

/** 組織に属するグループ ID。アクティブ組織の境界を作るのに使う。 */
export async function orgGroupIds(db: AppDb, orgId: string | null | undefined) {
  if (!orgId) return [];
  const rows = await db
    .select({ id: groups.id })
    .from(groups)
    .where(eq(groups.orgId, orgId));
  return rows.map((row) => row.id);
}

/** 行の org_id が現在の組織と一致するか。org 未解決の内部呼び出しは素通し。 */
export function inOrg(user: { orgId?: string | null }, orgId: string | null | undefined) {
  return !user.orgId || orgId === user.orgId;
}

/** owner/Admin は null (全員)、それ以外は自分と同じグループの人だけ。 */
export async function visibleMemberIds(db: AppDb, user: User): Promise<string[] | null> {
  if (seesAllGroups(user)) return null;
  const groupIds = await assignedGroupIds(db, user.id, user.orgId);
  if (groupIds.length === 0) return [user.id];
  const rows = await db
    .select({ userId: groupMembers.userId })
    .from(groupMembers)
    .where(inArray(groupMembers.groupId, groupIds));
  return [...new Set([user.id, ...rows.map((row) => row.userId)])];
}

export async function visibleUserIdSet(db: AppDb, user: User): Promise<Set<string> | null> {
  const ids = await visibleMemberIds(db, user);
  return ids ? new Set(ids) : null;
}

/** 可視範囲外のユーザー ID は返さない。null は全員可視。 */
export function scrubUserId(id: string, visible: Set<string> | null): string | null {
  return !visible || visible.has(id) ? id : null;
}

/** 全員に公開のグループは、未所属でも閲覧できる (同じ組織内に限る)。 */
export async function isPublicGroup(db: AppDb, groupId: string): Promise<boolean> {
  const [row] = await db
    .select({ isPublic: groups.isPublic })
    .from(groups)
    .where(eq(groups.id, groupId))
    .limit(1);
  return !!row?.isPublic;
}

export async function canAccessGroup(db: AppDb, user: User, groupId: string | null) {
  if (!groupId) return true;
  const [group] = await db
    .select({ orgId: groups.orgId, isPublic: groups.isPublic })
    .from(groups)
    .where(eq(groups.id, groupId))
    .limit(1);
  if (!group) return false;
  // 別組織のグループは owner/Admin でも見えない。orgId 未解決の内部呼び出しだけ素通し。
  if (user.orgId && group.orgId !== user.orgId) return false;
  if (seesAllGroups(user)) return true;
  const [row] = await db
    .select({ groupId: groupMembers.groupId })
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, user.id)))
    .limit(1);
  if (row) return true;
  return group.isPublic;
}

export function parseGroupId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 100) : null;
}

/** グループのメンバー一覧 (ID・名前)。外部 LLM 操作 API の担当者解決にも使う。 */
export async function groupMemberSummaries(
  db: AppDb,
  current: User,
  groupId: string,
): Promise<Array<{ id: string; name: string }> | null> {
  if (!(await canAccessGroup(db, current, groupId))) return null;
  const rows = await db
    .select({ id: user.id, name: user.name })
    .from(groupMembers)
    .leftJoin(user, eq(user.id, groupMembers.userId))
    .where(and(eq(groupMembers.groupId, groupId), eq(user.status, "active")))
    .orderBy(asc(user.name));
  // where が user 側の列にもあるため、NULL のまま落ちた行は無いはずだが型上は null 可。
  return rows.map((row) => ({ id: row.id ?? "", name: row.name ?? "不明" })).filter((row) => row.id);
}
