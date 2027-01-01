"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type UIEvent } from "react";
import type { EditorView } from "@codemirror/view";
import {
  Check, ChevronDown, Clock3, CircleHelp, HardDrive, CircleAlert, Copy, Eye, PanelLeftClose, PanelLeftOpen, Image as ImageIcon,
  Monitor, Moon, Sun, SlidersHorizontal, Settings, Smartphone, Sparkles, UserRound, ArrowDownUp, PenLine,
} from "lucide-react";
import { themes, newDraft, type Draft } from "@/lib/types";
import { articleBackup, libraryBackup, restoreBackup } from "@/lib/article-file";
import { DraftConflict, importDrafts, loadDrafts, saveDraft } from "@/lib/storage";
import { renderArticle, wordCount } from "@/lib/markdown";
import { copyArticle, imageName, readImage } from "@/lib/browser";
import { Dialogs, WeChat, type Panel } from "./dialogs";
import { Language, LanguageMenu, languagePreference, languageUI, resolveLanguage, useLanguage, type Locale, type Preference } from "./language";
import StylePanel, { freshDraft, type StyleTab } from "./design";
import { imageEdits, type Illustration } from "@/lib/illustrations";
import { isolateHistory } from "@codemirror/commands";
import { flaggedLines } from "@/lib/highlights";
import { changeDraft, remember } from "@/lib/revisions";
import Library, { type Section } from "./library";
import { DraftSidebar, useDraftSidebar } from "./drafts";
import { GettingStarted, shouldShowGuide, type Practice } from "./getting-started";
import { cancelPolish, preparePractice } from "./polish";
import { EditorBar, MarkdownEditor, replaceSelection } from "./editor";

function date(value: number, locale: string) {
  return new Date(value).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric" });
}

export default function Studio() {
  const [preference, setPreference] = useState<Preference>("system");
  const [language, setLanguage] = useState<Locale>("en");
  const { t, locale } = languageUI[language];
  const [dark, setDark] = useState(false);
  useEffect(() => {
    try { setDark(localStorage.getItem("inkflow:dark") === "1"); } catch { /* session only */ }
  }, []);
  useEffect(() => { document.documentElement.toggleAttribute("data-dark", dark); }, [dark]);
  function toggleDark() {
    setDark(!dark);
    try { localStorage.setItem("inkflow:dark",dark ? "0" : "1"); } catch { /* session only */ }
  }
  const [mode, setMode] = useState<"loading" | "first" | "editor" | "replay">("loading");

  useEffect(() => {
    const syncLanguage = () => setLanguage(resolveLanguage(preference));
    syncLanguage();
    window.addEventListener("languagechange", syncLanguage);
    return () => window.removeEventListener("languagechange", syncLanguage);
  }, [preference]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = t("Inkflow · WeChat Markdown Studio");
  }, [locale, t]);

  useEffect(() => {
    const choice = languagePreference();
    setPreference(choice);
    setLanguage(resolveLanguage(choice));
    setMode(shouldShowGuide() ? "first" : "editor");
  }, []);

  const workspace = { dark, toggleDark, preference, setPreference, openGuide: () => setMode("replay") };
  return <Language.Provider value={languageUI[language]}>
    {mode === "loading" && <main className="loading"><img alt="Inkflow" src="/icon.svg" width={42}/></main>}
    {(mode === "editor" || mode === "replay") && <div hidden={mode === "replay"}>
      <Workspace {...workspace}/>
    </div>}
    {(mode === "first" || mode === "replay") && <GettingStarted onClose={() => setMode("editor")}>
      {practice => <Workspace {...workspace} practice={practice}/>}
    </GettingStarted>}
  </Language.Provider>;
}

type WorkspaceProps = {
  dark:boolean;
  toggleDark:() => void;
  preference: Preference;
  setPreference: (value: Preference) => void;
  openGuide: () => void;
  practice?: Practice;
};

