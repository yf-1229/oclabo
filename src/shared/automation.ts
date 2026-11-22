import { PRIORITY_LABELS, type Priority, type TaskStatus, TASK_STATUS_LABELS } from "./tasks";

export const AUTOMATION_TRIGGER_TYPES = ["task.created", "task.status_changed"] as const;
export type AutomationTriggerType = (typeof AUTOMATION_TRIGGER_TYPES)[number];

/** トリガーと合わせて評価する条件。複数指定は AND、未指定は常に一致。 */
export type AutomationConditions = {
  label?: string;
  assigneeId?: string;
  priority?: Priority;
};

export type AutomationTrigger =
  | { type: "task.created"; conditions?: AutomationConditions }
  | { type: "task.status_changed"; to: TaskStatus; conditions?: AutomationConditions };

export const AUTOMATION_ACTION_TYPES = ["set_priority", "add_label", "assign_user"] as const;
export type AutomationActionType = (typeof AUTOMATION_ACTION_TYPES)[number];

export type AutomationAction =
  | { type: "set_priority"; value: Priority }
  | { type: "add_label"; value: string }
  | { type: "assign_user"; userId: string };

export type AutomationRule = {
  id: string;
  groupId: string;
  name: string;
  enabled: boolean;
  trigger: AutomationTrigger;
  actions: AutomationAction[];
  /** 同一グループ内の評価順。昇順に評価し、同一フィールドは後勝ち。 */
  position: number;
  createdAt: string;
  updatedAt: string;
};

export const TRIGGER_LABELS: Record<AutomationTriggerType, string> = {
  "task.created": "タスクが作成されたとき",
  "task.status_changed": "タスクの状態が変わったとき",
};

export function triggerLabel(trigger: AutomationTrigger): string {
  if (trigger.type === "task.created") return TRIGGER_LABELS["task.created"];
  return `${TASK_STATUS_LABELS[trigger.to]} に変わったとき`;
}

export function actionLabel(
  action: AutomationAction,
  names: Record<string, string> = {},
): string {
  switch (action.type) {
    case "set_priority":
      return `優先度を「${PRIORITY_LABELS[action.value]}」にする`;
    case "add_label":
      return `ラベル「${action.value}」を付ける`;
    case "assign_user":
      return `担当に「${names[action.userId] ?? "メンバー"}」を追加する`;
  }
}

/** 一覧表示用。条件が無ければ空文字。 */
export function conditionsLabel(
  conditions: AutomationConditions | undefined,
  names: Record<string, string> = {},
): string {
  if (!conditions) return "";
  const parts: string[] = [];
  if (conditions.priority) parts.push(`優先度「${PRIORITY_LABELS[conditions.priority]}」`);
  if (conditions.label) parts.push(`ラベル「${conditions.label}」`);
  if (conditions.assigneeId) parts.push(`担当「${names[conditions.assigneeId] ?? "メンバー"}」`);
  return parts.join(" かつ ");
}
