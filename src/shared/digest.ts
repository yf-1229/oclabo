import { PRODUCT_NAME } from "./brand";
import { translate, type Locale } from "./i18n";

export const DIGEST_FREQUENCIES = ["off", "daily", "weekly"] as const;
export type DigestFrequency = (typeof DIGEST_FREQUENCIES)[number];

export const DIGEST_LABELS: Record<DigestFrequency, string> = {
  off: "受け取らない",
  daily: "毎日",
  weekly: "毎週",
};

/** 0=日曜 … 6=土曜 (JST)。 */
export const DIGEST_WEEKDAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"] as const;

export const DIGEST_DEFAULT_HOUR = 9;
export const DIGEST_DEFAULT_WEEKDAY = 1;

export type DigestFrequencyValue = DigestFrequency;

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** JST の時刻 (0-23) と曜日 (0=日曜)。サマータイムは考慮しない。 */
export function digestSchedule(at: Date): { hour: number; weekday: number } {
  const shifted = new Date(at.getTime() + JST_OFFSET_MS);
  return { hour: shifted.getUTCHours(), weekday: shifted.getUTCDay() };
}

/** daily は時刻一致、weekly は時刻と曜日が一致するときだけ送る。 */
export function shouldSendDigest(
  frequency: DigestFrequency,
  at = new Date(),
  hour = DIGEST_DEFAULT_HOUR,
  weekday = DIGEST_DEFAULT_WEEKDAY,
): boolean {
  if (frequency === "off") return false;
  const schedule = digestSchedule(at);
  if (schedule.hour !== hour) return false;
  return frequency === "daily" || schedule.weekday === weekday;
}

/** 送信済みなら true。daily は 20 時間、weekly は 6 日を下限にする。 */
export function digestAlreadySent(
  frequency: DigestFrequency,
  lastSentAt: Date | null,
  now: Date,
): boolean {
  if (!lastSentAt) return false;
  const gap = now.getTime() - lastSentAt.getTime();
  if (frequency === "weekly") return gap < 6 * 24 * 60 * 60 * 1000;
  return gap < 20 * 60 * 60 * 1000;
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

function formatDigestDate(locale: Locale, isoDate: string, time?: string): string {
  const date = new Date(`${isoDate.slice(0, 10)}T${time ?? "00:00"}:00Z`);
  const tag = locale === "ja" ? "ja-JP" : "en-US";
  return new Intl.DateTimeFormat(
    tag,
    time
      ? { hour: "2-digit", minute: "2-digit", hour12: locale !== "ja", timeZone: "UTC" }
      : { month: locale === "ja" ? "numeric" : "short", day: "numeric", timeZone: "UTC" },
  ).format(date);
}

function dueLabel(locale: Locale, value: string | null): string {
  if (!value) return translate(locale, "digest.noDue");
  const [date = "", time] = value.split("T");
  return time && time !== "23:59"
    ? `${formatDigestDate(locale, date)} ${formatDigestDate(locale, date, time)}`
    : formatDigestDate(locale, date);
}

export function renderDigest(
  content: DigestContent,
  now = new Date(),
  locale: Locale = "ja",
): { subject: string; text: string; html: string } {
  const dateLabel = formatDigestDate(locale, now.toISOString().slice(0, 10));
  const subject = translate(locale, "digest.subject", { product: PRODUCT_NAME, date: dateLabel });
  const lines: string[] = [];
  const html: string[] = [];

  if (content.tasks.length > 0) {
    const heading = translate(locale, "digest.tasks");
    lines.push(heading);
    html.push(`<h2>${heading}</h2><ul>`);
    for (const task of content.tasks) {
      const label = dueLabel(locale, task.dueDate);
      const suffix = task.groupName ? ` (${task.groupName})` : "";
      lines.push(`- ${label} ${task.title}${suffix}`);
      html.push(
        `<li><strong>${escapeHtml(label)}</strong> ${escapeHtml(task.title)}${escapeHtml(suffix)}</li>`,
      );
    }
    html.push("</ul>");
    lines.push("");
  }

  if (content.events.length > 0) {
    const heading = translate(locale, "digest.events");
    lines.push(heading);
    html.push(`<h2>${heading}</h2><ul>`);
    for (const event of content.events) {
      const label = `${formatDigestDate(locale, event.startsAt)} ${formatDigestDate(
        locale,
        event.startsAt,
        event.startsAt.slice(11, 16),
      )}`;
      const unanswered = event.answered ? "" : ` (${translate(locale, "digest.unanswered")})`;
      const suffix = `${unanswered}${event.groupName ? ` (${event.groupName})` : ""}`;
      lines.push(`- ${label} ${event.title}${suffix}`);
      html.push(
        `<li><strong>${escapeHtml(label)}</strong> ${escapeHtml(event.title)}${escapeHtml(suffix)}</li>`,
      );
    }
    html.push("</ul>");
    lines.push("");
  }

  if (content.decisions.length > 0) {
    const heading = translate(locale, "digest.decisions");
    lines.push(heading);
    html.push(`<h2>${heading}</h2><ul>`);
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
    const empty = translate(locale, "digest.empty");
    lines.push(empty);
    html.push(`<p>${empty}</p>`);
  }

  const open = translate(locale, "digest.open", { product: PRODUCT_NAME });
  lines.push("", `${open}: /home`);
  html.push(
    `<p><a href="/home">${open}</a></p>`,
    `<p style="color:#737373;font-size:12px">${translate(locale, "digest.stop", { product: PRODUCT_NAME })}</p>`,
  );

  return {
    subject,
    text: lines.join("\n"),
    html: `<div style="font-family:system-ui,sans-serif;line-height:1.7">${html.join("")}</div>`,
  };
}
