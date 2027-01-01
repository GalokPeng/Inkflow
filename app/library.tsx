"use client";

import { useEffect, useRef, useState } from "react";
import { ArchiveRestore, Download, FolderOpen, History, Images, LibraryBig, ListTree, Trash2, Upload, X } from "lucide-react";
import { readTrash, saveDraft } from "@/lib/storage";
import { imageSource } from "@/lib/markdown";
import type { Draft, Revision } from "@/lib/types";
import { useLanguage } from "./language";

const sections = {
  Organize:FolderOpen, Versions:History, "Image library":Images, Outline:ListTree,
  "Recycle bin":Trash2, Backups:Download,
};
export type Section = keyof typeof sections;

type Props = {
  section: Section;
  headings: { text:string; depth:number; line:number }[];
  drafts: Draft[];
  close: () => void;
  update: (value: Partial<Draft>) => void;
  checkpoint: () => void;
  restore: (version: Revision) => void;
  recover: (draft: Draft) => void;
  backup: () => void;
  importFile: () => void;
  insert: (name:string, data:string, cover:boolean) => void;
  jump: (line:number) => void;
};

export default function Library(props: Props) {
  const { t, locale } = useLanguage();
  const { drafts, close } = props;
  const draft = drafts[0];
  const [section, setSection] = useState(props.section);
  const [folder, setFolder] = useState(draft.folder || "");
  const [tags, setTags] = useState(draft.tags?.join(", ") || "");
  const [trash, setTrash] = useState<Draft[]>();
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const format = (ms:number) => new Date(ms).toLocaleString(locale);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (section !== "Recycle bin") return;
    let live = true;
    readTrash().then(rows => { if (live) setTrash(rows); }).catch(() => setError("Storage unavailable"));
    return () => { live = false; };
  }, [section]);
  async function changeTrash(item:Draft, action:"restore"|"purge") {
    if (busy) return;
    setBusy(true);
    try {
      await saveDraft(item,action);
      if (action === "restore") props.recover({...item, deletedAt:undefined});
      else setTrash(list => list?.filter(d => d.id !== item.id));
    } catch { setError("Could not update the recycle bin. Reopen it and try again."); }
    finally { setBusy(false); setConfirm(""); }
  }

  const assets = new Map<string, string>();
  if (section === "Image library") {
    for (const d of drafts) for (const [name, data] of Object.entries(d.assets)) {
      if (!assets.has(data) && imageSource(name,d.assets)) assets.set(data,name);
    }
  }
  const headings = props.headings;

  return <dialog className="dialog library" ref={ref} aria-labelledby="library-title"
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}
    onClick={e => { if (e.target === ref.current && !busy) close(); }}>
    <div className="dialog-body">
      <header><h2 id="library-title"><LibraryBig size={20}/>{t("Draft library")}</h2>
        <button className="icon" disabled={busy} aria-label={t("Close")} onClick={close}><X size={19}/></button></header>
      <nav>{(Object.keys(sections) as Section[]).map(key => {
        const Icon = sections[key];
        return <button className="plain" aria-pressed={key === section} key={key} disabled={busy}
          onClick={() => { setSection(key); setConfirm(""); setError(""); }}><Icon size={15}/>{t(key)}</button>;
      })}</nav>
      {error && <p className="error" role="alert">{t(error)}</p>}
      <section className="library-content">
        {section === "Organize" && <>
          <h3>{draft.title || t("Untitled article")}</h3>
          <label>{t("Folder")}<input aria-label={t("Folder")} list="folders" maxLength={50} value={folder}
            placeholder={t("Choose or create a folder")} onChange={e => setFolder(e.target.value)}/></label>
          <datalist id="folders">{[...new Set(drafts.map(item => item.folder).filter(Boolean))].map(name =>
            <option key={name} value={name}/>)}</datalist>
          <label>{t("Tags")}<input value={tags} aria-label={t("Tags")} placeholder={t("Separate tags with commas")} onChange={e => setTags(e.target.value)}/></label>
          <button className="btn primary" onClick={() => {
            const list = [...new Set(tags.split(/[,，]/).map(tag => tag.trim()).filter(Boolean))];
            if (list.length > 20 || list.some(tag => tag.length > 40)) return setError("Use up to 20 tags of 40 characters each.");
            props.update({folder:folder.trim(), tags:list});
            close();
          }}>{t("Save changes")}</button>
        </>}
        {section === "Versions" && <>
          <h3>{draft.title || t("Untitled article")}</h3>
          <p className="muted">{t("Keep up to 30 local versions. Restoring also saves your current edits.")}</p>
          <button className="btn" onClick={props.checkpoint}>{t("Save version")}</button>
          {draft.versions?.map((version,i) => <details key={version.updated + "-" + i}>
            <summary>{format(version.updated)} · {version.title || t("Untitled article")}</summary>
            <pre>{version.markdown}</pre>
            <button className="btn primary" onClick={() => props.restore(version)}>{t("Restore version")}</button>
          </details>)}
          {(draft.delivery || draft.deliveries?.length) ? <><h3>{t("WeChat history")}</h3>
            {[...(draft.delivery ? [{...draft.delivery,title:draft.title}] : []), ...(draft.deliveries ?? [])].map((item,i) =>
              <div key={i} className="ledger">
                <strong>{item.title}</strong>
                <small>{item.appId} · {item.sentAt && format(item.sentAt)}</small>
                <span>{t(item.status === 0 ? "Published" : (item.status ?? 0) > 1 ? "Publication unsuccessful" :
                  item.publishId ? "Submitted for publication" : "Draft saved to WeChat")} · {item.publishId || item.mediaId}</span>
                {item.url && <a href={item.url} target="_blank" rel="noreferrer">{t("Open article")}</a>}
              </div>)}</> : null}
        </>}
        {section === "Recycle bin" && <>
          {!trash?.length && <p>{t(trash ? "The recycle bin is empty." : "Loading…")}</p>}
          {trash?.map(item => <div className="bin-row" key={item.id}>
            <div><strong>{item.title || t("Untitled article")}</strong><small>{format(item.deletedAt!)}</small></div>
            {confirm === item.id ? <>
              <button className="btn danger" disabled={busy} onClick={() => changeTrash(item,"purge")}>{t("Delete forever")}</button>
              <button className="icon" onClick={() => setConfirm("")} aria-label={t("Cancel")}><X size={16}/></button>
            </> : <>
              <button className="btn" disabled={busy} onClick={() => changeTrash(item,"restore")}><ArchiveRestore size={15}/>{t("Restore")}</button>
              <button className="icon" aria-label={t("Delete forever")} disabled={busy} onClick={() => setConfirm(item.id)}><Trash2 size={16}/></button>
            </>}
          </div>)}
        </>}
        {section === "Backups" && <>
          <p>{t("Back up all active articles with their local images, folders and tags. Imports create new copies. Keys, history and deleted drafts stay out of the file.")}</p>
          <button className="btn primary" onClick={props.backup}><Download size={16}/>{t("Back up all drafts")} · {drafts.length}</button>
          <button className="btn" onClick={props.importFile}><Upload size={16}/>{t("Import backup")}</button>
        </>}
        {section === "Image library" && <>
          <p className="muted">{t("Reuse a local image from any active draft.")}</p>
          <div className="asset-grid">
            {[...assets].map(([data,name],index) => <div key={index}>
              <img src={data} alt={name} loading="lazy"/>
              <small>{name}</small>
              <button className="plain" onClick={() => props.insert(name,data,false)}>{t("Insert")}</button>
              <button className="plain" onClick={() => props.insert(name,data,true)}>{t("Use as cover")}</button>
            </div>)}
          </div>
          {!assets.size && <p>{t("Insert an image in a draft first.")}</p>}
        </>}
        {section === "Outline" && <>
          {!headings.length && <p>{t("Add Markdown headings to build an outline.")}</p>}
          {headings.map(h => <button key={h.line} className="plain outline-link" style={{paddingLeft:h.depth*10}}
            onClick={() => props.jump(h.line)}>{h.text}</button>)}
        </>}
      </section>
    </div>
  </dialog>;
}
