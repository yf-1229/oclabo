-- タスクの依存関係 (task_id が depends_on_task_id を待つ)。表示と警告のみで、
-- 未完了の依存があってもステータス移動は制限しない。
CREATE TABLE IF NOT EXISTS "task_dependencies" (
  "task_id" TEXT NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "depends_on_task_id" TEXT NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "created_at" INTEGER NOT NULL,
  "created_by" TEXT NOT NULL REFERENCES "user"("id"),
  PRIMARY KEY ("task_id", "depends_on_task_id"),
  CHECK ("task_id" <> "depends_on_task_id")
);

CREATE INDEX IF NOT EXISTS "task_dependencies_depends_on_idx"
  ON "task_dependencies" ("depends_on_task_id");
