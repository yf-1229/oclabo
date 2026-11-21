import { describe, expect, test } from "vitest";
import {
  INVITE_APPROVAL_LABELS,
  INVITE_CODE_LENGTH,
  extractInviteCode,
  generateInviteCode,
  inviteJoinPath,
  inviteJoinUrl,
  joinMembershipStatus,
  normalizeInviteCode,
} from "../src/shared/orgs";
import { GENERAL_ROLE_PERMISSIONS, resolvePermissions } from "../src/shared/permissions";

describe("招待コード", () => {
  test("紛らわしい文字を使わず、指定の長さで作る", () => {
    const code = generateInviteCode();
    expect(code).toHaveLength(INVITE_CODE_LENGTH);
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]+$/);
    expect(generateInviteCode(6)).toHaveLength(6);
    // 連続で作っても同じ値になりにくい
    expect(generateInviteCode()).not.toBe(code);
  });

  test("入力を正規化し、明らかな不正は null", () => {
    expect(normalizeInviteCode(" abcd-efgh ")).toBe("ABCDEFGH");
    expect(normalizeInviteCode("abcd efgh")).toBe("ABCDEFGH");
    expect(normalizeInviteCode("")).toBeNull();
    expect(normalizeInviteCode("ab")).toBeNull();
    expect(normalizeInviteCode("あいうえお")).toBeNull();
    expect(normalizeInviteCode(null)).toBeNull();
    expect(normalizeInviteCode(123)).toBeNull();
  });
});

describe("グループ段階の既定値", () => {
  test("段階が未設定でも edit 相当 (作成はできて削除はできない)", () => {
    const keys = resolvePermissions({
      role: "guest",
      rolePermissions: GENERAL_ROLE_PERMISSIONS,
      hasGroup: true,
    });
    expect(keys).toContain("task.create");
    expect(keys).toContain("task.edit");
    expect(keys).not.toContain("task.delete");
  });
});

describe("招待リンク", () => {
  test("コードから参加 URL を作る (末尾スラッシュは落とす)", () => {
    expect(inviteJoinPath(" K7M2PQRT9X ")).toBe("/join/%20K7M2PQRT9X%20");
    expect(inviteJoinPath("K7M2PQRT9X")).toBe("/join/K7M2PQRT9X");
    expect(inviteJoinUrl("https://oclabo.example.com/", "K7M2PQRT9X")).toBe(
      "https://oclabo.example.com/join/K7M2PQRT9X",
    );
    expect(inviteJoinUrl("http://localhost:5173", "ABCD2345")).toBe(
      "http://localhost:5173/join/ABCD2345",
    );
  });

  test("貼り付けられたリンクや前後の空白からコードを取り出す", () => {
    expect(extractInviteCode("https://oclabo.example.com/join/K7M2PQRT9X")).toBe("K7M2PQRT9X");
    expect(extractInviteCode("http://localhost:5173/join/abcd2345?from=line")).toBe("ABCD2345");
    expect(extractInviteCode("  k7m2-pqrt9x ")).toBe("K7M2PQRT9X");
    expect(extractInviteCode("K7M2PQRT9X")).toBe("K7M2PQRT9X");
    expect(extractInviteCode("")).toBeNull();
    expect(extractInviteCode("https://example.com/")).toBeNull();
    expect(extractInviteCode(null)).toBeNull();
  });

  test("リンクの往復でコードが変わらない", () => {
    const code = generateInviteCode();
    expect(extractInviteCode(inviteJoinUrl("https://oclabo.example.com", code))).toBe(code);
  });

  test("参加の扱いは manual と auto の 2 つ", () => {
    expect(INVITE_APPROVAL_LABELS.manual).toContain("承認");
    expect(INVITE_APPROVAL_LABELS.auto).toContain("承認なし");
  });

  test("承認なし (auto) のグループだけ即時 active、既定は承認待ち", () => {
    expect(joinMembershipStatus("auto")).toBe("active");
    expect(joinMembershipStatus("manual")).toBe("pending");
    // 列が無い / 壊れた値でも安全側 (承認待ち) に倒す
    expect(joinMembershipStatus(null)).toBe("pending");
    expect(joinMembershipStatus(undefined)).toBe("pending");
  });
});
