-- マルチテナント化: organizations / organization_roles / organization_members を追加し、
-- 既定の役職 (facilitator / member) と role_permissions を組織のカスタム役職へ移行する。
-- 既存データは「既定組織」に集約する (コンテンツ側に org_id は持たない v1 方針)。

CREATE TABLE IF NOT EXISTS "organizations" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "invite_code" TEXT NOT NULL UNIQUE,
  "created_by" TEXT NOT NULL REFERENCES "user"("id"),
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS "organization_roles" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "org_id" TEXT NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
  "name" TEXT NOT NULL,
  "permissions" TEXT NOT NULL DEFAULT '[]',
  "position" INTEGER NOT NULL DEFAULT 0,
  "is_admin" INTEGER NOT NULL DEFAULT 0,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "organization_roles_org_name_idx"
  ON "organization_roles" ("org_id", "name");
CREATE INDEX IF NOT EXISTS "organization_roles_org_idx" ON "organization_roles" ("org_id");

-- グループとお知らせは組織に属させる (v1 はグループ単位でテナント分離する)。
ALTER TABLE "groups" ADD COLUMN "org_id" TEXT REFERENCES "organizations"("id") ON DELETE CASCADE;
ALTER TABLE "news" ADD COLUMN "org_id" TEXT REFERENCES "organizations"("id") ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS "groups_org_idx" ON "groups" ("org_id");
CREATE INDEX IF NOT EXISTS "news_org_idx" ON "news" ("org_id");

CREATE TABLE IF NOT EXISTS "organization_members" (
  "org_id" TEXT NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
  "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "role_id" TEXT REFERENCES "organization_roles"("id") ON DELETE SET NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  PRIMARY KEY ("org_id", "user_id")
);

CREATE INDEX IF NOT EXISTS "organization_members_user_idx" ON "organization_members" ("user_id");

-- 既存ユーザーがいる場合だけ既定組織を作る。作成者は最初の owner (いなければ最初のユーザー)。
INSERT INTO "organizations" ("id", "name", "description", "invite_code", "created_by", "created_at", "updated_at")
SELECT
  'org_default',
  '既定組織',
  'マルチテナント化に伴い作成された既定の組織です。',
  -- 推測されにくい初期コード (英数字 10 桁)。管理者はいつでも再発行できる。
  UPPER(SUBSTR(HEX(RANDOMBLOB(6)), 1, 10)),
  COALESCE(
    (SELECT "id" FROM "user" WHERE "role" = 'owner' ORDER BY "created_at" LIMIT 1),
    (SELECT "id" FROM "user" ORDER BY "created_at" LIMIT 1)
  ),
  CAST(strftime('%s', 'now') AS INTEGER),
  CAST(strftime('%s', 'now') AS INTEGER)
WHERE EXISTS (SELECT 1 FROM "user")
  AND NOT EXISTS (SELECT 1 FROM "organizations" WHERE "id" = 'org_default');

-- Admin 役職: 割り当て可能な全権限。role_permissions の facilitator 上書きを反映する。
INSERT INTO "organization_roles" ("id", "org_id", "name", "permissions", "position", "is_admin", "created_at", "updated_at")
SELECT
  'role_default_admin',
  'org_default',
  'Admin',
  (
    SELECT json_group_array("value") FROM (
      SELECT "value" FROM json_each('["task.create","task.edit","task.delete","decision.create","decision.edit","decision.delete","event.create","event.edit","event.delete","event.attend","log.edit","log.delete","file.upload","file.edit","file.delete","goWithMe.search","goWithMe.reindex","goWithMe.label","survey.import","survey.delete","survey.saveAnalysis","export.run","news.create","news.edit","news.delete","group.permission"]')
      WHERE "value" NOT IN (
        SELECT "permission" FROM "role_permissions" WHERE "role" = 'facilitator' AND "allowed" = 0
      )
      UNION
      SELECT "permission" FROM "role_permissions" WHERE "role" = 'facilitator' AND "allowed" = 1
    )
  ),
  0,
  1,
  CAST(strftime('%s', 'now') AS INTEGER),
  CAST(strftime('%s', 'now') AS INTEGER)
WHERE EXISTS (SELECT 1 FROM "organizations" WHERE "id" = 'org_default')
  AND NOT EXISTS (SELECT 1 FROM "organization_roles" WHERE "id" = 'role_default_admin');

-- 「一般」役職: 従来の member 既定権限。role_permissions の member 上書きを反映する。
INSERT INTO "organization_roles" ("id", "org_id", "name", "permissions", "position", "is_admin", "created_at", "updated_at")
SELECT
  'role_default_general',
  'org_default',
  '一般',
  (
    SELECT json_group_array("value") FROM (
      SELECT "value" FROM json_each('["task.create","task.edit","task.delete","decision.create","decision.edit","decision.delete","event.create","event.edit","event.delete","event.attend","log.edit","log.delete","file.upload","file.edit","file.delete","goWithMe.search","survey.import","survey.delete","survey.saveAnalysis"]')
      WHERE "value" NOT IN (
        SELECT "permission" FROM "role_permissions" WHERE "role" = 'member' AND "allowed" = 0
      )
      UNION
      SELECT "permission" FROM "role_permissions" WHERE "role" = 'member' AND "allowed" = 1
    )
  ),
  1,
  0,
  CAST(strftime('%s', 'now') AS INTEGER),
  CAST(strftime('%s', 'now') AS INTEGER)
