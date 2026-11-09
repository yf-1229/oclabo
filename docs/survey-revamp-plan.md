# アンケート分析リニューアル計画

CSV分析アプリ設計(モバイル中心・自動ラベリング・条件チップ)を、oclabo の「アンケート」機能の大幅改修として実装する。認証は oclabo メンバー限定。共有URL方式(plan.md の案)は採らない。

## 前提: 現状の資産

| 資産 | 現状 | 再利用方針 |
|---|---|---|
| CSV保存 | R2 `surveys/<id>.csv`、メタは D1 `surveys` | そのまま |
| パース/集計 | `src/shared/csv.ts` (純関数, Vitest 対象) | 列ラベリング・テンプレ集計をここに追加 |
| API | `worker/routes/surveys.ts` (upload/get/delete) | ラベル保存の PATCH を追加 |
| UI | `client/SurveyPage.tsx` (手動ピボット) | 3段階フロー(プレビュー→分析)に全面置換 |
| 権限 | `survey.import` / `survey.delete` | 既存 `can()` のまま。ラベル修正は `survey.import` 持つ者全员 |
| 上限 | 5MB / 200列 | 変更しない(クライアント集計前提を維持) |

集計は引き続きクライアント側(純関数)。5MB/200列の上限内なら Workers でサーバ集計する意味がなく、即時再計算・スケルトン表示が簡単。

## 1. データモデル追加 (migration 0017)

`surveys` に列追加:

```sql
ALTER TABLE surveys ADD COLUMN column_labels TEXT NOT NULL DEFAULT '[]';
-- Array<{ name: string; role: ColumnRole; quality: QualityFlag[]; meaning?: string }>
ALTER TABLE surveys ADD COLUMN excluded_count INTEGER NOT NULL DEFAULT 0;
```

`ColumnRole` = `id | date | category | amount | quantity | scale | multi | freetext`(`src/shared` に定義)。role はクライアントが推定して POST 時に添付、修正は PATCH `/surveys/:id/labels` で上書き保存(audit + broadcast 対象)。

複数回答チェックなど「確認/却下」のフィードバックは v1 ではDB化せず、セッション内のみ(スコープを絞るため)。

## 2. 追加ボタン(計画の確定事項)

「追加」ボタンをタップしたらボトムシートを開き、3つの導線を持たせる:

1. **CSV/TSVアップロード** — 既存のアップロード導線。`.tsv` と Shift-JIS 判定はここで追加
2. **分析済みアンケートから選択** — 同一グループ内の既存 surveys(行数・列数・最終ラベル更新日を表示)をタップして再分析モードで開く。別グループは `canAccessGroup` で非表示
3. **Tallyスナップショットから取り込み** — `tally_snapshots` も CSV 化して登録(既に同期済みフォームの再アップロードを防ぐ)

選択後は自動的にプレビュー(ラベル確認)画面に遷移。再分析であってもラベル確認はスキップできる(ラベルが保存済みなら)。

## 3. 画面フロー (SurveyPage 置換)

```
[追加シート] → アップロード → プレビュー(ラベル修正) → 分析画面
                                 ↑ ラベル保存済みなら再分析時に直接分析画面へ
```

モバイル1カラム前提。MUI はテーマ指示に従う(新規の依存は最小限)。

### プレビュー画面 (`client/survey/Preview.tsx` 新設)

- 行数・列数カード、先頭10行の横スクロールテーブル(1列固定)
- 列カードの横スクロール + 色分けバッジ(role × quality)。タップで role 修正
- **集計はラベル確定後のみ有効化**(ボタン: 「この内容で分析」)
- 再現性のため、ラベル推定結果は PATCH で `surveys.column_labels` に保存

### 分析画面 (`client/survey/Analyze.tsx` 新設)

1. 全体サマリ: 有効回答数(除外後)・完了率・回収期間
2. 設問カード: role に応じたテンプレ集計
   - `category` → 構成比(横棒)
   - `scale` → 度数分布 + 平均
   - `multi` → 回答率(MA)集計(セミコロン/カンマ区切りをexplode)
   - `amount/quantity/numeric date` → ヒストグラム or 折れ線
   - `freetext` → 文字数分布 + 頻出キーワード上位
3. 条件バー(「条件: 3件」) → ボトムシートで編集
4. 「N件中 M 件が該当」表示、`M < 30` で「母数が少ないため参考値」警告

### 条件シート

- 数値列 → 範囲スライダー、日付列 → 期間チップ(7日/30日/全期間/カスタム)、カテゴリ列 → 複数選択チップ
- 固定除外条件: 「回答時間10秒未満を除外」(列名推定で `_time` 系を自動検出、なければ非表示)と「未完了回答を除外」
- 除外した件数を分析画面に明示(「直回答38件を除外しました」)
- 再計算中はカード単位でスケルトン(`useMemo` ベース。大きなファイルの再計算コストを隠す)

## 4. 実装工程 (各工程で typecheck/test/build → commit)

1. **shared/csv.ts 拡張** — 列ロール推定(名前ヒューリスティクス + 値サンプリング)、TSV/Shift-JIS 対応、テンプレ集計関数(構成比/度数分布/MA/ヒストグラム)。テストはここに厚く
2. **DB/API** — migration 0017、PATCH labels エンドポイント、TSV 許可、Tally 取り込み導線
3. **プレビュー画面** — 列カード + ラベル修正 + 保存
4. **分析画面** — 設問カード、グラフ(自前SVG。MUI X Charts はバンドル増のため見送り)、条件シート、n数表示
5. **調整** — エクスポート(PNG: グラフをcanvas化)、手動ピボットUIの削除
6. **ロードマップ項目**(v1外): 自然言語検索、ドリルダウン、PDF、複数CSV結合

## 5. 互換性・リスク

- 既存 surveys(ラベル未保存)は開いたときに自動推定 → プレビューを1回挟む。データ移行は不要
- 手動ピボットの既存導線の代替: 集計付きエクスポート(CSV)で代替し UI は削除
- Shift-JIS 判定は `TextDecoder('shift_jis')` の fatal チェックでUTF-8優先フォールバック
- グラフ描画ライブラリは未確定(案: 自前の小さなSVG横棒/円。依存ゼロ方針を維持するなら)

## 6. 保留事項(実装開始前に決める)

- グラフをPNG保存する範囲(カード単位か全レポートか)
- 「確認/却下」フィードバックのDB化タイミング(v1はセッション内のみ)
- Tallyスナップショットの回答データの項目充足度(Tally側のCSV形式を確認)
