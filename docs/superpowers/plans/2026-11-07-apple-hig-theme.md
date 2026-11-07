# Apple HIG テーマ + ダークモード Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** MUI の Material 的な見た目を Apple HIG 準拠のフラットな質感に置き換え、ライト/ダーク両対応と赤→青グラデーションのアクセントを導入する。

**Architecture:** テーマ定義を `src/client/theme.ts` に集約し、`createTheme({ colorSchemes })` でライト/ダークを切替。MUI の component override で影・リップル・浮上ラベルを一括除去する。画面固有のハードコード色だけ各ページで semantic token に置換し、ボード等にダブルクリック編集を足す。

**Tech Stack:** React 19, MUI v9, emotion, Vite, TypeScript

**Spec:** `docs/superpowers/specs/2026-11-07-apple-hig-theme-design.md`

## Global Constraints
- 追加依存なし。MUI 標準の `colorSchemes` / `useColorScheme` のみ使う。
- 画面構成・ルーティング・API・データ構造は変更しない。
- `npm run typecheck && npm test && npm run build` を通すこと。
- クライアント (`src/client/*`) のみ変更。

## Review Focus
- ダークモードでハードコード hex (`#EBECF0`, `rgba(0,0,0,0.04)`, `rgba(0,113,227,0.1)`) が残り、コントラストが崩れる → semantic token に置換する。
- TextField の浮上ラベルを消したとき、ラベルが読めなくなる → 上部 caption として残す。
- ダブルクリック編集がドラッグと競合する → `onDragStart` は維持し、`onDoubleClick` のみ追加。
- キーボードで編集できない → `tabIndex=0` + `Enter`/`Space`。
- `prefers-reduced-motion` でアニメーションが残る → テーマで transition を無効化。

---

### Task 1: テーマ基盤とモード切替

**Files:**
- Create: `src/client/theme.ts`
- Create: `src/client/ModeToggle.tsx`
- Modify: `src/client/main.tsx`
- Modify: `src/client/App.tsx`

**Interfaces:**
- Produces: `export const theme` (MUI Theme)

- [ ] **Step 1:** `theme.ts` に `createTheme({ colorSchemes: { light, dark }, cssVariables: true, ... })` を書く。palette は HIG semantic colors、components override で Button/Card/Paper/Dialog/Drawer/Menu/TextField/Select/Checkbox/Switch/Tabs/Chip/Alert をフラット化。`brandGradient` を export。
- [ ] **Step 2:** `main.tsx` の `createTheme` を削除し `import { theme } from "./theme"` に差し替え。
- [ ] **Step 3:** `ModeToggle.tsx` を追加。`useColorScheme()` で system/light/dark を切替えるセグメント。
- [ ] **Step 4:** `App.tsx` ヘッダーにロゴのグラデ文字と `<ModeToggle />` を配置。
- [ ] **Step 5:** `npm run typecheck && npm run build` で確認。

### Task 2: 画面の semantic color 化

**Files:**
- Modify: `src/client/Board.tsx`, `Segmented.tsx`, `MembersPage.tsx`, `StatusPage.tsx`, `SettingsPage.tsx`, `NotificationsDrawer.tsx`, `DecisionDrawer.tsx`, `FilesPage.tsx`, `LogsPage.tsx`, `DecisionsPage.tsx`, `EventsPage.tsx`, `AuthPage.tsx`, `HistoryPage.tsx`, `PageHeader.tsx`

**Interfaces:**
- Consumes: `theme` from Task 1.

- [ ] **Step 1:** `#EBECF0` 等の背景を `background.default`/`action.hover` に、`rgba(0,113,227,0.1)` を `primary.main` の alpha に、`rgba(0,0,0,0.04)` を `action.hover` に置換。
- [ ] **Step 2:** `PageHeader` の見出しにグラデーションのアクセントを追加。
- [ ] **Step 3:** `npm run typecheck` で確認。

### Task 3: ボード等のダブルクリック編集

**Files:**
- Modify: `src/client/Board.tsx`, `src/client/DecisionsPage.tsx`, `src/client/EventsPage.tsx`

**Interfaces:**
- 既存の `setDialog({ mode: "edit", task })` / `setEditing({ mode: "edit", decision/event })` を再利用。

- [ ] **Step 1:** Board の `TaskCard` に `onDoubleClick={() => onEdit(task)}`、`tabIndex={0}`、`role="button"`、`onKeyDown` (Enter/Space) を追加。`onDragStart` は維持。
- [ ] **Step 2:** DecisionsPage / EventsPage のカードに同様のダブルクリック編集を追加。
- [ ] **Step 3:** `npm run typecheck && npm test && npm run build` で最終確認。
