# タスクの複数担当・期限日時・お知らせ通知 設計

日付: 2026-11-08

## 意図

タスクの担当者を1人から複数人に広げ、期限を日付だけでなく時刻まで指定できるようにする。
グループのタスクでは担当候補をそのグループの承認済みメンバーに限定し、未承認ゲストは候補にも通知先にも含めない。
お知らせ（News）は投稿時に、承認済みの全メンバーへアプリ内通知を送る。

## ゴール

- タスクの担当者をチェックボックスで複数選択できる。
- 「全員」「役職（オーナー / ファシリテーター / メンバー）」「クリア」で一括操作できる。
- グループのタスクは、担当候補がそのグループの `active` かつ `guest` 以外のメンバーだけになる。
- 期限を `YYYY-MM-DDTHH:mm`（JST）で保存し、`datetime-local` と「今日 / 明日 / 今週末 / なし」で入力できる。
- 担当に選ばれた全員へ通知する。新規追加された人には `task_assigned`、期限変更は既存担当へ `task_due_changed`。
- お知らせ投稿時に、投稿者以外の承認済み全員へ `news_posted` 通知を送る。
- 履歴（audit_logs）から担当者の変更もロールバックできる。

## 非ゴール

- イベント・出欠の変更。
- グループなしのタスク（既存は `g1` に移行）。
- お知らせのグループ分け、お知らせの宛先を個別選択する機能。
- 独自の日時ピッカー。ブラウザの `datetime-local` を使う。
- `tasks.assignee_id` の削除（SQLite の列削除は別途整理）。
- 通知のメール送信。アプリ内通知のみ。

## 制約

- チームは約10人、同時接続15程度。全件取得して JS で絞る現在の方式を維持する。
- 日本時間固定（DST なし）。サーバは UTC で動くため、比較は `nowJst()` に統一する。
- D1 はトランザクションが限定的。通知は best-effort とし、失敗しても本体の作成は成功扱いにする。
- 既存の `tasks.assignee_id` と過去の audit_logs を壊さない。

## アプローチ

### A. `tasks` に JSON 列 `assignee_ids`

- 変更は小さいが、外部キーが無く、担当者での SQL 絞り込みができない。
- ユーザー削除時の自動クリーンアップもない。

### B. `task_assignees` 中間テーブル（採用）

- `(task_id, user_id)` の主キー、両方に外部キー（`ON DELETE CASCADE`）。
- 正規化され、担当者での絞り込み・整合性・削除時の連鎖が効く。
- 一覧・通知・エクスポート・履歴で追加クエリが増えるが、10人規模なら許容。
- 将来「担当者で SQL 検索」が必要になってもそのまま使える。

B を採用する。

## データモデル

### 新規 `task_assignees`

```sql
CREATE TABLE task_assignees (
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, user_id)
);
CREATE INDEX task_assignees_user_idx ON task_assignees (user_id);
```

### 移行

- `tasks.assignee_id` が非 NULL の行を `task_assignees` にコピーする。
- `tasks.assignee_id` は旧列として DB に残す。Drizzle の schema からは外し、新規書き込みでは使わない。
- `tasks.due_date` が `YYYY-MM-DD`（10文字）の行は `T23:59` を付けて日時化する。

### 期限の形式

- 保存: `YYYY-MM-DDTHH:mm`（JST）。
- API 入力は `datetime-local` 形式と日付のみの両方を受け付ける。日付のみは `T23:59` に正規化する。
- 表示: `M/D HH:mm`。`23:59` は日付のみ（`M/D`）で表示し、旧データの見た目を保つ。

## API

### `GET /api/tasks`

- 各タスクに `assigneeIds: string[]` を返す。
- `task_assignees` をタスク ID 群で1回取得し、JS でグループ化する。
- `assigneeIds` も `createdBy` と同様、可視範囲外のユーザー ID は `scrubUserId` で落とす。

### `POST /api/tasks`, `PATCH /api/tasks/:id`

- `assigneeIds: string[]`（最大50、重複は除去）を受け付ける。`assigneeId` は受け付けない。
- `task.create` / `task.edit` / `task.delete` の権限チェックを通す（権限機能を先に実装する）。
- `groupId` は必須（グループなしのタスクは作らない）。検証: 各 ID が `active`、`guest` 以外、かつそのグループのメンバーであること。PATCH では新しく追加された ID だけをグループで検証し、グループ変更だけの更新では既存担当を残す（UI はグループ変更を出さない）。
- 作成時は `tasks` 挿入後に `task_assignees` を挿入する。`db.batch` でまとめる。
- 更新時は `assigneeIds` が指定されたときだけ `task_assignees` を全削除→再挿入する。
- 監査ログには `{ ...taskRow, assigneeIds }` を保存する（`task_assignees` の変更もロールバックできるように）。

### `GET /api/members?groupId=...`

- `groupId` がある場合: `canAccessGroup` を確認し、そのグループの `group_members` に属する `active` かつ `guest` 以外のユーザーだけを返す。
- 無い場合: 現在の `visibleMemberIds` ベースの挙動を維持する。

### `POST /api/news`

- `POST` は `news.create` 権限を持つ人（初期値は owner / facilitator）。作成後、`active` かつ `guest` 以外の全ユーザー（投稿者を除く）へ `news_posted` 通知を送る。
- payload: `{ newsId, title }`。
- 更新・削除では通知しない。
- 通知の失敗で本体の作成を失敗させない（try/catch）。

