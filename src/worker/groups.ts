import { and, eq } from "drizzle-orm";
import type { getDb } from "./db/client";
import { groupMembers } from "./db/schema";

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

export async function canAccessGroup(db: Db, user: User, groupId: string | null) {
  if (!groupId) return true;
  if (seesAllGroups(user)) return true;
  const [row] = await db
    .select({ groupId: groupMembers.groupId })
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, user.id)))
    .limit(1);
  return !!row;
}

export function parseGroupId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 100) : null;
}
