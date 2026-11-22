import { nowJst } from "./time";
import type { Priority, Task } from "./tasks";

export type BoardFilter = {
  text: string;
  assigneeId: string;
  priority: Priority | "all";
  label: string;
  overdueOnly: boolean;
};

export const EMPTY_BOARD_FILTER: BoardFilter = {
  text: "",
  assigneeId: "",
  priority: "all",
  label: "",
  overdueOnly: false,
};

export type SavedView = {
  id: string;
  groupId: string;
  name: string;
  config: BoardFilter;
  shared: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

/**
 * ビューの変更・削除を許可するか。
 * 個人ビューは作成者のみ。共有ビューは作成者かグループ管理者。
 */
export function canManageSavedView(
  view: { shared: boolean; createdBy: string },
  userId: string,
  groupManager: boolean,
): boolean {
  return view.shared ? view.createdBy === userId || groupManager : view.createdBy === userId;
}

export function isFilterActive(filter: BoardFilter): boolean {
  return (
    filter.text.trim().length > 0 ||
    filter.assigneeId.length > 0 ||
    filter.priority !== "all" ||
    filter.label.trim().length > 0 ||
    filter.overdueOnly
  );
}

/** ボードの絞り込み。期限切れは「未完了かつ期限が現在より前」。 */
export function filterTasks(tasks: Task[], filter: BoardFilter, now = nowJst()): Task[] {
  const text = filter.text.trim().toLowerCase();
  const label = filter.label.trim().toLowerCase();
  return tasks.filter((task) => {
    if (
      text &&
      ![task.title, task.description ?? "", ...task.labels]
        .join(" ")
        .toLowerCase()
        .includes(text)
    ) {
      return false;
    }
    if (filter.assigneeId && !task.assigneeIds.includes(filter.assigneeId)) return false;
    if (filter.priority !== "all" && task.priority !== filter.priority) return false;
    if (label && !task.labels.some((item) => item.toLowerCase().includes(label))) return false;
    if (filter.overdueOnly && (task.status === "done" || !task.dueDate || task.dueDate >= now)) {
      return false;
    }
    return true;
  });
}
