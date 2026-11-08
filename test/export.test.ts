import { describe, expect, test } from "vitest";
import { buildMarkdown, type ExportBundle } from "../src/worker/export";

const bundle: ExportBundle = {
  tasks: [
    {
      title: "議事録を共有",
      status: "doing",
      priority: "high",
      dueDate: "2026-11-10T18:00",
      assigneeIds: ["u1", "u2"],
    },
  ],
  decisions: [{ title: "会議は金曜", body: "毎週金曜に固定", decidedAt: "2026-11-01" }],
  events: [
    { id: "e1", title: "定例", startsAt: "2026-11-06T10:00", location: "本社" },
  ],
  attendance: [
    { eventId: "e1", userId: "u1", status: "yes", comment: null },
    { eventId: "e1", userId: "u2", status: "no", comment: "出張" },
  ],
  messages: [{ senderName: "山田", sentAt: "2026-11-01T09:00:00", body: "おはよう" }],
  minutes: [{ title: "定例", heldAt: "2026-11-01", bodyMarkdown: "# 決定\n- 金曜" }],
  members: { u1: "山田", u2: "佐藤" },
};

describe("buildMarkdown", () => {
  test("選択した種別だけを出力する", () => {
    const markdown = buildMarkdown(["tasks", "events"], bundle);
    expect(markdown).toContain("## タスク");
    expect(markdown).toContain("議事録を共有");
    expect(markdown).toContain("山田、佐藤");
    expect(markdown).toContain("山田: 出席");
    expect(markdown).toContain("佐藤: 欠席 (出張)");
    expect(markdown).not.toContain("## 議事録");
  });

  test("議事録と会話ログを時系列で含める", () => {
    const markdown = buildMarkdown(["messages", "minutes"], bundle);
    expect(markdown).toContain("山田**");
    expect(markdown).toContain("# 決定");
  });
});
