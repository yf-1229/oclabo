import { describe, expect, it } from "vitest";
import { SUNAMERI_COLORS, SUNAMERI_FRAMES } from "../src/client/Sunameri";

describe("sunameri sprite", () => {
  it("has 12 rows of 16 cells in every frame", () => {
    for (const frame of [SUNAMERI_FRAMES.idle, SUNAMERI_FRAMES.swim]) {
      expect(frame).toHaveLength(12);
      for (const row of frame) expect(row).toHaveLength(16);
    }
  });

  it("only uses known characters", () => {
    for (const frame of [SUNAMERI_FRAMES.idle, SUNAMERI_FRAMES.swim]) {
      for (const row of frame) expect(row).toMatch(/^[.dml]{16}$/);
    }
  });

  it("is blue", () => {
    expect(SUNAMERI_COLORS).toEqual({ d: "#1E3A8A", m: "#2563EB", l: "#93C5FD" });
  });
});
