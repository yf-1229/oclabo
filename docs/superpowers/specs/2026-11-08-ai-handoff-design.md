# go-with-me: 関連ファイル検索・チャンクコピー・一斉ラベリング

## 意図と理由
チームの過去資料を ChatGPT などの外部 AI に渡したいとき、今はファイル一覧から探して
手でコピーするしかない。トピックを入力すると関連度の高いファイルと抜粋が出て、
出典と区切りが分かる 1 つの markdown としてまとめてコピーできるようにする。
あわせて、本文からラベル候補を一斉に作り、ファイル整理を進める。
この自動ファイル呼び出し機能を **go-with-me** と呼ぶ。

- **誰のため**: グループのメンバー。外部 AI に資料を渡して壁打ち・要約・調査をする人。
  owner / facilitator は一斉ラベリングも使う。
- **成功条件**: グループの「go-with-me」タブでトピックを入力すると関連ファイルと抜粋が
  関連度順に出る。選んだ抜粋を、ファイル名・出典・チャンク区切り付きの 1 つの markdown
  としてコピーできる。コピー前に合計文字数が分かる。ラベル未設定のファイルに本文由来の
  候補を一斉に付けられる (確定は人間)。グループ外のファイルは絶対に出ない。
  AI 未設定のローカル開発でもキーワード検索で動く。
- **コスト条件**: Workers AI の無料枠 (10,000 Neurons/日) 内で動くこと。
  Vectorize / 埋め込み / reranker は使わない。

## ゴール / 非ゴール / アンチゴール
- **ゴール**: 専用の「go-with-me」画面。キーワード候補の絞り込み + Clef-flash による
  関連度判定。チャンク単位の選択と markdown コピー。本文由来の一斉ラベリング (提案のみ)。
  既存ファイルの再インデックス。ユーザーごとに AI を使わない設定ができる。
  AI を使わない場合はキーワード検索だけになり、コピーはチェックボックスで手動選択する。
- **非ゴール**: 外部 AI への自動送信・チャット機能。ラベルの自動確定。
  画像・スプレッドシート・Office の本文抽出。グループをまたぐ検索。
  トークン数の厳密な計算 (文字数の概算のみ)。リアルタイム共同編集。
  ベクトル検索 / 埋め込み。
- **アンチゴール**: 関連度の低いファイルを大量に混ぜて ChatGPT のコンテキストを埋める。
  グループ外の情報が混ざる。索引が古いまま古い内容をコピーする。
  無料枠を超えて課金が発生する。

## 制約
- Cloudflare Workers + D1 + R2。追加の AI は Workers AI の `AI` binding のみ。
- **Workers Free 前提**。無料枠を超えた場合は課金ではなくエラーになる。
- モデルは `@cf/cloudflare/clef-flash` (9B、24,576 トークン、Zero data retention)。
  料金は 3,455 Neurons / 100 万入力トークン。10,000 Neurons/日 = 約 289 万トークン/日。
- 第2候補として Experiential Labs の `/v1/systemone` (Clef-flash) を使う。
  無料枠は 1M トークン/日、10 RPM、250K TPM。`LLM_SYSTEMONE_URL` と
  `LLM_API_KEY` が設定されているときだけ有効。Workers AI の失敗・上限超過時に使う。
- ユーザーごとの `aiEnabled` 設定 (既定 true)。false のユーザーは Clef を呼ばず、
  キーワード検索と手動選択だけを使う。
- 既存の `bodyMarkdown` 抽出 (最大 20 万文字) を使う。
- 既存のラベル提案フロー (`suggestedLabels`、人間が確定) を維持する。
- グループ分離は既存の `canAccessGroup` / `assignedGroupIds` / `seesAllGroups` に従う。
- ローカル開発で AI 呼び出しが失敗してもキーワードスコアで動く。
- `npm run typecheck && npm test && npm run build` が通ること。
- `compatibility_date` は変えない。

## 検討した案と選択
- **A: D1 の LIKE 候補絞り込み + Clef-flash 関連度判定 (採用)** — 追加インデックス不要。
  日本語の 2 文字キーワード (会議・予算など) も `LIKE` なら拾える。Clef-flash は
  「関連しているか」を確率で返し、無料枠内で収まる。実装も小さい。
