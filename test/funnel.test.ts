import { DatabaseSync } from "node:sqlite";
import { describe, expect, test, vi } from "vitest";
import { getDb } from "../src/worker/db/client";
import {
  cleanupExpiredFunnelIdentifiers,
  recordFirstUseSafe,
  recordFunnelEvent,
  recordFunnelEventSafe,
  recordUserApprovedSafe,
  weekStartMs,
  weeklyFunnel,
} from "../src/worker/funnel";
import { newDatabase, TestD1 } from "./d1";

/** JST 2026-01-15 (木) 03:00。週の開始は JST 月曜 2026-01-12。 */
const NOW = Date.parse("2026-01-15T03:00:00Z");
const CURRENT_WEEK = Date.parse("2026-01-12T00:00:00+09:00");
const PREVIOUS_WEEK = Date.parse("2026-01-05T00:00:00+09:00");

function setup() {
  const raw = newDatabase();
  raw.exec(`
    INSERT INTO "user" ("id", "name", "email", "role", "status", "created_at", "updated_at")
    VALUES ('u1', 'One', 'one@example.com', 'guest', 'active', ${NOW / 1000}, ${NOW / 1000});
  `);
  return { raw, db: getDb(new TestD1(raw) as unknown as D1Database) };
}

describe("weeklyFunnel", () => {
  test("週の開始は JST 月曜", () => {
    expect(weekStartMs(NOW)).toBe(CURRENT_WEEK);
    expect(weekStartMs(PREVIOUS_WEEK + 1000)).toBe(PREVIOUS_WEEK);
  });

  test("4 段階の件数と転換率を週ごとに返し、空の週は 0 / null", async () => {
    const { db } = setup();
    const at = (offsetMs: number) => new Date(NOW + offsetMs);

    await recordFunnelEvent(db, { eventKey: "site_visit", subjectId: "anon-a", now: at(0) });
    await recordFunnelEvent(db, { eventKey: "site_visit", subjectId: "anon-b", now: at(1000) });
    await recordFunnelEvent(db, { eventKey: "signup_requested", subjectId: "anon-a", now: at(2000) });
    await recordFunnelEvent(db, { eventKey: "user_approved", subjectId: "u1", now: at(3000) });
    await recordFunnelEvent(db, { eventKey: "first_use", subjectId: "u1", now: at(4000) });

    const previous = NOW - 7 * 24 * 60 * 60 * 1000;
    await recordFunnelEvent(db, { eventKey: "site_visit", subjectId: "anon-c", now: new Date(previous) });
    await recordFunnelEvent(db, {
      eventKey: "signup_requested",
      subjectId: "anon-c",
      now: new Date(previous + 1000),
    });
    await recordFunnelEvent(db, {
      eventKey: "user_approved",
      subjectId: "u2",
      now: new Date(previous + 2000),
    });

    const weeks = await weeklyFunnel(db, NOW, 4);
    expect(weeks.map((week) => week.week)).toEqual([
      "2025-12-22",
      "2025-12-29",
      "2026-01-05",
      "2026-01-12",
    ]);

    expect(weeks[3].counts).toEqual({
      site_visit: 2,
      signup_requested: 1,
      user_approved: 1,
      first_use: 1,
    });
    expect(weeks[3].conversion).toEqual({ signup: 0.5, approved: 1, firstUse: 1 });

    expect(weeks[2].counts).toEqual({
      site_visit: 1,
      signup_requested: 1,
      user_approved: 1,
      first_use: 0,
    });
    expect(weeks[2].conversion).toEqual({ signup: 1, approved: 1, firstUse: 0 });

    for (const week of weeks.slice(0, 2)) {
      expect(week.counts).toEqual({
        site_visit: 0,
        signup_requested: 0,
        user_approved: 0,
        first_use: 0,
      });
      expect(week.conversion).toEqual({ signup: null, approved: null, firstUse: null });
    }
  });

  test("同じ段階・同じ識別子は 1 回だけ数える", async () => {
    const { db } = setup();
    await recordFunnelEvent(db, { eventKey: "site_visit", subjectId: "same", now: new Date(NOW) });
    await recordFunnelEvent(db, { eventKey: "site_visit", subjectId: "same", now: new Date(NOW) });
    await recordFunnelEvent(db, {
      eventKey: "site_visit",
      subjectId: "same",
      referrer: "https://example.com",
      now: new Date(NOW),
    });

    const [current] = await weeklyFunnel(db, NOW, 1);
    expect(current.counts.site_visit).toBe(1);
  });
});

describe("retention", () => {
  test("期限切れの識別子だけを NULL にし、イベント件数は残す", async () => {
    const { raw, db } = setup();
    await recordFunnelEvent(db, {
      eventKey: "site_visit",
      subjectId: "anon-a",
      referrer: "https://example.com",
      now: new Date(NOW),
    });
    await recordFunnelEvent(db, { eventKey: "user_approved", subjectId: "u1", now: new Date(NOW) });

    await cleanupExpiredFunnelIdentifiers(db, new Date(NOW + 1));
    expect(raw.prepare('SELECT COUNT(*) AS "n" FROM "funnel_events"').get()).toEqual({ n: 2 });
    expect(
      raw.prepare('SELECT "subject_id", "referrer" FROM "funnel_events" WHERE "event_key" = ?').get("site_visit"),
    ).toEqual({ subject_id: "anon-a", referrer: "https://example.com" });

    await cleanupExpiredFunnelIdentifiers(db, new Date(NOW + 31 * 24 * 60 * 60 * 1000));
    expect(raw.prepare('SELECT COUNT(*) AS "n" FROM "funnel_events"').get()).toEqual({ n: 2 });
    expect(
      raw.prepare('SELECT "subject_id", "referrer" FROM "funnel_events" WHERE "event_key" = ?').get("site_visit"),
    ).toEqual({ subject_id: null, referrer: null });
  });
});

describe("first_use", () => {
  test("同じユーザーでは 1 回しか記録しない", async () => {
    const { raw, db } = setup();
    await recordFirstUseSafe(db, "u1", "org1");
    await recordFirstUseSafe(db, "u1", "org1");

    expect(
      raw.prepare('SELECT COUNT(*) AS "n" FROM "funnel_events" WHERE "event_key" = ?').get("first_use"),
    ).toEqual({ n: 1 });
    expect(raw.prepare('SELECT "first_use_at" FROM "user" WHERE "id" = ?').get("u1")).toEqual({
      first_use_at: expect.any(Number),
    });
  });
});

describe("telemetry failure", () => {
  test("funnel_events が無くても記録処理は reject しない", async () => {
    const raw = new DatabaseSync(":memory:");
    raw.exec(`
      CREATE TABLE "user" (
        "id" TEXT PRIMARY KEY NOT NULL,
        "first_use_at" INTEGER
      );
      INSERT INTO "user" ("id") VALUES ('u1');
    `);
    const db = getDb(new TestD1(raw) as unknown as D1Database);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await expect(
        recordFunnelEventSafe(db, { eventKey: "site_visit", subjectId: "anon-a" }),
      ).resolves.toBeUndefined();
      await expect(recordUserApprovedSafe(db, "u1", null)).resolves.toBeUndefined();
      await expect(recordFirstUseSafe(db, "u1", null)).resolves.toBeUndefined();
    } finally {
      error.mockRestore();
    }
  });
});
