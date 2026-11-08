# 役職ごとの操作権限 設計

日付: 2026-11-08

## 意図

役職ごとに「何ができるか」を設定できるようにする。全体設定ではオーナーが役職ごとの上限（操作の ON/OFF）を決め、
グループ設定ではそのグループのファシリテーターがメンバーごとに「閲覧のみ / 編集可 / 管理可」の3段階を選ぶ。
グループの段階は全体設定の上限を超えられない。

## ゴール

- オーナーが全体設定で、ファシリテーター / メンバーの操作を細かく ON/OFF できる。オーナーは固定で全許可。
- グループのファシリテーター（および全体ファシリテーター・オーナー）が、グループメンバーごとに3段階を設定できる。
- API が操作ごとに権限を判定する。UI は権限のない操作を隠す／無効化する。
- 既存の挙動を初期値で維持する（メンバーは今まで通りグループ内の作成・編集・削除ができる）。
- タスク・決定事項・イベント・ファイル・ログ・議事録は必ずグループに属する。既存のグループなし行は `g1` に移行する。
- 未承認ゲスト・停止中ユーザーは従来通りアクセスできない。

## 非ゴール

- 権限変更の履歴・ロールバック（今回は対象外。必要なら次フェーズ）。
- オーナー専用の管理操作の譲渡（メンバー承認/停止、グローバル設定、グループ作成/削除、履歴ロールバック、Tally）。
- グループのメンバー追加・削除をファシリテーターに開放すること（オーナーのまま）。
- グループ名・説明の編集をファシリテーターに開放すること（UI も未実装のためオーナーのまま）。
- フィールド単位の権限、期間付き権限、メール通知。
- お知らせのグループ分け。

## アプローチ

### 全体設定 = 操作ごとのチェックボックス

- 操作キーを `src/shared/permissions.ts` に定義し、クライアントと Worker で共有する。
- DB には明示的に変更された行だけ保存し、未保存はコード上の初期値を使う。操作を追加しても migration が不要。
- オーナーは固定で全許可。ゲストは対象外。

### グループ設定 = 3段階

- `view` / `edit` / `manage` の3段階。段階ごとの許可操作をコードで固定する。
- 実効権限 = 全体設定の許可 ∩ グループ段階の許可。
- グループのファシリテーターは、グローバルロールが `member` のグループメンバーだけを変更できる。
  全体ファシリテーターやオーナーの段階はオーナーだけが変更できる。
- グループのファシリテーター自身はグループ役職 `facilitator` により常に `manage` 相当。

## 操作一覧

### グループ内

| キー | 表示 | view | edit | manage |
|---|---|:---:|:---:|:---:|
| `task.create` | タスク作成 |  | ✓ | ✓ |
| `task.edit` | タスク編集（担当変更含む） |  | ✓ | ✓ |
| `task.delete` | タスク削除 |  |  | ✓ |
| `decision.create` | 決定事項作成 |  | ✓ | ✓ |
| `decision.edit` | 決定事項編集 |  | ✓ | ✓ |
| `decision.delete` | 決定事項削除 |  |  | ✓ |
| `event.create` | イベント作成 |  | ✓ | ✓ |
| `event.edit` | イベント編集 |  | ✓ | ✓ |
| `event.delete` | イベント削除 |  |  | ✓ |
| `event.attend` | 出欠回答 | ✓ | ✓ | ✓ |
| `log.import` | ログ取り込み |  | ✓ | ✓ |
| `log.edit` | ログ・議事録編集 |  | ✓ | ✓ |
| `log.delete` | ログ・議事録削除 |  |  | ✓ |
| `file.upload` | ファイル追加（文書・リンク含む） |  | ✓ | ✓ |
| `file.edit` | ファイル編集 |  | ✓ | ✓ |
| `file.delete` | ファイル削除 |  |  | ✓ |
| `goWithMe.search` | go-with-me 検索 | ✓ | ✓ | ✓ |
| `goWithMe.reindex` | 再インデックス |  |  | ✓ |
| `goWithMe.label` | ラベル一括提案 |  |  | ✓ |
| `export.run` | グループのエクスポート |  |  | ✓ |

