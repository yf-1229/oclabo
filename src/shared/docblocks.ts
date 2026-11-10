export type BlockType =
  | "paragraph"
  | "h1"
  | "h2"
  | "h3"
  | "bullet"
  | "number"
  | "todo"
  | "quote"
  | "code";

export type Block = { id: string; type: BlockType; text: string };

let counter = 0;
export function newBlockId() {
  counter += 1;
  return `blk-${counter}-${Math.random().toString(36).slice(2, 7)}`;
}

/** markdown を行単位のブロックに分解する。コードフェンスは 1 ブロックにまとめる。 */
export function parseBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let inCode = false;
  let codeLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith("```")) {
      if (inCode) {
        blocks.push({ id: newBlockId(), type: "code", text: codeLines.join("\n") });
        codeLines = [];
        inCode = false;
      } else {
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      continue;
    }
    if (line.startsWith("### ")) blocks.push({ id: newBlockId(), type: "h3", text: line.slice(4) });
    else if (line.startsWith("## ")) blocks.push({ id: newBlockId(), type: "h2", text: line.slice(3) });
    else if (line.startsWith("# ")) blocks.push({ id: newBlockId(), type: "h1", text: line.slice(2) });
    else if (line.startsWith("> ")) blocks.push({ id: newBlockId(), type: "quote", text: line.slice(2) });
    else if (/^- \[[ xX]\] /.test(line))
      blocks.push({ id: newBlockId(), type: "todo", text: line.replace(/^- \[[ xX]\] /, "") });
    else if (line.startsWith("- ")) blocks.push({ id: newBlockId(), type: "bullet", text: line.slice(2) });
    else if (/^\d+\. /.test(line))
      blocks.push({ id: newBlockId(), type: "number", text: line.replace(/^\d+\. /, "") });
    else blocks.push({ id: newBlockId(), type: "paragraph", text: line });
  }
  if (inCode && codeLines.length) {
    blocks.push({ id: newBlockId(), type: "code", text: codeLines.join("\n") });
  }
  return blocks.length ? blocks : [{ id: newBlockId(), type: "paragraph", text: "" }];
}

export function serializeBlocks(blocks: Block[]): string {
  return blocks
    .map((block) => {
      switch (block.type) {
        case "h1":
          return `# ${block.text}`;
        case "h2":
          return `## ${block.text}`;
        case "h3":
          return `### ${block.text}`;
        case "bullet":
          return `- ${block.text}`;
        case "number":
          return `1. ${block.text}`;
        case "todo":
          return `- [ ] ${block.text}`;
        case "quote":
          return `> ${block.text}`;
        case "code":
          return `\`\`\`\n${block.text}\n\`\`\``;
        default:
          return block.text;
      }
    })
    .join("\n");
}
