"use client";

import { useState } from "react";
import Models, { useModelCatalog } from "./models";
import { useLanguage } from "./language";
import { ArrowUpRight, Eye, EyeOff, HardDrive, Save, Sparkles, Trash2 } from "lucide-react";
import { defaults, defaultGateway, switchAccount, type StudioSettings } from "@/lib/settings";
import { names, providers, tencent, type Provider, type Account } from "@/lib/providers";

type Props = {
  initial: StudioSettings;
  onSave: (settings: StudioSettings | null) => void;
  readError: boolean;
  initialTab?: "writing" | "integrations";
};

function Secret({ label, value, change, placeholder }: {
  label: string; value: string; change: (value: string) => void; placeholder: string;
}) {
  const { t } = useLanguage();
  const [visible, setVisible] = useState(false);
  return <div className="secret">
    <label>{t(label)}
      <input type={visible ? "text" : "password"} aria-label={t(label)} value={value}
        maxLength={2048} placeholder={t(placeholder)} autoComplete="off" spellCheck={false}
        autoCapitalize="none" onChange={e => change(e.target.value)}/>
    </label>
    <button type="button" className="icon" aria-label={t(visible ? "Hide " : "Show ") + t(label)}
      onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={16}/> : <Eye size={16}/>}</button>
  </div>;
}

export function ProviderChoice({ value, select }: { value: Provider; select: (id: Provider) => void }) {
  const { t } = useLanguage();
  return <label>{t("Provider")}
    <select aria-label={t("Provider")} value={value} onChange={e => select(e.target.value as Provider)}>
      {providers.map(id => <option key={id} value={id}>{t(names[id])}</option>)}
    </select>
  </label>;
}

