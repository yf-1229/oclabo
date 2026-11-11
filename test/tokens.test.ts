import { describe, expect, test } from "vitest";
import {
  API_TOKEN_PREFIX,
  generateApiToken,
  hashApiToken,
  isApiTokenFormat,
} from "../src/worker/tokens";

describe("generateApiToken", () => {
  test("プレフィックスと長さが一定", () => {
    const token = generateApiToken();
    expect(token.startsWith(API_TOKEN_PREFIX)).toBe(true);
    expect(token).toHaveLength(API_TOKEN_PREFIX.length + 43);
    expect(token.slice(API_TOKEN_PREFIX.length)).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  test("毎回異なる値を返す", () => {
    const tokens = new Set(Array.from({ length: 20 }, () => generateApiToken()));
    expect(tokens.size).toBe(20);
  });
});

describe("isApiTokenFormat", () => {
  test("有効なトークンを受け入れる", () => {
    expect(isApiTokenFormat(generateApiToken())).toBe(true);
  });

  test("不正な形式を拒否する", () => {
    expect(isApiTokenFormat("")).toBe(false);
    expect(isApiTokenFormat("oclabo_short")).toBe(false);
    expect(isApiTokenFormat(`oclabo_${"a".repeat(44)}`)).toBe(false);
    expect(isApiTokenFormat(`bearer_${"a".repeat(43)}`)).toBe(false);
    expect(isApiTokenFormat(`oclabo_${"あ".repeat(43)}`)).toBe(false);
    expect(isApiTokenFormat(`oclabo_${"a+b".padEnd(43, "c")}`)).toBe(false);
  });
});

describe("hashApiToken", () => {
  test("SHA-256 の hex (64 桁) が安定して返る", async () => {
    const token = generateApiToken();
    const hash = await hashApiToken(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashApiToken(token)).toBe(hash);
    expect(await hashApiToken(generateApiToken())).not.toHaveLength(0);
  });

  test("異なるトークンで異なるハッシュになる", async () => {
    const a = await hashApiToken(generateApiToken());
    const b = await hashApiToken(generateApiToken());
    expect(a).not.toBe(b);
  });
});
