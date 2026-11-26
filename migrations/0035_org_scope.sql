-- 複数組織アクセス (issue #23)。
--
-- 1. アクティブ組織をサーバー側 (session.active_org_id) に持つ。クライアントの
--    Org ヘッダ/クエリは使わない。未設定のセッションは従来どおり active の最古。
-- 2. groups とコンテンツに org_id を足し、切替時に別組織のデータが見えないようにする。
--    既存行は既定組織 (org-default) へバックフィルする。
--
-- コンテンツは v1 でも group_id で可視性を決めるが、group_id が NULL の旧行と
-- 「Admin は全グループを見る」経路があるため、行そのものに org_id を持たせる。

ALTER TABLE "session" ADD COLUMN "active_org_id" TEXT;

ALTER TABLE "groups" ADD COLUMN "org_id" TEXT NOT NULL DEFAULT 'org-default';
CREATE INDEX IF NOT EXISTS "groups_org_idx" ON "groups" ("org_id", "position");

ALTER TABLE "tasks" ADD COLUMN "org_id" TEXT NOT NULL DEFAULT 'org-default';
ALTER TABLE "decisions" ADD COLUMN "org_id" TEXT NOT NULL DEFAULT 'org-default';
ALTER TABLE "events" ADD COLUMN "org_id" TEXT NOT NULL DEFAULT 'org-default';
ALTER TABLE "minutes" ADD COLUMN "org_id" TEXT NOT NULL DEFAULT 'org-default';
ALTER TABLE "attachments" ADD COLUMN "org_id" TEXT NOT NULL DEFAULT 'org-default';
ALTER TABLE "file_chunks" ADD COLUMN "org_id" TEXT NOT NULL DEFAULT 'org-default';
ALTER TABLE "news" ADD COLUMN "org_id" TEXT NOT NULL DEFAULT 'org-default';
ALTER TABLE "surveys" ADD COLUMN "org_id" TEXT NOT NULL DEFAULT 'org-default';
ALTER TABLE "comments" ADD COLUMN "org_id" TEXT NOT NULL DEFAULT 'org-default';

CREATE INDEX IF NOT EXISTS "tasks_org_idx" ON "tasks" ("org_id", "group_id");
CREATE INDEX IF NOT EXISTS "decisions_org_idx" ON "decisions" ("org_id", "group_id");
CREATE INDEX IF NOT EXISTS "events_org_idx" ON "events" ("org_id", "group_id");
CREATE INDEX IF NOT EXISTS "minutes_org_idx" ON "minutes" ("org_id", "group_id");
CREATE INDEX IF NOT EXISTS "attachments_org_idx" ON "attachments" ("org_id", "group_id");
CREATE INDEX IF NOT EXISTS "file_chunks_org_idx" ON "file_chunks" ("org_id");
CREATE INDEX IF NOT EXISTS "news_org_idx" ON "news" ("org_id", "created_at");
CREATE INDEX IF NOT EXISTS "surveys_org_idx" ON "surveys" ("org_id", "group_id");
CREATE INDEX IF NOT EXISTS "comments_org_idx" ON "comments" ("org_id", "group_id");

-- 既存のグループは既定組織に属する (0033 の前提と同じ)。
-- コンテンツは所属グループの組織へ寄せる。group_id が NULL の旧行は既定組織のまま。
UPDATE "tasks" SET "org_id" = (SELECT "g"."org_id" FROM "groups" "g" WHERE "g"."id" = "tasks"."group_id")
  WHERE "group_id" IS NOT NULL;
UPDATE "decisions" SET "org_id" = (SELECT "g"."org_id" FROM "groups" "g" WHERE "g"."id" = "decisions"."group_id")
  WHERE "group_id" IS NOT NULL;
UPDATE "events" SET "org_id" = (SELECT "g"."org_id" FROM "groups" "g" WHERE "g"."id" = "events"."group_id")
  WHERE "group_id" IS NOT NULL;
UPDATE "minutes" SET "org_id" = (SELECT "g"."org_id" FROM "groups" "g" WHERE "g"."id" = "minutes"."group_id")
  WHERE "group_id" IS NOT NULL;
UPDATE "attachments" SET "org_id" = (SELECT "g"."org_id" FROM "groups" "g" WHERE "g"."id" = "attachments"."group_id")
  WHERE "group_id" IS NOT NULL;
UPDATE "surveys" SET "org_id" = (SELECT "g"."org_id" FROM "groups" "g" WHERE "g"."id" = "surveys"."group_id")
  WHERE "group_id" IS NOT NULL;
UPDATE "comments" SET "org_id" = (SELECT "g"."org_id" FROM "groups" "g" WHERE "g"."id" = "comments"."group_id")
  WHERE "group_id" IS NOT NULL;
UPDATE "file_chunks" SET "org_id" = (SELECT "a"."org_id" FROM "attachments" "a" WHERE "a"."id" = "file_chunks"."file_id")
  WHERE EXISTS (SELECT 1 FROM "attachments" "a" WHERE "a"."id" = "file_chunks"."file_id");
