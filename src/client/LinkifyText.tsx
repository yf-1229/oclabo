import Link from "@mui/material/Link";
import type { SxProps, Theme } from "@mui/material/styles";

const URL_PATTERN = /https?:\/\/[^\s<>()"']+/g;
const TRAILING_PUNCTUATION = /[.,;:!?。，、」』）]+$/u;

/** テキスト中の URL を取り出す。末尾の句読点はリンクに含めない。 */
function splitUrls(text: string): Array<string | { url: string }> {
  const parts: Array<string | { url: string }> = [];
  let lastIndex = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    const index = match.index ?? 0;
    if (index > lastIndex) parts.push(text.slice(lastIndex, index));
    const raw = match[0].replace(TRAILING_PUNCTUATION, "");
    parts.push({ url: raw });
    lastIndex = index + raw.length;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
}

/** テキスト中の URL を自動的にリンクにして表示する。Typography などの中に置く。 */
export function LinkifyText({ text, sx }: { text: string; sx?: SxProps<Theme> }) {
  const parts = splitUrls(text);
  if (parts.length === 1 && typeof parts[0] === "string") return <>{text}</>;
  return (
    <>
      {parts.map((part, index) =>
        typeof part === "string" ? (
          part
        ) : (
          <Link
            key={index}
            href={part.url}
            target="_blank"
            rel="noopener noreferrer"
            sx={{ wordBreak: "break-all", ...sx }}
          >
            {part.url}
          </Link>
        ),
      )}
    </>
  );
}
