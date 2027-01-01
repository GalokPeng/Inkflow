"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { fetchCatalog } from "@/lib/writing-client";
import { configured, defaultWriter, resolveModel, type WriterSettings } from "@/lib/providers";
import { validKey } from "@/lib/settings";
import { useLanguage } from "./language";

type Catalog = {
  source: WriterSettings;
  ids: string[];
  time: number;
  preset?: boolean;
  loading: boolean;
  error: string;
};

export function useModelCatalog(writer: WriterSettings, model: string, active: boolean, delay = 0, images = false) {
  const { provider } = writer;
  const { key, base } = writer.accounts[provider];
  // Changing a selection or other settings should not restart model discovery.
  const source = useMemo<WriterSettings>(() => ({
    provider, accounts: {
      ...defaultWriter.accounts, [provider]: { base:base.trim(), key:key.trim(), model:"" },
    },
  }), [provider, base, key]);
  const account = source.accounts[provider];
  const hint = !configured(provider, account)
    ? provider === "custom" ? "Enter a base URL to load models." : "Enter an API key to load models."
    : account.key && !validKey(account.key) ? images ? "Check the image API key." : "Check the writing API key." : "";
  const [result, setResult] = useState<Catalog>();
  const refresh = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!active || hint) return;
    const controller = new AbortController();
    let busy = false;
    async function load() {
      if (document.hidden || busy || controller.signal.aborted) return;
      busy = true;
      setResult(previous => previous?.source === source ? { ...previous, loading:true } : undefined);
      try {
        const {ids, preset} = await fetchCatalog(source, controller.signal, images);
        if (!controller.signal.aborted) setResult({
          source, ids, preset, time:Date.now(), loading:false, error:ids.length ? "" : images ? "No image models found." : "No writing models found.",
        });
      } catch (e) {
        if (!controller.signal.aborted) setResult({
          source, ids:[], time:0, loading:false, error:e instanceof Error ? e.message : "Could not load models.",
        });
      } finally {
        busy = false;
      }
    }
    const first = window.setTimeout(() => {
      refresh.current = load;
      void load();
      window.addEventListener("focus", load);
      window.addEventListener("online", load);
      document.addEventListener("visibilitychange", load);
    }, delay);
    const timer = window.setInterval(load, 60000);
    return () => {
      controller.abort();
      refresh.current = null;
      clearTimeout(first);
      clearInterval(timer);
      window.removeEventListener("focus", load);
      window.removeEventListener("online", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [source, active, delay, hint, images]);

  // Ignore an old response immediately, including during the key-entry delay.
  const current = result?.source === source ? result : undefined;
  const ids = current?.ids ?? [];
  return {
    ids, model, resolved:resolveModel(ids, model), time:current?.time, preset:current?.preset,
    loading:!hint && (current?.loading ?? true), hint, error:current?.error,
    refresh:() => refresh.current?.(),
  };
}

type Props = {
  catalog: ReturnType<typeof useModelCatalog>;
  change: (model: string) => void;
  label?: string;
};

export default function Models({ catalog, change, label = "Model" }: Props) {
  const { t, zh, locale } = useLanguage();
  const { ids, model, resolved, loading, hint, error, time, refresh } = catalog;
  const missing = !!model && !resolved && ids.length > 0;
  const status = hint || (loading ? "Loading models…" : error) ||
    (missing ? "This model is no longer listed. Choose another model." : "");
  return <div className="models" aria-busy={loading}>
    <div className="model-picker">
      <label>{t(label)}
        <select aria-label={t(label)} value={ids.length ? model : ""} disabled={!ids.length}
          onChange={e => change(e.target.value)}>
          {!ids.length ? <option value="">{t(loading ? "Loading models…" : "Select a model")}</option> : <>
            {missing && <option disabled hidden value={model}>{t("Unavailable")} · {model}</option>}
            <option value="">{t("Automatic")} · {ids[0]}</option>
            {ids.map(id => <option key={id} value={id}>{id}</option>)}
          </>}
        </select>
      </label>
      <button type="button" className="icon" disabled={loading || !!hint} onClick={refresh}
        aria-label={t("Refresh models")} title={t("Refresh models")}><RefreshCw className={loading ? "spin" : ""} size={16}/></button>
    </div>
    <small role="status" className={error || missing ? "model-warning" : undefined}>
      {status ? t(status) : catalog.preset ? t("Suggested models. Account access may vary.") : time && <>
        {zh ? ids.length + " 个模型" : ids.length === 1 ? "1 model" : ids.length + " models"}
        {" · "}{new Date(time).toLocaleTimeString(locale)}{" · "}{t("Refreshes every minute")}
      </>}
    </small>
  </div>;
}
