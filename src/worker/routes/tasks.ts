import { and, asc, eq, inArray, isNull, ne } from "drizzle-orm";
import { Hono } from "hono";
import { currentRow, recordAudit } from "../audit";
import { getDb } from "../db/client";
import { tasks, user } from "../db/schema";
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

export const taskRoutes = new Hono<App>();

taskRoutes.use("*", requireUser);

type Row = typeof tasks.$inferSelect;

function parseLabels(value: string): string[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function toTask(row: Row, visible: Set<string> | null) {
  return {
    ...row,
    labels: parseLabels(row.labels),
    createdBy: scrubUserId(row.createdBy, visible),
    assigneeId: row.assigneeId ? scrubUserId(row.assigneeId, visible) : null,
  };
}

async function validAssignee(
  db: ReturnType<typeof getDb>,
  current: App["Variables"]["user"],
  id: string | null | undefined,
) {
  if (!id) return true;
  const visible = await visibleUserIdSet(db, current);
  const [member] = await db
    .select({ id: user.id })
    .from(user)
    .where(
      and(
        eq(user.id, id),
        eq(user.status, "active"),
        ne(user.role, "guest"),
        visible ? inArray(user.id, [...visible]) : undefined,
      ),
    )
    .limit(1);
  return !!member;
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
  return c.json({ tasks: rows.map((row) => toTask(row, visible)) });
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
  if (!(await validAssignee(db, c.get("user"), parsed.data.assigneeId))) {
    return c.json({ error: "invalid_assignee" }, 400);
  }

  const { labels, ...rest } = parsed.data;
  const now = new Date();
  const [created] = await db
    .insert(tasks)
    .values({
      id: crypto.randomUUID(),
      ...rest,
      labels: JSON.stringify(labels),
      position: Date.now(),
      createdBy: c.get("user").id,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  await recordAudit(db, c.get("user").id, "create", "task", created!.id, null, created);
  await broadcast(c.env, { entity: "task", id: created!.id, action: "create" });
  if (created!.assigneeId && created!.assigneeId !== c.get("user").id) {
    await notify(db, created!.assigneeId, "task_assigned", {
      taskId: created!.id,
      title: created!.title,
    });
  }

  return c.json({ task: toTask(created!, null) }, 201);
});

taskRoutes.patch("/:id", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = parseTaskPatch(body);
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }

  const db = getDb(c.env.DB);
  const id = c.req.param("id");
  const before = (await currentRow(db, "task", id)) as Row | undefined;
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

  if (!(await validAssignee(db, c.get("user"), parsed.data.assigneeId))) {
    return c.json({ error: "invalid_assignee" }, 400);
  }

  const { labels, ...rest } = parsed.data;
  const patch = {
    ...rest,
    ...(labels !== undefined ? { labels: JSON.stringify(labels) } : {}),
    updatedAt: new Date(),
    ...(parsed.data.status ? { position: Date.now() } : {}),
  };

  const [updated] = await db
    .update(tasks)
    .set(patch)
    .where(and(eq(tasks.id, id), isNull(tasks.deletedAt)))
    .returning();
  if (!updated) return c.json({ error: "not_found" }, 404);

  await recordAudit(db, c.get("user").id, "update", "task", id, before, updated);
  await broadcast(c.env, { entity: "task", id, action: "update" });

  const actorId = c.get("user").id;
  if (updated.assigneeId && updated.assigneeId !== actorId) {
    if (before.assigneeId !== updated.assigneeId) {
      await notify(db, updated.assigneeId, "task_assigned", {
        taskId: updated.id,
        title: updated.title,
      });
    } else if (before.dueDate !== updated.dueDate) {
      await notify(db, updated.assigneeId, "task_due_changed", {
        taskId: updated.id,
        title: updated.title,
        dueDate: updated.dueDate,
      });
    }
  }

  const visible = await visibleUserIdSet(db, c.get("user"));
  return c.json({ task: toTask(updated, visible) });
});

taskRoutes.delete("/:id", async (c) => {
  const db = getDb(c.env.DB);
  const id = c.req.param("id");
  const before = (await currentRow(db, "task", id)) as Row | undefined;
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
  return c.body(null, 204);
});
