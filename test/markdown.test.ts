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

  test("serialize は parse の逆", () => {
    const markdown = "# 見出し\n- 箇条書き\n> 引用";
    expect(serializeBlocks(parseBlocks(markdown))).toBe(markdown);
  });

  test("コードブロックはフェンスで囲み直す", () => {
    expect(serializeBlocks(parseBlocks("```\na = 1\n```"))).toBe("```\na = 1\n```");
  });
});

describe("編集画面が解釈しない記法を保つ", () => {
  test("ToDo の完了状態を落とさない", () => {
    const markdown = "- [x] 済んだ作業\n- [ ] まだの作業\n- [X] 大文字";
    const blocks = parseBlocks(markdown);
    expect(blocks.map((block) => block.checked)).toEqual([true, false, true]);
    // 完了状態は保つが、記号は小文字に揃える (GitHub の表示と同じ意味)
    expect(serializeBlocks(blocks)).toBe("- [x] 済んだ作業\n- [ ] まだの作業\n- [x] 大文字");
  });

  test("コードフェンスの言語を落とさない", () => {
    const markdown = "```ts\nconst a = 1;\n```";
    expect(serializeBlocks(parseBlocks(markdown))).toBe(markdown);
  });

  test("4 連バックティックの中の ``` で閉じない", () => {
    const markdown = "````md\n```ts\nx\n```\n````";
    const blocks = parseBlocks(markdown);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.text).toBe("```ts\nx\n```");
    expect(serializeBlocks(blocks)).toBe(markdown);
  });

  test("番号付きリストの番号を保つ", () => {
    expect(serializeBlocks(parseBlocks("3. 三番目\n4. 四番目"))).toBe("3. 三番目\n4. 四番目");
  });

  test("閉じ忘れのフェンスは閉じて保存する", () => {
    expect(serializeBlocks(parseBlocks("```\na = 1"))).toBe("```\na = 1\n```");
  });

  test("空のコードブロックは空行を増やさない", () => {
    expect(serializeBlocks(parseBlocks("```\n```"))).toBe("```\n```");
  });

  test("本文により長いバックティックがあればフェンスを伸ばす", () => {
    const markdown = "````\n```ts\nx\n```\n````";
    const blocks = parseBlocks(markdown);
    // 4 連のまま往復し、情報文字列が無くても壊れない
    expect(serializeBlocks(blocks)).toBe(markdown);
    // 3 連で開いていても、本文に ``` があれば 4 連に伸ばして壊さない
    expect(serializeBlocks([{ id: "a", type: "code", text: "```\nx" }])).toBe("````\n```\nx\n````");
  });

  test("2 回目の往復では何も変わらない", () => {
    const samples = [
      "- [X] 大文字",
      "```\na = 1",
      "````\n```\nx\n```\n````",
      "3. 三番目\n4. 四番目",
      "```\n```",
      "本文\n\n- [ ] 未\n# 見出し",
    ];
    for (const sample of samples) {
      const once = serializeBlocks(parseBlocks(sample));
      expect(serializeBlocks(parseBlocks(once))).toBe(once);
    }
  });

  test("普通の段落と箇条書きは今までどおり", () => {
    const markdown = "本文\n- 箇条書き\n1. 番号\n> 引用\n### 見出し";
    expect(serializeBlocks(parseBlocks(markdown))).toBe(markdown);
  });
});