`event.attend` は個人の回答なので、`view` でも許可する。

### 全体

| キー | 表示 | 初期値（facilitator） | 初期値（member） |
|---|---|:---:|:---:|
| `news.create` | お知らせ投稿 | ✓ |  |
| `news.edit` | お知らせ編集 | ✓ |  |
| `news.delete` | お知らせ削除 | ✓ |  |

### オーナー専用（マトリクスに含めない）

- メンバー承認・停止・グローバルロール変更
- グループ作成・削除・メンバー追加/削除
- 全体設定、Tally 更新
- 履歴の閲覧・ロールバック
- 全体エクスポート

## 初期値

- オーナー: 全許可（固定）。
- ファシリテーター: グループ内の全操作（`export.run` を除く）＋ `news.*`。
- メンバー: グループ内の作成・編集・削除（`goWithMe.reindex` / `goWithMe.label` / `export.run` を除く）。
  `news.*` は不可。
- グループ段階の初期値: `manage`（現在の挙動を維持）。オーナーが必要に応じて下げる。
- グループ役職 `facilitator`: 段階に関係なく `manage` 相当。`group.permission` も許可。

## グループなしの行の廃止

- タスク・決定事項・イベント・ファイル・ログ・議事録は必ずグループに属する。
- migration `0011_permissions.sql` で `group_id IS NULL` の行を `g1` に移行する。
  - 対象: `tasks`, `decisions`, `events`, `attachments`, `messages`, `minutes`, `file_chunks`
  - `file_chunks` は親の `attachments.group_id` に合わせる。
- 新規作成の API は `groupId` を必須にする（`taskInput`, `decisionInput`, `eventInput`, `fileDocumentInput`, `fileLinkInput`, `minuteInput`, ログ取り込み）。
- 一覧の `groupCondition` から `isNull(groupId)` のフォールバックを外す。メンバーでグループが無い場合は何も返さない。
- `Board` のタスクダイアログから「全体（グループなし）」とグループ選択を外し、現在のグループに固定する。
- お知らせ（News）はグループに属さない全体のまま。

## データモデル

```sql
CREATE TABLE role_permissions (
  role TEXT NOT NULL,
  permission TEXT NOT NULL,
  allowed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (role, permission)
);

CREATE TABLE group_member_levels (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  level TEXT NOT NULL DEFAULT 'manage',
  PRIMARY KEY (group_id, user_id)
);
```

- `role_permissions` は明示的な変更だけ保存する。未保存は `DEFAULT_ROLE_PERMISSIONS` を使う。
- `group_member_levels` は変更された行だけ保存する。未保存は `manage`。
- migration は `0011_permissions.sql`（グループなし行の移行も含む）。タスク機能は `0012_task_assignees.sql` に繰り下げる。

## 権限の解決

```
can(user, groupId, key):
  owner -> true
  key == "group.permission" -> canManageGroup(user, groupId)
  key が全体スコープ -> globalAllowed(user.role, key)
  key がグループスコープ:
    canAccessGroup(user, groupId) でなければ false
    globalAllowed(user.role, key) でなければ false
    levelAllows(groupLevel(user, groupId), key)
```

- タスク・決定事項・イベント・ファイル・ログ・議事録は必ずグループに属する。`groupId` が null の既存行は `g1` に移行し、新規作成では必須にする。
- `groupLevel`: `group_members.role == facilitator` なら `manage`、それ以外は `group_member_levels.level`（既定 `manage`）。
- `canManageGroup`: オーナー、全体ファシリテーター、またはそのグループの `facilitator`。
- グループのファシリテーターが変更できる対象: そのグループのメンバーで、グローバルロールが `member` の人。
  オーナーは誰でも変更できる。自分自身は変更できない。
