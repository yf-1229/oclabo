import { describe, expect, test } from "vitest";
import { getDb } from "../src/worker/db/client";
import { initialUserFields, joinInvitedOrg, resolveSignupFields } from "../src/worker/registration";
import { newDatabase, TestD1 } from "./d1";

const owner = "owner@example.com";
const guest = "guest@example.com";
const NOW = 1_700_000_000;

/** 組織 + 一般役職だけを持つ DB。招待コードは INVITE0001。 */
function setup() {
  const raw = newDatabase();
  raw.exec(`
    INSERT INTO "user" ("id", "name", "email", "role", "status", "created_at", "updated_at")
    VALUES
      ('owner', 'Owner', 'owner@example.com', 'owner', 'active', ${NOW}, ${NOW}),
      ('joiner', 'Joiner', 'joiner@example.com', 'guest', 'pending', ${NOW}, ${NOW});

    INSERT INTO "organizations" ("id", "name", "invite_code", "created_by", "created_at", "updated_at")
    VALUES ('org1', 'Org One', 'INVITE0001', 'owner', ${NOW}, ${NOW});

    INSERT INTO "organization_roles" ("id", "org_id", "name", "permissions", "position", "is_admin", "created_at", "updated_at")
    VALUES ('general1', 'org1', '一般', '[]', 0, 0, ${NOW}, ${NOW});
  `);
  return { raw, db: getDb(new TestD1(raw) as unknown as D1Database) };
}

describe("invite-code signup", () => {
  test("有効なコードなら承認待ちを飛ばして active になる", async () => {
    const { db } = setup();
    const fields = await resolveSignupFields(db, "new@example.com", " invite0001 ", owner, guest);
    expect(fields).toEqual({ role: "guest", status: "active" });
  });

  test("無効・欠落コードは従来どおり pending", async () => {
    const { db } = setup();
    await expect(resolveSignupFields(db, "new@example.com", "BADCODE", owner, guest)).resolves.toEqual({
      role: "guest",
      status: "pending",
    });
    await expect(resolveSignupFields(db, "new@example.com", "", owner, guest)).resolves.toEqual({
      role: "guest",
      status: "pending",
    });
  });

  test("オーナー・共有ゲストの特例はコードに関係なく変わらない", async () => {
    const { db } = setup();
    await expect(resolveSignupFields(db, owner, "BADCODE", owner, guest)).resolves.toEqual({
      role: "owner",
      status: "active",
    });
    await expect(resolveSignupFields(db, guest, "", owner, guest)).resolves.toEqual({
      role: "guest",
      status: "active",
      emailVerified: true,
    });
  });

  test("有効なコードは active の組織参加と既定役職を作る", async () => {
    const { raw, db } = setup();
    const joined = await joinInvitedOrg(db, "joiner", "invite0001");
    expect(joined?.org.id).toBe("org1");
    expect(raw.prepare('SELECT "status", "role_id" FROM "organization_members" WHERE "user_id" = ?').get("joiner")).toEqual({
      status: "active",
      role_id: "general1",
    });
    expect(raw.prepare('SELECT "status" FROM "user" WHERE "id" = ?').get("joiner")).toEqual({
      status: "active",
    });
  });

  test("無効なコードでは参加も状態変更もしない", async () => {
    const { raw, db } = setup();
    await expect(joinInvitedOrg(db, "joiner", "BADCODE")).resolves.toBeNull();
    expect(raw.prepare('SELECT COUNT(*) AS "n" FROM "organization_members" WHERE "user_id" = ?').get("joiner")).toEqual({
      n: 0,
    });
    expect(raw.prepare('SELECT "status" FROM "user" WHERE "id" = ?').get("joiner")).toEqual({
      status: "pending",
    });
  });
});

describe("initialUserFields", () => {
  test("新規登録は guest/pending", () => {
    expect(initialUserFields("new@example.com", owner, guest)).toEqual({
      role: "guest",
      status: "pending",
    });
  });

  test("オーナーは owner/active", () => {
    expect(initialUserFields("OWNER@example.com", owner, guest)).toEqual({
      role: "owner",
      status: "active",
    });
  });

  test("共有ゲストは guest/active で確認済み", () => {
    expect(initialUserFields("guest@example.com", owner, guest)).toEqual({
      role: "guest",
      status: "active",
      emailVerified: true,
    });
  });
});
