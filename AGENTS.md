# AGENTS.md

## 概要
Cloudflare Workers + React (Vite) + D1 の単一アプリ。仕様は `plan.md`、開発手順は `README.md`、
機能ごとの振る舞い (境界値で何が起きるか) は `docs/features.md` が正。実装を変えたら同文書も直す。

## コマンド
- `npm run dev` — Vite + Workers の開発サーバー (http://localhost:5173)
- `npm run typecheck` / `npm test` / `npm run build`
- `npm run db:migrate` — ローカル D1 に `migrations/` を適用
- `npm run db:test-user` — ローカル D1 にテストユーザー (`test@example.com`) と
  テスト用組織 (Admin・「全体」グループ) を作る。`--email` / `--name` / `--org` で変更
- `npm run types` — `wrangler.jsonc` 変更後に `worker-configuration.d.ts` を再生成
- 作業ごとに git commit
- デプロイは明示的に頼まれるまで実行しない (`wrangler login` と本番 D1 が必要)

## 落とし穴
- パッケージ管理は npm。pnpm は環境に無い。
- SQLite の `LIMIT -1` は「全件」。クエリ由来の件数は `clampInt` (`src/shared/limits.ts`) で
  必ず範囲に丸める。
- D1 の LIKE はパターンが 50 バイトを超えると `LIKE or GLOB pattern too complex` で 500 になる。
  検索語は `likePattern` / `likeColumn` (`src/shared/search.ts` / `src/worker/db/like.ts`) を通し、
  `%` と `_` を文字として扱う。
- 日時は `src/shared/time.ts` の `normalizeDue` / `formatDue*` / `isOverdue` を共有する。
  日付だけの値はその日の 23:59 とみなす (画面・通知・並び順で食い違わせない)。
- `compatibility_date` を上げると workerd が未対応で dev が起動しない。現在は `2026-11-03`。
- ローカル D1 の実体は `.wrangler/state/v3/d1`。リセットは `.wrangler` 削除後に `npm run db:migrate`。
- better-auth のテーブル名は単数 (`user` / `session` / `account` / `verification`)。スキーマ変更時は `src/worker/db/schema.ts` と `migrations/` を同時に更新する。
- 認証は Google またはメール OTP (ワンタイムコード)。パスワードは廃止。取得はメールのみ（名前はメールのローカル部）。`emailVerified` が無い間は API が 403。アカウントの `suspended` も 403。`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` が両方あるときだけ Google が有効。
- セッションは 30 日保持（利用で延長）。パスワードログインは廃止済み。`migrations/0014_remove_credential_accounts.sql` で credential アカウント行を削除。
- `RESEND_API_KEY` は OTP 送信用。未設定時はコードが dev サーバーのログに出る (`verification_otp_dev`)。
- 新規登録は `guest`/`pending`。組織を作るか招待コードで参加し、組織の Admin が承認すると使えるようになる (`organization_members.status`)。
- マルチテナント: `organizations` / `organization_roles` / `organization_members`。アカウントのロールは `owner` / `guest` だけで、組織内の役職は `organization_roles` (作成時に `Admin` と `一般`) が持つ。v1 は 1 ユーザー 1 組織 (作成/参加/承認で 409 チェック)。
- 招待はコード (10 桁) とリンク (`/join/:code`) の 2 経路。リンクは未ログインでも開け、コードを
  sessionStorage (`src/client/invite.ts`) に預けてログイン後のオンボーディングへ引き継ぐ。
  参加の扱いは `organizations.invite_approval` (`manual` | `auto`) で、`auto` だけ参加と同時に
  `active` になる (`joinMembershipStatus`)。判定はサーバー側で行い、UI の表示だけに頼らない。
- データの分離は `groups.org_id` / `news.org_id`。グループに紐づくコンテンツは親グループの組織に従う (`orgGroupIds` / `canAccessGroup`)。別組織のグループには触れない。
- owner (運営) は全組織のデータと履歴にアクセスできるが、メンバー一覧には出さない (`includesOwner`)。
- `OWNER_EMAIL` のアカウントだけ作成時に `owner`/`active`。未設定だとオーナーが作れない。
- 退出・削除: `DELETE /api/orgs/me/membership` (最後の Admin は 400 `last_admin`)、
  `DELETE /api/orgs/:id` (メンバーが自分だけの Admin と owner だけ。残っていれば 400 `org_not_empty`)。
  better-auth のレート制限は `advanced.ipAddress.ipAddressHeaders` で `cf-connecting-ip` を見る。
  未設定だと全ユーザーが 1 バケットを共有し、OTP 送信 5 回/5 分を奪い合って実質ログイン不能になる。
- `.dev.vars` は gitignore。`BETTER_AUTH_URL` は `.dev.vars` が `wrangler.jsonc` の `vars` を上書きする。
- 権限は `src/shared/permissions.ts` が正。mutation を追加したら `can()` を呼ぶ。`group_id` はアプリ層で必須。実効権限 = 役職の権限 ∩ グループ段階 (`group_member_levels`、行が無ければ `edit`)。`member.approve` / `member.suspend` / `role.manage` / `org.manage` は Admin 固定でカスタム役職には渡さない。mutation を追加したら `recordAudit` + `broadcast` も呼ぶ。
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
M0〜M8 実装済み (M7 = 組織/マルチテナント、M8 = すべての小さいグループへ)。決定事項、
audit_logs/ロールバック、TeamRoom Durable Object によるリアルタイム同期、出欠、議事録、
R2 ファイル、Tally、通知、LLM ラベル候補、markdown エクスポート、go-with-me、
役職 + グループ段階の権限、組織 (マルチテナント)、招待リンクと招待承認モード。
テーマ「すべての小さいグループへ」の思想は `plan.md` の冒頭にまとめてある。増築するときはそこに照らす。
セキュリティ確認は `SECURITY.md`。

- `TEAM_ROOM` (DO) と `FILES` (R2) は `wrangler.jsonc` で定義。ローカルでも動く。
- mutation 後は `recordAudit` + `broadcast` を呼ぶ。新規 entity を追加するときは
  `audit.ts` の `restore`/`currentRow` と `src/shared/domain.ts` の型も更新する。
- 通知は `/api/notifications` を開いたときに期限分を遅延生成する。ブラウザ通知
  (Web Push) は `VAPID_*` 両設定で有効 (詳細は README)。
- アップロード上限は files 25MB / LINE 5MB / 議事録 1MB。
