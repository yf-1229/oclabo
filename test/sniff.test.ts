import { describe, expect, it } from "vitest";
import { isExecutable, sniffType } from "../src/worker/files/sniff";

const bytes = (...values: number[]) => new Uint8Array(values);
const pad = (head: number[], size = 16) => new Uint8Array([...head, ...new Array(size).fill(0)]);

describe("sniffType", () => {
  it("detects common image formats", () => {
    expect(sniffType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffType(bytes(0x47, 0x49, 0x46, 0x38, 0x39, 0x61))).toBe("image/gif");
  });

  it("detects webp via the RIFF tag", () => {
    const head = pad([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    expect(sniffType(head)).toBe("image/webp");
  });

  it("detects pdf and zip", () => {
    expect(sniffType(bytes(0x25, 0x50, 0x44, 0x46, 0x2d))).toBe("application/pdf");
    expect(sniffType(bytes(0x50, 0x4b, 0x03, 0x04))).toBe("application/zip");
  });

  it("returns null for unknown content", () => {
    expect(sniffType(new TextEncoder().encode("hello world"))).toBeNull();
  });

  it("does not mistake a png for an executable", () => {
    expect(isExecutable(bytes(0x89, 0x50, 0x4e, 0x47))).toBe(false);
  });
});

describe("isExecutable", () => {
  it("rejects windows, elf, mach-o and shebang", () => {
    expect(isExecutable(bytes(0x4d, 0x5a, 0x90, 0x00))).toBe(true);
    expect(isExecutable(bytes(0x7f, 0x45, 0x4c, 0x46))).toBe(true);
    expect(isExecutable(bytes(0xcf, 0xfa, 0xed, 0xfe))).toBe(true);
    expect(isExecutable(new TextEncoder().encode("#!/bin/sh\n"))).toBe(true);
  });

  it("accepts plain text", () => {
    expect(isExecutable(new TextEncoder().encode("just text"))).toBe(false);
  });
});