function Workspace({ dark, toggleDark, preference, setPreference, openGuide, practice }: WorkspaceProps) {
  const { t, zh, locale } = useLanguage();
  const initialChinese = useRef(zh);
  const training = !!practice;
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const openDrafts = useRef(drafts);
  openDrafts.current = drafts;
  const checkpoint = useRef<Draft | null>(null);
  const [returnPanel, setReturnPanel] = useState<Panel | null>(null);
  const [assistantContext, setAssistantContext] = useState({text:"",position:0,startImages:false,version:0});
  const [assistantActivity,setAssistantActivity] = useState<"editing" | "chat" | null>(null);
  const [highlight, setHighlight] = useState(true);
  const [section, setSection] = useState<Section | null>(null);
  const [editorEpoch, setEditorEpoch] = useState(0);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [localTab, changeStyleTab] = useState<StyleTab | null>(null);
  const [figure, setFigure] = useState(0);
  const [mobile, setMobile] = useState(false);
  const [showPreview, setPreview] = useState(false);
  const [focus, setFocus] = useState(false);
  const [sync, setSync] = useState(true);
  const [state, setState] = useState("Saved locally");
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const editor = useRef<EditorView | null>(null);
  const source = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const scrolling = useRef<HTMLElement | null>(null);
  const imageFile = useRef<HTMLInputElement>(null);
  const coverFile = useRef<HTMLInputElement>(null);
  const mdFile = useRef<HTMLInputElement>(null);
  const draft = practice?.draft ?? drafts[0];
  const step = practice?.step;
  const styleTab = practice ? (step === "choose" ? "Themes" : step === "caption" ? "Images" : null) : localTab;
  const assistantOpen = panel === "assistant";
  const assistantBusy = assistantOpen && !!assistantActivity;
  const sidebar = useDraftSidebar(training || focus || !!styleTab, assistantOpen);
  const preview = practice ? !["title","polish","revert","preview"].includes(practice.step) : showPreview;

  function setStyleTab(tab: StyleTab | null) {
    if (practice) {
      if ((step === "themes" && tab === "Themes") || (step === "photo" && tab === "Images")) practice.advance();
      return;
    }
    if (tab && assistantOpen && !assistantBusy) setPanel(null);
    changeStyleTab(tab);
    if (tab) setPreview(true);
  }

  function notify(text: string) {
    clearTimeout(timer.current);
    setNotice(text);
    timer.current = setTimeout(() => { setNotice(""); setCopied(false); }, 3000);
  }

  useEffect(() => {
    if (training) return;
    let disposed = false;
    loadDrafts(initialChinese.current).then(data => { if (!disposed) setDrafts(data); }).catch(() => {
      if (!disposed) { setDrafts([newDraft(true, initialChinese.current)]); setState("Storage unavailable"); }
    });
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) {
        changeStyleTab(null);
        setFocus(false);
      }
    }
    window.addEventListener("keydown", escape);
    return () => { disposed = true; window.removeEventListener("keydown", escape); clearTimeout(timer.current); };
  }, [training]);

  useEffect(() => {
    if (panel || sidebar.drawer || section) cancelPolish(editor.current);
  }, [panel, sidebar.drawer, section]);

  useEffect(() => {
    if (step === "polish" || step === "revert") {
      const frame = requestAnimationFrame(() => {
        if (editor.current) preparePractice(editor.current, step === "revert");
      });
      return () => cancelAnimationFrame(frame);
    } else if (step === "themes" || step === "preview") {
      editor.current?.dispatch({ selection: { anchor:0 } });
    }
  }, [step]);

  useEffect(() => {
    if (!draft || training) return;
    let active = true;
    function saveShortcut(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && !document.querySelector("dialog:modal")) {
        e.preventDefault();
        saveNow();
      }
    }
    window.addEventListener("keydown", saveShortcut);
    setState("Saving…");
    const pending = checkpoint.current === draft ? Promise.resolve() : saveDraft(draft);
    checkpoint.current = null;
    pending.then(() => {
      if (active) {
        localStorage.setItem("inkflow:current", draft.id);
        setState("Saved locally");
      }
    }).catch(error => {
      if (error instanceof DraftConflict) recoverConflict(error, draft);
      else if (active) setState("Not saved");
    });
    return () => { active = false; window.removeEventListener("keydown", saveShortcut); };
  }, [draft, training]);

  function recoverConflict(error: DraftConflict, sourceDraft: Draft) {
    if (!openDrafts.current.includes(sourceDraft)) return;
    const latest = error.latest;
    const copy: Draft = {
      ...sourceDraft, id:crypto.randomUUID(),
      title:(sourceDraft.title || t("Untitled article")).slice(0,50) + (zh ? "（恢复副本）" : " (recovered)"),
      versions:remember(sourceDraft), revision:undefined, savedBy:undefined, delivery:undefined, updated:Date.now(),
    };
    setDrafts(all => all.flatMap(item => item !== sourceDraft ? [item] :
      latest && !latest.deletedAt ? [copy,latest] : [copy]));
    // A user can switch drafts while the conflicting write is in flight.
    // In that case the active draft autosave effect won't pick up this copy.
    if (openDrafts.current[0] !== sourceDraft) {
      void saveDraft(copy).catch(() => notify("Local save failed. Export the recovered copy."));
    }
    notify("Another tab changed this article. Your edits are in a separate copy.");
  }

  async function saveNow() {
    try {
      await saveDraft(draft);
      localStorage.setItem("inkflow:current", draft.id);
      setState("Saved locally");
      notify("Article saved in this browser");
    } catch (error) {
      if (error instanceof DraftConflict) return recoverConflict(error, draft);
      setState("Not saved");
      notify("Storage unavailable. Save an article file from My drafts.");
    }
  }

  const article = useMemo(() => draft && renderArticle(draft.markdown, draft.theme, draft.assets, draft.layout),
    [draft?.markdown, draft?.theme, draft?.assets, draft?.layout]);
  const highlights = useMemo(() => article && draft?.report ? flaggedLines(article,draft.report) : undefined,[article,draft?.report]);
  const words = useMemo(() => wordCount(article?.text || ""), [article]);
  if (!draft) return <main className="loading"><img alt="Inkflow" src="/icon.svg" width={42}/></main>;

  function update(patch: Partial<Draft>, explicit = false) {
    if (practice) return practice.update(patch);
    setDrafts(all => all.map(item => item.id === draft.id ? changeDraft(item, patch, explicit) : item));
  }

  function showArticle(d: Draft) {
    setFigure(0);
    setStyleTab(null);
    setDrafts(all => [d, ...all.filter(x => x.id !== d.id)]);
    setPreview(false);
    scrolling.current = null;
    source.current?.scrollTo(0,0);
    paper.current?.scrollTo(0,0);
  }

  function select(d: Draft) {
    if (d.id !== draft.id) {
      if (assistantOpen) setPanel(null);
      showArticle(d);
    }
    sidebar.close();
  }

  // The workflow waits for durable storage between steps. Avoid writing the
  // same article and its cover again when React displays that checkpoint.
  async function saveArticle(d: Draft) {
    setAssistantContext(prev=>({text:"",position:0,startImages:false,version:prev.version+1}));
    try {
      await saveDraft(d);
      checkpoint.current = d;
    } catch {
      throw new Error("Local save failed. Workflow paused. Export your article from My drafts.");
    } finally {
      // An illustration checkpoint can change the Markdown without changing
      // the draft ID. CodeMirror reads its initial document only on mount.
      if (editor.current?.state.doc.toString() !== d.markdown) setEditorEpoch(n=>n+1);
      showArticle(d);
    }
  }

  async function remove(d: Draft) {
    try {
      await saveDraft(d, "trash");
      notify("Moved to the recycle bin");
      if (draft.id === d.id) {
        if (assistantOpen) setPanel(null);
        setFigure(0);
        setStyleTab(null);
        setPreview(false);
        source.current?.scrollTo(0,0);
        paper.current?.scrollTo(0,0);
      }
      const empty = freshDraft();
      setDrafts(all => {
        const others = all.filter(x => x.id !== d.id);
        return others.length ? others : [empty];
      });
    } catch { sidebar.close(); notify("Could not delete this draft."); }
  }

  function openAssistant(startImages = false) {
    const view = editor.current;
    if (!view || practice || assistantBusy) return;
    if (assistantOpen && !startImages) { setPanel(null); return; }
    const {from,to} = view.state.selection.main;
    const text = view.state.sliceDoc(from,to).trim();
    setAssistantContext(prev=>({text,position:to,startImages,version:prev.version+1}));
    setStyleTab(null);
    if (startImages) setPreview(false);
    setPanel("assistant");
  }

  function insertImages(pictures:Illustration[],partial:boolean) {
    const view = editor.current;
    if (!view || view.state.doc.toString() !== draft.markdown || draft.id !== openDrafts.current[0]?.id) {
      throw new Error("The article changed. Try again.");
    }
    const {assets,changes} = imageEdits(draft,pictures);
    update({assets,versions:remember(draft)});
    view.dispatch({
      changes,annotations:isolateHistory.of("full"),userEvent:"input.illustrate",
      selection:{anchor:changes[0].from+changes[0].insert.length},scrollIntoView:true,
    });
    if (matchMedia("(max-width:820px)").matches) setPanel(null);
    setAssistantContext(prev=>({text:"",position:view.state.selection.main.to,startImages:false, version:prev.version+1}));
    setStyleTab(null);
    setFocus(false);
    setPreview(true);
    notify(partial ? "Some images failed. Completed images were inserted." : "Images inserted. Undo with Ctrl/⌘ + Z.");
  }

  function handleFile(task: (file: File) => Promise<void>) {
    return (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (file) task(file).catch(err => { setPanel(null); sidebar.close(); notify(err.message); });
    };
  }

  async function insertImage(file: File, cover = false) {
    const view = editor.current;
    const data = await readImage(file, cover);
    if (view !== editor.current) return;
    useImage(imageName(file, draft.assets), data, cover);
  }

  function useImage(name: string, data: string, cover: boolean) {
    const view = editor.current;
    update({ assets: { ...draft.assets, [name]: data }, ...((cover || !draft.cover) && { cover: name }) });
    if (!cover && view) {
      const current = view.state.selection.main;
      const gap = view.state.doc.lineAt(current.from).text ? "\n\n" : "";
      replaceSelection(view, gap + "![" + name.replace(/\.[^.]*$/, "") + "](" + name + ")\n\n");
    }
  }

  async function importDraft(file: File) {
    if (/\.json$/i.test(file.name)) {
      const imported = restoreBackup(await file.text());
      await importDrafts(imported);
      setDrafts(all => [...imported.slice(1), ...all]);
      select(imported[0]);
      return;
    }
    if (file.size > 1_000_000) throw new Error("Choose a Markdown file under 1 MB.");
    const raw = (await file.text()).replace(/\r\n?/g, "\n").replace(/^\uFEFF/, "");
    const heading = /^#\s+([^\n]+)\n*/.exec(raw);
    const title = heading ? heading[1].trim() : file.name.replace(/\.[^.]+$/, "");
    const markdown = heading ? raw.slice(heading[0].length) : raw;
    select({ ...freshDraft(), title, markdown });
  }

  function download(backup = false, all = false) {
    const file = backup ? new Blob([all ? libraryBackup(drafts) : articleBackup(draft)], { type: "application/json" }) : new Blob([(draft.title ? "# " + draft.title + "\n\n" : "") + draft.markdown], { type: "text/markdown;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = all ? "Inkflow-library.inkflow.json" : (draft.title.replace(/[<>:"/\\|?*]/g, "") || t("Untitled")) + (backup ? ".inkflow.json" : ".md");
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 3000);
  }

  function scroll(e: UIEvent<HTMLElement>, target: HTMLElement | null) {
    const current = e.currentTarget;
    if (!sync || !target || scrolling.current === current || !target.clientHeight) return;
    const range = current.scrollHeight - current.clientHeight;
    if (range <= 0) return;
    scrolling.current = target;
    target.scrollTop = (current.scrollTop / range) * (target.scrollHeight - target.clientHeight);
    requestAnimationFrame(() => { if (scrolling.current === target) scrolling.current = null; });
  }

  async function copy() {
    try { await copyArticle(draft); setCopied(true); notify("Formatted article copied"); }
    catch (err) { notify(err instanceof Error ? err.message : "Clipboard unavailable"); }
  }

  function selectFigure(index: number) {
    setFigure(index);
    const item = article.figures[index];
    if (item) paper.current?.querySelectorAll(".article img")[item.imageIndex]?.scrollIntoView({block:"nearest"});
  }

  const stored = state === "Saved locally" || state === "Saving…";
  const dateText = date(draft.updated, locale);
  const minutes = Math.max(1, Math.ceil(words/220));
  return <main className={"studio" + (assistantOpen ? " with-assistant" : "") + (sidebar.pinned ? " with-drafts" : "") + (focus ? " focused" : "") + (preview ? " show-preview" : "")}>
    <header className="topbar" inert={assistantBusy}>
      <div className="brand-area">
        <div className="brand"><img src="/icon.svg" alt="" width={35} height={35}/>Inkflow</div>
        <button className="icon drafts-btn" onClick={sidebar.toggle} aria-label={t("My drafts")}
          title={t(sidebar.pinned ? "Collapse drafts" : "My drafts")} aria-expanded={sidebar.pinned || sidebar.drawer}>
          {sidebar.pinned ? <PanelLeftClose size={19}/> : <PanelLeftOpen size={19}/>}
        </button>
      </div>
      {!sidebar.pinned && <i/>}
      {practice ? <span className="saved">{t("Practice draft")}</span> : <button className={"saved" + (stored ? "" : " danger")} onClick={saveNow} aria-label={t("Save locally")} title={t("Save in this browser (Ctrl+S)")}>
        {stored ? <HardDrive size={17}/> : <CircleAlert size={17}/>}<span aria-live="polite">{t(state)}</span>
      </button>}
      <span className="preview-tag">2.0 · {t("Dev preview")}</span>
      <div className="top-actions">
        <LanguageMenu preference={preference} onChange={setPreference}/>
        <button className="icon settings-btn" title={t("Settings")} aria-label={t("Settings")} onClick={() => setPanel("settings")}><Settings size={20}/></button>
        <i/>
        <button className="btn writer-btn" aria-expanded={assistantOpen} aria-controls={assistantOpen ? "assistant-sidebar" : undefined} onClick={() => openAssistant()}><Sparkles size={16}/>{t("AI Assistant")}</button>
        <button className="btn ai" onClick={() => practice ? practice.advance() : setPanel("check")} aria-label={t("Zhuque AI Check")}><Sparkles size={17}/><span><span className="long">{t("Zhuque")} </span>{t("AI Check")}</span>
          {draft.report && <span className="checked"/>}
        </button>
        <button className="btn primary push-btn" onClick={() => practice ? practice.advance() : setPanel("push")} aria-label={t("Push to WeChat")}><WeChat/><span>{t("Push")}<span className="long">{zh ? "到公众号" : " to WeChat"}</span></span></button>
      </div>
    </header>

    <nav className="mode" inert={assistantBusy} aria-label={t("Workspace")}>
      <button aria-pressed={!preview} onClick={() => { setPreview(false); setStyleTab(null); }}><PenLine size={15}/>Markdown</button>
      <button aria-pressed={preview} onClick={() => { if (practice) practice.advance(); else setPreview(true); }}><Eye size={16}/>{t("Preview")}</button>
      <button className="writer-btn" aria-expanded={assistantOpen} aria-controls={assistantOpen ? "assistant-sidebar" : undefined} onClick={() => openAssistant()}><Sparkles size={15}/>{t("AI Assistant")}</button>
    </nav>
    <div className="work-area">
      {!practice && (sidebar.pinned || sidebar.drawer) && <DraftSidebar disabled={assistantBusy} key={draft.id}
        {...{drafts, select, remove, download}} drawer={sidebar.drawer} close={sidebar.close}
        library={key => { sidebar.close(); setSection(key); }}
        create={() => {
          select(freshDraft());
          requestAnimationFrame(() => source.current?.querySelector<HTMLInputElement>(".article-title")?.focus());
        }}
        importDraft={() => mdFile.current?.click()}/>}
      <div inert={assistantOpen && assistantActivity === "editing"} className={"split" + (styleTab ? " formatting" : "")}>
        <section className="editor-pane">
          <EditorBar viewRef={editor} addImage={() => imageFile.current?.click()} focus={focus} toggleFocus={() => { setStyleTab(null); setFocus(!focus); }}/>
          <div className="source scroll" ref={source} onScroll={e => scroll(e, paper.current)}>
            <div className="source-inner">
              <div className="metadata">
                <input className="article-title" placeholder={t("Article title")} aria-label={t("Article title")} maxLength={64}
                  value={draft.title} onChange={e => update({ title: e.target.value })}/>
                <div className="byline">
                  <label><UserRound size={15}/><input aria-label={t("Author")} value={draft.author} maxLength={16} placeholder={t("Author")} onChange={e => update({ author: e.target.value })}/></label>
                  <i/>
                  <button className="cover-btn" onClick={() => setPanel("cover")}><ImageIcon size={15}/>{t(draft.cover ? "Cover image" : "Add cover")}<ChevronDown size={13}/></button>
                </div>
              </div>
              <MarkdownEditor key={draft.id + editorEpoch} highlights={highlight ? highlights : undefined} practiceRevision={practice?.revision} viewRef={editor} initial={draft.markdown}
                onIllustrate={practice ? undefined : ()=>openAssistant(true)}
                onChange={(markdown, polished) => update({ markdown }, polished)} onImage={file => insertImage(file).catch(err => notify(err.message))}/>
            </div>
          </div>
        </section>
        <section className="preview-pane">
          <div className="bar preview-bar">
            <div className="pane-title"><Eye size={18}/> <span><span className="long">{zh ? "公众号" : "WeChat "}</span>{t("Preview")}</span></div>
            <div className="devices" aria-label={t("Preview width")}>
              <button title={t("Desktop preview")} aria-label={t("Desktop preview")} aria-pressed={!mobile} onClick={() => setMobile(false)}><Monitor size={16}/></button>
              <button title={t("Mobile preview")} aria-label={t("Mobile preview")} aria-pressed={mobile} onClick={() => setMobile(true)}><Smartphone size={16}/></button>
            </div>
            <button className="plain theme-btn" aria-label={t("Article theme")} title={t("Article theme")}
              aria-expanded={styleTab === "Themes"} onClick={() => setStyleTab(styleTab === "Themes" ? null : "Themes")}>
              <span style={{background:draft.layout?.accent || themes[draft.theme].accent}}/>{t(draft.theme)}<ChevronDown size={13}/>
            </button>
            <button className="plain format-btn" aria-label={t("Article formatting")} title={t("Article formatting")}
              aria-expanded={!!styleTab && styleTab !== "Themes"} onClick={() => setStyleTab(styleTab && styleTab !== "Themes" ? null : "Typography")}>
              <SlidersHorizontal size={16}/><span>{t("Format")}</span>
            </button>
            <i/>
            <button className="plain copy-btn" disabled={!draft.markdown} onClick={copy} title={t("Copy formatted article")}>{copied ? <Check size={16}/> : <Copy size={16}/>}{t(copied ? "Copied" : "Copy")}</button>
          </div>
          <div className="canvas scroll" ref={paper} onScroll={e => scroll(e, source.current)}>
            <article className={"sheet" + (mobile ? " phone" : "")}>
              <h1>{draft.title || <span>{t("Article title")}</span>}</h1>
              <div className="article-meta">
                {draft.author && <span>{draft.author}</span>}<time>{dateText}</time>
              </div>
              <div className="article" dangerouslySetInnerHTML={{ __html: article.html }} onClick={e => {
                const anchor = (e.target as HTMLElement).closest("a");
                if (!anchor && e.target instanceof HTMLImageElement) {
                  const index = Array.from(e.currentTarget.querySelectorAll("img")).indexOf(e.target);
                  const figure = article.figures.findIndex(f => f.imageIndex === index);
                  if (figure >= 0) {
                    setStyleTab("Images");
                    setFigure(figure);
                    requestAnimationFrame(() => selectFigure(figure));
                  }
                }
                if (anchor) {
                  e.preventDefault();
                  if (anchor.getAttribute("href") !== "#") window.open(anchor.href, "_blank", "noopener,noreferrer");
                }
              }}/>
            </article>
          </div>
        </section>
        {styleTab && <StylePanel {...{draft, update, editor, figure, selectFigure, notify}} tab={styleTab}
          switchTab={setStyleTab} figures={article.figures}/>}
      </div>
      {!practice && panel && <Dialogs activity={setAssistantActivity} captureSelection={()=>openAssistant(true)} startImages={assistantContext.startImages} selection={assistantContext} insertImages={insertImages}
        insert={value=>{
          if (editor.current) {
            update({versions:remember(draft)});
            replaceSelection(editor.current,value);
            setPreview(false);
            setStyleTab(null);
            if (matchMedia("(max-width:820px)").matches) setPanel(null);
          }
        }} key={panel} {...{draft, panel, update, saveArticle, returnPanel}}
        close={() => { setReturnPanel(null); setPanel(null); }}
        open={next => { setReturnPanel(panel); setPanel(next); }}
        settingsSaved={message => {
          setPanel(returnPanel);
          setReturnPanel(null);
          notify(message);
        }} pickCover={() => coverFile.current?.click()}
        text={article.text} copy={() => copyArticle(draft)}/>}
    </div>
    <footer className="status">
      <div className="md-mark"><svg width="20" height="15" viewBox="0 0 24 17" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <rect x="1" y="1" width="22" height="15" rx="2"/><path strokeWidth="2" d="M5 12V5l3 4 3-4v7m6-7v6m-3-2 3 3 3-3"/>
      </svg>Markdown</div>
      <i/><span>{words.toLocaleString(locale)}{zh ? " 字" : " words"}</span>
      <span className="reading"><Clock3 size={14}/>{zh ? "约 " + minutes + " 分钟" : minutes + " min read"}</span>
      {highlights && highlights.size > 0 && <button className="marks-btn" aria-label={t("Highlight flagged paragraphs")}
        title={t("Highlight flagged paragraphs")} aria-pressed={highlight} onClick={() => setHighlight(!highlight)}>AI · {highlights.size}</button>}
      <button className="sync" aria-pressed={sync} onClick={() => setSync(!sync)}>
        <ArrowDownUp size={14}/>{t("Sync scroll")}<span className="toggle"/>
      </button>
      <button className="night" onClick={toggleDark} title={t(dark ? "Light mode" : "Dark mode")}
        aria-label={t(dark ? "Light mode" : "Dark mode")}>{dark ? <Sun size={16}/> : <Moon size={16}/>}</button>
      <button disabled={assistantBusy} className="guide-link" onClick={() => { cancelPolish(editor.current); openGuide(); }} title={t("Getting started")} aria-label={t("Getting started")}>
        <CircleHelp size={15}/><span>{t("Getting started")}</span>
      </button>
    </footer>
    <input hidden type="file" accept=".md,.markdown,.txt,.json" ref={mdFile} onChange={handleFile(importDraft)}/>
    <input hidden type="file" accept="image/jpeg,image/png" ref={imageFile} onChange={handleFile(insertImage)}/>
    <input hidden type="file" accept="image/jpeg,image/png" ref={coverFile} onChange={handleFile(file => insertImage(file,true))}/>
    {notice && <div role="status" className="toast">{t(notice)}</div>}
    {!practice && section && <Library headings={article.headings} {...{ section, drafts, update }} close={() => setSection(null)}
      checkpoint={() => update({ versions:remember(draft) })}
      restore={revision => { update(revision, true); setEditorEpoch(n => n+1); setSection(null); setStyleTab(null); setPreview(false); }}
      recover={d => { select(d); setSection(null); }}
      importFile={() => { setSection(null); mdFile.current?.click(); }} backup={() => download(true, true)}
      insert={(name, data, cover) => {
        const existing = Object.keys(draft.assets).find(key => draft.assets[key] === data);
        const safe = existing || imageName(new File([], name, {type:data.startsWith("data:image/png") ? "image/png" : "image/jpeg"}),draft.assets);
        setSection(null);
        setStyleTab(null);
        setPreview(false);
        useImage(safe, data, cover);
      }}
      jump={line => {
        setSection(null);
        setStyleTab(null);
        setPreview(false);
        requestAnimationFrame(() => {
          const view = editor.current;
          if (!view) return;
          view.dispatch({selection:{anchor:view.state.doc.line(line).from},scrollIntoView:true});
          view.focus();
        });
      }}/>}
  </main>;
}
