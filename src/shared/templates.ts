import type { PermissionKey } from "./permissions";
import type { AssigneeSelector, Priority, TaskStatus } from "./tasks";

export const TEMPLATE_KINDS = ["task", "decision", "minute"] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];

export const TEMPLATE_KIND_LABELS: Record<TemplateKind, string> = {
  task: "タスク",
  decision: "決定事項",
  minute: "議事録",
};

export type TaskTemplatePayload = {
  title: string;
  description: string | null;
  priority: Priority;
  status: TaskStatus;
  labels: string[];
  assigneeIds: string[];
  assigneeSelectors: AssigneeSelector[];
  /** 期限の時刻 (HH:mm)。日付は適用時に今日を使う。 */
  dueTime: string | null;
};

export type DecisionTemplatePayload = {
  title: string;
  body: string;
  pinned: boolean;
  labels: string[];
};

export type MinuteTemplatePayload = {
  title: string;
  bodyMarkdown: string;
  url: string | null;
};

export type TemplatePayload =
  | TaskTemplatePayload
  | DecisionTemplatePayload
  | MinuteTemplatePayload;

export type Template = {
  id: string;
  groupId: string;
  kind: TemplateKind;
  name: string;
  payload: TemplatePayload;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
};

/** テンプレートの作成・利用に必要な既存の権限。 */
export function templatePermission(kind: TemplateKind): PermissionKey {
  switch (kind) {
    case "task":
      return "task.create";
    case "decision":
      return "decision.create";
    case "minute":
      return "log.edit";
  }
}

/** 一覧でテンプレートの中身を1行で表す。 */
export function describeTemplate(kind: TemplateKind, payload: TemplatePayload): string {
  if (kind === "task") {
    const task = payload as TaskTemplatePayload;
    return [task.priority, task.dueTime ? `${task.dueTime} 期限` : null, task.labels.join(", ")]
      .filter(Boolean)
      .join(" / ");
  }
  if (kind === "decision") {
    const decision = payload as DecisionTemplatePayload;
    return decision.body.replace(/\s+/g, " ").slice(0, 60);
  }
  const minute = payload as MinuteTemplatePayload;
  return minute.bodyMarkdown.replace(/\s+/g, " ").slice(0, 60);
}
