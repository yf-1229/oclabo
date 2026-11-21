import { describe, expect, test } from "vitest";
import { likePattern, MAX_LIKE_PATTERN_BYTES } from "../src/shared/search";

const bytes = (value: string) => new TextEncoder().encode(value).length;

describe("likePattern", () => {
  test("前後に % を付ける", () => {
    expect(likePattern("議事録")).toBe("%議事録%");
  });

  test("LIKE のワイルドカードを文字として扱う", () => {
    expect(likePattern("100%")).toBe("%100\\%%");
    expect(likePattern("a_b")).toBe("%a\\_b%");
    expect(likePattern("c\\d")).toBe("%c\\\\d%");
  });

  test("パターンは常に 50 バイト以内 (D1 の上限)", () => {
    const long = "あ".repeat(100);
    expect(bytes(likePattern(long))).toBeLessThanOrEqual(MAX_LIKE_PATTERN_BYTES);
    expect(bytes(likePattern("a".repeat(100)))).toBeLessThanOrEqual(MAX_LIKE_PATTERN_BYTES);
    expect(likePattern("a".repeat(100))).toBe(`%${"a".repeat(48)}%`);
  });

  test("空文字は全件一致のパターンになる", () => {
    expect(likePattern("")).toBe("%%");
  });
});
