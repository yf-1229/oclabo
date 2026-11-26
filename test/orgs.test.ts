import { Hono } from "hono";
import { describe, expect, test, vi } from "vitest";
import { PERMISSION_KEYS, type PermissionKey } from "../src/shared/permissions";
import { newDatabase, TestD1 } from "./d1";

/**
 * 組織 API の結合テスト。セッション解決は `x-test-user` で差し替え、
 * それ以外 (権限・DB) は本物を通す。
 */
vi.mock("../src/worker/middleware", () => {
  type TestUser = { id: string; role: string; isAdmin?: boolean; membershipStatus?: string | null };
  const resolve = (c: {
    req: { header: (name: string) => string | undefined };
    env: { TEST_USER?: (id: string) => TestUser | null };
    set: (key: string, value: unknown) => void;
  }) => c.env.TEST_USER?.(c.req.header("x-test-user") ?? "") ?? null;

  return {
    requireAccount: async (c: never, next: () => Promise<void>) => {
      const user = resolve(c);
      if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
      c.set("user", user);
      await next();
    },
    requireUser: async (c: never, next: () => Promise<void>) => {
      const user = resolve(c);
      if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
      if (user.role !== "owner" && user.membershipStatus !== "active") {
        return Response.json({ error: "pending" }, { status: 403 });
      }
      c.set("user", user);
      await next();
    },
    requireOrgAdmin: async (c: never, next: () => Promise<void>) => {
      const user = resolve(c);
      if (!user || (user.role !== "owner" && !user.isAdmin)) {
        return Response.json({ error: "forbidden" }, { status: 403 });
      }
      c.set("user", user);
      await next();
    },
    requireOwner: async (c: never, next: () => Promise<void>) => {
      const user = resolve(c);
      if (!user || user.role !== "owner") {
        return Response.json({ error: "forbidden" }, { status: 403 });
      }
      c.set("user", user);
      await next();
    },
  };
});

import { orgRoutes } from "../src/worker/routes/orgs";
import { permissionRoutes } from "../src/worker/routes/permissions";
import { can } from "../src/worker/permissions";
import { getDb } from "../src/worker/db/client";
import type { SessionUser } from "../src/shared/tasks";

const NOW = 1_700_000_000;
const GENERAL_PERMISSIONS = [
  "task.create",
  "task.edit",
  "task.delete",
  "comment.create",
  "comment.delete",
  "decision.create",
  "decision.edit",
  "decision.delete",
  "event.create",
  "event.edit",
  "event.delete",
  "event.attend",
  "log.edit",
  "log.delete",
  "file.upload",
  "file.edit",
  "file.delete",
  "goWithMe.search",
  "survey.import",
  "survey.delete",
  "survey.saveAnalysis",
] satisfies PermissionKey[];

