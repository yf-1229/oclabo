/**
 * 先頭バイトから実体の形式を判定する。クライアント申告の MIME は信用しない。
 * 判定できないものは null (呼び出し側は申告値にフォールバックする)。
 */
const SIGNATURES: Array<{ type: string; bytes: number[]; offset?: number }> = [
  { type: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { type: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
  { type: "image/gif", bytes: [0x47, 0x49, 0x46, 0x38] },
  { type: "application/pdf", bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  { type: "application/zip", bytes: [0x50, 0x4b, 0x03, 0x04] },
  { type: "application/zip", bytes: [0x50, 0x4b, 0x05, 0x06] },
  { type: "application/gzip", bytes: [0x1f, 0x8b] },
  { type: "application/x-7z-compressed", bytes: [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c] },
  { type: "application/x-rar-compressed", bytes: [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07] },
];

/** 実行ファイルとして拒否する先頭バイト。 */
const EXECUTABLE_SIGNATURES: Array<{ bytes: number[]; offset?: number }> = [
  { bytes: [0x4d, 0x5a] }, // MZ (Windows PE)
  { bytes: [0x7f, 0x45, 0x4c, 0x46] }, // ELF
  { bytes: [0xca, 0xfe, 0xba, 0xbe] }, // Mach-O / Java class
  { bytes: [0xcf, 0xfa, 0xed, 0xfe] }, // Mach-O 64
  { bytes: [0x23, 0x21] }, // #! shebang
];

function matches(head: Uint8Array, bytes: number[], offset = 0) {
  if (head.length < offset + bytes.length) return false;
  return bytes.every((byte, index) => head[offset + index] === byte);
}

/** RIFF コンテナ (WebP / WAV / AVI) は 8 バイト目以降のタグで判別する。 */
function riffType(head: Uint8Array) {
  if (!matches(head, [0x52, 0x49, 0x46, 0x46])) return null;
  if (matches(head, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return "application/octet-stream";
}

export function isExecutable(head: Uint8Array) {
  return EXECUTABLE_SIGNATURES.some((sig) => matches(head, sig.bytes, sig.offset));
}

/** 判定できた MIME。判定できなければ null。 */
export function sniffType(head: Uint8Array): string | null {
  const riff = riffType(head);
  if (riff) return riff;
  for (const sig of SIGNATURES) {
    if (matches(head, sig.bytes, sig.offset)) return sig.type;
  }
  return null;
}
