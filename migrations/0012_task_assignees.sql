CREATE TABLE IF NOT EXISTS "task_assignees" (
  "task_id" TEXT NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  PRIMARY KEY ("task_id", "user_id")
);

CREATE INDEX IF NOT EXISTS "task_assignees_user_idx" ON "task_assignees" ("user_id");

INSERT INTO "task_assignees" ("task_id", "user_id")
  SELECT "id", "assignee_id" FROM "tasks" WHERE "assignee_id" IS NOT NULL
  ON CONFLICT DO NOTHING;

UPDATE "tasks" SET "due_date" = "due_date" || 'T23:59'
  WHERE "due_date" IS NOT NULL AND length("due_date") = 10;
