"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { usePolish } from "./polish";
import { useLanguage } from "./language";
import { Compartment, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, keymap, lineNumbers, placeholder } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, redo, undo } from "@codemirror/commands";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { markdown } from "@codemirror/lang-markdown";
import { GFM } from "@lezer/markdown";
import { tags } from "@lezer/highlight";
import {
  Bold, ChevronDown, Code, Heading, Image as ImageIcon, Italic, Link2, List, ListOrdered,
  Maximize2, Minimize2, Minus, Quote, Redo2, Strikethrough, Table2, Undo2,
} from "lucide-react";

const marks = StateEffect.define<DecorationSet>();
const flags = StateField.define<DecorationSet>({
  create:()=>Decoration.none,
  update(value,tr) {
    for (const effect of tr.effects) if (effect.is(marks)) return effect.value;
    return tr.docChanged ? Decoration.none : value;
  },
  provide:field=>EditorView.decorations.from(field),
});

const color = syntaxHighlighting(HighlightStyle.define([
  { tag: tags.heading, color: "#087d5d", fontWeight: "600", fontSize: "1.14em" },
  { tag: tags.strong, color: "#067c5d", fontWeight: "600" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: tags.quote, color: "#788289", fontStyle: "italic" },
  { tag: tags.url, color: "#3085a3" },
  { tag: [tags.link, tags.contentSeparator], color: "#0a8969" },
  { tag: tags.monospace, color: "#976033" },
  { tag: tags.processingInstruction, color: "#129679", fontWeight: "500" },
]));

type Format = "bold" | "italic" | "strike" | "quote" | "bullets" | "numbered" | "code" | "link" | "table" | "hr" | "h1" | "h2" | "h3" | "normal";

export function replaceSelection(view: EditorView, text: string, start = text.length, length = 0) {
  const { from, to } = view.state.selection.main;
  view.dispatch({
    changes: { from, to, insert: text },
    selection: { anchor: from + start, head: from + start + length },
    scrollIntoView: true, userEvent: "input",
  });
  view.focus();
}

type Translate = (text: string) => string;

function applyFormat(view: EditorView, kind: Format, t: Translate) {
  const { from, to } = view.state.selection.main;
  const { doc } = view.state;
  const value = doc.sliceString(from, to);
  if (kind === "link") {
    const label = value || t("Link text");
    replaceSelection(view, "[" + label + "](https://)", label.length + 3, 8);
  } else if (kind === "table" || kind === "hr") {
    const body = kind === "hr" ? "---" : t("| Column 1 | Column 2 |\n| --- | --- |\n| Text | Text |");
    replaceSelection(view, (from && doc.lineAt(from).text ? "\n\n" : "") + body + "\n\n");
  } else if (kind === "bold" || kind === "italic" || kind === "strike" || kind === "code") {
    const wrap = { bold: "**", italic: "*", strike: "~~", code: value.includes("\n") ? "```" : "`" }[kind];
    const n = wrap.length;
    if (from >= n && doc.sliceString(from - n, from) === wrap && doc.sliceString(to, to + n) === wrap) {
      view.dispatch({ changes: { from: from - n, to: to + n, insert: value }, selection: { anchor: from - n, head: to - n } });
    } else {
      const content = value || t(kind === "code" ? "code" : "text");
      const gap = n === 3 ? "\n" : "";
      replaceSelection(view, wrap + gap + content + gap + wrap, n + gap.length, content.length);
    }
  } else {
    const first = doc.lineAt(from);
    const last = doc.lineAt(to > from && doc.lineAt(to).from === to ? to - 1 : to);
    const lines = doc.sliceString(first.from, last.to).split("\n");
    const listType = kind === "numbered" || kind === "bullets";
    const pattern = listType ? /^([-+*]|\d+\.) / : kind === "quote" ? /^> / : /^#{1,6} /;
    const prefix = { h1: "# ", h2: "## ", h3: "### ", normal: "", quote: "> ", bullets: "- ", numbered: "1. " }[kind];
    const remove = kind === "numbered" ? lines.every(l => /^\d+\. /.test(l)) : lines.every(l => l.startsWith(prefix));
    const insert = lines.map((l,i) => (remove ? "" : kind === "numbered" ? (i+1)+". " : prefix) + l.replace(pattern, "")).join("\n");
    view.dispatch({ changes: { from: first.from, to: last.to, insert }, selection: { anchor: first.from + insert.length }, scrollIntoView: true });
  }
  view.focus();
  return true;
}

export type EditorRef = RefObject<EditorView | null>;
type EditorProps = {
  viewRef: EditorRef;
  initial: string;
  practiceRevision?: string;
  highlights?: Map<number,1|2>;
  onChange: (value: string, polished?:boolean) => void;
  onImage: (file: File) => void;
  onIllustrate?:()=>void;
};

function editorLabels(t: Translate) {
  return [
    placeholder(t("Start writing in Markdown…")),
    EditorView.contentAttributes.of({ "aria-label": t("Markdown editor"), spellcheck: "true", autocapitalize: "sentences" }),
  ];
}