function setup() {
  const db = newDatabase();
  db.exec(`
    INSERT INTO "user" ("id", "name", "email", "email_verified", "role", "status", "created_at", "updated_at")
    VALUES
      ('owner', 'Owner', 'owner@example.com', 1, 'owner', 'active', ${NOW}, ${NOW}),
      ('admin', 'Admin', 'admin@example.com', 1, 'guest', 'active', ${NOW}, ${NOW}),
      ('member', 'Member', 'member@example.com', 1, 'guest', 'active', ${NOW}, ${NOW}),
      ('editor', 'Editor', 'editor@example.com', 1, 'guest', 'active', ${NOW}, ${NOW}),
      ('outside', 'Outside', 'outside@example.com', 1, 'guest', 'active', ${NOW}, ${NOW}),
      ('joiner', 'Joiner', 'joiner@example.com', 1, 'guest', 'active', ${NOW}, ${NOW});

    INSERT INTO "organizations" ("id", "name", "invite_code", "created_by", "created_at", "updated_at")
    VALUES ('org1', 'Org One', 'INVITE0001', 'owner', ${NOW}, ${NOW});

    INSERT INTO "organization_roles" ("id", "org_id", "name", "permissions", "position", "is_admin", "created_at", "updated_at")
    VALUES
      ('admin1', 'org1', 'Admin', '${JSON.stringify(PERMISSION_KEYS)}', 0, 1, ${NOW}, ${NOW}),
      ('general1', 'org1', '一般', '${JSON.stringify(GENERAL_PERMISSIONS)}', 1, 0, ${NOW}, ${NOW});

    INSERT INTO "organization_members" ("org_id", "user_id", "role_id", "status", "created_at", "updated_at")
    VALUES
      ('org1', 'owner', NULL, 'active', ${NOW}, ${NOW}),
      ('org1', 'admin', 'admin1', 'active', ${NOW}, ${NOW}),
      ('org1', 'member', 'general1', 'active', ${NOW}, ${NOW}),
      ('org1', 'editor', 'general1', 'active', ${NOW}, ${NOW});

    UPDATE "groups" SET "org_id" = 'org1' WHERE "id" = 'g1';

    INSERT INTO "group_members" ("group_id", "user_id")
    VALUES ('g1', 'admin'), ('g1', 'member'), ('g1', 'editor');
  `);
  function userFor(id: string): SessionUser | null {
    const row = db
      .prepare(
        `SELECT u."id", u."name", u."email", u."role", u."status", u."email_verified",
                m."org_id", m."role_id", m."status" AS "membership_status",
                r."name" AS "role_name", r."is_admin", r."permissions"
         FROM "user" u
         LEFT JOIN "organization_members" m ON m."user_id" = u."id"
         LEFT JOIN "organization_roles" r ON r."id" = m."role_id"
         WHERE u."id" = ?`,
      )
      .get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    let permissions: PermissionKey[] = [];
    try {
      permissions = row.permissions ? (JSON.parse(String(row.permissions)) as PermissionKey[]) : [];
    } catch {
      permissions = [];
    }
    return {
      id: String(row.id),
      name: String(row.name),
      email: String(row.email),
      role: row.role === "owner" ? "owner" : "guest",
      status: row.status as SessionUser["status"],
      emailVerified: !!row.email_verified,
      aiEnabled: true,
      orgId: (row.org_id as string | null) ?? null,
      roleId: (row.role_id as string | null) ?? null,
      roleName: (row.role_name as string | null) ?? null,
      isAdmin: !!row.is_admin,
      membershipStatus: (row.membership_status as SessionUser["membershipStatus"]) ?? null,
      rolePermissions: permissions,
      preview: false,
    };
  }

  const app = new Hono();
  app.route("/orgs", orgRoutes);
  app.route("/permissions", permissionRoutes);
  const env = { DB: new TestD1(db) as unknown as D1Database, TEST_USER: userFor };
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
  return { db, env, call, userFor };
}

describe("オンボーディング", () => {
  test("組織を作成すると Admin として active になり、役職 2 つと招待コードができる", async () => {
    const { db, call } = setup();
    const created = await call("POST", "/orgs", "outside", { name: "新しい組織" });
    expect(created.status).toBe(201);
    const body = await created.json();
    expect(body.membership).toMatchObject({ status: "active", isAdmin: true, roleName: "Admin" });
    expect(body.org.inviteCode).toHaveLength(10);

    expect(
      db.prepare('SELECT COUNT(*) AS "n" FROM "organization_roles" WHERE "org_id" = ?').get(body.org.id),
    ).toEqual({ n: 2 });
    expect(
      db.prepare('SELECT "status", "role_id" FROM "organization_members" WHERE "user_id" = ?').get("outside"),
    ).toMatchObject({ status: "active" });
    expect(db.prepare('SELECT "status" FROM "user" WHERE "id" = ?').get("outside")).toEqual({
      status: "active",
    });

    const me = await call("GET", "/orgs/me", "outside");
    expect(me.status).toBe(200);
    expect((await me.json()).org.inviteCode).toHaveLength(10);
  });

  test("コード参加は pending になり、Admin の承認で active + 一般役職になる", async () => {
    const { db, call } = setup();
    const joined = await call("POST", "/orgs/join", "joiner", { inviteCode: "invite0001" });
    expect(joined.status).toBe(201);
    expect((await joined.json()).membership.status).toBe("pending");

    const me = await call("GET", "/orgs/me", "joiner");
    const meBody = await me.json();
    expect(meBody.org.name).toBe("Org One");
    expect(meBody.membership.status).toBe("pending");
    // 承認前は招待コードを返さない。
    expect(meBody.org.inviteCode).toBeNull();

    const beforeApprove = await call("GET", "/orgs/org1/members", "joiner");
    expect(beforeApprove.status).toBe(403);

    const approved = await call("POST", "/orgs/org1/members/joiner/approve", "admin");
    expect(approved.status).toBe(200);
    expect(
      db.prepare('SELECT "status", "role_id" FROM "organization_members" WHERE "user_id" = ?').get("joiner"),
    ).toEqual({ status: "active", role_id: "general1" });

    const members = await call("GET", "/orgs/org1/members", "admin");
    const rows = (await members.json()).members as Array<Record<string, unknown>>;
    expect(rows.find((row) => row.userId === "joiner")).toMatchObject({
      status: "active",
      roleName: "一般",
      isAdmin: false,
    });
  });
});

