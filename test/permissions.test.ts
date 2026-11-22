import { describe, expect, test } from "vitest";
import {
  ADMIN_PERMISSION_KEYS,
  CONFIGURABLE_PERMISSION_KEYS,
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_KEYS,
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

  test("Admin 役職は組織管理を含む全キー", () => {
    const keys = resolvePermissions({ role: "guest", isAdmin: true });
    expect(keys).toEqual([...PERMISSION_KEYS]);
    for (const key of ADMIN_PERMISSION_KEYS) expect(keys).toContain(key);
  });

  test("役職が無い (Guest) は権限なし", () => {
    expect(resolvePermissions({ role: "guest" })).toEqual([]);
    expect(resolvePermissions({ role: "guest", rolePermissions: [] })).toEqual([]);
  });

  test("グループなしは全体スコープだけ", () => {
    expect(
      resolvePermissions({ role: "guest", rolePermissions: ["news.create", "task.create"] }),
    ).toEqual(["news.create"]);
  });

  test("view は作成できない", () => {
    const keys = resolvePermissions({
      role: "guest",
      rolePermissions: DEFAULT_ROLE_PERMISSIONS.general,
      level: "view",
    });
    expect(keys).toContain("event.attend");
    expect(keys).not.toContain("task.create");
    expect(keys).not.toContain("comment.create");
  });

  test("コメントは edit で投稿、manage で削除できる", () => {
    const edit = resolvePermissions({
      role: "guest",
      rolePermissions: DEFAULT_ROLE_PERMISSIONS.general,
      level: "edit",
    });
    expect(edit).toContain("comment.create");
    expect(edit).not.toContain("comment.delete");
    const manage = resolvePermissions({
      role: "guest",
      rolePermissions: DEFAULT_ROLE_PERMISSIONS.general,
      level: "manage",
    });
    expect(manage).toContain("comment.create");
    expect(manage).toContain("comment.delete");
  });

  test("manage は削除できるが news はできない", () => {
    const keys = resolvePermissions({
      role: "guest",
      rolePermissions: DEFAULT_ROLE_PERMISSIONS.general,
      level: "manage",
    });
    expect(keys).toContain("task.delete");
    expect(keys).not.toContain("news.create");
  });

  test("カスタム役職は Admin 固定キーを含められない", () => {
    const keys = resolvePermissions({
      role: "guest",
      rolePermissions: [...ADMIN_PERMISSION_KEYS, "group.permission", "task.create"],
      level: "manage",
    });
    expect(keys).toEqual(["task.create"]);
  });

  test("役職の権限がグループ段階より狭ければ権限に従う", () => {
    const keys = resolvePermissions({
      role: "guest",
      rolePermissions: ["task.create"],
      level: "manage",
    });
    expect(keys).toContain("task.create");
    expect(keys).not.toContain("task.delete");
  });

  test("既定の一般役職は導入前のメンバー挙動を維持する", () => {
    expect(DEFAULT_ROLE_PERMISSIONS.general).toContain("task.delete");
    expect(DEFAULT_ROLE_PERMISSIONS.general).not.toContain("news.create");
    expect(DEFAULT_ROLE_PERMISSIONS.general).not.toContain("export.run");
    expect(DEFAULT_ROLE_PERMISSIONS.general).not.toContain("goWithMe.reindex");
    for (const key of ADMIN_PERMISSION_KEYS) {
      expect(CONFIGURABLE_PERMISSION_KEYS).not.toContain(key);
      expect(DEFAULT_ROLE_PERMISSIONS.general).not.toContain(key);
    }
  });
});