- 全体ファシリテーターは全グループの権限設定を開ける（`seesAllGroups` と同じ扱い）。

## API

### `GET /api/permissions?groupId=...`

- 現在のユーザーの実効権限を返す。
- `{ permissions: string[], canManageGroup: boolean, level: "view"|"edit"|"manage"|null }`
- `groupId` が無ければ全体スコープの権限だけ返す。
- `groupId` が指定されていてアクセスできない場合は 403（空配列で返さない）。
- `canManageGroup` のときは `group.permission` も `permissions` に含める。

### `GET /api/admin/permissions`（オーナー）

- `{ facilitator: string[], member: string[] }`（初期値と保存値をマージした実効マトリクス）。

### `PUT /api/admin/permissions`（オーナー）

- body `{ facilitator: string[], member: string[] }`。
- 既知のキーだけ許可。オーナー・ゲスト・`group.permission` は受け付けない。
- 初期値と比較し、差分を `allowed=0/1` で保存する（明示的な拒否も保存する）。
- 変更後に `broadcast({ entity: "permission", ... })` する。

### `GET /api/groups/:id/permissions`（オーナーまたは `canManageGroup`）

- `{ members: Array<{ userId, name, email, globalRole, groupRole, level, editable }> }`
- `editable` は「実行者が変更できるか」。自分自身とグループ役職 `facilitator` の行は false。
  オーナー以外は、グローバルロール `member` のグループメンバーだけ true。
- グループ役職 `facilitator` の行は読み取り専用。

### `PUT /api/groups/:id/members/:userId/level`（オーナーまたは `canManageGroup`）

- body `{ level: "view"|"edit"|"manage" }`。
- 対象がそのグループのメンバーであること。
- 対象のグループ役職が `facilitator` の場合は変更不可。
- 実行者がオーナーでない場合、対象のグローバルロールが `member` であること。
- 自分自身は変更不可。
- `group_member_levels` に upsert する。グループからメンバーを外すときは同じ行を削除する。

## ルートの適用

| ルート | チェック |
|---|---|
| `POST/PATCH/DELETE /tasks` | `task.create` / `task.edit` / `task.delete` |
| `POST/PATCH/DELETE /decisions` | `decision.*` |
| `POST/PATCH/DELETE /events` | `event.*` |
| `PUT /events/:id/attendance` | `event.attend` |
| `POST /logs/messages/import` | `log.import` |
| `POST/PATCH/DELETE /logs/minutes` | `log.edit` / `log.delete` |
| `POST/PATCH/DELETE /files`（アップロード・文書・リンク含む） | `file.upload` / `file.edit` / `file.delete` |
| `POST /files/order` | 各ファイルの `file.edit` |
| `POST /go-with-me/search` | `goWithMe.search` |
| `POST /go-with-me/reindex` | `goWithMe.reindex` |
| `POST /go-with-me/label` | `goWithMe.label` |
| `POST /export` | `export.run`（`groupId` が null の全体エクスポートはオーナーのみ） |
| `POST/PATCH/DELETE /news` | `news.*`（全体スコープ） |
| `GET /history`, `POST /history/:id/rollback` | オーナーのまま |
| `/admin/*`, `/tally/*`, グループ作成/削除/メンバー追加削除 | オーナーのまま |

- PATCH / DELETE はクライアントが送った `groupId` ではなく、`currentRow` で取得した保存済みの `groupId` で判定する。
- `taskPatch` で `groupId` を変える場合は、変更前と変更後の両方で `task.edit` を確認する。
- `requireStaff` は news / go-with-me から外し、権限チェックに置き換える。未使用になったら削除する。
- `requireOwner` は管理系に残す。
- 一覧・詳細の閲覧は従来通り `requireUser` + `canAccessGroup`。権限では制限しない（`view` は閲覧可のため）。

## クライアント

### 権限コンテキスト

