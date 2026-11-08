# タスクの複数担当・期限日時・お知らせ通知 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** タスクの担当者を複数にし、期限を日時（JST）で指定できるようにする。お知らせ投稿時は承認済み全員へ通知する。

**Architecture:** `task_assignees` 中間テーブルで複数担当を保持し、`tasks.due_date` は `YYYY-MM-DDTHH:mm`（JST）で保存する。Worker は `assigneeIds` を返し、通知・監査・エクスポート・期限判定を新しい形に合わせる。クライアントはグループのメンバーをチェックボックスで選び、`datetime-local` とクイック選択で期限を入れる。

**Tech Stack:** Cloudflare Workers, Hono, Drizzle + D1, React + MUI, Vitest

**Spec:** `docs/superpowers/specs/2026-11-08-task-assignees-datetime-news-notifications-design.md`

## Global Constraints

- 権限機能は実装済み。タスクの `task.create` / `task.edit` / `task.delete` の `can()` チェックを外さない。
- `groupId` はアプリ層で必須。グループなしのタスクは作らない。
- 期限は JST 固定。比較は `nowJst()` に統一する。
- `tasks.assignee_id` は DB に残すが、Drizzle の schema からは外し、新規書き込みでは使わない。
- migration は `0012_task_assignees.sql`。
- 新規依存は追加しない。
- 各タスクの最後に `npm run typecheck && npm test` を通す。最終タスクで `npm run build` も通す。
- コミットは Conventional Commits。

## Review Focus

1. **複数担当の消失** — PATCH で `task_assignees` を置き換え忘れると担当が消える。Task 3 の作成→更新→再取得で確認する。
2. **期限のタイムゾーン** — 日付のみの値を UTC で比較すると期限切れが早まる/遅れる。Task 1 の `nowJst` / `isOverdue` テストと Task 3 の正規化テストで固定する。
3. **通知先の誤り** — 実行者自身や外した担当に通知する。Task 3 の通知ループと Task 7 の投稿者除外で確認する。
4. **ロールバックで担当が戻らない** — 監査ログに `assigneeIds` が入っていない。Task 3 の `currentRow` / `restore` と手動ロールバックで確認する。
5. **グループ外・ゲストが候補に出る** — `/members?groupId=` の絞り込み漏れ。Task 4 の API と Task 5 のダイアログで確認する。

---

### Task 1: 共有の日時ヘルパー

**Files:**
- Create: `src/shared/time.ts`
- Test: `test/time.test.ts`

**Interfaces:**
- Produces:
  - `nowJst(at?: number): string` — `YYYY-MM-DDTHH:mm`（JST）
  - `formatDue(value: string): string` — `M/D HH:mm`（`23:59` は `M/D`）
  - `isOverdue(dueDate: string | null, now?: string): boolean`
  - `toDateTimeInput(value: string | null): string`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, test } from "vitest";
import { formatDue, isOverdue, nowJst, toDateTimeInput } from "../src/shared/time";

describe("nowJst", () => {
  test("UTC を JST の YYYY-MM-DDTHH:mm にする", () => {
    expect(nowJst(Date.UTC(2026, 10, 8, 0, 0))).toBe("2026-11-08T09:00");
  });
});

describe("formatDue", () => {
  test("日時は M/D HH:mm", () => {
    expect(formatDue("2026-11-08T18:00")).toBe("11/8 18:00");
  });

  test("23:59 は日付だけ", () => {
    expect(formatDue("2026-11-08T23:59")).toBe("11/8");
  });
});

describe("isOverdue", () => {
  test("現在より前なら true", () => {
    expect(isOverdue("2026-11-08T18:00", "2026-11-08T18:01")).toBe(true);
    expect(isOverdue("2026-11-08T18:00", "2026-11-08T17:59")).toBe(false);
    expect(isOverdue(null)).toBe(false);
  });
});

