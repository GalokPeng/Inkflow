"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, CircleAlert, CircleCheck, ImagePlus, LoaderCircle, Settings, X } from "lucide-react";
import { imageName, readImage } from "@/lib/browser";
import { configured, type Brief, type Provider } from "@/lib/providers";
import { newDraft, type Draft } from "@/lib/types";
import type { StudioSettings } from "@/lib/settings";
import { manual, missingForAuto, runWorkflow, type Step } from "@/lib/workflow";
import { useLanguage } from "./language";
import SettingsForm, { ProviderChoice } from "./settings";
import Models, { useModelCatalog } from "./models";

type Props = {
  settings: StudioSettings;
  readError: boolean;
  persist: (value: StudioSettings | null) => Promise<StudioSettings>;
  setBusy: (busy: boolean) => void;
  draft: Draft;
  saveArticle: (article: Draft) => Promise<void>;
  accountChange: AbortSignal;
  report?: ReactNode;
  close: () => void;
};

const stages = ["write", "check", "draft", "publish"] as const;
const labels = ["Write", "Zhuque", "Draft", "Publish"];
const actions = {
  write: "Generate article", check: "Run Zhuque check", draft: "Send to WeChat drafts",
  publish: "Confirm public release", status: "Refresh publish status",
};
const progress = {
  write: "Writing article…", check: "Checking with Zhuque…", draft: "Preparing images…",
  publish: "Submitting for publication…", status: "Checking publication status…",
};

