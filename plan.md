# oclabo - すべての小さいグループへ

## 概要
小さいグループの決定事項・タスク・出欠・共有ファイル・議事録を一か所で管理する Web アプリ。
すべての変更は履歴に残り、オーナーが任意の操作をロールバックできる。リアルタイム同期。

## 思想 — すべての小さいグループへ
このプロダクトの主題は「すべての小さいグループへ」。会社のチームだけのための道具にしない。
3〜10 人くらいのあらゆる集まり — サークル、部活、ゼミ・研究室、勉強会、PTA、町内会、家族、
小さな会社や個人事業の共同作業、イベントの実行委員会 — が、集まるたびに
「決めたこと」「やること」「誰が来るか」「共有した資料」を探し直さなくて済むようにする。

思想は次の設計判断に現れる。機能を追加するときは、この 5 つに照らして決める。

1. **小さく始められる**: 1 人がグループを作れば、その場で使える。既定の役職・「全体」グループ・
   サンプル不要の空のボードを用意し、設定を埋めさせない。人数が増えるほど価値が出る機能
   (権限・役職・履歴) は、少人数でも邪魔にならない位置に置く。
2. **招待はリンク 1 つ**: 10 桁のコードを読み上げるのではなく、`/join/<code>` の URL を
   LINE やメールに貼るだけで参加できる。非技術者の集まりでも迷わない。
3. **承認はグループの性質に合わせる**: 見知らぬ人が来る場は承認制 (`manual`)、
   身内だけで使う場は自動承認 (`auto`)。既定は安全側の承認制。
4. **説明の要らない語彙**: 画面は「決定事項 / タスク / 出欠 / 議事録 / ファイル」という日常語。
   専用ツールの研修を前提にしない。専門用語 (テナント、ロール、監査) は設定の奥にだけ出す。
5. **ひとつの場所に全部**: 小さなグループは道具を分ける余裕がない。連絡・決定・予定・資料を
   同じ場所に置き、履歴で「前はどうだったか」に戻れるようにする。

対象外 (非目標): 大企業の統制機能 (SSO/SCIM、監査エクスポートの外部 SIEM 連携) と、
数千人規模の組織向けの階層管理。必要になったら別プロダクトとして切り出す。

## 前提 (仮定)
- 一般公開。1 グループ (組織) あたり 3〜10 人程度、多数のグループが同居する。UI は日本語のみ。
- 運営 (プラットフォーム) のオーナーは 1 人。組織ごとの代表は Admin 役職。
- PC とスマホの両方で利用。オフライン対応はしない。
- 同時接続は最大15程度。
- パッケージ管理は npm (pnpm は未導入)。

## 技術構成 (仮決定)
| 領域 | 採用 | 理由 |
|---|---|---|
| 実行基盤 | Cloudflare Workers + Static Assets | 指定済み。`oclabo.branchead.com` |
| フロント | React + Vite + TypeScript | SPA で十分。SSR 不要 |
| UI | MUI を M3 トークンでテーマ調整 | Material 3 指定。自作より速い |
| API | Hono | Workers ネイティブ |
| DB | Cloudflare D1 + Drizzle ORM | Workers から低遅延。migration は wrangler で適用 |
| リアルタイム | Durable Object 1個 (TeamRoom) + WebSocket | 書き込みを直列化し、変更を broadcast |
| ファイル | R2 + 署名付き URL | 本体は D1 に入れない |
| 認証 | better-auth (D1) + Resend メール認証 | メール確認とオーナー承認を自前で作らない |
| メール送信 | Resend | Workers から HTTP で送れる |
| LLM | Cloudflare Workers AI (Clef-flash) + Experiential Labs フォールバック | 本文検索とラベリング。secret はサーバ側のみ |
| テスト | Vitest + Playwright (主要導線のみ) | 過剰に厚くしない |
| パッケージ管理 | npm | 単一アプリ。pnpm は環境に無い |

不採用: Next.js on Workers (SSR 不要)、外部 BaaS (Cloudflare 完結を優先)。

