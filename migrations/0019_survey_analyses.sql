CREATE TABLE IF NOT EXISTS "survey_analyses" (
  "id" TEXT PRIMARY KEY,
  "survey_id" TEXT NOT NULL REFERENCES "surveys"("id"),
  "title" TEXT NOT NULL,
  "memo" TEXT NOT NULL DEFAULT '',
  "filters" TEXT NOT NULL DEFAULT '[]',
  "labels" TEXT NOT NULL DEFAULT '[]',
  "created_by" TEXT NOT NULL REFERENCES "user"("id"),
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS "survey_analyses_survey_idx" ON "survey_analyses" ("survey_id");
