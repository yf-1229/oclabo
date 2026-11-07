# Google ログイン実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 認証を Google ログインのみにし、メールだけを取得、セッションを 30 日間デバイスに保持する。

**Architecture:** better-auth の `socialProviders.google` を `openid email` スコープで有効化し、`emailAndPassword` を削除する。クライアントは Google ボタンだけを表示する。既存の承認フローと `emailVerified` ゲートはそのまま使う。

**Tech Stack:** Cloudflare Workers, Hono, better-auth 1.7, D1, React + MUI, Vite.

**Spec:** `docs/superpowers/specs/2026-11-06-google-oauth-design.md`

## Global Constraints

- 取得スコープは `openid email` のみ。`profile` を要求しない。
- アイコンは取得・保存・表示しない。
- Google ユーザーも `status=pending` で作成し、オーナー承認を必須にする。
- `user.name` は NOT NULL。名前はメールのローカル部を使う。
- セッションは `expiresIn = 60 * 60 * 24 * 30`、`updateAge = 60 * 60 * 24`。
- 既存のメール確認・承認・停止の仕組みを壊さない。
- 環境変数は `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`。両方あるときだけ Google を有効化。

## Review Focus

- Google がメールを返さない/名前が空: ログインが 500 にならず、明確なエラーになること。
- 既存の確認済みユーザーが同じメールの Google でログイン: 自動リンクし、承認状態が維持されること。
- 未確認の旧ユーザー: 乗っ取りを防ぐため自動リンクしないこと。
- Google のクレデンシャル未設定: ローカルのメール系画面が壊れず、Google ボタンだけがエラーを返すこと。
- ブラウザ再起動: セッション Cookie が残り、ログアウトで消えること。

---

### Task 1: サーバー認証を Google のみにする

**Files:**
- Modify: `src/worker/auth.ts:55-110`
- Modify: `src/worker/types.ts:1-15`

**Interfaces:**
- Consumes: `Bindings.GOOGLE_CLIENT_ID?: string`, `Bindings.GOOGLE_CLIENT_SECRET?: string`
- Produces: `getAuth(env)` は Google プロバイダのみを持つ better-auth インスタンスを返す。

- [ ] **Step 1: `types.ts` に Google の環境変数を追加する**

```ts
GOOGLE_CLIENT_ID?: string;
GOOGLE_CLIENT_SECRET?: string;
```

- [ ] **Step 2: `auth.ts` から `emailAndPassword` を削除し、Google とセッションを追加する**

`build()` の中で、`emailAndPassword` ブロックを削除する。`emailVerification` と `databaseHooks` は残す。`socialProviders` と `session` を追加する。

```ts
const google =
  env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ? {
        google: {
          clientId: env.GOOGLE_CLIENT_ID,
          clientSecret: env.GOOGLE_CLIENT_SECRET,
          disableDefaultScope: true,
          scope: ["openid", "email"],
          mapProfileToUser: (profile: { email: string }) => ({
            name: profile.email.split("@")[0],
          }),
        },
      }
    : undefined;

return betterAuth({
  // ...existing options
  socialProviders: google,
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
  },
  // ...
});
```

- [ ] **Step 3: rateLimit のメール系ルールを置き換える**

`"/sign-in/email"` と `"/sign-up/email"` を削除し、`"/sign-in/social": { window: 60, max: 10 }` にする。

- [ ] **Step 4: 型チェック**

Run: `npm run typecheck`
Expected: PASS

### Task 2: 既存パスワードを削除する migration

**Files:**
- Create: `migrations/0005_remove_passwords.sql`

**Interfaces:**
- Consumes: 既存の `account` テーブル。
- Produces: `provider_id = 'credential'` の行が存在しない状態。

- [ ] **Step 1: migration を作成する**

```sql
DELETE FROM account WHERE provider_id = 'credential';
```

- [ ] **Step 2: ローカル D1 に適用する**

Run: `npm run db:migrate`
Expected: `0005_remove_passwords.sql` が適用される。

### Task 3: ログイン画面を Google ボタンだけにする

**Files:**
- Modify: `src/client/AuthPage.tsx`

**Interfaces:**
- Consumes: `authClient.signIn.social`
- Produces: `AuthPage({ onAuthed })` は Google ログインボタンのみを表示する。

- [ ] **Step 1: フォームと切り替えを削除し、Google ボタンにする**

```tsx
async function signIn() {
  setBusy(true);
  setError(null);
  const result = await authClient.signIn.social({
    provider: "google",
    callbackURL: window.location.origin,
  });
  setBusy(false);
  if (result.error) setError(result.error.message ?? "ログインに失敗しました");
}
```

ボタン文言は「Google でログイン」。下に「登録後にオーナーの承認が必要です。」を残す。`useState` は `error` / `busy` のみ。`onAuthed` はコールバック後の再読み込みで使われるため、既存のシグネチャを維持する。

- [ ] **Step 2: 未使用 import を削除する**

`Segmented`, `TextField`, `FormEvent`, `name` / `email` / `password` / `mode` を削除する。

- [ ] **Step 3: 型チェック**

Run: `npm run typecheck`
Expected: PASS

### Task 4: 文言と環境変数のドキュメントを更新する

**Files:**
- Modify: `src/client/StatusPage.tsx`
- Modify: `.dev.vars.example`
- Modify: `README.md`

- [ ] **Step 1: StatusPage の未確認文言を Google 前提にする**

未確認時の body を「このアカウントはメール未確認です。Google でログインし直すか、オーナーに連絡してください。」に変更する。再送ボタンは既存セッションの救済に使えるため残す。

- [ ] **Step 2: `.dev.vars.example` に Google の変数を追加する**

```bash
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
```

- [ ] **Step 3: README の登録・承認とデプロイ手順を更新する**

- 「新規登録」→「Google でログイン」に変更。
- パスワードの記述を削除。
- Google Cloud Console のリダイレクト URI `${BETTER_AUTH_URL}/api/auth/callback/google` を明記。
- `wrangler secret put GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` を追加。
- セッションは 30 日保持される旨を 1 行追加。

### Task 5: 全体検証

- [ ] **Step 1: 型・テスト・ビルド**

Run: `npm run typecheck && npm test && npm run build`
Expected: すべて PASS

- [ ] **Step 2: 残存参照の確認**

Run: `grep -rn "signIn.email\|signUp.email\|emailAndPassword" src`
Expected: 出力なし
