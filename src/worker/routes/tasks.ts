import { and, asc, eq, inArray, isNull, ne } from "drizzle-orm";
import { Hono } from "hono";
import { currentRow, recordAudit } from "../audit";
import { scheduleCalendarSync } from "../calendar";
import { getDb } from "../db/client";
import { groupMembers, taskAssignees, tasks, user } from "../db/schema";
import {
  assignedGroupIds,
  canAccessGroup,
  parseGroupId,
  scrubUserId,
  seesAllGroups,
  visibleUserIdSet,
} from "../groups";
import { requireUser } from "../middleware";
import { notify } from "../notify";
import { can } from "../permissions";
import { broadcast } from "../realtime";
import type { App } from "../types";
import { parseTaskInput, parseTaskPatch } from "../tasks/validation";
import {
  ASSIGNEE_SELECTORS,
  type AssigneeSelector,
} from "../../shared/tasks";

export const taskRoutes = new Hono<App>();

taskRoutes.use("*", requireUser);

type Row = typeof tasks.$inferSelect;
type TaskRow = Omit<Row, "labels" | "assigneeSelectors" | "createdBy"> & {
  labels: string[];
  assigneeSelectors: AssigneeSelector[];
  assigneeIds: string[];
  createdBy: string | null;
};

function parseLabels(value: string): string[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function toTask(
  row: Row,
  visible: Set<string> | null,
  assigneeIds: string[],
  selectorIds: string[] = [],
): TaskRow {
  // labels / assigneeSelectors は文字列で保持されるので、変換してから詰め直す
  const { labels: rawLabels, assigneeSelectors: rawSelectors, ...rest } = row;
  void rawLabels;
  void rawSelectors;
  return {
    ...rest,
    labels: parseLabels(row.labels),
    assigneeSelectors: selectorsOf(row),
    createdBy: scrubUserId(row.createdBy, visible),
    assigneeIds: [...new Set([...assigneeIds, ...selectorIds])]
      .map((id) => scrubUserId(id, visible))
      .filter((id): id is string => !!id),
  };
}

function parseSelectors(value: string): AssigneeSelector[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed)
      ? ASSIGNEE_SELECTORS.filter((selector) => parsed.includes(selector))
      : [];
  } catch {
    return [];
  }
}

/** ワイルドカード選択を、参照時点のグループメンバーに展開する。キーは `${groupId}:${selector}`。 */
async function expandSelectors(
  db: ReturnType<typeof getDb>,
  rows: Row[],
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  const groupIds = [...new Set(rows.map((row) => row.groupId).filter((id): id is string => !!id))];
  const add = (groupId: string, selector: AssigneeSelector, userId: string) => {
    const key = `${groupId}:${selector}`;
    const list = map.get(key) ?? [];
    list.push(userId);
    map.set(key, list);
  };
  for (let i = 0; i < groupIds.length; i += 100) {
    const chunk = groupIds.slice(i, i + 100);
    const memberRows = await db
      .select({ groupId: groupMembers.groupId, userId: groupMembers.userId, role: user.role })
      .from(groupMembers)
      .innerJoin(user, eq(user.id, groupMembers.userId))
      .where(
        and(
          inArray(groupMembers.groupId, chunk),
          eq(user.status, "active"),
          ne(user.role, "guest"),
        ),
      );
    for (const member of memberRows) {
      const selectors = new Set<AssigneeSelector>(["all", member.role as AssigneeSelector]);
      for (const selector of selectors) {
        if (!ASSIGNEE_SELECTORS.includes(selector)) continue;
        add(member.groupId, selector, member.userId);
      }
    }
  }
  return map;
}

function selectorsOf(row: {
  assigneeSelectors?: string | AssigneeSelector[];
}): AssigneeSelector[] {
  const value = row.assigneeSelectors;
  if (Array.isArray(value)) {
    return ASSIGNEE_SELECTORS.filter((selector) => value.includes(selector));
  }
  return parseSelectors(value ?? "[]");
}

function selectorsKey(groupId: string | null, selector: AssigneeSelector) {
  return `${groupId ?? ""}:${selector}`;
}

function expandRowsSelectors(rows: Row[], expanded: Map<string, string[]>) {
  return new Map<string, string[]>(
    rows.map((row) => {
      const ids: string[] = [];
      for (const selector of selectorsOf(row)) {
        for (const userId of expanded.get(selectorsKey(row.groupId, selector)) ?? []) {
          if (!ids.includes(userId)) ids.push(userId);
        }
      }
      return [row.id, ids];
    }),
  );
}