describe("toDateTimeInput", () => {
  test("日付のみは T23:59 を補う", () => {
    expect(toDateTimeInput("2026-11-08")).toBe("2026-11-08T23:59");
    expect(toDateTimeInput("2026-11-08T18:00:00")).toBe("2026-11-08T18:00");
    expect(toDateTimeInput(null)).toBe("");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- test/time.test.ts`
Expected: FAIL with "Cannot find module '../src/shared/time'".

- [ ] **Step 3: Implement `src/shared/time.ts`**

```ts
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function nowJst(at = Date.now()): string {
  return new Date(at + JST_OFFSET_MS).toISOString().slice(0, 16);
}

export function formatDue(value: string): string {
  const [date, time] = value.split("T");
  const [, month, day] = date.split("-");
  const base = `${Number(month)}/${Number(day)}`;
  return !time || time === "23:59" ? base : `${base} ${time}`;
}

export function isOverdue(dueDate: string | null, now = nowJst()): boolean {
  return !!dueDate && dueDate < now;
}

export function toDateTimeInput(value: string | null): string {
  if (!value) return "";
  return value.length === 10 ? `${value}T23:59` : value.slice(0, 16);
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- test/time.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/shared/time.ts test/time.test.ts
git commit -m "feat: add JST datetime helpers"
```

---

### Task 2: `task_assignees` テーブルと期限の移行

**Files:**
- Create: `migrations/0012_task_assignees.sql`
- Modify: `src/worker/db/schema.ts`

**Interfaces:**
- Produces: `taskAssignees` Drizzle table; `tasks` no longer exposes `assigneeId`.

- [ ] **Step 1: Add `taskAssignees` to `schema.ts` and remove `assigneeId`**

Add after `tasks`:

```ts
export const taskAssignees = sqliteTable(
  "task_assignees",
  {
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.taskId, table.userId] }),
    index("task_assignees_user_idx").on(table.userId),
  ],
);
```

Remove `assigneeId: text("assignee_id").references(() => user.id),` from `tasks`.

- [ ] **Step 2: Write `migrations/0012_task_assignees.sql`**

```sql
CREATE TABLE IF NOT EXISTS "task_assignees" (
  "task_id" TEXT NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  PRIMARY KEY ("task_id", "user_id")
);

CREATE INDEX IF NOT EXISTS "task_assignees_user_idx" ON "task_assignees" ("user_id");

INSERT INTO "task_assignees" ("task_id", "user_id")
  SELECT "id", "assignee_id" FROM "tasks" WHERE "assignee_id" IS NOT NULL
  ON CONFLICT DO NOTHING;

UPDATE "tasks" SET "due_date" = "due_date" || 'T23:59'
  WHERE "due_date" IS NOT NULL AND length("due_date") = 10;
```

- [ ] **Step 3: Apply and verify**

Run: `npm run db:migrate`
Then:
```bash
npx wrangler d1 execute oclabo --local --command \
  "SELECT COUNT(*) AS null_due FROM tasks WHERE due_date IS NOT NULL AND length(due_date) = 10;"
npx wrangler d1 execute oclabo --local --command \
  "SELECT COUNT(*) AS assignees FROM task_assignees;"
```
Expected: `null_due = 0`; `assignees` equals the number of tasks that had a non-null `assignee_id`.

- [ ] **Step 4: Commit**

```bash
git add src/worker/db/schema.ts migrations/0012_task_assignees.sql
git commit -m "feat: add task assignees table and datetime migration"
```

---

### Task 3: タスク API の複数担当・期限日時・監査

**Files:**
- Modify: `src/worker/validation.ts`
- Modify: `src/worker/routes/tasks.ts`
- Modify: `src/worker/audit.ts`
- Modify: `src/shared/tasks.ts`
- Modify: `src/client/preview.ts`
- Test: `test/validation.test.ts`

**Interfaces:**
- Consumes: `taskAssignees` from Task 2; `nowJst` from Task 1.
- Produces:
  - `Task.assigneeIds: string[]`
  - `GET /api/tasks` returns `assigneeIds`
  - `POST/PATCH /api/tasks` accept `assigneeIds: string[]` and `dueDate: YYYY-MM-DDTHH:mm`
  - `currentRow("task", id)` returns `{ ...task, assigneeIds }`
  - `restore` replaces `task_assignees`

- [ ] **Step 1: Update the failing validation tests**

In `test/validation.test.ts`, change the `parseTaskInput` default expectation from `assigneeId: null` to `assigneeIds: []`, and update the due-date test:

```ts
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
});

