import MarkdownIt from "markdown-it";
import { faces, headingStyle, layoutFor, prefixFor, quoteStyle, palette, type Layout, type Theme } from "./design";

const parser = new MarkdownIt({ html: false, breaks: true, linkify: true });
const escape = parser.utils.escapeHtml;
type Token = ReturnType<typeof parser.parse>[number];

export function wordCount(text: string) {
  return text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}][\p{Script=Latin}\p{N}’'-]*/gu)?.length ?? 0;
}

export function imageSource(name: string, assets: Record<string, string>) {
  const src = Object.hasOwn(assets, name) ? assets[name] : name;
  if (/^https:\/\//i.test(src) || src === "/misty-lake.jpg" || /^data:image\/(?:png|jpeg);base64,/i.test(src)) return src;
  return "";
}

export function isWechatImage(src: string) {
  return /^https?:\/\/(?:mmbiz|mmbiz-qpic|mmbiz-img)\.qpic\.cn\//i.test(src)
    || /^https?:\/\/mmbiz\.qlogo\.cn\//i.test(src);
}

function format(theme: Theme, layout: Required<Layout>) {
  const { accent, tint, border } = palette(theme,layout.accent);
  const tableCell = "border:1px solid #dfe4e4;padding:7px 10px;text-align:left";
  const title = "font-weight:700;line-height:1.4;margin:26px 0 13px;color:" + accent;
  return {
    p: "margin:0 0 " + layout.spacing + "px" + (layout.indent ? ";text-indent:2em" : "") +
      (layout.justify ? ";text-align:justify" : ""),
    h1: title + ";font-size:23px",
    h2: "font-weight:700;line-height:1.45;margin:26px 0 13px;font-size:1.25em;" + headingStyle(theme,layout.accent),
    h3: title + ";font-size:18px",
    h4: title + ";font-size:17px",
    h5: title + ";font-size:16px",
    h6: title + ";font-size:15px",
    strong: "font-weight:700;color:" + accent,
    s: "text-decoration:line-through",
    blockquote: quoteStyle(theme,layout.accent),
    hr: "border:0;border-top:2px solid " + border + ";margin:28px auto;width:18%",
    ul: "padding-left:24px;margin:12px 0 18px;list-style:disc",
    ol: "padding-left:24px;margin:12px 0 18px;list-style:decimal",
    li: "margin:6px 0",
    a: "color:" + accent + ";text-decoration:underline",
    table: "width:100%;border-collapse:collapse;table-layout:fixed;font-size:14px;margin:18px 0",
    td: tableCell,
    th: tableCell + ";background:" + tint,
  } as Record<string, string>;
}

const pre = "background:#21272f;color:#f4f7fa;padding:16px;border-radius:6px;white-space:pre-wrap;font-size:14px;line-height:1.6;margin:18px 0";
parser.renderer.rules.code_block = parser.renderer.rules.fence = (tokens, i) =>
  '<pre style="' + pre + '"><code>' + escape(tokens[i].content) + '</code></pre>';
parser.renderer.rules.code_inline = (tokens, i) =>
  '<code style="padding:2px 5px;background:#f2f4f6;border-radius:4px;color:#ae4561;font-size:0.91em">' + escape(tokens[i].content) + '</code>';

export type Figure = {
  line: number | null;
  imageIndex: number;
  alt: string;
  title: string;
  src: string;
};

type Context = {
  layout: Required<Layout>;
  theme: Theme;
  assets: Record<string,string>;
  images: Set<string>;
  figures: Figure[];
  imageIndex: number;
  captionNumber: number;
};

const frames = {
  rounded: "border-radius:7px",
  square: "border-radius:0",
  border: "border:1px solid #dee4e4;padding:5px;border-radius:3px",
  shadow: "border-radius:10px;box-shadow:0 4px 12px #17263724",
};

function captionHTML(context: Context, figure: Figure) {
  const { caption, captionSize, useAlt } = context.layout;
  const text = figure.title.trim() || (useAlt && figure.alt);
  if (caption === "hidden" || !text) return "";
  const { accent, border, tint } = palette(context.theme,context.layout.accent);
  const label = caption === "number" ? '<strong style="color:' + accent + ';margin-right:0.65em">' +
    String(++context.captionNumber).padStart(2, "0") + '</strong>' : "";
  const styles = {
    center: "text-align:center",
    number: "text-align:left",
    note: "text-align:left;padding:5px 10px;border-left:3px solid " + border + ";background:" + tint,
    credit: "text-align:right;color:" + accent,
  };
  return '<span style="display:block;margin:8px 0 0;color:#707880;line-height:1.6;letter-spacing:0.03em;font-size:' +
    captionSize + 'px;' + styles[caption] + '">' + label + escape(text) + '</span>';
}

parser.renderer.rules.heading_open = (tokens, i, options, _env, self) =>
  self.renderToken(tokens, i, options) + (tokens[i].meta?.prefix || "");

parser.renderer.rules.link_close = (tokens, i, options, _env, self) => {
  const note = tokens[i].meta?.note;
  return self.renderToken(tokens, i, options) + (note ? '<sup style="font-size:0.75em">[' + note + ']</sup>' : "");
};

// Only known image types and HTTPS URLs can appear in the preview.
// Delivery supplies WeChat-hosted replacements for every image.
parser.renderer.rules.image = (tokens, i, _options, env) => {
  const token = tokens[i];
  let name = String(token.attrGet("src") || "");
  const context = env as Context;
  // Markdown-it percent-encodes local filenames, including Chinese characters.
  if (name.includes("%") && !Object.hasOwn(context.assets, name)) {
    try {
      const filename = decodeURIComponent(name);
      if (Object.hasOwn(context.assets, filename)) name = filename;
    } catch { /* Leave malformed external URLs untouched. */ }
  }
  context.images.add(name);
  const src = imageSource(name, context.assets);
  const alt = parser.renderer.renderInlineAsText(token.children || [], parser.options, env);
  if (!src) return '<span style="color:#ae4561">[Image unavailable: ' + escape(alt || name) + ']</span>';
  const imageIndex = context.imageIndex++;
  const image = ' alt="' + escape(alt) + '" src="' + escape(src) + '">';
  if (!token.meta?.standalone) return '<img style="max-width:100%;height:auto;vertical-align:middle"' + image;
  const line = typeof token.meta.line === "number" ? token.meta.line : null;
  const figure = { imageIndex, line, alt, title: String(token.attrGet("title") || ""), src };
  context.figures.push(figure);
  const { width, frame } = context.layout;
  return '<span style="display:block;text-indent:0;width:' + width + '%;margin:0 auto">' +
    '<img style="display:block;box-sizing:border-box;width:100%;height:auto;' + frames[frame] + '"' +
    image + captionHTML(context, figure) + '</span>';
};

export function renderArticle(markdown: string, theme: Theme, assets: Record<string, string> = {}, overrides?: Layout) {
  const layout = layoutFor(theme, overrides);
  const env: Context = { assets, theme, layout, images: new Set(), figures: [], imageIndex: 0, captionNumber: 0 };
  const styles = format(theme, layout);
  const tokens = parser.parse(markdown, env);
  const blocks: {start:number; end:number; from:number; to:number}[] = [];
  const headings: {text:string; depth:number; line:number}[] = [];
  let plain = "";
  let inQuote = 0;
  let section = 0;
  const references = new Map<string,number>();
  function visit(tokens: Token[], filledHeading = false) {
    let note = 0;
    for (const [index, token] of tokens.entries()) {
      if (token.tag === "blockquote") inQuote += token.nesting;
      if (token.nesting !== -1 && Object.hasOwn(styles, token.tag)) {
        const inList = tokens[index-1]?.tag === "li";
        let style = styles[token.tag];
        if (token.tag === "p" && (inQuote || inList)) {
          style = inQuote && tokens[index-1]?.type === "paragraph_close" ? "margin:10px 0 0" : "margin:0";
        }
        if (filledHeading && (token.tag === "strong" || token.tag === "a")) style += ";color:white";
        token.attrSet("style", style);
      }
      if (token.type === "heading_open" && token.tag === "h2") {
        token.meta = { prefix: prefixFor(theme, ++section) };
      }
      if (token.type === "link_open") {
        const href = String(token.attrGet("href") || "");
        if (!/^https?:\/\//i.test(href)) token.attrSet("href", "#");
        else if (layout.references && !/^https?:\/\/mp\.weixin\.qq\.com\//i.test(href)) {
          note = references.get(href) || references.size + 1;
          references.set(href, note);
          token.tag = "span";
          token.attrs = null;
        }
      } else if (token.type === "link_close" && note) {
        token.tag = "span";
        token.meta = { note };
        note = 0;
      }
      if (token.type === "inline" && token.children) {
        const children = token.children;
        if (tokens[index-1]?.type === "paragraph_open" && children.length === 1 && children[0].type === "image") {
          const line = token.map && token.map[1] === token.map[0] + 1 ? token.map[0] : null;
          children[0].meta = { standalone: true, line };
        }
        const start = plain.length;
        visit(children, tokens[index-1]?.tag === "h2" && (theme === "Cobalt" || theme === "Plum"));
        if (token.map && plain.length > start) {
          blocks.push({start, end:plain.length, from:token.map[0]+1, to:token.map[1]});
          if (tokens[index-1]?.type === "heading_open") headings.push({text:plain.slice(start),
            depth:Number(tokens[index-1].tag.slice(1)),line:token.map[0]+1});
        }
        plain += "\n";
      } else if (token.type === "text" || token.type === "code_inline") {
        plain += token.content;
      } else if (token.type === "softbreak" || token.type === "hardbreak") {
        plain += "\n";
      } else if (token.type === "code_block" || token.type === "fence") {
        plain += token.content + "\n";
      }
    }
  }
  visit(tokens);
  let body = parser.renderer.render(tokens, parser.options, env);
  if (references.size) {
    const label = /\p{Script=Han}/u.test(plain) ? "参考链接" : "References";
    body += '<section style="margin:30px 0 0;border-top:1px solid #dce2e5;padding:14px 0;font-size:13px;color:#68717c"><strong>' + label + '</strong>';
    for (const [url, index] of references) body += '<p style="margin:6px 0;word-break:break-all">[' + index + '] ' + escape(url) + '</p>';
    body += '</section>';
  }
  const html = '<section style="color:#333940;overflow-wrap:anywhere;font-size:' + layout.size + 'px;line-height:' +
    layout.leading + ';letter-spacing:' + layout.tracking + 'px;font-family:' + faces[layout.face] + '">' + body + '</section>';
  return { html, images: Array.from(env.images), figures: env.figures, text: plain.trim(), blocks, headings, plain };
}

// Insert after a complete Markdown block so a selection never splits emphasis,
// a wrapped paragraph, a list or a fenced code block.
export function illustrationTargets(markdown:string, position = 0) {
  const ends:number[] = [];
  const breaks = /\r\n?|\n/g;
  for (const match of markdown.matchAll(breaks)) ends.push(match.index);
  ends.push(markdown.length);
  const tokens = parser.parse(markdown,{});
  let after = ends.find(end => end >= position) ?? markdown.length;
  const paragraphs:{text:string; after:number}[] = [];
  for (const [index,token] of tokens.entries()) {
    if (token.level !== 0 || !token.map || token.nesting === -1) continue;
    const [start,end] = token.map;
    // A list token may include the separating blank line after its last item.
    let lastLine = end - 1;
    while (lastLine > start && !markdown.slice(ends[lastLine-1]+1,ends[lastLine]).trim()) lastLine--;
    const last = ends[lastLine];
    if (position > (ends[start-1] ?? -1) && position <= last) after = last;
    if (token.type !== "paragraph_open" || last === undefined) continue;
    const text = tokens[index+1].children?.map(part =>
      part.type === "text" || part.type === "code_inline" ? part.content :
      part.type === "softbreak" || part.type === "hardbreak" ? " " : ""
    ).join("").trim();
    if (text && !["本文由 AI 辅助生成。","This article was generated with AI assistance."].includes(text)) {
      paragraphs.push({text, after:last});
    }
  }
  return {paragraphs, after};
}
