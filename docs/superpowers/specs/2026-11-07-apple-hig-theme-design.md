# UI改善: Apple HIG 準拠 + ライト/ダーク (白×青 / 黒×赤)

## 意図と理由
現状の UI は MUI の既定に近く、「Material Design っぽい」と感じられる (プルダウンのラベル浮上、
Card/Dialog の影、リップル、青のベタ塗り)。これを **Apple Human Interface Guidelines**
(https://developer.apple.com/design/human-interface-guidelines/) に沿った質感に置き換える。
Sentry のサイトのように影が少なく輪郭線で区切るフラットな見た目にし、アクセント色を
ライトでは白×青、ダークでは黒×赤にする。レイアウト・情報設計・8画面の構成は変えない。

- **誰のため**: 社内チーム (OSAKA共創LABO) のメンバー。明るい職場と夜間の両方で使う。
- **成功条件**: Material 的な要素 (浮く影・リップル・浮上ラベル) が消え、ライト/ダークが
  システム設定に追従し手動切替もできる。ボードなどでダブルクリック編集ができる。

## ゴール / 非ゴール / アンチゴール
- ゴール: テーマを HIG 準拠の semantic color に作り替える。ダークモード対応。アクセント色を
  ライト=青 / ダーク=赤にし、ロゴ・主要ボタン・FAB・アクティブタブに適用。ボード等の
  シングルクリック詳細表示と、タスク/ファイルの追加選択。
- 非ゴール: 画面構成・ルーティング・API・データ構造の変更。i18n。アニメーションの全面刷新。
- アンチゴール: 過剰なグラデーション・低コントラストで屋外で読めない UI。

## 制約
- MUI v9 の `createTheme({ colorSchemes })` + `useColorScheme()` を使う (追加依存なし)。
- 既存の依存 (MUI, React, emotion) のみ。Tailwind 等は入れない。
- `npm run typecheck && npm test && npm run build` が通ること。
- クライアントのみの変更。Worker/API には触れない。

## 検討した案と選択
- **A: ライト維持で HIG フラット化 + ダーク追加 (採用)** — 差分が小さく、レイアウトと視認性を保てる。
- B: ダーク既定で Sentry に寄せる — 却下 (社内ツールの昼間の可読性が落ちる)。
- C: 独自 CSS フレームワークへ移行 — 却下 (依存追加・全画面書き換えになり過剰)。

## 設計

### 1. テーマ (新規 `src/client/theme.ts`)
`createTheme` を `main.tsx` から切り出し、`colorSchemes: { light, dark }` を持たせる。
`cssVariables` を有効化し、モードは `<html>` のクラスで切替 (MUI 既定)。モードは
`useColorScheme()` が localStorage に保存 (追加コード不要)。

- **semantic color (HIG)**
  - light: background `#FFFFFF` / secondary `#F2F2F7`、label `#000000`、secondaryLabel `rgba(60,60,67,0.6)`、separator `rgba(60,60,67,0.29)`、blue `#007AFF`、red `#FF3B30`、green `#34C759`、orange `#FF9500`。
  - dark: background `#000000` / secondary `#1C1C1E`、label `#FFFFFF`、secondaryLabel `rgba(235,235,245,0.6)`、separator `rgba(84,84,88,0.65)`、blue `#0A84FF`、red `#FF453A`、green `#30D158`、orange `#FF9F0A`。
- **アクセント色**: ライトは白背景 + 青 (`#007AFF`)、ダークは黒背景 + 赤 (`#FF3B30`)。
  グラデーションは使わない。ロゴ・主要ボタン・FAB・アクティブタブは `primary` を参照する。
- **Google ログイン**: グラデーションをやめ、テーマに応じた白/黒の地にカラーの Google マーク。
- **typography**: `-apple-system, BlinkMacSystemFont, "SF Pro Text", ...` を維持。
- **motion**: `prefers-reduced-motion` 尊重 (transition を 0 に)。
- **component overrides** (ここで一括して Material 臭さを除去):
  - `MuiButtonBase` `disableRipple: true`、`:active { transform: scale(0.98) }`。
  - `MuiButton`: 影なし、radius 10、contained は `brandGradient` 背景 + 白字、text/outlined は tint のみ。
  - `MuiCard`: elevation 0、影なし、1px `separator` (light は影を極薄 1px 相当に留める)、radius 12。
  - `MuiPaper`/`MuiDialog`/`MuiDrawer`/`MuiMenu`: 影を弱め、1px `separator`、radius 14、半透明 + `backdrop-filter: blur(20px)`。
  - `MuiTextField`/`MuiSelect`/`MuiOutlinedInput`: Apple のフォーム風 (背景 `secondary`、下線なし、
    枠線は `separator`、focus で blue 2px)。**浮上ラベルを廃止**し、ラベルはフィールド上部の caption に。
  - `MuiMenuItem`/`MuiMenu`: フラット、影ほぼなし、radius 10、選択は `action.selected`。
  - `MuiCheckbox`/`MuiSwitch`: Apple tint。スイッチ系は `Switch` を推奨 (状態トグル)。
  - `MuiTabs`/`MuiTab`: アクティブ下線に `brandGradient`、非選択は secondaryLabel。
  - `MuiChip`: 影なし、radius 6、tint 背景。
  - `MuiAlert`/`MuiAvatar`/`MuiDivider`: semantic color + `separator` に統一。

### 2. モード切替 (新規 `src/client/ModeToggle.tsx`)
`useColorScheme()` の `mode`/`setMode` を使い、システム/ライト/ダークを選ぶ小さな
セグメントをヘッダー右に追加。`mode` 未確定時は描画しない。

### 3. ハードコード色の排除
`#EBECF0` `rgba(0,113,227,0.1)` `rgba(0,0,0,0.04)` 等を `background.secondary` /
`action.hover` / `divider` / `primary.main` に置換 (`Board.tsx`, `MembersPage.tsx`,
`StatusPage.tsx`, `SettingsPage.tsx`, `Segmented.tsx`, `NotificationsDrawer.tsx`)。
優先度ドット色 (`priorityColor`) は既存の hex を light/dark 双方で視認できる HIG 系に調整。

### 4. 使い勝手の改善
- `Board.tsx` のカード: **シングルクリックで詳細ダイアログ**を開き、詳細から「編集」へ進む。
  ホバーで編集アイコンを表示。ドラッグは維持し、ドラッグ中の元カードは半透明にする。
- ボードの追加ボタンは「タスク」「ファイル」を選べるメニュー。ファイルはアップロードされ、
  ボード下部のファイル一覧に表示される。
- `Esc` でダイアログを閉じる (MUI Dialog の既定挙動を確認)。
- `:focus-visible` のリングを blue tint で全操作要素に統一。
- ローディング/空状態の文言はそのまま (非ゴール)。

## 影響範囲 (触るファイル)
- 新規: `src/client/theme.ts`, `src/client/ModeToggle.tsx`
- 変更: `main.tsx` (theme import), `App.tsx` (ロゴ/切替), `PageHeader.tsx` (見出し),
  `Segmented.tsx`, `Board.tsx`, `DecisionsPage.tsx`, `EventsPage.tsx`,
  `MembersPage.tsx`, `StatusPage.tsx`, `SettingsPage.tsx`, `NotificationsDrawer.tsx`,
  `DecisionDrawer.tsx`, `FilesPage.tsx`, `LogsPage.tsx`, `AuthPage.tsx`,
  `HistoryPage.tsx`, `index.html` (テーマ色の `<meta name="theme-color">` 任意)
- テスト: 新規ロジックは薄いので既存 Vitest に追加不要。`npm run typecheck && npm test && npm run build` で検証。

## ビルダーに委ねる部分
- 各 component override の正確な CSS 値は実装時に見た目で調整。
- Apple HIG の細部 (スペーシング、radius の一貫性) は既存レイアウトを壊さない範囲で。
