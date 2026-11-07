import { describe, expect, test } from "vitest";
import { scrubUserId } from "../src/worker/groups";

describe("scrubUserId", () => {
  test("可視メンバーの ID はそのまま返す", () => {
    expect(scrubUserId("u1", new Set(["u1"]))).toBe("u1");
  });

  test("可視範囲外の ID は null", () => {
    expect(scrubUserId("u2", new Set(["u1"]))).toBeNull();
  });

  test("owner/facilitator (null) は全員そのまま", () => {
    expect(scrubUserId("u2", null)).toBe("u2");
  });
});
