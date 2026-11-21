import { describe, expect, test } from "vitest";
import {
  commentPreview,
  commentTargetUrl,
  mentionIds,
  summarizeReactions,
} from "../src/shared/comments";
import { pushMessageFromPayload } from "../src/worker/push";

const members = [
  { id: "u1", name: "田中" },
  { id: "u2", name: "田中信" },
  { id: "u3", name: "tanaka" },
];

describe("mentionIds", () => {
  test("本文の @表示名 をメンバーに解決する", () => {
    expect(mentionIds("@田中 確認お願いします", members)).toEqual(["u1"]);
  });

  test("長い名前を優先し、短い名前の誤検出を避ける", () => {
    expect(mentionIds("@田中信 さん、@田中 さん", members)).toEqual(["u2", "u1"]);
  });

  test("英数字が続く場合は別の名前とみなす", () => {
    expect(mentionIds("@tanaka2 さん", members)).toEqual([]);
    expect(mentionIds("mail@tanaka さん", members)).toEqual([]);
  });

  test("句読点や日本語が続く場合はメンションとして扱う", () => {
    expect(mentionIds("@tanaka、お願いします", members)).toEqual(["u3"]);
    expect(mentionIds("@田中さん", members)).toEqual(["u1"]);
  });

  test("重複を返さない", () => {
    expect(mentionIds("@田中 @田中", members)).toEqual(["u1"]);
  });
});

describe("summarizeReactions", () => {
  test("絵文字ごとに件数と自分の選択を返す", () => {
    const result = summarizeReactions(
      [
        { emoji: "👍", userId: "u1" },
        { emoji: "👍", userId: "u2" },
        { emoji: "🎉", userId: "u2" },
      ],
      "u1",
    );
    expect(result).toEqual([
      { emoji: "👍", count: 2, mine: true },
      { emoji: "🎉", count: 1, mine: false },
    ]);
  });

  test("許可外の絵文字と0件の絵文字は返さない", () => {
    expect(summarizeReactions([{ emoji: "🔥", userId: "u1" }], "u1")).toEqual([]);
    expect(summarizeReactions([], "u1")).toEqual([]);
  });
});

describe("commentPreview", () => {
  test("空白を詰めて上限で省略する", () => {
    expect(commentPreview("  確認  お願いします  ")).toBe("確認 お願いします");
    expect(commentPreview("あ".repeat(20), 10)).toBe(`${"あ".repeat(9)}…`);
  });
});

describe("commentTargetUrl", () => {
  test("タスクは詳細を開くクエリを付ける", () => {
    expect(commentTargetUrl("task", "t1", "g1")).toBe("/groups/g1?task=t1");
  });

  test("ファイルはファイル詳細を開く", () => {
    expect(commentTargetUrl("attachment", "f1", "g1")).toBe("/groups/g1?file=f1");
  });

  test("決定事項・議事録はタブへ移動する", () => {
    expect(commentTargetUrl("decision", "d1", "g1")).toBe("/groups/g1?tab=decisions");
    expect(commentTargetUrl("minute", "m1", "g1")).toBe("/groups/g1?tab=logs");
  });
});

describe("コメント通知の push payload", () => {
  test("投稿者とプレビュー、対象への URL を含める", () => {
    const message = pushMessageFromPayload("comment_mention", {
      url: "/groups/g1?task=t1",
      authorName: "田中",
      preview: "確認お願いします",
    });
    expect(message.title).toBe("メンションされました");
    expect(message.body).toBe("田中: 確認お願いします");
    expect(message.url).toBe("/groups/g1?task=t1");
  });

  test("URL が無いコメント通知はホームへ", () => {
    const message = pushMessageFromPayload("comment_posted", {});
    expect(message.url).toBe("/home");
  });
});
