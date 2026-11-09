CREATE TABLE IF NOT EXISTS "surveys" (
  "id" TEXT PRIMARY KEY,
  "title" TEXT NOT NULL,
  "file_name" TEXT NOT NULL,
  "row_count" INTEGER NOT NULL,
  "columns" TEXT NOT NULL DEFAULT '[]',
  "r2_key" TEXT NOT NULL,
  "group_id" TEXT,
  "created_by" TEXT NOT NULL REFERENCES "user"("id"),
  "created_at" INTEGER NOT NULL,
  "deleted_at" INTEGER
);

CREATE INDEX IF NOT EXISTS "surveys_group_idx" ON "surveys" ("group_id");
