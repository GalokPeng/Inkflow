"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Download, LibraryBig, History, Images, FileDown, FileText, Plus, Search, Trash2, Upload, X } from "lucide-react";
import type { Section } from "./library";
import type { Draft } from "@/lib/types";
import { useLanguage } from "./language";

const collapsedKey = "inkflow:drafts-collapsed";

export function useDraftSidebar(compact: boolean, assistantOpen: boolean) {
  const [wide, setWide] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    const screen = matchMedia(assistantOpen ? "(min-width:1640px)" : "(min-width:1200px)");
    function resize() {
      setWide(screen.matches);
      setDrawer(false);
    }
    resize();
    try { setCollapsed(localStorage.getItem(collapsedKey) === "1"); }
    catch { /* Keep an in-memory preference if storage is blocked. */ }
    screen.addEventListener("change", resize);
    return () => screen.removeEventListener("change", resize);
  }, [assistantOpen]);

  const docked = wide && !compact;
  function toggle() {
    if (!docked) return setDrawer(!drawer);
    setCollapsed(!collapsed);
    try { localStorage.setItem(collapsedKey, collapsed ? "0" : "1"); }
    catch { /* The sidebar still works without storage. */ }
  }
  return { pinned:docked && !collapsed, drawer, toggle, close:() => setDrawer(false) };
}

type Props = {
  drafts: Draft[];
  drawer: boolean;
  disabled: boolean;
  close: () => void;
  select: (draft: Draft) => void;
  remove: (draft: Draft) => void;
  create: () => void;
  library: (section:Section) => void;
  importDraft: () => void;
  download: (backup?: boolean) => void;
};

export function DraftSidebar({ drafts, disabled, drawer, close, select, remove, create, library, importDraft, download }: Props) {
  const { t, locale } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [deleteId, setDeleteId] = useState("");
  const date = useMemo(() => new Intl.DateTimeFormat(locale, {
    month:"short", day:"numeric", hour:"2-digit", minute:"2-digit",
  }), [locale]);
  const [folder, setFolder] = useState("");
  const folders = [...new Set(drafts.flatMap(d => d.folder ? [d.folder] : []))];
  const needle = query.trim().toLowerCase();
  const matches = drafts.filter(item => (!folder || !folders.includes(folder) || item.folder === folder) && (!needle ||
    [item.title || t("Untitled article"), item.author, item.markdown, item.folder || "", ...(item.tags ?? [])]
      .some(text => text.toLowerCase().includes(needle))));

  useLayoutEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return () => el.close();
  }, [drawer]);

  const content = <aside className="draft-sidebar" inert={disabled} aria-label={t("My drafts")}>
    <header>
      <h2>{t("My drafts")}</h2>
      <span className="draft-count">{drafts.length}</span>
      <button className="plain open-library" aria-label={t("Draft library")} onClick={() => library("Organize")}>
        <LibraryBig size={15}/>{t("Library")}</button>
      {drawer && <button className="icon" onClick={close} aria-label={t("Close")}><X size={19}/></button>}
    </header>
    <div className="draft-controls">
      <button className="btn primary" onClick={create}><Plus size={17}/>{t("New draft")}</button>
      <button className="btn" onClick={importDraft}><Upload size={15}/>{t("Import")}</button>
    </div>
    <div className="draft-search">
      <Search size={15}/>
      <input value={query} aria-label={t("Search drafts")} placeholder={t("Search drafts")}
        onChange={e => { setQuery(e.target.value); setDeleteId(""); }}
        onKeyDown={e => {
          if (e.key === "Escape" && query && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.stopPropagation();
            setQuery("");
          }
        }}/>
      {query && <button className="icon" onClick={() => setQuery("")} aria-label={t("Clear search")}><X size={14}/></button>}
    </div>
    {folders.length > 0 && <select className="folder-filter" aria-label={t("Filter by folder")} value={folder} onChange={e => setFolder(e.target.value)}>
      <option value="">{t("All folders")}</option>{folders.map(name => <option key={name}>{name}</option>)}
    </select>}
    <div className="draft-list scroll">
      {matches.map(item => {
        const title = item.title || t("Untitled article");
        const current = item.id === drafts[0].id;
        return <div key={item.id} className={current ? "current" : ""}>
          <button className="select-draft" title={title} aria-current={current ? "page" : undefined}
            onClick={() => { setDeleteId(""); select(item); }}>
            <FileText size={16}/>
            <span><strong>{title}</strong><small>{date.format(item.updated)}</small>
              {(item.folder || !!item.tags?.length) && <small>{[item.folder,...(item.tags || []).map(tag => "#" + tag)].filter(Boolean).join(" · ")}</small>}</span>
          </button>
          {deleteId === item.id ? <div className="draft-confirm">
            <button className="link danger" onClick={() => { setDeleteId(""); remove(item); }}>{t("Delete?")}</button>
            <button className="icon" aria-label={t("Cancel deletion")} onClick={() => setDeleteId("")}><X size={16}/></button>
          </div> : <button className="icon delete-draft" title={t("Delete draft")} aria-label={t("Delete draft")}
            onClick={() => setDeleteId(item.id)}><Trash2 size={15}/></button>}
        </div>;
      })}
      {!matches.length && <p>{t("No matching drafts")}</p>}
    </div>
    <footer>
      <div className="quick-tools">
        <button className="plain" onClick={() => library("Versions")}><History size={15}/>{t("Versions")}</button>
        <button className="plain" onClick={() => library("Image library")}><Images size={15}/>{t("Images")}</button>
        <button className="icon" title={t("Recycle bin")} aria-label={t("Recycle bin")} onClick={() => library("Recycle bin")}><Trash2 size={15}/></button>
      </div>
      <button className="plain" onClick={() => download()}><FileDown size={16}/>{t("Export .md")}</button>
      <button className="plain" title={t("Drafts autosave here. Save a copy with images to open in another browser.")}
        onClick={() => download(true)}><Download size={16}/>{t("Save article file")}</button>
    </footer>
  </aside>;

  if (!drawer) return content;
  return <dialog className="draft-drawer" ref={dialog} aria-label={t("My drafts")}
    onClick={event => { if (event.target === event.currentTarget) close(); }}
    onCancel={event => { event.preventDefault(); close(); }}>
    {content}
  </dialog>;
}
