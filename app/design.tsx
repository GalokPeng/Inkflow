"use client";

import type { CSSProperties } from "react";
import Presets from "./presets";
import { Check, CircleHelp, Images, Palette, RotateCcw, TextCursorInput, Type, X } from "lucide-react";
import { parser } from "@lezer/markdown";
import { faces, layoutFor, layoutSchema, prefixFor, themeNames, themes, themeSchema, type Layout } from "@/lib/design";
import type { Figure } from "@/lib/markdown";
import { newDraft, type Draft } from "@/lib/types";
import { useLanguage } from "./language";
import type { EditorRef } from "./editor";

const preference = "inkflow:article-style";
export function freshDraft() {
  const draft = newDraft();
  try {
    const stored = JSON.parse(localStorage.getItem(preference) || "null");
    if (stored) return { ...draft, theme: themeSchema.parse(stored.theme), layout: layoutSchema.parse(stored.layout) };
  } catch { /* An old or unavailable preference should never prevent writing. */ }
  return draft;
}

const tabs = { Themes: Palette, Typography: Type, Images: Images };
export type StyleTab = keyof typeof tabs;
type Props = {
  draft: Draft;
  update: (value: Partial<Draft>) => void;
  tab: StyleTab;
  switchTab: (tab: StyleTab | null) => void;
  figures: Figure[];
  figure: number;
  selectFigure: (index: number) => void;
  editor: EditorRef;
  notify: (message: string) => void;
};

function Range({ label, min, max, step = 1, suffix = "px", value, change }: {
  label: string; min: number; max: number; step?: number; suffix?: string; value: number; change: (value: number) => void;
}) {
  const { t } = useLanguage();
  return <label className="style-range">
    <span>{t(label)}</span>
    <input type="range" min={min} max={max} step={step} value={value} aria-label={t(label)}
      onChange={e => change(e.target.valueAsNumber)}/>
    <output>{value}{suffix}</output>
  </label>;
}

function Choices<T extends string>({ label, options, value, change }: {
  label: string; options: Record<T,string>; value: T; change: (value: T) => void;
}) {
  const { t } = useLanguage();
  return <div className="style-options" role="group" aria-label={t(label)}>
    <h4>{t(label)}</h4>
    <div>{(Object.keys(options) as T[]).map(id =>
      <button key={id} aria-pressed={id === value} onClick={() => change(id)}>{t(options[id])}</button>)}</div>
  </div>;
}

function Toggle({ label, value, change }: { label: string; value: boolean; change: (next: boolean) => void }) {
  const { t } = useLanguage();
  return <button className="style-toggle" aria-pressed={value} onClick={() => change(!value)}>
    {t(label)}<span className="toggle"/>
  </button>;
}

// Use the source location of this exact occurrence. Duplicate files can have
// different captions. Reference-style images keep their shared definition.
function titleRange(editor: EditorRef, figure: Figure) {
  const view = editor.current;
  if (!view || figure.line === null || figure.line >= view.state.doc.lines) return;
  const line = view.state.doc.line(figure.line + 1);
  let range: { from: number; to: number } | undefined;
  parser.parse(line.text).iterate({ enter(node) {
    if (node.name !== "Image") return;
    const url = node.node.getChild("URL");
    if (url && line.text[node.to - 1] === ")") {
      range = { from: line.from + url.to, to: line.from + node.to - 1 };
    }
    return false;
  } });
  return range;
}

function ImageEditor({ figures, figure, selectFigure, editor }: Pick<Props,"figures" | "figure" | "selectFigure" | "editor">) {
  const { t } = useLanguage();
  const index = Math.min(figure, figures.length - 1);
  const item = figures[index];
  const range = item && titleRange(editor, item);
  return <div className="caption-editor">
    <h4><TextCursorInput size={15}/>{t("Edit caption")}</h4>
    {item && <div className="figure-choice">
      <img src={item.src} alt={item.alt}/>
      <select aria-label={t("Select image")} value={index} onChange={e => selectFigure(Number(e.target.value))}>
        {figures.map((f,i) => <option key={i} value={i}>{i + 1} · {f.alt || t("Image")}</option>)}
      </select>
    </div>}
    {range && <input key={index} aria-label={t("Image caption")} type="text" maxLength={500}
      placeholder={t("Write a caption or photo credit…")} value={item.title}
      onChange={e => {
        const caption = e.target.value.replaceAll("&", "&amp;").replaceAll("\\", "\\\\").replaceAll('"', '\\"');
        const insert = caption ? ' "' + caption + '"' : "";
        editor.current?.dispatch({ changes: { ...range, insert }, userEvent:"input.caption" });
      }}/>}
    <p>{t(!item ? "Place an image in its own paragraph to add a caption." :
      range ? "Click an image in the preview to edit its Markdown title here." : "Edit the title in the Markdown image definition.")}</p>
    {!item && <code>![{t("Description")}](photo.jpg "{t("Image caption")}")</code>}
  </div>;
}

