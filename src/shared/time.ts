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

export function isOverdue(dueDate: string | null, now = nowJst()): boolean {
  return !!dueDate && dueDate < now;
}

/** 日付のみの値には T23:59 を補い、datetime-local の値にする。 */
export function toDateTimeInput(value: string | null): string {
  if (!value) return "";
  return value.length === 10 ? `${value}T23:59` : value.slice(0, 16);
}
