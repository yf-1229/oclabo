import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { expect, test, vi } from "vitest";

/**
 * viewRoutes は requireUser でセッションを解決する。DB を使わないテスト環境なので、
 * `x-test-user` ヘッダーでユーザーを差し替える。
 */
vi.mock("../src/worker/middleware", () => ({
  requireUser: async (
    c: {
      req: { header: (name: string) => string | undefined };
      env: { TEST_USERS?: Record<string, unknown> };
      set: (key: string, value: unknown) => void;
      json: (body: unknown, status: number) => Response;
    },
    next: () => Promise<void>,
  ) => {
    const user = c.env.TEST_USERS?.[c.req.header("x-test-user") ?? ""];
    if (!user) return c.json({ error: "unauthorized" }, 401);
    c.set("user", user);
    await next();
  },
}));

import { viewRoutes } from "../src/worker/routes/views";

type Row = Record<string, unknown>;

/** drizzle-orm/d1 が使う prepare/bind/all/raw だけを node:sqlite で満たす。 */
class TestStatement {
  private params: unknown[] = [];

  constructor(
    private db: DatabaseSync,
    private sql: string,
  ) {}

  bind(...params: unknown[]) {
    this.params = params;
    return this;
  }

  all() {
    const results = this.db.prepare(this.sql).all(...(this.params as never[])) as Row[];
    return { success: true, results };
  }

  raw() {
    return this.all().results.map((row) => Object.values(row));
  }

  run() {
    const result = this.db.prepare(this.sql).run(...(this.params as never[]));
    return {
      success: true,
      meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) },
    };
  }
}

class TestD1 {
  constructor(private db: DatabaseSync) {}
  prepare(sql: string) {
    return new TestStatement(this.db, sql);
  }
  async batch(statements: TestStatement[]) {
    return statements.map((statement) => statement.all());
  }
}

const MIGRATIONS = join(process.cwd(), "migrations");

/** upTo を指定すると、そのファイルまで適用する (migration の差分テスト用)。 */
function newDatabase(upTo = "9999") {
  const db = new DatabaseSync(":memory:");
  const files = readdirSync(MIGRATIONS)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of files) {
    if (file > upTo) break;
    db.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  }
  return db;
}

const NOW = 1_700_000_000;

function seed(db: DatabaseSync) {
  // migration 0008 が既定グループ g1 を作る。ユーザーと所属だけ足す。
  db.exec(`
    INSERT INTO "user" ("id", "name", "email", "email_verified", "role", "status", "created_at", "updated_at")
    VALUES ('alice', 'Alice', 'alice@example.com', 1, 'member', 'active', ${NOW}, ${NOW}),
           ('bob', 'Bob', 'bob@example.com', 1, 'member', 'active', ${NOW}, ${NOW}),
           ('carol', 'Carol', 'carol@example.com', 1, 'member', 'active', ${NOW}, ${NOW});
    INSERT INTO "group_members" ("group_id", "user_id", "role")
    VALUES ('g1', 'alice', 'member'), ('g1', 'bob', 'member'), ('g1', 'carol', 'facilitator');
  `);
}

const USERS = {
  alice: { id: "alice", role: "member" },
  bob: { id: "bob", role: "member" },
  carol: { id: "carol", role: "member" },
} as const;

