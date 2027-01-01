"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Languages } from "lucide-react";
import { chinese } from "./zh";

export type Preference = "system" | "zh" | "en";
export type Locale = "en" | "zh";
const key = "inkflow:language";

export function languagePreference(): Preference {
  try {
    const choice = localStorage.getItem(key);
    if (choice === "zh" || choice === "en") return choice;
  } catch { /* The browser may block storage. */ }
  return "system";
}

export function resolveLanguage(preference: Preference): Locale {
  if (preference !== "system") return preference;
  const preferred = navigator.languages?.[0] || navigator.language;
  return /^zh(?:-|$)/i.test(preferred) ? "zh" : "en";
}

function translate(text: string): string {
  if (Object.hasOwn(chinese, text)) return chinese[text];
  if (text.endsWith("…")) return translate(text.slice(0, -1)) + "…";
  const image = /^Uploading image (\d+) of (\d+)$/.exec(text);
  if (image) return "正在上传图片 " + image[1] + "/" + image[2];
  const invalid = /^Cannot upload (.+)\. Insert a local JPEG or PNG up to (\d+) MB\.$/.exec(text);
  if (invalid) return "无法上传 " + invalid[1] + "，请插入不超过 " + invalid[2] + " MB 的本地 JPEG 或 PNG 图片。";
  const wechat = /^WeChat (\d+)\. (.+)$/.exec(text);
  if (wechat) return "微信错误 " + wechat[1] + "，" + translate(wechat[2]);
  const http = /^(Zhuque|WeChat) returned HTTP (\d+)/.exec(text);
  if (http) {
    const hints: Record<string,string> = {
      "401": "请检查密钥。", "403": "请检查接口权限。", "404": "请检查网关地址。", "429": "调用过于频繁，请稍后重试。",
    };
    return translate(http[1]) + " 请求失败（HTTP " + http[2] + "），" + (hints[http[2]] || "请稍后重试。");
  }
  if (text.includes("did not respond.")) return "服务未响应，请检查服务状态后重试。";
  if (text.startsWith("Invalid response from ")) return "服务返回的数据格式异常。";
  return text;
}

export const languageUI = {
  en: { zh: false, locale: "en-US", t: (text: string) => text },
  zh: { zh: true, locale: "zh-CN", t: translate },
};
export const Language = createContext(languageUI.en);
export const useLanguage = () => useContext(Language);

export function LanguageMenu({ preference, onChange }: {
  preference: Preference; onChange: (preference: Preference) => void;
}) {
  const { t, zh } = useLanguage();
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") { setOpen(false); anchor.current?.focus(); }
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open]);
  return <div className="language-menu">
    <button className="plain" ref={anchor} onClick={() => setOpen(!open)} aria-expanded={open} aria-label={t("Language")} title="Language / 语言">
      <Languages size={17}/><span>{zh ? "中文" : "EN"}</span><ChevronDown size={12}/>
    </button>
    {open && <>
      <button className="dismiss" aria-label={t("Close language menu")} onClick={() => setOpen(false)}/>
      <div className="menu">
        {(["system", "zh", "en"] as const).map(option =>
          <button key={option} aria-pressed={option === preference} onClick={() => {
            try { localStorage.setItem(key, option); } catch { /* Keep the choice for this tab. */ }
            onChange(option);
            setOpen(false);
            anchor.current?.focus();
          }}>
            {option === "system" ? t("Follow system") : option === "zh" ? "简体中文" : "English"}
            {option === preference && <Check size={15}/>}
          </button>)}
      </div>
    </>}
  </div>;
}
