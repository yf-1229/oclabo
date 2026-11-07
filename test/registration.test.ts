import { describe, expect, test } from "vitest";
import { initialUserFields } from "../src/worker/registration";

const owner = "owner@example.com";
const guest = "guest@example.com";

describe("initialUserFields", () => {
  test("新規登録は guest/pending", () => {
    expect(initialUserFields("new@example.com", owner, guest)).toEqual({
      role: "guest",
      status: "pending",
    });
  });

  test("オーナーは owner/active", () => {
    expect(initialUserFields("OWNER@example.com", owner, guest)).toEqual({
      role: "owner",
      status: "active",
    });
  });

  test("共有ゲストは guest/active で確認済み", () => {
    expect(initialUserFields("guest@example.com", owner, guest)).toEqual({
      role: "guest",
      status: "active",
      emailVerified: true,
    });
  });
});
