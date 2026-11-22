-- ダイジェストの配信時刻 (JST 0-23) と曜日 (0=日曜, weekly のみ)。既定は 9 時・月曜。
ALTER TABLE user ADD COLUMN digest_hour INTEGER NOT NULL DEFAULT 9;
ALTER TABLE user ADD COLUMN digest_weekday INTEGER NOT NULL DEFAULT 1;
