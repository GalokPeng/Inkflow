import type { Draft } from "./types";
import { imageSource, isWechatImage, renderArticle } from "./markdown";

export function exceedsSize(html: string) {
  return Array.from(html).length >= 20000 || new TextEncoder().encode(html).length >= 1000000;
}

export const sizeError = "Formatted HTML exceeds WeChat’s limit. Shorten the article or simplify formatting.";

// Replace embedded data with short URLs before measuring. The server repeats
// the check with the actual uploaded URLs, whose lengths are not yet known.
export function inspectArticle(draft: Draft, defaultCover = "") {
  const { title, author, digest, markdown, theme, layout, assets, cover } = draft;
  // Keep local filenames for Markdown decoding without rendering base64 data.
  const filenames = Object.fromEntries(Object.keys(assets).map(name => [name,""]));
  const { images } = renderArticle(markdown, theme, filenames, layout);
  const targets = Object.fromEntries(images.map(name => [name, isWechatImage(name) ? name : "https://mmbiz.qpic.cn/"]));
  const { html } = renderArticle(markdown, theme, targets, layout);
  const errors: string[] = [];
  if (!title.trim() || !markdown.trim() || !(cover || defaultCover)) errors.push("Add a title, article body and cover before sending.");
  if (title.trim().length > 64) errors.push("Shorten the article title.");
  if (author.trim().length > 16 || digest.trim().length > 120) errors.push("Check the article fields and try again.");
  if (images.some(name => !isWechatImage(name) && !imageSource(name, assets)) || (cover && !imageSource(cover, assets))) {
    errors.push("One or more images are missing. Replace them before sending.");
  }
  if (markdown.trim().length > 100000 || exceedsSize(html)) errors.push(sizeError);
  return { errors, images, length:Array.from(html).length };
}