## 認証と権限
- 登録は誰でも可能 (Google またはメール OTP)。メール OTP は本人確認を兼ねる。
- `emailVerified=false` の間は確認待ち画面のみ表示。
- 確認後も `role=guest` / `status=pending`。所属組織が無い (または `pending` / `suspended`) 間は
  オンボーディング画面のみ表示し、データ API は 403 `onboarding_required`。
- `OWNER_EMAIL` のメールは作成時に `owner` かつ `active` (メール確認は必要)。
- アカウントのロールは `owner` / `guest` の 2 つだけ。組織内の役職は `organization_roles` で表現する。
  - `owner` — 運営。全組織のデータと履歴にアクセスでき、アカウントの停止・ロールバックを行う。
  - `guest` — 組織に属していない / 承認待ち / 停止中。権限なし。
- 組織作成時に `Admin` と `一般` の 2 役職を自動生成する。Admin は全権限 (組織管理を含む)、
  `一般` は従来の member 相当。Admin が任意の役職を追加でき、権限セットを画面から選ぶ。
- 操作権限は 2 段階で決める。定義の正は `src/shared/permissions.ts`。
  - 組織設定 (Admin): 役職ごと・操作ごとの権限を `organization_roles.permissions` に保存する。
  - グループ設定 (Admin / `group.permission` を持つ役職): メンバーごとに `view` / `edit` / `manage` を
    `group_member_levels` に保存する。行が無いメンバーは `edit` として扱う。
  - 実効権限 = 役職の権限 ∩ グループ段階。owner と Admin は常に全権限、guest はなし。
  - `member.approve` / `member.suspend` / `role.manage` / `org.manage` は Admin 固定で、カスタム役職には割り当てられない。
  - エクスポートは役職の権限 (`export.run`) で決める。初期値は一般役職に付与しない。
- グループなしのコンテンツは廃止。既存行は `g1` に移行し、`group_id` はアプリ層で必須。
- 停止 (`suspended`) は即座に API 403。再有効化はオーナーのみ。
- セッションは httpOnly cookie。全 API で認証と `emailVerified` をチェック。

## データモデル (D1)
- `users` (id, email, name, role, status, email_verified, ai_enabled, created_at)
- `tasks` (id, title, description, status[todo|doing|done], priority[high|medium|low], due_date[YYYY-MM-DDTHH:mm (JST)], position, created_by, created_at, updated_at, deleted_at)
- `task_assignees` (task_id, user_id) — タスクの担当者 (複数)。`tasks.assignee_id` は旧列で 0012 で移行済み
- `decisions` (id, title, body, decided_at, pinned, created_by)
- `events` (id, title, starts_at, ends_at, location, description)
- `attendance` (event_id, user_id, status[yes|no|maybe], comment)
- `messages` (id, conversation_id, sender_name, body, sent_at, source_file_key, imported_by)
- `minutes` (id, title, held_at, event_id, body_markdown, source_file_key, created_by)
- `attachments` (id, r2_key, filename, content_type, size, labels, indexed_at, uploaded_by)
- `file_chunks` (id, file_id, group_id, chunk_index, text, char_count, kind, created_at)
- `search_cache` (key, group_id, payload, created_at)
- `tally_connections` (user_id, api_key, form_id) — アカウントごとの Tally 連携
- `tally_snapshots` (id, user_id, form_id, fetched_at, payload)
- `notifications` (id, user_id, type[task_assigned|task_due|task_due_changed|task_overdue|news_posted], payload, read_at)
- `organizations` (id, name, description, invite_code[unique], created_by, created_at, updated_at)
- `organization_roles` (id, org_id, name, permissions[JSON], position, is_admin) — 組織ごとの役職
- `organization_members` (org_id, user_id, role_id, status[pending|active|suspended]) — PK (org_id, user_id)
- `group_member_levels` (group_id, user_id, level[view|edit|manage]) — グループ内の段階
- `audit_logs` (id, actor_id, action, entity_type, entity_id, before, after, created_at)
- `sessions` / `accounts` (better-auth)

組織の分離は `groups.org_id` / `news.org_id` で行う (グループに紐づくコンテンツは親グループの組織に従う)。
`role_permissions` は廃止し `organization_roles.permissions` に統合した (`0027_organizations.sql`)。
論理削除は `deleted_at`。参照は常に `deleted_at IS NULL`。
`tasks` / `decisions` / `events` / `attachments` / `messages` / `minutes` / `file_chunks` の
`group_id` はアプリ層で必須 (グループなしのコンテンツは持たない)。DB 列は nullable のままで、
migration は既存行を `g1` に埋める (`file_chunks` は親 attachment のグループに合わせる)。

