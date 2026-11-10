import * as Y from "yjs";
import { parseBlocks, serializeBlocks, type Block, type BlockType } from "../shared/docblocks";
import { newYBlock, type BlockMap } from "../shared/yblocks";

export type { BlockMap };

export function ydocFromMarkdown(markdown: string): Y.Doc {
  const doc = new Y.Doc();
  const blocks = doc.getArray<BlockMap>("blocks");
  const parsed: Block[] = parseBlocks(markdown);
  doc.transact(() => {
    for (const block of parsed) {
      const map = newYBlock(block.type);
      blocks.push([map]);
      (map.get("text") as Y.Text).insert(0, block.text);
    }
  });
  return doc;
}

export function markdownFromYdoc(doc: Y.Doc): string {
  const blocks = doc.getArray<BlockMap>("blocks");
  return serializeBlocks(
    blocks.map((map) => {
      const type = (map.get("type") as BlockType) ?? "paragraph";
      const text = map.get("text");
      return {
        id: "blk",
        type,
        text: text instanceof Y.Text ? text.toString() : String(text ?? ""),
      };
    }),
  );
}