- B: Workers AI 埋め込み + Vectorize — 意味検索はできるが、Vectorize の
  「保存ベクトル数 × クエリ数」で無料枠を超えやすい。index 作成も増える。却下。
- C: D1 FTS5 (trigram) + Clef — FTS5 の trigram は 3 文字未満の語を単独で拾えない。
  日本語の 2 文字キーワードが多いので不利。却下。
- D: 外部 LLM に全ファイルを渡す — コスト・速度・プライバシーで不利。却下。
- UI は「専用の go-with-me 画面」を採用。検索 API は後で編集画面の自動候補に再利用できる。

## 設計

### 1. データモデル
- `file_chunks` (新規)
  - `id` text PK (`${fileId}:${chunkIndex}`)
  - `file_id` text not null, FK `attachments.id` on delete cascade
  - `group_id` text nullable (`attachments.group_id` のコピー)
  - `chunk_index` integer not null
  - `text` text not null
  - `char_count` integer not null
  - `kind` text not null default `body` (`body` | `metadata`)
  - `created_at` integer timestamp not null
  - unique (`file_id`, `chunk_index`), index (`file_id`), index (`group_id`)
- `attachments` に `indexed_at` integer timestamp nullable を追加。
  未設定は「チャンク化待ち」。
- `user` に `ai_enabled` integer boolean not null default true を追加。
  `SessionUser` と better-auth の `additionalFields` にも `aiEnabled` を追加する。
- `search_cache` (新規、24時間キャッシュ)
  - `key` text PK (正規化した query + groupId + labels + aiEnabled の SHA-256)
  - `group_id` text nullable
  - `payload` text not null (検索結果 JSON)
  - `created_at` integer timestamp not null
  - index (`group_id`), index (`created_at`)
- `src/worker/db/schema.ts` に `fileChunks`、`indexedAt`、`aiEnabled` を追加。
- `migrations/0010_go_with_me.sql` で作成。
- FTS5 / Vectorize のテーブルは作らない。

### 1.5 ユーザー設定 (AI を使う / 使わない)
- `PATCH /api/me` (requireUser) で `{ aiEnabled: boolean }` を更新する。
  `user.aiEnabled` を D1 に保存し、`SessionUser` にも含める。
- 設定画面は `HomeHub` に「マイ設定」タブを追加し、全メンバーが使えるようにする。
  既存の owner 専用「全体設定」は残す。
- 「AIを使う」スイッチを置く。オフのとき:
  - `go-with-me` の検索は Clef を呼ばず、`scoreKeywordChunks` のキーワード検索だけ。
  - 結果のチャンクは自動選択せず、チェックボックスで手動選択してコピーする。
  - 一斉ラベリングは Clef を使わず、`suggestLabelsByKeyword` のキーワード候補だけ。
  - 画面に「AIはオフです。キーワード検索で表示しています。」と出す。
- サーバ側でも `c.get("user").aiEnabled` を確認し、false なら Clef を呼ばない
  (クライアントの表示だけに頼らない)。

### 1.6 ラベル選択と手動ラベルの扱い
- `GET /api/go-with-me/labels?groupId=...` でグループのラベル一覧 (件数付き) と
  既定の分類を返す。go-with-me 画面の上部でラベルを複数選択できる。
- **手動ラベルは正**。`labels` が空でないファイルは、ラベリングのために AI / ML に
  送らない。検索でも、選択ラベルに一致する手動ラベル付きファイルは AI を呼ばずに
  そのまま返す (`source: "manual"`)。
- ラベルが空のファイルだけを AI に送る (`source: "ai"`)。
- ラベル未選択のときはテキスト検索。手動ラベル付きファイルはキーワード一致だけで
  返し (`source: "keyword"`)、ラベルなしファイルだけ Clef で関連度判定する。
- 一斉ラベリングの対象は `labels = '[]'` のファイルだけ。選択ラベルがあるときは、
  そのラベルを候補として Clef に渡す。手動ラベルは上書きしない。

### 2. チャンク分割 (`src/shared/ai.ts`)
- `chunkMarkdown(text: string): Chunk[]`
- 見出し・空行でブロックに分け、1,500〜2,000 文字を目安にまとめる。
  1 ブロックが 2,000 文字を超える場合は文末 (`。` `！` `？` 改行) で切る。
