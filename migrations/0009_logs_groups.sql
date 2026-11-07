ALTER TABLE "messages" ADD COLUMN "group_id" TEXT;
ALTER TABLE "minutes" ADD COLUMN "group_id" TEXT;

-- 既存のログは既定グループ (0008 で作成) に寄せる。
UPDATE "messages" SET "group_id" = 'g1' WHERE "group_id" IS NULL;
UPDATE "minutes" SET "group_id" = 'g1' WHERE "group_id" IS NULL;

CREATE INDEX IF NOT EXISTS "messages_group_idx" ON "messages" ("group_id");
CREATE INDEX IF NOT EXISTS "minutes_group_idx" ON "minutes" ("group_id");
