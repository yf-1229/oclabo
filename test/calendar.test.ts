import { describe, expect, it } from "vitest";
import {
  addJstMinutes,
  eventCalendarItem,
  idTokenEmail,
  parseGoogleEventRefs,
  planSync,
  taskCalendarItem,
} from "../src/worker/calendar";

describe("addJstMinutes", () => {
  it("分を加算して JST の形式で返す", () => {
    expect(addJstMinutes("2026-01-02T23:30", 45)).toBe("2026-01-03T00:15");
  });

  it("年をまたぐ", () => {
    expect(addJstMinutes("2025-12-31T23:59", 1)).toBe("2026-01-01T00:00");
  });

  it("秒付きの入力は分精度に切り詰める", () => {
    expect(addJstMinutes("2026-01-02T10:00:30", 30)).toBe("2026-01-02T10:30");
  });
});

describe("taskCalendarItem", () => {
  const origin = "http://localhost:5173";

  it("期限を 1 時間の時刻イベントにする", () => {
    const item = taskCalendarItem(
      {
        id: "t1",
        title: "議事録を共有",
        description: "概要",
        priority: "high",
        dueDate: "2026-01-02T10:00",
      },
      origin,
    );
    expect(item).not.toBeNull();
    expect(item!.oclaboId).toBe("task:t1");
    expect(item!.summary).toBe("[タスク] 議事録を共有");
    expect(item!.start).toEqual({ dateTime: "2026-01-02T10:00:00+09:00" });
    expect(item!.end).toEqual({ dateTime: "2026-01-02T11:00:00+09:00" });
    expect(item!.description).toContain("優先度: 高");
  });

  it("期限 23:59 を超えても翌日にまたがる終了時刻になる", () => {
    const item = taskCalendarItem(
      { id: "t2", title: "作業", description: null, priority: "low", dueDate: "2026-01-02T23:59" },
      origin,
    );
    expect(item!.end).toEqual({ dateTime: "2026-01-03T00:59:00+09:00" });
  });

  it("期限なしが null", () => {
    expect(
      taskCalendarItem(
        { id: "t3", title: "x", description: null, priority: "low", dueDate: null },
        origin,
      ),
    ).toBeNull();
  });

  it("日付だけの期限は終日扱い", () => {
    const item = taskCalendarItem(
      { id: "t4", title: "x", description: null, priority: "low", dueDate: "2026-01-02" },
      origin,
    );
    expect(item!.start).toEqual({ date: "2026-01-02" });
    expect(item!.end).toEqual({ date: "2026-01-03" });
  });
});

describe("eventCalendarItem", () => {
  const origin = "http://localhost:5173";
  const base = {
    id: "e1",
    title: "キックオフ",
    startsAt: "2026-01-02T19:00",
    endsAt: "2026-01-02T21:00",
    location: "会議室A",
    description: "説明",
  };

  it("出席は [出席] を先頭に付ける", () => {
    const item = eventCalendarItem(base, "yes", origin);
    expect(item.summary).toBe("[出席] キックオフ");
    expect(item.start).toEqual({ dateTime: "2026-01-02T19:00:00+09:00" });
    expect(item.end).toEqual({ dateTime: "2026-01-02T21:00:00+09:00" });
    expect(item.location).toBe("会議室A");
  });

  it("未定は [未定] にしてハッシュも変わる", () => {
    const yes = eventCalendarItem(base, "yes", origin);
    const maybe = eventCalendarItem(base, "maybe", origin);
    expect(maybe.summary).toBe("[未定] キックオフ");
    expect(maybe.hash).not.toBe(yes.hash);
  });

  it("終了が開始以前なら 1 時間に補正する", () => {
    const item = eventCalendarItem({ ...base, endsAt: "2026-01-02T18:00" }, "yes", origin);
    expect(item.end).toEqual({ dateTime: "2026-01-02T20:00:00+09:00" });
  });

  it("終了なしゼロで 1 時間に補正する", () => {
    const item = eventCalendarItem({ ...base, endsAt: null }, "yes", origin);
    expect(item.end).toEqual({ dateTime: "2026-01-02T20:00:00+09:00" });
  });

  it("日付だけの開始は終日扱い", () => {
    const item = eventCalendarItem(
      { ...base, startsAt: "2026-01-02", endsAt: null },
      "yes",
      origin,
    );
    expect(item.start).toEqual({ date: "2026-01-02" });
    expect(item.end).toEqual({ date: "2026-01-03" });
  });

  it("同じ日の終日指定も翌日までにする", () => {
    const item = eventCalendarItem(
      { ...base, startsAt: "2026-01-02", endsAt: "2026-01-02" },
      "yes",
      origin,
    );
    expect(item.end).toEqual({ date: "2026-01-03" });
  });
});

describe("parseGoogleEventRefs / planSync", () => {
  const origin = "http://localhost:5173";
  const task = (
    id: string,
    title = "タスク",
    due: string | null = "2026-01-02T10:00",
  ): NonNullable<ReturnType<typeof taskCalendarItem>> =>
    taskCalendarItem({ id, title, description: null, priority: "low", dueDate: due }, origin)!;

  it("既存イベントから参照を取り出す", () => {
    const refs = parseGoogleEventRefs({
      items: [
        {
          id: "g1",
          extendedProperties: { private: { oclaboUser: "u1", oclaboId: "task:t1", oclaboHash: "abc" } },
        },
        { id: "g2" },
        "invalid",
      ],
    });
    expect(refs).toHaveLength(2);
    expect(refs[0].oclaboId).toBe("task:t1");
    expect(refs[1].oclaboId).toBeNull();
  });

  it("新規は insert、変更は update、消えたものは remove", () => {
    const existing = parseGoogleEventRefs({
      items: [
        {
          id: "g1",
          extendedProperties: { private: { oclaboId: "task:t1", oclaboHash: task("t1").hash } },
        },
        {
          id: "g2",
          extendedProperties: { private: { oclaboId: "task:t2", oclaboHash: "old" } },
        },
        {
          id: "g3",
          extendedProperties: { private: { oclaboId: "task:t3", oclaboHash: "gone" } },
        },
      ],
    });
    const desired = [task("t1"), task("t2", "変更後")];
    const plan = planSync(existing, desired);
    expect(plan.insert).toHaveLength(0);
    expect(plan.update).toHaveLength(1);
    expect(plan.update[0].googleId).toBe("g2");
    expect(plan.remove).toEqual(["g3"]);
  });

  it("oclabo 由来でないイベントは削除しない", () => {
    const existing = parseGoogleEventRefs({ items: [{ id: "manual" }] });
    const plan = planSync(existing, []);
    expect(plan.remove).toEqual([]);
  });

  it("対応が無ければ insert", () => {
    const plan = planSync([], [task("t9")]);
    expect(plan.insert).toHaveLength(1);
    expect(plan.insert[0].oclaboId).toBe("task:t9");
    expect(plan.remove).toEqual([]);
  });
});

describe("idTokenEmail", () => {
  it("id_token からメールアドレスを取り出す", () => {
    // {"email":"user@example.com"} を base64url 化した payload
    const payload = btoa(JSON.stringify({ email: "user@example.com" }))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    expect(idTokenEmail(`header.${payload}.signature`)).toBe("user@example.com");
  });

  it("壊れたトークンは null", () => {
    expect(idTokenEmail("not-a-token")).toBeNull();
    expect(idTokenEmail(null)).toBeNull();
  });
});
