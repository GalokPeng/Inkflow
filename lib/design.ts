import { z } from "zod";

export const faces = {
  sans: "-apple-system,BlinkMacSystemFont,Segoe UI,PingFang SC,Microsoft YaHei,sans-serif",
  serif: "Georgia,Songti SC,STSong,SimSun,serif",
  mono: "Menlo,Consolas,PingFang SC,Microsoft YaHei,monospace",
};

export const themes = {
  Jade:    { accent:"#098464", tint:"#eef8f4", border:"#20a27a", face:"sans",  leading:1.8, quote:"bar" },
  Ocean:   { accent:"#3166ae", tint:"#eff6ff", border:"#528bcd", face:"sans",  leading:1.8, quote:"outline" },
  Ember:   { accent:"#b55528", tint:"#fff4ed", border:"#d77946", face:"sans",  leading:1.9, quote:"bar" },
  Ink:     { accent:"#27292c", tint:"#f4f4f4", border:"#41464c", face:"sans",  leading:1.7, quote:"plain" },
  Plum:    { accent:"#7b459d", tint:"#f8f1fb", border:"#b483ce", face:"sans",  leading:1.8, quote:"panel" },
  Gazette: { accent:"#853438", tint:"#faf3ef", border:"#a25555", face:"serif", leading:1.8, quote:"rule" },
  Bamboo:  { accent:"#517137", tint:"#f4f7ed", border:"#88a46c", face:"serif", leading:2,   quote:"plain" },
  Cobalt:  { accent:"#2452bf", tint:"#edf3ff", border:"#6386dd", face:"sans",  leading:1.7, quote:"bar" },
  Petal:   { accent:"#aa3e6b", tint:"#fff0f4", border:"#dc7fa2", face:"sans",  leading:1.9, quote:"panel" },
  Slate:   { accent:"#39536f", tint:"#ecf2f7", border:"#7497b7", face:"mono",  leading:1.7, quote:"outline" },
  Sienna:  { accent:"#974521", tint:"#fbefe8", border:"#c67343", face:"serif", leading:1.9, quote:"rule" },
  Teal:    { accent:"#00757e", tint:"#eaf7f7", border:"#329aa3", face:"sans",  leading:1.8, quote:"panel" },
} as const;

export type Theme = keyof typeof themes;
export const themeNames = Object.keys(themes) as [Theme, ...Theme[]];
export const themeSchema = z.enum(themeNames);

// Only these bounded values may enter the inline styles used by the WeChat API.
export const layoutSchema = z.object({
  accent: z.string().regex(/^#[0-9a-f]{6}$/i),
  face: z.enum(["sans", "serif", "mono"]),
  size: z.number().int().min(14).max(20),
  leading: z.number().min(1.4).max(2.2),
  spacing: z.number().int().min(6).max(32),
  tracking: z.number().min(0).max(2),
  indent: z.boolean(),
  justify: z.boolean(),
  references: z.boolean(),
  frame: z.enum(["square", "rounded", "border", "shadow"]),
  width: z.number().int().min(50).max(100),
  caption: z.enum(["center", "number", "note", "credit", "hidden"]),
  captionSize: z.number().int().min(12).max(16),
  useAlt: z.boolean(),
}).partial();
export type Layout = z.infer<typeof layoutSchema>;

export function layoutFor(theme: Theme, overrides: Layout = {}): Required<Layout> {
  return {
    accent: themes[theme].accent, face: themes[theme].face, size: 16, leading: themes[theme].leading, spacing: 18, tracking: 0,
    indent: false, justify: false, references: false, frame: "rounded", width: 100,
    caption: "center", captionSize: 13, useAlt: true, ...overrides,
  };
}

export function palette(theme: Theme, color?: string) {
  const original = themes[theme];
  if (!color || color === original.accent || !/^#[0-9a-f]{6}$/i.test(color)) return original;
  const tint = "#" + [1,3,5].map(i => Math.round(238 + Number.parseInt(color.slice(i,i+2),16) / 15).toString(16)).join("");
  return { ...original, accent:color, tint, border:color };
}

export function headingStyle(theme: Theme, color?: string) {
  const { accent, tint, border } = palette(theme, color);
  const styles: Record<Theme, string> = {
    Jade: "padding-left:0.55em;border-left:0.2em solid " + border,
    Ocean: "padding-bottom:0.28em;border-bottom:0.1em solid " + border,
    Ember: "background:" + tint + ";padding:0.25em 0.65em;border-radius:0 0.5em 0.5em 0;border-left:0.2em solid " + border,
    Ink: "text-align:center;font-weight:800;letter-spacing:0.07em",
    Plum: "text-align:center;color:white;background:" + accent + ";padding:0.26em 0.65em;border-radius:0.35em",
    Gazette: "border-top:0.14em double " + accent + ";border-bottom:1px solid " + accent + ";padding:0.22em 0;text-align:center",
    Bamboo: "text-align:center;letter-spacing:0.12em;padding:0.35em 0;background:" + tint,
    Cobalt: "padding:0.2em 0.6em;background:" + accent + ";color:white;border-left:0.28em solid " + border,
    Petal: "background:" + tint + ";padding:0.26em 0.75em;border-radius:2em;text-align:center",
    Slate: "border:1px dashed " + border + ";padding:0.25em 0.55em;background:" + tint,
    Sienna: "padding-bottom:0.24em;border-bottom:1px solid " + border,
    Teal: "padding-top:0.35em;border-top:0.18em solid " + accent + ";letter-spacing:0.035em",
  };
  return "color:" + accent + ";" + styles[theme];
}

export function prefixFor(theme: Theme, index: number) {
  if (theme === "Sienna") return String(index).padStart(2, "0") + " / ";
  if (theme === "Slate") return "# ";
  return "";
}

export function quoteStyle(theme: Theme, color?:string) {
  const { accent, border, tint, quote } = palette(theme, color);
  const styles = {
    bar: "border-left:3px solid " + border + ";background:" + tint,
    outline: "border:1px solid " + border + ";border-radius:6px",
    plain: "text-align:center;border-left:2px solid " + border + ";font-family:" + faces.serif,
    panel: "background:" + tint + ";border-radius:12px",
    rule: "border-top:1px solid " + border + ";border-bottom:1px solid " + border,
  };
  return "margin:20px 0;padding:13px 18px;color:" + accent + ";" + styles[quote];
}
