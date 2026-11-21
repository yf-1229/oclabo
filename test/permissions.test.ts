import { describe, expect, test } from "vitest";
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_KEYS,
  applyOverrides,
  diffPermissions,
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

describe("applyOverrides", () => {
  test("allowed=false は初期値から削除する", () => {
    const result = applyOverrides(["task.create", "task.delete"], [
      { permission: "task.delete", allowed: false },
    ]);
    expect(result).toEqual(["task.create"]);
  });

  test("allowed=true は追加する", () => {
    const result = applyOverrides(["task.create"], [
      { permission: "task.delete", allowed: true },
    ]);
    expect(result).toEqual(["task.create", "task.delete"]);
  });
});

describe("diffPermissions", () => {
  test("初期値と同じキーは保存しない", () => {
    expect(diffPermissions(["task.create", "task.delete"], ["task.create", "task.delete"])).toEqual(
      [],
    );
  });

  test("追加と削除の差分だけを返す", () => {
    expect(diffPermissions(["task.create", "task.delete"], ["task.create"])).toEqual([
      { permission: "task.delete", allowed: false },
    ]);
    expect(diffPermissions(["task.create"], ["task.create", "news.create"])).toEqual([
      { permission: "news.create", allowed: true },
    ]);
  });
});

describe("resolvePermissions", () => {
  test("owner は全キー", () => {
    expect(resolvePermissions({ role: "owner" })).toEqual([...PERMISSION_KEYS]);
  });

  test("グループなしは全体スコープだけ", () => {
    expect(resolvePermissions({ role: "member" })).toEqual([]);
    expect(
      resolvePermissions({ role: "member", overrides: { member: ["news.create"] } }),
    ).toEqual(["news.create"]);
  });

  test("view は作成できない", () => {
    const keys = resolvePermissions({ role: "member", groupRole: "member", level: "view" });
    expect(keys).toContain("event.attend");
    expect(keys).not.toContain("task.create");
    expect(keys).not.toContain("comment.create");
  });

  test("コメントは edit で投稿、manage で削除できる", () => {
    const edit = resolvePermissions({ role: "member", groupRole: "member", level: "edit" });
    expect(edit).toContain("comment.create");
    expect(edit).not.toContain("comment.delete");
    const manage = resolvePermissions({ role: "member", groupRole: "member", level: "manage" });
    expect(manage).toContain("comment.create");
    expect(manage).toContain("comment.delete");
  });

  test("manage は削除できるが news はできない", () => {
    const keys = resolvePermissions({ role: "member", groupRole: "member", level: "manage" });
    expect(keys).toContain("task.delete");
    expect(keys).not.toContain("news.create");
  });

  test("グループファシリテーターは group.permission と manage 相当", () => {
    const keys = resolvePermissions({ role: "member", groupRole: "facilitator", level: "view" });
    expect(keys).toContain("group.permission");
    expect(keys).toContain("task.delete");
  });

  test("全体上限がグループ段階より狭ければ上限に従う", () => {
    const keys = resolvePermissions({
      role: "member",
      groupRole: "member",
      level: "manage",
      overrides: { member: ["task.create"] },
    });
    expect(keys).toContain("task.create");
    expect(keys).not.toContain("task.delete");
  });

  test("初期値は現在のメンバー挙動を維持する", () => {
    expect(DEFAULT_ROLE_PERMISSIONS.member).toContain("task.delete");
    expect(DEFAULT_ROLE_PERMISSIONS.member).not.toContain("news.create");
    expect(DEFAULT_ROLE_PERMISSIONS.facilitator).toContain("news.create");
    expect(DEFAULT_ROLE_PERMISSIONS.facilitator).not.toContain("export.run");
  });
});