- 50 文字未満の断片は前後に結合。最大 100 チャンク。打ち切った場合は
  `truncated: true` を返す。
- 本文がないファイル (画像・表・リンク) は、ファイル名・ラベル・URL から
  `metadata` チャンクを 1 つ作る。
- 純粋関数 (`chunkMarkdown` / `buildAiBundle` / `searchTerms` / `scoreKeywordChunks` /
  `mergeLabels`) はすべて `src/shared/ai.ts` に置き、Vitest でテストする。

### 3. 索引化 (`src/worker/ai/index.ts`)
- `indexFile(env, fileId)`:
  1. `attachments` から本文・ラベル・URL・groupId を取得。
  2. 既存の `file_chunks` を削除。
  3. チャンク分割して `file_chunks` に insert。
  4. `attachments.indexed_at` を更新。
- AI 呼び出しは索引化では行わない (コスト 0)。チャンク化だけ。
- アップロード / 本文更新 / ファイル名更新 / ラベル更新の後に
  `c.executionCtx.waitUntil(indexFile(...))`。1 ファイルずつ処理する。
  `indexFile` の冒頭で `deletedAt` を再確認し、削除済みなら何もしない。
  あわせて `search_cache` の該当グループと `group_id IS NULL` を削除する。
- 論理削除 (`deletedAt`) では FK cascade が効かないため、削除時に `file_chunks` を
  明示的に消し、`indexed_at` を null に戻す。復元時は再索引する。
  `routes/history.ts` の rollback 後に、削除なら `deleteFileChunks`、復元なら
  `indexFile` を呼ぶ。
- `POST /api/go-with-me/reindex` (owner / facilitator、`requireStaff`): `indexed_at` が
  NULL のファイルを 3 件ずつ処理し、残件数を返す。処理済みは `indexed_at` が入るので、
  次のリクエストは次の 3 件を拾う。1 回の実行上限を 100 ファイルにし、クライアントが
  残件数 0 になるまで繰り返す。D1 の 1 リクエスト 50 クエリ制限に収めるため、
  3 ファイルずつにし、挿入は 10 行ずつまとめる (10 行 × 8 列 = 80 パラメータ)。
- `GET /api/go-with-me/status`: 索引済み / 未索引の件数。`deletedAt` は除外し、
  アクセス可能なグループと `group_id IS NULL` のファイルを数える。

### 4. 検索 (`src/worker/ai/search.ts`, `POST /api/go-with-me/search`)
- 入力: `{ query: string, groupId?: string | null, labels?: string[], limit?: number }`。
  query は 0〜2,000 文字。`labels` は最大 10 個。query と labels の両方が空なら 400。
  `limit` は**ファイル数**で既定 20。
- **24時間キャッシュ**: 正規化した query + groupId + labels + aiEnabled + アクセス可能な
  グループ範囲 (scope) + limit の SHA-256 をキーに `search_cache` を引く。scope は
  `groupId` 指定時はその ID、未指定時は owner/facilitator なら `all`、member なら
  割り当てグループ ID のソート済み結合。24時間以内のヒットは AI を呼ばずに返す
  (`cached: true`)。
  ファイルの作成・更新・削除・ラベル変更で、そのグループと `group_id IS NULL` の
  キャッシュを削除する。
- グループアクセス確認。`groupId` 指定時は `canAccessGroup`。
  未指定なら `visibleGroups` と同じ考え方でアクセス可能なグループ ID を集める
  (owner / facilitator は全グループ。`assignedGroupIds` だけに頼らない)。
  `group_id IS NULL` のファイルは全員に含める。
- **候補の絞り込み (D1、コスト 0)**:
  - `searchTerms(query)` で検索語を作る。NFKC 正規化 → 空白・句読点で分割 →
    2 文字以上の語を最大 8 個。CJK の連続文字列は 2-gram も作る
    (例: `予算会議` → `予算`, `算会`, `会議`)。全文も 2 文字以上なら含める。
    各語は UTF-8 で 48 バイトに切り詰め、`%` と `_` をエスケープする
    (D1 の LIKE パターン上限 50 バイト対策)。
  - `file_chunks` と `attachments` を join し、`deletedAt IS NULL` と
    グループ条件 (`group_id IN (...) OR group_id IS NULL`) を付ける。
  - `text` / `filename` / `labels` のいずれかに各語の `LIKE '%語%'` が当たる行を
    最大 200 行取得し、1 ファイルあたり最大 5 チャンクに絞る。
  - 取得した最大 200 行を `scoreKeywordChunks` で並べ、**Clef に送るのは上位 10 件だけ**にする。
  - 手動ラベル付きファイルは Clef に送らない。選択ラベルに一致すればそのまま返し、
    一致しなければ除外する。Clef に送るのは `labels = '[]'` のファイルだけ。
  - 候補が 5 件未満なら、アクセス可能なグループの直近 50 チャンクに広げる
    (自然文の質問対策)。