describe("Admin のメンバー管理", () => {
  test("停止すると suspended になり、再有効化できる", async () => {
    const { db, call } = setup();
    expect((await call("POST", "/orgs/org1/members/member/suspend", "admin")).status).toBe(200);
    expect(
      db.prepare('SELECT "status" FROM "organization_members" WHERE "user_id" = ?').get("member"),
    ).toEqual({ status: "suspended" });
    expect((await call("POST", "/orgs/org1/members/member/approve", "admin")).status).toBe(200);
    expect(
      db.prepare('SELECT "status" FROM "organization_members" WHERE "user_id" = ?').get("member"),
    ).toEqual({ status: "active" });
  });

  test("招待コードを再発行でき、古いコードでは参加できない", async () => {
    const { call } = setup();
    const rotated = await call("POST", "/orgs/org1/invite-code/rotate", "admin");
    expect(rotated.status).toBe(200);
    const code = (await rotated.json()).inviteCode as string;
    expect(code).not.toBe("INVITE0001");
    expect((await call("POST", "/orgs/join", "joiner", { inviteCode: "INVITE0001" })).status).toBe(404);
    expect((await call("POST", "/orgs/join", "joiner", { inviteCode: code })).status).toBe(201);
  });

  test("owner は通常のメンバー一覧に出ない (owner 自身が見るときだけ出る)", async () => {
    const { call } = setup();
    const asAdmin = (await (await call("GET", "/orgs/org1/members", "admin")).json()).members as Array<{
      userId: string;
    }>;
    expect(asAdmin.map((row) => row.userId)).not.toContain("owner");

    const asOwner = (await (await call("GET", "/orgs/org1/members", "owner")).json()).members as Array<{
      userId: string;
    }>;
    expect(asOwner.map((row) => row.userId)).toContain("owner");
  });
});

describe("カスタム役職", () => {
  test("CRUD と実効権限: 役職の permissions ∩ グループ段階になる", async () => {
    const { db, env, call, userFor } = setup();
    const created = await call("POST", "/orgs/org1/roles", "admin", {
      name: "編集者",
      permissions: ["task.create"],
    });
    expect(created.status).toBe(201);
    const roleId = (await created.json()).role.id as string;

    expect(
      (await call("PUT", `/orgs/org1/roles/${roleId}`, "admin", {
        name: "編集者+",
        permissions: ["task.create", "task.edit"],
      })).status,
    ).toBe(200);

    expect(
      (await call("PUT", `/orgs/org1/members/editor/role`, "admin", { roleId })).status,
    ).toBe(200);

    const editor = userFor("editor")!;
    const drizzle = getDb(env.DB);
    expect(await can(drizzle, editor, "g1", "task.create")).toBe(true);
    expect(await can(drizzle, editor, "g1", "task.delete")).toBe(false);
    expect(await can(drizzle, editor, null, "task.create")).toBe(false);
    expect(await can(drizzle, editor, null, "member.approve")).toBe(false);

    // 実効権限 API にも反映される。
    const perms = await call("GET", "/permissions?groupId=g1", "editor");
    expect((await perms.json()).permissions).toEqual(["task.create", "task.edit"]);

    // 使用中の役職は削除できない。
    expect((await call("DELETE", `/orgs/org1/roles/${roleId}`, "admin")).status).toBe(409);
    await call("PUT", `/orgs/org1/members/editor/role`, "admin", { roleId: "general1" });
    expect((await call("DELETE", `/orgs/org1/roles/${roleId}`, "admin")).status).toBe(204);
  });

  test("Admin 役職は編集・削除できず、カスタム役職に Admin 固定キーは入れられない", async () => {
    const { call } = setup();
    expect((await call("PUT", "/orgs/org1/roles/admin1", "admin", { name: "X" })).status).toBe(400);
    expect((await call("DELETE", "/orgs/org1/roles/admin1", "admin")).status).toBe(400);
    expect(
      (await call("POST", "/orgs/org1/roles", "admin", {
        name: "危険",
        permissions: ["member.approve"],
      })).status,
    ).toBe(400);
  });
});
