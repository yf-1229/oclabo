-- 担当者のワイルドカード選択 (all / owner / facilitator / member)。
-- JSON 配列で保存し、読み出し時にグループメンバーへ展開する。
ALTER TABLE tasks ADD COLUMN assignee_selectors TEXT NOT NULL DEFAULT '[]';
