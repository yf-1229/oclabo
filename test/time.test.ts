import { describe, expect, test } from "vitest";
import { compareDuePriority, type Task } from "../src/shared/tasks";
import {
  dueDatePart,
  dueTimePart,
  formatDue,
  isOverdue,
  joinDue,
  nowJst,
  quickDue,
  toDateTimeInput,
  weekdayJst,
} from "../src/shared/time";

describe("nowJst", () => {
  test("UTC を JST の YYYY-MM-DDTHH:mm にする", () => {
    expect(nowJst(Date.UTC(2026, 10, 8, 0, 0))).toBe("2026-11-08T09:00");
  });
});

describe("weekdayJst", () => {
  test("曜日を返す", () => {
    expect(weekdayJst("2026-11-08")).toBe("日");
    expect(weekdayJst("2026-11-13")).toBe("金");
    expect(weekdayJst("2026-11-14")).toBe("土");
  });
});

describe("formatDue", () => {
  test("日時は M/D (曜) HH:mm", () => {
    expect(formatDue("2026-11-08T18:00")).toBe("11/8 (日) 18:00");
  });

  test("23:59 は日付だけ", () => {
    expect(formatDue("2026-11-08T23:59")).toBe("11/8 (日)");
  });

  test("日付のみの値も日付だけ", () => {
    expect(formatDue("2026-11-08")).toBe("11/8 (日)");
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
  test("今日は now の日付・日付のみ", () => {
    expect(quickDue("today", "2026-11-08T09:00")).toBe("2026-11-08");
  });

  test("明日は now 基準の翌日", () => {
    expect(quickDue("tomorrow", "2026-11-08T09:00")).toBe("2026-11-09");
  });

  test("今週末は直近の土曜 (日曜から)", () => {
    expect(quickDue("weekend", "2026-11-08T09:00")).toBe("2026-11-14");
  });

  test("今週末は土曜なら当日", () => {
    expect(quickDue("weekend", "2026-11-14T09:00")).toBe("2026-11-14");
  });

  test("来週は直近の月曜", () => {
    expect(quickDue("nextweek", "2026-11-10T09:00")).toBe("2026-11-16");
  });

  test("来週は月曜なら翌週の月曜", () => {
    expect(quickDue("nextweek", "2026-11-09T09:00")).toBe("2026-11-16");
  });
});

const task = (dueDate: string | null, priority: Task["priority"]): Task =>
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
    expect(compareDuePriority(task("2026-11-09T10:00", "low"), task("2026-11-08T18:00", "high"))).toBe(1);
    expect(compareDuePriority(task(null, "high"), task("2026-11-08T18:00", "low"))).toBe(1);
  });

  test("期限が同じなら優先度で比較する", () => {
    expect(compareDuePriority(task("2026-11-08T18:00", "high"), task("2026-11-08T18:00", "low"))).toBeLessThan(0);
    expect(compareDuePriority(task("2026-11-08T18:00", "low"), task("2026-11-08T18:00", "high"))).toBeGreaterThan(0);
    expect(compareDuePriority(task(null, "medium"), task(null, "medium"))).toBe(0);
  });
});

describe("dueDatePart / dueTimePart / joinDue", () => {
  test("日付と時刻を分割・結合できる", () => {
    expect(dueDatePart("2026-11-08T18:00")).toBe("2026-11-08");
    expect(dueTimePart("2026-11-08T18:00")).toBe("18:00");
    expect(dueTimePart("2026-11-08")).toBe("");
    expect(joinDue("2026-11-08", "18:00")).toBe("2026-11-08T18:00");
    expect(joinDue("2026-11-08", "")).toBe("2026-11-08");
    expect(joinDue("", "18:00")).toBe("");
  });
});
