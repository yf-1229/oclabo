-- 全員に公開するグループフラグ。
-- is_public = 1 のグループは未所属メンバーにも一覧表示・閲覧を許可する。
ALTER TABLE groups ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0;
