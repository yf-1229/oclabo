-- パスワード (credential アカウント) を完全に廃止。
-- メールログインは OTP のみ。残っている credential 行を削除する。
DELETE FROM account WHERE provider_id = 'credential';