- **Clef-flash による関連度判定 (AI)** (`c.get("user").aiEnabled` が true のときだけ):
  - キーワードスコア上位 10 チャンクだけを Clef に送る。各チャンクは先頭 1,000 文字まで
    (24,576 トークンに収める。日本語は約 1 文字 = 1 トークン)。
  - `state` に `{ query, chunks: [{ id: "c1", text }, ...] }` を入れる。
    query は state に 1 回だけ書く。
  - `questions` は `c1`〜`c10` のローカル ID ごとに
    `{ type: "noul", instructions: "state のチャンク c1 はクエリと関連しているか?",
    criteria: { true: "関連している", false: "関連していない" } }`。
    ラベルが選択されているときは、選択ラベルごとの `noul` も追加する
    (例: `l_会議` = 「このチャンクはラベル『会議』に当てはまるか?」)。
    ID は Clef の制約 (英数字・`_`・`.`・`-`、100 文字以内) に合わせる。
  - 第1候補: `AI.run("@cf/cloudflare/clef-flash", { model: "clef-flash", state, questions })`。
    返却の `answers[<id>].noul` (0〜1) を関連度として使う。
  - 第2候補: Workers AI が失敗・上限超過したら、`LLM_SYSTEMONE_URL` に
    `{ model: "clef-flash", state, questions }` を POST する (Experiential Labs)。
    無料枠は 1M トークン/日、10 RPM。429 ならキーワードスコアに落とす。
  - 10 件は 1 回の Clef 呼び出しにまとめる (約 1 万トークン)。
  - ラベル選択時は Clef に送るチャンクを最大 5 件にする。質問数は
    5 チャンク × (関連度 1 + ラベル最大 10) = 55 で、Clef の 64 質問上限に収める。
    ラベル選択時は関連度 0.5 以上かつ、選択ラベルのいずれかが確率 0.7 以上の
    チャンクだけを残す。
  - 関連度 0.5 未満は除外。ファイル単位にまとめ、ファイルのスコアは
    最大チャンクスコア。上位 `limit` ファイルを返す。
- **AI がない / 呼び出しに失敗した場合**:
  - `scoreKeywordChunks` で語の出現回数・ファイル名一致・ラベル一致を加点し、
    上位 `limit` ファイルを返す。
  - `env.AI` は binding を追加すると常に存在するため、「未設定」ではなく
    `try/catch` の失敗でフォールバックする。
- 返却: `{ files: [{ id, groupId, filename, labels, url, score, source, truncated,
  chunks: [{ id, index, text, score, charCount, kind }] }],
  indexStatus: { indexed: number, pending: number }, cached: boolean }`。
  `source` は `manual` | `ai` | `keyword`。
- 検索結果は必ず `attachments` と join し、`deletedAt IS NULL` を確認する。
  サーバ側で `attachments.group_id` も再確認する。
- 1 検索あたりの Clef 入力は最大 10 チャンク × 1,000 文字。実際のファイルは平均 500 文字
  程度なので、通常は約 5,000 トークン = 約 17.3 Neurons。無料枠 10,000 Neurons/日なら
  1 日約 578 回。上限の 1,000 文字/チャンクで計算しても約 289 回/日。
  Experiential Labs の無料枠 (1M トークン/日) を足すと、通常は約 200 回/日ぶん上乗せ。
  合計約 578〜778 回/日が目安。Workers Free なので上限超過はエラーになり、課金はされない。

### 5. コピー (`src/shared/ai.ts`)
- `buildAiBundle(query, files, selectedChunkIds, generatedAt): string`。
  `generatedAt` は呼び出し側から渡す (テストしやすくするため)。
