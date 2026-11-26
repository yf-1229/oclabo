-- Google カレンダー連携の ICS フィード用トークン。
-- Google OAuth を使わず、ユーザーが自分のカレンダーに「URL で追加」する方式。
-- トークンは URL を再表示するため平文で保存し、再生成で旧トークンを失効させる。

CREATE TABLE IF NOT EXISTS "calendar_feed_tokens" (
  "user_id" TEXT PRIMARY KEY NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "token" TEXT NOT NULL UNIQUE,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL
);
