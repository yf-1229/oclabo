# アカウント・組織モデル改修計画

## 目標
1. **マルチテナント化** — 初回ログイン時に「組織を作成」or「招待コードで既存組織に参加」を選べるようにする。従来の単一チーム前提を廃止。
2. **権限の再編** — 既定の役職（facilitator / member）を廃止し、組織の代表は `Admin`、どの組織にも属していない（コード未入力・未承認）人は `Guest`。その間の役職は Admin が自由に作成できる。
3. **オーナーは不可視に** — OWNER_EMAIL のアカウントは全組織にまたがる特権を維持するが、メンバー一覧などのユーザー領域の UI には表示しない。

## 現状と乖離

| 項目 | 現状 | 目標 |
|---|---|---|
| テナント | なし（全員が同じデータ空間） | `organizations` で分離 |
| 参加方法 | 登録 → owner が `/members` で承認 | 初回ログイン時に作成 or コード入力 |
| ログイン直後 | guest/pending のまま承認待ち画面 | オンボーディング画面（作成 or 参加） |
| ロール (user) | owner / facilitator / member / guest | owner / admin(int) / guest + 組織カスタム役職 |
| グループ役職 | group_members.role = member/facilitator | 廃止（カスタム役職に統合） |
| 権限管理 | role_permissions (facilitator/member) × group_member_levels | 組織ごとのカスタム役職 × 権限セット |

## データモデル

### 新規テーブル

- `organizations`
  - `id`, `name` (必須), `description`, `invite_code` (8〜10桁の推測困難な文字列, unique), `created_by` (user.id), `created_at`, `updated_at`
- `organization_members`
  - `org_id` → organizations.id (cascade), `user_id` → user.id (cascade)
  - `role_id` → organization_roles.id (null = Guest 扱い)、`status` (`pending` / `active` / `suspended`)
  - PK (org_id, user_id)。Admin が承認するまで `pending`。
- `organization_roles` (Admin が自由に作成する役職)
  - `id`, `org_id`, `name` (自由記述), `permissions` (PERMISSION_KEYS の配列を JSON で保存), `position` (表示順)
  - 組織作成時に「Admin」「一般」の 2 役職を自動生成する。

### `user.role` の変更

- `owner` — 従来どおり OWNER_EMAIL 専用。DB はキープし、コードは `role === "owner"` の分岐をそのまま使う。
- `guest` — `organization_members` に行が無い、または `pending` / `suspended` の人。実効権限は空（現在の guest と同じ挙動）。
- `facilitator` / `member` は enum から削除。既存行はマイグレーションで組織カスタム役職（"facilitator" → Admin 相当、"member" → 「一般」役職）に変換。

### 旧テーブルの取り扱い

- `group_members.role` (member/facilitator): 廃止。`group_members` は「どのグループに属するか」のみに使う。
- `group_member_levels` (view/edit/manage): **残す**。カスタム役職の権限上限とグループ段階の掛け算という現行の実効権限モデル (`resolvePermissions`) を踏襲する。
- `role_permissions`: 廃止し、`organization_roles.permissions` に置換。

## 実効権限モデル（`src/shared/permissions.ts` 改修）

```
owner            → 全権限（全組織で Admin + 監査/ロールバック）
Admin役職        → role_id が Admin 役職 → 全 PERMISSION_KEYS（group.permission 含む）
                + 組織管理 (メンバー承認/停止、役職 CRUD、招待コード発行)
Guest            → 権限なし（API はオンボーディング/自身の設定のみ許可）
カスタム役職     → organization_roles.permissions ∩ group_member_levels（現行と同じ積み上げ）
```

- `resolvePermissions` のシグネチャを `role` (owner/guest) + `rolePermissions` (役職の権限配列) + `groupRole` から `role` + `roleId` と対象組織の役職テーブル参照に変更。Worker 側は各リクエストで `(org_id, user_id)` の membership を解決して `can()` に渡す。
- 新しい権限キー: `member.approve`, `member.suspend`, `role.manage`, `org.manage`（いずれも Admin 役職に固定。カスタム役職の permissions には含められない）。

## オーナーの不可視化

- `/api/members` 系 (`src/worker/routes/members.ts`) と組織メンバー取得 API は `role = "owner"` のユーザーを行から除外（owner 自身が見るときは含める）。
- クライアント (`MemberSection.tsx`, `HomeHub.tsx` など) は API が返さない限り同じ変更で追従する。個別のフィルタ追加は不要。
- 監査ログ・ロールバックは現状どおり owner 専用のまま。
- owner が自分で組織を作った場合もメンバー一覧には出さない（オーナー管理用の `orgs.debug` 的な API は owner のみ見える別枠とする）。
- 削除保護 (`cannot_delete_owner`) は現行の `me.role === "owner"` チェックを維持。

