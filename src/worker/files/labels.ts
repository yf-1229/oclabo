import type { Bindings } from "../types";

/**
 * Optional label suggestions. The Experiential Labs API shape is unconfirmed, so the
 * endpoint is configured by env and failures degrade to "no suggestions".
 * Only file metadata is sent; contents never leave the Worker.
 * The caller's aiEnabled=false denies this opt-out: nothing is sent.
 */
export async function suggestLabels(
  env: Bindings,
  aiEnabled: boolean,
  filename: string,
  contentType: string,
): Promise<string[]> {
  if (!aiEnabled || !env.LLM_API_URL) return [];
  try {
    const res = await fetch(env.LLM_API_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(env.LLM_API_KEY ? { authorization: `Bearer ${env.LLM_API_KEY}` } : {}),
      },
      body: JSON.stringify({ filename, contentType }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { labels?: unknown };
    if (!Array.isArray(data.labels)) return [];
    return data.labels
      .filter((label): label is string => typeof label === "string")
      .map((label) => label.trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 10);
  } catch {
    return [];
  }
}

const KEYWORD_LABELS: Array<{ label: string; words: string[] }> = [
  { label: "会議", words: ["会議", "mtg", "ミーティング", "打ち合わせ", "meeting"] },
  { label: "議事録", words: ["議事録", "minutes"] },
  { label: "予算", words: ["予算", "費用", "金額", "budget", "コスト"] },
  { label: "デザイン", words: ["デザイン", "デザイン", "ロゴ", "figma", "ui", "design"] },
  { label: "開発", words: ["実装", "バグ", "修正", "リリース", "api", "コード", "bug", "fix"] },
  { label: "調査", words: ["調査", "リサーチ", "検討", "research"] },
  { label: "依頼", words: ["依頼", "お願い", "request", "対応"] },
  { label: "締切", words: ["締切", "期限", "までに", "deadline", "due"] },
];

/**
 * Keyword fallback when the LLM endpoint is not configured, so auto-labelling still
 * gives useful candidates offline. `shortcut: 単純な部分一致のみ。LLM 本来の精度は LLM_API_URL 設定時のみ。`
 */
export function suggestLabelsByKeyword(text: string): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];
  for (const rule of KEYWORD_LABELS) {
    if (rule.words.some((word) => lower.includes(word.toLowerCase()))) {
      found.push(rule.label);
    }
  }
  return found.slice(0, 5);
}

/**
 * Auto-labelling for any board element: LLM when configured, keyword fallback otherwise.
 * aiEnabled=false complete opt-out: uses only the local keyword fallback and does not send text to external LLMs.
 */
export async function suggestLabelsFromText(
  env: Bindings,
  aiEnabled: boolean,
  text: string,
): Promise<string[]> {
  const trimmed = text.trim().slice(0, 2000);
  if (!trimmed) return [];

  if (aiEnabled && env.LLM_API_URL) {
    try {
      const res = await fetch(env.LLM_API_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(env.LLM_API_KEY ? { authorization: `Bearer ${env.LLM_API_KEY}` } : {}),
        },
        body: JSON.stringify({ text: trimmed }),
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data = (await res.json()) as { labels?: unknown };
        if (Array.isArray(data.labels)) {
          const labels = data.labels
            .filter((label): label is string => typeof label === "string")
            .map((label) => label.trim().slice(0, 40))
            .filter(Boolean)
            .slice(0, 10);
          if (labels.length) return labels;
        }
      }
    } catch {
      // fall through to the keyword fallback
    }
  }

  return suggestLabelsByKeyword(trimmed);
}
