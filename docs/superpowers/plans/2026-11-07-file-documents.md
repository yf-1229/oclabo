# ファイル文書化 + ボード配置 + Markdown 連結コピー Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ファイルを各ボード列に表示し、Markdown 編集・表プレビュー・共有リンク配置・AI 用連結コピーを提供する。

**Architecture:** `attachments` に本文/ステータス/URL を追加し、アップロード時にテキスト・PDF を抽出して D1 に保存する。クライアントは共通の `FileDetailPage` で Markdown 編集とスプレッドシートの表プレビューを出し分け、ボードは同じ一覧 API を使って列内にファイルカードを描画する。

**Tech Stack:** React 19, MUI v9, Hono, Drizzle, D1, R2, Vitest, `unpdf`, `read-excel-file`

**Spec:** `docs/superpowers/specs/2026-11-07-file-documents-design.md`

## Global Constraints
- 追加依存は `unpdf` と `read-excel-file` の2つのみ。
- 既存の画面構成・タスク/議事録の挙動は変えない。
- 本文は 200,000 文字上限、表プレビューは 200 行 × 30 列で打ち切り。
- 画像・スプレッドシート・Office 文書は編集不可。PDF とテキスト系のみ編集可。
- このリポジトリは git 管理外なので、計画内の commit 手順は省略する。
- 完了条件: `npm run typecheck && npm test && npm run build` が通る。

## Review Focus
- 200,000 文字を超える本文や巨大な PDF をアップロードしたとき、保存・表示が固まらないか。
- CSV の引用符内カンマ/改行、空セル、CRLF を表プレビューが崩さないか。
- リンク項目でダウンロードや R2 取得を呼んで 500 にならないか（404 で返す）。
- 編集中に戻る/タブ移動したとき、未保存の本文が黙って消えないか。
- ファイルタブで本文なし（画像等）を選択したとき、コピーが空文字にならず除外件数が出るか。

---

### Task 1: 共通ヘルパーとテスト

**Files:**
- Create: `src/shared/files.ts`
- Test: `test/files.test.ts`

**Interfaces:**
- Produces:
  - `type MarkdownSource = { filename: string; bodyMarkdown: string | null; url: string | null }`
  - `buildMarkdownBundle(items: MarkdownSource[]): { markdown: string; included: number; skipped: number }`
  - `parseDelimited(text: string, delimiter: string): string[][]`
  - `isTextualFile(filename: string, contentType: string): boolean`
  - `isSpreadsheetFile(filename: string, contentType: string): boolean`
  - `isXlsxFile(filename: string, contentType: string): boolean`
  - `isDelimitedFile(filename: string, contentType: string): boolean`
  - `SPREADSHEET_EXTENSIONS: readonly string[]`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import {
  buildMarkdownBundle,
  isSpreadsheetFile,
  isTextualFile,
  parseDelimited,
} from "../src/shared/files";

describe("buildMarkdownBundle", () => {
  it("returns empty markdown when nothing is includable", () => {
    expect(buildMarkdownBundle([{ filename: "a.png", bodyMarkdown: null, url: null }])).toEqual({
      markdown: "",
      included: 0,
      skipped: 1,
    });
  });

  it("joins bodies with a markdown rule", () => {
    const result = buildMarkdownBundle([
      { filename: "a.md", bodyMarkdown: "AAA", url: null },
      { filename: "b.md", bodyMarkdown: "BBB", url: null },
    ]);
    expect(result.included).toBe(2);
    expect(result.markdown).toBe("## a.md\n\nAAA\n\n---\n\n## b.md\n\nBBB");
  });

  it("includes links as title plus URL", () => {
    const result = buildMarkdownBundle([
      { filename: "予算", bodyMarkdown: null, url: "https://docs.google.com/spreadsheets/d/x" },
    ]);
    expect(result.markdown).toBe("## 予算\n\nURL: https://docs.google.com/spreadsheets/d/x");
    expect(result.skipped).toBe(0);
  });
});

describe("parseDelimited", () => {
  it("handles quotes, embedded commas and newlines", () => {
    expect(parseDelimited('a,"b,c","d\n e"\r\n1,2,3', ",")).toEqual([
      ["a", "b,c", "d\n e"],
      ["1", "2", "3"],
    ]);
  });
});