export default function StylePanel(props: Props) {
  const { draft, update, tab, switchTab, notify } = props;
  const { t } = useLanguage();
  const layout = layoutFor(draft.theme, draft.layout);
  function set(patch: Layout) {
    update({ layout: { ...draft.layout, ...patch } });
  }
  function remember() {
    try {
      localStorage.setItem(preference, JSON.stringify({ theme: draft.theme, layout: draft.layout || {} }));
      notify("Style saved for new drafts");
    } catch { notify("Storage unavailable"); }
  }
  return <aside className="design-panel" aria-label={t("Article formatting")}>
    <header>
      <h3>{t("Article formatting")}</h3>
      <button className="icon" aria-label={t("Close formatting")} onClick={() => switchTab(null)}><X size={18}/></button>
    </header>
    <div className="design-tabs">
      {(Object.keys(tabs) as StyleTab[]).map(key => {
        const Icon = tabs[key];
        return <button key={key} aria-pressed={tab === key} onClick={() => switchTab(key)}>
          <Icon size={15}/>{t(key)}
        </button>;
      })}
    </div>
    <div key={tab} className="design-scroll scroll">
      {tab === "Themes" && <><Presets {...{draft, update, notify}}/><div className="theme-grid">
        {themeNames.map(name => {
          const theme = themes[name];
          const selected = draft.theme === name;
          const swatch = { "--accent":theme.accent, "--tint":theme.tint, "--border":theme.border } as CSSProperties;
          return <button className={"theme-card theme-" + name} key={name} style={swatch} aria-pressed={selected}
            aria-label={t(name)} onClick={() => { if (!selected || draft.layout?.accent) { const layout = {...draft.layout}; delete layout.accent; update({theme:name,layout}); } }}>
            <span className="theme-sample" aria-hidden="true">
              <b style={{fontFamily: faces[theme.face]}}>{prefixFor(name,1)}{t(name)}</b>
              <i/><i/><i/>
            </span>
            <span className="theme-label"><i/>{t(name)}{selected && <Check size={15}/>}</span>
          </button>;
        })}
      </div></>}
      {tab === "Typography" && <div className="style-fields">
        <label className="accent-control">{t("Accent color")}
          <input type="color" value={layout.accent} onChange={event => set({ accent:event.target.value })}/></label>
        <Choices label="Typeface" options={{sans:"Sans",serif:"Serif",mono:"Mono"}} value={layout.face} change={face => set({face})}/>
        <Range label="Font size" min={14} max={20} value={layout.size} change={size => set({size})}/>
        <Range label="Line height" min={1.4} max={2.2} step={0.1} suffix="" value={layout.leading} change={leading => set({leading})}/>
        <Range label="Paragraph gap" min={6} max={32} value={layout.spacing} change={spacing => set({spacing})}/>
        <Range label="Letter spacing" min={0} max={2} step={0.1} value={layout.tracking} change={tracking => set({tracking})}/>
        <hr/>
        <Toggle label="Indent first line" value={layout.indent} change={indent => set({indent})}/>
        <Toggle label="Justify paragraphs" value={layout.justify} change={justify => set({justify})}/>
        <hr/>
        <Toggle label="External links as references" value={layout.references} change={references => set({references})}/>
        <p className="style-tip"><CircleHelp size={15}/>{t("Number external URLs and collect them at the end. WeChat article links stay clickable.")}</p>
      </div>}
      {tab === "Images" && <div className="style-fields">
        <ImageEditor {...props}/>
        <label className="style-select">{t("Caption style")}
          <select value={layout.caption} aria-label={t("Caption style")} onChange={e => set({caption: e.target.value as Layout["caption"]})}>
            {Object.entries({center:"Centered",number:"Numbered",note:"Side rule",credit:"Photo credit",hidden:"Hidden"}).map(([id,label]) =>
              <option key={id} value={id}>{t(label)}</option>)}
          </select>
        </label>
        {layout.caption !== "hidden" && <>
          <Toggle label="Use alt text when caption is empty" value={layout.useAlt} change={useAlt => set({useAlt})}/>
          <Range label="Caption size" min={12} max={16} value={layout.captionSize} change={captionSize => set({captionSize})}/>
        </>}
        <hr/>
        <Choices label="Image frame" options={{square:"Square",rounded:"Round",border:"Border",shadow:"Shadow"}} value={layout.frame} change={frame => set({frame})}/>
        <Range label="Image width" min={50} max={100} step={5} suffix="%" value={layout.width} change={width => set({width})}/>
      </div>}
    </div>
    <footer>
      <button className="plain" onClick={() => update({layout:{}})} title={t("Restore theme settings")}><RotateCcw size={14}/>{t("Reset")}</button>
      <button className="btn" onClick={remember}>{t("Set as default")}</button>
      <button className="btn primary" onClick={() => switchTab(null)}>{t("Done")}</button>
    </footer>
  </aside>;
}
