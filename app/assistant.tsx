"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Heading, LoaderCircle, MessageCircle, Sparkles, X } from "lucide-react";
import { askAssistant, titleSuggestions } from "@/lib/writing-client";
import { readSettings } from "@/lib/credentials";
import { renderArticle } from "@/lib/markdown";
import { useLanguage } from "./language";

type Props = {
  title:string;
  text:string;
  close:()=>void;
  setTitle:(title:string)=>void;
  insert:(value:string)=>void;
  settings:()=>void;
};

type Turn = {question:string; answer:string};

export default function Assistant({title,text,close,setTitle,insert,settings}:Props) {
  const {t,zh} = useLanguage();
  const [mode, setMode] = useState<"chat"|"titles">("chat");
  const [chat,setChat] = useState<Turn[]>([]);
  const [titles,setTitles] = useState<string[]>([]);
  const [prompt,setPrompt] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const messages = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("inkflow:settings");
    if (channel) channel.onmessage = () => controller.current?.abort();
    return () => { controller.current?.abort(); channel?.close(); };
  }, []);
  useEffect(() => {
    if (messages.current) messages.current.scrollTop = messages.current.scrollHeight;
  }, [chat, busy]);

  async function send() {
    if (controller.current || (!prompt.trim() && mode === "chat")) return;
    const control = new AbortController();
    controller.current = control;
    setBusy(true);
    setError("");
    const question = prompt.trim();
    const context = JSON.stringify({ title, article:text.slice(0,16000), ...(mode === "chat" && {
      history:chat.slice(-3).map(({question,answer})=>({question:question.slice(0,500), answer:answer.slice(0,1000)})),
      question,
    }) });
    try {
      const { writer } = await readSettings();
      if (context.length > 30000) throw new Error("Shorten the article body.");
      const answer = await askAssistant(writer,{assist:mode,language:zh ? "zh" : "en",prompt:context},control.signal);
      control.signal.throwIfAborted();
      if (mode === "titles") {
        const list = titleSuggestions(answer);
        if (!list.length) throw new Error("No usable suggestion returned.");
        setTitles(list);
      } else {
        setChat(previous=>[...previous,{question,answer}]);
        setPrompt("");
      }
    } catch (e) {
      if (!control.signal.aborted) setError(e instanceof Error ? e.message : "No usable suggestion returned.");
    } finally { setBusy(false); controller.current=null; }
  }

  return <aside className="assistant" aria-label={t("Writing assistant")}>
    <header><Sparkles size={18}/><strong>{t("Writing assistant")}</strong>
      <button className="icon" aria-label={t("Close assistant")} onClick={close}><X size={18}/></button></header>
    <div className="design-tabs">
      <button disabled={busy} aria-pressed={mode==="chat"} onClick={()=>setMode("chat")}><MessageCircle size={15}/>{t("Chat")}</button>
      <button disabled={busy} aria-pressed={mode==="titles"} onClick={()=>setMode("titles")}><Heading size={15}/>{t("Titles")}</button>
    </div>
    <div ref={messages} className="scroll assistant-thread" aria-live="polite">
      {mode==="chat" ? <>
        {!chat.length && <p>{t("Ask for an outline, a stronger opening, a translation or feedback on this draft.")}</p>}
        {chat.map(({question,answer},index)=><div key={index}>
          <p className="question">{question}</p><p>{answer}</p>
          {!renderArticle(answer,"Jade").images.length && <button className="link" onClick={()=>insert(answer)}>{t("Insert at cursor")}</button>}
        </div>)}
      </> : <>
        <p>{t("Choose a suggestion to replace the title. You can restore the previous title in Versions.")}</p>
        {titles.map(item=><button className="suggestion" key={item} aria-pressed={title===item} onClick={()=>setTitle(item)}>{item}</button>)}
      </>}
      {error && <p className="danger" role="alert">{t(error)}</p>}
    </div>
    <footer>
      <small>{t("Uses your writing API and up to 16,000 characters of article text. Charges may apply.")}{" "}
        <button className="link" disabled={busy} onClick={settings}>{t("Writing APIs")}</button></small>
      {mode==="chat" && <textarea aria-label={t("Ask the assistant")} placeholder={t("Ask the assistant")} value={prompt}
        rows={3} disabled={busy} maxLength={3000} onChange={e=>setPrompt(e.target.value)}/>}
      {busy ? <button className="btn" onClick={()=>controller.current?.abort()}><LoaderCircle className="spin" size={15}/>{t("Stop")}</button> :
        <button className="btn primary" disabled={mode==="chat" ? !prompt.trim() : !text.trim()} onClick={send}>
          {t(mode==="chat" ? "Send message" : "Suggest five titles")}<ArrowUp size={16}/>
        </button>}
    </footer>
  </aside>;
}
