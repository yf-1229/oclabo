-- グループなしの行を既定グループ g1 に寄せる。g1 が削除済みでも移行先を用意する。
INSERT INTO "groups" ("id","name","description","position","created_at","updated_at")
VALUES ('g1','全体','最初のグループ',0, CAST(strftime('%s','now') AS INTEGER)*1000, CAST(strftime('%s','now') AS INTEGER)*1000)
ON CONFLICT ("id") DO NOTHING;
UPDATE "tasks" SET "group_id" = 'g1' WHERE "group_id" IS NULL;
UPDATE "decisions" SET "group_id" = 'g1' WHERE "group_id" IS NULL;
UPDATE "events" SET "group_id" = 'g1' WHERE "group_id" IS NULL;
UPDATE "attachments" SET "group_id" = 'g1' WHERE "group_id" IS NULL;
UPDATE "messages" SET "group_id" = 'g1' WHERE "group_id" IS NULL;
UPDATE "minutes" SET "group_id" = 'g1' WHERE "group_id" IS NULL;
UPDATE "file_chunks"
SET "group_id" = COALESCE(
  (SELECT "group_id" FROM "attachments" WHERE "attachments"."id" = "file_chunks"."file_id"),
  'g1'
)
WHERE "group_id" IS NULL;

CREATE TABLE IF NOT EXISTS "role_permissions" (
  "role" TEXT NOT NULL,
  "permission" TEXT NOT NULL,
  "allowed" INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY ("role", "permission")
);

CREATE TABLE IF NOT EXISTS "group_member_levels" (
  "group_id" TEXT NOT NULL REFERENCES "groups"("id") ON DELETE CASCADE,
  "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "level" TEXT NOT NULL DEFAULT 'manage',
  PRIMARY KEY ("group_id", "user_id")
);
