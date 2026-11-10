import { describe, expect, test } from "vitest";
import { compareDuePriority, type Task } from "../src/shared/tasks";
import { formatDue, formatDueWithWeekday, isOverdue, nowJst, quickDue, toDateTimeInput, weekdayJst } from "../src/shared/time";

describe("nowJst", () => {
  test("UTC を JST の YYYY-MM-DDTHH:mm にする", () => {
    expect(nowJst(Date.UTC(2026, 10, 8, 0, 0))).toBe("2026-11-08T09:00");
  });
});

describe("formatDue", () => {
  test("日時は M/D HH:mm", () => {
    expect(formatDue("2026-11-08T18:00")).toBe("11/8 18:00");
  });

  test("23:59 は日付だけ", () => {
    expect(formatDue("2026-11-08T23:59")).toBe("11/8");
  });
});

describe("weekdayJst", () => {
  test("2026-11-08 は日曜", () => {
    expect(weekdayJst("2026-11-08T18:00")).toBe("日");
  });

  test("2026-11-13 は金曜", () => {
    expect(weekdayJst("2026-11-13")).toBe("金");
  });
});

describe("formatDueWithWeekday", () => {
  test("曜日付きで M/D (曜) HH:mm", () => {
    expect(formatDueWithWeekday("2026-11-08T18:00")).toBe("11/8 (日) 18:00");
  });

  test("23:59 は曜日付き日付だけ", () => {
    expect(formatDueWithWeekday("2026-11-13T23:59")).toBe("11/13 (金)");
  });
});

describe("isOverdue", () => {
  test("現在より前なら true", () => {
    expect(isOverdue("2026-11-08T18:00", "2026-11-08T18:01")).toBe(true);
    expect(isOverdue("2026-11-08T18:00", "2026-11-08T17:59")).toBe(false);
    expect(isOverdue(null)).toBe(false);
  });
});

describe("toDateTimeInput", () => {
  test("日付のみは T23:59 を補う", () => {
    expect(toDateTimeInput("2026-11-08")).toBe("2026-11-08T23:59");
    expect(toDateTimeInput("2026-11-08T18:00:00")).toBe("2026-11-08T18:00");
    expect(toDateTimeInput(null)).toBe("");
  });
});

describe("quickDue", () => {
  test("今日は now の日付で時刻は 18:00", () => {
    expect(quickDue("today", "", "2026-11-08T09:00")).toBe("2026-11-08T18:00");
  });

  test("明日は now 基準で、時刻は current から引き継ぐ", () => {
    expect(quickDue("tomorrow", "2026-11-20T10:30", "2026-11-08T09:00")).toBe(
      "2026-11-09T10:30",
    );
  });

  test("今週末は直近の土曜 (日曜から)", () => {
    expect(quickDue("weekend", "", "2026-11-08T09:00")).toBe("2026-11-14T18:00");
  });

  test("今週末は土曜なら当日", () => {
    expect(quickDue("weekend", "", "2026-11-14T09:00")).toBe("2026-11-14T18:00");
  });

  test("来週は 7 日後", () => {
    expect(quickDue("nextweek", "", "2026-11-08T09:00")).toBe("2026-11-15T18:00");
  });
});

const makeTask = (dueDate: string | null, priority: "high" | "medium" | "low") =>
  ({
    id: dueDate ?? priority,
    title: "",
    description: null,
    status: "todo",
    priority,
    dueDate,
    assigneeIds: [],
    position: 0,
    labels: [],
    groupId: null,
    createdBy: null,
    createdAt: "",
    updatedAt: "",
    deletedAt: null,
  }) as Task;

describe("compareDuePriority", () => {
  test("期限の日時で比較する (なしは最後)", () => {
    expect(
      compareDuePriority(makeTask("2026-11-09T10:00", "low"), makeTask("2026-11-08T18:00", "high")),
    ).toBeGreaterThan(0);
    expect(compareDuePriority(makeTask(null, "high"), makeTask("2026-11-08T18:00", "low"))).toBeGreaterThan(0);
  });

  test("期限が同じなら優先度で比較する", () => {
    expect(
      compareDuePriority(makeTask("2026-11-08T18:00", "high"), makeTask("2026-11-08T18:00", "low")),
    ).toBeLessThan(0);
    expect(
      compareDuePriority(makeTask("2026-11-08T18:00", "low"), makeTask("2026-11-08T18:00", "high")),
    ).toBeGreaterThan(0);
    expect(compareDuePriority(makeTask(null, "medium"), makeTask(null, "medium"))).toBe(0);
  });
});
