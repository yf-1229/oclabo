import { describe, expect, it } from "vitest";
import { parseRoute } from "../src/client/router";

describe("pricing route", () => {
  it("is public and resolves without a group id", () => {
    expect(parseRoute("/pricing")).toEqual({ name: "pricing" });
    expect(parseRoute("/pricing/")).toEqual({ name: "pricing" });
  });

  it("does not swallow unknown paths", () => {
    expect(parseRoute("/pricingxyz")).toEqual({ name: "notfound" });
  });
});