## リアルタイム同期
- `GET /api/ws` → TeamRoom DO に接続。
- mutation は DO 経由で直列化してから D1 に書き込み、`{entity, id, action}` を broadcast。
- クライアントは該当データのみ再取得 (楽観更新はしない)。
- 再接続時は全量再取得。件数が小さいため差分同期は作らない。
- D1 が正。DO は状態を持たず、順序保証と配信だけを担う。

## ロールバック (「Git 機能」)
- 全 mutation が `audit_logs` に before/after を記録する。
- ロールバック = 逆操作を**新しい mutation** として適用する。履歴は消さない。
- create の取り消し = 論理削除、delete の取り消し = 復元、update = before を再適用。
- 対象: task / decision / event / attendance / attachment メタデータ。ファイル本体と認証は対象外。
- UI は `/history`。オーナーのみ実行可能。

## 画面
- `/login`、メール確認待ち、停止の各画面
- `/join/:code` 招待リンク: 未ログインなら参加の案内を出し、ログイン / 登録後に同じリンクへ戻る
  (コードは画面に引き継ぐ)。ログイン済みで未所属なら、コードを入力済みのオンボーディングを出す。
- オンボーディング (組織が無い人): グループを作成 / 招待コードまたは招待リンクで参加 / 承認待ち / 停止中
- `/members` (Admin): 組織メンバーの承認・停止・役職割当、招待コードの発行、招待リンクのコピー。
  owner は全アカウントの一覧
- `/` Kanban (予定 / 進行中 / 完了)
- `/decisions`, `/events`, `/members`, `/files`, `/history`, `/settings`
- `/logs` 議事録 (Notion リンク) の一覧
- 全ページ右上に「決定事項」固定ボタン → 最新5件のドロワー

## 機能と受け入れ条件
1. **Kanban**: カードに期限 (JST の日時)・優先度・担当 (複数)。ドラッグ&ドロップで移動し、他ユーザーへ1秒以内に反映。フィルタは担当・優先度・期限切れ。追加/編集/削除は手動。
2. **決定事項**: 一覧・詳細・ピン留め。全ページから最新5件を開ける。
3. **出欠**: イベント作成、メンバーが yes/no/maybe で回答、集計表示。
4. **議事録**: Notion で作成した議事録のリンクを登録する。タイトル・開催日・イベント紐付け・概要 (任意) を入力し、一覧から Notion へ外部ジャンプできる。キーワード・期間で絞り込める。
5. **ファイル**: アップロード (上限 25MB)、一覧、ラベル付け。
6. **Tally**: 手動更新ボタンで取得、最終取得日時を表示、結果をスナップショット保存。
7. **通知**: アプリ内通知のみ。タスクの担当・期限変更、期限超過、お知らせ投稿が対象。
8. **LLM ラベリング**: アップロード時に Workers AI (Clef-flash) でラベル候補を生成し、人間が確定。失敗時はキーワード候補。
9. **Markdown エクスポート**: チェックボックスで対象を選び、時系列の markdown を出力。
10. **go-with-me**: グループのファイル本文を検索し、関連する抜粋を Markdown でコピーする。D1 の LIKE で候補を絞り、Clef-flash で上位 10 チャンクを並べ替える。24 時間キャッシュし、ユーザーごとに AI をオフできる。手動ラベル付きファイルはラベリングに送らない。
11. **権限**: 組織設定 (Admin) で役職ごとの権限、グループ設定 (Admin / `group.permission`) でメンバーごとの `閲覧のみ` / `編集可` / `管理可` を設定する。実効権限は両者の積で、mutation は `can()` で判定し拒否は 403。エクスポートは役職の権限で決める。グループなしのコンテンツは廃止し、既存は `g1` に移行する。
12. **組織 (マルチテナント)**: 初回ログインで組織を作成するか招待コードで参加する。データは `groups.org_id` / `news.org_id` で組織ごとに分離する。

