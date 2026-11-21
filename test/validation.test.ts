import { describe, expect, it, test } from "vitest";
import { parseTaskInput, parseTaskPatch } from "../src/worker/tasks/validation";
import { suggestLabelsByKeyword } from "../src/worker/files/labels";
import {
  goWithMeSearchInput,
  pushSubscribeInput,
  pushUnsubscribeInput,
} from "../src/worker/validation";

describe("suggestLabelsByKeyword", () => {
  test("テキストからキーワードでラベル候補を返す", () => {
    expect(suggestLabelsByKeyword("次回MTGの議事録を共有")).toEqual(
      expect.arrayContaining(["会議", "議事録"]),
    );
  });

  test("該当が無ければ空配列", () => {
    expect(suggestLabelsByKeyword("こんにちは")).toEqual([]);
  });
});

describe("parseTaskInput", () => {
  test("title を trim し、priority の既定値は medium、status の既定値は todo", () => {
    const result = parseTaskInput({ title: "  議事録を共有  ", groupId: "g1" });
    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      title: "議事録を共有",
      priority: "medium",
      status: "todo",
      description: null,
      dueDate: null,
      assigneeIds: [],
      assigneeSelectors: [],
      labels: [],
      groupId: "g1",
    });
  });

  test("作成時に status を指定できる", () => {
    const result = parseTaskInput({ title: "x", status: "doing", groupId: "g1" });
    expect(result.success).toBe(true);
    expect(result.data?.status).toBe("doing");
  });

  test("空の title は拒否する", () => {
    expect(parseTaskInput({ title: "   ", groupId: "g1" }).success).toBe(false);
  });

  test("未知のフィールドは拒否する (createdBy の上書き防止)", () => {
    expect(parseTaskInput({ title: "x", createdBy: "attacker", groupId: "g1" }).success).toBe(
      false,
    );
  });

  test("dueDate は日時を受け付け、日付のみは T23:59 に正規化する", () => {
    const dateOnly = parseTaskInput({ title: "x", dueDate: "2026-11-30", groupId: "g1" });
    expect(dateOnly.success).toBe(true);
    if (dateOnly.success) expect(dateOnly.data.dueDate).toBe("2026-11-30T23:59");
    expect(
      parseTaskInput({ title: "x", dueDate: "2026-11-30T18:00", groupId: "g1" }).success,
    ).toBe(true);
    expect(
      parseTaskInput({ title: "x", dueDate: "2026-11-30T25:00", groupId: "g1" }).success,
    ).toBe(false);
    expect(parseTaskInput({ title: "x", dueDate: "2026/11/30", groupId: "g1" }).success).toBe(false);
  });

  test("assigneeIds は複数受け付け、assigneeId は拒否する", () => {
    const parsed = parseTaskInput({ title: "x", groupId: "g1", assigneeIds: ["u1", "u2"] });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.assigneeIds).toEqual(["u1", "u2"]);
    expect(
      parseTaskInput({ title: "x", groupId: "g1", assigneeId: "u1" }).success,
    ).toBe(false);
  });
});

describe("parseTaskPatch", () => {
  test("部分更新と status 変更を受け付ける", () => {
    const result = parseTaskPatch({ status: "doing" });
    expect(result.success).toBe(true);
    expect(result.data).toEqual({ status: "doing" });
  });

  test("不正な status は拒否する", () => {
    expect(parseTaskPatch({ status: "archived" }).success).toBe(false);
  });

  test("未知のフィールドは拒否する (position の直接変更防止)", () => {
    expect(parseTaskPatch({ position: 1 }).success).toBe(false);
  });

  test("空オブジェクトは拒否する", () => {
    expect(parseTaskPatch({}).success).toBe(false);
  });

  test("dueDate の日時と複数担当を受け付け、assigneeId は拒否する", () => {
    const parsed = parseTaskPatch({ dueDate: "2026-11-30T18:00", assigneeIds: ["u1", "u2"] });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.dueDate).toBe("2026-11-30T18:00");
      expect(parsed.data.assigneeIds).toEqual(["u1", "u2"]);
    }
    expect(parseTaskPatch({ assigneeId: "u1" }).success).toBe(false);
  });
});

