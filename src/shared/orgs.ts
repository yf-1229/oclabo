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

/**
 * 招待から参加したときの扱い。
 * - `manual` (既定): Admin の承認待ち (`pending`) になる。
 * - `auto`: 身内だけで使う小さいグループ向け。参加と同時に `active` になる。
 */
export type InviteApproval = "manual" | "auto";

export const INVITE_APPROVAL_LABELS: Record<InviteApproval, string> = {
  manual: "承認制",
  auto: "承認なし",
};

/**
 * 招待から参加したときの membership の初期状態。
 * 承認なし (`auto`) のグループだけ、その場で `active` になる。既定は承認待ち。
 */
export function joinMembershipStatus(approval: InviteApproval | null | undefined): MembershipStatus {
  return approval === "auto" ? "active" : "pending";
}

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
  /** Admin のときだけ参加の扱いが入る。 */
  inviteApproval: InviteApproval | null;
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

/** 招待リンクのパス。グループの外に共有する前提なので、ドメインは呼び出し側で足す。 */
export function inviteJoinPath(code: string): string {
  return `/join/${encodeURIComponent(code)}`;
}

/** 招待リンクの完全な URL (クリップボード用)。origin は window.location.origin など。 */
export function inviteJoinUrl(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, "")}${inviteJoinPath(code)}`;
}

/** リンクや貼り付けから招待コードを取り出す。前後の空白・URL・小文字を許す。 */
export function extractInviteCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const joined = trimmed.match(/\/join\/([^/?#\s]+)/i);
  if (joined?.[1]) return normalizeInviteCode(decodeURIComponent(joined[1]));
  return normalizeInviteCode(trimmed);
}
