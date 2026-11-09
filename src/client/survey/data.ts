/** アンケート分析のクライアント共通ユーティリティ。 */

import { parseSurveyCsv, type ParsedSurvey } from "../../shared/csv";
import type { Survey, SurveyAnalysis, SurveyFeedback } from "../../shared/domain";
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

/** 自分のカード別フィードバック (確認/却下) を取得する。 */
export async function fetchFeedback(surveyId: string): Promise<SurveyFeedback[]> {
  const data = await api<{ feedback: SurveyFeedback[] }>(`/surveys/${surveyId}/feedback`);
  return data.feedback;
}

/** カードの確認/却下を保存する (却下は理由必須)。status を null にすると取り消す。 */
export async function saveFeedback(
  surveyId: string,
  input:
    | { columnName: string; cardKey: string; status: "confirmed" | "dismissed"; reason?: string }
    | { columnName: string; cardKey: string; unset: true },
): Promise<void> {
  if ("unset" in input) {
    const query = `?columnName=${encodeURIComponent(input.columnName)}&cardKey=${encodeURIComponent(
      input.cardKey,
    )}`;
    await api(`/surveys/${surveyId}/feedback${query}`, { method: "DELETE" });
    return;
  }
  await api(`/surveys/${surveyId}/feedback`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

// ---------------------------------------------------------------------------
// まとめ (保存された分析ビュー)
// ---------------------------------------------------------------------------

export async function fetchAnalyses(surveyId: string): Promise<SurveyAnalysis[]> {
  const data = await api<{ analyses: SurveyAnalysis[] }>(`/surveys/${surveyId}/analyses`);
  return data.analyses;
}

export async function saveAnalysis(
  surveyId: string,
  input: { title: string; memo: string; filters: unknown },
): Promise<SurveyAnalysis> {
  const data = await api<{ analysis: SurveyAnalysis }>(`/surveys/${surveyId}/analyses`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  return data.analysis;
}

export async function deleteAnalysis(surveyId: string, analysisId: string): Promise<void> {
  await api(`/surveys/${surveyId}/analyses/${analysisId}`, { method: "DELETE" });
}
