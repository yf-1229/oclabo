-- マルチテナント化 + Admin / カスタム役職 (account_plan M-A)。
--
-- 1. 組織・組織メンバー・組織役職を作る
-- 2. 既存の全ユーザーを既定組織へ移す (facilitator -> Admin, member -> 一般)
-- 3. role_permissions の上書きを「一般」役職の権限へ畳み込む
-- 4. user.role を owner / guest に縮小し、group_members.role を廃止する
--
-- v1 はコンテンツに org_id を持たないため、既定組織が移行前の全データを表す。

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

CREATE INDEX IF NOT EXISTS "organization_roles_org_idx"
  ON "organization_roles" ("org_id", "position");
CREATE UNIQUE INDEX IF NOT EXISTS "organization_roles_admin_unique"
  ON "organization_roles" ("org_id") WHERE "is_admin" = 1;

CREATE TABLE IF NOT EXISTS "organization_members" (
  "org_id" TEXT NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
  "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "role_id" TEXT REFERENCES "organization_roles"("id") ON DELETE SET NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  PRIMARY KEY ("org_id", "user_id")
);

CREATE INDEX IF NOT EXISTS "organization_members_user_idx"
  ON "organization_members" ("user_id", "status");
CREATE INDEX IF NOT EXISTS "organization_members_org_idx"
  ON "organization_members" ("org_id", "status");

-- 既定組織。ユーザーが 1 人もいない新規 DB では作らない (オンボーディングに任せる)。
INSERT INTO "organizations"
  ("id", "name", "description", "invite_code", "created_by", "created_at", "updated_at")
SELECT
  'org-default',
  '既定の組織',
  'マルチテナント化前のデータをまとめる組織',
  lower(hex(randomblob(5))),
  (SELECT "id" FROM "user"
   ORDER BY CASE WHEN "role" = 'owner' THEN 0 ELSE 1 END, "created_at" ASC
   LIMIT 1),
  CAST(strftime('%s', 'now') AS INTEGER) * 1000,
  CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE EXISTS (SELECT 1 FROM "user");

-- Admin 役職: 全権限 + 組織管理。is_admin = 1 で識別し、編集・削除させない。
INSERT INTO "organization_roles"
  ("id", "org_id", "name", "permissions", "position", "is_admin", "created_at", "updated_at")
SELECT
  'role-default-admin',
  'org-default',
  'Admin',
  '["task.create","task.edit","task.delete","comment.create","comment.delete","decision.create","decision.edit","decision.delete","event.create","event.edit","event.delete","event.attend","log.edit","log.delete","file.upload","file.edit","file.delete","goWithMe.search","goWithMe.reindex","goWithMe.label","survey.import","survey.delete","survey.saveAnalysis","export.run","news.create","news.edit","news.delete","group.permission","member.approve","member.suspend","role.manage","org.manage"]',
  0,
  1,
  CAST(strftime('%s', 'now') AS INTEGER) * 1000,
  CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE EXISTS (SELECT 1 FROM "organizations" WHERE "id" = 'org-default');

-- 一般役職: 導入前の member 既定値に role_permissions の差分を適用する。
INSERT INTO "organization_roles"
  ("id", "org_id", "name", "permissions", "position", "is_admin", "created_at", "updated_at")
SELECT
  'role-default-general',
  'org-default',
  '一般',
  (
    SELECT json_group_array("key")
    FROM (
      SELECT "value" AS "key"
      FROM json_each('["task.create","task.edit","task.delete","comment.create","comment.delete","decision.create","decision.edit","decision.delete","event.create","event.edit","event.delete","event.attend","log.edit","log.delete","file.upload","file.edit","file.delete","goWithMe.search","survey.import","survey.delete","survey.saveAnalysis"]')
      WHERE "value" NOT IN (
        SELECT "permission" FROM "role_permissions" WHERE "role" = 'member' AND "allowed" = 0
      )
      UNION
      SELECT "permission" FROM "role_permissions" WHERE "role" = 'member' AND "allowed" = 1
    )
  ),
  1,
  0,
  CAST(strftime('%s', 'now') AS INTEGER) * 1000,
  CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE EXISTS (SELECT 1 FROM "organizations" WHERE "id" = 'org-default');

-- 全ユーザーを既定組織へ。未承認は pending、停止済みは suspended のまま。
INSERT INTO "organization_members"
  ("org_id", "user_id", "role_id", "status", "created_at", "updated_at")
SELECT
  'org-default',
  "user"."id",
  CASE
    WHEN "user"."role" = 'facilitator' THEN 'role-default-admin'
    WHEN "user"."role" = 'member' THEN 'role-default-general'
    ELSE NULL
  END,
  CASE "user"."status"
    WHEN 'suspended' THEN 'suspended'
    WHEN 'active' THEN
      -- 共有プレビュー用 guest は承認待ちとして扱い、アプリを使わせない。
      CASE WHEN "user"."role" = 'guest' THEN 'pending' ELSE 'active' END
    ELSE 'pending'
  END,
  CAST(strftime('%s', 'now') AS INTEGER) * 1000,
  CAST(strftime('%s', 'now') AS INTEGER) * 1000
FROM "user"
WHERE EXISTS (SELECT 1 FROM "organizations" WHERE "id" = 'org-default');

-- アカウントの役割は owner / guest だけに縮小する。
UPDATE "user" SET "role" = 'guest' WHERE "role" IN ('facilitator', 'member');

-- 担当者のワイルドカード名を Admin に合わせる。
UPDATE "tasks" SET "assignee_selectors" = replace("assignee_selectors", '"facilitator"', '"admin"')
WHERE "assignee_selectors" LIKE '%"facilitator"%';

-- 旧権限テーブルとグループ内ロールは廃止。group_members は所属だけを持つ。
DROP TABLE "role_permissions";
ALTER TABLE "group_members" DROP COLUMN "role";
