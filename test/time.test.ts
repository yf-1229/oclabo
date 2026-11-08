import { describe, expect, test } from "vitest";
import { formatDue, isOverdue, nowJst, quickDue, toDateTimeInput } from "../src/shared/time";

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
});