test("assigneeIds は複数受け付け、assigneeId は拒否する", () => {
  const parsed = parseTaskInput({ title: "x", groupId: "g1", assigneeIds: ["u1", "u2"] });
  expect(parsed.success).toBe(true);
  if (parsed.success) expect(parsed.data.assigneeIds).toEqual(["u1", "u2"]);
  expect(
    parseTaskInput({ title: "x", groupId: "g1", assigneeId: "u1" }).success,
  ).toBe(false);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- test/validation.test.ts`
Expected: FAIL because `assigneeIds` is not accepted and `assigneeId` is still accepted.

- [ ] **Step 3: Update the task schemas**

In `src/worker/validation.ts`, add near `isoDateTime`:

```ts
const taskDueDate = isoDateTime.transform((value) =>
  value.length === 10 ? `${value}T23:59` : value.slice(0, 16),
);
```

In `taskInput`:
- `dueDate: taskDueDate.nullish().transform((v) => v ?? null)`
- `assigneeIds: z.array(z.string().trim().min(1).max(100)).max(50).default([])`
- remove `assigneeId`

In `taskPatch`:
- `dueDate: taskDueDate.nullish().transform((v) => v ?? null).optional()`
- `assigneeIds: z.array(z.string().trim().min(1).max(100)).max(50).optional()`
- remove `assigneeId`

- [ ] **Step 4: Update the shared type and preview fixture**

`src/shared/tasks.ts`: replace `assigneeId: string | null` with `assigneeIds: string[]`; add `/** 期限は JST の YYYY-MM-DDTHH:mm。 */` above `dueDate`.

`src/client/preview.ts`: `dueDate: "2026-11-20T18:00"`, `assigneeIds: ["u2"]`; `dueDate: null`, `assigneeIds: []`.

Minimal client updates so `npm run typecheck` stays green after the type change (Task 5 replaces the dialog, Task 6 handles due formatting/overdue):
- `src/client/Board.tsx`: assignee filter `task.assigneeIds.includes(assignee)`; card/detail name `task.assigneeIds.map((id) => names[id]).filter(Boolean).join("、") || "未割当"`; dialog state `assigneeIds` with the existing single select mapped to `assigneeIds[0] ?? ""` / `value ? [value] : []`; submit `assigneeIds`.
- `src/client/HomeHub.tsx`: `mine = tasks.filter((task) => task.assigneeIds.includes(user.id))`.

- [ ] **Step 5: Update `routes/tasks.ts`**

Add imports: `taskAssignees` and `groupMembers` from `../db/schema`.

Add helpers:

```ts
async function loadAssignees(db: ReturnType<typeof getDb>, taskIds: string[]) {
  if (taskIds.length === 0) return new Map<string, string[]>();
  const rows = await db
    .select()
    .from(taskAssignees)
    .where(inArray(taskAssignees.taskId, taskIds));
  const map = new Map<string, string[]>();
  for (const row of rows) {
    const list = map.get(row.taskId) ?? [];
    list.push(row.userId);
    map.set(row.taskId, list);
  }
  return map;
}

async function validAssignees(
  db: ReturnType<typeof getDb>,
  current: App["Variables"]["user"],
  ids: string[],
  groupId: string,
) {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return true;
  if (unique.length > 50) return false;
  const visible = await visibleUserIdSet(db, current);
  const groupMembers = await db
    .select({ userId: groupMembers.userId })
    .from(groupMembers)
    .where(eq(groupMembers.groupId, groupId));
  const allowed = new Set(groupMembers.map((row) => row.userId));
  const rows = await db
    .select({ id: user.id })
    .from(user)
    .where(
      and(
        inArray(user.id, unique),
        eq(user.status, "active"),
        ne(user.role, "guest"),
        visible ? inArray(user.id, [...visible]) : undefined,
      ),
    );
  return rows.length === unique.length && rows.every((row) => allowed.has(row.id));
}
```

- `toTask(row, visible, assigneeIds)` returns `{ ...row, labels, createdBy, assigneeIds: assigneeIds.map((id) => scrubUserId(id, visible)).filter((id): id is string => !!id) }`.
- GET: load assignees for the rows and pass to `toTask`.
- POST:
  - `const { labels, assigneeIds, ...rest } = parsed.data;`
  - `if (!(await validAssignees(db, c.get("user"), assigneeIds, parsed.data.groupId))) return 400 invalid_assignee;`
  - Insert the task and the `task_assignees` rows in one `db.batch` when `assigneeIds.length > 0` (the task ID is generated before the batch).
  - Audit `{ ...created, assigneeIds }`.
  - Notify each assignee except the actor with `task_assigned`, wrapped in try/catch.
  - Return `toTask(created, null, assigneeIds)`.
- PATCH:
  - `const before = (await currentRow(db, "task", id)) as (Row & { assigneeIds: string[] }) | undefined;`
  - `const beforeIds = new Set(before.assigneeIds ?? []);`
  - `const nextAssigneeIds = parsed.data.assigneeIds ?? before.assigneeIds ?? [];`
  - `const targetGroupId = parsed.data.groupId ?? before.groupId; if (!targetGroupId) return c.json({ error: "group_required" }, 400);`
  - Validate only added IDs: `const added = nextAssigneeIds.filter((id) => !beforeIds.has(id));` then `validAssignees(db, user, added, targetGroupId)`.
  - Update the task fields.
  - If `parsed.data.assigneeIds !== undefined`, delete all `task_assignees` for the task and insert the new rows.
  - Audit `{ ...updated, assigneeIds: nextAssigneeIds }`.
  - Notifications: for each `userId` in `nextAssigneeIds`, skip the actor; if `!beforeIds.has(userId)` → `task_assigned`; else if `before.dueDate !== updated.dueDate` → `task_due_changed`. Wrap in try/catch.
  - Return `toTask(updated, visible, nextAssigneeIds)`.
- DELETE: `before` includes `assigneeIds`; audit unchanged.

- [ ] **Step 6: Update `audit.ts`**

- `currentRow("task", id)`: after selecting the task, select `taskAssignees` for the id and return `{ ...row, assigneeIds: rows.map((r) => r.userId) }`.
- `restore` task:
  - Remove `assigneeId` from the `.set()`.
  - `const assigneeIds = Array.isArray(row.assigneeIds) ? (row.assigneeIds as string[]) : row.assigneeId ? [String(row.assigneeId)] : [];`
  - After the update, delete `taskAssignees` for the task and insert `assigneeIds` when non-empty.

- [ ] **Step 7: Run tests and typecheck**

Run: `npm test -- test/validation.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/worker/validation.ts src/worker/routes/tasks.ts src/worker/audit.ts src/shared/tasks.ts src/client/preview.ts src/client/Board.tsx src/client/HomeHub.tsx test/validation.test.ts
git commit -m "feat: support multiple task assignees and datetime due dates"
```

---

### Task 4: 期限通知・エクスポート・グループ別メンバー

**Files:**
- Modify: `src/worker/notify.ts`
- Modify: `src/worker/export.ts`
- Modify: `src/worker/routes/export.ts`
- Modify: `src/worker/routes/members.ts`
- Test: `test/export.test.ts`

**Interfaces:**
- Consumes: `taskAssignees`, `nowJst`, `formatDue`.
- Produces:
  - `syncDueNotifications` uses `task_assignees` and JST.
  - `ExportBundle.tasks[].assigneeIds: string[]`.
  - `GET /api/members?groupId=` returns group members only.

- [ ] **Step 1: Update the failing export test**

In `test/export.test.ts`, change the task fixture:

```ts
{
  title: "議事録を共有",
  status: "doing",
  priority: "high",
  dueDate: "2026-11-10T18:00",
  assigneeIds: ["u1", "u2"],
},
```

Add an assertion:

```ts
expect(markdown).toContain("山田、佐藤");
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- test/export.test.ts`
Expected: FAIL because `assigneeIds` is not in the bundle type and the output shows one assignee.

- [ ] **Step 3: Update `export.ts`**

- `ExportBundle.tasks[].assigneeIds: string[]`.
- `taskSection`: `const assignees = task.assigneeIds.map((id) => bundle.members[id] ?? "不明").join("、") || "未割当";`
- `const due = task.dueDate ? ` / 期限 ${formatDue(task.dueDate)}` : "";` (import `formatDue` from `../shared/time`).

- [ ] **Step 4: Update `routes/export.ts`**

- Fetch the task rows (without `assigneeId`).
- Fetch `taskAssignees` for the task IDs, group by task, and map each task to `{ ...row, assigneeIds }`.
- Use `inArray` only when the task ID list is non-empty.

- [ ] **Step 5: Update `notify.ts`**

```ts
const assigned = await db
  .select({ taskId: taskAssignees.taskId })
  .from(taskAssignees)
  .where(eq(taskAssignees.userId, userId));
const ids = new Set(assigned.map((row) => row.taskId));
if (ids.size === 0) return;

const due = await db
  .select({ id: tasks.id, title: tasks.title, dueDate: tasks.dueDate })
  .from(tasks)
  .where(and(isNull(tasks.deletedAt), ne(tasks.status, "done")));

const now = nowJst();
for (const task of due) {
  if (!ids.has(task.id) || !task.dueDate) continue;
  const type =
    task.dueDate < now
      ? "task_overdue"
      : task.dueDate.slice(0, 10) === now.slice(0, 10)
        ? "task_due"
        : null;
  if (!type) continue;
  const key = `${type}:${task.id}:${task.dueDate}`;
  if (seen.has(key)) continue;
  await notify(db, userId, type, { taskId: task.id, title: task.title, dueDate: task.dueDate });
  seen.add(key);
}
```

- [ ] **Step 6: Add the group filter to `members.ts`**

```ts
memberRoutes.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const groupId = parseGroupId(c.req.query("groupId"));
  if (groupId) {
    if (!(await canAccessGroup(db, c.get("user"), groupId))) {
      return c.json({ error: "forbidden" }, 403);
    }
    const rows = await db
      .select({ id: user.id, name: user.name, role: user.role })
      .from(groupMembers)
      .leftJoin(user, eq(user.id, groupMembers.userId))
      .where(
        and(
          eq(groupMembers.groupId, groupId),
          eq(user.status, "active"),
          ne(user.role, "guest"),
        ),
      )
      .orderBy(asc(user.name));
    return c.json({
      members: rows.map((row) => ({ id: row.id, name: row.name ?? "不明", role: row.role ?? "member" })),
    });
  }
  // existing visibleMemberIds path
});
```

- [ ] **Step 7: Run tests and typecheck**

Run: `npm test -- test/export.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/worker/notify.ts src/worker/export.ts src/worker/routes/export.ts src/worker/routes/members.ts test/export.test.ts
git commit -m "feat: update due notifications, export, and group members"
```

---

### Task 5: タスクダイアログの複数担当と期限日時

**Files:**
- Modify: `src/client/Board.tsx`

**Interfaces:**
- Consumes: `toDateTimeInput` from `../shared/time`; `/members?groupId=`.
- Produces: `TaskDialog` sends `assigneeIds` and a `datetime-local` due date.

- [ ] **Step 1: Update the dialog state and initial values**

- Replace `assigneeId` state with `assigneeIds: string[]`.
- Add `candidates: MemberSummary[]` and `loadingCandidates`.
- On open/edit: `setAssigneeIds(task?.assigneeIds ?? [])`; `setDueDate(toDateTimeInput(task?.dueDate ?? null))`.
- Add an effect that fetches `/members${groupId ? `?groupId=${encodeURIComponent(groupId)}` : ""}` when the dialog opens; fall back to the `members` prop on error.

- [ ] **Step 2: Replace the due-date input**

- `type="datetime-local"`, `value={dueDate}`, `onChange={(event) => setDueDate(event.target.value)}`.
- Add quick chips above the input: 今日 / 明日 / 今週末 / なし.
- `setQuickDue`:
  - `none` clears.
  - `today` / `tomorrow` add 0 / 1 day in JST.
  - `weekend` adds `(6 - day + 7) % 7` days (today if Saturday).
  - Preserve the existing time part, default `18:00`.

- [ ] **Step 3: Replace the assignee select with the checkbox list**

- Header row: `担当` label, `全員`, `オーナー`, `ファシリテーター`, `メンバー`, `クリア`.
- `selectAll` sets all candidate IDs; `selectRole(role)` replaces the selection with candidates whose `role` matches; `clear` sets `[]`.
- Bordered box with `maxHeight: 200`, `overflow: auto`, one `FormControlLabel` + `Checkbox` per candidate, label `${name} (${roleLabel})`.
- Submit body uses `assigneeIds`.

- [ ] **Step 4: Typecheck**

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Manual check**

Run `npm run dev`. In a group board:
- Open the task dialog; the due input shows date and time; 今日 / 明日 / 今週末 set the date and keep `18:00`.
- The assignee list shows only that group's active non-guest members.
- Select two members, save, reopen; both remain checked.

- [ ] **Step 6: Commit**

```bash
git add src/client/Board.tsx
git commit -m "feat: add multi-assignee and datetime task dialog"
```

---

### Task 6: ボード・ホームの複数担当表示と期限判定

**Files:**
- Modify: `src/client/Board.tsx`
- Modify: `src/client/HomeHub.tsx`

**Interfaces:**
- Consumes: `formatDue`, `isOverdue` from `../shared/time`; `Task.assigneeIds`.
- Produces: cards and home show all assignee names; overdue uses JST datetime.

- [ ] **Step 1: Update `Board.tsx`**

- Import `formatDue`, `isOverdue` from `../shared/time`.
- Remove the local `formatDue` and `today()` helpers.
- Assignee filter: `task.assigneeIds.includes(assignee)`.
- Overdue filter: `isOverdue(task.dueDate) && task.status !== "done"`.
- Card and detail dialog props: `assigneeNames: string[]`; display `assigneeNames.join("、") || "未割当"`.
- Call sites: `assigneeNames={task.assigneeIds.map((id) => names[id]).filter(Boolean)}`.
- Due label: `formatDue(task.dueDate)`.

- [ ] **Step 2: Update `HomeHub.tsx`**

- Import `formatDue`, `isOverdue` from `../shared/time`.
- `mine = tasks.filter((task) => task.assigneeIds.includes(user.id))`.
- `overdue = myTasks.filter((task) => isOverdue(task.dueDate)).length`.
- Due chip: `label={formatDue(task.dueDate)}`; color uses `isOverdue(task.dueDate)`.

- [ ] **Step 3: Typecheck**

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 4: Manual check**

- A task with two assignees shows `山田、佐藤` on the card and home.
- A task due at `18:00` today is not overdue at `17:00`; at `18:01` it is.
- The assignee filter shows tasks where the selected member is one of the assignees.

- [ ] **Step 5: Commit**

```bash
git add src/client/Board.tsx src/client/HomeHub.tsx
git commit -m "feat: show multiple assignees and datetime due dates"
```

---

### Task 7: お知らせ投稿時の通知

**Files:**
- Modify: `src/worker/routes/news.ts`
- Modify: `src/client/NotificationsDrawer.tsx`

**Interfaces:**
- Produces: `news_posted` notification to all active non-guest users except the author.

- [ ] **Step 1: Add the notification after the news insert**

In `src/worker/routes/news.ts`:

```ts
try {
  const recipients = await db
    .select({ id: user.id })
    .from(user)
    .where(
      and(
        eq(user.status, "active"),
        ne(user.role, "guest"),
        ne(user.id, c.get("user").id),
      ),
    );
  for (const recipient of recipients) {
    await notify(db, recipient.id, "news_posted", {
      newsId: created!.id,
      title: created!.title,
    });
  }
} catch {
  // best-effort; the news itself is already created
}
```

Add imports: `ne` from `drizzle-orm`, `user` from `../db/schema`, `notify` from `../notify`.

- [ ] **Step 2: Add the drawer label**

In `src/client/NotificationsDrawer.tsx`:

```ts
news_posted: "お知らせが投稿されました",
```

- [ ] **Step 3: Typecheck and manual check**

Run: `npm run typecheck`.
Manual: post an announcement as a facilitator; another active member sees `お知らせが投稿されました` with the title. The author does not get one. A pending guest does not get one.

- [ ] **Step 4: Commit**

```bash
git add src/worker/routes/news.ts src/client/NotificationsDrawer.tsx
git commit -m "feat: notify members when news is posted"
```

---

### Task 8: ドキュメント更新と最終検証

**Files:**
- Modify: `README.md`
- Modify: `plan.md`
- Modify: `AGENTS.md`

- [ ] **Step 1: Update the docs**

- `README.md`: task assignees are multiple; due date is JST datetime; news posts notify all approved members.
- `plan.md`: add `task_assignees` to the data model; update `tasks.due_date` to `YYYY-MM-DDTHH:mm`; add `news_posted` to notifications.
- `AGENTS.md`: add a pitfall line: "タスクの担当者は `task_assignees`。`tasks.assignee_id` は旧列。期限は JST の `YYYY-MM-DDTHH:mm`。"

- [ ] **Step 2: Run the full verification**

Run: `npm run typecheck && npm test && npm run build`
Expected: all pass.

- [ ] **Step 3: Manual smoke test**

- Create a task with two assignees; both get `task_assigned`.
- Change the due time; both get `task_due_changed`.
- Open the inbox after the due time; `task_overdue` appears.
- Roll back the assignee change from 履歴; the assignees revert.
- Post news; other members get `news_posted`.

- [ ] **Step 4: Commit**

```bash
git add README.md plan.md AGENTS.md
git commit -m "docs: document task assignees and datetime due dates"
```
