"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, LoaderCircle, Settings } from "lucide-react";
import { illustrationTargets } from "@/lib/markdown";
import { generateImage, imageModel, imagePrompt, imagesConfigured, type Illustration } from "@/lib/illustrations";
import type { ImageSettings } from "@/lib/settings";
import { names } from "@/lib/providers";
import { useLanguage } from "./language";

export type ImageContext = { text:string; position:number; version:number };
type Props = {
  markdown:string;
  selection:ImageContext;
  images:ImageSettings;
  configure:()=>void;
  setBusy:(busy:boolean)=>void;
  accountChange:AbortSignal;
  insert:(pictures:Illustration[], partial:boolean)=>void;
};

export default function Illustrate({markdown,selection,images,configure,setBusy,accountChange,insert}:Props) {
  const { t, zh } = useLanguage();
  const {paragraphs,after} = useMemo(()=>illustrationTargets(markdown,selection.position),[markdown,selection.position]);
  const [source,setSource] = useState(selection.text ? "selection" : paragraphs.length ? "paragraphs" : "prompt");
  const [chosen,setChosen] = useState<number[]>([]);
  const [description,setDescription] = useState(selection.text.slice(0,4000));
  const [prompt,setPrompt] = useState("");
  const [direction,setDirection] = useState("");
  const [progress,setProgress] = useState(0);
  const [error,setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const ready = imagesConfigured(images);
  const subject = (source === "selection" ? description : prompt).trim();
  const targets = source === "paragraphs" ? paragraphs.filter(p=>chosen.includes(p.after)) :
    subject ? [{after,text:subject}] : [];
  const busy = progress > 0;
  useEffect(()=>()=>controller.current?.abort(),[]);
  // Paragraph offsets may change while the editor is open beside this panel.
  useEffect(()=>{ setChosen([]); },[markdown]);

  async function generate() {
    if (!ready || !targets.length || controller.current) return;
    const control = new AbortController();
    controller.current = control;
    const signal = AbortSignal.any([control.signal,accountChange]);
    setBusy(true);
    setProgress(1);
    setError("");
    const results:Illustration[] = [];
    try {
      const model = await imageModel(images,signal);
      for (const target of targets) {
        signal.throwIfAborted();
        setProgress(results.length+1);
        const src = await generateImage(images,model,imagePrompt(target.text,direction),signal);
        signal.throwIfAborted();
        results.push({after:target.after,src,alt:zh ? "AI 生成配图" : "AI-generated illustration"});
      }
      insert(results,false);
    } catch (e) {
      if (!signal.aborted && results.length && results.length < targets.length) {
        insert(results,true);
      } else if (!signal.aborted) {
        setError(e instanceof Error ? e.message : "No usable image returned.");
      }
    } finally {
      controller.current = null;
      setProgress(0);
      setBusy(false);
    }
  }

  return <div className="image-tool">
    <div className="writer-meta">
      <span>{ready ? t(names[images.provider]) + " · " + (images.accounts[images.provider].model || t("Automatic")) : t("Set up the image API in Settings.")}</span>
      <button className="link" disabled={busy} onClick={configure}><Settings size={14}/>{t("Settings")}</button>
    </div>
    <fieldset disabled={busy}>
      <label>{t("Image source")}
        <select aria-label={t("Image source")} value={source} onChange={event=>{setSource(event.target.value);setError("");}}>
          {selection.text && <option value="selection">{t("Selected text")}</option>}
          <option value="paragraphs">{t("Article paragraphs")}</option>
          <option value="prompt">{t("Custom prompt")}</option>
        </select>
      </label>
      {source === "paragraphs" ? <>
        {!paragraphs.length ? <p className="muted">{t("No eligible paragraph found.")}</p> :
          <div className="paragraphs">
            {paragraphs.map(({after,text},i)=><label key={after}>
              <input type="checkbox" checked={chosen.includes(after)} aria-label={(zh ? "段落 " : "Paragraph ")+(i+1)}
                onChange={e=>setChosen(e.target.checked ? [...chosen,after] : chosen.filter(n=>n!==after))}/>
              <span title={text.slice(0,4000)}>{text.slice(0,4000)}</span>
            </label>)}
          </div>}
        <small>{t("Choose paragraphs to illustrate. Each image is inserted below its paragraph. Up to 4,000 characters per paragraph.")}</small>
      </> : <label>{t("Image description")}
        <textarea aria-label={t("Image description")} rows={4} maxLength={4000} placeholder={t("Describe the subject and setting…")}
          value={source === "selection" ? description : prompt}
          onChange={event=>(source === "selection" ? setDescription : setPrompt)(event.target.value)}/>
        <small className="placement">{t("Inserts below the current block and keeps the original text.")}</small>
      </label>}
      <label>{t("Visual style")} <small>{t("Optional")}</small>
        <input aria-label={t("Visual style")} value={direction} maxLength={600}
          placeholder={t("e.g. Watercolor, soft morning light")} onChange={event=>setDirection(event.target.value)}/>
      </label>
    </fieldset>
    <p className="muted">{zh ? "将向图片服务商发送所选内容和风格，生成 "+targets.length+" 张图片，可能产生费用。" :
      "Your image provider receives the chosen text and style. "+targets.length+(targets.length===1?" image":" images")+" · charges may apply."}</p>
    {error && <p className="error" role="alert">{t(error)}</p>}
    {busy ? <div className="writing-progress" role="status">
      <LoaderCircle className="spin" size={16}/>{t("Generating image…")} {progress}/{targets.length}
      <button className="btn danger" onClick={()=>controller.current?.abort()}>{t("Stop")}</button>
    </div> : !ready ? <button className="btn primary wide" onClick={configure}>{t("Open settings")}</button> :
      <button className="btn primary wide" disabled={!targets.length} onClick={generate}><ImagePlus size={16}/>{t("Generate and insert")}</button>}
  </div>;
}
