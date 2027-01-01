import { z } from "zod";
import { ApiError, json } from "./server";
import { chatBody, chatText, instructions, polishModes, providerBase, textModels, type Brief, type Provider } from "./providers";

const input = z.object({
  provider: z.enum(["openai", "anthropic", "qwen", "tencent"]),
  base: z.string().max(512),
});
const brief = z.object({
  language: z.enum(["zh","en"]), prompt: z.string().trim().min(1).max(30000),
  model: z.string().trim().min(1).max(256),
  assist: z.enum(["chat","titles"]).optional(),
  polish: z.enum(polishModes).optional(), direction: z.string().trim().max(500).optional(),
});

type Catalog = {
  data?: { id?: string }[];
  has_more?: boolean;
  last_id?: string;
  output?: { models: { model: string }[]; total: number };
};
type Generation = {
  status?: string; output?: { content?: { type: string; text?: string }[] }[];
  content?: { type: string; text?: string }[]; stop_reason?: string;
  choices?: { finish_reason?: string; message?: { content?: string } }[];
};
type Send = <T>(url: string, body?: object) => Promise<T>;

async function listModels(id: Provider, base: string, send: Send) {
  const rows: unknown[] = [];
  let cursor = "";
  for (let page = 1; page <= 50; page++) {
    const url = new URL(base + "/models");
    if (id === "qwen") {
      if (url.hostname.endsWith(".us-east-1.maas.aliyuncs.com")) url.hostname = "dashscope-us.aliyuncs.com";
      url.pathname = "/api/v1/models";
      url.searchParams.set("page_no", String(page));
      url.searchParams.set("page_size", "100");
      url.searchParams.set("capabilities", "TG");
    }
    if (id === "anthropic") url.searchParams.set("limit", "100");
    if (cursor) url.searchParams.set(id === "anthropic" ? "after_id" : "after", cursor);
    const data = await send<Catalog>(url.href);
    if (id === "qwen" && Array.isArray(data.output?.models)) {
      rows.push(...data.output.models);
      if (data.output.models.length && rows.length < data.output.total) continue;
    } else if (Array.isArray(data.data)) {
      rows.push(...data.data);
      if (data.has_more) {
        const next = data.last_id ?? data.data.at(-1)?.id;
        if (!next || next === cursor) break;
        cursor = next;
        continue;
      }
    } else break;
    return textModels(rows);
  }
  throw new ApiError("Cannot load models. Check the endpoint and permissions, then refresh.", 502);
}

async function generate(id: Provider, base: string, send: Send, params: Brief) {
  const { model, prompt } = params;
  const system = instructions(params);
  const incomplete = "The model stopped before completing the article.";
  if (id === "openai") {
    const data = await send<Generation>(base + "/responses", { model, instructions: system, input: prompt, store: false });
    if (data.status && data.status !== "completed") throw new ApiError(incomplete, 502);
    return data.output?.flatMap(item => item.content ?? []).filter(part => part.type === "output_text").map(part => part.text).join("\n");
  }
  if (id === "anthropic") {
    const data = await send<Generation>(base + "/messages", {
      model, system, max_tokens: 4096, messages: [{ role: "user", content: prompt }],
    });
    if (data.stop_reason !== "end_turn" && data.stop_reason !== "stop_sequence") throw new ApiError(incomplete, 502);
    return data.content?.filter(part => part.type === "text").map(part => part.text).join("\n");
  }
  const data = await send<Generation>(base + "/chat/completions", chatBody(params));
  try { return chatText(data); } catch { throw new ApiError(incomplete, 502); }
}

export async function writingApi(action: "models" | "generate", req: Request, body: unknown) {
  const { provider, base: inputBase } = input.parse(body);
  let base: string;
  try { base = providerBase(provider, inputBase); }
  catch { throw new ApiError("Check the provider URL."); }
  const key = /^Bearer ([!-~]{1,4096})$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!key) throw new ApiError("Enter a writing API key.", 401);
  const signal = AbortSignal.any([req.signal, AbortSignal.timeout(action === "models" ? 18000 : 105000)]);
  const auth: Record<string, string> = provider === "anthropic"
    ? { "x-api-key": key, "anthropic-version": "2023-06-01" } : { Authorization: "Bearer " + key };
  const send: Send = async (url, payload) => {
    const response = await fetch(url, {
      redirect: "error", cache: "no-store", signal,
      method: payload ? "POST" : "GET",
      headers: { ...auth, ...(payload && { "Content-Type": "application/json" }) },
      body: payload ? JSON.stringify(payload) : undefined,
    }).catch(() => { throw new ApiError("The writing provider did not respond.", 502); });
    if (!response.ok) {
      const errors: Record<number,string> = {
        401: "Check the writing API key.", 403: "Check provider permissions and region.",
        429: "Provider rate limit reached. Try later.",
      };
      throw new ApiError(errors[response.status] ?? (action === "models"
        ? "Cannot load models. Check the endpoint and permissions, then refresh."
        : "Generation failed. Check the model, region and brief."), 502);
    }
    return response.json().catch(() => { throw new ApiError("Unexpected provider response.", 502); });
  };
  if (action === "models") return json({ models: await listModels(provider, base, send) });
  const text = await generate(provider, base, send, brief.parse(body));
  if (!text?.trim()) throw new ApiError("The model returned no article.", 502);
  return json({ text });
}
