"use client";

import { useLayoutEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Facet, StateEffect, StateField } from "@codemirror/state";
import { keymap, repositionTooltips, showTooltip, type EditorView } from "@codemirror/view";
import { isolateHistory, undo } from "@codemirror/commands";
import { Check, ChevronDown, ImagePlus, LoaderCircle, Sparkles, Undo2, X } from "lucide-react";
import { readSettings } from "@/lib/credentials";
import { configured, type PolishMode } from "@/lib/providers";
import { fetchModels, polishSelection } from "@/lib/writing-client";
import { useLanguage } from "./language";

type Feedback =
  | { kind: "busy"; control: AbortController }
  | { kind: "message"; text: string }
  | { kind: "done" | "hidden" };

const practiceText = Facet.define<string, string | undefined>({ combine: values => values[0] });
const change = StateEffect.define<Feedback>();
const feedback = StateField.define<Feedback | null>({
  create: () => null,
  update(previous, tr) {
    for (const effect of tr.effects) if (effect.is(change)) return effect.value;
    if (tr.docChanged || (tr.selection && !tr.selection.eq(tr.startState.selection))) return null;
    return previous;
  },
});

export function cancelPolish(view: EditorView | null) {
  if (view?.state.field(feedback, false)?.kind === "busy") {
    view.dispatch({ effects: change.of({ kind: "hidden" }) });
  }
}

async function run(view: EditorView, mode: PolishMode = "polish", direction = "") {
  if (view.state.field(feedback)?.kind === "busy") return;
  const { from, to } = view.state.selection.main;
  const original = view.state.sliceDoc(from, to);
  const message = (text: string) => view.dispatch({ effects: change.of({ kind:"message", text }) });
  if (!original.trim() || original.length > 12000) {
    message("Select between 1 and 12,000 characters to polish.");
    return;
  }

  function apply(insert: string) {
    view.dispatch({
      changes: { from, to, insert },
      annotations: isolateHistory.of("full"),
      selection: { anchor: from + insert.length },
      effects: change.of({ kind:"done" }),
      scrollIntoView:true, userEvent:"input.polish",
    });
  }

  // The walkthrough uses the real replacement and undo history, without accessing credentials.
  const example = view.state.facet(practiceText);
  if (example) return apply(example);

  const control = new AbortController();
  const pending: Feedback = { kind:"busy", control };
  const current = () => !control.signal.aborted && view.state.field(feedback, false) === pending;
  view.dispatch({ effects: change.of(pending) });
  try {
    const { writer } = await readSettings();
    if (!current()) return;
    const account = writer.accounts[writer.provider];
    if (!configured(writer.provider, account)) return message("No writing API is connected.");
    const model = account.model || (await fetchModels(writer, control.signal))[0];
    if (!current()) return;
    if (!model) return message("No writing model is available.");
    const insert = await polishSelection(writer, {
      prompt: original, language: /\p{Script=Han}/u.test(original) ? "zh" : "en",
      model, polish: mode, direction,
    }, control.signal);
    // Typing, moving the selection or changing drafts invalidates this request.
    if (!current()) return;
    if (original === insert) return message("No changes needed.");
    apply(insert);
  } catch (e) {
    if (current()) message(e instanceof Error && !(e instanceof DOMException) ? e.message : "Could not polish this passage.");
  }
}

// Revisiting the Revert step also needs the replacement in CodeMirror's undo history.
export function preparePractice(view: EditorView, polished: boolean) {
  const revision = view.state.facet(practiceText);
  const line = view.state.doc.line(1);
  if (!revision || line.text === revision) return;
  view.dispatch({ selection:{ anchor:0, head:line.to }, scrollIntoView:true });
  if (polished) void run(view);
}

type Bubble = { dom: HTMLElement; view: EditorView; status: Feedback | null };

