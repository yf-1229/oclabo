-- Tally 連携を個人アカウント単位にする。
-- 各ユーザーが自分の API キーとフォーム ID を設定できるようにする。
-- 既存の tally_snapshots は環境変数由来で個人に紐づかないため、user_id 付きで作り直す。
CREATE TABLE IF NOT EXISTS "tally_connections" (
  "user_id" TEXT PRIMARY KEY NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "api_key" TEXT NOT NULL,
  "form_id" TEXT NOT NULL,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL
);

DROP TABLE IF EXISTS "tally_snapshots";
CREATE TABLE IF NOT EXISTS "tally_snapshots" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "form_id" TEXT NOT NULL,
  "fetched_at" INTEGER NOT NULL,
  "payload" TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS "tally_snapshots_user_idx" ON "tally_snapshots" ("user_id");