### 通知

- `task_assigned`: 新規作成時の全担当者、更新時に新しく追加された担当者（いずれも実行者を除く）。
- `task_due_changed`: 期限が変わったとき（クリア含む）、更新前後で共通して担当している人（実行者を除く）。
- `task_due` / `task_overdue`: 受信箱を開いたときの遅延生成。`task_assignees` で自分の担当タスクを引き、`nowJst()` と比較する。
  - 期限 < 現在: `task_overdue`
  - 期限が今日: `task_due`
  - それ以外: 通知しない

## クライアント

### タスク追加・編集ダイアログ

- 期限: `datetime-local` 入力。上に「今日 / 明日 / 今週末 / なし」のチップ。
  - 今日・明日・今週末は日付だけ変え、時刻は既存入力があれば維持、無ければ `18:00`。
  - 今週末は直近の土曜日。
- 担当: チェックボックスの一覧（最大高さ200px、スクロール）。
  - 「全員」: 候補全員を選択。
  - 「オーナー / ファシリテーター / メンバー」: その役職の候補を選択（置き換え）。
  - 「クリア」: 選択解除。
  - 候補は現在のグループの `/members?groupId=...` から取得する。
- グループ選択は出さない。タスクは現在のグループに固定する。
- 送信 body は `assigneeIds`。

### ボード・ホーム

- 担当者名は `assigneeIds` を名前へ変換し、「、」で連結。空なら「未割当」。
- 期限切れ判定は `isOverdue(dueDate)`（JST の現在時刻と比較）。呼び出し側で `status !== "done"` を確認する。
- 期限表示は `formatDue`。`Board.tsx` 内のローカル `formatDue` と `today()` は削除する。
- 担当フィルタは「その人が担当に含まれるタスク」を表示する（単一選択のまま）。フィルタとカードの名前はグローバルの `/members` を使い、ダイアログの候補だけ `groupId` で絞る。

### 通知ドロワー

- `news_posted` のラベルを追加する。

## 共通ヘルパー

`src/shared/time.ts`:

- `nowJst(at = Date.now())`: `YYYY-MM-DDTHH:mm`。
- `formatDue(value)`: `M/D HH:mm`（`23:59` は `M/D`）。
- `isOverdue(dueDate, now = nowJst())`: 文字列比較。ステータスは見ない（呼び出し側で `status !== "done"` を確認）。
- `toDateTimeInput(value)`: `datetime-local` 用に正規化。

## ロールバック

- `audit.ts` の `currentRow("task", id)` は `task_assignees` も取得し、`assigneeIds` を含めて返す。
- `restore` はタスク本体を戻した後、`task_assignees` を `assigneeIds` で置き換える。`restore` から `assigneeId` への書き込みは削除する。
- `toTask` は `assigneeId` を読まず、`assigneeIds` だけを返す。
- 旧 audit_logs は `assigneeIds` を持たないため、`assigneeId`（旧列）から1件として復元する。両方無ければ空配列。

## テスト

- `test/validation.test.ts`
  - `assigneeIds` の複数指定を受け付ける。
  - `assigneeId` は unknown field として拒否する。
  - 期限は日時を受け付け、日付のみは `T23:59` に正規化する。
  - 不正な時刻（`25:00`）を拒否する。
- `test/time.test.ts`
  - `nowJst` のフォーマット（固定時刻を渡す）。
  - `formatDue` の `23:59` 省略。
  - `isOverdue` の境界。
  - `toDateTimeInput` の日付のみ補完。
- `test/export.test.ts`
  - 複数担当の名前を「、」で出力する。
- フィクスチャ更新: `src/shared/tasks.ts` の `Task`、`src/client/preview.ts`、`test/validation.test.ts`、`test/export.test.ts`。
- 手動確認
  - グループで担当2人を選び、2人に通知が届く。
  - グループ外のユーザーは候補に出ない。
  - お知らせ投稿で投稿者以外に通知が届く。
  - 履歴から担当変更を戻せる。

## 実装上の注意

- 権限機能（`0011_permissions.sql`、グループなし行の `g1` 移行を含む）を先に実装し、その上にこの機能を載せる。
- migration は `0012_task_assignees.sql`。`tasks.assignee_id` のバックフィルと、`due_date` の `T23:59` 補完を同じファイルで行う。
- `scrubUserId` は `null` を返す。`assigneeIds` は map 後に null を除去する。
- `inArray(taskAssignees.taskId, ids)` は `ids` が空のとき呼ばない。
- `isoDateTime` は秒付きも受け付ける。タスクの期限は 16 文字に正規化する。
- `syncDueNotifications` は `deletedAt IS NULL` と `status != done` の絞り込みを維持する。
- タスク通知のループも try/catch し、通知失敗で本体を失敗させない。
- 今週末は「今日が土曜なら今日、それ以外は直近の土曜」。
- `test/time.test.ts` は新規ファイル。

## リスク

- `tasks.assignee_id` が残るため、DB を直接見ると二重に見える。Drizzle からは参照しない。
- 通知は本体作成と同一トランザクションではない。通知だけ失敗する可能性がある。
- JST 固定。海外拠点で使う場合はタイムゾーン対応が必要。
