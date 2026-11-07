-- TODO-01: groups, news, email auth, labels, group scoping

ALTER TABLE "tasks" ADD COLUMN "group_id" TEXT;
ALTER TABLE "tasks" ADD COLUMN "labels" TEXT NOT NULL DEFAULT '[]';

ALTER TABLE "decisions" ADD COLUMN "group_id" TEXT;
ALTER TABLE "decisions" ADD COLUMN "labels" TEXT NOT NULL DEFAULT '[]';

ALTER TABLE "events" ADD COLUMN "group_id" TEXT;
ALTER TABLE "events" ADD COLUMN "labels" TEXT NOT NULL DEFAULT '[]';

ALTER TABLE "attachments" ADD COLUMN "group_id" TEXT;

CREATE TABLE IF NOT EXISTS "groups" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "position" INTEGER NOT NULL DEFAULT 0,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS "group_members" (
  "group_id" TEXT NOT NULL REFERENCES "groups"("id") ON DELETE CASCADE,
  "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "role" TEXT NOT NULL DEFAULT 'member',
  PRIMARY KEY ("group_id", "user_id")
);

CREATE TABLE IF NOT EXISTS "news" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL DEFAULT '',
  "created_by" TEXT NOT NULL REFERENCES "user"("id"),
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "deleted_at" INTEGER
);

CREATE INDEX IF NOT EXISTS "tasks_group_idx" ON "tasks" ("group_id");
CREATE INDEX IF NOT EXISTS "decisions_group_idx" ON "decisions" ("group_id");
CREATE INDEX IF NOT EXISTS "events_group_idx" ON "events" ("group_id");
CREATE INDEX IF NOT EXISTS "attachments_group_idx" ON "attachments" ("group_id");
CREATE INDEX IF NOT EXISTS "group_members_user_idx" ON "group_members" ("user_id");
CREATE INDEX IF NOT EXISTS "news_created_idx" ON "news" ("created_at");

INSERT INTO "groups" ("id", "name", "description", "position", "created_at", "updated_at")
VALUES ('g1', '全体', '最初のグループ', 0, CAST(strftime('%s', 'now') AS INTEGER) * 1000, CAST(strftime('%s', 'now') AS INTEGER) * 1000)
ON CONFLICT ("id") DO NOTHING;