export function MarkdownEditor({ viewRef, initial, onChange, onImage, onIllustrate, practiceRevision, highlights }: EditorProps) {
  const { t } = useLanguage();
  const { extension, tooltip } = usePolish(practiceRevision,onIllustrate);
  const [labels] = useState(() => new Compartment());
  const parent = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onChange, onImage, t });
  callbacks.current = { onChange, onImage, t };
  const start = useRef(initial);
  useEffect(() => {
    const element = parent.current!;
    const view = new EditorView({
      parent: element, doc: start.current,
      extensions: [
        lineNumbers(), history(), flags, markdown({ extensions: GFM }), color, EditorView.lineWrapping,
        labels.of(editorLabels(callbacks.current.t)), extension,
        EditorView.domEventHandlers({
          paste(event) {
            const image = event.clipboardData?.files[0];
            if (!image?.type.startsWith("image/")) return false;
            event.preventDefault();
            callbacks.current.onImage(image);
            return true;
          },
        }),
        keymap.of([
          { key: "Mod-b", run: v => applyFormat(v, "bold", callbacks.current.t) },
          { key: "Mod-i", run: v => applyFormat(v, "italic", callbacks.current.t) },
          { key: "Mod-k", run: v => applyFormat(v, "link", callbacks.current.t) },
          ...defaultKeymap, ...historyKeymap,
        ]),
        EditorView.updateListener.of(update => {
          if (update.docChanged) callbacks.current.onChange(update.state.doc.toString(), update.transactions.some(tr => tr.isUserEvent("input.polish")));
        }),
      ],
    });
    viewRef.current = view;
    return () => { viewRef.current = null; view.destroy(); };
  }, [viewRef, labels, extension]);
  useEffect(() => {
    viewRef.current?.dispatch({ effects: labels.reconfigure(editorLabels(t)) });
  }, [viewRef, labels, t]);
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const ranges = Array.from(highlights || []).flatMap(([line, label]) => line <= view.state.doc.lines ?
      [Decoration.line({class:label===1 ? "flag-ai" : "flag-suspect",
        attributes:{title:t(label===1 ? "AI" : "Suspected AI")}}).range(view.state.doc.line(line).from)] : []);
    view.dispatch({effects:marks.of(Decoration.set(ranges,true))});
  },[highlights,t,viewRef]);
  return <><div className="markdown" ref={parent}/>{tooltip}</>;
}

type BarProps = {
  viewRef: EditorRef;
  addImage: () => void;
  focus: boolean;
  toggleFocus: () => void;
};

export function EditorBar({ viewRef, addImage, focus, toggleFocus }: BarProps) {
  const { t } = useLanguage();
  const [headings, setHeadings] = useState(false);
  const headingButton = useRef<HTMLButtonElement>(null);
  const format = (kind: Format) => {
    if (viewRef.current) applyFormat(viewRef.current, kind, t);
    setHeadings(false);
  };
  function item(label: string, Icon: typeof Bold, action: Format | (() => void), extra = "") {
    return <button title={t(label)} aria-label={t(label)} className={"icon " + extra}
      onClick={() => typeof action === "function" ? action() : format(action)}>
      <Icon size={18} strokeWidth={label.startsWith("Bold") ? 2.7 : 1.9}/>
    </button>;
  }
  return <div className="bar edit-bar">
    <div className="tools" onMouseDown={e => e.preventDefault()}>
      {item("Undo", Undo2, () => viewRef.current && undo(viewRef.current))}
      {item("Redo", Redo2, () => viewRef.current && redo(viewRef.current))}
      <i/>
      <button title={t("Heading")} aria-label={t("Heading")} className="icon heading" ref={headingButton}
        aria-expanded={headings} onClick={() => setHeadings(!headings)}><Heading size={20}/><ChevronDown size={12}/></button>
      {item("Bold (Ctrl+B)", Bold, "bold")}
      {item("Italic (Ctrl+I)", Italic, "italic")}
      {item("Strikethrough", Strikethrough, "strike")}
      <i/>
      {item("Block quote", Quote, "quote")}
      {item("Bulleted list", List, "bullets")}
      {item("Numbered list", ListOrdered, "numbered")}
      <i/>
      {item("Insert link (Ctrl+K)", Link2, "link")}
      {item("Insert image", ImageIcon, addImage)}
      {item("Code", Code, "code")}
      {item("Insert table", Table2, "table")}
      {item("Horizontal rule", Minus, "hr")}
    </div>
    {item(focus ? "Exit focus mode" : "Focus mode", focus ? Minimize2 : Maximize2, toggleFocus, "focus")}
    {headings && <>
      <button className="dismiss" aria-label={t("Close heading menu")} onClick={() => setHeadings(false)} onKeyDown={e => e.key === "Escape" && setHeadings(false)}/>
      <div className="menu heading-menu" style={{ left: Math.max(8, headingButton.current!.getBoundingClientRect().left - 6) }}>
        {(["h1","h2","h3","normal"] as const).map((key,i) => <button key={key} onClick={() => format(key)}>
          {t(i === 3 ? "Paragraph" : "Heading " + (i+1))}
        </button>)}
      </div>
    </>}
  </div>;
}