function Controls({ view, status, illustrate }: Bubble & { illustrate?:()=>void }) {
  const { t } = useLanguage();
  const [more, setMore] = useState(false);
  const [direction, setDirection] = useState("");
  useLayoutEffect(() => { repositionTooltips(view); }, [view, status, more]);

  if (status?.kind === "busy") return <>
    <span role="status"><LoaderCircle size={14} className="spin"/>{t("Polishing…")}</span>
    <button onClick={() => cancelPolish(view)} aria-label={t("Cancel")}><X size={15}/></button>
  </>;
  if (status?.kind === "done") return <>
    <span role="status"><Check size={15}/>{t("Polished")}</span>
    <button className="revert" onClick={() => {
      if (view.state.field(feedback) === status) { undo(view); if (!view.state.facet(practiceText)) view.focus(); }
    }}><Undo2 size={14}/>{t("Revert")}</button>
  </>;
  if (status?.kind === "message") return <span role="status">{t(status.text)}</span>;

  function apply(mode: PolishMode) {
    if (!view.state.facet(practiceText)) view.focus();
    void run(view, mode, direction.trim());
  }
  return <>
    <div className="polish-primary">
      <button type="button" aria-label={t("Polish selection")} title={t("Polish selection") + " (Ctrl/⌘ + Alt + P)"}
        onClick={() => apply("polish")}><Sparkles size={14}/>{t("AI polish")}</button>
      <button type="button" aria-label={t("More writing styles")} aria-expanded={more}
        onClick={() => setMore(!more)}><ChevronDown size={14}/></button>
      {illustrate && <button className="illustrate-selection" onClick={illustrate}><ImagePlus size={14}/>{t("Illustrate selection")}</button>}
    </div>
    {more && <div className="polish-choices">
      <div>
        <button onClick={() => apply("concise")}>{t("Shorten")}</button>
        <button onClick={() => apply("friendly")}>{t("Conversational")}</button>
        <button onClick={() => apply("formal")}>{t("Professional")}</button>
      </div>
      <input value={direction} maxLength={500} placeholder={t("Editing instructions")} aria-label={t("Editing instructions")}
        onChange={event => setDirection(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            apply("polish");
          }
        }}/>
    </div>}
  </>;
}

// CodeMirror anchors the bubble to the selected text. React supplies the
// translated controls. A feedback message only lives for this exact edit.
export function usePolish(practiceRevision?: string, illustrate?:()=>void) {
  const [bubble, setBubble] = useState<Bubble | null>(null);
  const extension = useMemo(() => [
    feedback,
    practiceRevision ? practiceText.of(practiceRevision) : [],
    keymap.of([{ key:"Mod-Alt-p", run(view) { void run(view); return true; } }]),
    showTooltip.compute(["selection", feedback], state => {
      const status = state.field(feedback);
      const { head, empty } = state.selection.main;
      if (status?.kind === "hidden" || (!status && empty)) return null;
      return {
        pos:head, above:true, offset:{x:0,y:6},
        create(view) {
          const dom = document.createElement("div");
          dom.className = "polish-bubble " + (status?.kind || "choose");
          dom.onmousedown = event => { if (!(event.target instanceof HTMLInputElement)) event.preventDefault(); };
          let timer: ReturnType<typeof setTimeout> | undefined;
          let channel: BroadcastChannel | undefined;
          return {
            dom,
            mount() {
              setBubble({ dom, view, status });
              if (status?.kind === "busy" && typeof BroadcastChannel !== "undefined") {
                channel = new BroadcastChannel("inkflow:settings");
                channel.onmessage = () => cancelPolish(view);
              }
              if (status?.kind === "message" || (status?.kind === "done" && !practiceRevision)) {
                timer = setTimeout(() => {
                  if (view.state.field(feedback) === status) view.dispatch({ effects: change.of({ kind:"hidden" }) });
                }, status.kind === "done" ? 8500 : 3200);
              }
            },
            destroy() {
              clearTimeout(timer);
              channel?.close();
              if (status?.kind === "busy") status.control.abort();
              setBubble(old => old?.dom === dom ? null : old);
            },
          };
        },
      };
    }),
  ], [practiceRevision]);
  return { extension, tooltip: bubble && createPortal(<Controls {...bubble} illustrate={illustrate}/>, bubble.dom) };
}
