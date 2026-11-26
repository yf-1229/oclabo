import { Hono } from "hono";
import { describe, expect, test, vi } from "vitest";
import { newDatabase, TestD1 } from "./d1";

/**
 * 複数組織アクセスの結合テスト。better-auth の getSession だけを D1 の
 * session 行に差し替え、middleware・権限・ルートは本物を通す。
 * 切替は実 DB の session.active_org_id を書き換えるので、次のリクエストから効く。
 */
vi.mock("../src/worker/auth", () => ({
  getAuth: (env: Record<string, unknown>) => ({
    api: {
      getSession: async ({ headers }: { headers: Headers }) => {
        const db = env.TEST_DB as
          | { prepare: (sql: string) => { get: (...args: unknown[]) => unknown } }
          | undefined;
        const userId = headers.get("x-test-user");
        if (!db || !userId) return null;
        const account = db.prepare('SELECT * FROM "user" WHERE "id" = ?').get(userId) as
          | Record<string, unknown>
          | undefined;
        const session = db
          .prepare('SELECT * FROM "session" WHERE "user_id" = ? LIMIT 1')
          .get(userId) as Record<string, unknown> | undefined;
        if (!account || !session) return null;
        return {
          session: { id: String(session.id), userId },
          user: {
            id: String(account.id),
            email: String(account.email),
            name: String(account.name),
            role: String(account.role),
            status: String(account.status),
            emailVerified: !!account.email_verified,
            aiEnabled: !!account.ai_enabled,
            digestFrequency: String(account.digest_frequency ?? "off"),
            digestHour: Number(account.digest_hour ?? 9),
            digestWeekday: Number(account.digest_weekday ?? 1),
          },
        };
      },
    },
  }),
}));

import { orgRoutes } from "../src/worker/routes/orgs";
import { taskRoutes } from "../src/worker/routes/tasks";
import { groupRoutes } from "../src/worker/routes/groups";
import { memberRoutes } from "../src/worker/routes/members";
import { permissionRoutes } from "../src/worker/routes/permissions";

const NOW = 1_700_000_000;

