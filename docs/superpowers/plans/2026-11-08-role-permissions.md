# 役職ごとの操作権限 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 役職ごとの操作権限を全体設定（オーナー）とグループ設定（ファシリテーター）で管理し、API と UI の両方で強制する。あわせてグループなしのコンテンツを廃止する。

**Architecture:** `src/shared/permissions.ts` に操作キー・3段階・初期値を定義し、Worker の `can()` が DB の上書きとグループ段階を解決する。API は各 mutation で `can()` を呼び、クライアントは `/api/permissions` の実効権限でボタンを出し分ける。

**Tech Stack:** Cloudflare Workers, Hono, Drizzle + D1, React + MUI, Vitest

**Spec:** `docs/superpowers/specs/2026-11-08-role-permissions-design.md`

## Global Constraints

- オーナーは常に全許可。ゲスト・未承認・停止中は従来通り `requireUser` で遮断する。
- グループの実効権限 = 全体設定の許可 ∩ グループ段階の許可。
- グループなしの行は作らない。既存の `group_id IS NULL` は `g1` に移行し、新規作成は `groupId` 必須。
- 初期値は現在の挙動を維持する（メンバーはグループ内の作成・編集・削除可、エクスポートはオーナーのみ）。
- migration は `0011_permissions.sql`。タスク機能は別計画（`0012_task_assignees.sql`）。
- 各タスクの最後に `npm run typecheck && npm test` を通す。最終タスクで `npm run build` も通す。
- コミットは Conventional Commits（例: `feat: add permission resolver`）。

## Review Focus

1. **mutation ルートのチェック漏れ** — 権限回避になる。Task 5 / Task 6 のルート別チェックリストと手動確認で全ルートを叩く。
2. **`groupId: null` の作成** — グループなし行が復活する。Task 5 / Task 6 の validation テストで null / 未指定を拒否する。
3. **グループファシリテーターによる昇格** — 他のファシリテーターやオーナーの段階を変えられる。Task 4 の API 手動確認で 403 を確認する。
4. **明示的な拒否が保存されない** — 初期値で許可されている操作を外しても効かない。Task 1 の `applyOverrides` テストと Task 4 の保存→再取得で確認する。
5. **既存のグループなし行が消える** — `g1` へ移行されず一覧から見えなくなる。Task 2 の migration 検証クエリで 0 件を確認する。

---

### Task 1: 共有の権限定義と純粋な解決ロジック

**Files:**
- Create: `src/shared/permissions.ts`
- Test: `test/permissions.test.ts`

**Interfaces:**
- Produces:
  - `PERMISSION_KEYS: readonly PermissionKey[]`
  - `type PermissionKey`
  - `PERMISSION_LABELS: Record<PermissionKey, string>`
  - `PERMISSION_GROUPS: Array<{ label: string; keys: PermissionKey[] }>`
  - `GLOBAL_PERMISSION_KEYS: PermissionKey[]`
  - `CONFIGURABLE_PERMISSION_KEYS: PermissionKey[]`
  - `GROUP_PERMISSION_KEYS: PermissionKey[]`
  - `LEVELS: readonly PermissionLevel[]`, `type PermissionLevel`
  - `LEVEL_LABELS: Record<PermissionLevel, string>`
  - `LEVEL_PERMISSIONS: Record<PermissionLevel, PermissionKey[]>`
  - `DEFAULT_ROLE_PERMISSIONS: Record<"facilitator" | "member", PermissionKey[]>`
  - `isGlobalPermission(key: PermissionKey): boolean`
  - `levelAllows(level: PermissionLevel, key: PermissionKey): boolean`
  - `applyOverrides(defaults: PermissionKey[], rows: Array<{ permission: PermissionKey; allowed: boolean }>): PermissionKey[]`
  - `resolvePermissions(input: { role: "owner" | "facilitator" | "member" | "guest"; groupRole?: "member" | "facilitator" | null; level?: PermissionLevel | null; overrides?: Partial<Record<"facilitator" | "member", PermissionKey[]>> }): PermissionKey[]`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, test } from "vitest";
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_KEYS,
  applyOverrides,
  levelAllows,
  resolvePermissions,
} from "../src/shared/permissions";

describe("levelAllows", () => {
  test("view は閲覧と出欠だけ", () => {
    expect(levelAllows("view", "event.attend")).toBe(true);
    expect(levelAllows("view", "task.create")).toBe(false);
  });

  test("edit は作成・編集、manage は削除も", () => {
    expect(levelAllows("edit", "task.create")).toBe(true);
    expect(levelAllows("edit", "task.delete")).toBe(false);
    expect(levelAllows("manage", "task.delete")).toBe(true);
  });
});

describe("applyOverrides", () => {
  test("allowed=false は初期値から削除する", () => {
    const result = applyOverrides(["task.create", "task.delete"], [
      { permission: "task.delete", allowed: false },
    ]);
    expect(result).toEqual(["task.create"]);
  });

  test("allowed=true は追加する", () => {
    const result = applyOverrides(["task.create"], [
      { permission: "task.delete", allowed: true },
    ]);
    expect(result).toEqual(["task.create", "task.delete"]);
  });
});

