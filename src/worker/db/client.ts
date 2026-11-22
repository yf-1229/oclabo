import { drizzle } from "drizzle-orm/d1";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "./schema";

/** アプリ全体で使う Drizzle D1 クライアントの型。 */
export type AppDb = DrizzleD1Database<typeof schema>;

export function getDb(db: D1Database) {
  return drizzle(db, { schema });
}
