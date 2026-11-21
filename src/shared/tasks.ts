export const TASK_STATUSES = ["todo", "doing", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const PRIORITIES = ["high", "medium", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "📋 予定",
  doing: "🚧 進行中",
  done: "✅ 完了",
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  high: "高",
  medium: "中",
  low: "低",
};

/** 担当者のワイルドカード選択。保存された時点のメンバーではなく、
 *  参照時点の該当者 (グループメンバー) に展開される。 */
export const ASSIGNEE_SELECTORS = ["all", "owner", "facilitator", "member"] as const;
export type AssigneeSelector = (typeof ASSIGNEE_SELECTORS)[number];

export const ASSIGNEE_SELECTOR_LABELS: Record<AssigneeSelector, string> = {
  all: "全員",
  owner: "オーナー",
  facilitator: "ファシリテーター",
  member: "メンバー",
};

/** チェックリストの進捗。一覧では件数だけを返し、詳細で項目を取得する。 */
export type TaskChecklistSummary = {
  total: number;
  done: number;
};

export type TaskChecklistItem = {
  id: string;
  taskId: string;
  text: string;
  done: boolean;
  position: number;
};

export function summarizeChecklist(items: Array<{ done: boolean }>): TaskChecklistSummary {
  return {
    total: items.length,
    done: items.filter((item) => item.done).length,
  };
}

/** API が返す形 (日時は ISO 文字列)。 */
export type Task = {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: Priority;
  /** 期限は JST の YYYY-MM-DDTHH:mm。 */
  dueDate: string | null;
  assigneeIds: string[];
  /** ワイルドカード選択 (後に参加したメンバーにも適用される)。 */
  assigneeSelectors: AssigneeSelector[];
  position: number;
  labels: string[];
  groupId: string | null;
  /** チェックリストの件数 (一覧取得時に集計)。 */
  checklist: TaskChecklistSummary;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

const PRIORITY_ORDER: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

/** 期限の日時 (なしは最後)、次に優先度で比較する。 */
export function compareDuePriority(a: Task, b: Task): number {
  const due = (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999");
  if (due !== 0) return due;
  return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
}

export type AppRole = "owner" | "facilitator" | "member" | "guest";

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: AppRole;
  status: "pending" | "active" | "suspended";
  emailVerified: boolean;
  aiEnabled: boolean;
};