## マイルストーン
- **M0 足場** (実装済み): Workers + React + D1、better-auth、Resend メール認証、オーナー承認、Kanban の CRUD。完了条件: 登録 → メール確認 → 承認 → タスク操作が通る。
- **M1 中核** (実装済み): Kanban + 決定事項 + audit_logs + リアルタイム同期。完了条件: 2ブラウザ間で1秒以内に反映、履歴から1操作を戻せる。
- **M2 チーム運営** (実装済み): 出欠 + メンバー管理 + 議事録の共有。
- **M3 情報集約** (実装済み): ファイル + Tally + 通知。
- **M4 自動化** (実装済み): LLM ラベリング + markdown エクスポート。
- **M5 go-with-me** (実装済み): ファイル本文の検索 + Clef-flash + D1 LIKE + 24h キャッシュ + ユーザーごとの AI オフ + 手動ラベルの尊重。カスタムラベルモデルは Phase 2 で未実装。
- **M6 権限** (実装済み): `role_permissions` + `group_member_levels` + `src/shared/permissions.ts` の解決器、API / 画面の `can()` 判定、グループ必須化と `g1` への移行。
- **M7 組織** (実装済み): `organizations` / `organization_roles` / `organization_members`、オンボーディング、役職 CRUD、owner の不可視化、`groups.org_id` / `news.org_id` による組織分離。完了条件: 別組織のデータが見えない、招待コードで参加 → 承認で利用開始、が通る。
- **M8 すべての小さいグループへ** (実装済み): 招待リンク `/join/:code`、組織ごとの招待承認モード
  (`invite_approval` = `manual` / `auto`)、少人数のうちに招待を促すメンバー画面の案内、
  ランディングの思想セクション。完了条件: 招待リンクから参加できる、`auto` のグループは承認なしで
  `active` になり管理者に通知が届く、が通る。

## 組織 (マルチテナント) の決定事項
- 1 ユーザーが同時に所属できる組織は 1 つ (v1)。スキーマは複数所属を許す形にしてある。
  組織作成は未所属のときだけ、参加リクエストは既に所属があると 409、承認は相手が別組織で active だと 409。
- 招待コードは 10 桁の英数字 (推測困難)。Admin がいつでも再発行できる。
- 招待はコードとリンクの 2 経路。リンクは `/join/<code>` で、参加画面から
  `POST /api/orgs/join` を呼ぶ。コードを目視入力する必要はない。
- 参加の承認は組織ごとの `organizations.invite_approval` で決める。
  - `manual` (既定): これまで通り `pending` で参加し、Admin が承認する。Admin には
    `org_join_request` が届く。
  - `auto`: 身内だけで使う小さいグループ向け。参加した時点で `active` になり、
    管理者には事後通知 `org_member_joined` が届く (承認操作は不要)。
  - 変更は Admin の組織設定 (`PATCH /api/orgs/:id` の `inviteApproval`)。既定は安全側の `manual`。
  - `auto` でも、別組織で `active` の人は 409 `already_joined` で弾く (1 ユーザー 1 組織は維持)。
- 少人数のうちは、メンバー画面に「あと N 人で、このグループがはじまります」と招待リンクの
  コピーを出す。人数を急かさず、招待の手段だけを手元に置く。
- コンテンツの組織分離は `groups.org_id` / `news.org_id` で行う。`account_plan.md` は
  「v1 ではデータ分離を後回し」としていたが、公開すると全組織が全グループを共有してしまうため
  分離を実装した (各コンテンツは親グループ経由で組織に従う)。
- owner は運営として全組織のデータを閲覧・ロールバックできる。メンバー一覧などの UI には出さない。
  owner も組織に所属していればグループ一覧などはその組織に絞られ、所属が無いときだけ全グループを見る。
- 組織の「全体」グループは `is_public` で作成し、承認直後のメンバーも最初から使えるようにする。
- アカウントの停止は owner のみ、組織からの停止は Admin (`member.suspend`)。
- 組織の削除は `DELETE /api/orgs/:id`。Admin はメンバーが自分だけのときだけ削除でき
  (2 人以上は 400 `org_not_empty`)、owner は任意の組織を削除できる。グループ・お知らせ・役職・
  所属は一緒に消し、グループ配下のコンテンツ行は既存のグループ削除と同じく残す (到達不能になる)。