- 形式:
  ```
  # go-with-me 資料

  トピック: <query>
  生成: <date>
  <n>ファイル / <m>チャンク / 約<chars>文字

  ---

  ## 1. <filename>

  ラベル: ...
  出典: <url or /groups/...>

  ### 抜粋 1/3

  <text>

  ---

  ## 2. ...
  ```
- 選択はチャンク単位。ファイル単位の「すべて選択」も用意。
- コピー前に合計文字数を表示。`navigator.clipboard.writeText`。
- 純粋関数を Vitest でテストする。

### 6. 一斉ラベリング (`src/worker/ai/labels.ts`, `POST /api/go-with-me/label`)
- owner / facilitator のみ (`requireStaff`)。
- 対象: `labels = '[]'` かつ `suggestedLabels = '[]'` のファイル (未ラベル・未提案のみ)。
  `fileIds` 指定時はその中だけ。`force: true` のときは既存の提案も上書きする。
- 候補ラベル = グループの既存ラベル + 既定の分類
  (`会議` / `議事録` / `予算` / `デザイン` / `開発` / `調査` / `依頼` / `締切`)。
  最大 64 個。超える場合は 64 個ずつに分ける。
- 各ファイルの filename + 先頭チャンク (最大 2,000 文字) を `state` にし、
  候補ラベルごとに `{ type: "noul", instructions: "この資料はラベル『<label>』に
  当てはまるか?" }` を渡す。
- `answers[<label>].noul >= 0.7` のラベルを最大 5 個採用し、`mergeLabels` で
  既存の `suggestedLabels` と重複を除いて統合する (最大 10 個)。
  `labels` は変更しない。結果が空なら上書きしない。
- `c.get("user").aiEnabled` が false のとき、または AI 呼び出しに失敗した場合は
  既存の `suggestLabelsByKeyword` にフォールバック (Clef は呼ばない)。
- 5 件ずつ処理し、残件数を返す。1 回の実行上限を 100 ファイルにし、
  クライアントが繰り返す。
- 1 ファイルあたり約 2,000 トークン = 約 7 Neurons。100 ファイルでも約 690 Neurons。
- UI: go-with-me 画面の下部に「一斉ラベリング」カード。実行 → 進捗 → 提案一覧。
  各ファイルで「すべて確定」または候補を個別に確定。確定は既存の
  `PATCH /api/files/:id` で `labels` を更新。既存の `LabelChips` を再利用。

### 7. UI (`src/client/GoWithMePage.tsx`, `src/client/PersonalSettingsPage.tsx`)
- `GroupView` のタブに `go-with-me` を追加 (ラベル「go-with-me」、
  `AutoAwesomeOutlined`)。全メンバーに表示。
- 画面:
  - ヘッダー: 「go-with-me」と説明「関連ファイルを集めて AI に渡す」。
  - 検索カード: 複数行 TextField、ラベル複数選択 (チップ)、検索ボタン。
  - 結果: ファイルごとのカード。関連度、ラベル、出所バッジ (`手動ラベル` / `AI判定` /
    `キーワード`)、チャンクのチェックボックスと抜粋。ファイル単位の全選択。
    合計文字数。コピーボタン。
  - AI オフ時は関連度の代わりにキーワードスコアを出し、自動選択はしない。
  - 索引状態: 未索引件数と「インデックス再構築」(owner / facilitator)。
  - 一斉ラベリングカード (owner / facilitator)。
- `HomeHub` に「マイ設定」タブを追加 (全メンバー)。`PersonalSettingsPage` に
  「AIを使う」スイッチを置く。外観・アカウント削除は別設計でこのページに追加する。
- モバイルは縦積み。既存の MUI テーマに合わせ、新しいデザインシステムは作らない。
- 空状態: `file_chunks` が 0 件なら「まだ索引がありません。ファイルをアップロードするか、
  再構築してください。」。AI オフなら
  「AIはオフです。キーワード検索で表示しています。」と出す。

### 8. 設定 / 環境
- `wrangler.jsonc`:
  ```jsonc
  "ai": { "binding": "AI" }
  ```
- `src/worker/types.ts`: `AI: Ai; LLM_SYSTEMONE_URL?: string; LLM_API_KEY?: string;`
- `.dev.vars.example` に `LLM_SYSTEMONE_URL=` を追加 (Experiential Labs の
  `/v1/systemone` エンドポイント)。既存の `LLM_API_KEY` を共用する。
