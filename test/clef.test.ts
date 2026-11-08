import { afterEach, describe, expect, it, vi } from "vitest";
import { scoreChunksWithClef, scoreLabelsWithClef } from "../src/worker/ai/clef";

afterEach(() => vi.unstubAllGlobals());

type Question = {
  instructions?: string;
  id?: string;
  question?: string;
};

type RequestBody = { questions?: Record<string, Question> };

function aiEnv(
  answers: Record<string, { noul: number }>,
  capture?: (body: RequestBody) => void,
) {
  return {
    AI: {
      run: async (_model: string, request: RequestBody) => {
        capture?.(request);
        return { answers };
      },
    },
  } as never;
}

describe("scoreChunksWithClef", () => {
  it("sends questions as an object keyed by alias", async () => {
    let body: RequestBody = {};
    const env = aiEnv({ c1: { noul: 0.8 } }, (request) => {
      body = request;
    });
    await scoreChunksWithClef(env, "予算", [{ id: "f1:0", text: "予算の話" }]);
    expect(body.questions).toBeTypeOf("object");
    expect(Array.isArray(body.questions)).toBe(false);
    expect(body.questions?.c1?.instructions).toBeTruthy();
    expect(body.questions?.c1?.id).toBeUndefined();
    expect(body.questions?.c1?.question).toBeUndefined();
  });

  it("maps chunk ids to relevance", async () => {
    const env = aiEnv({
      c1: { noul: 0.8 },
      c2: { noul: 0.2 },
    });
    const result = await scoreChunksWithClef(env, "予算", [
      { id: "f1:0", text: "予算の話" },
      { id: "f1:1", text: "関係なし" },
    ]);
    expect(result.get("f1:0")?.relevance).toBe(0.8);
    expect(result.get("f1:1")?.relevance).toBe(0.2);
  });

  it("adds a label question per selected label", async () => {
    let body: RequestBody = {};
    const env = aiEnv({ c1: { noul: 0.8 }, c1_l1: { noul: 0.9 } }, (request) => {
      body = request;
    });
    const result = await scoreChunksWithClef(env, "予算", [{ id: "f1:0", text: "予算" }], ["会議"]);
    expect(result.get("f1:0")?.relevance).toBe(0.8);
    expect(result.get("f1:0")?.labels["会議"]).toBe(0.9);
    expect(body.questions?.c1_l1?.instructions).toContain("会議");
  });

  it("falls back to Experiential Labs when Workers AI fails", async () => {
    const env = {
      AI: {
        run: async () => {
          throw new Error("unavailable");
        },
      },
      LLM_SYSTEMONE_URL: "https://example.com/v1/systemone",
      LLM_API_KEY: "key",
    } as never;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ answers: { c1: { type: "noul", noul: 0.7 } } }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    );
    const result = await scoreChunksWithClef(env, "予算", [{ id: "f1:0", text: "予算" }]);
    expect(result.get("f1:0")?.relevance).toBe(0.7);
  });

  it("falls back when Workers AI returns no answers", async () => {
    const env = {
      AI: { run: async () => ({ answers: {} }) },
      LLM_SYSTEMONE_URL: "https://example.com/v1/systemone",
      LLM_API_KEY: "key",
    } as never;
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ answers: { c1: { type: "noul", noul: 0.6 } } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const result = await scoreChunksWithClef(env, "予算", [{ id: "f1:0", text: "予算" }]);
    expect(fetchMock).toHaveBeenCalled();
    expect(result.get("f1:0")?.relevance).toBe(0.6);
  });
});

describe("scoreLabelsWithClef", () => {
  it("sends instructions that name the label", async () => {
    let body: RequestBody = {};
    const env = aiEnv({ l1: { noul: 0.9 } }, (request) => {
      body = request;
    });
    const result = await scoreLabelsWithClef(env, "予算.md", "本文", ["会議"]);
    expect(body.questions?.l1?.instructions).toContain("会議");
    expect(result.get("会議")).toBe(0.9);
  });
});
