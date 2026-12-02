import { PRODUCT_NAME } from "../shared/brand";
import type { CalendarItem } from "./calendar";

/**
 * RFC 5545 (iCalendar) の最小限のシリアライザ。
 * Google カレンダーの「URL で追加」は UTC (Z) の時刻だけを理解すれば足りるため、
 * VTIMEZONE は出さず、JST の壁時計を UTC に変換して書き出す (日本は DST なし)。
 */

/** TEXT プロパティのエスケープ。バックスラッシュを最初に処理する。 */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** JST の "YYYY-MM-DDTHH:mm(:ss)(+09:00)" を UTC の "YYYYMMDDTHHmmssZ" にする。 */
export function icsUtcStamp(value: string): string {
  const [date = "", time = ""] = value.slice(0, 16).split("T");
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  // JST の壁時計を UTC として組み立ててから 9 時間戻す
  const at = Date.UTC(year, month - 1, day, hour, minute) - 9 * 60 * 60 * 1000;
  return `${new Date(at).toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
}

/** DATE 値の "YYYY-MM-DD" を "YYYYMMDD" にする。 */
export function icsDate(value: string): string {
  return value.slice(0, 10).replace(/-/g, "");
}

/**
 * 1 論理行を 75 オクテット以下に折り返す (RFC 5545 3.1)。
 * UTF-8 のマルチバイト文字を分割しない。継続行の先頭は 1 スペース。
 */
export function foldIcsLine(line: string): string[] {
  const encoder = new TextEncoder();
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) {
      out.push(current);
      current = ` ${char}`;
      bytes = 1 + size;
    } else {
      current += char;
      bytes += size;
    }
  }
  out.push(current);
  return out;
}

/** oclaboId ("task:<id>" / "event:<id>") からカレンダー側で安定する UID を作る。 */
export function feedUid(oclaboId: string): string {
  const [type = "item", ...rest] = oclaboId.split(":");
  return `oclabo-${type}-${rest.join(":")}@oclabo`;
}

function dtStamp(item: CalendarItem): string {
  // DTSTAMP は更新時刻。ETag を安定させるため、未設定でも現在時刻は使わない。
  const updatedAt = item.updatedAt?.toISOString() ?? "1970-01-01T00:00:00.000Z";
  return `${updatedAt.slice(0, 19).replace(/[-:]/g, "")}Z`;
}

/** フィード全体を CRLF 区切りの ICS 文字列にする。 */
export function renderIcsFeed(
  items: CalendarItem[],
  options: { calendarName?: string } = {},
): string {
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${PRODUCT_NAME}//${PRODUCT_NAME} Calendar Feed//JA`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(options.calendarName ?? PRODUCT_NAME)}`,
  ];
  for (const item of items) {
    const start =
      "date" in item.start
        ? { key: "DTSTART;VALUE=DATE", value: icsDate(item.start.date) }
        : { key: "DTSTART", value: icsUtcStamp(item.start.dateTime) };
    const end =
      "date" in item.end
        ? { key: "DTEND;VALUE=DATE", value: icsDate(item.end.date) }
        : { key: "DTEND", value: icsUtcStamp(item.end.dateTime) };
    const logical = [
      "BEGIN:VEVENT",
      `UID:${feedUid(item.oclaboId)}`,
      `DTSTAMP:${dtStamp(item)}`,
      `${start.key}:${start.value}`,
      `${end.key}:${end.value}`,
      `SUMMARY:${escapeIcsText(item.summary)}`,
      `DESCRIPTION:${escapeIcsText(item.description)}`,
      ...(item.location ? [`LOCATION:${escapeIcsText(item.location)}`] : []),
      "END:VEVENT",
    ];
    for (const line of logical) lines.push(...foldIcsLine(line));
  }
  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}
