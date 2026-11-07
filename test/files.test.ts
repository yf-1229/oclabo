import { describe, expect, it } from "vitest";
import {
  buildMarkdownBundle,
  isSpreadsheetFile,
  isTextualFile,
  parseDelimited,
  reorderIds,
} from "../src/shared/files";

describe("buildMarkdownBundle", () => {
  it("returns empty markdown when nothing is includable", () => {
    expect(buildMarkdownBundle([{ filename: "a.png", bodyMarkdown: null, url: null }])).toEqual({
      markdown: "",
      included: 0,
      skipped: 1,
    });
  });

  it("joins bodies with a markdown rule", () => {
    const result = buildMarkdownBundle([
      { filename: "a.md", bodyMarkdown: "AAA", url: null },
      { filename: "b.md", bodyMarkdown: "BBB", url: null },
    ]);
    expect(result.included).toBe(2);
    expect(result.markdown).toBe("## a.md\n\nAAA\n\n---\n\n## b.md\n\nBBB");
  });

  it("includes links as title plus URL", () => {
    const result = buildMarkdownBundle([
      { filename: "予算", bodyMarkdown: null, url: "https://docs.google.com/spreadsheets/d/x" },
    ]);
    expect(result.markdown).toBe(
      "## 予算\n\nURL: https://docs.google.com/spreadsheets/d/x",
    );
    expect(result.skipped).toBe(0);
  });
});

describe("parseDelimited", () => {
  it("handles quotes, embedded commas and newlines", () => {
    expect(parseDelimited('a,"b,c","d\n e"\r\n1,2,3', ",")).toEqual([
      ["a", "b,c", "d\n e"],
      ["1", "2", "3"],
    ]);
  });
});

describe("reorderIds", () => {
  it("moves an id before another id", () => {
    expect(reorderIds(["a", "b", "c"], "c", "b")).toEqual(["a", "c", "b"]);
  });

  it("appends when beforeId is null or unknown", () => {
    expect(reorderIds(["a", "b", "c"], "a", null)).toEqual(["b", "c", "a"]);
    expect(reorderIds(["a", "b"], "a", "zzz")).toEqual(["b", "a"]);
  });
});

describe("file classification", () => {
  it("marks images and spreadsheets as not textual", () => {
    expect(isTextualFile("photo.png", "image/png")).toBe(false);
    expect(
      isTextualFile(
        "book.xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ),
    ).toBe(false);
    expect(isTextualFile("notes.md", "text/markdown")).toBe(true);
    expect(isTextualFile("paper.pdf", "application/pdf")).toBe(false);
  });

  it("recognises spreadsheets", () => {
    expect(isSpreadsheetFile("book.xlsx", "")).toBe(true);
    expect(isSpreadsheetFile("data.csv", "text/csv")).toBe(true);
    expect(isSpreadsheetFile("notes.md", "text/markdown")).toBe(false);
  });
});
