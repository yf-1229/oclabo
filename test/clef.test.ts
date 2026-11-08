import { afterEach, describe, expect, it, vi } from "vitest";
import { scoreChunksWithClef } from "../src/worker/ai/clef";

afterEach(() => vi.unstubAllGlobals());

describe("scoreChunksWithClef", () => {
  it("maps chunk ids to probabilities", async () => {
    const env = {
      AI: {
        run: async () => ({
          answers: {
            c1: { type: "noul", noul: 0.8 },
            c2: { type: "noul", noul: 0.2 },
          },
        }),
      },
    } as never;
    const result = await scoreChunksWithClef(env, "予算", [
      { id: "f1:0", text: "予算の話" },
      { id: "f1:1", text: "関係なし" },
    ]);
    expect(result.get("f1:0")).toBe(0.8);
    expect(result.get("f1:1")).toBe(0.2);
  });

  it("falls back to Experiential Labs when Workers AI fails", async () => {
    const env = {
      AI: { run: async () => { throw new Error("unavailable"); } },
      LLM_SYSTEMONE_URL: "https://example.com/v1/systemone",
      LLM_API_KEY: "key",
    } as never;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ answers: { c1: { type: "noul", noul: 0.7 } } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );
    const result = await scoreChunksWithClef(env, "予算", [{ id: "f1:0", text: "予算" }]);
    expect(result.get("f1:0")).toBe(0.7);
  });
});
