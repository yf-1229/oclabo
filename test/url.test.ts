import { describe, expect, it } from "vitest";
import { checkUrl } from "../src/shared/url";

describe("checkUrl", () => {
  it("accepts ordinary https links", () => {
    expect(checkUrl("https://docs.google.com/spreadsheets/d/x").ok).toBe(true);
    expect(checkUrl("http://example.com/a?b=1#c").ok).toBe(true);
  });

  it("rejects dangerous protocols", () => {
    expect(checkUrl("javascript:alert(1)").ok).toBe(false);
    expect(checkUrl("data:text/html,<script>alert(1)</script>").ok).toBe(false);
    expect(checkUrl("file:///etc/passwd").ok).toBe(false);
    expect(checkUrl("vbscript:msgbox(1)").ok).toBe(false);
  });

  it("rejects credentials in the authority", () => {
    const result = checkUrl("https://user:pass@example.com/");
    expect(result).toEqual({ ok: false, reason: "credentials" });
  });

  it("rejects loopback and private hosts", () => {
    for (const url of [
      "http://localhost/",
      "http://127.0.0.1/",
      "http://10.0.0.5/",
      "http://192.168.1.1/",
      "http://172.16.0.1/",
      "http://169.254.169.254/latest/meta-data/",
      "http://[::1]/",
      "http://printer.local/",
      "http://service.internal/",
    ]) {
      expect(checkUrl(url).ok, url).toBe(false);
    }
  });

  it("allows a public address that merely looks private", () => {
    expect(checkUrl("http://172.32.0.1/").ok).toBe(true);
    expect(checkUrl("http://8.8.8.8/").ok).toBe(true);
  });

  it("rejects malformed and oversized values", () => {
    expect(checkUrl("not a url").ok).toBe(false);
    expect(checkUrl(`https://example.com/${"a".repeat(3000)}`).ok).toBe(false);
  });
});