describe("域の入力検証", () => {
  test("決定事項は日付と真偽値を検証する", async () => {
    const { decisionInput } = await import("../src/worker/validation");
    expect(
      decisionInput.safeParse({ title: "方針", decidedAt: "2026-11-06", groupId: "g1" }).success,
    ).toBe(true);
    expect(
      decisionInput.safeParse({ title: "方針", decidedAt: "2026/11/06", groupId: "g1" }).success,
    ).toBe(false);
  });

  test("グループの参加の扱いは manual / auto のみ", async () => {
    const { orgPatchInput } = await import("../src/worker/validation");
    expect(orgPatchInput.safeParse({ inviteApproval: "auto" }).success).toBe(true);
    expect(orgPatchInput.safeParse({ inviteApproval: "manual" }).success).toBe(true);
    expect(orgPatchInput.safeParse({ inviteApproval: "anyone" }).success).toBe(false);
    // 名前と同時でも受け付ける
    expect(orgPatchInput.safeParse({ name: "ゼミ", inviteApproval: "auto" }).success).toBe(true);
  });

  test("出欠は yes/no/maybe のみ", async () => {
    const { attendanceInput } = await import("../src/worker/validation");
    expect(attendanceInput.safeParse({ status: "maybe" }).success).toBe(true);
    expect(attendanceInput.safeParse({ status: "absent" }).success).toBe(false);
  });

  test("エクスポート種別は既知のものだけ", async () => {
    const { exportInput } = await import("../src/worker/validation");
    expect(exportInput.safeParse({ types: ["tasks", "minutes"] }).success).toBe(true);
    expect(exportInput.safeParse({ types: ["tasks"], groupId: "g1" }).success).toBe(true);
    expect(exportInput.safeParse({ types: ["secrets"] }).success).toBe(false);
    expect(exportInput.safeParse({ types: [] }).success).toBe(false);
  });

  test("共有リンクは http(s) のみ受け付け、ラベルを持てる", async () => {
    const { fileLinkInput } = await import("../src/worker/validation");
    expect(
      fileLinkInput.safeParse({ title: "x", url: "javascript:alert(1)", groupId: "g1" }).success,
    ).toBe(false);
    expect(
      fileLinkInput.safeParse({ title: "x", url: "https://example.com", groupId: "g1" }).success,
    ).toBe(true);
    expect(
      fileLinkInput.safeParse({ title: "x", url: "not a url", groupId: "g1" }).success,
    ).toBe(false);
    const parsed = fileLinkInput.safeParse({
      title: "x",
      url: "https://example.com",
      labels: ["資料"],
      groupId: "g1",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.labels).toEqual(["資料"]);
  });

  test("組織作成は名前が必須で、余計なフィールドは受け付けない", async () => {
    const { orgCreateInput } = await import("../src/worker/validation");
    expect(orgCreateInput.safeParse({ name: "テスト組織" }).success).toBe(true);
    expect(orgCreateInput.safeParse({ name: "" }).success).toBe(false);
    expect(orgCreateInput.safeParse({ name: "x", extra: true }).success).toBe(false);
  });

  test("議事録はグループに紐付けられる", async () => {
    const { minuteInput } = await import("../src/worker/validation");
    expect(
      minuteInput.safeParse({
        title: "定例",
        heldAt: "2026-11-06",
        url: "https://notion.so/abc",
        bodyMarkdown: "本文",
        groupId: "g1",
      }).success,
    ).toBe(true);
  });

  test("文書本文は 200000 文字まで", async () => {
    const { fileDocumentInput, filePatch } = await import("../src/worker/validation");
    expect(
      fileDocumentInput.safeParse({
        filename: "a.md",
        bodyMarkdown: "a".repeat(200001),
        groupId: "g1",
      }).success,
    ).toBe(false);
    expect(fileDocumentInput.safeParse({ filename: "a.md", groupId: "g1" }).success).toBe(true);
    expect(filePatch.safeParse({ bodyMarkdown: "ok" }).success).toBe(true);
    expect(filePatch.safeParse({}).success).toBe(false);
  });

  test("暦に存在しない日付・時刻は拒否する", async () => {
    const { decisionInput, eventInput } = await import("../src/worker/validation");
    expect(
      decisionInput.safeParse({ title: "x", decidedAt: "2026-02-31", groupId: "g1" }).success,
    ).toBe(false);
    expect(
      decisionInput.safeParse({ title: "x", decidedAt: "2026-11-06", groupId: "g1" }).success,
    ).toBe(true);
    expect(eventInput.safeParse({ title: "x", startsAt: "2026-99-99", groupId: "g1" }).success).toBe(
      false,
    );
    expect(
      eventInput.safeParse({ title: "x", startsAt: "2026-11-06T25:00", groupId: "g1" }).success,
    ).toBe(false);
    expect(
      eventInput.safeParse({ title: "x", startsAt: "2026-11-06T23:59", groupId: "g1" }).success,
    ).toBe(true);
  });
});

describe("group is required", () => {
  test("タスク・決定事項・イベントは groupId 必須", async () => {
    const { decisionInput, eventInput } = await import("../src/worker/validation");
    expect(parseTaskInput({ title: "x" }).success).toBe(false);
    expect(parseTaskInput({ title: "x", groupId: null }).success).toBe(false);
    expect(parseTaskInput({ title: "x", groupId: "g1" }).success).toBe(true);
    expect(decisionInput.safeParse({ title: "x", decidedAt: "2026-11-08" }).success).toBe(false);
    expect(
      decisionInput.safeParse({ title: "x", decidedAt: "2026-11-08", groupId: "g1" }).success,
    ).toBe(true);
    expect(eventInput.safeParse({ title: "x", startsAt: "2026-11-08T10:00" }).success).toBe(false);
    expect(
      eventInput.safeParse({ title: "x", startsAt: "2026-11-08T10:00", groupId: "g1" }).success,
    ).toBe(true);
  });
});

describe("goWithMeSearchInput", () => {
  it("defaults limit and labels", () => {
    const result = goWithMeSearchInput.safeParse({ query: "予算", groupId: "g1" });
    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({ labels: [], limit: 20 });
  });

  it("rejects an empty query and too many labels", () => {
    expect(goWithMeSearchInput.safeParse({ query: " ", groupId: "g1" }).success).toBe(false);
    expect(goWithMeSearchInput.safeParse({ query: "", labels: ["予算"], groupId: "g1" }).success).toBe(
      true,
    );
    expect(
      goWithMeSearchInput.safeParse({
        query: "x",
        labels: Array.from({ length: 11 }, (_, i) => `l${i}`),
        groupId: "g1",
      }).success,
    ).toBe(false);
  });
});

import { meSettingsInput } from "../src/worker/validation";

describe("meSettingsInput", () => {
  it("accepts aiEnabled and a trimmed 1-50 char name, at least one required", () => {
    expect(meSettingsInput.safeParse({ aiEnabled: false }).success).toBe(true);
    expect(meSettingsInput.safeParse({ name: "  さかな  " }).success).toBe(true);
    const parsed = meSettingsInput.safeParse({ name: "  さかな  ", aiEnabled: true });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.name).toBe("さかな");
    expect(meSettingsInput.safeParse({ aiEnabled: "no" }).success).toBe(false);
    expect(meSettingsInput.safeParse({}).success).toBe(false);
    expect(meSettingsInput.safeParse({ name: "   " }).success).toBe(false);
    expect(meSettingsInput.safeParse({ name: "a".repeat(51) }).success).toBe(false);
  });
});

