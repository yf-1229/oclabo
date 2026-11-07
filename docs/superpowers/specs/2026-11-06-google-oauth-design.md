# Google ログイン設計（パスワード廃止・セッション永続化）

## 目的
認証を Google ログインだけにする。取得する個人情報はメールアドレスだけ。アイコンは取得も表示もしない。Google ユーザーも従来どおりオーナー承認を必須にする。ログイン状態はデバイスに保存し、ブラウザを閉じても維持する。

## ゴール
- メール/パスワード認証を廃止する（設定・UI・既存のパスワード保存分）。
- ログイン/新規登録画面を「Google でログイン」だけにする。
- Google の認可スコープは `openid email` のみ（`profile` を要求しない）。
- Google ユーザーは `emailVerified=true`、`status=pending` で作成され、既存の承認フローに乗る。
- セッションを 30 日間保持し、利用のたびに延長する（ローリング）。
- 既存のメール確認・オーナー承認・停止の仕組みは維持する。

## 非ゴール
- アイコンの取得・保存・表示（`user.image` は null のまま）。
- Google ログインの即時利用可（承認スキップ）。
- `account.password` カラムの削除（better-auth のスキーマに合わせて残す。値は消す）。
- 未確認の旧アカウントの自動救済。

## 制約
- `user.name` は NOT NULL。Google の `profile` スコープを外すと名前が返らないため、メールのローカル部を名前として使う。
- Google Cloud Console で `${BETTER_AUTH_URL}/api/auth/callback/google` をリダイレクト URI に登録する必要がある。
- 既存の implicit account linking はデフォルトのまま。同じメールの確認済みローカルユーザーには自動リンクし、未確認のローカルユーザーにはリンクしない（乗っ取り対策）。
- Google の `email` スコープは非機密スコープのため、Google のアプリ審査は不要。

## 採用した方法
### サーバー (`src/worker/auth.ts`)
- `emailAndPassword` を削除する。
- `socialProviders.google` を追加する。
  - `clientId` / `clientSecret` は `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` から読む。両方あるときだけ有効化する。
  - `disableDefaultScope: true`、`scope: ["openid", "email"]`
  - `mapProfileToUser: (profile) => ({ name: profile.email.split("@")[0] })`
- `session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 }` を設定する。better-auth のセッション Cookie は `expiresIn` を maxAge に持つため、これでデバイスに保存され、1 日 1 回の利用で 30 日延長される。
- `rateLimit.customRules` のメール系ルールを `/sign-in/social` に置き換える。
- `databaseHooks` の owner/pending 割り当ては変更しない。
- `emailVerification` と Resend は残す。旧アカウントが既存セッションから確認メールを再送できる救済経路になる。

### クライアント (`src/client/AuthPage.tsx`)
- フォームとログイン/新規登録の切り替えを削除し、Google ボタンだけにする。
- `authClient.signIn.social({ provider: "google", callbackURL: window.location.origin })` を呼ぶ。
- コールバック後は SPA が再読み込みされ、既存の `/api/me` で状態を取得する。エラーは Alert で表示する。

### DB (`migrations/0005_remove_passwords.sql`)
- `DELETE FROM account WHERE provider_id = 'credential';` で既存のパスワードハッシュを削除する。
- セッション・ユーザー・監査ログは変更しない。

### 環境変数・ドキュメント
- `src/worker/types.ts` に `GOOGLE_CLIENT_ID?` / `GOOGLE_CLIENT_SECRET?` を追加。
- `.dev.vars.example` に Google の 2 変数を追加。
- `README.md` の登録・承認手順を Google ログイン前提に更新。

## 検討した代替案
- デフォルトスコープ（`email profile openid`）のまま `image` を捨てる: 名前とアイコンを Google に要求してしまうため不採用。
- メール/パスワードを設定で残す: 「パスワード廃止」に反するため不採用。
- パスワードハッシュを残す: 認証経路は消えるが、設定ミスで復活したときの漏えい面が残るため、削除する。
- セッションを 7 日（既定）のまま: デバイス保存の要望に対して短いため 30 日に延長。共有端末ではログアウトが必要。

## リスク
- メール未確認の旧アカウントは、既存セッションがないと Google と自動リンクできずログインできない。必要ならオーナーが D1 で手当てする（自動救済はしない）。
- パスワードハッシュ削除は不可逆。ただしパスワード再設定導線は元々ないため、実質的な影響はない。
- 30 日セッションは共有端末ではリスク。ログアウトで破棄される。

## 変更点
- `src/worker/auth.ts`
- `src/worker/types.ts`
- `src/client/AuthPage.tsx`
- `src/client/StatusPage.tsx`（未確認時の文言を Google 前提に調整）
- `migrations/0005_remove_passwords.sql`
- `.dev.vars.example`
- `README.md`

## 検証
`npm run typecheck && npm test && npm run build`。ローカル DB に `npm run db:migrate` を適用。Google クレデンシャルを設定し、ログイン → 承認待ち → オーナー承認 → 利用可、ブラウザ再起動後もログイン維持、ログアウトで解除、を確認する。
