import { isSpreadsheetFile, isTextualFile } from "../../shared/files";

export const MAX_BODY_CHARS = 200_000;

function clip(text: string) {
  return text.length > MAX_BODY_CHARS ? text.slice(0, MAX_BODY_CHARS) : text;
}

/**
 * アップロードされたファイルから Markdown 本文を取り出す。
 * 取り出せない形式 (画像・スプレッドシート・Office 等) は null。
 */
export async function extractBody(file: File): Promise<string | null> {
  if (isSpreadsheetFile(file.name, file.type) || file.type.startsWith("image/")) return null;
  try {
    if (file.type === "application/pdf") {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const document = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()), {
        cMapUrl: "https://unpkg.com/pdfjs-dist@6.4.299/cmaps/",
        cMapPacked: true,
        useWorkerFetch: true,
      });
      const { text } = await extractText(document, { mergePages: true });
      return clip(text);
    }
    if (isTextualFile(file.name, file.type)) {
      const text = new TextDecoder().decode(await file.arrayBuffer());
      if (text.includes("\0")) return null;
      return clip(text);
    }
  } catch {
    // 抽出できなくても添付としては保存する
    return null;
  }
  return null;
}
