CREATE TABLE IF NOT EXISTS "survey_feedback" (
  "id" TEXT PRIMARY KEY,
  "survey_id" TEXT NOT NULL REFERENCES "surveys"("id"),
  "column_name" TEXT NOT NULL,
  "card_key" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "reason" TEXT,
  "created_by" TEXT NOT NULL REFERENCES "user"("id"),
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL
);

-- 同一カードへの上書き (1ユーザー1カード1件)。最新の確認/却下が正。
CREATE UNIQUE INDEX IF NOT EXISTS "survey_feedback_unique"
  ON "survey_feedback" ("survey_id", "column_name", "card_key", "created_by");
