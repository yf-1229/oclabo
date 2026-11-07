export type ParsedLineMessage = {
  sentAt: string;
  senderName: string;
  body: string;
};

const DATE_LINE =
  /^(?:(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})|(\d{4})年(\d{1,2})月(\d{1,2})日)\s*(?:\([^)]*\))?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s+(.+)$/;

const pad = (value: string | number) => String(value).padStart(2, "0");

/**
 * Best-effort parser for LINE "トーク履歴を送信" text exports.
 * Unrecognised lines are appended to the previous message so no content is lost.
 */
export function parseLineHistory(text: string): ParsedLineMessage[] {
  const messages: ParsedLineMessage[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");

  for (const line of lines) {
    if (!line.trim()) continue;
    if (/^\[LINE\]/i.test(line) || /^トーク履歴/.test(line)) continue;

    const match = DATE_LINE.exec(line);
    if (!match) {
      const previous = messages[messages.length - 1];
      if (previous) previous.body = previous.body ? `${previous.body}\n${line}` : line;
      continue;
    }

    const year = match[1] ?? match[4]!;
    const month = match[2] ?? match[5]!;
    const day = match[3] ?? match[6]!;
    const hour = match[7]!;
    const minute = match[8]!;
    const second = match[9] ?? "00";
    const senderName = match[10]!.trim();

    const y = Number(year);
    const m = Number(month);
    const d = Number(day);
    const probe = new Date(Date.UTC(y, m - 1, d));
    if (
      probe.getUTCFullYear() !== y ||
      probe.getUTCMonth() !== m - 1 ||
      probe.getUTCDate() !== d
    ) {
      continue;
    }

    messages.push({
      sentAt: `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:${pad(second)}`,
      senderName,
      body: "",
    });
  }

  return messages.filter((message) => message.body.trim().length > 0);
}
