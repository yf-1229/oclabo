-- group_member_levels.level のデフォルトを manage から edit に変更。
-- SQLite は列の DEFAULT を直接変更できないためテーブルを作り直す。
CREATE TABLE IF NOT EXISTS "group_member_levels_new" (
  "group_id" TEXT NOT NULL REFERENCES "groups"("id") ON DELETE CASCADE,
  "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "level" TEXT NOT NULL DEFAULT 'edit',
  PRIMARY KEY ("group_id", "user_id")
);
INSERT INTO "group_member_levels_new" ("group_id", "user_id", "level")
  SELECT "group_id", "user_id", "level" FROM "group_member_levels";
DROP TABLE "group_member_levels";
ALTER TABLE "group_member_levels_new" RENAME TO "group_member_levels";