- Vectorize の binding / index 作成は不要。
- `npm run types` で `worker-configuration.d.ts` を再生成。
- 既存ファイルは「インデックス再構築」でチャンク化。
- `SECURITY.md` を更新: 「本文は Cloudflare Workers AI (Clef-flash、Zero data retention)
  内でのみ処理する。Experiential Labs を設定した場合だけ、その `/v1/systemone` に
  本文を送る」。既存の「LLM にはファイル名と MIME だけ」は実装に合わせて書き換える。
- README に `AI` binding と無料枠の目安を追記。
- ルートは `goWithMeRoutes.use("*", requireUser)` で認証し、再構築・一斉ラベリングだけ
  `requireStaff` を追加する (`requireStaff` 単体では `c.get("user")` が入らないため)。
- `PATCH /api/me` で `aiEnabled` を更新する。better-auth の `additionalFields` に
  `aiEnabled: { type: "boolean", required: false, defaultValue: true, input: false }` を追加。
- 検索キャッシュは `search_cache` に 24 時間保存する。ファイル変更時に該当グループを
  削除する。期限切れは検索時に無視し、書き込み時に古い行を削除する。
- API のパスは `/api/go-with-me/search`, `/api/go-with-me/reindex`,
  `/api/go-with-me/status`, `/api/go-with-me/label`, `/api/go-with-me/labels` とする。

### 9. 影響範囲
- 新規: `src/shared/ai.ts`, `src/worker/ai/index.ts`, `src/worker/ai/search.ts`,
  `src/worker/ai/labels.ts`, `src/worker/ai/clef.ts`, `src/worker/routes/go-with-me.ts`,
  `src/client/GoWithMePage.tsx`, `src/client/PersonalSettingsPage.tsx`,
  `migrations/0010_go_with_me.sql`, `test/ai.test.ts`
- 変更: `src/worker/db/schema.ts`, `src/worker/types.ts`, `src/worker/index.ts` (route mount,
  `PATCH /api/me`), `src/worker/auth.ts` (additionalFields), `src/worker/routes/files.ts`
  (index hooks), `src/worker/routes/history.ts` (rollback 後の chunk 同期),
  `src/client/GroupView.tsx` (tab),
  `src/client/HomeHub.tsx` (マイ設定), `src/client/App.tsx` (user 更新),
  `src/shared/tasks.ts` (SessionUser), `src/shared/domain.ts` (types), `wrangler.jsonc`,
  `README.md`, `SECURITY.md`, `.dev.vars.example`
- テスト: `chunkMarkdown`, `buildAiBundle`, `searchTerms`, `scoreKeywordChunks`,
  `mergeLabels` の純粋関数。

## リスク
- Clef-flash の無料枠は 10,000 Neurons/日。検索 1 回あたり最大約 34.5 Neurons、
  一斉ラベリング 100 ファイルで約 690 Neurons。通常利用では収まるが、
  乱用されると 1 日の上限に達する。1 回の検索候補は 200 行、Clef に送るのは上位 10 件、
  一斉処理は 100 ファイルで上限を切る。Workers Free なら上限超過はエラーになり課金されない。
  Workers Paid の場合は課金されるため、必要なら日次 cap を追加する。
- Experiential Labs の無料枠は 1M トークン/日、10 RPM。Workers AI のフォールバックに
  使う。429 や失敗時はキーワード検索に落とす。無料枠には $1 のカード確認が必要
  (返金される)。
- Clef-flash のコンテキストは 24,576 トークン。10 チャンク × 1,000 文字ずつに分ける。
  日本語は約 1 文字 = 1 トークンなので、余裕を見てこのサイズにする。
- D1 の `LIKE '%語%'` はインデックスが効かない。`file_chunks` が数千件までは
  問題ないが、増えたら FTS5 (trigram) や専用検索を検討する。
  `shortcut: LIKE 検索。チャンクが 1 万件を超えたら FTS5 / 外部検索に移行する。`
- D1 の 1 クエリ 100 パラメータ / 1 ステートメント 100 KB / 1 リクエスト 50 クエリの
  制限がある。挿入は 10 行ずつ、再構築は 5 ファイルずつ処理する。