describe("meDeleteInput", () => {
  it("accepts only an email string", async () => {
    const { meDeleteInput } = await import("../src/worker/validation");
    expect(meDeleteInput.safeParse({ email: "a@example.com" }).success).toBe(true);
    expect(meDeleteInput.safeParse({}).success).toBe(false);
    expect(meDeleteInput.safeParse({ email: "" }).success).toBe(false);
    expect(meDeleteInput.safeParse({ email: "a@example.com", extra: true }).success).toBe(false);
  });
});

describe("deleted user email", () => {
  it("builds a unique unreachable address and detects it", async () => {
    const { deletedUserEmail, isDeletedUserEmail } = await import("../src/shared/domain");
    const email = deletedUserEmail("u1");
    expect(email).toBe("deleted-u1@deleted.invalid");
    expect(isDeletedUserEmail(email)).toBe(true);
    expect(isDeletedUserEmail("u1@example.com")).toBe(false);
  });
});

describe("permission inputs", () => {
  test("役職の権限は既知の操作キーだけ受け付ける", async () => {
    const { orgRoleInput } = await import("../src/worker/validation");
    expect(
      orgRoleInput.safeParse({ name: "編集者", permissions: ["task.create", "news.create"] }).success,
    ).toBe(true);
    expect(orgRoleInput.safeParse({ name: "編集者", permissions: ["unknown"] }).success).toBe(false);
    expect(orgRoleInput.safeParse({ name: "", permissions: [] }).success).toBe(false);
  });

  test("グループ段階は view/edit/manage のみ", async () => {
    const { memberLevelInput } = await import("../src/worker/validation");
    expect(memberLevelInput.safeParse({ level: "view" }).success).toBe(true);
    expect(memberLevelInput.safeParse({ level: "admin" }).success).toBe(false);
  });
});

