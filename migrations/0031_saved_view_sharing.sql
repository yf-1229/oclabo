-- チーム共有の保存ビュー。
-- SQLite は既存の一意制約を変更できないため、テーブルを作り直す。
-- 既存の個人ビューは shared = 0 / created_by = user_id としてそのまま残す。

CREATE TABLE "saved_views_new" (
  "id" TEXT PRIMARY KEY,
  "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "group_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "config" TEXT NOT NULL DEFAULT '{}',
  "shared" INTEGER NOT NULL DEFAULT 0,
  "created_by" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL
);

INSERT INTO "saved_views_new"
  ("id", "user_id", "group_id", "name", "config", "shared", "created_by", "created_at", "updated_at")
SELECT "id", "user_id", "group_id", "name", "config", 0, "user_id", "created_at", "updated_at"
FROM "saved_views";

DROP TABLE "saved_views";
ALTER TABLE "saved_views_new" RENAME TO "saved_views";

CREATE UNIQUE INDEX IF NOT EXISTS "saved_views_personal_unique"
  ON "saved_views" ("user_id", "group_id", "name") WHERE "shared" = 0;
CREATE UNIQUE INDEX IF NOT EXISTS "saved_views_shared_unique"
  ON "saved_views" ("group_id", "name") WHERE "shared" = 1;
CREATE INDEX IF NOT EXISTS "saved_views_group_idx" ON "saved_views" ("group_id");
