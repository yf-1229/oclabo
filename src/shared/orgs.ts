/** 組織・役職・メンバーシップの共有型。Worker とクライアントで同じ形を使う。 */

import type { PermissionKey } from "./permissions";

export type Organization = {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
};

export type OrganizationRole = {
  id: string;
  orgId: string;
  name: string;
  permissions: PermissionKey[];
  position: number;
  /** Admin 役職 (削除不可・組織管理権限を持つ)。 */
  isAdmin: boolean;
};

export type MembershipStatus = "pending" | "active" | "suspended";

/** ログイン中のユーザーから見た自分の所属組織。 */
export type MyOrg = {
  org: Organization;
  membership: {
    status: MembershipStatus;
    roleId: string | null;
    roleName: string | null;
    isAdmin: boolean;
  };
  /** Admin のときだけ招待コードが入る。 */
  inviteCode: string | null;
};

/** 組織のメンバー一覧の 1 行。owner アカウントは owner 自身が見たときだけ含まれる。 */
export type OrgMember = {
  userId: string;
  name: string;
  email: string;
  status: MembershipStatus;
  emailVerified: boolean;
  roleId: string | null;
  roleName: string | null;
  isAdmin: boolean;
  createdAt: string;
};

/** 招待コードの文字。紛らわしい 0/O/1/I は使わない。 */
const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const INVITE_CODE_LENGTH = 10;

/** 推測困難な招待コードを作る。 */
export function generateInviteCode(length = INVITE_CODE_LENGTH): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let code = "";
  for (const byte of bytes) code += INVITE_ALPHABET[byte % INVITE_ALPHABET.length];
  return code;
}

/** 入力された招待コードを正規化する。空文字なら null。 */
export function normalizeInviteCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.replace(/[\s-]/g, "").toUpperCase();
  if (!/^[A-Z0-9]{4,24}$/.test(code)) return null;
  return code;
}