describe("file and minute group is required", () => {
  test("文書・リンク・議事録・go-with-me は groupId 必須", async () => {
    const {
      fileDocumentInput,
      fileLinkInput,
      goWithMeLabelInput,
      goWithMeReindexInput,
      goWithMeSearchInput,
      minuteInput,
    } = await import("../src/worker/validation");
    expect(fileDocumentInput.safeParse({ filename: "a.md" }).success).toBe(false);
    expect(fileDocumentInput.safeParse({ filename: "a.md", groupId: "g1" }).success).toBe(true);
    expect(fileLinkInput.safeParse({ title: "x", url: "https://example.com" }).success).toBe(false);
    expect(
      fileLinkInput.safeParse({ title: "x", url: "https://example.com", groupId: "g1" }).success,
    ).toBe(true);
    expect(
      minuteInput.safeParse({ title: "x", heldAt: "2026-11-08", url: "https://notion.so/x", bodyMarkdown: "b" }).success,
    ).toBe(false);
    expect(goWithMeSearchInput.safeParse({ query: "x" }).success).toBe(false);
    expect(goWithMeReindexInput.safeParse({}).success).toBe(false);
    expect(goWithMeLabelInput.safeParse({}).success).toBe(false);
  });
});

describe("pushSubscribeInput", () => {
  const keys = { p256dh: "BOrX", auth: "abc" };

  test("公開ホストの https エンドポイントを受け付ける", () => {
    const result = pushSubscribeInput.safeParse({
      endpoint: "https://fcm.googleapis.com/fcm/send/abcd",
      keys,
    });
    expect(result.success).toBe(true);
  });

  test("http・プライベートホスト・内部アドレスは拒否する", () => {
    for (const endpoint of [
      "http://fcm.googleapis.com/fcm/send/abcd",
      "https://169.254.169.254/latest/meta-data/",
      "https://localhost./push",
      "https://[::ffff:127.0.0.1]/push",
      "https://push.internal/",
      "javascript:alert(1)",
    ]) {
      expect(pushSubscribeInput.safeParse({ endpoint, keys }).success, endpoint).toBe(false);
    }
  });

  test("解除も同じ検証を通す", () => {
    expect(pushUnsubscribeInput.safeParse({ endpoint: "https://updates.push.services.mozilla.com/x" }).success).toBe(true);
    expect(pushUnsubscribeInput.safeParse({ endpoint: "https://10.0.0.1/x" }).success).toBe(false);
  });
});
