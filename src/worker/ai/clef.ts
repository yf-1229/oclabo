import type { Bindings } from "../types";

type ClefQuestion = {
  id: string;
  type: "noul";
  question: string;
  criteria: { true: string; false: string };
};

type ClefRequest = {
  model: "clef-flash";
  state: Record<string, unknown>;
  questions: ClefQuestion[];
};

type ClefAnswer = { noul?: unknown };
type ClefResponse = { answers?: Record<string, ClefAnswer> };

async function runClef(
  env: Bindings,
  request: ClefRequest,
): Promise<Record<string, ClefAnswer>> {
  try {
    const result = (await env.AI.run(
      "@cf/cloudflare/clef-flash",
      request as unknown as Record<string, unknown>,
    )) as ClefResponse;
    if (result?.answers) return result.answers;
  } catch {
    // fall through to Experiential Labs
  }

  if (env.LLM_SYSTEMONE_URL) {
    try {
      const res = await fetch(env.LLM_SYSTEMONE_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(env.LLM_API_KEY ? { authorization: `Bearer ${env.LLM_API_KEY}` } : {}),
        },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        const data = (await res.json()) as ClefResponse;
        if (data.answers) return data.answers;
      }
    } catch {
      // fall through to clef_unavailable
    }
  }

  throw new Error("clef_unavailable");
}

function toScores(
  aliases: Array<{ alias: string; key: string }>,
  answers: Record<string, ClefAnswer>,
): Map<string, number> {
  const scores = new Map<string, number>();
  for (const { alias, key } of aliases) {
    const value = answers[alias]?.noul;
    if (typeof value === "number") scores.set(key, value);
  }
  return scores;
}

export async function scoreChunksWithClef(
  env: Bindings,
  query: string,
  chunks: Array<{ id: string; text: string }>,
): Promise<Map<string, number>> {
  if (chunks.length === 0) return new Map();
  const aliases = chunks.map((chunk, index) => ({ alias: `c${index + 1}`, key: chunk.id }));
  const answers = await runClef(env, {
    model: "clef-flash",
    state: {
      query,
      chunks: chunks.map((chunk, index) => ({
        id: `c${index + 1}`,
        text: chunk.text.slice(0, 1000),
      })),
    },
    questions: aliases.map(({ alias }) => ({
      id: alias,
      type: "noul",
      question: `state のチャンク ${alias} はクエリと関連しているか?`,
      criteria: { true: "関連している", false: "関連していない" },
    })),
  });
  return toScores(aliases, answers);
}

export async function scoreLabelsWithClef(
  env: Bindings,
  filename: string,
  text: string,
  labels: string[],
): Promise<Map<string, number>> {
  if (labels.length === 0) return new Map();
  const aliases = labels.map((label, index) => ({ alias: `l${index + 1}`, key: label }));
  const answers = await runClef(env, {
    model: "clef-flash",
    state: { filename, text: text.slice(0, 2000) },
    questions: aliases.map(({ alias, key }) => ({
      id: alias,
      type: "noul",
      question: `この資料はラベル『${key}』に当てはまるか?`,
      criteria: { true: "当てはまる", false: "当てはまらない" },
    })),
  });
  return toScores(aliases, answers);
}
