# AGENTS.md

## 概要
Cloudflare Workers + React (Vite) + D1 の単一アプリ。仕様は `plan.md`、開発手順は `README.md` が正。

## コマンド
- `npm run dev` — Vite + Workers の開発サーバー (http://localhost:5173)
- `npm run typecheck` / `npm test` / `npm run build`
- `npm run db:migrate` — ローカル D1 に `migrations/` を適用
- `npm run types` — `wrangler.jsonc` 変更後に `worker-configuration.d.ts` を再生成
- 作業ごとに git commit
- デプロイは明示的に頼まれるまで実行しない (`wrangler login` と本番 D1 が必要)

## 落とし穴
- パッケージ管理は npm。pnpm は環境に無い。
- `compatibility_date` を上げると workerd が未対応で dev が起動しない。現在は `2026-11-03`。
- ローカル D1 の実体は `.wrangler/state/v3/d1`。リセットは `.wrangler` 削除後に `npm run db:migrate`。
- better-auth のテーブル名は単数 (`user` / `session` / `account` / `verification`)。スキーマ変更時は `src/worker/db/schema.ts` と `migrations/` を同時に更新する。
- 認証は Google またはメール OTP (ワンタイムコード)。パスワードは廃止。取得はメールのみ（名前はメールのローカル部）。`emailVerified` と `status=active` の両方が揃うまで API は 403。承認は owner のみ。`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` が両方あるときだけ Google が有効。
- セッションは 30 日保持（利用で延長）。パスワードログインは廃止済み。`migrations/0014_remove_credential_accounts.sql` で credential アカウント行を削除。
- `RESEND_API_KEY` は OTP 送信用。未設定時はコードが dev サーバーのログに出る (`verification_otp_dev`)。
- 新規登録は `guest`/`pending`。owner の承認で `member`/`active` になる。
- `OWNER_EMAIL` のアカウントだけ作成時に `owner`/`active`。未設定だとオーナーが作れない。
- `.dev.vars` は gitignore。`BETTER_AUTH_URL` は `.dev.vars` が `wrangler.jsonc` の `vars` を上書きする。
- 権限は `src/shared/permissions.ts` が正。mutation を追加したら `can()` を呼ぶ。`group_id` はアプリ層で必須。グループ内のロール表記はアカウントのロールに統一 (owner/facilitator → グループでも facilitator)。
- タスクの担当者は `task_assignees`。`tasks.assignee_id` は旧列。期限は JST の `YYYY-MM-DDTHH:mm`。

## 構造
- `src/worker/` — Hono の入口 (`index.ts`)、better-auth、middleware、routes、Drizzle スキーマ
- `src/client/` — React + MUI (SPA)。Apple HIG + Trello 風。API は `/api/*` のみ
- `src/shared/` — クライアントと Worker で共有する型・定数
- `test/` — Vitest。DB を使わない純粋関数のみ (route の結合テストは未整備)

## 検証
`npm run typecheck && npm test && npm run build`。
API の確認は `npm run dev` を起動して `curl localhost:5173/api/health`。

## 現状
M0〜M8 実装済み。決定事項、audit_logs/ロールバック、TeamRoom Durable Object による
リアルタイム同期、出欠、LINE 履歴・議事録、R2 ファイル、Tally、通知、LLM ラベル候補、
markdown エクスポート、go-with-me、ロール別 + グループ段階の権限。
M8 でカレンダー / タイムライン、繰り返しタスク、テンプレート、自動化、保存ビュー、
メールダイジェスト、アプリ内 `/docs` を追加。セキュリティ確認は `SECURITY.md`。

- `TEAM_ROOM` (DO) と `FILES` (R2) は `wrangler.jsonc` で定義。ローカルでも動く。
- mutation 後は `recordAudit` + `broadcast` を呼ぶ。新規 entity を追加するときは
  `audit.ts` の `restore`/`currentRow` と `src/shared/domain.ts` の型も更新する。
- 通知は `/api/notifications` を開いたときに期限分を遅延生成する。ブラウザ通知
  (Web Push) は `VAPID_*` 両設定で有効 (詳細は README)。
- アップロード上限は files 25MB / LINE 5MB / 議事録 1MB。
- コメント (`comments` / `comment_reactions`) は task / decision / minute / attachment に付く。
  投稿は `comment.create`、他人の削除は `comment.delete`。`@表示名` はサーバーでメンバーに解決する。
- タスクのチェックリストは `task_checklist_items`。一覧の `Task.checklist` は `{total, done}`。
- 横断検索は `GET /api/search?q=` と `⌘K` パレット。対象は閲覧できるグループに限る。
- 繰り返しタスクは `tasks.recurrence` / `recurrence_until`。完了時に `spawnNextOccurrence` が次回を作り、
  `(recurrence_series_id, due_date)` の一意制約で二重生成を防ぐ。
- テンプレート (`templates`)・自動化 (`automation_rules`)・保存ビュー (`saved_views`) は
  `/api/templates`・`/api/automations`・`/api/views`。自動化の適用は `src/worker/automation.ts`。
- メールダイジェストは `src/worker/digest.ts` と Cron Trigger (`0 0 * * *`)。`/api/digest/test` で確認できる。
- 機能ガイドは `src/shared/docs.ts` が正。`/docs` はログイン前後どちらからも開ける (公開ナビ + アプリのヘッダー)。
- 競合調査と優先度は `docs/competitor-analysis.md`。
