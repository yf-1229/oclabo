import { describe, expect, it, vi } from "vitest";
import { beginBusy, isBusy, subscribeBusy } from "../src/client/busy";

describe("busy store", () => {
  it("stays busy until every overlapping request ends", () => {
    const a = beginBusy();
    const b = beginBusy();
    expect(isBusy()).toBe(true);
    a();
    expect(isBusy()).toBe(true);
    b();
    expect(isBusy()).toBe(false);
  });

  it("ignores a second end call", () => {
    const end = beginBusy();
    end();
    end();
    expect(isBusy()).toBe(false);
  });

  it("notifies subscribers on both edges only", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeBusy(listener);
    const a = beginBusy();
    const b = beginBusy();
    a();
    b();
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    beginBusy()();
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
