"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { ArrowUp, Heading, LoaderCircle, MessageCircle, PenLine, ImagePlus, Settings } from "lucide-react";
import { askAssistant, titleSuggestions } from "@/lib/writing-client";
import { configured, names } from "@/lib/providers";
import { type Illustration } from "@/lib/illustrations";
import Writer from "./writer";
import Illustrate, { type ImageContext } from "./illustrate";
import { renderArticle } from "@/lib/markdown";
import { useLanguage } from "./language";

const tabs = [
  ["article","Article",PenLine], ["chat","Chat",MessageCircle], ["titles","Titles",Heading], ["images","Images",ImagePlus],
] as const;
type Props = Omit<ComponentProps<typeof Writer>,"setBusy"> & {
  setBusy:(busy:boolean, lockArticle?:boolean)=>void;
  text:string;
  selection:ImageContext;
  startImages:boolean;
  captureSelection:()=>void;
  working:boolean;
  insertImages:(pictures:Illustration[],partial:boolean)=>void;
  setTitle:(title:string)=>void;
  insert:(value:string)=>void;
};

type Turn = {question:string; answer:string};

export default function Assistant(props:Props) {
  const {draft,settings,setTitle,text,insert,working,configure,accountChange,setBusy} = props;
  const {writer} = settings;
  const account = writer.accounts[writer.provider];
  const ready = configured(writer.provider,account);
  const title = draft.title;
  const {t,zh} = useLanguage();
  const [mode, setMode] = useState<typeof tabs[number][0]>(props.startImages ? "images" : "article");
  useEffect(()=>{
    if (props.startImages) setMode("images");
  },[props.selection,props.startImages]);
  const [chat,setChat] = useState<Turn[]>([]);
  const [titles,setTitles] = useState<string[]>([]);
  const [prompt,setPrompt] = useState("");
  const [error,setError] = useState("");
  const [busy,setGenerating] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const messages = useRef<HTMLDivElement>(null);

  useEffect(()=>()=>{
    controller.current?.abort();
  },[]);
  useEffect(()=>{
    setChat([]); setTitles([]); setError(""); setPrompt("");
  },[draft.id]);
  useEffect(() => {
    if (messages.current) messages.current.scrollTop = messages.current.scrollHeight;
  }, [chat, busy, mode]);

  async function send() {
    if (!ready || mode === "article" || mode === "images" || controller.current || (!prompt.trim() && mode === "chat")) return;
    const control = new AbortController();
    controller.current = control;
    setGenerating(true);
    setBusy(true,false);
    setError("");
    const question = prompt.trim();
    const context = JSON.stringify({ title, article:text.slice(0,16000), ...(mode === "chat" && {
      history:chat.slice(-3).map(({question,answer})=>({question:question.slice(0,500), answer:answer.slice(0,1000)})),
      question,
    }) });
    try {
      const signal = AbortSignal.any([control.signal,accountChange]);
      if (context.length > 30000) throw new Error("Shorten the article body.");
      const answer = await askAssistant(writer,{assist:mode,language:zh ? "zh" : "en",prompt:context},signal);
      signal.throwIfAborted();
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
    } finally { setBusy(false); controller.current=null; setGenerating(false); }
  }

  const chatMode = mode === "chat" || mode === "titles";
  return <>
    <nav className="settings-tabs assistant-tabs" aria-label={t("Assistant tools")}>
      {tabs.map(([id,label,Icon])=><button key={id} disabled={working} aria-pressed={mode===id}
        onClick={()=>{
          if (id === "images" && mode !== "images") props.captureSelection();
          setMode(id);
          setError("");
        }}><Icon size={15}/>{t(label)}</button>)}
    </nav>
    <div hidden={mode !== "article"} className="assistant-section">
      <Writer {...props} visible={props.visible && mode==="article"}/>
    </div>
    {mode === "images" && <Illustrate key={draft.id + "-" + props.selection.version} {...{accountChange,setBusy}} markdown={draft.markdown} images={settings.images}
      selection={props.selection} insert={props.insertImages} configure={()=>configure("images")}/>}
    {chatMode && <>
    <div className="writer-meta">
      <span>{ready ? t(names[writer.provider]) + " · " + (account.model || t("Automatic")) : t("No writing API is connected.")}</span>
      <button className="link" disabled={busy} onClick={()=>configure("writing")}><Settings size={14}/>{t("Settings")}</button>
    </div>
    <div ref={messages} className="assistant-thread" aria-live="polite">
      {mode==="chat" ? <>
        {!chat.length && <p>{t("Ask for an outline, a stronger opening, a translation or feedback on this draft.")}</p>}
        {chat.map(({question,answer},index)=><div key={index}>
          <p className="question">{question}</p><p>{answer}</p>
          {!renderArticle(answer,"Jade").images.length && <button className="link" disabled={busy} onClick={()=>insert(answer)}>{t("Insert at cursor")}</button>}
        </div>)}
      </> : <>
        <p>{t("Choose a suggestion to replace the title. You can restore the previous title in Versions.")}</p>
        {titles.map(item=><button className="suggestion" key={item} aria-pressed={title===item} onClick={()=>setTitle(item)}>{item}</button>)}
      </>}
      {error && <p className="danger" role="alert">{t(error)}</p>}
    </div>
    <footer>
      <small>{t("Uses your writing API and up to 16,000 characters of article text. Charges may apply.")}</small>
      {mode==="chat" && <textarea aria-label={t("Ask the assistant")} placeholder={t("Ask the assistant")} value={prompt}
        rows={3} disabled={busy} maxLength={3000} onChange={e=>setPrompt(e.target.value)}/>}
      {busy ? <button className="btn" onClick={()=>controller.current?.abort()}><LoaderCircle className="spin" size={15}/>{t("Stop")}</button> :
        !ready ? <button className="btn primary wide" onClick={()=>configure("writing")}>{t("Open settings")}</button> :
        <button className="btn primary wide" disabled={mode==="chat" ? !prompt.trim() : !text.trim()} onClick={send}>
          {t(mode==="chat" ? "Send message" : "Suggest five titles")}<ArrowUp size={16}/>
        </button>}
    </footer>
    </>}
  </>;
}
