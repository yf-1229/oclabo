import { describe, expect, test } from "vitest";
import { SEARCH_TYPES, SEARCH_TYPE_LABELS, searchHref, snippetAround } from "../src/shared/search";

describe("snippetAround", () => {
  test("短い本文はそのまま返す", () => {
    expect(snippetAround("短い本文", "本文")).toBe("短い本文");
  });

  test("一致箇所の前後を切り出す", () => {
    const text = `${"あ".repeat(80)}キーワード${"い".repeat(80)}`;
    const result = snippetAround(text, "キーワード", 40);
    expect(result).toContain("キーワード");
    expect(result.startsWith("…")).toBe(true);
    expect(result.endsWith("…")).toBe(true);
  });

  test("一致しない場合は先頭から返す", () => {
    expect(snippetAround("abcdef", "zzz", 4)).toBe("abc…");
  });

  test("空白と改行を詰める", () => {
    expect(snippetAround("確認\n\nお願い します", "確認")).toBe("確認 お願い します");
  });
});

describe("searchHref", () => {
  test("グループ配下の画面へ遷移する", () => {
    expect(searchHref("task", "t1", "g1")).toBe("/groups/g1?task=t1");
    expect(searchHref("attachment", "f1", "g1")).toBe("/groups/g1?file=f1");
    expect(searchHref("survey", "s1", "g1")).toBe("/groups/g1?survey=s1");
    expect(searchHref("decision", "d1", "g1")).toBe("/groups/g1?tab=decisions");
    expect(searchHref("event", "e1", "g1")).toBe("/groups/g1?tab=events");
    expect(searchHref("minute", "m1", "g1")).toBe("/groups/g1?tab=logs");
  });

  test("グループが無いものはホームへ", () => {
    expect(searchHref("news", "n1", null)).toBe("/home");
  });
});

describe("SEARCH_TYPE_LABELS", () => {
  test("すべての種別にラベルがある", () => {
    for (const type of SEARCH_TYPES) {
      expect(SEARCH_TYPE_LABELS[type]).toBeTruthy();
    }
  });
});
