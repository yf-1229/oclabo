/** アンケート分析のクライアント共通ユーティリティ。 */

import { parseSurveyCsv, type ParsedSurvey } from "../../shared/csv";
import type { Survey } from "../../shared/domain";
import type { ColumnLabel } from "../../shared/labels";
import { api } from "../api";

export type SurveyDetail = {
  survey: Survey;
  csv: string;
};

/** アンケートの本体 (CSV) とメタを取得してパースまで済ませる。 */
export async function fetchSurveyDetail(surveyId: string): Promise<
  { survey: Survey; csv: string } & ParsedSurvey
> {
  const data = await api<SurveyDetail>(`/surveys/${surveyId}`);
  // 取得時の受け皿。旧データ (ラベル未保存) は columnLabels が空。
  const parsed = parseSurveyCsv(data.csv);
  if (!parsed) throw new Error("CSVを読み込めませんでした。");
  return {
    survey: { ...data.survey, columnLabels: data.survey.columnLabels ?? [] },
    csv: data.csv,
    columns: parsed.columns,
    rows: parsed.rows,
  };
}

/** ラベルを保存する (集計の前にユーザー確認を通すため)。 */
export async function saveLabels(surveyId: string, labels: ColumnLabel[]): Promise<Survey> {
  const data = await api<{ survey: Survey }>(`/surveys/${surveyId}/labels`, {
    method: "PATCH",
    body: JSON.stringify({ labels }),
  });
  return data.survey;
}

/** ラベルが未保存 (旧データ) なら true。プレビューを必ず挟む。 */
export function needsPreview(survey: Survey): boolean {
  return survey.columnLabels.length === 0;
}
