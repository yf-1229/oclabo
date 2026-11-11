import { describe, expect, test } from "vitest";
import { isNotification, MCP_TOOLS } from "../src/worker/mcp";

describe("MCP_TOOLS", () => {
  test("ツール名が重複しない (Claude が識別子として使う)", () => {
    const names = MCP_TOOLS.map((tool) => tool.name);
    expect(new Set(names).size).toBe(names.length);
  });

  test("必須引数が設定されている", () => {
    const byName = new Map(MCP_TOOLS.map((tool) => [tool.name, tool]));
    expect(byName.get("create_task")?.inputSchema.required).toContain("groupId");
    expect(byName.get("create_task")?.inputSchema.required).toContain("title");
    expect(byName.get("update_task")?.inputSchema.required).toContain("id");
    expect(byName.get("list_tasks")?.inputSchema.required).toContain("groupId");
    expect(byName.get("set_my_attendance")?.inputSchema.required).toContain("id");
    expect(byName.get("set_my_attendance")?.inputSchema.required).toContain("status");
    expect(byName.get("my_info")?.inputSchema.required).toBeUndefined();
  });

  test("担当者指定のために members ツールが存在する", () => {
    const names = MCP_TOOLS.map((tool) => tool.name);
    expect(names).toContain("my_info");
    expect(names).toContain("list_group_members");
    expect(names).toContain("create_task");
    expect(names).toContain("set_my_attendance");
  });

  test("各ツールに説明とスキーマがある", () => {
    for (const tool of MCP_TOOLS) {
      expect(tool.description.length).toBeGreaterThan(0);
      expect(tool.inputSchema.type).toBe("object");
    }
  });
});

describe("isNotification", () => {
  test("id が無いものだけ通知", () => {
    expect(isNotification({ method: "notifications/initialized" })).toBe(true);
    expect(isNotification({ id: null, method: "ping" })).toBe(true);
    expect(isNotification({ id: 1, method: "ping" })).toBe(false);
    expect(isNotification({ id: "abc", method: "tools/list" })).toBe(false);
  });
});