describe("resolvePermissions", () => {
  test("owner は全キー", () => {
    expect(resolvePermissions({ role: "owner" })).toEqual([...PERMISSION_KEYS]);
  });

  test("グループなしは全体スコープだけ", () => {
    expect(resolvePermissions({ role: "member" })).toEqual([]);
    expect(
      resolvePermissions({ role: "member", overrides: { member: ["news.create"] } }),
    ).toEqual(["news.create"]);
  });

  test("view は作成できない", () => {
    const keys = resolvePermissions({ role: "member", groupRole: "member", level: "view" });
    expect(keys).toContain("event.attend");
    expect(keys).not.toContain("task.create");
  });

  test("manage は削除できるが news はできない", () => {
    const keys = resolvePermissions({ role: "member", groupRole: "member", level: "manage" });
    expect(keys).toContain("task.delete");
    expect(keys).not.toContain("news.create");
  });

  test("グループファシリテーターは group.permission と manage 相当", () => {
    const keys = resolvePermissions({ role: "member", groupRole: "facilitator", level: "view" });
    expect(keys).toContain("group.permission");
    expect(keys).toContain("task.delete");
  });

  test("全体上限がグループ段階より狭ければ上限に従う", () => {
    const keys = resolvePermissions({
      role: "member",
      groupRole: "member",
      level: "manage",
      overrides: { member: ["task.create"] },
    });
    expect(keys).toContain("task.create");
    expect(keys).not.toContain("task.delete");
  });

  test("初期値は現在のメンバー挙動を維持する", () => {
    expect(DEFAULT_ROLE_PERMISSIONS.member).toContain("task.delete");
    expect(DEFAULT_ROLE_PERMISSIONS.member).not.toContain("news.create");
    expect(DEFAULT_ROLE_PERMISSIONS.facilitator).toContain("news.create");
    expect(DEFAULT_ROLE_PERMISSIONS.facilitator).not.toContain("export.run");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- test/permissions.test.ts`
Expected: FAIL with "Cannot find module '../src/shared/permissions'".

- [ ] **Step 3: Implement `src/shared/permissions.ts`**

Define the keys in this order: task, decision, event, log, file, goWithMe, export, news, group.permission.

```ts
export const PERMISSION_KEYS = [
  "task.create", "task.edit", "task.delete",
  "decision.create", "decision.edit", "decision.delete",
  "event.create", "event.edit", "event.delete", "event.attend",
  "log.import", "log.edit", "log.delete",
  "file.upload", "file.edit", "file.delete",
  "goWithMe.search", "goWithMe.reindex", "goWithMe.label",
  "export.run",
  "news.create", "news.edit", "news.delete",
  "group.permission",
] as const;
```

- `GLOBAL_PERMISSION_KEYS = ["news.create", "news.edit", "news.delete"]`
- `CONFIGURABLE_PERMISSION_KEYS = PERMISSION_KEYS.filter((key) => key !== "group.permission")`
- `GROUP_PERMISSION_KEYS = CONFIGURABLE_PERMISSION_KEYS.filter((key) => !GLOBAL_PERMISSION_KEYS.includes(key))`
- `LEVEL_PERMISSIONS.view = ["event.attend", "goWithMe.search"]`
- `LEVEL_PERMISSIONS.edit = [...view, "task.create", "task.edit", "decision.create", "decision.edit", "event.create", "event.edit", "log.import", "log.edit", "file.upload", "file.edit"]`
- `LEVEL_PERMISSIONS.manage = [...edit, "task.delete", "decision.delete", "event.delete", "log.delete", "file.delete", "goWithMe.reindex", "goWithMe.label", "export.run"]`
- `DEFAULT_ROLE_PERMISSIONS.facilitator = CONFIGURABLE_PERMISSION_KEYS.filter((key) => key !== "export.run")`
- `DEFAULT_ROLE_PERMISSIONS.member = GROUP_PERMISSION_KEYS.filter((key) => !["goWithMe.reindex", "goWithMe.label", "export.run"].includes(key))`
- `applyOverrides` starts with a `Set` of defaults, applies rows, and returns `PERMISSION_KEYS.filter((key) => set.has(key))` to keep canonical order.
- `resolvePermissions`:
  - `guest` → `[]`; `owner` → `[...PERMISSION_KEYS]`.
  - `global = overrides?.[role] ?? DEFAULT_ROLE_PERMISSIONS[role]`.
  - No `groupRole` → `PERMISSION_KEYS.filter((key) => isGlobalPermission(key) && global.includes(key))`.
  - With `groupRole` → `level = groupRole === "facilitator" ? "manage" : (input.level ?? "manage")`; include `group.permission` only for `groupRole === "facilitator"`; include global-scoped keys when in `global`; include group-scoped keys when in both `global` and `LEVEL_PERMISSIONS[level]`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- test/permissions.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/shared/permissions.ts test/permissions.test.ts
git commit -m "feat: add shared permission definitions"
```

---

### Task 2: 権限テーブルとグループなし行の移行

**Files:**
- Modify: `src/worker/db/schema.ts`
- Create: `migrations/0011_permissions.sql`

**Interfaces:**
- Produces: `rolePermissions`, `groupMemberLevels` Drizzle tables with the columns below.

- [ ] **Step 1: Add the tables to `schema.ts`**

```ts
export const rolePermissions = sqliteTable(
  "role_permissions",
  {
    role: text("role").notNull(),
    permission: text("permission").notNull(),
    allowed: integer("allowed", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [primaryKey({ columns: [table.role, table.permission] })],
);

export const groupMemberLevels = sqliteTable(
  "group_member_levels",
  {
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    level: text("level", { enum: ["view", "edit", "manage"] }).notNull().default("manage"),
  },
  (table) => [primaryKey({ columns: [table.groupId, table.userId] })],
);
```

Place `groupMemberLevels` after `groups` (it references `groups`). Place `rolePermissions` near the other tables.

- [ ] **Step 2: Write `migrations/0011_permissions.sql`**

```sql
-- グループなしの行を既定グループ g1 に寄せる (0008 で作成済み)。
UPDATE "tasks" SET "group_id" = 'g1' WHERE "group_id" IS NULL;
UPDATE "decisions" SET "group_id" = 'g1' WHERE "group_id" IS NULL;
UPDATE "events" SET "group_id" = 'g1' WHERE "group_id" IS NULL;
UPDATE "attachments" SET "group_id" = 'g1' WHERE "group_id" IS NULL;
UPDATE "messages" SET "group_id" = 'g1' WHERE "group_id" IS NULL;
UPDATE "minutes" SET "group_id" = 'g1' WHERE "group_id" IS NULL;
UPDATE "file_chunks"
SET "group_id" = (SELECT "group_id" FROM "attachments" WHERE "attachments"."id" = "file_chunks"."file_id")
WHERE "group_id" IS NULL;

CREATE TABLE IF NOT EXISTS "role_permissions" (
  "role" TEXT NOT NULL,
  "permission" TEXT NOT NULL,
  "allowed" INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY ("role", "permission")
);

CREATE TABLE IF NOT EXISTS "group_member_levels" (
  "group_id" TEXT NOT NULL REFERENCES "groups"("id") ON DELETE CASCADE,
  "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "level" TEXT NOT NULL DEFAULT 'manage',
  PRIMARY KEY ("group_id", "user_id")
);
```

- [ ] **Step 3: Apply the migration**

Run: `npm run db:migrate`
Expected: `0011_permissions.sql` applied without error.

- [ ] **Step 4: Verify the tables and the migrated rows**

Run:
```bash
npx wrangler d1 execute oclabo --local --command \
  "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('role_permissions','group_member_levels');"
npx wrangler d1 execute oclabo --local --command \
  "SELECT (SELECT COUNT(*) FROM tasks WHERE group_id IS NULL) + (SELECT COUNT(*) FROM decisions WHERE group_id IS NULL) + (SELECT COUNT(*) FROM events WHERE group_id IS NULL) + (SELECT COUNT(*) FROM attachments WHERE group_id IS NULL) + (SELECT COUNT(*) FROM messages WHERE group_id IS NULL) + (SELECT COUNT(*) FROM minutes WHERE group_id IS NULL) AS null_rows;"
```
Expected: the two table names appear; `null_rows` is `0`.

- [ ] **Step 5: Commit**

```bash
git add src/worker/db/schema.ts migrations/0011_permissions.sql
git commit -m "feat: add permission tables and group-only migration"
```

---

### Task 3: Worker の権限解決と入力検証

**Files:**
- Create: `src/worker/permissions.ts`
- Modify: `src/worker/validation.ts`
- Test: `test/validation.test.ts`

**Interfaces:**
- Consumes: `PERMISSION_KEYS`, `LEVELS`, `DEFAULT_ROLE_PERMISSIONS`, `applyOverrides`, `resolvePermissions` from Task 1; `rolePermissions`, `groupMemberLevels` from Task 2.
- Produces:
  - `roleOverrides(db): Promise<Partial<Record<"facilitator" | "member", PermissionKey[]>>>`
  - `groupLevel(db, groupId, userId): Promise<PermissionLevel>`
  - `groupRoleOf(db, groupId, userId): Promise<"member" | "facilitator" | null>`
  - `canManageGroup(db, user, groupId): Promise<boolean>`
  - `can(db, user, groupId: string | null, key: PermissionKey): Promise<boolean>`
  - `effectivePermissions(db, user, groupId: string | null): Promise<{ permissions: PermissionKey[]; canManageGroup: boolean; level: PermissionLevel | null }>`
  - `permissionMatrixInput`, `memberLevelInput` zod schemas.

- [ ] **Step 1: Write the failing validation tests**

Append to `test/validation.test.ts`:

```ts
describe("permission inputs", () => {
  test("既知の操作キーだけ受け付ける", async () => {
    const { permissionMatrixInput } = await import("../src/worker/validation");
    expect(
      permissionMatrixInput.safeParse({
        facilitator: ["task.create", "news.create"],
        member: ["task.create"],
      }).success,
    ).toBe(true);
    expect(
      permissionMatrixInput.safeParse({ facilitator: ["unknown"], member: [] }).success,
    ).toBe(false);
  });

  test("グループ段階は view/edit/manage のみ", async () => {
    const { memberLevelInput } = await import("../src/worker/validation");
    expect(memberLevelInput.safeParse({ level: "view" }).success).toBe(true);
    expect(memberLevelInput.safeParse({ level: "admin" }).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- test/validation.test.ts`
Expected: FAIL because `permissionMatrixInput` / `memberLevelInput` are not exported.

- [ ] **Step 3: Implement the schemas and the resolver**

In `src/worker/validation.ts`:

```ts
import { LEVELS, PERMISSION_KEYS } from "../shared/permissions";

export const permissionMatrixInput = z
  .object({
    facilitator: z.array(z.enum(PERMISSION_KEYS)).max(PERMISSION_KEYS.length),
    member: z.array(z.enum(PERMISSION_KEYS)).max(PERMISSION_KEYS.length),
  })
  .strict();

export const memberLevelInput = z.object({ level: z.enum(LEVELS) }).strict();
```

In `src/worker/permissions.ts`:
- `roleOverrides`: select `rolePermissions`; group rows by role; return `applyOverrides(DEFAULT_ROLE_PERMISSIONS[role], rows)` for each role that has rows. If no rows, return `{}` so the caller uses defaults.
- `groupLevel`: select `groupMemberLevels` by `(groupId, userId)`; return `row?.level ?? "manage"`.
- `groupRoleOf`: select `groupMembers.role` by `(groupId, userId)`; return `row?.role ?? null`.
- `canManageGroup`: `seesAllGroups(user) || (await groupRoleOf(db, groupId, user.id)) === "facilitator"`.
- `can`:
  - `user.role === "owner"` → true.
  - `key === "group.permission"` → `canManageGroup`.
  - `isGlobalPermission(key)` → resolve with `{ role: user.role, overrides: await roleOverrides(db) }` and check inclusion.
  - Group key: `if (!groupId) return false`; `if (!(await canAccessGroup(db, user, groupId))) return false`;
    `const groupRole = seesAllGroups(user) ? "facilitator" : await groupRoleOf(db, groupId, user.id)`;
    `const level = groupRole === "facilitator" ? "manage" : await groupLevel(db, groupId, user.id)`;
    resolve with `{ role, groupRole, level, overrides }` and check.
- `effectivePermissions`: if `groupId` is null, resolve with `{ role, overrides }`; otherwise
  `const groupRole = seesAllGroups(user) ? "facilitator" : await groupRoleOf(...)`;
  `const level = groupRole === "facilitator" ? "manage" : await groupLevel(...)`;
  resolve with the group context. Return `{ permissions, canManageGroup, level }` (`level` is null when no group).
  This gives a global facilitator who is not a group member the `manage` level and `group.permission`.

- [ ] **Step 4: Run the tests**

Run: `npm test -- test/validation.test.ts`
Expected: PASS.

- [ ] **Step 5: Typecheck**

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/worker/permissions.ts src/worker/validation.ts test/validation.test.ts
git commit -m "feat: add worker permission resolver"
```

---

### Task 4: 権限 API と設定の保存

**Files:**
- Create: `src/worker/routes/permissions.ts`
- Modify: `src/worker/routes/admin.ts`
- Modify: `src/worker/routes/groups.ts`
- Modify: `src/worker/index.ts`

**Interfaces:**
- Consumes: `effectivePermissions`, `canManageGroup`, `roleOverrides` from Task 3; `permissionMatrixInput`, `memberLevelInput` from Task 3.
- Produces:
  - `GET /api/permissions?groupId=` → `{ permissions, canManageGroup, level }`
  - `GET /api/admin/permissions` → `{ facilitator, member }`
  - `PUT /api/admin/permissions` body `{ facilitator, member }`
  - `GET /api/groups/:id/permissions` → `{ members: Array<{ userId, name, email, globalRole, groupRole, level, editable }> }`
  - `PUT /api/groups/:id/members/:userId/level` body `{ level }`

- [ ] **Step 1: Add `GET /api/permissions`**

Create `src/worker/routes/permissions.ts`:

```ts
import { Hono } from "hono";
import { getDb } from "../db/client";
import { canAccessGroup, parseGroupId } from "../groups";
import { requireUser } from "../middleware";
import { effectivePermissions } from "../permissions";
import type { App } from "../types";

export const permissionRoutes = new Hono<App>();
permissionRoutes.use("*", requireUser);

permissionRoutes.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const groupId = parseGroupId(c.req.query("groupId"));
  if (groupId && !(await canAccessGroup(db, c.get("user"), groupId))) {
    return c.json({ error: "forbidden" }, 403);
  }
  return c.json(await effectivePermissions(db, c.get("user"), groupId));
});
```

Mount in `src/worker/index.ts`: `app.route("/api/permissions", permissionRoutes);`.

- [ ] **Step 2: Add the admin matrix endpoints**

In `src/worker/routes/admin.ts` (already `requireUser, requireOwner`):

```ts
adminRoutes.get("/permissions", async (c) => {
  const db = getDb(c.env.DB);
  const overrides = await roleOverrides(db);
  return c.json({
    facilitator: overrides.facilitator ?? DEFAULT_ROLE_PERMISSIONS.facilitator,
    member: overrides.member ?? DEFAULT_ROLE_PERMISSIONS.member,
  });
});

adminRoutes.put("/permissions", async (c) => {
  const parsed = permissionMatrixInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  const db = getDb(c.env.DB);
  const roles = ["facilitator", "member"] as const;
  await db.delete(rolePermissions).where(inArray(rolePermissions.role, [...roles]));
  const rows = roles.flatMap((role) =>
    CONFIGURABLE_PERMISSION_KEYS.map((permission) => ({
      role,
      permission,
      allowed: parsed.data[role].includes(permission),
    })),
  );
  await db.insert(rolePermissions).values(rows);
  await broadcast(c.env, { entity: "permission", id: "global", action: "update" });
  return c.json({ ok: true });
});
```

If either array contains `group.permission`, return 400. The schema allows it because it is in `PERMISSION_KEYS`; filter with `CONFIGURABLE_PERMISSION_KEYS` when building rows.

- [ ] **Step 3: Add the group permission endpoints**

In `src/worker/routes/groups.ts`:

```ts
groupRoutes.get("/:id/permissions", async (c) => {
  const db = getDb(c.env.DB);
  const groupId = c.req.param("id");
  if (!(await canManageGroup(db, c.get("user"), groupId))) return c.json({ error: "forbidden" }, 403);
  const rows = await db
    .select({
      userId: groupMembers.userId,
      groupRole: groupMembers.role,
      name: user.name,
      email: user.email,
      globalRole: user.role,
    })
    .from(groupMembers)
    .leftJoin(user, eq(user.id, groupMembers.userId))
    .where(eq(groupMembers.groupId, groupId));
  const levels = await db.select().from(groupMemberLevels).where(eq(groupMemberLevels.groupId, groupId));
  const levelByUser = new Map(levels.map((row) => [row.userId, row.level]));
  const actor = c.get("user");
  return c.json({
    members: rows.map((row) => ({
      userId: row.userId,
      name: row.name ?? "不明",
      email: row.email ?? "",
      globalRole: row.globalRole ?? "member",
      groupRole: row.groupRole,
      level: row.groupRole === "facilitator" ? "manage" : (levelByUser.get(row.userId) ?? "manage"),
      editable:
        row.userId !== actor.id &&
        row.groupRole !== "facilitator" &&
        (actor.role === "owner" || row.globalRole === "member"),
    })),
  });
});

groupRoutes.put("/:id/members/:userId/level", async (c) => {
  const parsed = memberLevelInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  const db = getDb(c.env.DB);
  const groupId = c.req.param("id");
  const userId = c.req.param("userId");
  const actor = c.get("user");
  if (!(await canManageGroup(db, actor, groupId))) return c.json({ error: "forbidden" }, 403);
  if (userId === actor.id) return c.json({ error: "cannot_change_self" }, 400);
  const [target] = await db
    .select({ groupRole: groupMembers.role, globalRole: user.role })
    .from(groupMembers)
    .leftJoin(user, eq(user.id, groupMembers.userId))
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
    .limit(1);
  if (!target) return c.json({ error: "not_found" }, 404);
  if (target.groupRole === "facilitator") return c.json({ error: "forbidden" }, 403);
  if (actor.role !== "owner" && target.globalRole !== "member") {
    return c.json({ error: "forbidden" }, 403);
  }
  await db
    .insert(groupMemberLevels)
    .values({ groupId, userId, level: parsed.data.level })
    .onConflictDoUpdate({
      target: [groupMemberLevels.groupId, groupMemberLevels.userId],
      set: { level: parsed.data.level },
    });
  await broadcast(c.env, { entity: "permission", id: groupId, action: "update" });
  return c.json({ ok: true });
});
```

Also delete the level row in the existing `DELETE /:id/members/:userId` handler:

```ts
await db.delete(groupMemberLevels).where(
  and(eq(groupMemberLevels.groupId, groupId), eq(groupMemberLevels.userId, userId)),
);
```

- [ ] **Step 4: Typecheck**

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Manual API check**

Run `npm run dev`, sign in as owner, and from the browser console:
- `fetch("/api/permissions").then(r => r.json())` → owner gets all keys.
- `fetch("/api/admin/permissions").then(r => r.json())` → facilitator/member arrays.
- `PUT /api/admin/permissions` with `member` missing `task.delete`; reload the GET and confirm `task.delete` is absent.
- As a group facilitator, `PUT /api/groups/<id>/members/<facilitatorId>/level` → 403.
- As a group facilitator, change a member to `view`; `GET /api/permissions?groupId=<id>` as that member → no `task.create`.

- [ ] **Step 6: Commit**

```bash
git add src/worker/routes/permissions.ts src/worker/routes/admin.ts src/worker/routes/groups.ts src/worker/index.ts
git commit -m "feat: add permission settings API"
```

---

### Task 5: タスク・決定事項・イベントの権限チェックとグループ必須化

**Files:**
- Modify: `src/worker/routes/tasks.ts`
- Modify: `src/worker/routes/decisions.ts`
- Modify: `src/worker/routes/events.ts`
- Modify: `src/worker/validation.ts`
- Test: `test/validation.test.ts`

**Interfaces:**
- Consumes: `can` from Task 3.
- Produces: create/patch/delete routes return 403 when the caller lacks the matching permission; `groupId` is required for task/decision/event creation.

- [ ] **Step 1: Update the existing tests and add the failing tests**

Update the existing valid-input cases in `test/validation.test.ts` to include `groupId: "g1"`:
- `parseTaskInput` default expectation (around lines 18-32) and the `status` / `dueDate` cases.
- `decisionInput` calendar test (around lines 75-83 and 143-150).
- `eventInput` calendar test (around lines 143-150).

Then append to `test/validation.test.ts`:

```ts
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- test/validation.test.ts`
Expected: FAIL because `groupId` is currently optional.

- [ ] **Step 3: Require `groupId` in the create schemas**

In `src/worker/validation.ts`:
- `taskInput.groupId`: `z.string().trim().min(1).max(100)`.
- `decisionInput.groupId`: same.
- `eventInput.groupId`: same.
- `taskPatch.groupId`: `z.string().trim().min(1).max(100).optional()` (no null).

- [ ] **Step 4: Add the route checks**

In `src/worker/routes/tasks.ts`:
- `POST /`: after parsing, `if (!(await can(db, c.get("user"), parsed.data.groupId, "task.create"))) return c.json({ error: "forbidden" }, 403);`
- `PATCH /:id`: after loading `before`, `if (!(await can(db, c.get("user"), before.groupId, "task.edit"))) return 403;` If `parsed.data.groupId` is set and differs, also `can(..., parsed.data.groupId, "task.edit")`.
- `DELETE /:id`: `can(..., before.groupId, "task.delete")`.
- Remove the `isNull(tasks.groupId)` fallback in `groupCondition`; for a member with no groups return `eq(tasks.groupId, "")`.

In `src/worker/routes/decisions.ts`:
- `POST /`: `decision.create`.
- `PATCH /:id`: `decision.edit` on `before.groupId`.
- `DELETE /:id`: `decision.delete`.
- Remove the `isNull(decisions.groupId)` fallback.

In `src/worker/routes/events.ts`:
- `POST /`: `event.create`.
- `PATCH /:id`: `event.edit`.
- `DELETE /:id`: `event.delete`.
- `PUT /:id/attendance`: `event.attend` on `event.groupId`.
- Remove the `isNull(events.groupId)` fallback.

- [ ] **Step 5: Run tests and typecheck**

Run: `npm test -- test/validation.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Manual check**

Run `npm run dev`. As a member set to `view`, confirm:
- `POST /api/tasks` with a valid `groupId` → 403.
- `PATCH /api/tasks/<id>` → 403.
- `DELETE /api/tasks/<id>` → 403.
- `POST /api/tasks` without `groupId` → 400.
Repeat for decisions and events; attendance still works.

- [ ] **Step 7: Commit**

```bash
git add src/worker/routes/tasks.ts src/worker/routes/decisions.ts src/worker/routes/events.ts src/worker/validation.ts test/validation.test.ts
git commit -m "feat: enforce permissions on tasks decisions and events"
```

---

### Task 6: ログ・ファイル・go-with-me・エクスポート・お知らせの権限チェック

**Files:**
- Modify: `src/worker/routes/logs.ts`
- Modify: `src/worker/routes/files.ts`
- Modify: `src/worker/routes/go-with-me.ts`
- Modify: `src/worker/routes/export.ts`
- Modify: `src/worker/routes/news.ts`
- Modify: `src/worker/ai/search.ts`
- Modify: `src/worker/ai/labels.ts`
- Modify: `src/worker/middleware.ts`
- Modify: `src/worker/validation.ts`
- Test: `test/validation.test.ts`

**Interfaces:**
- Consumes: `can` from Task 3.
- Produces: all remaining mutation routes are permission-gated; `requireStaff` is removed.

- [ ] **Step 1: Update the existing tests and add the failing tests**

Update the existing valid-input cases in `test/validation.test.ts` to include `groupId: "g1"`:
- `fileLinkInput` valid case (around lines 99-111).
- `fileDocumentInput` valid case (around lines 133-141).
- `goWithMeSearchInput` valid cases (around lines 153-167).

Then append to `test/validation.test.ts`:

```ts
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
      minuteInput.safeParse({ title: "x", heldAt: "2026-11-08", bodyMarkdown: "b" }).success,
    ).toBe(false);
    expect(goWithMeSearchInput.safeParse({ query: "x" }).success).toBe(false);
    expect(goWithMeReindexInput.safeParse({}).success).toBe(false);
    expect(goWithMeLabelInput.safeParse({}).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- test/validation.test.ts`
Expected: FAIL because these `groupId` fields are optional.

- [ ] **Step 3: Require `groupId` in the schemas**

In `src/worker/validation.ts`:
- `fileDocumentInput.groupId`, `fileLinkInput.groupId`, `minuteInput.groupId`: `z.string().trim().min(1).max(100)`.
- `goWithMeSearchInput.groupId`, `goWithMeReindexInput.groupId`, `goWithMeLabelInput.groupId`: `z.string().trim().min(1).max(100)`.

- [ ] **Step 4: Add the route checks and remove null fallbacks**

`src/worker/routes/logs.ts`:
- `POST /messages/import`: require `groupId` from the form (`if (!groupId) return 400`); `can(..., groupId, "log.import")`.
- `POST /minutes`: `log.edit` on the parsed `groupId`.
- `PATCH /minutes/:id`: `log.edit` on `existing.groupId`.
- `DELETE /minutes/:id`: `log.delete` on `existing.groupId`.
- Remove `isNull(messages.groupId)` / `isNull(minutes.groupId)` fallbacks; for a member with no groups return `eq(..., "")`.

`src/worker/routes/files.ts`:
- `POST /` (upload): require `groupId`; `file.upload`.
- `POST /document`: `file.upload`.
- `POST /link`: `file.upload`.
- `PATCH /order`: for each id, load its group and require `file.edit`; reject if any lacks it.
- `PATCH /:id`: `file.edit` on `before.groupId`.
- `DELETE /:id`: `file.delete` on the stored group.
- Remove `isNull(attachments.groupId)` fallbacks in `GET /`; for a member with no groups return `eq(attachments.groupId, "")`.

`src/worker/routes/go-with-me.ts`:
- Remove `requireStaff` from `POST /reindex` and `POST /label`.
- `POST /search`: `goWithMe.search` on `parsed.data.groupId`.
- `POST /reindex`: `goWithMe.reindex`.
- `POST /label`: `goWithMe.label`.

`src/worker/routes/export.ts`:
- `POST /`: if `groupId` is null, require `user.role === "owner"`; otherwise `export.run` on `groupId`.
- Remove `isNull(events.groupId)` / `isNull(messages.groupId)` / `isNull(minutes.groupId)` fallbacks for members. When a member has no groups, use `eq(..., "")` instead of an empty `inArray`.

`src/worker/routes/news.ts`:
- Remove `requireStaff`; use `can(db, user, null, "news.create" | "news.edit" | "news.delete")`.

`src/worker/ai/search.ts`:
- Remove `isNull(fileChunks.groupId)` and `isNull(attachments.groupId)` fallbacks in `chunkGroupFilter` / `attachmentGroupFilter`. When a member has no groups, use `eq(..., "")`.

`src/worker/ai/labels.ts`:
- Remove `isNull(attachments.groupId)` fallbacks in `groupFilter`. When a member has no groups, use `eq(..., "")`.

`src/worker/middleware.ts`:
- Delete `requireStaff` (no remaining usages).

- [ ] **Step 5: Run tests and typecheck**

Run: `npm test -- test/validation.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Manual check**

As a member set to `view`:
- `POST /api/files` → 403.
- `POST /api/logs/messages/import` → 403.
- `POST /api/go-with-me/search` → 200 (view includes search).
- `POST /api/go-with-me/reindex` → 403.
- `POST /api/news` → 403.
As a facilitator:
- `POST /api/news` → 201.
- `POST /api/export` with `groupId` → 200 (after the owner enables `export.run`).
As a member:
- `POST /api/export` → 403.

- [ ] **Step 7: Commit**

```bash
git add src/worker/routes/logs.ts src/worker/routes/files.ts src/worker/routes/go-with-me.ts src/worker/routes/export.ts src/worker/routes/news.ts src/worker/ai/search.ts src/worker/ai/labels.ts src/worker/middleware.ts src/worker/validation.ts test/validation.test.ts
git commit -m "feat: enforce permissions on remaining routes"
```

---

### Task 7: クライアントの権限コンテキストと設定画面

**Files:**
- Create: `src/client/permissions.tsx`
- Create: `src/client/PermissionsSettings.tsx`
- Modify: `src/client/App.tsx`
- Modify: `src/client/GroupView.tsx`
- Modify: `src/client/HomeHub.tsx`
- Modify: `src/client/SettingsPage.tsx`

**Interfaces:**
- Produces:
  - `PermissionsProvider({ groupId, version, children })`
  - `usePermissions(): { permissions: Set<PermissionKey>; can: (key: PermissionKey) => boolean; canManageGroup: boolean; level: PermissionLevel | null; loading: boolean }`
  - `PermissionsMatrix()` — global settings matrix (owner).
  - `GroupPermissionsPanel({ groupId })` — member level list (owner / group facilitator).

- [ ] **Step 1: Create the context**

`src/client/permissions.tsx`:
- `createContext` with a default empty state.
- `PermissionsProvider` fetches `/permissions${groupId ? `?groupId=${encodeURIComponent(groupId)}` : ""}` on `[groupId, version]`; stores `permissions` as a `Set<PermissionKey>`, `canManageGroup`, `level`, `loading`.
- `can(key)` is `permissions.has(key)`.
- `usePermissions` throws if used outside the provider? Return the default; simpler.

- [ ] **Step 2: Wrap the app content**

In `src/client/App.tsx`, wrap the `content` rendered in `AppShell`:

```tsx
<PermissionsProvider groupId={route.name === "group" ? route.id : null} version={version}>
  {content}
</PermissionsProvider>
```

Import from `./permissions`.

- [ ] **Step 3: Add the global matrix**

`src/client/PermissionsSettings.tsx`:
- `PermissionsMatrix` fetches `GET /api/admin/permissions`; renders `PERMISSION_GROUPS` as sections, but only keys in `CONFIGURABLE_PERMISSION_KEYS` (exclude `group.permission`). Table: operation label, facilitator checkbox, member checkbox. Owner column is a fixed "全許可" label.
- Save button `PUT /api/admin/permissions` with the two arrays.
- Show an error alert on failure.

- [ ] **Step 4: Add the group panel**

`GroupPermissionsPanel({ groupId })`:
- Fetch `GET /api/groups/:id/permissions`.
- Render each member: name, email, group role label, and a `TextField select` with `LEVELS` when `editable`; otherwise a read-only chip.
- On change, `PUT /api/groups/:id/members/:userId/level`; reload.
- Note: "全体設定で許可されていない操作は、管理可でも使えません。"

- [ ] **Step 5: Update `SettingsPage`**

- Add props: `role: AppRole`, `showTally?: boolean`, `showGlobalPermissions?: boolean`.
- Skip the `/tally` fetch and card when `showTally` is false.
- Render `PermissionsMatrix` when `showGlobalPermissions`.
- Render `GroupPermissionsPanel` when `groupId` and `usePermissions().canManageGroup`.
- Render the export card when `showExport && can("export.run")`.

- [ ] **Step 6: Update the callers and tabs**

- `HomeHub`: `<SettingsPage version={version} role={user.role} showExport={false} showTally showGlobalPermissions={user.role === "owner"} />`.
- `GroupView`: `<SettingsPage version={version} groupId={groupId} role={role} showTally={role === "owner"} />`.
- `GroupView` tabs: `settings` visible when `role === "owner" || canManageGroup || can("export.run")`. Use `usePermissions()`.
- `GroupView` `members` / `history` stay owner-only.

- [ ] **Step 7: Typecheck and manual check**

Run: `npm run typecheck`.
Manual:
- Owner sees the global matrix in 全体設定 and can save.
- A group facilitator sees the group settings tab and can change a member's level.
- A member without `export.run` does not see the group settings tab.
- A non-owner does not trigger `/tally` (no 403 banner).

- [ ] **Step 8: Commit**

```bash
git add src/client/permissions.tsx src/client/PermissionsSettings.tsx src/client/App.tsx src/client/GroupView.tsx src/client/HomeHub.tsx src/client/SettingsPage.tsx
git commit -m "feat: add permission settings UI"
```

---

### Task 8: コンテンツ画面の権限による出し分け

**Files:**
- Modify: `src/client/Board.tsx`
- Modify: `src/client/DecisionsPage.tsx`
- Modify: `src/client/EventsPage.tsx`
- Modify: `src/client/LogsPage.tsx`
- Modify: `src/client/FilesPage.tsx`
- Modify: `src/client/FileDetailPage.tsx`
- Modify: `src/client/GoWithMePage.tsx`
- Modify: `src/client/sections/NewsSection.tsx`

**Interfaces:**
- Consumes: `usePermissions()` from Task 7.

- [ ] **Step 1: Board**

- `const { can } = usePermissions();`
- The "追加" menu: show the task item only with `task.create`; show file/document/link items only with `file.upload`. Hide the whole button if none apply.
- Task card context menu: status moves and edit require `task.edit`; delete requires `task.delete`. Disable drag-and-drop when `task.edit` is absent.
- File cards: delete requires `file.delete`; reorder requires `file.edit`.
- Remove the `targetGroup` state, the group select, and the `groups` fetch/prop from the task dialog. Always send the current `groupId`.
- 担当候補は既存の `members` prop をそのまま使う（グループ絞り込みと複数選択はタスク計画で行う）。

- [ ] **Step 2: Decisions / Events / Logs / Files**

- `DecisionsPage`: create button `decision.create`; edit `decision.edit`; delete `decision.delete`.
- `EventsPage`: create `event.create`; edit `event.edit`; delete `event.delete`; attendance buttons `event.attend`.
- `LogsPage`: import `log.import`; minute create/edit `log.edit`; delete `log.delete`.
- `FilesPage`: upload/document/link `file.upload`; edit `file.edit`; delete `file.delete`.
- `FileDetailPage`: if `!can("file.edit")`, render read-only and skip the autosave effect; hide save controls.
- `GoWithMePage`: replace `role === "owner" || role === "facilitator"` with `can("goWithMe.reindex")` / `can("goWithMe.label")`.
- `NewsSection`: replace `staff` with `can("news.create")` / `can("news.edit")` / `can("news.delete")`.

- [ ] **Step 3: Typecheck**

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 4: Manual check**

- As a member set to `view`: no create/edit/delete buttons on board, decisions, events, logs, files; attendance buttons still visible.
- As a member set to `edit`: create/edit visible, delete hidden.
- As a member set to `manage`: all visible.
- As a member without `news.create`: no news create button.
- As a member with `file.edit` removed: file detail is read-only and does not autosave.

- [ ] **Step 5: Commit**

```bash
git add src/client/Board.tsx src/client/DecisionsPage.tsx src/client/EventsPage.tsx src/client/LogsPage.tsx src/client/FilesPage.tsx src/client/FileDetailPage.tsx src/client/GoWithMePage.tsx src/client/sections/NewsSection.tsx
git commit -m "feat: gate content actions by permissions"
```

---

### Task 9: ドキュメント更新と最終検証

**Files:**
- Modify: `README.md`
- Modify: `plan.md`
- Modify: `AGENTS.md`

- [ ] **Step 1: Update the docs**

- `README.md`: add a "権限" section. Explain:
  - 全体設定（オーナー）で操作ごとの上限を設定する。
  - グループ設定（ファシリテーター）でメンバーごとに 閲覧のみ / 編集可 / 管理可 を設定する。
  - 実効権限 = 全体設定 ∩ グループ段階。
  - エクスポートは初期値でオーナーのみ。
  - グループなしのコンテンツは廃止し、既存は `g1` に移行。
- `plan.md`: update the data model with `role_permissions`, `group_member_levels`, and the group-only rule. Add the permission feature to the milestones/features.
- `AGENTS.md`: add a pitfall line: "権限は `src/shared/permissions.ts` が正。mutation を追加したら `can()` を呼ぶ。`group_id` は必須。"

- [ ] **Step 2: Run the full verification**

Run: `npm run typecheck && npm test && npm run build`
Expected: all pass.

- [ ] **Step 3: Final manual smoke test**

- Owner: global matrix save → reload → values persist.
- Group facilitator: member level change → member's UI updates after reload.
- Member `view`: cannot create/edit/delete; can view and answer attendance.
- News: facilitator can post; member cannot.
- Export: owner only.
- Existing group-less data appears in `g1`.

- [ ] **Step 4: Commit**

```bash
git add README.md plan.md AGENTS.md
git commit -m "docs: document role permissions"
```