async function loadAssignees(db: ReturnType<typeof getDb>, taskIds: string[]) {
  const map = new Map<string, string[]>();
  // D1 は 1 クエリ 100 バインドまでなので分割する。
  for (let i = 0; i < taskIds.length; i += 100) {
    const rows = await db
      .select()
      .from(taskAssignees)
      .where(inArray(taskAssignees.taskId, taskIds.slice(i, i + 100)));
    for (const row of rows) {
      const list = map.get(row.taskId) ?? [];
      list.push(row.userId);
      map.set(row.taskId, list);
    }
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
  const memberRows = await db
    .select({ userId: groupMembers.userId })
    .from(groupMembers)
    .where(eq(groupMembers.groupId, groupId));
  const allowed = new Set(memberRows.map((row) => row.userId));
  const rows = await db
    .select({ id: user.id })
    .from(user)
    .where(
      and(
        inArray(user.id, unique),
        eq(user.status, "active"),
        ne(user.role, "guest"),
      ),
    );
  const candidates = rows.filter((row) => !visible || visible.has(row.id));
  return candidates.length === unique.length && candidates.every((row) => allowed.has(row.id));
}

/** Group filter for list endpoints: members see only their groups. */
async function groupCondition(
  db: ReturnType<typeof getDb>,
  current: App["Variables"]["user"],
  groupId: string | null,
) {
  if (groupId) {
    if (!(await canAccessGroup(db, current, groupId))) return null;
    return eq(tasks.groupId, groupId);
  }
  if (seesAllGroups(current)) return undefined;
  const ids = await assignedGroupIds(db, current.id);
  return ids.length ? inArray(tasks.groupId, ids) : eq(tasks.groupId, "");
}

taskRoutes.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const groupId = parseGroupId(c.req.query("groupId"));
  const group = await groupCondition(db, c.get("user"), groupId);
  if (group === null) return c.json({ error: "forbidden" }, 403);

  const filters = [isNull(tasks.deletedAt)];
  if (group) filters.push(group);
  const rows = await db
    .select()
    .from(tasks)
    .where(and(...filters))
    .orderBy(asc(tasks.position));
  const visible = await visibleUserIdSet(db, c.get("user"));
  const assignees = await loadAssignees(
    db,
    rows.map((row) => row.id),
  );
  const selectorIds = expandRowsSelectors(rows, await expandSelectors(db, rows));
  return c.json({
    tasks: rows.map(
      (row) =>
        toTask(row, visible, assignees.get(row.id) ?? [], selectorIds.get(row.id) ?? []),
    ),
  });
});

taskRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = parseTaskInput(body);
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }

  const db = getDb(c.env.DB);
  if (!(await can(db, c.get("user"), parsed.data.groupId, "task.create"))) {
    return c.json({ error: "forbidden" }, 403);
  }
  const { labels, assigneeIds: parsedAssigneeIds, assigneeSelectors, ...rest } = parsed.data;
  const assigneeIds = [...new Set(parsedAssigneeIds)];
  if (!(await validAssignees(db, c.get("user"), assigneeIds, parsed.data.groupId))) {
    return c.json({ error: "invalid_assignee" }, 400);
  }

  const id = crypto.randomUUID();
  const now = new Date();
  const [createdRows] = await db.batch([
    db
      .insert(tasks)
      .values({
        id,
        ...rest,
        labels: JSON.stringify(labels),
        assigneeSelectors: JSON.stringify(assigneeSelectors),
        position: Date.now(),
        createdBy: c.get("user").id,
        createdAt: now,
        updatedAt: now,
      })
      .returning(),
    ...(assigneeIds.length > 0
      ? [
          db
            .insert(taskAssignees)
            .values(assigneeIds.map((userId) => ({ taskId: id, userId }))),
        ]
      : []),
  ]);
  const created = createdRows?.[0];
  if (!created) return c.json({ error: "internal_error" }, 500);

  await recordAudit(db, c.get("user").id, "create", "task", created.id, null, {
    ...created,
    assigneeIds,
  });
  await broadcast(c.env, { entity: "task", id: created.id, action: "create" });
  const actorId = c.get("user").id;
  try {
    for (const userId of assigneeIds) {
      if (userId === actorId) continue;
      await notify(db, userId, "task_assigned", {
        taskId: created.id,
        title: created.title,
        groupId: created.groupId,
      });
    }
  } catch {
    // 通知失敗で作成を失敗させない
  }
  if (created.dueDate) scheduleCalendarSync(c, null);

  return c.json({ task: toTask(created, null, assigneeIds) }, 201);
});