export default function Writer({ settings, readError, persist, draft, saveArticle, accountChange, setBusy, report, close }: Props) {
  const { t, zh } = useLanguage();
  const [tab, setTab] = useState<"writing" | "integrations" | null>(null);
  const [provider, setProvider] = useState(settings.writer.provider);
  const [model, setModel] = useState(settings.writer.accounts[provider].model);
  const [language, setLanguage] = useState<Brief["language"]>(zh ? "zh" : "en");
  const [prompt, setPrompt] = useState("");
  const [author, setAuthor] = useState("");
  const [cover, setCover] = useState<{ name: string; src: string }>();
  const [automation, setAutomation] = useState(manual);
  const [created, setCreated] = useState(false);
  const [activity, setActivity] = useState("");
  const [error, setError] = useState("");
  const [stopping, setStopping] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const writer = useMemo(() => ({ ...settings.writer, provider }), [settings.writer, provider]);
  const account = writer.accounts[provider];
  const ready = configured(provider, account);
  const busy = !!activity;
  const catalog = useModelCatalog(writer, model, ready && !tab && !created && !busy);
  const auto = automation.enabled;
  const delivery = created ? draft.delivery : undefined;
  const next: Step = !created ? "write" : !draft.report ? "check" : !delivery ? "draft" : delivery.publishId ? "status" : "publish";
  const active = next === "status" ? 3 : stages.indexOf(next);
  const failed = (delivery?.status ?? 0) > 1;
  const published = delivery?.status === 0;
  const wrongAccount = delivery && delivery.appId !== settings.appId;
  const coverName = cover?.name || "";
  const missing = next === "write" ? (!ready ? "Set up the writing provider first." :
      auto ? missingForAuto(settings, coverName) : "")
    : next === "check" ? (!settings.apiKey ? "Set up Zhuque to check this article." : "")
    : wrongAccount ? "Check your WeChat account."
    : !settings.appId ? "Enter your WeChat AppID and AppSecret in Settings."
    : next === "draft" && !coverName && !settings.coverId ? "Choose a cover image for WeChat."
    : next === "publish" && !settings.allowPublish ? "Enable publishing in Settings to continue." : "";

  useEffect(() => () => controller.current?.abort(), []);

  function changeProvider(id: Provider) {
    setProvider(id);
    setModel(settings.writer.accounts[id].model);
    setError("");
  }

  function configure() {
    setError("");
    setTab(!created && (!ready || !auto || !missing) ? "writing" : "integrations");
    setAutomation(manual);
  }

  async function task(message: string, run: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setActivity(message);
    setError("");
    try { await run(); }
    catch (e) {
      setError(controller.current?.signal.aborted ? "Stopped. Check WeChat for any requests already sent." :
        e instanceof Error && !(e instanceof DOMException) ? e.message : "Could not complete this step. Check your connection and local storage.");
    } finally {
      controller.current = null;
      setStopping(false);
      setBusy(false);
      setActivity("");
      if (accountChange.aborted) close();
    }
  }

  function withSelection() {
    return { ...settings, writer: { provider, accounts: {
      ...writer.accounts, [provider]: { ...account, model: model.trim() },
    } } };
  }

  async function start() {
    if (controller.current || busy || missing || published || (!created && !catalog.resolved)) return;
    const control = new AbortController();
    controller.current = control;
    await task(progress[next], async () => {
      const config = next === "write" && (provider !== settings.writer.provider || model.trim() !== account.model)
        ? await persist(withSelection()) : settings;
      let article = created ? draft : { ...newDraft(), theme: draft.theme, layout: draft.layout, author: author.trim() };
      if (!delivery) article = { ...article, cover: coverName, assets: cover ? { [cover.name]: cover.src } : {} };
      await runWorkflow({
        start: next, article, settings: config, automation, signal: AbortSignal.any([control.signal, accountChange]),
        brief: { language, model: catalog.resolved, prompt: prompt.trim() },
        progress: (step, detail) => setActivity(detail || progress[step]),
        checkpoint: async result => {
          try { await saveArticle(result); }
          finally { setCreated(true); }
        },
      });
    });
    setAutomation(manual);
  }

  if (tab) return <>
    <button className="link back" disabled={busy} onClick={() => { setTab(null); setError(""); }}>
      <ArrowLeft size={15}/>{t("Back to article")}
    </button>
    <fieldset disabled={busy}>
      <SettingsForm initial={created ? settings : withSelection()} readError={readError} initialTab={tab}
        onSave={value => task("Saving…", async () => {
          const saved = await persist(value);
          setProvider(saved.writer.provider);
          setModel(saved.writer.accounts[saved.writer.provider].model);
          setTab(null);
        })}/>
    </fieldset>
    {error && <p className="error" role="alert">{t(error)}</p>}
  </>;

  const chooseCover = <div className="writer-cover">
    <input ref={file} type="file" hidden accept="image/jpeg,image/png" onChange={event => {
      const image = event.target.files?.[0];
      event.target.value = "";
      if (image) void task("Reading cover…", async () => {
        setCover({ name: imageName(image, {}), src: await readImage(image, true) });
      });
    }}/>
    {cover && <img src={cover.src} alt={t("Selected cover")}/>}
    <button type="button" className="plain" onClick={() => file.current?.click()}>
      {!cover && <ImagePlus size={16}/>}{t(cover ? "Change cover" : settings.coverId ? "Default cover" : "Add cover")}
    </button>
    {cover && <button type="button" className="icon" aria-label={t("Remove cover")} onClick={() => setCover(undefined)}><X size={15}/></button>}
  </div>;

  return <>
    <ol className="workflow" aria-label={t("Article workflow")}>
      {stages.map((step, index) => {
        const done = index < active || published;
        return <li key={step} className={done ? "done" : ""} aria-current={!done && index === active ? "step" : undefined}>
          <span>{done ? <Check size={13}/> : index + 1}</span>{t(labels[index])}
        </li>;
      })}
    </ol>
    <div className="writer-meta">
      <span>{t(created ? "Saved locally" : "Creates a new local draft")}</span>
      <button type="button" className="link" disabled={busy} onClick={configure}><Settings size={14}/>{t("Settings")}</button>
    </div>
    <form className="writer-form" onSubmit={e => e.preventDefault()}>
      <fieldset disabled={busy}>
        {!created ? <>
          <div className="writer-grid">
            <ProviderChoice value={provider} select={changeProvider}/>
            {ready ? <Models catalog={catalog} change={setModel}/> :
              <button type="button" className="btn connect" onClick={configure}>{t("Configure provider")}<ArrowRight size={15}/></button>}
          </div>
          <label>{t("Article brief")}<small>{prompt.length.toLocaleString()}/12,000</small>
            <textarea aria-label={t("Article brief")} rows={4} maxLength={12000} required placeholder={t("Describe the topic, audience, length, tone and any source material…")}
              value={prompt} onChange={e => setPrompt(e.target.value)}/>
          </label>
          <div className="writer-grid article-options">
            <label>{t("Article language")}
              <select aria-label={t("Article language")} value={language} onChange={e => setLanguage(e.target.value as Brief["language"])}>
                <option value="zh">简体中文</option><option value="en">English</option>
              </select>
            </label>
            <label>{t("Author")}
              <input value={author} maxLength={16} placeholder={t("Optional")} onChange={e => setAuthor(e.target.value)}/>
            </label>
            {chooseCover}
          </div>
          <div className={"automation" + (auto ? " enabled" : "")}>
            <label>{t("Fully automated")}
              <input type="checkbox" role="switch" checked={auto}
                onChange={e => { setError(""); setAutomation({ ...automation, enabled: e.target.checked }); }}/>
            </label>
            {auto ? <>
              <p>{t("This run will write, check, send a draft and publish publicly without further confirmation. Keep this tab open.")}</p>
              <label className="limit">{t("Maximum Zhuque AI percentage")}
                <input type="number" min="0" max="100" step="0.1" required value={Number.isNaN(automation.maxAI) ? "" : automation.maxAI}
                  onChange={e => setAutomation({ ...automation, maxAI: e.target.valueAsNumber })}/>%
              </label>
              <p>{t("Above this limit, stop for review. 100% allows any valid result. Suspected AI is excluded.")}</p>
            </> : <p>{t("Review each step before continuing. Generation and detection may incur charges.")}</p>}
          </div>
        </> : <>
          <div className={failed ? "notice failure" : "notice success"}>
            <strong>{failed ? <CircleAlert size={17}/> : <CircleCheck size={17}/>}{t(failed ? "Publication unsuccessful" : published ? "Published" : delivery?.publishId ? "Submitted for publication" :
              delivery ? "Draft saved to WeChat" : "Article generated")}</strong>
            <p>{draft.title}</p>
            {delivery && <small>{t(delivery.publishId ? "Publish ID" : "Draft ID")} · {delivery.publishId || delivery.mediaId}</small>}
            {delivery?.status === 1 && <p>{t("WeChat is processing your article.")}</p>}
            {delivery?.status !== undefined && delivery.status > 1 && <p>{t("Publication failed or the article was removed. Check WeChat.")}</p>}
            {delivery?.url && <a href={delivery.url} target="_blank" rel="noreferrer">{t("Open article")}</a>}
          </div>
          <details className="review" open={!draft.report && !busy}>
            <summary>{t("Review Markdown")}</summary><pre>{draft.markdown}</pre>
          </details>
          {report}
          {next === "draft" && chooseCover}
          {next === "check" && <p className="muted">{t("Zhuque receives the article text and may charge for this check.")}</p>}
          {next === "publish" && <p>{t("This submits the saved WeChat draft for public release. Check its current contents in WeChat first.")}</p>}
          {delivery && <a href="https://mp.weixin.qq.com/" target="_blank" rel="noreferrer">{t("Open WeChat dashboard")}</a>}
        </>}
        {!busy && (auto || next === "draft" || next === "publish") && settings.appId &&
          <p className="muted">{t("Sending to AppID")} <strong>{settings.accountName} {settings.appId}</strong></p>}
        {!busy && missing && <div className="notice">
          <p>{t(missing)}</p>
          {(ready || created) && <button type="button" className="link" onClick={configure}>{t("Open settings")}</button>}
        </div>}
        {error && <p className="error" role="alert">{t(error)}</p>}
        {!busy && !published && <button type="button" className="btn primary wide"
          onClick={e => { if (e.currentTarget.form?.reportValidity()) void start(); }}
          disabled={!!missing || (!created && (!prompt.trim() || !catalog.resolved))}>
          {t(auto ? "Run & publish" : actions[next])}<ArrowRight size={16}/>
        </button>}
        {created && !busy && <button type="button" className="link" onClick={close}>{t("Open in editor")}</button>}
      </fieldset>
    </form>
    {busy && <div className="writing-progress" role="status">
      <LoaderCircle className="spin" size={16}/>{t(stopping ? "Stopping…" : activity)}
      {controller.current && <button type="button" className="btn danger" disabled={stopping}
        onClick={() => { controller.current?.abort(); setStopping(true); }}>{t("Stop")}</button>}
    </div>}
    {busy && <p className="muted">{t("Stopping prevents the next step. Requests already sent cannot be withdrawn.")}</p>}
  </>;
}
