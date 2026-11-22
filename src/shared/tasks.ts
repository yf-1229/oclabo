export const TASK_STATUSES = ["todo", "doing", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const PRIORITIES = ["high", "medium", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "📋 予定",
  doing: "🚧 進行中",
  done: "✅ 完了",
};

export const RECURRENCE_RULES = ["none", "daily", "weekly", "monthly"] as const;
export type RecurrenceRule = (typeof RECURRENCE_RULES)[number];

export const RECURRENCE_LABELS: Record<RecurrenceRule, string> = {
  none: "繰り返さない",
  daily: "毎日",
  weekly: "毎週",
  monthly: "毎月",
};

/** 次回の期限を JST の "YYYY-MM-DDTHH:mm" で返す。月末はその月の末日に丸める。 */
export function nextOccurrence(dueDate: string, rule: RecurrenceRule): string | null {
  if (rule === "none") return null;
  const [date = "", time = "23:59"] = dueDate.split("T");
  const [year = 0, month = 0, day = 0] = date.split("-").map(Number);
  if (!year || !month || !day) return null;

  let next: Date;
  if (rule === "daily" || rule === "weekly") {
    next = new Date(Date.UTC(year, month - 1, day + (rule === "daily" ? 1 : 7)));
  } else {
    const firstOfNext = new Date(Date.UTC(year, month, 1));
    const lastDay = new Date(
      Date.UTC(firstOfNext.getUTCFullYear(), firstOfNext.getUTCMonth() + 1, 0),
    ).getUTCDate();
    next = new Date(
      Date.UTC(firstOfNext.getUTCFullYear(), firstOfNext.getUTCMonth(), Math.min(day, lastDay)),
    );
  }

  return `${next.toISOString().slice(0, 10)}T${time || "23:59"}`;
}

/** 次回が繰り返し終了日を過ぎているか。日付部分だけを比較する。 */
export function recurrenceEnded(nextDue: string, until: string | null): boolean {
  if (!until) return false;
  return nextDue.slice(0, 10) > until.slice(0, 10);
}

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
  /** 繰り返し設定。完了時に次回を作る。 */
  recurrence: RecurrenceRule;
  recurrenceUntil: string | null;
  /** 生成された回のシリーズ ID (元タスクの ID)。 */
  recurrenceSeriesId: string | null;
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
  digestFrequency?: "off" | "daily" | "weekly";
  /** 配信時刻 (JST 0-23) と曜日 (0=日曜, weekly のみ)。 */
  digestHour?: number;
  digestWeekday?: number;
};