taskRoutes.patch("/:id", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = parseTaskPatch(body);
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }

  const db = getDb(c.env.DB);
  const id = c.req.param("id");
  const before = (await currentRow(db, "task", id)) as TaskRow | undefined;
  if (!before) return c.json({ error: "not_found" }, 404);
  if (!(await can(db, c.get("user"), before.groupId, "task.edit"))) {
    return c.json({ error: "forbidden" }, 403);
  }
  if (
    parsed.data.groupId !== undefined &&
    parsed.data.groupId !== before.groupId &&
    !(await can(db, c.get("user"), parsed.data.groupId, "task.edit"))
  ) {
    return c.json({ error: "forbidden" }, 403);
  }

  const beforeIds = new Set(before.assigneeIds ?? []);
  const { labels, assigneeIds: nextIds, assigneeSelectors, ...rest } = parsed.data;
  const nextAssigneeIds = [...new Set(nextIds ?? before.assigneeIds ?? [])];
  const nextSelectors = [...new Set(assigneeSelectors ?? selectorsOf(before))];
  const targetGroupId = parsed.data.groupId ?? before.groupId;
  if (!targetGroupId) return c.json({ error: "group_required" }, 400);
  const added = nextAssigneeIds.filter((userId) => !beforeIds.has(userId));
  if (!(await validAssignees(db, c.get("user"), added, targetGroupId))) {
    return c.json({ error: "invalid_assignee" }, 400);
  }

  const patch = {
    ...rest,
    ...(labels !== undefined ? { labels: JSON.stringify(labels) } : {}),
    ...(assigneeSelectors !== undefined
      ? { assigneeSelectors: JSON.stringify(nextSelectors) }
      : {}),
    updatedAt: new Date(),
    ...(parsed.data.status ? { position: Date.now() } : {}),
  };

  const [updated] = await db
    .update(tasks)
    .set(patch)
    .where(and(eq(tasks.id, id), isNull(tasks.deletedAt)))
    .returning();
  if (!updated) return c.json({ error: "not_found" }, 404);

  if (nextIds !== undefined) {
    await db.batch([
      db.delete(taskAssignees).where(eq(taskAssignees.taskId, id)),
      ...(nextAssigneeIds.length > 0
        ? [
            db
              .insert(taskAssignees)
              .values(nextAssigneeIds.map((userId) => ({ taskId: id, userId }))),
          ]
        : []),
    ]);
  }

  await recordAudit(db, c.get("user").id, "update", "task", id, before, {
    ...updated,
    assigneeIds: nextAssigneeIds,
    assigneeSelectors: nextSelectors,
  });
  await broadcast(c.env, { entity: "task", id, action: "update" });

  const actorId = c.get("user").id;
  try {
    for (const userId of nextAssigneeIds) {
      if (userId === actorId) continue;
      if (!beforeIds.has(userId)) {
        await notify(db, userId, "task_assigned", {
          taskId: updated.id,
          title: updated.title,
          groupId: updated.groupId,
        });
      } else if (before.dueDate !== updated.dueDate) {
        await notify(db, userId, "task_due_changed", {
          taskId: updated.id,
          title: updated.title,
          dueDate: updated.dueDate,
          groupId: updated.groupId,
        });
      }
    }
  } catch {
    // 通知失敗で更新を失敗させない
  }
  // カレンダーに関係する変更 (期限・件名・状態・担当) だけ同期する
  const calendarRelevant = Object.keys(parsed.data).some((key) =>
    ["dueDate", "title", "description", "priority", "status", "assigneeIds", "assigneeSelectors"].includes(key),
  );
  if (calendarRelevant) scheduleCalendarSync(c, null);

  const visible = await visibleUserIdSet(db, c.get("user"));
  return c.json({ task: toTask(updated, visible, nextAssigneeIds) });
});

taskRoutes.delete("/:id", async (c) => {
  const db = getDb(c.env.DB);
  const id = c.req.param("id");
  const before = (await currentRow(db, "task", id)) as TaskRow | undefined;
  if (!before) return c.json({ error: "not_found" }, 404);
  if (!(await can(db, c.get("user"), before.groupId, "task.delete"))) {
    return c.json({ error: "forbidden" }, 403);
  }

  await db
    .update(tasks)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(tasks.id, id), isNull(tasks.deletedAt)));

  await recordAudit(db, c.get("user").id, "delete", "task", id, before, null);
  await broadcast(c.env, { entity: "task", id, action: "delete" });
  scheduleCalendarSync(c, null);
  return c.body(null, 204);
});