- `PermissionsProvider` を `GroupView` と `HomeHub` に置く。
- `usePermissions()` が `{ can(key), canManageGroup, level, loading }` を返す。
- `groupId` 付きで `/permissions?groupId=` を取得する。`version` が変わったら再取得する。

### 画面の出し分け

- `GroupView` のタブ:
  - `history` / `members`: オーナーのまま。
  - `settings`: オーナー、`canManageGroup`、または `export.run` を持つ人に表示。
- `Board`: タスクの追加・編集・削除を `task.create/edit/delete` で出し分け。
  ファイルのアップロード・文書・リンク・削除・並べ替えも `file.*` で出し分け。
- `DecisionsPage`: `decision.*`。
- `EventsPage`: `event.*`。出欠ボタンは `event.attend`。
- `LogsPage`: `log.*`。
- `FilesPage` / `FileDetailPage`: `file.*`。`file.edit` が無ければ詳細は読み取り専用にし、オートセーブを止める。
- `GoWithMePage`: `goWithMe.*`。`role` ではなく権限コンテキストで `canManage` を決める。
- `SettingsPage`: エクスポートは `export.run`。Tally はオーナーのみ（`showTally` プロップを追加し、非オーナーは取得しない）。
- `NewsSection`: `news.*`。
- `HistoryPage` / `MemberSection`: オーナーのまま。
- `GroupView` の設定タブは、オーナー・`canManageGroup`・`export.run` を持つ人に表示する。

### 設定画面

- **全体設定（オーナー）**: 「権限」セクションを追加。操作を行グループに分けた表で、
  ファシリテーター / メンバーのチェックボックスを編集する。オーナー列は「全許可」の固定表示。
- **グループ設定（オーナー / グループファシリテーター）**: 「メンバーの権限」セクションを追加。
  グループメンバーごとに `閲覧のみ / 編集可 / 管理可` のセレクトを表示する。
  自分自身とグループ役職 `facilitator` の行は読み取り専用。
  「全体設定で許可されていない操作は、管理可でも使えません」と注記する。

## テスト

- `test/permissions.test.ts`（純粋関数）
  - `levelAllows` の view/edit/manage。
  - `resolvePermissions(role, groupRole, level, overrides)` が全体上限とグループ段階の積になる。
  - オーナーは常に全許可。
  - グループ役職 `facilitator` は `manage` 相当。
  - 初期値が現在の挙動を維持する。
- 手動確認
  - オーナーがメンバーの `task.delete` を OFF → メンバーの削除ボタンが消え、API も 403。
  - グループファシリテーターがメンバーを `閲覧のみ` に変更 → 作成・編集・削除が 403、閲覧と出欠は可。
  - グループファシリテーターが全体ファシリテーターの段階を変更できない（403）。
  - グループ外のメンバーは `/groups/:id/permissions` を取得できない。
  - グループなしでタスク・決定事項・イベント・ファイル・ログを作れない（400）。
  - 既存のグループなし行が `g1` に移行され、グループ画面に表示される。

## リスク

- すべての mutation ルートにチェックを入れる必要がある。漏れると権限回避になるため、実装計画にルート単位のチェックリストを置く。
- 初期値は現在の挙動に合わせて広め（メンバーは削除可、グループ段階は `manage`）。オーナーが絞る前提。
- クライアントの非表示は UX のみ。API が正。
- 権限変更は履歴に残らない。必要なら次フェーズで `audit_logs` の対象に追加する。
- グループのファシリテーターはメンバーの段階だけ変更できる。メンバー追加・削除、グループ名変更はオーナーのまま。
- グループなしの行は `g1` に移行する。`g1` が削除されている場合は orphan になるため、移行前にグループの存在を確認する。
- エクスポートは初期値でオーナーのみ。現在の API 挙動（メンバーも実行可）からは制限される。
- 既存の `group_id` 列は nullable のまま。API で必須にする。DB の NOT NULL 化は別途。
