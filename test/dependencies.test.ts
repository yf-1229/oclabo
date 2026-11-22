import { describe, expect, it } from "vitest";
import {
  DEPENDENCY_ERRORS,
  openDependencyCount,
  type TaskDependencyRef,
} from "../src/shared/tasks";
import { createsCycle } from "../src/worker/tasks/dependencies";
import { dependencyInput } from "../src/worker/validation";

const ref = (id: string, status: TaskDependencyRef["status"]): TaskDependencyRef => ({
  id,
  title: id,
  status,
  groupId: "g1",
});

describe("createsCycle", () => {
  it("自己参照は循環", () => {
    expect(createsCycle([], "a", "a")).toBe(true);
  });

  it("依存先から戻れるなら循環", () => {
    // a は b を待つ。b に a を待たせると循環する。
    expect(createsCycle([{ taskId: "a", dependsOnTaskId: "b" }], "b", "a")).toBe(true);
  });

  it("間接的な循環も深さ優先で検出する", () => {
    const edges = [
      { taskId: "a", dependsOnTaskId: "b" },
      { taskId: "b", dependsOnTaskId: "c" },
      { taskId: "c", dependsOnTaskId: "d" },
    ];
    expect(createsCycle(edges, "d", "a")).toBe(true);
    expect(createsCycle(edges, "b", "d")).toBe(false);
  });

  it("無関係な依存は循環しない", () => {
    expect(createsCycle([{ taskId: "x", dependsOnTaskId: "y" }], "a", "b")).toBe(false);
  });

  it("既存の循環があっても走査が止まらない", () => {
    const edges = [
      { taskId: "a", dependsOnTaskId: "b" },
      { taskId: "b", dependsOnTaskId: "a" },
    ];
    expect(createsCycle(edges, "c", "a")).toBe(false);
  });
});

describe("openDependencyCount", () => {
  it("未完了 (done 以外) の依存だけを数える", () => {
    expect(
      openDependencyCount([ref("a", "todo"), ref("b", "done"), ref("c", "doing")]),
    ).toBe(2);
  });

  it("依存がなければ 0", () => {
    expect(openDependencyCount([])).toBe(0);
  });
});

describe("依存のエラー文言", () => {
  it("循環は日本語で説明する", () => {
    expect(DEPENDENCY_ERRORS.cycle.code).toBe("dependency_cycle");
    expect(DEPENDENCY_ERRORS.cycle.message).toBe("依存関係が循環するため追加できません");
  });
});

describe("dependencyInput", () => {
  it("依存先の ID を必須にする", () => {
    expect(dependencyInput.safeParse({ dependsOnTaskId: "t1" }).success).toBe(true);
    expect(dependencyInput.safeParse({ dependsOnTaskId: "" }).success).toBe(false);
    expect(dependencyInput.safeParse({}).success).toBe(false);
    expect(dependencyInput.safeParse({ dependsOnTaskId: "t1", extra: true }).success).toBe(false);
  });
});
