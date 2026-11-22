export const DIGEST_FREQUENCIES = ["off", "daily", "weekly"] as const;
export type DigestFrequency = (typeof DIGEST_FREQUENCIES)[number];

export const DIGEST_LABELS: Record<DigestFrequency, string> = {
  off: "受け取らない",
  daily: "毎日 (朝9時)",
  weekly: "毎週月曜 (朝9時)",
};

export type DigestFrequencyValue = DigestFrequency;

/** daily は毎回、weekly は月曜 (UTC 0:00 = JST 9:00) に送る。 */
export function shouldSendDigest(frequency: DigestFrequency, at = new Date()): boolean {
  if (frequency === "daily") return true;
  if (frequency === "weekly") return at.getUTCDay() === 1;
  return false;
}

export type DigestTask = {
  id: string;
  title: string;
  dueDate: string | null;
  groupName: string | null;
};

export type DigestEvent = {
  id: string;
  title: string;
  startsAt: string;
  groupName: string | null;
  answered: boolean;
};

export type DigestDecision = {
  id: string;
  title: string;
  decidedAt: string;
  groupName: string | null;
};

export type DigestContent = {
  tasks: DigestTask[];
  events: DigestEvent[];
  decisions: DigestDecision[];
};

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char,
  );
}

function dueLabel(value: string | null): string {
  if (!value) return "期限なし";
  const [date = "", time] = value.split("T");
  const [, month, day] = date.split("-");
  return time && time !== "23:59" ? `${Number(month)}/${Number(day)} ${time}` : `${Number(month)}/${Number(day)}`;
}

function eventLabel(value: string): string {
  const date = value.slice(0, 10);
  const time = value.slice(11, 16);
  const [, month, day] = date.split("-");
  return `${Number(month)}/${Number(day)} ${time}`;
}

export function renderDigest(
  content: DigestContent,
  now = new Date(),
): { subject: string; text: string; html: string } {
  const dateLabel = `${now.getUTCMonth() + 1}/${now.getUTCDate()}`;
  const subject = `[oclabo] 今週のサマリー (${dateLabel})`;
  const lines: string[] = [];
  const html: string[] = [];

  if (content.tasks.length > 0) {
    lines.push("期限が近いタスク");
    html.push("<h2>期限が近いタスク</h2><ul>");
    for (const task of content.tasks) {
      const suffix = task.groupName ? ` (${task.groupName})` : "";
      lines.push(`- ${dueLabel(task.dueDate)} ${task.title}${suffix}`);
      html.push(
        `<li><strong>${escapeHtml(dueLabel(task.dueDate))}</strong> ${escapeHtml(task.title)}${escapeHtml(suffix)}</li>`,
      );
    }
    html.push("</ul>");
    lines.push("");
  }

  if (content.events.length > 0) {
    lines.push("今週のイベント");
    html.push("<h2>今週のイベント</h2><ul>");
    for (const event of content.events) {
      const suffix = `${event.answered ? "" : " (出欠未回答)"}${event.groupName ? ` (${event.groupName})` : ""}`;
      lines.push(`- ${eventLabel(event.startsAt)} ${event.title}${suffix}`);
      html.push(
        `<li><strong>${escapeHtml(eventLabel(event.startsAt))}</strong> ${escapeHtml(event.title)}${escapeHtml(suffix)}</li>`,
      );
    }
    html.push("</ul>");
    lines.push("");
  }

  if (content.decisions.length > 0) {
    lines.push("新しい決定事項");
    html.push("<h2>新しい決定事項</h2><ul>");
    for (const decision of content.decisions) {
      const suffix = decision.groupName ? ` (${decision.groupName})` : "";
      lines.push(`- ${decision.decidedAt} ${decision.title}${suffix}`);
      html.push(
        `<li>${escapeHtml(decision.decidedAt)} ${escapeHtml(decision.title)}${escapeHtml(suffix)}</li>`,
      );
    }
    html.push("</ul>");
    lines.push("");
  }

  if (lines.length === 0) {
    lines.push("今週の更新はありません。");
    html.push("<p>今週の更新はありません。</p>");
  }

  lines.push("", "oclabo を開く: /home");
  html.push(
    '<p><a href="/home">oclabo を開く</a></p>',
    '<p style="color:#737373;font-size:12px">このメールは oclabo のマイ設定から配信を停止できます。</p>',
  );

  return {
    subject,
    text: lines.join("\n"),
    html: `<div style="font-family:system-ui,sans-serif;line-height:1.7">${html.join("")}</div>`,
  };
}
