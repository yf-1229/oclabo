-- LINE トーク履歴機能を削除し、議事録を Notion リンク方式に変更する
DROP TABLE IF EXISTS messages;

-- 議事録に Notion リンク列を追加 (既存行は NULL 許容)
ALTER TABLE minutes ADD COLUMN url TEXT;

-- 会話ログ取り込み権限の排他拒否/許可行を削除 (グループ既定は 0020 で編集可に統一済み)
DELETE FROM role_permissions WHERE permission = 'log.import';
