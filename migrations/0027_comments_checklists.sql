-- コメント (対象を問わない汎用スレッド) とタスクのチェックリスト。
CREATE TABLE IF NOT EXISTS "comments" (
  "id" TEXT PRIMARY KEY,
  "target_type" TEXT NOT NULL,
  "target_id" TEXT NOT NULL,
  "group_id" TEXT,
  "body" TEXT NOT NULL,
  "mentions" TEXT NOT NULL DEFAULT '[]',
  "created_by" TEXT NOT NULL REFERENCES "user"("id"),
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "deleted_at" INTEGER
);

CREATE INDEX IF NOT EXISTS "comments_target_idx"
  ON "comments" ("target_type", "target_id", "created_at");
CREATE INDEX IF NOT EXISTS "comments_group_idx" ON "comments" ("group_id");

CREATE TABLE IF NOT EXISTS "comment_reactions" (
  "comment_id" TEXT NOT NULL REFERENCES "comments"("id") ON DELETE CASCADE,
  "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "emoji" TEXT NOT NULL,
  PRIMARY KEY ("comment_id", "user_id", "emoji")
);

CREATE TABLE IF NOT EXISTS "task_checklist_items" (
  "id" TEXT PRIMARY KEY,
  "task_id" TEXT NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "text" TEXT NOT NULL,
  "done" INTEGER NOT NULL DEFAULT 0,
  "position" REAL NOT NULL DEFAULT 0,
  "created_at" INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS "task_checklist_task_idx"
  ON "task_checklist_items" ("task_id", "position");
