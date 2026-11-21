-- 「すべての小さいグループへ」: 招待リンクからの参加を、グループごとに承認制 / 承認なしで選べるようにする。
-- manual (既定): これまで通り pending で参加し、Admin が承認する。
-- auto: 身内だけで使う小さなグループ向け。参加した時点で active になる。
ALTER TABLE "organizations" ADD COLUMN "invite_approval" TEXT NOT NULL DEFAULT 'manual';
