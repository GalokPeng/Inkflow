"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowUpRight, CircleAlert, Check, CircleCheck, ClipboardCopy, ExternalLink,
  Image as ImageIcon, LoaderCircle, Settings, Sparkles,
  X, ArrowLeft,
} from "lucide-react";
import { inspectArticle } from "@/lib/preflight";
import { api, pushToDrafts } from "@/lib/browser";
import { imageSource } from "@/lib/markdown";
import { useLanguage } from "./language";
import Assistant from "./assistant";
import type { ImageContext } from "./illustrate";
import type { Illustration } from "@/lib/illustrations";
import SettingsForm, { type SettingsTab } from "./settings";
import { clearSettings, readSettings, saveSettings } from "@/lib/credentials";
import { defaults, type StudioSettings } from "@/lib/settings";
import type { Draft, Report, Delivery } from "@/lib/types";

export function WeChat({ size = 20 }: { size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
    <path fillRule="evenodd" d="M9.4 2.7C4.5 2.7.6 5.9.6 10c0 2.3 1.3 4.4 3.5 5.8l-.9 2.9 3.4-1.8c.9.2 1.7.4 2.6.4a6.4 6.4 0 0 1-.6-2.6c0-4.1 3.7-7.4 8.4-7.4h.7c-1.3-2.7-4.4-4.6-8.3-4.6Zm-3 4.1a1.2 1.2 0 1 0 .01 2.4A1.2 1.2 0 0 0 6.4 6.8Zm6 0a1.2 1.2 0 1 0 .01 2.4A1.2 1.2 0 0 0 12.4 6.8Z"/>
    <path fillRule="evenodd" d="M16.6 8.5c-4 0-7.1 2.8-7.1 6.1 0 3.4 3.1 6.1 7.1 6.1.8 0 1.6-.1 2.4-.4l2.8 1.6-.7-2.5c1.6-1.1 2.6-2.9 2.6-4.8 0-3.3-3.2-6.1-7.1-6.1Zm-2.4 3.3a1 1 0 1 0 .01 2 1 1 0 0 0-.01-2Zm4.8 0a1 1 0 1 0 .01 2 1 1 0 0 0-.01-2Z"/>
  </svg>;
}

export type Panel = "assistant" | "check" | "push" | "settings" | "cover";
type Props = {
  panel: Panel;
  returnPanel: Panel | null;
  activity: (state:"editing" | "chat" | null) => void;
  startImages:boolean;
  captureSelection:()=>void;
  selection:ImageContext;
  insert:(value:string)=>void;
  insertImages:(pictures:Illustration[],partial:boolean)=>void;
  close: () => void;
  open: (p: Panel) => void;
  draft: Draft;
  saveArticle: (d: Draft) => Promise<void>;
  update: (patch: Partial<Draft>, checkpoint?:boolean) => void;
  pickCover: () => void;
  text: string;
  copy: () => Promise<void>;
  settingsSaved: (message: string) => void;
};

const titles = {
  assistant: ["AI Assistant", Sparkles], check: ["Zhuque AI Check", Sparkles],
  push: ["Push to WeChat", WeChat], settings: ["Studio settings", Settings],
  cover: ["Cover image", ImageIcon],
} as const;
const zhuque = "https://matrix.tencent.com/ai-detect/ai_gen_txt";
const wechat = "https://mp.weixin.qq.com/";
const label = ["Human", "AI", "Suspected AI"];
const percent = (r: number) => +(r*100).toFixed(1) + "%";

function ReportView({ report, expanded = true }: { report: Report; expanded?: boolean }) {
  const { t } = useLanguage();
  return <>
    <div className="report">
      {report.ratios.map((r,i) => <div key={i}>
        <span><i className={"dot label"+i}/>{t(label[i])}</span><b>{percent(r)}</b>
      </div>)}
    </div>
    {report.segments.some(segment => segment.label !== 0) && <p className="muted">
      {t("Matching paragraphs are highlighted in the editor. Red marks AI and amber marks suspected AI. Toggle highlights in the footer.")}
    </p>}
    {report.segments.length > 0 && <details open={expanded}>
      <summary>{t("Text breakdown")} ({report.segments.length})</summary>
      {report.segments.map((s,i) => <p className="segment" key={i}>
        <strong><i className={"dot label"+s.label}/>{t(label[s.label])}</strong> {s.text}
      </p>)}
    </details>}
    <p className="muted">{t("These estimates can be wrong. Review the passages in context before drawing conclusions.")}</p>
  </>;
}

function External({ children, href }: { children: ReactNode; href: string }) {
  return <a href={href} target="_blank" rel="noreferrer">{children} <ArrowUpRight size={14}/></a>;
}

function Cover({ draft, pick, clear }: { draft: Draft; pick: () => void; clear: () => void }) {
  const { t } = useLanguage();
  const src = imageSource(draft.cover, draft.assets);
  return <div className="cover-field">
    {src && <img src={src} alt={t("Selected cover")}/>}
    <button className="btn" onClick={pick}><ImageIcon size={16}/>{t(src ? "Change cover" : "Upload cover")}</button>
    {src && <button className="icon" title={t("Remove cover")} onClick={clear}><X size={16}/></button>}
  </div>;
}

export function Dialogs(props: Props) {
  const { t, zh, locale } = useLanguage();
  const { panel, close, open, draft, update } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const [settings, setSettings] = useState<StudioSettings>(defaults);
  const [ready, setReady] = useState(panel === "cover");
  const [readError, setReadError] = useState(false);
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [settingsTab,setSettingsTab] = useState<SettingsTab>();
  const inSettings = panel === "settings" || !!settingsTab;
  const [title, Icon] = titles[inSettings ? "settings" : panel];
  function configure(tab?:SettingsTab) {
    setError("");
    setSettingsTab(tab);
    dialog.current?.scrollTo(0,0);
  }
  function dismiss() {
    if (working) return;
    if (settingsTab && !accountChange.signal.aborted) configure();
    else close();
  }
  const delivery = draft.delivery?.appId === settings.appId && settings.appId ? draft.delivery : undefined;
  const channel = useRef<BroadcastChannel | null>(null);
  const [accountChange] = useState(() => new AbortController());
  useEffect(() => {
    if (panel === "cover") return;
    let active = true;
    readSettings().then(value => { if (active) setSettings(value); })
      .catch(() => { if (active) setReadError(true); })
      .finally(() => { if (active) setReady(true); });
    // A second tab may change the target account or clear its credentials.
    const listener = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("inkflow:settings");
    if (listener) listener.onmessage = () => {
      accountChange.abort();
      dialog.current?.requestClose();
    };
    channel.current = listener;
    return () => { active = false; listener?.close(); };
  }, [panel, accountChange]);
  const docked = panel === "assistant";
  useLayoutEffect(() => {
    const el = dialog.current!;
    const narrow = matchMedia("(max-width:820px)");
    function show() {
      if (el.open) el.close();
      if (docked && !narrow.matches) el.show();
      else el.showModal();
    }
    function escape(event:KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing && !document.querySelector("dialog:modal")) {
        event.preventDefault();
        el.requestClose();
      }
    }
    show();
    if (docked) {
      narrow.addEventListener("change",show);
      window.addEventListener("keydown",escape);
    }
    return () => {
      narrow.removeEventListener("change",show);
      window.removeEventListener("keydown",escape);
      el.close();
    };
  }, [docked]);

  async function persist(value: StudioSettings | null) {
    let saved = defaults;
    try {
      if (value) saved = await saveSettings(value);
      else await clearSettings();
    } catch (error) {
      if (error instanceof DOMException) throw new Error("Couldn’t update local settings. Check site storage permissions and available space.");
      throw error;
    }
    channel.current?.postMessage("changed");
    setReadError(false);
    setSettings(saved);
    return saved;
  }

  async function run(action: string, task: () => Promise<void>) {
    if (working) return;
    setError("");
    setWorking(action);
    if (docked) props.activity("editing");
    try { await task(); }
    catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); }
    finally { setWorking(""); if (docked) props.activity(null); }
  }

  function button(text: string, action: () => Promise<void>, disabled = false) {
    return <button className="btn primary wide" disabled={!!working || disabled}
      onClick={() => run(text + "…", action)}>
      {working ? <><LoaderCircle className="spin" size={16}/>{t(working)}</> : t(text)}
    </button>;
  }

  function setup(service: string) {
    return <div className="notice">
      <p>{t(readError ? "Could not read saved settings in this browser." : "Add your " + service + " credentials in Settings to connect this browser.")}</p>
      <button className="link" onClick={() => open("settings")}>{t("Open settings")} <Settings size={14}/></button>
    </div>;
  }

  const cover = <Cover draft={draft} pick={props.pickCover} clear={() => update({ cover: "" })}/>;
  const inspection = useMemo(() => panel === "push" ? inspectArticle(draft, settings.coverId) : null,
    [panel, draft, settings.coverId]);
  const failed = (delivery?.status ?? 0) > 1;

  async function copy(mode: "source" | "rich") {
    try {
      if (mode === "rich") await props.copy();
      else await navigator.clipboard.writeText(props.text);
      setCopied(mode);
    } catch { setError("Clipboard access failed. Allow clipboard access in your browser."); }
  }

  return <dialog id={docked ? "assistant-sidebar" : undefined}
    className={"dialog " + (inSettings ? "settings" : panel) + (docked ? " assistant-sidebar" : "")} ref={dialog} aria-labelledby="dialog-title"
    onCancel={e => { e.preventDefault(); dismiss(); }}
    onClick={e => { if (e.target === dialog.current && (!docked || e.currentTarget.matches(":modal"))) dismiss(); }}>
    <div className="dialog-body">
      <header><h2 id="dialog-title"><Icon size={21}/>{t(title)}</h2>
        <button className="icon" aria-label={t("Close")} disabled={!!working} onClick={dismiss}><X size={20}/></button>
      </header>
      {!ready && <p role="status">{t("Reading local settings…")}</p>}
      {ready && <fieldset disabled={!!working && (panel !== "assistant" || inSettings)}>
      {panel === "cover" && <>
        <p>{t("Select the cover for the WeChat feed. Use a JPEG or PNG up to 2 MB. A wide image works best.")}</p>
        {cover}
        {Object.keys(draft.assets).length > 0 && <><h3>{t("From this draft")}</h3>
          <div className="image-grid">{Object.keys(draft.assets).map(name =>
            <button key={name} aria-label={name} aria-pressed={draft.cover === name} onClick={() => update({ cover: name })}>
              <img alt={name} src={imageSource(name, draft.assets)}/>
            </button>)}</div></>}
        <button className="btn primary wide" onClick={close}>{t("Done")}</button>
      </>}
      {settingsTab && <button className="link back" onClick={()=>configure()}><ArrowLeft size={15}/>{t("Back to assistant")}</button>}
      {inSettings && <SettingsForm initialTab={settingsTab ?? (props.returnPanel === "check" ? "zhuque" : "wechat")} initial={settings} readError={readError} onSave={value => run("Saving…", async () => {
        await persist(value);
        if (settingsTab) configure();
        else props.settingsSaved(value ? "Settings saved in this browser" : "Settings cleared. Articles kept.");
      })}/>}
      {panel === "assistant" && <div hidden={inSettings} className="assistant-section">
        <Assistant {...{settings, draft, close, configure}} visible={!inSettings}
          setBusy={(busy, lockArticle = true) => {
            props.activity(busy ? lockArticle ? "editing" : "chat" : null);
            setWorking(busy ? "Assistant" : "");
            if (!busy && accountChange.signal.aborted) close();
          }} working={!!working} saveArticle={props.saveArticle} text={props.text}
          insert={props.insert} insertImages={props.insertImages} selection={props.selection} captureSelection={props.captureSelection} startImages={props.startImages}
          setTitle={title=>update({title},true)}
          accountChange={accountChange.signal}
          report={draft.report && <ReportView report={draft.report} expanded={false}/>}/>
      </div>}
      {panel === "check" && <>
        {draft.report ? <ReportView report={draft.report}/> :
          <p>{t("Check the article body for AI writing patterns. Zhuque analyzes the text without Markdown formatting or images.")}</p>}
        {settings.apiKey ? <>
          <p className="muted">{zh ? "将向腾讯 EdgeOne 发送 " + props.text.length.toLocaleString(locale) + " 个字符，可能产生费用。" : "This sends " + props.text.length.toLocaleString(locale) + " characters to Tencent EdgeOne and may incur charges."}</p>
          {button(draft.report ? "Check again" : "Run Zhuque check", async () => {
            const report = await api<Report>("check", settings, { markdown: draft.markdown, gateway: settings.gateway });
            update({ report });
          }, !props.text)}
        </> : setup("Zhuque")}
        <hr/><h3>{t("Check on the web")}</h3>
        <p>{zh ? "复制正文后，粘贴到" : "Copy your text and paste it into "}<External href={zhuque}>{t("Zhuque’s web checker")}</External>{zh ? "。" : "."}</p>
        <button className="btn wide" disabled={!props.text} onClick={() => copy("source")}>{copied ? <Check size={16}/> : <ClipboardCopy size={16}/>}{t(copied ? "Text copied" : "Copy plain text")}</button>
      </>}
      {panel === "push" && <>
        {settings.appId && <p className="muted">{t("Active account")} · <strong>{settings.accountName} {settings.appId}</strong></p>}
        {delivery ? <>
          <div className={failed ? "notice failure" : "notice success"}>
            <strong>{failed ? <CircleAlert size={17}/> : <CircleCheck size={17}/>}{t(failed ? "Publication unsuccessful" : delivery.status === 0 ? "Published" : delivery.publishId ? "Submitted for publication" : "Draft saved to WeChat")}</strong>
            <p>{draft.title}</p>
            <small>{t(delivery.publishId ? "Publish ID" : "Draft ID")} · {delivery.publishId || delivery.mediaId}</small>
            {delivery.status !== undefined && delivery.status > 0 && <p>{delivery.status === 1 ? t("WeChat is processing your article.") : zh ? "发布失败或文章已被移除，请查看公众号后台（状态码 " + delivery.status + "）。" : "Publication was unsuccessful or removed. Check your WeChat dashboard (status " + delivery.status + ")."}</p>}
            {delivery.url && <External href={delivery.url}>{t("Open article")}</External>}
          </div>
          {delivery.publishId && delivery.status !== 0 && button("Refresh publish status", async () => {
            const result = await api<Partial<Delivery>>("status", settings, { publishId: delivery.publishId });
            update({ delivery: { ...delivery, ...result } });
          })}
          {!delivery.publishId && settings.allowPublish && (confirm ? <>
            <p>{t("This submits the saved WeChat draft for public release. Check its current contents in WeChat first.")}</p>
            {button("Confirm public release", async () => {
              const result = await api<{ publishId: string }>("publish", settings, { mediaId: delivery.mediaId, allowPublish: settings.allowPublish, confirm: true });
              update({ delivery: { ...delivery, ...result } });
            })}
            <button className="link" onClick={() => setConfirm(false)}>{t("Cancel")}</button>
          </> : <button className="btn primary wide" onClick={() => setConfirm(true)}>{t("Publish article")}</button>)}
          <External href={wechat}>{t("Open WeChat dashboard")}</External>
        </> : <>
          <strong className="push-title">{draft.title || t("Untitled article")}</strong>
          <p>{t("Save a new draft in your WeChat Official Account. You can review it there before publishing.")}</p>
          {settings.appId && settings.appSecret ? <>
            {draft.delivery && <p className="notice">{t("The previous delivery used a different or unknown account. This will create a new copy.")}</p>}
            {cover}
            <label>{t("Summary")} <small>{t("Optional")} · {draft.digest.length}/120</small>
              <textarea value={draft.digest} rows={3} maxLength={120} placeholder={t("WeChat can generate one from the article")} onChange={e => update({ digest: e.target.value })}/>
            </label>
            {inspection && <div className="preflight">
              <small>{t("Estimated HTML size")} · {inspection.length.toLocaleString(locale)} / 20,000</small>
              {inspection.errors.map(issue => <p className="error" key={issue}>{t(issue)}</p>)}
            </div>}
            {button("Send to WeChat drafts", async () => {
              setWorking("Preparing images…");
              const result = await pushToDrafts(draft, settings, setWorking);
              update({ delivery: result });
            }, !!inspection?.errors.length)}
          </> : setup("WeChat")}
          <hr/><h3>{t("Paste into WeChat")}</h3>
          <p>{zh ? "复制排版好的正文，粘贴到" : "Copy the formatted body, then add your title and verify the images in "}<External href={wechat}>{t("WeChat’s editor")}</External>{zh ? "，补上标题并检查图片。" : "."}</p>
          <button className="btn wide" disabled={!draft.markdown} onClick={() => copy("rich")}>
            {copied ? <Check size={16}/> : <ExternalLink size={16}/>}{t(copied ? "Formatted article copied" : "Copy formatted article")}
          </button>
        </>}
      </>}
      </fieldset>}
      {error && <p className="error" role="alert">{t(error)}</p>}
    </div>
  </dialog>;
}
