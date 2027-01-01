import { layoutSchema, themeSchema } from "./design";
import { z } from "zod";
import { newDraft, sampleImage, type Draft } from "./types";
import { renderArticle } from "./markdown";

const format = "inkflow-article-v1";
const articleFile = z.object({
  format: z.literal(format),
  folder: z.string().max(50).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  title: z.string(),
  author: z.string(),
  markdown: z.string(),
  theme: themeSchema,
  layout: layoutSchema.optional(),
  cover: z.string(),
  digest: z.string(),
  assets: z.record(z.string(), z.string().refine(src =>
    src === "/" + sampleImage || /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(src))),
});

// Allowlist fields so an imported article cannot change the account or be
// mistaken for a draft previously reviewed and delivered to WeChat.
export function articleBackup({ title, author, markdown, theme, layout, cover, digest, folder, tags, assets }: Draft) {
  const used = new Set([...renderArticle(markdown, theme, assets).images, cover]);
  const images = Object.fromEntries(Object.entries(assets).filter(([name]) => used.has(name)));
  return JSON.stringify({ format, title, author, markdown, theme, layout, cover, digest, folder, tags, assets: images });
}

export function restoreArticle(raw: string): Draft {
  try {
    const { title, author, markdown, theme, layout, cover, digest, folder, tags, assets } = articleFile.parse(JSON.parse(raw));
    if (cover && !Object.hasOwn(assets, cover)) throw new Error();
    return { ...newDraft(), title, author, markdown, theme, layout, cover, digest, folder, tags, assets };
  } catch {
    throw new Error("Choose a valid Inkflow article file.");
  }
}

export function libraryBackup(drafts: Draft[]) {
  return JSON.stringify({ format:"inkflow-library-v1", articles:drafts.map(d => JSON.parse(articleBackup(d))) });
}

export function restoreBackup(raw: string) {
  try {
    const data = JSON.parse(raw);
    if (data.format !== "inkflow-library-v1") return [restoreArticle(raw)];
    if (!Array.isArray(data.articles) || !data.articles.length) throw new Error();
    return data.articles.map((row:unknown) => restoreArticle(JSON.stringify(row))) as Draft[];
  } catch {
    throw new Error("Choose a valid Inkflow article file.");
  }
}
