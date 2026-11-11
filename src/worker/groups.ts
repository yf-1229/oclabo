import { and, asc, eq, inArray, ne } from "drizzle-orm";
import type { getDb } from "./db/client";
import { groupMembers, groups, user } from "./db/schema";

type Db = ReturnType<typeof getDb>;
type User = { id: string; role: string };

/** owner and facilitator see every group; members only their own. */
export function seesAllGroups(user: User) {
  return user.role === "owner" || user.role === "facilitator";
}

export async function assignedGroupIds(db: Db, userId: string) {
  const rows = await db
    .select({ groupId: groupMembers.groupId })
    .from(groupMembers)
    .where(eq(groupMembers.userId, userId));
  return rows.map((row) => row.groupId);
}

/** owner/facilitator は null (全員)、member は自分と同じグループの人だけ。 */
export async function visibleMemberIds(db: Db, user: User): Promise<string[] | null> {
  if (seesAllGroups(user)) return null;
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

/** 全員に公開のグループは、未所属でも閲覧できる。 */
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
  if (seesAllGroups(user)) return true;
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

/** グループのメンバー一覧 (ID・名前)。外部 LLM 操作 API の担当者解決にも使う。 */
export async function groupMemberSummaries(
  db: Db,
  current: User,
  groupId: string,
): Promise<Array<{ id: string; name: string }> | null> {
  if (!(await canAccessGroup(db, current, groupId))) return null;
  const rows = await db
    .select({ id: user.id, name: user.name })
    .from(groupMembers)
    .leftJoin(user, eq(user.id, groupMembers.userId))
    .where(
      and(
        eq(groupMembers.groupId, groupId),
        eq(user.status, "active"),
        ne(user.role, "guest"),
      ),
    )
    .orderBy(asc(user.name));
  // where が user 側の列にもあるため、NULL のまま落ちた行は無いはずだが型上は null 可。
  return rows.map((row) => ({ id: row.id ?? "", name: row.name ?? "不明" })).filter((row) => row.id);
}
