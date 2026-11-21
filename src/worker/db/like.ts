import { sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { likePattern } from "../../shared/search";

/**
 * 検索語による LIKE 条件。`%` / `_` を文字として扱い、D1 の 50 バイト制限に収める。
 * 空文字は全件一致になるため、呼び出し側で空のときは条件を足さないこと。
 */
export function likeColumn(column: SQLWrapper, term: string): SQL {
  return sql`${column} LIKE ${likePattern(term)} ESCAPE '\\'`;
}
