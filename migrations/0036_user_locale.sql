-- UI とメールの言語。NULL は未設定 (クライアントはブラウザ設定、メールは ja)。
ALTER TABLE user ADD COLUMN locale TEXT;
