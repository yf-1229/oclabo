-- Google カレンダー連携 (TODO03)。
-- アカウントごとに Google OAuth のトークンを保持し、自分の Google カレンダーへ
-- 担当タスクの期限と出席予定のイベントを同期する。
CREATE TABLE IF NOT EXISTS "calendar_connections" (
  "user_id" TEXT PRIMARY KEY NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "google_email" TEXT,
  "access_token" TEXT NOT NULL,
  "refresh_token" TEXT NOT NULL,
  "expires_at" INTEGER NOT NULL,
  "synced_at" INTEGER,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL
);
