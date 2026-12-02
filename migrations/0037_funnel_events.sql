-- 1st-party サインアップファネル (issue #29)。
-- 訪問 → 登録要求 → 承認 → 初回利用 の 4 段階だけを記録する。
-- 外部 SaaS には送らず、識別子は expires_at 経過後に NULL へ落とす (イベント件数は残す)。
-- subject_id は匿名 cookie の id またはユーザー id。30 日で集計に必要な関連付けを失う。

ALTER TABLE "user" ADD COLUMN "first_use_at" INTEGER;

CREATE TABLE IF NOT EXISTS "funnel_events" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "event_key" TEXT NOT NULL,
  "created_at" INTEGER NOT NULL,
  "subject_id" TEXT,
  "org_id" TEXT,
  "referrer" TEXT,
  "expires_at" INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS "funnel_events_key_created_idx"
  ON "funnel_events" ("event_key", "created_at");

-- 同じ識別子の同じ段階は 1 回だけ数える。匿名 id は cookie の寿命 (1 日) より長く
-- 保持しないが、期間内のリロードや OTP 再送で人数が膨らまないようにする。
CREATE UNIQUE INDEX IF NOT EXISTS "funnel_events_subject_unique"
  ON "funnel_events" ("event_key", "subject_id")
  WHERE "subject_id" IS NOT NULL;