function setup() {
  const db = newDatabase();
  seed(db);
  const app = new Hono();
  app.route("/views", viewRoutes);
  const env = { DB: new TestD1(db) as unknown as D1Database, TEST_USERS: USERS };
  const call = (method: string, path: string, user: keyof typeof USERS, body?: unknown) =>
    app.request(
      path,
      {
        method,
        headers: { "x-test-user": user, "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      env,
    );
  return { db, call };
}

const FILTER = { text: "", assigneeId: "", priority: "all" as const, label: "", overdueOnly: false };

test("0030 は既存の個人ビューを shared = 0 / created_by = user_id で残す", () => {
  const db = newDatabase("0029");
  seed(db);
  db.exec(`
    INSERT INTO "saved_views" ("id", "user_id", "group_id", "name", "config", "created_at", "updated_at")
    VALUES ('legacy', 'alice', 'g1', '旧ビュー', '{"text":"x"}', ${NOW}, ${NOW});
  `);

  db.exec(readFileSync(join(MIGRATIONS, "0031_saved_view_sharing.sql"), "utf8"));

  const row = db
    .prepare('SELECT "user_id", "shared", "created_by" FROM "saved_views" WHERE "id" = ?')
    .get("legacy");
  expect(row).toEqual({ user_id: "alice", shared: 0, created_by: "alice" });
});

test("共有ビューは同グループの他メンバーに見え、個人ビューは見えない", async () => {
  const { call } = setup();
  const personal = await call("POST", "/views", "alice", {
    groupId: "g1",
    name: "個人ビュー",
    config: FILTER,
  });
  expect(personal.status).toBe(201);
  const shared = await call("POST", "/views", "alice", {
    groupId: "g1",
    name: "共有ビュー",
    config: FILTER,
    shared: true,
  });
  expect(shared.status).toBe(201);
  expect((await shared.json()).view.shared).toBe(true);

  const bob = await call("GET", "/views?groupId=g1", "bob");
  expect(bob.status).toBe(200);
  const bobViews = (await bob.json()).views;
  expect(bobViews.map((view: { name: string }) => view.name)).toEqual(["共有ビュー"]);
  expect(bobViews[0].shared).toBe(true);
  expect(bobViews[0].createdBy).toBe("alice");

  const alice = await call("GET", "/views?groupId=g1", "alice");
  const aliceNames = (await alice.json()).views.map((view: { name: string }) => view.name);
  expect(aliceNames).toEqual(["個人ビュー", "共有ビュー"]);
});

test("共有ビューの編集・削除は作成者かグループ管理者だけ (他メンバーは 403)", async () => {
  const { call } = setup();
  const created = await call("POST", "/views", "alice", {
    groupId: "g1",
    name: "共有ビュー",
    config: FILTER,
    shared: true,
  });
  const id = (await created.json()).view.id as string;

  expect((await call("PATCH", `/views/${id}`, "bob", { name: "改ざん" })).status).toBe(403);
  expect((await call("DELETE", `/views/${id}`, "bob")).status).toBe(403);

  const byCreator = await call("PATCH", `/views/${id}`, "alice", { name: "作成者が変更" });
  expect(byCreator.status).toBe(200);
  expect((await byCreator.json()).view.name).toBe("作成者が変更");

  const byManager = await call("PATCH", `/views/${id}`, "carol", { name: "管理者が変更" });
  expect(byManager.status).toBe(200);
  expect((await byManager.json()).view.name).toBe("管理者が変更");

  expect((await call("DELETE", `/views/${id}`, "carol")).status).toBe(204);
});

test("個人ビューはグループ管理者でも他人は変更・削除できない", async () => {
  const { call } = setup();
  const created = await call("POST", "/views", "alice", {
    groupId: "g1",
    name: "個人ビュー",
    config: FILTER,
  });
  const id = (await created.json()).view.id as string;

  expect((await call("PATCH", `/views/${id}`, "bob", { name: "改ざん" })).status).toBe(403);
  expect((await call("PATCH", `/views/${id}`, "carol", { name: "改ざん" })).status).toBe(403);
  expect((await call("DELETE", `/views/${id}`, "carol")).status).toBe(403);
  expect((await call("DELETE", `/views/${id}`, "alice")).status).toBe(204);
});

test("PATCH で個人ビューを共有に切り替えられる", async () => {
  const { call } = setup();
  const created = await call("POST", "/views", "alice", {
    groupId: "g1",
    name: "あとで共有",
    config: FILTER,
  });
  const id = (await created.json()).view.id as string;

  const shared = await call("PATCH", `/views/${id}`, "alice", { shared: true });
  expect(shared.status).toBe(200);
  expect((await shared.json()).view.shared).toBe(true);

  const bob = await call("GET", "/views?groupId=g1", "bob");
  expect((await bob.json()).views.map((view: { name: string }) => view.name)).toEqual(["あとで共有"]);
});
