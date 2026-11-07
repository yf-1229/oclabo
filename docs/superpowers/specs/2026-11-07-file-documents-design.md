# ファイル文書化 + ボード配置 + Markdown 連結コピー 設計

日付: 2026-11-07

## 目的
- 予定/進行中/完了の各列にファイルを並べ、全員が状況を把握できるようにする。
- ファイルを Markdown で編集できる専用画面を用意する（アップロード由来も可）。
- スプレッドシートは中身を読み取り専用の表でプレビューする。
- Google スプレッドシート等の共有リンクをタイトル付きでボードに置き、クリックで開く。
- ファイルタブで複数選択した内容を、AI に貼れる Markdown として連結コピーする。

## ゴール
- `attachments` を「タスクと同じステータスを持つ文書/リンク」に拡張する。
- テキスト系ファイルと PDF はアップロード時に本文を取り込み、編集可能にする。
- 画像は編集不可。スプレッドシートは編集不可だが表プレビュー可能。
- リンク項目（タイトル + URL）をアップロードせず作成できる。
- ボードの各列にタスクとは別の「ファイル」小見出しで表示し、ドラッグで列移動できる。
- 「ファイル」タブにチェックボックスと「Markdownコピー」を追加する。
- 新規 Markdown 文書の作成（空文書 → 編集画面で名前と本文を入力）。

## 非ゴール
- 画像 OCR、スプレッドシートのセル編集。
- xls / ods のプレビュー（未対応としてダウンロードのみ）。
- Word/PowerPoint/ZIP 等の本文抽出（編集不可の添付として扱う）。
- ファイルの手動並び替え（列内は新しい順）。
- 議事録・ログ機能の変更。

## 制約
- Cloudflare Workers + D1 + R2。本文は D1 に保存（議事録と同じ方式）。
- 追加依存:
  - `unpdf` — PDF テキスト抽出（Worker 側）。
  - `read-excel-file` — xlsx の表プレビュー（クライアント側、動的 import）。
- クライアントは React + MUI。追加の UI ライブラリは入れない。
- `npm run typecheck && npm test && npm run build` を通す。

## データモデル（migrations/0006_file_documents.sql）
`attachments` に追加:
- `body_markdown TEXT` — 本文。NULL = 編集不可。
- `status TEXT NOT NULL DEFAULT 'todo'` — `todo` / `doing` / `done`（タスクと同じ値）。
- `updated_at INTEGER` — 既存行は `created_at` で埋める。
- `url TEXT` — NULL 以外ならリンク項目。

`r2_key` は NOT NULL のまま。新規文書は作成時に Markdown を R2 にも保存し、保存のたびに上書きする。リンク項目は `r2_key = ''`（R2 に実体なし。ダウンロードは 404）。

## 本文取り込み（src/worker/files/extract.ts）
- テキスト系（`text/*`, `application/json|xml`, 拡張子 md/txt/json/html/xml/yaml/yml、ソースコード）: UTF-8 デコード。
- PDF（`application/pdf`）: `unpdf` の `extractText`（`mergePages: true`、CJK 用に cMap を unpkg から取得）。
- 画像・スプレッドシート・その他: `null`。
- 上限 200,000 文字。超えたら切り詰めて保存。
- 抽出失敗・暗号化 PDF は `null`（添付のみ）。

## API
- `GET /api/files` — 一覧。`bodyMarkdown` は返さず `editable: boolean` を返す。
- `GET /api/files/:id` — 詳細。`bodyMarkdown` を含む。
- `POST /api/files` — アップロード。本文を抽出して保存。
- `POST /api/files/document` — `{ filename, bodyMarkdown }` で新規文書作成。
- `POST /api/files/link` — `{ title, url }` でリンク項目作成（http/https のみ）。
- `PATCH /api/files/:id` — `{ filename?, bodyMarkdown?, status?, labels?, url? }`。本文更新時は R2 も上書き。
- `GET /api/files/:id/download` / `DELETE /api/files/:id` — リンクは download 404。
- 監査ログの `restore` に新フィールドを追加。

## 画面
### ボード
- 各列のタスクの下に「ファイル」小見出しとカードを表示（新しい順）。
- カードはドラッグで列移動（`text/file-id`）。
- クリック:
  - リンク → 新しいタブで URL を開く。
  - 編集可能な文書 → 専用画面（Markdown 編集）。
  - スプレッドシート → 専用画面（表プレビュー）。
  - それ以外 → ダウンロード。
- リンクカードは「…」メニューから編集（タイトル/URL/ステータス）と削除。
- 追加メニューを「タスク / ファイル（アップロード）/ 文書（新規 Markdown）/ リンク」の4項目に。
- 列下の既存ファイル一覧セクションは削除（列に統合）。

### 専用画面（FileDetailPage）
- ヘッダー: 戻る、ファイル名（編集可）、ステータス選択、保存、ダウンロード。
- 編集可能: 等幅フォントの複数行 Markdown エディタ。
- スプレッドシート: 読み取り専用の表（最大 200 行 × 30 列、超えたら注記）。
  - xlsx: `read-excel-file` を動的 import。
  - csv/tsv: 自前パーサ（引用符対応）。
  - xls/ods: 「プレビュー未対応」+ ダウンロード。
- 未保存の変更がある状態で戻る場合は確認。

### ファイルタブ
- 各行にチェックボックス。上部に「Markdownコピー (n)」。
- 行のファイル名/編集アイコン:
  - リンク → 新しいタブで開く。
  - 編集可能・スプレッドシート → 専用画面。
- 既存のアップロード・ラベル・ダウンロード・削除は維持。
- リンク行にも削除と開くボタンを出す。

## 連結コピー形式（src/shared/files.ts）
```
## ファイル名

本文

---

## 次のファイル名

本文
```
- リンク項目は `## タイトル` + `URL: https://...` として含める。
- 本文も URL もないファイル（画像・xls 等）は除外し、除外件数を通知に表示。
- `navigator.clipboard.writeText`。失敗時はエラーメッセージ。

## テスト
- `test/files.test.ts`:
  - 連結形式（0件/1件/複数件/本文なし除外/リンク）。
  - `parseDelimited`（引用符・カンマ入り・改行）。
  - テキスト判定（画像・スプレッドシート除外）。
- 抽出・UI は typecheck/test/build と手動確認で担保。

## リスク
- `unpdf` / `read-excel-file` のバンドル互換性。失敗時は PDF を編集不可、xlsx をダウンロードのみにフォールバック（機能は止まらない）。
- CJK の cMap を unpkg から取得するため、オフライン環境では日本語 PDF の抽出が欠ける。
- 200,000 文字超・200 行超は切り詰め（AI 貼り付け/表示用途を優先）。

## 追加要件 (2026-11-07 追記)
- 手動の並び替え: `attachments.position` を追加し、列内のファイルをドラッグで並び替える。列の空白へドロップで末尾、他カードへドロップでその直前。位置は `PATCH /api/files/order` `{ status, ids }` で確定する（bulk、原子的）。
- リンクのファビコン: Google favicon サービスからホストの favicon を表示。取得失敗時はリンクアイコンにフォールバック。
- 画像プレビュー: FileDetailPage で `image/*` を `<img>` 表示。

