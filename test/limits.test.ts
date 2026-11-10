import { describe, expect, it } from "vitest";
import { TEXT_LIMITS } from "../src/shared/limits";
import { decisionInput, fileDocumentInput, minuteInput, taskInput } from "../src/worker/validation";

const maxOf = (schema: { safeParse: (v: unknown) => { success: boolean } }, build: (n: number) => unknown, limit: number) => {
  expect(schema.safeParse(build(limit)).success).toBe(true);
  expect(schema.safeParse(build(limit + 1)).success).toBe(false);
};

describe("validation limits match shared constants", () => {
  it("task description", () => {
    maxOf(
      taskInput,
      (n) => ({ title: "t", description: "a".repeat(n), groupId: "g1" }),
      TEXT_LIMITS.taskDescription,
    );
  });

  it("decision body", () => {
    maxOf(
      decisionInput,
      (n) => ({ title: "t", body: "a".repeat(n), decidedAt: "2026-01-01", groupId: "g1" }),
      TEXT_LIMITS.decisionBody,
    );
  });

  it("minute body", () => {
    maxOf(
      minuteInput,
      (n) => ({ title: "t", heldAt: "2026-01-01", url: "https://notion.so/a", bodyMarkdown: "a".repeat(n), groupId: "g1" }),
      TEXT_LIMITS.minuteBody,
    );
  });

  it("document body", () => {
    maxOf(
      fileDocumentInput,
      (n) => ({ filename: "f", bodyMarkdown: "a".repeat(n), groupId: "g1" }),
      TEXT_LIMITS.documentBody,
    );
  });
});