##UX フロー

1. **サインアップ / メール確認** — 現状と同じ (better-auth + Resend)。確認後も status は `pending` 扱いで Guest。
2. **初回ログイン (organization_members に active 行が無い)** → オンボーディング画面:
   - 「組織を作る」: 組織名を入力 → `organizations` 作成 + Admin 役職で membership を `active` で作成。`groups` に「全体」グループを自動作成。
   - 「コードで参加」: 招待コード入力 → membership を `pending` で作成し、Admin の承認待ち画面へ。存在しない/失効コードはエラー。
3. **Admin の承認** — 組織メンバー管理画面で pending の membership を `active` にし、役職を割り当てる。
4. **既存ユーザー (移行時)** — 全員をマイグレーションで「既定組織」のメンバーにする。owner 以外は導入前の role に対応するカスタム役職を割り当て。

## API 設計（新規・変更）

| エンドポイント | 内容 |
|---|---|
| `POST /api/orgs` | 組織作成 (Guest が最初の 1 回のみ) |
| `POST /api/orgs/join` | コードで参加 (pending で membership 作成) |
| `GET /api/orgs/me` | 自分が active な組織と membership の概要 |
| `GET /api/orgs/:id/members` | メンバー一覧 (owner を除外して返す) |
| `POST /api/orgs/:id/members/:userId/approve` | Admin のみ |
| `POST /api/orgs/:id/invite-code/rotate` | Admin のみ (コード再発行) |
| `GET/POST/PUT/DELETE /api/orgs/:id/roles` | 役職 CRUD (Admin のみ) |
| 既存 `/api/members` は org スコープに読み替え | |

## 影響ファイル

- `src/worker/db/schema.ts` + `migrations/0013_organizations.sql` — テーブル追加・`user.role` enum 変更・移行
- `src/shared/permissions.ts`, `src/shared/domain.ts` — 権限解決・型の書き換え
- `src/worker/auth.ts` — OWNER_EMAIL は現状維持。新規登録の初期 role を `guest` に寄せる
- `src/worker/routes/members.ts` → 組織スコープ化, `groups.ts`, `admin.ts` は最小変更
- `src/worker/middleware.ts` (あれば) — `can()` 呼び出し箇所に `org_id` 解決を挟む
- `src/worker/audit.ts` — organizations / organization_members / organization_roles を `restore`/`currentRow` に追加
- クライアント: `AuthPage.tsx` の後にオンボーディング画面 (新規), `MemberSection.tsx`, `PermissionsSettings.tsx` (役職 CRUD UI), `HomeHub.tsx`, `router.ts`

## マイグレーション (0013_organizations.sql, 仮)

1. `organizations` に「既定組織」を 1 件作成（全コンテンツをこの組織に紐付ける想定。コンテンツ側に org_id 列を持たず、既定組織 = 移行時の全データとする。別組織の分離は后续で `group` 単位での所属整理に寄せる）。
2. `group_members`, `group_member_levels` に行が無い active ユーザーも含め、全 active ユーザーを membership に投入（facilitator は Admin 役職、member は「一般」役職, pending は pending のまま）。
3. `role_permissions` の内容を既定組織の `organization_roles.permissions` に変換してからテーブル削除。
4. `user.role` の enum を `owner` / `guest` に縮小。

## フェーズ分割

1. **M-A (DB + 権限)** — schema/migration, `permissions.ts`, middleware の org 解決, typecheck/test
2. **M-B (API)** — `/api/orgs/*` CRUD・承認・役職管理・members.ts の org スコープ化, owner 除外
3. **M-C (UI)** — オンボーディング画面, メンバー管理 (承認・役職割当), PermissionsSettings の役職 CRUD 化
4. **M-D (検証)** — `npm run typecheck && npm test && npm run build` + dev サーバーで通し確認

## 未決定事項

- 組織をまたいで 1 ユーザーが参加できる数 → 複数参加に対応 (issue #23)。アクティブ組織は `session.active_org_id` に持つ。
- コード入力をログイン前（サインアップ画面）でも出すか、ログイン後に出すか → ログイン後のオンボーディングに寄せる。
- コンテンツ (tasks など) への `org_id` 列 → `0035_org_scope.sql` で groups / tasks / decisions / events / minutes / attachments / file_chunks / news / surveys / comments に追加し、既存行は既定組織へバックフィルした。
