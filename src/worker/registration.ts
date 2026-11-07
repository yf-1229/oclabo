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