WHERE EXISTS (SELECT 1 FROM "organizations" WHERE "id" = 'org_default')
  AND NOT EXISTS (SELECT 1 FROM "organization_roles" WHERE "id" = 'role_default_general');

-- 既存のグループとお知らせは既定組織に寄せる (既定組織が無い新規環境では NULL のまま)。
UPDATE "groups" SET "org_id" = 'org_default'
WHERE "org_id" IS NULL
  AND EXISTS (SELECT 1 FROM "organizations" WHERE "id" = 'org_default');

UPDATE "news" SET "org_id" = 'org_default'
WHERE "org_id" IS NULL
  AND EXISTS (SELECT 1 FROM "organizations" WHERE "id" = 'org_default');

-- 既存ユーザーを既定組織のメンバーにする。owner は全組織の特権なので membership を作らない。
-- 共有ゲスト (guest かつ active) はプレビュー専用なので対象外。
INSERT INTO "organization_members" ("org_id", "user_id", "role_id", "status", "created_at", "updated_at")
SELECT
  'org_default',
  "id",
  CASE WHEN "role" = 'facilitator' THEN 'role_default_admin' ELSE 'role_default_general' END,
  CASE
    WHEN "status" = 'suspended' THEN 'suspended'
    WHEN "status" = 'active' THEN 'active'
    ELSE 'pending'
  END,
  CAST(strftime('%s', 'now') AS INTEGER),
  CAST(strftime('%s', 'now') AS INTEGER)
FROM "user"
WHERE "role" IN ('facilitator', 'member')
   OR ("role" = 'guest' AND "status" = 'pending')
ON CONFLICT ("org_id", "user_id") DO NOTHING;

-- 承認済みだったユーザーはアカウント状態も active にそろえる (pending のまま承認済みの残骸を防ぐ)。
UPDATE "user"
SET "status" = 'active'
WHERE "role" IN ('facilitator', 'member')
  AND "status" = 'active'
  AND "email_verified" = 1;

-- 旧 group_members.role = 'facilitator' はグループ段階 manage として引き継ぐ。
INSERT INTO "group_member_levels" ("group_id", "user_id", "level")
SELECT "group_id", "user_id", 'manage' FROM "group_members" WHERE "role" = 'facilitator'
ON CONFLICT ("group_id", "user_id") DO UPDATE SET "level" = 'manage';

-- group_members から role 列を落とす (SQLite は列削除を直接できないため作り直す)。
CREATE TABLE IF NOT EXISTS "group_members_new" (
  "group_id" TEXT NOT NULL REFERENCES "groups"("id") ON DELETE CASCADE,
  "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  PRIMARY KEY ("group_id", "user_id")
);
INSERT INTO "group_members_new" ("group_id", "user_id")
  SELECT "group_id", "user_id" FROM "group_members";
DROP TABLE "group_members";
ALTER TABLE "group_members_new" RENAME TO "group_members";
CREATE INDEX IF NOT EXISTS "group_members_user_idx" ON "group_members" ("user_id");

-- 旧ロールは廃止。owner 以外は guest とし、実効権限は組織の役職から解決する。
UPDATE "user" SET "role" = 'guest' WHERE "role" IN ('facilitator', 'member');

DROP TABLE IF EXISTS "role_permissions";

-- 新規インストール (ユーザーが 1 人もいない) のときは、0011 が用意しただけの空の
-- 既定グループ g1 を片付ける。組織の作成時に「全体」グループが別途作られる。
DELETE FROM "groups"
WHERE "org_id" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "user")
  AND NOT EXISTS (SELECT 1 FROM "tasks" WHERE "group_id" = "groups"."id")
  AND NOT EXISTS (SELECT 1 FROM "decisions" WHERE "group_id" = "groups"."id")
  AND NOT EXISTS (SELECT 1 FROM "events" WHERE "group_id" = "groups"."id")
  AND NOT EXISTS (SELECT 1 FROM "attachments" WHERE "group_id" = "groups"."id")
  AND NOT EXISTS (SELECT 1 FROM "minutes" WHERE "group_id" = "groups"."id")
  AND NOT EXISTS (SELECT 1 FROM "surveys" WHERE "group_id" = "groups"."id");

-- 「全体」グループは組織の全メンバーが使えるように公開扱いにする (従来は全員が参加していた)。
UPDATE "groups" SET "is_public" = 1 WHERE "id" = 'g1' AND "org_id" IS NOT NULL;
