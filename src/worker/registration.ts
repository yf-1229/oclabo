import { eq } from "drizzle-orm";
import type { AppDb } from "./db/client";
import { organizationMembers, user } from "./db/schema";
import { findOrgByInviteCode, generalRoleId } from "./orgs";

export type InitialUser = {
  role: "owner" | "guest";
  status: "active" | "pending";
  emailVerified?: true;
};

/** 新規登録は guest/pending。オーナーだけ owner/active、共有ゲストは確認済みで active。 */
export function initialUserFields(
  email: string,
  ownerEmail: string | undefined,
  guestEmail: string,
): InitialUser {
  const normalized = email.trim().toLowerCase();
  if (normalized === guestEmail) {
    return { role: "guest", status: "active", emailVerified: true };
  }
  const isOwner = !!ownerEmail && normalized === ownerEmail;
  return { role: isOwner ? "owner" : "guest", status: isOwner ? "active" : "pending" };
}

/**
 * 新規登録時の初期値。有効な組織の招待コードがあるときだけ `active` にして
 * 手動承認を飛ばす。オーナー・共有ゲストの既存特例が優先。
 */
export async function resolveSignupFields(
  db: AppDb,
  email: string,
  inviteCode: string | null | undefined,
  ownerEmail: string | undefined,
  guestEmail: string,
): Promise<InitialUser> {
  const fields = initialUserFields(email, ownerEmail, guestEmail);
  if (fields.status === "active") return fields;
  if (!(await findOrgByInviteCode(db, inviteCode))) return fields;
  return { ...fields, status: "active" };
}

/**
 * 招待コードで組織へ参加させる。承認済みと同じく active + 既定役職で入れる。
 * コードが無効なら null を返し、何も書き換えない。
 */
export async function joinInvitedOrg(
  db: AppDb,
  userId: string,
  inviteCode: string | null | undefined,
) {
  const org = await findOrgByInviteCode(db, inviteCode);
  if (!org) return null;
  const now = new Date();
  const membership = {
    orgId: org.id,
    userId,
    roleId: await generalRoleId(db, org.id),
    status: "active" as const,
    createdAt: now,
    updatedAt: now,
  };
  await db.batch([
    db.insert(organizationMembers).values(membership).onConflictDoNothing(),
    db.update(user).set({ status: "active", updatedAt: now }).where(eq(user.id, userId)),
  ]);
  return { org, membership };
}