describe("file classification", () => {
  it("marks images and spreadsheets as not textual", () => {
    expect(isTextualFile("photo.png", "image/png")).toBe(false);
    expect(isTextualFile("book.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")).toBe(false);
    expect(isTextualFile("notes.md", "text/markdown")).toBe(true);
    expect(isTextualFile("paper.pdf", "application/pdf")).toBe(false);
  });

  it("recognises spreadsheets", () => {
    expect(isSpreadsheetFile("book.xlsx", "")).toBe(true);
    expect(isSpreadsheetFile("data.csv", "text/csv")).toBe(true);
    expect(isSpreadsheetFile("notes.md", "text/markdown")).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- test/files.test.ts`
Expected: FAIL because `src/shared/files.ts` does not exist.

- [ ] **Step 3: Implement `src/shared/files.ts`**

- `buildMarkdownBundle`: include items where `url` or `bodyMarkdown` is non-null; format `## ${filename}\n\n${body}` or `## ${filename}\n\nURL: ${url}`; join with `\n\n---\n\n`; `included` = included count, `skipped` = rest.
- `parseDelimited`: state machine over characters; `"` toggles quoting, `""` inside quotes is a literal quote; delimiter and `\n` end a cell/row outside quotes; ignore `\r` before `\n`.
- `isTextualFile`: `text/*` (except `text/csv`, `text/tab-separated-values`), `application/json|xml|x-yaml|yaml`, and extensions `md, markdown, txt, json, html, htm, xml, yaml, yml, js, ts, tsx, jsx, css, py, rb, go, rs, java, c, cpp, h, sh, sql, ini, conf, log, toml`.
- `SPREADSHEET_EXTENSIONS = ["csv", "tsv", "xlsx", "xls", "ods", "numbers"]`.
- `isSpreadsheetFile`: extension in the list, or content type `text/csv`, `text/tab-separated-values`, or contains `spreadsheetml` / `ms-excel`.
- `isXlsxFile`: extension `xlsx` or content type contains `spreadsheetml`.
- `isDelimitedFile`: extension `csv`/`tsv` or content type `text/csv` / `text/tab-separated-values`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- test/files.test.ts`
Expected: PASS (6 tests).

---

### Task 2: DB スキーマ・マイグレーション・検証・監査

**Files:**
- Create: `migrations/0006_file_documents.sql`
- Modify: `src/worker/db/schema.ts:132-149`
- Modify: `src/shared/domain.ts` (Attachment 型)
- Modify: `src/worker/validation.ts` (attachment 周辺)
- Modify: `src/worker/audit.ts:93-101`
- Test: `test/validation.test.ts`

**Interfaces:**
- Produces:
  - `attachments` に `bodyMarkdown: string | null`, `status: string`, `updatedAt: Date | null`, `url: string | null`
  - `fileDocumentInput`, `fileLinkInput`, `filePatch` (zod)
  - `Attachment` に `status: TaskStatus`, `updatedAt: string | null`, `url: string | null`, `editable: boolean` を追加
  - `AttachmentDetail = Attachment & { bodyMarkdown: string | null }`

- [ ] **Step 1: Write the failing test**

`test/validation.test.ts` に追加:

```ts
import { fileDocumentInput, fileLinkInput, filePatch } from "../src/worker/validation";

it("rejects a link whose protocol is not http(s)", () => {
  expect(fileLinkInput.safeParse({ title: "x", url: "javascript:alert(1)" }).success).toBe(false);
  expect(fileLinkInput.safeParse({ title: "x", url: "https://example.com" }).success).toBe(true);
});

it("caps document bodies at 200000 characters", () => {
  expect(fileDocumentInput.safeParse({ filename: "a.md", bodyMarkdown: "a".repeat(200001) }).success).toBe(false);
  expect(filePatch.safeParse({ bodyMarkdown: "ok" }).success).toBe(true);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- test/validation.test.ts`
Expected: FAIL because the exports do not exist.

- [ ] **Step 3: Migration + schema**

`migrations/0006_file_documents.sql`:

```sql
ALTER TABLE "attachments" ADD COLUMN "body_markdown" TEXT;
ALTER TABLE "attachments" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'todo';
ALTER TABLE "attachments" ADD COLUMN "updated_at" INTEGER;
ALTER TABLE "attachments" ADD COLUMN "url" TEXT;
UPDATE "attachments" SET "updated_at" = "created_at" WHERE "updated_at" IS NULL;
```

`src/worker/db/schema.ts` の `attachments` に追加:

```ts
bodyMarkdown: text("body_markdown"),
status: text("status").notNull().default("todo"),
updatedAt: integer("updated_at", { mode: "timestamp" }),
url: text("url"),
```

- [ ] **Step 4: Validation**

`src/worker/validation.ts`:

```ts
const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  });

export const fileDocumentInput = z
  .object({ filename: title, bodyMarkdown: z.string().max(200000).default("") })
  .strict();

export const fileLinkInput = z
  .object({ title, url: httpUrl, status: z.enum(TASK_STATUSES).default("todo") })
  .strict();

export const filePatch = z
  .object({
    filename: title.optional(),
    bodyMarkdown: z.string().max(200000).optional(),
    status: z.enum(TASK_STATUSES).optional(),
    labels: labels.optional(),
    url: httpUrl.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: "no fields to update" });
```

(`attachmentPatch` は `filePatch` に置き換える。)

- [ ] **Step 5: Audit restore**

`src/worker/audit.ts` の attachment 分岐を、`filename`, `labels`, `bodyMarkdown`, `status`, `url`, `updatedAt: now`, `deletedAt: null` を復元するよう更新する。`bodyMarkdown` と `url` は `string | null` として扱う。

- [ ] **Step 6: Run tests and typecheck**

Run: `npm test -- test/validation.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 7: Apply migration locally**

Run: `npm run db:migrate`
Expected: `0006_file_documents.sql` applied without error.

---

### Task 3: 抽出とファイル API

**Files:**
- Create: `src/worker/files/extract.ts`
- Modify: `src/worker/routes/files.ts`
- Modify: `package.json` (dependencies)

**Interfaces:**
- Consumes: `isTextualFile`, `isSpreadsheetFile` from `../shared/files`; `fileDocumentInput`, `fileLinkInput`, `filePatch` from `../validation`
- Produces:
  - `extractBody(file: File): Promise<string | null>`
  - `MAX_BODY_CHARS = 200000`
  - API response shapes: `{ attachments: Attachment[] }`, `{ attachment: AttachmentDetail }`

- [ ] **Step 1: Install dependencies**

Run: `npm install unpdf read-excel-file`
Expected: both appear in `dependencies`.

- [ ] **Step 2: Implement `src/worker/files/extract.ts`**

```ts
export const MAX_BODY_CHARS = 200_000;

export async function extractBody(file: File): Promise<string | null> {
  if (isSpreadsheetFile(file.name, file.type) || file.type.startsWith("image/")) return null;
  try {
    if (file.type === "application/pdf") {
      const { extractText } = await import("unpdf");
      const { text } = await extractText(new Uint8Array(await file.arrayBuffer()), {
        mergePages: true,
        cMapUrl: "https://unpkg.com/pdfjs-dist@6.4.299/cmaps/",
        cMapPacked: true,
        useWorkerFetch: true,
      });
      return clip(text);
    }
    if (isTextualFile(file.name, file.type)) {
      const text = new TextDecoder().decode(await file.arrayBuffer());
      if (text.includes("\0")) return null;
      return clip(text);
    }
  } catch {
    return null;
  }
  return null;
}

function clip(text: string) {
  return text.length > MAX_BODY_CHARS ? text.slice(0, MAX_BODY_CHARS) : text;
}
```

(`extractText` のオプション型が合わない場合は `getDocumentProxy` + `extractText` の関数シグネチャに合わせて調整する。ビルドが通ることを優先し、抽出失敗時は `null` にフォールバックする。)

- [ ] **Step 3: Rewrite `src/worker/routes/files.ts`**

- `toSummary(row)`: 明示フィールド + `editable: row.bodyMarkdown !== null`。`r2Key` は返さない。
- `toDetail(row)`: summary + `bodyMarkdown`。
- `GET /`: `toSummary` を返す。
- `GET /:id`: 1件取得し `toDetail`。
- `POST /`: 既存のアップロード処理の後、`bodyMarkdown = await extractBody(file)` を insert。`updatedAt` は作成時刻。
- `POST /document`: `fileDocumentInput` を検証。`id`, `r2Key = attachments/${id}`, `filename`, `contentType = "text/markdown"`, `size = TextEncoder().encode(body).length`, `bodyMarkdown`, `status = "todo"`, `url = null`。R2 に本文を `put` してから insert。`toDetail` を 201 で返す。
- `POST /link`: `fileLinkInput` を検証。`r2Key = ""`, `filename = title`, `contentType = "text/uri-list"`, `size = 0`, `bodyMarkdown = null`, `url`, `status`。`toDetail` を 201 で返す。
- `PATCH /:id`: `filePatch` を検証。`bodyMarkdown` が含まれる場合は R2 のオブジェクトも上書き（`r2Key` が空ならスキップ）。`status`, `filename`, `labels`, `url` を更新し `updatedAt = new Date()`。`toDetail` を返す。
- `GET /:id/download`: `url !== null` または `r2Key === ""` なら 404。
- `DELETE /:id`: 変更なし（R2 は残す）。
- すべての mutation で `recordAudit` + `broadcast` を維持する。

- [ ] **Step 4: Verify**

Run: `npm run typecheck && npm test`
Expected: PASS.

---

### Task 4: ファイルタブ（チェックボックス + Markdown コピー）

**Files:**
- Modify: `src/client/api.ts` (必要な場合のみ)
- Modify: `src/client/FilesPage.tsx`
- Modify: `src/client/App.tsx` (prop 追加)

**Interfaces:**
- Consumes: `buildMarkdownBundle` from `../shared/files`; `Attachment`, `AttachmentDetail` from `../shared/domain`
- Produces: `FilesPage({ version, onOpenFile }: { version: number; onOpenFile: (id: string) => void })`

- [ ] **Step 1: Add selection and copy**

- `const [selected, setSelected] = useState<Set<string>>(new Set())`。
- 各行の先頭に `Checkbox`（`checked={selected.has(file.id)}`、`onChange` で Set をコピーして更新）。
- ヘッダー action に `Button`「Markdownコピー (n)」を追加（`disabled={selected.size === 0}`）。
- コピー処理:

```ts
async function copySelected() {
  setError(null);
  setNotice(null);
  const details = await Promise.all(
    [...selected].map((id) => api<{ attachment: AttachmentDetail }>(`/files/${id}`)),
  );
  const { markdown, included, skipped } = buildMarkdownBundle(
    details.map((item) => item.attachment),
  );
  if (included === 0) {
    setError("コピーできる内容がありません");
    return;
  }
  try {
    await navigator.clipboard.writeText(markdown);
    setNotice(`${included}件をコピーしました${skipped ? `（${skipped}件は内容なしで除外）` : ""}`);
  } catch {
    setError("クリップボードにコピーできませんでした");
  }
}
```

- [ ] **Step 2: Row open behaviour**

- ファイル名クリック（`Typography` をボタン化）:
  - `file.url` → `window.open(file.url, "_blank", "noopener,noreferrer")`
  - それ以外 → `onOpenFile(file.id)`
- 編集アイコンはラベル編集のまま。`editable` でないファイルは「編集不可」Chip を出す。
- リンク行は「開く」ボタンを表示し、ダウンロードは出さない。

- [ ] **Step 3: App に prop を渡す**

`App.tsx` で `FilesPage` に `onOpenFile={(id) => setFileId(id)}` を渡す（`fileId` state は Task 5 で追加）。

- [ ] **Step 4: Verify**

Run: `npm run typecheck`
Expected: PASS.

---

### Task 5: 専用画面（Markdown 編集 + 表プレビュー）

**Files:**
- Create: `src/client/FileDetailPage.tsx`
- Create: `src/client/SpreadsheetPreview.tsx`
- Modify: `src/client/App.tsx`

**Interfaces:**
- Consumes: `AttachmentDetail`; `isDelimitedFile`, `isXlsxFile`, `parseDelimited` from `../shared/files`
- Produces:
  - `FileDetailPage({ fileId, onBack, onChanged }: { fileId: string; onBack: () => void; onChanged: () => void })`
  - `SpreadsheetPreview({ attachment }: { attachment: AttachmentDetail })`

- [ ] **Step 1: Implement `SpreadsheetPreview`**

- `useEffect` で `/api/files/${id}/download` を `fetch`。
- 区切りファイル: `res.text()` → `parseDelimited(text, isTsv ? "\t" : ",")`。
- xlsx: `res.blob()` → `const { default: readXlsxFile } = await import("read-excel-file")` → `rows.map((row) => row.map((cell) => (cell instanceof Date ? cell.toLocaleDateString("ja-JP") : cell == null ? "" : String(cell))))`。
- それ以外のスプレッドシート: 「この形式はプレビュー未対応です。ダウンロードしてください。」
- `rows.slice(0, 200).map((row) => row.slice(0, 30))` で打ち切り、超えたら注記。
- MUI `Table` + `TableContainer`（`maxHeight: 480`）で表示。1行目は `TableHead`。

- [ ] **Step 2: Implement `FileDetailPage`**

- `useEffect` で `GET /files/:id` → `AttachmentDetail`。
- `editable` なら: ファイル名 `TextField`、ステータス `TextField select`（予定/進行中/完了）、本文 `TextField multiline`（等幅、`minRows={16}`）、保存 `Button`。
- `editable` でないなら: `SpreadsheetPreview`（スプレッドシートの場合）。それ以外はメタ情報 + ダウンロード。
- 保存: `PATCH /files/:id` に `{ filename, status, bodyMarkdown }`。成功で `onChanged()` + 通知。
- 戻る: dirty なら `confirm("保存していない変更があります。戻りますか?")`。
- ヘッダーは `PageHeader` を使い、action に 戻る/保存/ダウンロード。

- [ ] **Step 3: Wire into `App.tsx`**

```tsx
const [fileId, setFileId] = useState<string | null>(null);
...
{fileId ? (
  <FileDetailPage
    fileId={fileId}
    onBack={() => setFileId(null)}
    onChanged={() => setVersion((v) => v + 1)}
  />
) : (
  currentView === "board" ? <Board version={version} onOpenFile={setFileId} /> : ...
)}
```

`Board` / `FilesPage` の既存 props に `onOpenFile` を追加する。

- [ ] **Step 4: Verify**

Run: `npm run typecheck && npm run build`
Expected: PASS（`read-excel-file` が動的チャンクになること）。

---

### Task 6: ボード列へのファイル配置・追加メニュー・リンク

**Files:**
- Modify: `src/client/Board.tsx`

**Interfaces:**
- Consumes: `Attachment`; `buildMarkdownBundle` は不要
- Produces: `Board({ version, onOpenFile }: { version: number; onOpenFile: (id: string) => void })`

- [ ] **Step 1: Load statuses and render file cards per column**

- `Column` に `files: Attachment[]` と `onOpenFile`, `onMoveFile` を渡す。
- `TASK_STATUSES.map` の中で `files.filter((file) => file.status === status)` を渡す。
- 列内、タスクの下に `Divider` + `Typography`「ファイル」+ `FileCard` 一覧。
- 列の件数表示は `tasks.length + files.length` にする。

- [ ] **Step 2: `FileCard`**

- `draggable`、`onDragStart` で `text/file-id`、`onDragEnd` で opacity を戻す。
- `onClick`:
  - `file.url` → `window.open(file.url, "_blank", "noopener,noreferrer")`
  - それ以外 → `onOpenFile(file.id)`
- 表示: ファイル名、サイズ、`file.url` があればホスト名、スプレッドシートは「表」Chip、編集不可は「添付」Chip。
- リンクのみ `MoreHoriz` メニュー（編集 / 削除）。

- [ ] **Step 3: Drop handling**

`Column` の `onDrop`:

```ts
const fileId = event.dataTransfer.getData("text/file-id");
const taskId = event.dataTransfer.getData("text/task-id");
if (fileId) onMoveFile(fileId, status);
else if (taskId) onDrop(taskId, status);
```

`Board` に `moveFile(id, status)` を追加（`PATCH /files/:id` `{ status }` → `load()`）。

- [ ] **Step 4: Add menu**

メニュー項目を 4 つに:
- タスク → 既存
- ファイル → hidden file input
- 文書 → `POST /files/document` `{ filename: "無題のドキュメント.md", bodyMarkdown: "" }` → `load()` → `onOpenFile(created.id)`
- リンク → `LinkDialog` を開く

`LinkDialog`: タイトル・URL・ステータス。新規は `POST /files/link`、編集は `PATCH /files/:id`。成功で `load()`。

- [ ] **Step 5: Remove the old bottom file list**

列下の「ファイル」セクションを削除し、未使用の import（`AttachFileIcon`, `Empty` 等）を整理する。

- [ ] **Step 6: Verify**

Run: `npm run typecheck && npm test && npm run build`
Expected: PASS.

---

### Task 7: 最終検証と手動確認

- [ ] **Step 1: Full verification**

Run: `npm run typecheck && npm test && npm run build`
Expected: typecheck 無出力、17+ テスト PASS、build 成功。

- [ ] **Step 2: Local API smoke test**

Run: `npm run dev`（別シェルで）→ `curl -s localhost:5173/api/health`
Expected: `{"ok":true}`

- [ ] **Step 3: 手動確認（認証済みブラウザ）**

- ボードの追加メニューに 4 項目。
- 文書作成 → 編集画面 → 保存 → 列に反映。
- リンク作成 → クリックで新しいタブ。
- xlsx / csv アップロード → クリックで表プレビュー。
- 画像アップロード → 編集不可、「表」以外の Chip。
- ファイルタブで 2 件選択 → Markdownコピー → 貼り付けで `## ファイル名` と `---` を確認。

---

## Self-Review

- 仕様の全項目（列配置、文書作成、Markdown 編集、表プレビュー、リンク、AI コピー、画像/スプレッドシート非編集）に対応するタスクあり。
- 例外系: リンクの download 404、抽出失敗の null フォールバック、本文なしのコピー除外、200k/200×30 の打ち切りを Review Focus と各タスクに反映。
- 型名は `Attachment` / `AttachmentDetail` / `FileStatus` で統一。
- git 管理外のため commit ステップは置かない。
