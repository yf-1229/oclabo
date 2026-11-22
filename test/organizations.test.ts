import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";

/**
 * 0032 の移行テスト。導入前の最小スキーマを作り、migration を 1 回適用して
 * 既存ユーザーが従来と同じ操作を維持できることを確認する。
 */
function legacyDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE "user" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "name" TEXT NOT NULL,
      "email" TEXT NOT NULL UNIQUE,
      "role" TEXT NOT NULL DEFAULT 'member',
      "status" TEXT NOT NULL DEFAULT 'pending',
      "created_at" INTEGER NOT NULL,
      "updated_at" INTEGER NOT NULL
    );
    CREATE TABLE "groups" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "name" TEXT NOT NULL
    );
    CREATE TABLE "group_members" (
      "group_id" TEXT NOT NULL REFERENCES "groups"("id") ON DELETE CASCADE,
      "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
      "role" TEXT NOT NULL DEFAULT 'member',
      PRIMARY KEY ("group_id", "user_id")
    );
    CREATE TABLE "role_permissions" (
      "role" TEXT NOT NULL,
      "permission" TEXT NOT NULL,
      "allowed" INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY ("role", "permission")
    );
    CREATE TABLE "tasks" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "assignee_selectors" TEXT NOT NULL DEFAULT '[]'
    );

    INSERT INTO "user" ("id", "name", "email", "role", "status", "created_at", "updated_at")
    VALUES
      ('owner', 'Owner', 'owner@example.com', 'owner', 'active', 1, 1),
      ('fac', 'Fac', 'fac@example.com', 'facilitator', 'active', 2, 2),
      ('mem', 'Mem', 'mem@example.com', 'member', 'active', 3, 3),
      ('pend', 'Pend', 'pend@example.com', 'member', 'pending', 4, 4),
      ('guest', 'Guest', 'guest@example.com', 'guest', 'active', 5, 5),
      ('susp', 'Susp', 'susp@example.com', 'member', 'suspended', 6, 6);

    INSERT INTO "groups" ("id", "name") VALUES ('g1', '全体');
    INSERT INTO "group_members" ("group_id", "user_id", "role") VALUES
      ('g1', 'fac', 'facilitator'),
      ('g1', 'mem', 'member');

    -- 導入前のカスタム権限: member は news.create を追加し task.create を剥奪していた。
    INSERT INTO "role_permissions" ("role", "permission", "allowed")
    VALUES ('member', 'news.create', 1), ('member', 'task.create', 0);

    INSERT INTO "tasks" ("id", "assignee_selectors") VALUES
      ('t1', '["all","facilitator"]'),
      ('t2', '["member"]');
  `);
  db.exec(readFileSync(join(process.cwd(), "migrations", "0032_organizations.sql"), "utf8"));
  return db;
}

type Row = Record<string, unknown>;

test("全ユーザーが既定組織へ移り、facilitator は Admin・member は一般になる", () => {
  const db = legacyDatabase();

  const memberships = db
    .prepare(
      `SELECT m."user_id", m."status", r."name" AS "role", r."is_admin"
       FROM "organization_members" m
       LEFT JOIN "organization_roles" r ON r."id" = m."role_id"
       ORDER BY m."user_id"`,
    )
    .all() as Row[];

  expect(memberships).toEqual([
    { user_id: "fac", status: "active", role: "Admin", is_admin: 1 },
    { user_id: "guest", status: "pending", role: null, is_admin: null },
    { user_id: "mem", status: "active", role: "一般", is_admin: 0 },
    { user_id: "owner", status: "active", role: null, is_admin: null },
    { user_id: "pend", status: "pending", role: "一般", is_admin: 0 },
    { user_id: "susp", status: "suspended", role: "一般", is_admin: 0 },
  ]);

  expect(db.prepare('SELECT "role" FROM "user" WHERE "id" = ?').get("owner")).toEqual({
    role: "owner",
  });
  for (const id of ["fac", "mem", "pend", "guest", "susp"]) {
    expect(db.prepare('SELECT "role" FROM "user" WHERE "id" = ?').get(id)).toEqual({
      role: "guest",
    });
  }
});

test("一般役職は role_permissions の差分を畳み込み、導入前の操作を維持する", () => {
  const db = legacyDatabase();
  const row = db
    .prepare('SELECT "permissions" FROM "organization_roles" WHERE "id" = ?')
    .get("role-default-general") as { permissions: string };
  const permissions = JSON.parse(row.permissions) as string[];

  // 導入前の member 既定値 (削除・アップロードなど) はそのまま使える。
  expect(permissions).toContain("task.delete");
  expect(permissions).toContain("comment.create");
  expect(permissions).toContain("file.upload");
  // role_permissions の上書きを反映する。
  expect(permissions).not.toContain("task.create");
  expect(permissions).toContain("news.create");
  // Admin 固定キーとグループ権限はカスタム役職に入らない。
  expect(permissions).not.toContain("member.approve");
  expect(permissions).not.toContain("group.permission");
});

test("Admin 役職は全権限を持ち、旧テーブルは廃止される", () => {
  const db = legacyDatabase();
  const row = db
    .prepare('SELECT "permissions", "is_admin" FROM "organization_roles" WHERE "id" = ?')
    .get("role-default-admin") as { permissions: string; is_admin: number };
  const permissions = JSON.parse(row.permissions) as string[];
  expect(row.is_admin).toBe(1);
  expect(permissions).toContain("member.approve");
  expect(permissions).toContain("org.manage");
  expect(permissions).toContain("task.delete");

  expect(
    db.prepare('SELECT name FROM sqlite_master WHERE type = ? AND name = ?').get(
      "table",
      "role_permissions",
    ),
  ).toBeUndefined();
  const columns = (db.prepare("PRAGMA table_info(group_members)").all() as Row[]).map(
    (column) => column.name,
  );
  expect(columns).toEqual(["group_id", "user_id"]);
});

test("担当者のワイルドカードは facilitator から admin へ置き換わる", () => {
  const db = legacyDatabase();
  expect(
    (db.prepare('SELECT "assignee_selectors" FROM "tasks" WHERE "id" = ?').get("t1") as Row)
      .assignee_selectors,
  ).toBe('["all","admin"]');
  expect(
    (db.prepare('SELECT "assignee_selectors" FROM "tasks" WHERE "id" = ?').get("t2") as Row)
      .assignee_selectors,
  ).toBe('["member"]');
});
