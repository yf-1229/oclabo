/** 期限日時の表示・比較。JST 固定で扱い、値は "YYYY-MM-DDTHH:mm" 形式。 */

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 現在時刻を JST の "YYYY-MM-DDTHH:mm" で返す。 */
export function nowJst(at = Date.now()): string {
  return new Date(at + JST_OFFSET_MS).toISOString().slice(0, 16);
}

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"] as const;

/** "YYYY-MM-DD" の曜日。JST 固定なので UTC で計算して良い。 */
export function weekdayJst(date: string): string {
  const [year = 0, month = 0, day = 0] = date.split("-").map(Number);
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()] ?? "";
}

/** "YYYY-MM-DDTHH:mm" を "M/D (曜) HH:mm" にする。時刻なし・23:59 は日付だけ。 */
export function formatDue(value: string): string {
  const [date = "", time] = value.split("T");
  const [, month, day] = date.split("-");
  const base = `${Number(month)}/${Number(day)} (${weekdayJst(date)})`;
  return !time || time === "23:59" ? base : `${base} ${time}`;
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
 * 今日/明日/今週末/来週の日程を JST の now 基準で作る。時刻は別指定なので日付のみ。
 * 今週末は直近の土曜 (土曜なら当日)、来週は直近の月曜 (月曜なら翌週)。
 */
export function quickDue(
  kind: "today" | "tomorrow" | "weekend" | "nextweek",
  now = nowJst(),
): string {
  const [year = 0, month = 0, day = 0] = now.slice(0, 10).split("-").map(Number);
  const at = new Date(Date.UTC(year, month - 1, day));
  const add =
    kind === "today"
      ? 0
      : kind === "tomorrow"
        ? 1
        : kind === "weekend"
          ? (6 - at.getUTCDay() + 7) % 7
          : ((1 - at.getUTCDay() + 7) % 7) || 7;
  at.setUTCDate(at.getUTCDate() + add);
  return at.toISOString().slice(0, 10);
}

/** 期限の値から日付部分を取り出す。 */
export function dueDatePart(value: string): string {
  return value.slice(0, 10);
}

/** 期限の値から時刻部分を取り出す。時刻なしは空文字。 */
export function dueTimePart(value: string): string {
  return value.length > 10 ? value.slice(11, 16) : "";
}

/** 日付と時刻を期限の値に組み立てる。時刻が空なら日付のみ。 */
export function joinDue(date: string, time: string): string {
  if (!date) return "";
  return time ? `${date}T${time}` : date;
}
