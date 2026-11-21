/** 横断検索の共有型と表示用ヘルパー。 */

export const SEARCH_TYPES = [
  "task",
  "decision",
  "event",
  "minute",
  "attachment",
  "survey",
  "news",
  "comment",
] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export const SEARCH_TYPE_LABELS: Record<SearchType, string> = {
  task: "タスク",
  decision: "決定事項",
  event: "イベント",
  minute: "議事録",
  attachment: "ファイル",
  survey: "アンケート",
  news: "お知らせ",
  comment: "コメント",
};

export type SearchResult = {
  type: SearchType;
  id: string;
  title: string;
  snippet: string;
  groupId: string | null;
  groupName: string | null;
  /** 画面遷移先。コメントは対象の画面。 */
  url: string;
  updatedAt: string | null;
};

/** 検索語の前後を切り出して、結果一覧で読める長さにする。 */
export function snippetAround(text: string, query: string, max = 100): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return "";
  if (normalized.length <= max) return normalized;

  const index = normalized.toLowerCase().indexOf(query.toLowerCase());
  if (index < 0) return `${normalized.slice(0, max - 1)}…`;

  const room = Math.max(10, max - query.length);
  const start = Math.max(0, index - Math.floor(room / 2));
  const end = Math.min(normalized.length, start + max);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < normalized.length ? "…" : "";
  return `${prefix}${normalized.slice(start, end)}${suffix}`;
}

/** 検索結果から各画面へのリンク。GroupView がクエリを解釈する。 */
export function searchHref(type: SearchType, id: string, groupId: string | null): string {
  if (!groupId) return "/home";
  const base = `/groups/${encodeURIComponent(groupId)}`;
  switch (type) {
    case "task":
      return `${base}?task=${encodeURIComponent(id)}`;
    case "decision":
      return `${base}?tab=decisions`;
    case "event":
      return `${base}?tab=events`;
    case "minute":
      return `${base}?tab=logs`;
    case "attachment":
      return `${base}?file=${encodeURIComponent(id)}`;
    case "survey":
      return `${base}?survey=${encodeURIComponent(id)}`;
    case "comment":
    case "news":
      return groupId ? base : "/home";
  }
}
