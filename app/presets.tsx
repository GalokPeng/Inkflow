"use client";

import { useState } from "react";
import { z } from "zod";
import { Plus, Trash2 } from "lucide-react";
import { themeSchema, layoutSchema, themes } from "@/lib/design";
import type { Draft } from "@/lib/types";
import { useLanguage } from "./language";

const key = "inkflow:presets";
const schema = z.array(z.object({ name:z.string().min(1).max(36), theme:themeSchema, layout:layoutSchema }));
function load() {
  try { return schema.parse(JSON.parse(localStorage.getItem(key) || "[]")); }
  catch { return []; }
}

export default function Presets({draft,update,notify}:{
  draft:Draft; update:(patch:Partial<Draft>)=>void; notify:(message:string)=>void;
}) {
  const {t} = useLanguage();
  const [items,setItems] = useState(load);
  const [name,setName] = useState("");
  const [remove,setRemove] = useState("");
  function save(next:typeof items) {
    try {
      localStorage.setItem(key,JSON.stringify(next));
      setItems(next);
      setName("");
      setRemove("");
    } catch { notify("Storage unavailable"); }
  }
  return <details className="presets">
    <summary>{t("Custom themes")} · {items.length}</summary>
    <p>{t("Set colors and typography, then save the current design.")}</p>
    <div>
      <input aria-label={t("Theme name")} placeholder={t("Theme name")} value={name} maxLength={36} onChange={event=>setName(event.target.value)}/>
      <button className="btn primary" disabled={!name.trim() || items.some(item=>item.name===name.trim())}
        onClick={()=>save([{name:name.trim(),theme:draft.theme,layout:draft.layout || {}},...items])}>
        <Plus size={14}/>{t("Save theme")}
      </button>
    </div>
    {items.map(item => <div key={item.name}>
      <button className="plain" onClick={()=>update({theme:item.theme,layout:item.layout})}>
        <i style={{background:item.layout.accent || themes[item.theme].accent}}/>{item.name}
      </button>
      {remove === item.name ? <button className="link danger" onClick={()=>save(items.filter(i=>i!==item))}>{t("Delete?")}</button> :
        <button className="icon" title={t("Delete theme")} onClick={()=>setRemove(item.name)}><Trash2 size={15}/></button>}
    </div>)}
  </details>;
}
