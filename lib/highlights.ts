import type { Report } from "./types";
import type { renderArticle } from "./markdown";

// Zhuque sees the rendered plain text, so use the parser's paragraph offsets
// to find source lines even when a sentence includes Markdown emphasis.
export function flaggedLines(article:ReturnType<typeof renderArticle>, report?:Report) {
  const lines = new Map<number, 1|2>();
  let cursor = 0;
  for (const segment of report?.segments ?? []) {
    const text = segment.text.trim();
    if (!text) continue;
    const start = article.plain.indexOf(text,cursor);
    if (start < 0) continue;
    cursor = start + text.length;
    if (!segment.label) continue;
    for (const block of article.blocks) {
      if (block.end <= start || block.start >= cursor) continue;
      for (let i = block.from; i <= block.to; i++) {
        if (lines.get(i) !== 1) lines.set(i,segment.label);
      }
    }
  }
  return lines;
}
