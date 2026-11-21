import { describe, expect, test } from "vitest";
import {
  ADMIN_ROLE_PERMISSIONS,
  GENERAL_ROLE_PERMISSIONS,
  PERMISSION_KEYS,
  isOrgPermission,
  levelAllows,
  resolvePermissions,
} from "../src/shared/permissions";

describe("levelAllows", () => {
  test("view は閲覧と出欠だけ", () => {
    expect(levelAllows("view", "event.attend")).toBe(true);
    expect(levelAllows("view", "task.create")).toBe(false);
  });

  test("edit は作成・編集、manage は削除も", () => {
    expect(levelAllows("edit", "task.create")).toBe(true);
    expect(levelAllows("edit", "task.delete")).toBe(false);
    expect(levelAllows("manage", "task.delete")).toBe(true);
  });
});

describe("resolvePermissions", () => {
  test("owner は全キー", () => {
    expect(resolvePermissions({ role: "owner" })).toEqual([...PERMISSION_KEYS]);
  });

  test("所属組織が無い (guest) は権限なし", () => {
    expect(resolvePermissions({ role: "guest" })).toEqual([]);
    expect(resolvePermissions({ role: "guest", rolePermissions: GENERAL_ROLE_PERMISSIONS })).toEqual(
      [],
    );
  });

  test("Admin 役職は全キー (組織管理を含む)", () => {
    const keys = resolvePermissions({
      role: "guest",
      isAdmin: true,
      rolePermissions: ADMIN_ROLE_PERMISSIONS,
    });
    expect(keys).toEqual([...PERMISSION_KEYS]);
  });

  test("グループなしは全体スコープだけ", () => {
    expect(resolvePermissions({ role: "guest", rolePermissions: [] })).toEqual([]);
    const keys = resolvePermissions({
      role: "guest",
      rolePermissions: ["task.create", "news.create", "group.permission"],
    });
    expect(keys).toEqual(["news.create", "group.permission"]);
  });

  test("view は作成できない", () => {
    const keys = resolvePermissions({
      role: "guest",
      rolePermissions: GENERAL_ROLE_PERMISSIONS,
      level: "view",
      hasGroup: true,
    });
    expect(keys).toContain("event.attend");
    expect(keys).not.toContain("task.create");
  });

  test("manage は削除できるが news はできない", () => {
    const keys = resolvePermissions({
      role: "guest",
      rolePermissions: GENERAL_ROLE_PERMISSIONS,
      level: "manage",
      hasGroup: true,
    });
    expect(keys).toContain("task.delete");
    expect(keys).not.toContain("news.create");
  });

  test("役職の権限がグループ段階より狭ければ役職に従う", () => {
    const keys = resolvePermissions({
      role: "guest",
      rolePermissions: ["task.create"],
      level: "manage",
      hasGroup: true,
    });
    expect(keys).toContain("task.create");
    expect(keys).not.toContain("task.delete");
  });

  test("既定の役職は従来の facilitator / member の挙動を維持する", () => {
    expect(GENERAL_ROLE_PERMISSIONS).toContain("task.delete");
    expect(GENERAL_ROLE_PERMISSIONS).not.toContain("news.create");
    expect(GENERAL_ROLE_PERMISSIONS).not.toContain("group.permission");
    expect(ADMIN_ROLE_PERMISSIONS).toContain("news.create");
    expect(ADMIN_ROLE_PERMISSIONS).toContain("group.permission");
    expect(ADMIN_ROLE_PERMISSIONS).toContain("export.run");
  });

  test("組織管理権限は Admin 固定で、カスタム役職には付かない", () => {
    expect(isOrgPermission("member.approve")).toBe(true);
    expect(isOrgPermission("task.create")).toBe(false);
    const keys = resolvePermissions({
      role: "guest",
      rolePermissions: [...ADMIN_ROLE_PERMISSIONS, "member.approve"],
      level: "manage",
      hasGroup: true,
    });
    expect(keys).not.toContain("member.approve");
  });
});
