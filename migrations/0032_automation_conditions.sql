-- 自動化ルールの評価順。同一グループ内で昇順に評価し、同一フィールドへの
-- 複数アクションは後勝ち。既存ルールは作成順 (rowid) を初期値にする。
-- 条件は trigger_config の conditions ({label?, assigneeId?, priority?}) に入る。
ALTER TABLE "automation_rules" ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0;
UPDATE "automation_rules" SET "position" = "rowid";
