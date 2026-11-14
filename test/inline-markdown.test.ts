import { describe, expect, test } from "vitest";
import { tokenizeInline } from "../src/shared/inlinemarkdown";

describe("inline markdown tokenizer", () => {
  test("太字・斜体・打消し・コード・リンクを切り出す", () => {
    const tokens = tokenizeInline("a **太字** b *斜体* c ~~打消し~~ d `code` e [リンク](https://x.example)");
    expect(tokens.map((token) => token.type)).toEqual([
      "text",
      "strong",
      "text",
      "em",
      "text",
      "del",
      "text",
      "code",
      "text",
      "link",
    ]);
    expect(tokens[1]?.text).toBe("太字");
    expect(tokens[9]).toMatchObject({ text: "リンク", url: "https://x.example" });
  });

  test("記法として完結していない記号はそのまま text になる", () => {
    const line = "1 * 2 = 2 * 未使用 と教科書の例 ~ です";
    const tokens = tokenizeInline(line);
    for (const token of tokens) expect(token.type).toBe("text");
    expect(tokens.map((token) => token.text).join("")).toBe(line);
  });

  test("空文字はトークンなし", () => {
    expect(tokenizeInline("")).toEqual([]);
  });
});
