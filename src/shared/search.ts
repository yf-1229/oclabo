/**
 * 検索語から LIKE パターンを作る純粋関数。
 *
 * D1 (SQLite) は LIKE のパターンが 50 バイトを超えるとエラーになるため、
 * ワイルドカード (`%`, `_`) とエスケープ文字 (`\`) を無効化したうえで
 * バイト数に収まる範囲だけを使う。呼び出し側は `ESCAPE '\'` を付けて使うこと。
 */

/** D1 が受け付ける LIKE パターンの上限 (バイト)。 */
export const MAX_LIKE_PATTERN_BYTES = 50;

/** 検索語を `%...%` の LIKE パターンにする。`%` / `_` / `\` は文字として扱う。 */
export function likePattern(term: string): string {
  const encoder = new TextEncoder();
  let escaped = "";
  for (const char of term) {
    const piece = char === "\\" || char === "%" || char === "_" ? `\\${char}` : char;
    if (encoder.encode(`%${escaped}${piece}%`).length > MAX_LIKE_PATTERN_BYTES) break;
    escaped += piece;
  }
  return `%${escaped}%`;
}
