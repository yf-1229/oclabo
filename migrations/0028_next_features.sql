-- 次期機能: 繰り返しタスク、テンプレート、自動化、保存ビュー、メールダイジェスト。

-- 繰り返しタスク。完了時に次回を作る。series_id は生成された回だけ入り、
-- (series_id, due_date) の一意制約で二重生成を防ぐ。
ALTER TABLE tasks ADD COLUMN recurrence TEXT NOT NULL DEFAULT 'none';
ALTER TABLE tasks ADD COLUMN recurrence_until TEXT;
ALTER TABLE tasks ADD COLUMN recurrence_series_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "tasks_recurrence_unique"
  ON "tasks" ("recurrence_series_id", "due_date")
  WHERE "recurrence_series_id" IS NOT NULL AND "due_date" IS NOT NULL;

-- メールダイジェストの購読設定。
ALTER TABLE user ADD COLUMN digest_frequency TEXT NOT NULL DEFAULT 'off';
ALTER TABLE user ADD COLUMN digest_last_sent_at INTEGER;

CREATE TABLE IF NOT EXISTS "templates" (
  "id" TEXT PRIMARY KEY,
  "group_id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "payload" TEXT NOT NULL DEFAULT '{}',
  "created_by" TEXT NOT NULL REFERENCES "user"("id"),
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "deleted_at" INTEGER
);

CREATE INDEX IF NOT EXISTS "templates_group_idx" ON "templates" ("group_id", "kind");

CREATE TABLE IF NOT EXISTS "automation_rules" (
  "id" TEXT PRIMARY KEY,
  "group_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "enabled" INTEGER NOT NULL DEFAULT 1,
  "trigger_type" TEXT NOT NULL,
  "trigger_config" TEXT NOT NULL DEFAULT '{}',
  "actions" TEXT NOT NULL DEFAULT '[]',
  "created_by" TEXT NOT NULL REFERENCES "user"("id"),
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "deleted_at" INTEGER
);

CREATE INDEX IF NOT EXISTS "automation_rules_group_idx"
  ON "automation_rules" ("group_id", "enabled");

CREATE TABLE IF NOT EXISTS "saved_views" (
  "id" TEXT PRIMARY KEY,
  "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "group_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "config" TEXT NOT NULL DEFAULT '{}',
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "saved_views_unique"
  ON "saved_views" ("user_id", "group_id", "name");