export default function SettingsForm({ initial, onSave, readError, initialTab = "integrations" }: Props) {
  const { t, zh } = useLanguage();
  const [value, setValue] = useState(initial);
  const [confirm, setConfirm] = useState(false);
  const [removing,setRemoving] = useState(false);
  const [accountError,setAccountError] = useState("");
  const [tab, setTab] = useState(initialTab);
  const canClear = readError || Object.keys(defaults).some(key =>
    JSON.stringify(initial[key as keyof StudioSettings]) !== JSON.stringify(defaults[key as keyof StudioSettings]));
  const { writer } = value;
  const { provider, accounts } = writer;
  const account = accounts[provider];
  const catalog = useModelCatalog(writer, account.model, tab === "writing", 500);
  function change(patch: Partial<StudioSettings>) {
    setValue(current => ({ ...current, ...patch }));
    setConfirm(false);
    setAccountError("");
    setRemoving(false);
  }
  function updateAccount(patch: Partial<Account>) {
    change({ writer: { provider, accounts: { ...accounts, [provider]: { ...account, ...patch } } } });
  }
  function chooseAccount(index:number, remove = false) {
    try { change(switchAccount(value,index,remove)); }
    catch (error) { if (error instanceof Error) setAccountError(error.message); }
  }
  function changeBase(base: string) {
    updateAccount({ base, key: "", model: "" });
  }

  return <form className="settings-form" autoComplete="off" onSubmit={e => { e.preventDefault(); onSave(value); }}>
    <div className="storage-hint"><HardDrive size={18}/>
      <p>{t("Anyone using this browser profile can use your saved keys. Each request, including model refreshes, sends only the key for that service.")}</p>
    </div>
    {readError && <p className="error" role="alert">{t("Could not read saved settings. Save again or clear them. Your articles are separate.")}</p>}
    <div className="settings-tabs">
      <button type="button" aria-pressed={tab === "integrations"} onClick={() => setTab("integrations")}>{t("Zhuque & WeChat")}</button>
      <button type="button" aria-pressed={tab === "writing"} onClick={() => setTab("writing")}>{t("Writing APIs")}</button>
    </div>
    {tab === "writing" ? <section>
      <ProviderChoice value={provider} select={provider => change({ writer: { ...writer, provider } })}/>
      {provider === "tencent" && <label>{t("Endpoint")}
        <select aria-label={t("Endpoint")} value={account.base} onChange={e => changeBase(e.target.value)}>
          {tencent.map((url,i) => <option key={url} value={url}>{t(["TokenHub · Guangzhou", "TokenHub · Singapore", "Hunyuan (legacy)"][i])}</option>)}
        </select>
      </label>}
      {(provider === "custom" || provider === "qwen") && <label>{t("API base URL")}
        <input type="text" autoCapitalize="none" spellCheck={false} maxLength={512} placeholder="https://example.com/v1"
          value={account.base} onChange={e => changeBase(e.target.value)}/>
      </label>}
      {provider === "custom" && <p className="muted">{t("OpenAI-compatible API. This browser connects directly to /models and /chat/completions. Allow this site in CORS. Use HTTPS or HTTP on localhost.")}</p>}
      {provider === "qwen" && <p className="muted">{t("Use the DashScope or Model Studio workspace URL for the region of your key.")}</p>}
      <Secret key={provider} label="Writing API key" placeholder={provider === "custom" ? "Optional" : "API key"}
        value={account.key} change={key => updateAccount({ key })}/>
      <Models label="Default model" catalog={catalog} change={model => updateAccount({ model })}/>
      <p className="muted">{t("Switch providers to add more keys. Changing an endpoint clears its key and model.")}</p>
    </section> : <>
    <section>
      <div className="service">
        <h3><Sparkles size={17}/>{t("Zhuque AI Check")}</h3>
        <a href={zh ? "https://edgeone.ai/zh/document/220768452149075968" : "https://edgeone.ai/document/220768452149075968"} target="_blank" rel="noreferrer">{t("Get API key")} <ArrowUpRight size={13}/></a>
      </div>
      <Secret label="Zhuque API key" value={value.apiKey} placeholder="EdgeOne Makers API key" change={apiKey => change({ apiKey })}/>
      <label>{t("EdgeOne gateway")}
        <input type="text" maxLength={300} autoCapitalize="none" spellCheck={false} placeholder={defaultGateway}
          value={value.gateway} onChange={e => change({ gateway: e.target.value })}/>
      </label>
    </section>
    <hr/>
    <section>
      <div className="service">
        <h3>{t("WeChat Official Account")}</h3>
        <a href="https://mp.weixin.qq.com/" target="_blank" rel="noreferrer">{t("Dashboard")} <ArrowUpRight size={13}/></a>
      </div>
      <div className="profiles">
        <label>{t("Active account")}
          <select value="active" aria-label={t("Active account")} onChange={e=>chooseAccount(Number(e.target.value))}>
            <option value="active">{value.accountName || value.appId || t("New account")}</option>
            {value.extraAccounts?.map((account,i)=><option value={i} key={account.appId+i}>
              {account.accountName ? account.accountName + " · " : ""}{account.appId}
            </option>)}
          </select>
        </label>
        <button className="btn" type="button" disabled={!value.appId} onClick={()=>chooseAccount(-1)}>{t("Add account")}</button>
        {(value.appId || value.extraAccounts?.length) ? <button className="icon" type="button" aria-label={t("Remove account")}
          onClick={()=>setRemoving(true)}><Trash2 size={15}/></button> : null}
      </div>
      {removing && <div className="profile-remove">
        <button type="button" className="link danger" onClick={()=>chooseAccount(0,true)}>{t("Confirm removal")}</button>
        <button type="button" className="link" onClick={()=>setRemoving(false)}>{t("Cancel")}</button>
      </div>}
      {accountError && <p className="error" role="alert">{t(accountError)}</p>}
      <label>{t("Account name")}<small>{t("Optional")}</small>
        <input value={value.accountName || ""} maxLength={50} aria-label={t("Account name")} onChange={e=>change({accountName:e.target.value})}/>
      </label>
      <label>{t("WeChat AppID")}
        <input value={value.appId} maxLength={128} autoCapitalize="none" spellCheck={false} placeholder="wx…"
          onChange={e => change({ appId: e.target.value, ...(value.appId && value.appId !== e.target.value.trim() && {
            appSecret: "", coverId: "", allowPublish: false,
          }) })}/>
      </label>
      <Secret key={value.appId} label="WeChat AppSecret" value={value.appSecret} placeholder="Official Account secret" change={appSecret => change({ appSecret })}/>
      <label>{t("Default cover media ID")} <small>{t("Optional")}</small>
        <input aria-label={t("Default cover media ID")} maxLength={256} value={value.coverId} placeholder={t("Used when the article has no cover")}
          autoCapitalize="none" spellCheck={false} onChange={e => change({coverId: e.target.value})}/>
      </label>
      <label className="publish-toggle">
        <input type="checkbox" checked={value.allowPublish} onChange={e => change({allowPublish: e.target.checked})}/>
        {t("Allow publishing after confirmation")}
      </label>
    </section>
    </>}
    <div className="settings-actions">
      {confirm ? <>
        <span>{t("Clear keys and keep all articles?")}</span>
        <button type="button" className="link" onClick={() => setConfirm(false)}>{t("Cancel")}</button>
        <button type="button" className="btn danger" onClick={() => onSave(null)}>{t("Confirm clear")}</button>
      </> : <>
        {canClear && <button type="button" className="plain danger" onClick={() => setConfirm(true)}><Trash2 size={15}/>{t("Clear settings")}</button>}
        <button type="submit" className="btn primary"><Save size={15}/>{t("Save settings")}</button>
      </>}
    </div>
  </form>;
}