- 組織を最後の Admin が抜けたまま放置できないよう、退出と削除の両方を UI に用意する。

## 非目標 (初期)
- ネイティブアプリ、多言語、チーム外への公開
- docx / PDF からの本文抽出 (初期は markdown / txt のみ)

## 未決事項 (要回答)
2. 通知手段: アプリ内のみで足りるか、メール/LINE も要るか。
3. 添付ファイルの上限サイズと保存期間。
4. Tally の対象フォームと API キーの管理方法。
5. Experiential Labs (Jev) API の仕様・認証方式 (未確認)。
6. 実際のメンバー数と同時利用のピーク。

## リスク
- Experiential Labs / Tally の API 仕様が未確認。M3〜M5 の見積もりは実 API 確認後に確定する。
- D1 の同時書き込みは DO 直列化で緩和するが、DO 単一インスタンスが性能上限になる。規模拡大時に分割を検討。


# TODO-01
- メール認証も選べるようにして
- guest@example.com でログインするとパスワード無しでプレビューページ(/preview)へ。このアドレスはguestロールで、他のページはすべて表示不可。未承認のguestは待機画面のみ。
- UIはすべてhttps://developer.apple.com/design/human-interface-guidelines/ 準拠で。
- リンク追加ダイアログ自体のデザイン刷新
- タスク追加・編集画面をTodoistライクに
- 文章編集画面はNotionライクで、マークダウン記法のブロック追加ボタンを作ってパワフルな編集システムにして。もちろんUndoRedoも。
- 文章はオートセーブで。
- 上部にあるタブ(ボード、決定事項、・・・)を左に移動。普段はアイコンのみでの表示で。モバイルは使いやすくして
- 画面右端の決定事項ボタンの削除
- すべてのボード要素へラベル機能を追加(Jevか機械学習で自動ラベリングもしたい)
- 階層で、/:紹介や使い方を書いたホーム、/login：ログイン、/home: 全体へのお知らせなど、/groups/(n):チームn番の中身を表示。
- 一般メンバーは、/groupsのうち割り当てられたものしかアクセス不可。ファシリテーターはすべて可能。

# TODO-02

1. アカウント削除（マイ設定）
サーバー
- DELETE /api/me を追加（requireUser）。本文の email がログイン中のメールと一致しなければ 400。
- オーナーは 400 cannot_delete_owner（譲渡機能がないため）。
- ユーザー行は残して匿名化:
- name → 「退会したユーザー」
- email → deleted-<id>@deleted.invalid（到達不能・一意）
- image → null、status → suspended、aiEnabled → false
- session と account を削除してログイン手段を消す。通知とグループ所属も削除。
- タスクの assigneeId は null に。出欠・タスク・ファイル・議事録・決定などのコンテンツは残す。
- 履歴に user / delete を記録。ロールバックは不可（サーバーで拒否、履歴画面で「戻す」を出さない）。
- /api/admin/users から退会済み（@deleted.invalid）を除外。
UI（マイ設定）
- 危険区域カードに「アカウントを削除」ボタン。
- 確認ダイアログで自分のメールアドレスを入力させ、一致するまで削除ボタンを無効化。
- 削除後は window.location.assign("/") でリロード（セッションはサーバー側で消える）。
- オーナーにはボタンを出さず「オーナーは削除できません」と表示。
2. ニックネーム変更（マイ設定）
- meSettingsInput を { aiEnabled?, name? }（少なくとも1つ必須）に変更。
- PATCH /api/me で name を trim・1〜50文字で更新。aiEnabled と同時でも可。
- マイ設定にプロフィールカード（テキスト欄＋保存）。保存後 onUserChanged で即反映。
3. 管理画面の ID 表示
- MemberSection の各行、メールの下に member.id を等幅・小さめで表示。
4. ボードの絞り込み削除
- Board.tsx の担当/優先度/ラベル/期限切れのみの Stack を削除。
- 関連する assignee / priority / label / overdueOnly / allLabels / visible も削除し、列には tasks をそのまま渡す。
- 不要になる Checkbox / FormControlLabel の import を削除。サーバー変更なし。
触るファイル
- src/worker/index.ts（DELETE /api/me、PATCH 拡張）
- src/worker/validation.ts
- src/worker/routes/admin.ts
- src/worker/routes/history.ts
- src/shared/domain.ts（監査種別に user、退会メール接尾辞）
- src/client/PersonalSettingsPage.tsx
- src/client/sections/MemberSection.tsx
- src/client/Board.tsx
- src/client/HistoryPage.tsx
- test/validation.test.ts
マイグレーションは不要です。確認は npm run typecheck && npm test && npm run build。
追加で、メンバーをidで検索も含めて

