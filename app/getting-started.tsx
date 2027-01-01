"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { newDraft, sampleImage, type Draft } from "@/lib/types";
import { renderArticle } from "@/lib/markdown";
import { useLanguage } from "./language";
import { useSpotlight } from "./spotlight";

const storageKey = "inkflow:walkthrough-seen";
export function shouldShowGuide() {
  try { if (localStorage.getItem(storageKey)) return false; }
  catch { /* Storage may be restricted to the session. */ }
  try { return !sessionStorage.getItem(storageKey); }
  catch { return true; }
}

const steps = {
  title: {
    target: ".article-title", title: "Welcome to Inkflow",
    text: "Give this practice article a title, then press Enter or Continue. Your draft stays untouched.",
  },
  polish: {
    target: ".polish-primary button:first-child", title: "Polish a sentence",
    text: "Selecting text opens the writing tools. We’ve selected the first sentence for you. Click AI polish to try a local example.",
  },
  revert: {
    target: ".polish-bubble .revert", title: "Restore the original",
    text: "Only the selected sentence changed. Click Revert to undo the edit. You can also use Undo in the toolbar when writing.",
  },
  preview: {
    target: ".mode button:nth-child(2)", title: "See the WeChat layout",
    text: "Tap Preview to see how your Markdown will look in WeChat.",
  },
  themes: {
    target: ".theme-btn", title: "Explore themes",
    text: "Click the current theme name above the preview to open the theme gallery.",
  },
  choose: {
    target: ".theme-Ocean", title: "Try Ocean",
    text: "Choose Ocean to change the heading and accent colors. Your Markdown stays the same.",
  },
  photo: {
    target: ".article img", title: "Edit the image caption",
    text: "By default, a photo’s alt text appears below it when the caption is empty. Click the photo to write your own.",
  },
  caption: {
    target: ".caption-editor input", title: "Add a caption",
    text: "Type a caption or photo credit, then press Enter or Continue. It takes priority over the alt text.",
  },
  check: {
    target: ".topbar .ai", title: "Find Zhuque AI Check",
    text: "Click AI Check to practice the next step. With Zhuque connected, this is where you review the article before sending it. This practice stays local.",
  },
  send: {
    target: ".push-btn", title: "Send a draft to WeChat",
    text: "Click Push to practice sending a draft to your Official Account. This walkthrough won’t upload or publish anything.",
  },
  finish: {
    target: "", title: "You’re ready to write",
    text: "Use the sidebar button beside Inkflow to find My drafts. Create or import an article there. Drafts save in this browser. Connect writing, Zhuque and WeChat in Settings. Automatic publishing is off by default.",
  },
};

type Step = keyof typeof steps;
export type Practice = {
  step: Step;
  draft: Draft;
  revision: string;
  update: (patch: Partial<Draft>) => void;
  advance: () => void;
};

type GuideProps = {
  children: (practice: Practice) => ReactNode;
  onClose: () => void;
};

export function GettingStarted({ children, onClose }: GuideProps) {
  const { t, zh } = useLanguage();
  const [sample] = useState(() => {
    const original = t("The lake was very, very quiet.");
    const revision = t("The lake was still at dawn.");
    const markdown = [
      original, "## " + t("By the lake"), "![" + t("Morning on the lake") + "](" + sampleImage + ")",
      t("A heron stepped out of the reeds."),
    ].join("\n\n");
    return { revision, draft:{ ...newDraft(true, zh), title:"", markdown } };
  });
  const [draft, setDraft] = useState<Draft>(sample.draft);
  const [step, setStep] = useState<Step>("title");
  const [mobile, setMobile] = useState(() => matchMedia("(max-width:820px)").matches);
  useEffect(() => {
    const query = matchMedia("(max-width:820px)");
    function resize() {
      setMobile(query.matches);
      if (!query.matches) setStep(current => current === "preview" ? "themes" : current);
    }
    query.addEventListener("change", resize);
    return () => query.removeEventListener("change", resize);
  }, []);

  const order = (Object.keys(steps) as Step[]).filter(key => mobile || key !== "preview");
  const index = order.indexOf(step);
  const current = steps[step];
  const { dialog, card, ring } = useSpotlight(current.target);
  const last = step === "finish";
  const entry = step === "title" || step === "caption";
  const ready = step === "title" ? !!draft.title.trim() :
    step === "caption" && !!renderArticle(draft.markdown, draft.theme, draft.assets).figures[0]?.title.trim();

  function advance() {
    if (!last && (!entry || ready)) setStep(order[index + 1]);
  }

  function previous() {
    // Replaying polish requires fresh undo history, even after a caption edit.
    const previousStep = order[index - 1];
    if (previousStep === "polish" || previousStep === "title") {
      setDraft({ ...sample.draft, id:crypto.randomUUID(), title:draft.title });
    } else if (previousStep === "choose") setDraft({ ...draft, theme:sample.draft.theme });
    setStep(previousStep);
  }

  function update(patch: Partial<Draft>) {
    setDraft(value => ({ ...value, ...patch }));
    if ((step === "polish" && patch.markdown?.startsWith(sample.revision)) ||
        (step === "revert" && patch.markdown === sample.draft.markdown) ||
        (step === "choose" && patch.theme)) advance();
  }

  function finish() {
    try { localStorage.setItem(storageKey, "1"); }
    catch {
      try { sessionStorage.setItem(storageKey, "1"); }
      catch { /* The editor still works if the browser blocks storage. */ }
    }
    onClose();
  }

  return <dialog ref={dialog} className="guide" data-step={step} aria-labelledby="guide-label"
    onCancel={e => { e.preventDefault(); finish(); }}
    onKeyDown={e => {
      if (e.nativeEvent.isComposing) return;
      if (entry && e.key === "Enter" && e.target instanceof HTMLInputElement) {
        e.preventDefault();
        advance();
      }
      if (step === "photo" && (e.key === "Enter" || e.key === " ") && e.target instanceof HTMLImageElement) {
        e.preventDefault();
        e.target.click();
      }
    }}>
    {children({ step, draft, revision:sample.revision, update, advance })}
    <div className="guide-focus" ref={ring} aria-hidden="true"/>
    <section className="guide-card" ref={card}>
      <header>
        <img src="/icon.svg" width={21} height={21} alt=""/>
        <strong id="guide-label">{t("Getting started")}</strong>
        <span>{index + 1} / {order.length}</span>
      </header>
      <div className="guide-progress"><div style={{width:(index+1)/order.length*100 + "%"}}/></div>
      <div id="guide-instruction" aria-live="polite" aria-atomic="true">
        <h2>{t(current.title)}</h2>
        <p>{t(current.text)}</p>
      </div>
      <footer>
        {!last && <button className="plain skip-guide" onClick={finish}>{t("Skip guide")}</button>}
        {index > 0 && <button className="icon" aria-label={t("Previous step")} title={t("Previous step")} onClick={previous}>
          <ArrowLeft size={17}/>
        </button>}
        {(entry || last) && <button className="btn primary" disabled={!last && !ready} onClick={last ? finish : advance}>
          {t(last ? "Start writing" : "Continue")}{last ? <Check size={16}/> : <ArrowRight size={16}/>}
        </button>}
      </footer>
    </section>
  </dialog>;
}
