/** 期限日時の表示・比較。JST 固定で扱い、値は "YYYY-MM-DDTHH:mm" 形式。 */

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 現在時刻を JST の "YYYY-MM-DDTHH:mm" で返す。 */
export function nowJst(at = Date.now()): string {
  return new Date(at + JST_OFFSET_MS).toISOString().slice(0, 16);
}

/** "YYYY-MM-DDTHH:mm" を "M/D HH:mm" にする。23:59 は日付だけ。 */
export function formatDue(value: string): string {
  const [date = "", time] = value.split("T");
  const [, month, day] = date.split("-");
  const base = `${Number(month)}/${Number(day)}`;
  return !time || time === "23:59" ? base : `${base} ${time}`;
}

/** "YYYY-MM-DD..." の曜日を JST 基準で "日" 〜 "土" で返す。 */
export function weekdayJst(value: string): string {
  const [year = 0, month = 0, day = 0] = value.slice(0, 10).split("-").map(Number);
  const index = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return ["日", "月", "火", "水", "木", "金", "土"][index] ?? "";
}

/** "YYYY-MM-DDTHH:mm" を "M/D (曜) HH:mm" にする。23:59 は日付だけ。 */
export function formatDueWithWeekday(value: string): string {
  return formatDue(value).replace(/^(\d+\/\d+)/, `$1 (${weekdayJst(value)})`);
}

export function isOverdue(dueDate: string | null, now = nowJst()): boolean {
  return !!dueDate && dueDate < now;
}

/** 日付のみの値には T23:59 を補い、datetime-local の値にする。 */
export function toDateTimeInput(value: string | null): string {
  if (!value) return "";
  return value.length === 10 ? `${value}T23:59` : value.slice(0, 16);
}

/**
 * 今日/明日/今週末/来週の日付を JST の now 基準で作り、時刻は current から引き継ぐ (既定 18:00)。
 * 今週末は直近の土曜 (土曜なら当日)、来週は今日と同じ曜日の翌週。
 */
export function quickDue(
  kind: "today" | "tomorrow" | "weekend" | "nextweek",
  current: string,
  now = nowJst(),
): string {
  const [, time = ""] = current.split("T");
  const [year = 0, month = 0, day = 0] = now.slice(0, 10).split("-").map(Number);
  const at = new Date(Date.UTC(year, month - 1, day));
  const add =
    kind === "today"
      ? 0
      : kind === "tomorrow"
        ? 1
        : kind === "weekend"
          ? (6 - at.getUTCDay() + 7) % 7
          : 7;
  at.setUTCDate(at.getUTCDate() + add);
  return `${at.toISOString().slice(0, 10)}T${time || "18:00"}`;
}
