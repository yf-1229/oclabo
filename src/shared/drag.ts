/**
 * カードを掴んだ点と、いまのポインタ位置から「ドラッグを始めたか」を決める純粋関数。
 *
 * カードは「どこを掴んでもドラッグできる」ようにしたい。しかしカードの中の文字は
 * 選択してコピーできなければならない。この 2 つは同じマウス操作なので、掴んだ点と
 * いまの点だけで意図を分ける:
 *
 * - カードの中で少し動かしただけ → 文字を選んでいる最中とみなす
 * - カードの外へ抜け出した       → カードを持ち上げたとみなす
 *
 * HTML の `draggable` 属性は使わない。mousedown の時点で選択を奪ってしまい
 * (Chrome は draggable の要素とその子孫を user-select: none にする)、カードの
 * 中の文字が二度と選べなくなるため。
 */

/** これ以下の移動はクリックとみなす (px)。 */
export const CARD_DRAG_MOVE_PX = 6;

/** カードの外周からこれだけ外へ出たら「持ち上げた」とみなす (px)。 */
export const CARD_DRAG_ESCAPE_PX = 10;

export type DragPoint = { x: number; y: number };

/** getBoundingClientRect() の必要な値だけ。 */
export type DragRect = { left: number; top: number; right: number; bottom: number };

export function dragDistance(from: DragPoint, to: DragPoint): number {
  return Math.hypot(to.x - from.x, to.y - from.y);
}

/** 点が矩形の外 (外周 margin px より遠い) にあるか。 */
export function isOutsideRect(
  point: DragPoint,
  rect: DragRect,
  margin: number = CARD_DRAG_ESCAPE_PX,
): boolean {
  return (
    point.x < rect.left - margin ||
    point.x > rect.right + margin ||
    point.y < rect.top - margin ||
    point.y > rect.bottom + margin
  );
}

/**
 * ポインタが `current` に来たとき、カードのドラッグを始めてよいか。
 * 動いた量が閾値未満ならクリック (まだ何もしない)、カードの外へ抜けたらドラッグ開始。
 */
export function shouldStartCardDrag(
  start: DragPoint,
  current: DragPoint,
  rect: DragRect,
  options: { moveThreshold?: number; escapeMargin?: number } = {},
): boolean {
  const moveThreshold = options.moveThreshold ?? CARD_DRAG_MOVE_PX;
  const escapeMargin = options.escapeMargin ?? CARD_DRAG_ESCAPE_PX;
  if (dragDistance(start, current) < moveThreshold) return false;
  return isOutsideRect(current, rect, escapeMargin);
}

/**
 * 落とす先 (列と、その手前に入れる行) が同じかどうか。
 * pointermove のたびに state を作り直さないための比較に使う。
 */
export function sameDropTarget(
  a: { status: string; beforeId: string | null } | null,
  b: { status: string; beforeId: string | null } | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.status === b.status && a.beforeId === b.beforeId;
}
