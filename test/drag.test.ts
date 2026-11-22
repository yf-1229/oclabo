import { describe, expect, it } from "vitest";
import {
  CARD_DRAG_ESCAPE_PX,
  CARD_DRAG_MOVE_PX,
  dragDistance,
  isOutsideRect,
  sameDropTarget,
  shouldStartCardDrag,
} from "../src/shared/drag";

/** カード (100,100)-(300,200) を掴んだ状態。 */
const card = { left: 100, top: 100, right: 300, bottom: 200 };
const start = { x: 200, y: 150 };

describe("shouldStartCardDrag", () => {
  it("is false while the pointer has not moved enough (a click)", () => {
    expect(shouldStartCardDrag(start, { x: 200, y: 150 }, card)).toBe(false);
    expect(shouldStartCardDrag(start, { x: 203, y: 152 }, card)).toBe(false);
  });

  it("is false while the pointer is still inside the card (text selection)", () => {
    // カードの中を横切る動きは、文字を選んでいる最中とみなす。
    expect(shouldStartCardDrag(start, { x: 290, y: 150 }, card)).toBe(false);
    expect(shouldStartCardDrag(start, { x: 110, y: 195 }, card)).toBe(false);
  });

  it("is true once the pointer leaves the card", () => {
    expect(shouldStartCardDrag(start, { x: 320, y: 150 }, card)).toBe(true);
    expect(shouldStartCardDrag(start, { x: 200, y: 60 }, card)).toBe(true);
  });

  it("needs to clear the escape margin, not just the border", () => {
    const justOutside = { x: card.right + CARD_DRAG_ESCAPE_PX - 1, y: 150 };
    const pastMargin = { x: card.right + CARD_DRAG_ESCAPE_PX + 1, y: 150 };
    expect(shouldStartCardDrag(start, justOutside, card)).toBe(false);
    expect(shouldStartCardDrag(start, pastMargin, card)).toBe(true);
  });

  it("accepts custom thresholds", () => {
    expect(shouldStartCardDrag(start, { x: 305, y: 150 }, card, { escapeMargin: 0 })).toBe(true);
    expect(shouldStartCardDrag(start, { x: 305, y: 150 }, card, { moveThreshold: 200 })).toBe(false);
  });

  it("measures movement as a straight line, not per axis", () => {
    // 4px + 4px は斜めで 5.65px。閾値 6px には届かない。
    expect(shouldStartCardDrag(start, { x: 204, y: 154 }, card)).toBe(false);
    // どちらか一方だけ 6px を超えても、まだカードの中なら動かさない。
    expect(shouldStartCardDrag(start, { x: 210, y: 150 }, card)).toBe(false);
    expect(CARD_DRAG_MOVE_PX).toBe(6);
  });
});

describe("isOutsideRect", () => {
  it("treats the margin on both sides", () => {
    expect(isOutsideRect({ x: 95, y: 150 }, card, 10)).toBe(false);
    expect(isOutsideRect({ x: 85, y: 150 }, card, 10)).toBe(true);
  });

  it("defaults to the escape margin", () => {
    expect(isOutsideRect({ x: card.right + CARD_DRAG_ESCAPE_PX + 1, y: 150 }, card)).toBe(true);
  });
});

describe("dragDistance", () => {
  it("is the euclidean distance", () => {
    expect(dragDistance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });
});

describe("sameDropTarget", () => {
  it("compares status and insertion point", () => {
    expect(sameDropTarget(null, null)).toBe(true);
    expect(sameDropTarget(null, { status: "todo", beforeId: null })).toBe(false);
    expect(sameDropTarget({ status: "todo", beforeId: null }, { status: "todo", beforeId: null })).toBe(
      true,
    );
    expect(sameDropTarget({ status: "todo", beforeId: null }, { status: "doing", beforeId: null })).toBe(
      false,
    );
    expect(sameDropTarget({ status: "todo", beforeId: "f1" }, { status: "todo", beforeId: "f2" })).toBe(
      false,
    );
  });

  it("treats a missing insertion point as the end of the column", () => {
    expect(sameDropTarget({ status: "todo", beforeId: null }, { status: "todo", beforeId: null })).toBe(
      true,
    );
    expect(sameDropTarget({ status: "todo", beforeId: "f1" }, { status: "todo", beforeId: null })).toBe(
      false,
    );
  });
});
