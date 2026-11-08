import { and, eq, isNull, ne } from "drizzle-orm";
import { getDb } from "./db/client";
import { notifications, taskAssignees, tasks } from "./db/schema";

type Db = ReturnType<typeof getDb>;

export async function notify(
  db: Db,
  userId: string,
  type: string,
  payload: Record<string, unknown>,
) {
  await db.insert(notifications).values({
    id: crypto.randomUUID(),
    userId,
    type,
    payload: JSON.stringify(payload),
    createdAt: new Date(),
  });
}

/** Create deadline notifications lazily when the user opens their inbox. */
export async function syncDueNotifications(db: Db, userId: string) {
  const today = new Date().toISOString().slice(0, 10);
  const assigned = await db
    .select({ taskId: taskAssignees.taskId })
    .from(taskAssignees)
    .where(eq(taskAssignees.userId, userId));
  const assignedIds = new Set(assigned.map((row) => row.taskId));
  if (assignedIds.size === 0) return;

  const due = await db
    .select({ id: tasks.id, title: tasks.title, dueDate: tasks.dueDate })
    .from(tasks)
    .where(and(isNull(tasks.deletedAt), ne(tasks.status, "done")));

  const existing = await db
    .select({ type: notifications.type, payload: notifications.payload })
    .from(notifications)
    .where(eq(notifications.userId, userId));
  const seen = new Set(
    existing.map((row) => {
      const payload = JSON.parse(row.payload) as { taskId?: string; dueDate?: string };
      return `${row.type}:${payload.taskId ?? ""}:${payload.dueDate ?? ""}`;
    }),
  );

  for (const task of due) {
    if (!assignedIds.has(task.id) || !task.dueDate) continue;
    const dueDay = task.dueDate.slice(0, 10);
    if (dueDay > today) continue;
    const type = dueDay < today ? "task_overdue" : "task_due";
    const key = `${type}:${task.id}:${task.dueDate}`;
    if (seen.has(key)) continue;
    await notify(db, userId, type, {
      taskId: task.id,
      title: task.title,
      dueDate: task.dueDate,
    });
    seen.add(key);
  }
}