- `file_chunks.text` は `attachments.bodyMarkdown` の派生コピー。D1 の容量は増えるが、
  削除時に明示的に消し、`attachments` と同じ寿命にする。
- 論理削除では FK cascade が効かないため、削除時の chunk の明示削除を忘れない。
  `routes/history.ts` の rollback にも同じ処理を入れる。
- `waitUntil` の post-response 制限を避けるため、索引化は 1 ファイルずつ行う。
- 大きいファイルは 100 チャンクで打ち切る。打ち切った場合は UI に注記する。
- ローカル開発で AI が使えない場合のキーワード検索は精度が落ちる。
  `env.AI` の有無ではなく、呼び出し失敗でフォールバックする。
- Clef-flash の判定は確率であり、誤判定がある。ラベルは提案のみ、検索結果は
  チェックボックスで人間が選ぶ。
- 1 ファイルが候補を占めないよう、1 ファイル最大 5 チャンクに制限する。
- 検索の Clef 呼び出しは 10 チャンクを 1 回にまとめる。失敗したらキーワードスコアに落とし、検索全体を 500 にしない。
- `aiEnabled=false` のユーザーは Clef を呼ばない。サーバ側で必ず確認する。
  AI オフ時は検索精度が落ちるが、コピーはチェックボックスで手動選択できる。
- 手動ラベル付きファイルはラベリングのために AI に送らない。検索でも、選択ラベルに
  一致する手動ラベル付きファイルは AI を呼ばずに返す。
- 24 時間キャッシュはファイル変更で無効化する。無効化漏れがあると古い結果を返すので、
  ファイルの作成・更新・削除・ラベル変更のすべてで削除する。
- Workers Free 前提。無料枠を超えると Workers AI がエラーを返す。課金はされない。
  将来 Workers Paid に移る場合は、検索回数・ラベル件数の日次 cap を追加する。

## ビルダーに委ねる部分
- チャンクの正確な文字数・重なりの調整。
- Clef に渡すチャンクの切り詰め文字数 (検索は 1,000 文字、ラベルは 2,000 文字) と、
  候補行数の上限 (200) と Clef に送る件数 (10)。
- 関連度のしきい値 (0.5) とラベルのしきい値 (0.7) の調整。
- UI の細かい配置。
- インデックス再構築のバッチサイズ。


## Phase 2 (今回は実装しない): 自前ラベリングモデル
手動ラベルが溜まったら、Clef に頼らずにラベル候補を出せる軽量モデルを持つ。
- 学習データ: `labels` が空でないファイルの本文チャンクと手動ラベル。
- モデル: 文字 n-gram (2〜3 gram) の Multinomial Naive Bayes かロジスティック回帰。
  ラベルごとの二値分類。Worker 内で学習・推論できる大きさ。
- 保存: モデルを D1 の `ml_models` か R2 に JSON で保存。手動ラベルが一定数増えたら再学習。
- 使う場面: 一斉ラベリング。学習データが少ない間は Clef、増えたら自前モデルに切り替える。
- 検索の関連度判定は引き続き Clef。検索は正解ラベルが無く、学習が難しいため。

### Clef と自前モデルの比較
- **Clef が勝つ点**: すぐ使える (ゼロショット)。学習データ不要。日本語の判定は実測が必要だが、
  初手の精度は期待できる。保守不要。この規模ならコストはほぼ無視できる。
- **自前モデルが勝つ点**: 手動ラベルからチーム固有の語彙を学ぶ。推論コストはほぼ 0。
  データが D1 内に留まる。使うほど改善する。
- **自前モデルが負ける点**: 冷開始 (ラベルごとに例が必要)。学習・評価・再学習・
  バージョン管理の保守。新しいラベルは学習データが無いと判定できない。
- **コスト差**: 500 文字 × 100 ファイルで約 173 Neurons。無料枠 10,000/日なら
  1 日 57 回分。自前モデルにしても金銭的な節約は小さい。価値は「学習」と「制御」。
- **切り替え条件**: 手動ラベル付きファイルが 50 件以上、ラベルごとに 10 件以上、
  ホールドアウトで Clef と同等以上の精度。満たすまで Clef を使う。
- 評価は、手動ラベル付きファイルを 20 件ほど抜き、ラベルを隠して Clef と自前モデルの
  予測を比較する。精度が同等なら、コストとプライバシーで自前モデルを選ぶ。
