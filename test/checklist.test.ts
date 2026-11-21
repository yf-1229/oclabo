import { describe, expect, test } from "vitest";
import { summarizeChecklist } from "../src/shared/tasks";

describe("summarizeChecklist", () => {
  test("件数と完了数を返す", () => {
    expect(summarizeChecklist([{ done: true }, { done: false }, { done: true }])).toEqual({
      total: 3,
      done: 2,
    });
  });

  test("空なら 0/0", () => {
    expect(summarizeChecklist([])).toEqual({ total: 0, done: 0 });
  });
});
