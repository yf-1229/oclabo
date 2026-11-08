import { ATTENDANCE_LABELS, type AttendanceStatus, type ExportType } from "../shared/domain";
import { PRIORITY_LABELS, TASK_STATUS_LABELS, type Priority, type TaskStatus } from "../shared/tasks";
import { formatDue } from "../shared/time";

export type ExportBundle = {
  tasks: Array<{
    title: string;
    status: TaskStatus;
    priority: Priority;
    dueDate: string | null;
    assigneeIds: string[];
  }>;
  decisions: Array<{ title: string; body: string; decidedAt: string }>;
  events: Array<{ id: string; title: string; startsAt: string; location: string | null }>;
  attendance: Array<{ eventId: string; userId: string; status: AttendanceStatus; comment: string | null }>;
  messages: Array<{ senderName: string; sentAt: string; body: string }>;
  minutes: Array<{ title: string; heldAt: string; bodyMarkdown: string }>;
  members: Record<string, string>;
};

const line = (value: string) => value.replace(/\n/g, " ");

function taskSection(bundle: ExportBundle) {
  const heading = "## タスク";
  if (bundle.tasks.length === 0) return `${heading}\n\nなし\n`;
  return [
    heading,
    "",
    ...bundle.tasks.map((task) => {
      const assignees =
        task.assigneeIds.map((id) => bundle.members[id] ?? "不明").join("、") || "未割当";
      const due = task.dueDate ? ` / 期限 ${formatDue(task.dueDate)}` : "";
      return `- [${TASK_STATUS_LABELS[task.status]}] ${line(task.title)} (${PRIORITY_LABELS[task.priority]} / ${assignees}${due})`;
    }),
    "",
  ].join("\n");
}

function decisionSection(bundle: ExportBundle) {
  const heading = "## 決定事項";
  if (bundle.decisions.length === 0) return `${heading}\n\nなし\n`;
  return [
    heading,
    "",
    ...bundle.decisions.map(
      (decision) => `### ${decision.decidedAt} ${line(decision.title)}\n\n${decision.body}\n`,
    ),
  ].join("\n");
}

function eventSection(bundle: ExportBundle) {
  const heading = "## イベント・出欠";
  if (bundle.events.length === 0) return `${heading}\n\nなし\n`;
  return [
    heading,
    "",
    ...bundle.events.map((event) => {
      const answers = bundle.attendance.filter((row) => row.eventId === event.id);
      const summary = answers
        .map((row) => {
          const name = bundle.members[row.userId] ?? "不明";
          return `${name}: ${ATTENDANCE_LABELS[row.status]}${row.comment ? ` (${line(row.comment)})` : ""}`;
        })
        .join(" / ");
      return `### ${event.startsAt} ${line(event.title)}${event.location ? ` @ ${line(event.location)}` : ""}\n\n${summary || "回答なし"}\n`;
    }),
  ].join("\n");
}

function messageSection(bundle: ExportBundle) {
  const heading = "## 会話ログ";
  if (bundle.messages.length === 0) return `${heading}\n\nなし\n`;
  const ordered = [...bundle.messages].reverse();
  return [
    heading,
    "",
    ...ordered.map(
      (message) => `- ${message.sentAt.replace("T", " ")} **${line(message.senderName)}**: ${message.body.replace(/\n/g, " / ")}`,
    ),
    "",
  ].join("\n");
}

function minuteSection(bundle: ExportBundle) {
  const heading = "## 議事録";
  if (bundle.minutes.length === 0) return `${heading}\n\nなし\n`;
  return [
    heading,
    "",
    ...bundle.minutes.map(
      (minute) => `### ${minute.heldAt} ${line(minute.title)}\n\n${minute.bodyMarkdown}\n`,
    ),
  ].join("\n");
}

export function buildMarkdown(types: ExportType[], bundle: ExportBundle): string {
  const sections: string[] = [`# oclabo エクスポート\n\n生成日: ${new Date().toISOString().slice(0, 10)}\n`];
  if (types.includes("tasks")) sections.push(taskSection(bundle));
  if (types.includes("decisions")) sections.push(decisionSection(bundle));
  if (types.includes("events")) sections.push(eventSection(bundle));
  if (types.includes("messages")) sections.push(messageSection(bundle));
  if (types.includes("minutes")) sections.push(minuteSection(bundle));
  return sections.join("\n---\n\n");
}
