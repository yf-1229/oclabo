import { describe, expect, test } from "vitest";
import { parseBlocks, serializeBlocks } from "../src/client/markdownBlocks";

describe("markdown blocks", () => {
  test("見出し・リスト・引用・コードを種類ごとに分解する", () => {
    const blocks = parseBlocks("# 見出し\n- 箇条書き\n1. 番号\n> 引用\n```\ncode\n```");
    expect(blocks.map((block) => block.type)).toEqual([
      "h1",
      "bullet",
      "number",
      "quote",
      "code",
    ]);
    expect(blocks[0]?.text).toBe("見出し");
    expect(blocks[4]?.text).toBe("code");
  });

  test("空入力は空のパラグラフ 1 ブロックになる", () => {
    const blocks = parseBlocks("");
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.type).toBe("paragraph");
  });

  test("serialize は parse のほぼ逆 (番号は 1. に正規化)", () => {
    const markdown = "# 見出し\n- 箇条書き\n> 引用";
    expect(serializeBlocks(parseBlocks(markdown))).toBe(markdown);
  });

  test("コードブロックはフェンスで囲み直す", () => {
    expect(serializeBlocks(parseBlocks("```\na = 1\n```"))).toBe("```\na = 1\n```");
  });
});
