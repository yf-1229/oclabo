# oclabo - Organized Collective Learning And Brainstorming Organization

**すべての小さいグループへ。** 3〜10 人くらいの集まり — サークル、部活、ゼミ、勉強会、PTA、
町内会、家族、小さな会社 — の決定事項・タスク・出欠・共有ファイル・議事録をひとつにまとめる
Web アプリ。Cloudflare Workers + React + D1。仕様と思想は [`plan.md`](./plan.md)、
機能ごとの振る舞い (境界値で何が起きるか) は [`docs/features.md`](./docs/features.md)、
利用者向けの操作手順は [`docs/guide/`](./docs/guide/README.md) を参照。

## ローカル開発

前提: Node.js 20.19 以上、npm。

```bash
cp .dev.vars.example .dev.vars   # BETTER_AUTH_SECRET は openssl rand -hex 32 で置き換える
npm install
npm run db:migrate               # ローカル D1 に migrations/ を適用
npm run dev                      # http://localhost:5173
```

初回は `.dev.vars` の `OWNER_EMAIL` と同じメールアドレスでログインする (Google またはメール OTP)。
オーナー (運営) はすぐに利用できる。それ以外の人はログイン後に組織を作成するか、
招待コードで既存の組織に参加する。

Google ログインには OAuth クライアントが必要。Google Cloud Console で OAuth クライアント ID を作成し、
リダイレクト URI を登録して、`GOOGLE_CLIENT_ID` と `GOOGLE_CLIENT_SECRET` を `.dev.vars` に設定する
(一覧は「[外部サービスの登録](#外部サービスの登録)」を参照)。

### テストユーザー

ローカルの動作確認用に、ユーザーと組織 (Admin 役職・「全体」グループ) をまとめて作れる。
何度実行しても同じ状態になる。ローカル D1 にしか書き込まない。

```bash
npm run db:test-user
# 表示名・組織名・メールを変える
npm run db:test-user -- --email me@example.com --name 山田 --org 勉強会
```

既定は `test@example.com` / `テストグループ`。ログインは通常どおりメール OTP で、
`RESEND_API_KEY` が空なら `npm run dev` のターミナルに `verification_otp_dev` のコードが出る。
作られる行は `user` / `organizations` / `organization_roles` / `organization_members` /
`groups` / `group_members` / `group_member_levels`。

## コマンド

| コマンド | 用途 |
| --- | --- |
| `npm run dev` | Vite + Workers の開発サーバー |
| `npm run build` | クライアントと Worker をビルド (`dist/`) |
| `npm run typecheck` | TypeScript の型チェック |
| `npm test` | Vitest (純粋なロジックのみ) |
| `npm run db:migrate` | ローカル D1 へ migration 適用 |
| `npm run db:test-user` | ローカル D1 にテストユーザーとテスト用組織を作る |
| `npm run types` | `wrangler.jsonc` から `worker-configuration.d.ts` を再生成 |
| `npm run deploy` | ビルドして本番デプロイ |

## 構成

- `src/worker/` — Hono API、better-auth、Drizzle + D1
- `src/client/` — React + MUI (SPA)
- `src/shared/` — クライアントと Worker で共有する型・定数
- `migrations/` — D1 の SQL migration (wrangler で適用)
- `test/` — Vitest (DB を使わない純粋関数)

## 登録とオンボーディング

1. Google またはメール OTP (6 桁のワンタイムコード) で登録する。パスワードは無い。
2. 初回は `role=guest` / `status=pending`。所属組織が無い間はオンボーディング画面だけを表示し、
   データ API は 403 `onboarding_required` を返す。
3. オンボーディングで次のどちらかを選ぶ。
   - **グループを作る**: グループ (組織) 名を入力すると、自分が Admin 役職のメンバー (active) になり、
     「全体」グループが自動作成される。
   - **招待コード / 招待リンクで参加**: Admin が共有した 10 桁のコード、または招待リンク
     (`/join/<code>`) から参加する。未ログインでリンクを開くと参加の案内が出て、ログイン / 登録後に
     コードが入力済みのオンボーディングへ戻る。
4. 参加の扱いはグループの設定 (`invite_approval`) で変わる。
   - `manual` (既定): `pending` で参加し、Admin の承認待ちになる。Admin には参加リクエストが届く。
   - `auto`: 身内だけで使う小さなグループ向け。参加した時点で利用開始になり、Admin には事後通知が届く。
   切り替えは メンバー →「招待リンク」の「承認なしで参加させる」。
5. Admin は `/members` で参加を承認し、役職を割り当てる。承認されると利用できる。
6. 組織の Admin はメンバーの停止・再有効化ができる。停止中は API が 403。
   アカウント自体の停止は運営のオーナーのみ。
7. マイ設定からメールアドレスの変更と Google 連携の変更ができる。どちらも新しい
   メールアドレスに届く認証コード (OTP) での本人確認が必要。Google 連携は 1 アカウントにつき
   1 つで、新しい Google アカウントを連携すると古い連携は外れる。
8. マイ設定から組織の退出 (Admin は最後の 1 人だと 400 `last_admin`)、アカウント削除ができる。
   組織に属していない (退出後・承認待ち・停止中) 状態でも、オンボーディング / 承認待ち画面から退会できる。
   アカウント削除はメールアドレスの再入力を求め、`@deleted.invalid` へ匿名化する (owner は不可)。
   誤って作った組織は、メンバーが自分だけなら 組織設定 →「組織を削除」で消せる。

`OWNER_EMAIL` のアカウントは初回ログイン時に `owner` / `active` になる。
セッションは 30 日間保持され、利用のたびに延長される。共有端末ではログアウトすること。

## 組織・役職と画面構成

- アカウントのロールは `owner` (運営) と `guest` (未所属 / 承認待ち / 停止中) の 2 つ。
  組織内の役職は組織ごとの `organization_roles` で、作成時に `Admin` と `一般` が自動生成される。
  - `Admin` は全権限。メンバー承認・停止、役職の作成/編集/削除、招待コードの発行、
    グループの作成/編集/削除、全グループへのアクセスができる。
  - それ以外の役職は Admin が権限セットを選んで作成する。グループへのアクセスは
    グループ所属 + 公開設定で決まり、操作は「役職の権限 ∩ グループ段階」で決まる。
  - `owner` (運営) は全組織のデータと履歴にアクセスできるが、メンバー一覧などの UI には表示しない。
    共有プレビュー用の `guest@example.com` は `/preview` のみ閲覧できる。
- データは組織ごとに分離する (`groups.org_id` / `news.org_id`)。別の組織のグループ・お知らせは見えない。
  組織の「全体」グループは公開扱いで、承認されたメンバーは最初から使える。他のグループは
  グループ → 設定 → メンバーで追加する (段階は `閲覧のみ` / `編集可` / `管理可`)。
- 経路: `/` 概要 (ログアウト時のみ)、`/login` ログイン、`/join/:code` 招待リンク、`/home` ホーム、
  `/groups/:id` グループの中身、`/preview` プレビュー (ログアウト時のみ)。
  未ログインで `/home` 等にアクセスすると `/login` にリダイレクトする。
- ログイン後は `/home` をタブで切り替える (ホーム = 自分のタスク + お知らせ / グループ / 管理権限があれば メンバー / 設定)。各タブにアイコン付き。
- PC では画面幅を全体まで使う (Container を maxWidth={false} + 左右 padding。md 以上は 32px)。
- Markdown エクスポートはグループ設定側にのみ表示する (ホームの設定では出さない)。
- グループの中身は左の縦タブで ボード / 決定事項 / 出欠 / ログ / ファイル / go-with-me
  (+ オーナー: 履歴 / メンバー、オーナー / ファシリテーター / `export.run` を持つメンバー: 設定)。
  モバイルでは上部の横スクロールタブになる。
- ボードのタスク・ファイル・決定事項・イベントにはラベルを付けられ、`/api/labels/suggest` で自動候補を出せる
  (`LLM_API_URL` 未設定時はキーワードのフォールバック)。
- 文書 (Markdown) は Notion 風のブロックエディタで編集し、入力はオートセーブされる。

## タスクと通知

- 担当者は複数設定できる (`task_assignees`)。`tasks.assignee_id` は旧列で、
  `migrations/0012_task_assignees.sql` で移行済み。
- 期限は JST の `YYYY-MM-DDTHH:mm`。日付だけの既存値は `T23:59` に補完される。
  日付だけの期限はその日の終わり (23:59) まで期限切れにならず、解釈できない値は
  表示が空になるだけで期限切れ扱いにはしない (詳細は [`docs/features.md`](./docs/features.md))。
- 担当に設定されると `task_assigned`、期限が変わると `task_due_changed` が届く。
  期限が今日です (`task_due`) と期限超過 (`task_overdue`) は受信箱を開いたときに遅延生成する。
- お知らせを投稿すると、同じ組織のメンバー全員 (guest と投稿者を除く) に
  `news_posted` が届く。
- ブラウザ通知 (Web Push) は任意。通知ドロワーで許可した端末には上記と同じ内容が
  プッシュ配信される (VAPID 鍵の設定方法は「ブラウザ通知 (任意)」を参照)。

## アンケート (CSV / TSV)

グループのアンケートは表計算ソフトの書き出しをそのまま取り込める。`.csv` / `.tsv`、5MB まで。

- 文字コードは UTF-8 (BOM あり / なし)、Shift-JIS、UTF-16 (BOM 付き)。区切り文字は
  カンマ / タブ / セミコロンを自動判定する (`sep=,` のヒント行にも対応)。
- 列名は一意にする (空は `列1`、重複は `(2)`)。閉じられないクォートがあるファイルは
  `400 invalid_csv` で取り込まない。
- 数値は `1,000` / `¥2,000` / `３０００円` / `50%` / `(1,000)` を解釈する。数値が無い列の
  平均・最小・最大は空セルになる。
- ダウンロードは Excel でそのまま開けるよう BOM 付き UTF-8 (カンマ以外の表には `sep=` の
  ヒントも付く)。詳細は [`docs/features.md`](./docs/features.md)。

## 権限

操作ごとの権限は 2 段階で決まる。定義の正は `src/shared/permissions.ts`。

- 組織設定 (Admin): ホーム → 設定 →「組織の情報」で組織名と説明を編集でき、
  「役職と権限」で役職ごとに操作をオン・オフする。組織を片付けるときは「組織の削除」
  (`DELETE /api/orgs/:id`、メンバーが自分だけのときのみ)。
  `organization_roles.permissions` (JSON 配列) に保存する。`Admin` 役職は全権限で変更できない。
  メンバー承認・停止・役職管理・組織設定 (`member.approve` / `member.suspend` / `role.manage` /
  `org.manage`) は Admin 固定で、カスタム役職には割り当てられない。
- グループ設定 (Admin / `group.permission` を持つ役職): グループ → 設定 →「メンバーの権限」で、
  メンバーごとに `閲覧のみ` / `編集可` / `管理可` を選ぶ。`group_member_levels` に保存される。
  行がないメンバーは `編集可` として扱う。
- 実効権限 = 役職の権限 ∩ グループ段階。運営のオーナーと Admin は常にすべて、`guest` はなし。
  例: 役職でタスク削除が許可されていても、`編集可` のメンバーは削除できない。
- エクスポートは役職の権限 (`export.run`) で決まる。初期値では `Admin` のみ。
- グループなしのコンテンツは廃止した。`npm run db:migrate` (本番は `npm run db:migrate:remote`) で
  `migrations/0011_permissions.sql` を適用し、既存の行は `g1` に移行する
  (`file_chunks` は親 attachment のグループに合わせる)。以後 `group_id` はアプリ層で必須。

## go-with-me (ファイル内容の検索)

グループのファイル本文から関連する抜粋を集め、Markdown としてコピーする。グループ画面の
「go-with-me」タブで使う。

- 検索は D1 の `LIKE` で候補を絞り、上位 10 チャンク (各 1,000 文字) を Cloudflare Workers AI の
  Clef-flash で並べ替える。Workers AI が失敗し、`LLM_SYSTEMONE_URL` が設定されていれば
  Experiential Labs の `/v1/systemone` を試す (`LLM_API_KEY` は Bearer トークンとして使う)。
  どちらも使えないときはキーワードスコアで表示する。
- 結果は 24 時間 `search_cache` に保存し、ファイルの追加・更新・削除で無効化する。
- `AI` binding は `wrangler.jsonc` の `"ai": { "binding": "AI" }` で定義済み。API キーは不要。
  `wrangler.jsonc` を変えたら `npm run types` で `worker-configuration.d.ts` を再生成する。
- `npm run db:migrate` で `migrations/0010_go_with_me.sql` (`file_chunks` / `search_cache` /
  `attachments.indexed_at` / `user.ai_enabled`) を適用する。本番は `npm run db:migrate:remote`。
- Workers Free 前提。Workers AI の無料枠 (10,000 Neurons/日) を超えると Workers AI はエラーを返し、
  課金は発生しない。その場合はキーワード検索にフォールバックする。
- ユーザーごとに ホーム → マイ設定 →「AIを使う」でオフにできる。オフのときはキーワード検索のみになり、
  コピーする抜粋は手動で選ぶ。
- ラベル一括提案は `labels = '[]'` のファイルだけを対象にする。手動で付けたラベルは上書きせず、
  ラベリングのために AI へ送らない。

## 外部サービスの登録

アプリの外側で事前に登録・設定しておくもの。

### Google Cloud Console (ログインとカレンダー連携で共通)

OAuth クライアントを 1 つ作成し、**次の 4 つのリダイレクト URI** を登録する。

| 用途 | リダイレクト URI |
| --- | --- |
| Google ログイン (ローカル) | `http://localhost:5173/api/auth/callback/google` |
| Google ログイン (本番) | `https://oclabo.branchead.com/api/auth/callback/google` |
| Google カレンダー連携 (ローカル) | `https://oclabo.branchead.com/api/calendar/callback` |
| Google カレンダー連携 (本番) | `https://oclabo.branchead.com/api/calendar/callback` |

- OAuth 同意画面に必要なスコープ:
  - ログイン: `openid` / `email`
  - カレンダー連携: `https://www.googleapis.com/auth/calendar.events` / `https://www.googleapis.com/auth/userinfo.email`
- カレンダー連携は初回に Google の同意画面が出る (`access_type=offline` で更新トークンを取得)。
  同意画面が「テスト」のままなら、利用する Gmail アドレスをテストユーザーに追加しておく。
- 作成した `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` を `.dev.vars` (ローカル) か
  `wrangler secret` (本番) に設定する。未設定のときは Google ログインもカレンダー連携も無効。

### Resend (メール OTP)

- 送信ドメインを認証し、`RESEND_API_KEY` と `EMAIL_FROM` を設定する。
  `RESEND_API_KEY` 未設定時は、コードが dev サーバーのログに出る (`verification_otp_dev`)。

### Cloudflare (デプロイ時に作成)

- D1 (`oclabo`)、R2 バケット (`oclabo-files`)、`TEAM_ROOM` Durable Object。
  `database_id` は `wrangler.jsonc` に反映する。詳細は「本番デプロイ」。

### アプリ内で登録するもの (環境変数は不要)

- OWNER_EMAIL: このメールのアカウントが初回ログイン時に `owner` / `active` になる。
- Tally: 各ユーザーが自分の API キーとフォーム ID を ホーム → 連携 → Tally に保存する。
- Google カレンダー連携: 各ユーザーが ホーム → 連携 → Google カレンダー で「Google と連携」する。

### LLM (任意)

- `LLM_API_URL` / `LLM_API_KEY` (ラベル候補)、`LLM_SYSTEMONE_URL` (go-with-me の第 2 候補)。
  未設定時は Workers AI / キーワード候補にフォールバックする。
- ChatGPT / Claude 連携 (外部 LLM 操作 API) と Tally 連携は `wrangler.jsonc` の `vars` で(`LLM_EXT_ENABLED` / `TALLY_ENABLED`)、
  `"true"` のときだけ有効。現在は封鎖中 (`"false"`)。有効にすると連携タブにカードが現れ、`/api/ext` 系と `/api/tally` 系が開く。
  変更後は `npm run types` で `worker-configuration.d.ts` を再生成。

### ブラウザ通知 (任意)

- `npm run gen:vapid` で VAPID 鍵ペアを生成し、`VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`
  を `.dev.vars` (ローカル) か `wrangler secret` (本番) に設定する。両方設定でのみ Web Push が有効。
- `VAPID_SUBJECT` (任意) はプッシュサービスへの連絡先 (`mailto:` から始める)。
  未設定なら `mailto:noreply@<BETTER_AUTH_URL のホスト名>` を使う。
- ユーザーは通知ドロワーの「ブラウザ通知 → 有効にする」で許可を与えると、
  担当・期限・お知らせがブラウザ通知でも届く。
- iOS Safari はホーム画面に追加した Web App でのみ通知を許可できる。

## 本番デプロイ

```bash
npx wrangler login
npx wrangler d1 create oclabo        # 表示された database_id を wrangler.jsonc に反映
npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put OWNER_EMAIL
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put RESEND_API_KEY  # 旧アカウントのメール確認を残す場合のみ
npx wrangler secret put EMAIL_FROM   # 例: oclabo <noreply@mail.branchead.com>
npx wrangler r2 bucket create oclabo-files
# 任意: LLM
npx wrangler secret put LLM_API_URL
npx wrangler secret put LLM_API_KEY
npx wrangler secret put LLM_SYSTEMONE_URL  # go-with-me の第2候補 (未設定なら Workers AI のみ)
# 任意: ブラウザ通知 (npm run gen:vapid で生成)
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
npm run db:migrate:remote
npm run deploy
```

`BETTER_AUTH_URL` は `wrangler.jsonc` の `vars` (既定 `https://oclabo.branchead.com`)。
Google Cloud Console のリダイレクト URI は「[外部サービスの登録](#外部サービスの登録)」の一覧を登録する。
Resend で送信ドメインを認証しておくこと。カスタムドメインの紐付けは Cloudflare ダッシュボードで行う。
TeamRoom Durable Object の migration は `wrangler deploy` 時に適用される。

### 任意の外部連携

- Tally: アカウント単位の連携。各ユーザーがホーム → 連携で API キーとフォーム ID を保存すると、
  「更新」で `https://api.tally.so/forms/{id}/submissions` を取得して自分のスナップショットに保存する。
- Google カレンダー: アカウント単位の連携。ホーム → 連携で「Google と連携」すると、
  担当の期限付きタスク (未完了。期限を 1 時間の時刻イベント) と出欠が出席/未定のイベントを
  自分の Google カレンダーに同期する。タスク・イベント・出欠の変更は自動で反映されるほか、
  「今すぐ同期」で手動更新できる。連携を解除しても Google 側に作成済みの予定は残る。
- LLM ラベリング: `LLM_API_URL` (と必要なら `LLM_API_KEY`) を設定すると、ラベル候補を外部 API から
  取得する。未設定時はキーワード候補にフォールバックする。go-with-me のラベル一括提案は
  Workers AI の Clef-flash を使う。

## 実装状況

M0〜M7 を実装済み。セキュリティ確認は [`SECURITY.md`](./SECURITY.md)。

- M0: メール認証、Kanban
- M1: 決定事項、audit_logs とロールバック、Durable Object によるリアルタイム同期
- M2: 出欠、メンバー管理、LINE 履歴 (.txt) 取り込み、議事録 (markdown / .md / .txt)
- M3: R2 ファイル共有 (25MB)、Tally スナップショット、アプリ内通知
- M4: LLM ラベル候補 (任意設定)、markdown エクスポート
- M5: go-with-me (ファイル本文の検索、Clef-flash による並べ替え、24h キャッシュ、
  ユーザーごとの AI オフ、手動ラベルの尊重)
- M6: 権限 (役職ごとの権限、グループごとのメンバー段階、実効権限 = 役職 ∩ グループ、
  グループ必須化と `g1` への移行)
- M7: 組織 (マルチテナント)。`organizations` / `organization_roles` / `organization_members`、
  招待コードでの参加と Admin 承認、役職 CRUD、owner の不可視化、`groups.org_id` /
  `news.org_id` による組織分離

リアルタイム同期は `GET /api/ws` → TeamRoom Durable Object。書き込みは D1 が正で、
再接続時は各画面が全量を再取得する。