# TODO03
同時編集
Tallyはアカウントごとに連携
Googleカレンダと連携して、自分がアサインされている期限付きタスクと出席予定のイベントを表示

# TODO-04
LLMと連携して操作 (外部 LLM からアプリを操作する API)
- アプリ内で LLM は動かさない。ChatGPT (Custom GPT の Actions など) が個人 API トークンで /api/ext/* を呼んで操作する。
- 操作対象はタスク作成・更新、イベント作成・更新、自分の出欠登録。読み取り (me / members / tasks / events) も LLM の文脈解決用に提供。
- トークンはマイ設定で発行/失効。形式は oclabo_ + 43 桁、DB には SHA-256 ハッシュのみ保存、発行時に一度だけ表示。
- 権限チェック (can())・監査 (audit_logs)・同期 (broadcast)・通知は内部 API と同じ service 関数を共用。
- OpenAPI スキーマを GET /api/ext/openapi.json で配布 (Bearer 認証の定義入り)。GPTs Actions の API Key 認証で使う。
- verifyOrigin は対象外 (Bearer トークンのみでクッキーを使わないため CSRF 対象外)。担当者は members API で ID 解決。出欠は本人分のみ。
- 退会時はトークンを削除。発行は 1 ユーザー 10 個まで。API の仕様変更は src/worker/openapi.ts に反映する。
- TODO-04 追加 (アプリとして連携): ChatGPT と Claude に絞った「連携」タブ (/home?tab=integrations)。
- ワンクリック接続: 「連携する」ボタンでサービス専用トークンを発行し、必要な URL・トークンをクリップボードへコピー、各サービスの設定画面 (ChatGPT は設定のプラグイン / Developer mode、Claude は設定のコネクタ) を自動で開く。開いた画面への貼り付けだけで連携完了。カードには接続状態 (最終利用) と解除を表示。
- ChatGPT も Claude と同じ MCP カスタムコネクタ方式 (ブラウザ版・有料プラン、Developer mode + 認証なし) で接続する。
  従来の GPT エディタの Actions (OpenAPI スキーマ + API Key) は、Setup ダイアログに代替手段として案内のみ。
- 3 連携 (ChatGPT / Claude = LLM_EXT、Tally) は機能フラグで封鎖: vars の `LLM_EXT_ENABLED` / `TALLY_ENABLED` が
  "true"/"1" のときだけ有効 (未設定・"false" は無効)。無効時は連携タブの該当カード・アンケートの Tally 取り込みを非表示にし、
  /api/ext (スキーマ配布込み)・/api/me/api-tokens・/api/tally・/api/surveys/from-tally は 404。
  クライアントは /api/health の features オブジェクトで有効判定する。
- Claude 向けに MCP サーバー (POST /api/ext/mcp, Streamable HTTP・ステートレス・JSON-RPC) を実装。ツールは REST と同一の service 関数 (権限・監査・同期込み)。ヘッダーを設定できない MCP クライアント向けに ?token= のフォールバックも許可 (可能なら Bearer ヘッダー)。
- 汎用トークン管理カード (マイ設定) は連携タブに統合して削除。
- 連携タブはマーケットプレイス風のプラグイン一覧: ChatGPT / Claude / Google カレンダー / Tally を
  統一カード (アイコン・状態チップ・説明・操作ボタン) で提示。Google カレンダーと Tally の設定は
  マイ設定から連携タブへ移動 (plan TODO03 の両連携もここで設定)。Tally の設定は「設定」ダイアログで
  API キーとフォーム ID を入力、自由回答のプレビューも表示。
