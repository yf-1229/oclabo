import * as Y from "yjs";
import { newBlockId, type BlockType } from "./docblocks";

export type BlockMap = Y.Map<unknown>;

/** Y.Map のブロックから表示用 Block を取り出す。 */
export function blockFromYMap(map: BlockMap): { id: string; type: BlockType; text: string } {
  const text = map.get("text");
  return {
    id: String(map.get("id") ?? ""),
    type: (map.get("type") as BlockType) ?? "paragraph",
    text: text instanceof Y.Text ? text.toString() : String(text ?? ""),
  };
}

/** 新しいブロックの Y.Map を作る。text は統合後に挿入すること。 */
export function newYBlock(type: BlockType, id = newBlockId()): BlockMap {
  const map = new Y.Map<unknown>();
  map.set("id", id);
  map.set("type", type);
  map.set("text", new Y.Text());
  return map;
}