function setup() {
  const db = newDatabase();
  db.exec(`
    INSERT INTO "user" ("id", "name", "email", "email_verified", "role", "status", "created_at", "updated_at")
    VALUES
      ('multi', 'Multi', 'multi@example.com', 1, 'guest', 'active', ${NOW}, ${NOW}),
      ('userA', 'User A', 'a@example.com', 1, 'guest', 'active', ${NOW}, ${NOW}),
      ('userB', 'User B', 'b@example.com', 1, 'guest', 'active', ${NOW}, ${NOW});

    INSERT INTO "organizations" ("id", "name", "invite_code", "created_by", "created_at", "updated_at")
    VALUES
      ('orgA', 'Org A', 'AAAA', 'multi', ${NOW}, ${NOW}),
      ('orgB', 'Org B', 'BBBB', 'multi', ${NOW}, ${NOW}),
      ('orgC', 'Org C', 'CCCC', 'multi', ${NOW}, ${NOW}),
      ('orgD', 'Org D', 'DDDD', 'multi', ${NOW}, ${NOW});

    INSERT INTO "organization_roles" ("id", "org_id", "name", "permissions", "position", "is_admin", "created_at", "updated_at")
    VALUES
      ('roleA-admin', 'orgA', 'Admin', '[]', 0, 1, ${NOW}, ${NOW}),
      ('roleB-general', 'orgB', '一般', '["task.create"]', 1, 0, ${NOW}, ${NOW});

    INSERT INTO "organization_members" ("org_id", "user_id", "role_id", "status", "created_at", "updated_at")
    VALUES
      ('orgA', 'multi', 'roleA-admin', 'active', ${NOW}, ${NOW}),
      ('orgA', 'userA', NULL, 'active', ${NOW}, ${NOW}),
      ('orgB', 'multi', 'roleB-general', 'active', ${NOW + 1}, ${NOW + 1}),
      ('orgB', 'userB', NULL, 'active', ${NOW}, ${NOW}),
      ('orgC', 'multi', NULL, 'pending', ${NOW + 2}, ${NOW + 2});

    INSERT INTO "groups" ("id", "name", "org_id", "position", "is_public", "created_at", "updated_at")
    VALUES
      ('gA', 'Group A', 'orgA', 0, 0, ${NOW}, ${NOW}),
      ('gB', 'Group B', 'orgB', 0, 0, ${NOW}, ${NOW});

    INSERT INTO "group_members" ("group_id", "user_id")
    VALUES ('gA', 'multi'), ('gA', 'userA'), ('gB', 'multi'), ('gB', 'userB');

    INSERT INTO "tasks" ("id", "title", "position", "group_id", "org_id", "created_by", "created_at", "updated_at")
    VALUES
      ('taskA', 'Task A', 1, 'gA', 'orgA', 'multi', ${NOW}, ${NOW}),
      ('taskB', 'Task B', 1, 'gB', 'orgB', 'multi', ${NOW}, ${NOW});

    INSERT INTO "session" ("id", "expires_at", "token", "user_id", "created_at", "updated_at", "active_org_id")
    VALUES
      ('sess-multi', ${(NOW + 86400) * 1000}, 'token-multi', 'multi', ${NOW * 1000}, ${NOW * 1000}, NULL),
      ('sess-a', ${(NOW + 86400) * 1000}, 'token-a', 'userA', ${NOW * 1000}, ${NOW * 1000}, NULL);
  `);

  const app = new Hono();
  app.route("/orgs", orgRoutes);
  app.route("/tasks", taskRoutes);
  app.route("/groups", groupRoutes);
  app.route("/members", memberRoutes);
  app.route("/permissions", permissionRoutes);

  const env = {
    DB: new TestD1(db) as unknown as D1Database,
    TEST_DB: db,
    GUEST_EMAIL: "guest@example.com",
  };
  const call = (method: string, path: string, user: string, body?: unknown) =>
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

describe("組織の切替", () => {
  test("切替でタスク・メンバー・権限がアクティブ組織のものになる", async () => {
    const { db, call } = setup();

    // 未指定時は active の最古 (orgA)。
    expect((await (await call("GET", "/tasks", "multi")).json()).tasks.map((t: { id: string }) => t.id)).toEqual([
      "taskA",
    ]);
    const permsA = (await (await call("GET", "/permissions?groupId=gA", "multi")).json()).permissions as string[];
    expect(permsA).toContain("task.delete");

    const switched = await call("POST", "/orgs/orgB/activate", "multi");
    expect(switched.status).toBe(200);
    expect(
      db.prepare('SELECT "active_org_id" FROM "session" WHERE "id" = ?').get("sess-multi"),
    ).toEqual({ active_org_id: "orgB" });

    const tasksB = (await (await call("GET", "/tasks", "multi")).json()).tasks as Array<{ id: string }>;
    expect(tasksB.map((task) => task.id)).toEqual(["taskB"]);

    const membersB = (await (await call("GET", "/members", "multi")).json()).members as Array<{ id: string }>;
    expect(membersB.map((member) => member.id).sort()).toEqual(["multi", "userB"]);

    const permsB = (await (await call("GET", "/permissions?groupId=gB", "multi")).json()).permissions as string[];
    expect(permsB).toContain("task.create");
    expect(permsB).not.toContain("task.delete");

    const groupsB = (await (await call("GET", "/groups", "multi")).json()).groups as Array<{ id: string }>;
    expect(groupsB.map((group) => group.id)).toEqual(["gB"]);

    // 切替前の組織のデータは触れない。
    expect((await call("GET", "/tasks?groupId=gA", "multi")).status).toBe(403);
  });

  test("承認待ちの組織に切り替えると 403 (承認待ち画面) になる", async () => {
    const { call } = setup();
    expect((await call("POST", "/orgs/orgC/activate", "multi")).status).toBe(200);
    expect((await call("GET", "/tasks", "multi")).status).toBe(403);
    expect((await (await call("GET", "/tasks", "multi")).json()).error).toBe("pending");
  });

  test("メンバーでない組織には切り替えられず、アクティブ組織も変わらない", async () => {
    const { db, call } = setup();
    expect((await call("POST", "/orgs/orgD/activate", "multi")).status).toBe(403);
    expect(
      db.prepare('SELECT "active_org_id" FROM "session" WHERE "id" = ?').get("sess-multi"),
    ).toEqual({ active_org_id: null });
    expect((await call("GET", "/tasks", "multi")).status).toBe(200);
  });

  test("組織を作るのは 1 アカウント 1 回、参加は別組織として追加できる", async () => {
    const { db, call } = setup();
    expect((await call("POST", "/orgs", "multi", { name: "三つ目" })).status).toBe(409);
    const joined = await call("POST", "/orgs/join", "multi", { inviteCode: "DDDD" });
    expect(joined.status).toBe(201);
    expect((await joined.json()).activeOrgId).toBe("orgA");
    expect(
      db
        .prepare('SELECT "status" FROM "organization_members" WHERE "org_id" = ? AND "user_id" = ?')
        .get("orgD", "multi"),
    ).toEqual({ status: "pending" });
  });
});
