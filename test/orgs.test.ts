import { describe, expect, test } from "vitest";
import {
  INVITE_CODE_LENGTH,
  generateInviteCode,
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
