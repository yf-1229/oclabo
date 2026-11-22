import { PRIORITY_LABELS, type Priority, type TaskStatus, TASK_STATUS_LABELS } from "./tasks";

export const AUTOMATION_TRIGGER_TYPES = ["task.created", "task.status_changed"] as const;
export type AutomationTriggerType = (typeof AUTOMATION_TRIGGER_TYPES)[number];

export type AutomationTrigger =
  | { type: "task.created" }
  | { type: "task.status_changed"; to: TaskStatus };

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
