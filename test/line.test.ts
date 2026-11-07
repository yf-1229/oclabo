import { describe, expect, test } from "vitest";
import { parseLineHistory } from "../src/worker/logs/line";

describe("parseLineHistory", () => {
  test("日付・送信者・複数行本文を分解する", () => {
    const text = [
      "[LINE] トーク履歴",
      "2024/01/02(火) 12:34:56 山田太郎",
      "こんにちは",
      "明日はどうですか",
      "2024/01/02(火) 12:35 佐藤花子",
      "了解です",
      "2024年1月3日(水) 9:05 山田太郎",
      "おはよう",
    ].join("\n");

    const messages = parseLineHistory(text);
    expect(messages).toHaveLength(3);
    expect(messages[0]).toEqual({
      sentAt: "2024-01-02T12:34:56",
      senderName: "山田太郎",
      body: "こんにちは\n明日はどうですか",
    });
    expect(messages[1]?.senderName).toBe("佐藤花子");
    expect(messages[2]?.sentAt).toBe("2024-01-03T09:05:00");
  });

  test("不正な日付と本文のない行は捨てる", () => {
    const text = ["2024/02/31(土) 10:00 誰か", "ありえない", "2024/02/01 10:00 誰か", ""].join(
      "\n",
    );
    expect(parseLineHistory(text)).toHaveLength(0);
  });
});
