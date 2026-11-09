/** 分析レポートの PDF 出力 (jsPDF)。テキストは canvas 描画 (日本語対応)、グラフは SVG を焼き込む。 */

import { jsPDF } from "jspdf";
import type { Survey, SurveyDismissReason, SurveyFeedback } from "../../shared/domain";
import { SURVEY_DISMISS_REASON_LABELS } from "../../shared/domain";
import { svgToPngDataUrl } from "./charts";

export type PdfSection = {
  columnName: string;
  note: string;
  n: number | null;
  svg?: SVGSVGElement | null;
  moreSvgs?: Array<SVGSVGElement | null>;
  extraText?: string[];
  feedback?: SurveyFeedback;
};

/** フィードバックの補足ラベル (レポートにも明記する)。 */
export function feedbackNote(feedback: SurveyFeedback): string {
  if (feedback.status === "confirmed") return "確認済み";
  const reason = feedback.reason as SurveyDismissReason | null;
  return `却下 (${reason ? SURVEY_DISMISS_REASON_LABELS[reason] : "理由未記録"})`;
}

const CANVAS_WIDTH = 1240; // ≒ A4 本文幅 182mm @ 173dpi
const mmPerPx = 182 / CANVAS_WIDTH;

type TextImage = { dataUrl: string; width: number; height: number };

/** テキスト行の配列を白背景の PNG にする (システムフォントで日本語を描画)。 */
function textToPng(lines: Array<{ text: string; size: number; bold?: boolean; color?: string }>): TextImage {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("テキストの描画に失敗しました");
  canvas.width = CANVAS_WIDTH;
  const lineHeight = lines.reduce((acc, line) => acc + line.size * 1.5, 0) + 8;
  canvas.height = Math.max(1, Math.ceil(lineHeight));
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  let y = 0;
  for (const line of lines) {
    context.font = `${line.bold ? "bold " : ""}${line.size}px sans-serif`;
    context.fillStyle = line.color ?? "#000000";
    context.textBaseline = "top";
    context.fillText(line.text, 0, y + 4);
    y += line.size * 1.5;
  }
  return { dataUrl: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height };
}

/** 全カード + サマリを A4 の PDF にして保存する。 */
export async function exportSurveyPdf(
  survey: Survey,
  summary: string[],
  sections: PdfSection[],
): Promise<void> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageHeight = doc.internal.pageSize.getHeight();
  const left = 14;
  const cursorMargin = mmPerPx;
  let cursor = 14;

  const place = (image: TextImage) => {
    const height = image.height * mmPerPx;
    if (cursor + height > pageHeight - 12) {
      doc.addPage();
      cursor = 14;
    }
    doc.addImage(image.dataUrl, "PNG", left, cursor, image.width * mmPerPx, height);
    cursor += height + cursorMargin;
  };

  place(
    textToPng([
      { text: survey.title, size: 34, bold: true },
      ...summary.map((line) => ({ text: line, size: 20, color: "#555555" })),
    ]),
  );
  cursor += 4;

  for (const section of sections) {
    const feedbackLabel = section.feedback ? feedbackNote(section.feedback) : null;
    if (feedbackLabel && section.feedback!.status === "dismissed") {
      const reason = section.feedback!.reason as SurveyDismissReason;
      if (reason === "wrong_label") {
        section.extraText = [...(section.extraText ?? []), "※ 却下理由が「ラベル誤り」です。ラベル修正後に再分析を推奨します。"];
      }
    }
    const header = `${section.columnName}${section.n !== null ? ` (n=${section.n})` : ""}${
      feedbackLabel ? ` — ${feedbackLabel}` : ""
    }`;
    place(textToPng([{ text: header, size: 24, bold: true }, { text: section.note, size: 18, color: "#666666" }]));
    for (const svg of [section.svg, ...(section.moreSvgs ?? [])]) {
      if (svg) place(await svgToPngDataUrl(svg));
    }
    for (const text of section.extraText ?? []) {
      place(textToPng([{ text, size: 18 }]));
    }
    cursor += 2;
  }

  doc.save(`${survey.title}.pdf`);
}
