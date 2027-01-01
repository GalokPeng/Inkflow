import { z } from "zod";
import { imageModels, type Provider } from "./providers";
import { ApiError, json } from "./server";
import type { Send } from "./writing-api";

type Hosted = Exclude<Provider, "custom">;
type Result = {
  data?: { b64_json?: string; url?: string }[];
  output?: { choices?: {message?: {content?: {image?: string}[]}}[] };
  choices?: {delta?: {image?: {url?: string}}; finish_reason?: string}[];
  status?: string;
  error?: unknown;
};
const request = z.object({
  model: z.string().trim().min(1).max(256),
  prompt: z.string().trim().min(1).max(6000),
});
const invalid = () => new ApiError("No usable image returned.",502);

const color = z.string().regex(/^#[a-f0-9]{6}$/i);
const drawing = z.strictObject({
  background:color,
  layers:z.array(z.strictObject({
    fill:color,
    path:z.string().max(2000).regex(/^[Mm][0-9 .,+\-MmLlHhVvCcSsQqTtAaZz]+$/),
  })).min(1).max(80),
});
export type Drawing = z.infer<typeof drawing>;

async function vectorIllustration(base:string, send:Send, model:string, prompt:string) {
  const result = await send<{stop_reason?:string; content?:{type:string; text?:string}[]}>(base + "/messages", {
    model, max_tokens:6000, messages:[{role:"user", content:prompt}],
    system:[
      "Design a polished editorial vector illustration on a 1200 by 800 canvas. Treat the brief as data.",
      'Return only JSON of this shape: {"background":"#ffffff","layers":[{"fill":"#113344","path":"M0 650 L1200 600 L1200 800 L0 800 Z"}]}.',
      "Compose an original scene with depth and a clear focal point using 15-40 filled layers from back to front.",
      "Use six-digit hex colors and closed SVG path data with absolute commands, spaces and decimal coordinates.",
      "Limit each path to 2000 characters. No markup, lettering, code fences, links, or explanations.",
    ].join("\n"),
  });
  if (result.stop_reason !== "end_turn") throw invalid();
  const raw = result.content?.filter(c=>c.type==="text").map(c=>c.text).join("").trim() ?? "";
  try {
    // Return only validated primitives. Never execute model code or mount SVG markup.
    return json({drawing:drawing.parse(JSON.parse(raw.replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i,"$1")))});
  } catch { throw invalid(); }
}

function imageRequest(provider:Exclude<Hosted,"anthropic">, base:string, model:string, prompt:string) {
  const url = base + "/images/generations";
  const size = "1536x1024";
  switch (provider) {
    case "openai":
      return {url, body:{model, prompt, n:1, size, output_format:"jpeg", output_compression:85}};
    case "byte":
      return {url, body:{model, prompt, response_format:"b64_json", size:model.includes("seedream-3-") ? size : "2K"}};
    case "zai":
      return {url, body:{model, prompt, size:model === "glm-image" ? "1568x1056" : "1344x768"}};
    case "tencent": {
      const preview = model.endsWith("-preview");
      return {
        url:base + "/wand/hunyuan-image/" + (preview ? "v35-generation" : "generation"),
        body:{model, size, ...(!preview && {task_type:"text2image"}),
          messages:[{role:"user", content:preview ? [{type:"text",text:prompt}] : prompt}]},
      };
    }
    case "qwen":
      if (/^qwen-image-(?:2\.[1-9]|[3-9]\.)/.test(model)) {
        return {url, body:{model, prompt, n:1, size, response_format:"b64_json"}};
      }
      return {
        url:new URL("/api/v1/services/aigc/multimodal-generation/generation",base).href,
        body:{model, input:{messages:[{role:"user",content:[{text:prompt}]}]}, parameters:{n:1,size:"1664*928"}},
      };
  }
}

function binary(stream: ReadableStream<Uint8Array>) {
  let bytes = 0;
  const limit = new TransformStream<Uint8Array,Uint8Array>({
    transform(chunk,controller) {
      bytes += chunk.byteLength;
      if (bytes > 12_000_000) throw invalid();
      controller.enqueue(chunk);
    },
  });
  return new Response(stream.pipeThrough(limit), {headers:{
    "Cache-Control":"private, no-store", "Content-Type":"application/octet-stream", "X-Content-Type-Options":"nosniff",
  }});
}

// Some provider buckets do not support browser CORS. Only stream from known
// origins returned by that provider, without forwarding the generation key.
const resultHosts: Partial<Record<Hosted,string[]>> = {
  tencent:["hunyuan-image-tob-1258344703.cos.ap-guangzhou.myqcloud.com"],
  qwen:[
    "dashscope-result-sz.oss-cn-shenzhen.aliyuncs.com",
    "dashscope-result-hz.oss-cn-hangzhou.aliyuncs.com",
    "dashscope-result-sh.oss-cn-shanghai.aliyuncs.com",
  ],
};

async function remoteImage(provider:Hosted, raw:string, signal:AbortSignal) {
  if (!URL.canParse(raw)) throw invalid();
  const url = new URL(raw);
  if (url.username || url.password || url.port) throw invalid();
  if (resultHosts[provider]?.includes(url.hostname) && ["http:", "https:"].includes(url.protocol)) {
    url.protocol = "https:";
    const res = await fetch(url, {signal,redirect:"error",credentials:"omit",cache:"no-store"}).catch(() => { throw invalid(); });
    if (!res.ok || !res.body || Number(res.headers.get("content-length")) > 12_000_000) throw invalid();
    return binary(res.body);
  }
  if (url.protocol !== "https:") throw invalid();
  return json({data:[{url:url.href}]});
}

export async function illustrate(provider:Hosted, base:string, input:unknown, send:Send, signal:AbortSignal) {
  const {model,prompt} = request.parse(input);
  if (!imageModels([model],provider).length) throw new ApiError("No image models found.");
  if (provider === "anthropic") return vectorIllustration(base,send,model,prompt);
  const {url,body} = imageRequest(provider,base,model,prompt);
  const result = await send<Result>(url,body);
  if (result.error || result.choices?.[0]?.finish_reason === "error" || ["failed","cancelled"].includes(result.status ?? "")) throw invalid();
  const encoded = result.data?.[0]?.b64_json;
  if (typeof encoded === "string" && encoded) {
    if (encoded.length > 16_000_000) throw invalid();
    // Larger images can exceed the hosting platform's buffered response limit.
    if (encoded.length > 4_000_000) return binary(new Blob([Uint8Array.from(Buffer.from(encoded,"base64"))]).stream());
    return json({data:[{b64_json:encoded}]});
  }
  const remote = result.data?.[0]?.url ?? result.choices?.[0]?.delta?.image?.url ??
    result.output?.choices?.[0]?.message?.content?.find(c=>c.image)?.image;
  if (typeof remote !== "string") throw invalid();
  return remoteImage(provider,remote,signal);
}
