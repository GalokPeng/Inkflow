import { chatBody, chatText, configured, parseArticle, providerBase, resolveModel, textModels, imageModels, type Brief, type WriterSettings } from "./providers";
import { renderArticle } from "./markdown";

async function call(writer: WriterSettings, signal: AbortSignal, brief?: Brief, images = false) {
  const { provider, accounts } = writer;
  const account = accounts[provider];
  if (!configured(provider, account)) throw new Error("Set up the writing provider first.");
  const base = providerBase(provider, account.base);
  const direct = provider === "custom";
  const url = direct ? base + (brief ? "/chat/completions" : "/models") : (brief ? "/api/generate" : "/api/models");
  const payload = direct ? (brief && chatBody(brief)) : { provider, base, ...brief, ...(images && { images:true }) };
  const headers: Record<string,string> = {};
  if (account.key) headers.Authorization = "Bearer " + account.key;
  if (payload) headers["Content-Type"] = "application/json";
  const response = await fetch(url, {
    method: payload ? "POST" : "GET", headers, body: payload ? JSON.stringify(payload) : undefined,
    mode: direct ? "cors" : "same-origin", credentials: direct ? "omit" : "same-origin",
    redirect: "error", cache: "no-store", referrerPolicy: "no-referrer",
    signal: AbortSignal.any([signal, AbortSignal.timeout(brief ? 115000 : 22000)]),
  }).catch(() => {
    signal.throwIfAborted();
    throw new Error(direct ? "Check the private URL, browser network access and CORS." : "The writing provider did not respond.");
  });
  const data = await response.json().catch(() => null);
  if (!data || !response.ok) {
    if (!direct && typeof data?.error === "string") throw new Error(data.error);
    throw new Error(brief ? "Generation failed. Check the model, region and brief." : "Cannot load models. Check the endpoint and permissions, then refresh.");
  }
  return data;
}

export async function fetchCatalog(writer: WriterSettings, signal: AbortSignal, images = false) {
  const data = await call(writer, signal, undefined, images);
  const direct = writer.provider === "custom";
  const rows = direct && Array.isArray(data.data) ? data.data : data.models;
  if (!Array.isArray(rows)) throw new Error("Cannot load models. Check the endpoint and permissions, then refresh.");
  const ids = images ? imageModels(rows, writer.provider) : textModels(rows);
  return {ids, preset:!direct && data.preset === true};
}

export async function fetchModels(writer: WriterSettings, signal: AbortSignal, images = false) {
  return (await fetchCatalog(writer, signal, images)).ids;
}

export async function writeArticle(writer: WriterSettings, brief: Brief, signal: AbortSignal) {
  const data = await call(writer, signal, brief);
  const article = parseArticle(writer.provider === "custom" ? chatText(data) : data.text, brief.language);
  // Model-generated image links must never automatically fetch external resources.
  if (renderArticle(article.markdown, "Jade").images.length) {
    throw new Error("The model added an image link. Ask for text only and try again.");
  }
  return article;
}

export async function polishSelection(writer: WriterSettings, brief: Brief, signal: AbortSignal) {
  if (!brief.polish || !brief.prompt.trim() || brief.prompt.length > 12000) {
    throw new Error("Select between 1 and 12,000 characters to polish.");
  }
  const data = await call(writer, signal, brief);
  const raw = writer.provider === "custom" ? chatText(data) : data.text;
  if (typeof raw !== "string" || !raw.trim() || raw.length > 30000) throw new Error("No usable suggestion returned.");
  const result = raw.trim().replace(/\r\n?/g, "\n");
  const before = renderArticle(brief.prompt, "Jade").images;
  if (renderArticle(result, "Jade").images.some(src => !before.includes(src))) {
    throw new Error("The model added an image link. Ask for text only and try again.");
  }
  return brief.prompt.match(/^\s*/)![0] + result + brief.prompt.match(/\s*$/)![0];
}

export async function askAssistant(writer: WriterSettings, request: { prompt:string; assist:"chat" | "titles"; language:"zh"|"en" }, signal:AbortSignal) {
  const account = writer.accounts[writer.provider];
  if (!configured(writer.provider,account)) throw new Error("No writing API is connected.");
  const models = await fetchModels(writer,signal);
  const model = resolveModel(models,account.model);
  if (!model) throw new Error(models.length ? "This model is no longer listed. Choose another model." : "No writing models found.");
  signal.throwIfAborted();
  const data = await call(writer,signal,{...request,model});
  const text = writer.provider === "custom" ? chatText(data) : data.text;
  if (typeof text !== "string" || !text.trim() || text.length > 30000) throw new Error("No usable suggestion returned.");
  return text.trim();
}

export function titleSuggestions(text:string) {
  const titles = text.split(/\r?\n/).map(line=>line.trim().replace(/^(?:[-*•#]+|\d+[.)、．])\s*/, "")
    .replace(/^[“"]|[”"]$/g,"").trim()).filter(line => line && line.length <= 64);
  return [...new Set(titles)].slice(0,5);
}
