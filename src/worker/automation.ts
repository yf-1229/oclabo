import { and, eq, isNull } from "drizzle-orm";
import type { AutomationAction, AutomationRule, AutomationTrigger } from "../shared/automation";
import { PRIORITIES, TASK_STATUSES, type Priority, type TaskStatus } from "../shared/tasks";
import { recordAudit } from "./audit";
import { getDb } from "./db/client";
import { automationRules, taskAssignees, tasks } from "./db/schema";
import { notify } from "./notify";
import { broadcast } from "./realtime";
import type { Bindings } from "./types";

type Db = ReturnType<typeof getDb>;
type RuleRow = typeof automationRules.$inferSelect;
type TaskRow = typeof tasks.$inferSelect;

export function parseTrigger(type: string, configJson: string): AutomationTrigger {
  if (type === "task.status_changed") {
    try {
      const config = JSON.parse(configJson) as { to?: string };
      if (config.to && TASK_STATUSES.includes(config.to as TaskStatus)) {
        return { type: "task.status_changed", to: config.to as TaskStatus };
      }
    } catch {
      // fall through
    }
    return { type: "task.status_changed", to: "doing" };
  }
  return { type: "task.created" };
}

export function parseActions(value: string): AutomationAction[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item): AutomationAction[] => {
      if (!item || typeof item !== "object") return [];
      const action = item as Record<string, unknown>;
      if (action.type === "set_priority" && PRIORITIES.includes(action.value as Priority)) {
        return [{ type: "set_priority", value: action.value as Priority }];
      }
      if (
        action.type === "add_label" &&
        typeof action.value === "string" &&
        action.value.trim()
      ) {
        return [{ type: "add_label", value: action.value.trim() }];
      }
      if (
        action.type === "assign_user" &&
        typeof action.userId === "string" &&
        action.userId.trim()
      ) {
        return [{ type: "assign_user", userId: action.userId.trim() }];
      }
      return [];
    });
  } catch {
    return [];
  }
}

export function toAutomationRule(row: RuleRow): AutomationRule {
  return {
    id: row.id,
    groupId: row.groupId,
    name: row.name,
    enabled: row.enabled,
    trigger: parseTrigger(row.triggerType, row.triggerConfig),
    actions: parseActions(row.actions),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function matchesTrigger(rule: AutomationTrigger, event: AutomationTrigger): boolean {
  if (rule.type !== event.type) return false;
  if (rule.type === "task.status_changed" && event.type === "task.status_changed") {
    return rule.to === event.to;
  }
  return true;
}

function parseLabels(value: string): string[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export type AutomationApplyResult = {
  changed: boolean;
  task: TaskRow;
  assigneeIds: string[];
};

/**
 * タスク作成・状態変更のあとに、グループの自動化ルールを適用する。
 * ルールのアクションは優先度・ラベル・担当者だけに限定し、状態変更は行わない
 * (無限ループ防止)。
 */
export async function applyTaskAutomations(
  db: Db,
  env: Bindings,
  actorId: string,
  taskId: string,
  event: AutomationTrigger,
): Promise<AutomationApplyResult | null> {
  const [task] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, taskId), isNull(tasks.deletedAt)))
    .limit(1);
  if (!task || !task.groupId) return null;

  const rows = await db
    .select()
    .from(automationRules)
    .where(
      and(
        eq(automationRules.groupId, task.groupId),
        eq(automationRules.enabled, true),
        isNull(automationRules.deletedAt),
      ),
    );
  const matching = rows
    .map(toAutomationRule)
    .filter((rule) => matchesTrigger(rule.trigger, event));
  if (matching.length === 0) {
    const assignees = await db
      .select({ userId: taskAssignees.userId })
      .from(taskAssignees)
      .where(eq(taskAssignees.taskId, taskId));
    return { changed: false, task, assigneeIds: assignees.map((row) => row.userId) };
  }

  let priority = task.priority;
  const labels = parseLabels(task.labels);
  const assignees = new Set(
    (
      await db
        .select({ userId: taskAssignees.userId })
        .from(taskAssignees)
        .where(eq(taskAssignees.taskId, taskId))
    ).map((row) => row.userId),
  );
  const addedAssignees: string[] = [];
  let changed = false;

  for (const rule of matching) {
    for (const action of rule.actions) {
      if (action.type === "set_priority") {
        if (priority !== action.value) {
          priority = action.value;
          changed = true;
        }
      } else if (action.type === "add_label") {
        if (!labels.includes(action.value)) {
          labels.push(action.value);
          changed = true;
        }
      } else {
        if (!assignees.has(action.userId)) {
          assignees.add(action.userId);
          addedAssignees.push(action.userId);
          changed = true;
        }
      }
    }
    await recordAudit(db, actorId, "apply", "automation", rule.id, null, {
      taskId,
      trigger: event,
      actions: rule.actions,
    });
  }

  if (changed) {
    await db
      .update(tasks)
      .set({
        priority,
        labels: JSON.stringify(labels),
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, taskId));
  }

  if (addedAssignees.length > 0) {
    await db
      .insert(taskAssignees)
      .values(addedAssignees.map((userId) => ({ taskId, userId })))
      .onConflictDoNothing();
  }

  const [updated] = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
  if (changed) {
    await broadcast(env, { entity: "task", id: taskId, action: "update" });
    try {
      for (const userId of addedAssignees) {
        if (userId === actorId) continue;
        await notify(db, env, userId, "task_assigned", {
          taskId,
          title: updated?.title ?? task.title,
          groupId: task.groupId,
          automated: true,
        });
      }
    } catch {
      // 通知失敗で自動化を失敗させない
    }
  }

  return {
    changed,
    task: updated ?? task,
    assigneeIds: [...assignees],
  };
}
