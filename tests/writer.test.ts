import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { POST } from "../app/api/[action]/route";
import { defaultWriter, hostedProviders, parseArticle, providerBase, resolveModel, type Brief, type WriterSettings } from "../lib/providers";
import { defaults, normalize } from "../lib/settings";
import { newDraft, type Draft } from "../lib/types";
import { manual, runWorkflow } from "../lib/workflow";
import { fetchModels, polishSelection, writeArticle } from "../lib/writing-client";

const original = globalThis.fetch;
let calls: { url: string; headers: Headers; body: Record<string, unknown>; request: RequestInit }[];
let replies: object[];
beforeEach(() => {
  calls = [];
  replies = [];
  globalThis.fetch = async (url, request = {}) => {
    calls.push({ url: String(url), headers: new Headers(request.headers), body: JSON.parse(String(request.body || "{}")), request });
    const reply = replies.shift();
    if (!reply) throw new Error("Unexpected fetch");
    return reply instanceof Response ? reply : Response.json(reply);
  };
});
afterEach(() => { globalThis.fetch = original; });

const brief: Brief = { language: "zh", model: "example", prompt: "写一篇游记" };
const text = "# 海边的清晨\n\n## 出发\n\n清晨，潮水漫过了沙滩。";
const chat = { choices: [{ finish_reason: "stop", message: { content: text } }] };
function route(provider: keyof WriterSettings["accounts"], action = "models", base = defaultWriter.accounts[provider].base, key = "Bearer write-key") {
  return POST(new Request("https://example.test/api/" + action, {
    method: "POST", headers: { authorization: key, "Content-Type": "application/json" },
    body: JSON.stringify({ provider, base, ...brief }),
  }), { params: Promise.resolve({ action }) });
}

test("OpenAI lists candidates and extracts only completed Responses output text", async () => {
  replies.push({ data: [{ id:"demo" },{ id:"demo" },{ id:"text-embedding-3" },{ id:"gpt-image-1" }] },
    { status:"completed", output:[{ type:"reasoning" },{ content:[{ type:"output_text", text }] }] },
    { status:"incomplete", output:[{ content:[{ type:"output_text", text }] }] });
  const response = await route("openai");
  assert.equal(response.headers.get("cache-control"),"private, no-store");
  assert.deepEqual(await response.json(), { models:["demo"] });
  assert.deepEqual(await (await route("openai","generate")).json(), { text });
  assert.equal((await route("openai","generate")).status,502);
  assert.equal(calls[0].url,"https://api.openai.com/v1/models");
  assert.equal(calls[1].url,"https://api.openai.com/v1/responses");
  assert.equal(calls[1].headers.get("authorization"), "Bearer write-key");
  assert.equal(calls[1].body.store, false);
  assert.equal(calls[1].body.input,brief.prompt);
});

test("assistant title requests reach the writing provider with the Chinese headline instructions", async () => {
  replies.push({status:"completed",output:[{content:[{type:"output_text",text:"沿着海岸去旅行"}]}]});
  const res = await POST(new Request("https://example.test/api/generate", {
    method:"POST", headers:{ authorization:"Bearer write-key", "Content-Type":"application/json" },
    body:JSON.stringify({provider:"openai",base:defaultWriter.accounts.openai.base,...brief,assist:"titles"}),
  }), {params:Promise.resolve({action:"generate"})});
  assert.deepEqual(await res.json(),{text:"沿着海岸去旅行"});
  assert.match(String(calls[0].body.instructions),/five distinct.*Simplified Chinese/);
  assert.equal(calls[0].body.input,brief.prompt);
});

test("Claude uses its own auth, cursor pagination and Messages body", async () => {
  replies.push({ data:[{id:"a"}], has_more:true, last_id:"a" }, { data:[{id:"b"}] },
    { content:[{type:"text",text}], stop_reason:"end_turn" });
  assert.deepEqual(await (await route("anthropic")).json(), {models:["a","b"]});
  assert.match(calls[1].url,/after_id=a/);
  assert.deepEqual(await (await route("anthropic","generate")).json(), {text});
  assert.equal(calls[2].url,"https://api.anthropic.com/v1/messages");
  assert.deepEqual(calls[2].body.messages,[{role:"user",content:brief.prompt}]);
  for (const { headers } of calls) {
    assert.equal(headers.get("x-api-key"),"write-key");
    assert.ok(headers.get("anthropic-version"));
    assert.ok(!headers.has("authorization"));
  }
});

test("DashScope pages through text generation models and uses the selected workspace", async () => {
  const host = "https://my-workspace.cn-beijing.maas.aliyuncs.com";
  replies.push({output:{models:[{model:"a",capabilities:["TG"]}],total:2}},
    {output:{models:[{model:"b",capabilities:["EM"]}],total:2}},chat);
  assert.deepEqual(await (await route("qwen","models",host)).json(), {models:["a"]});
  assert.ok(calls[1].url.startsWith(host + "/api/v1/models?page_no=2"));
  assert.deepEqual(await (await route("qwen","generate",host)).json(), {text});
  assert.equal(calls[2].url,host + "/compatible-mode/v1/chat/completions");
  assert.equal(calls[2].body.model, brief.model);
});

test("Tencent TokenHub excludes offline models and rejects truncated output", async () => {
  replies.push({data:[{id:"a",status:"offline"},{id:"b",status:"online"}]},chat,
    {choices:[{finish_reason:"length",message:{content:text}}]});
  assert.deepEqual(await (await route("tencent")).json(), {models:["b"]});
  assert.deepEqual(await (await route("tencent","generate")).json(), {text});
  assert.equal(calls[1].url,"https://tokenhub.tencentmaas.com/v1/chat/completions");
  assert.equal((await route("tencent","generate")).status,502);
});

test("ByteDance and Z.AI send selected text models to the correct region and exclude visual models", async () => {
  const ids = ["doubao-seed-2-1-pro","glm-4.7"];
  for (const [provider,base] of [
    ["byte","https://ark.cn-beijing.volces.com/api/v3"],
    ["zai","https://open.bigmodel.cn/api/paas/v4"],
    ["zai","https://api.z.ai/api/paas/v4"],
  ] as const) {
    const id = ids[provider === "byte" ? 0 : 1];
    replies.push({data:[{id},{id:"paint",domain:"ImageGeneration"},{id:"doubao-seedream-4-5"},{id:"glm-image"},{id:"cogview-4"}]},chat);
    assert.deepEqual(await (await route(provider,"models",base)).json(),{models:[id]});
    assert.deepEqual(await (await route(provider,"generate",base)).json(),{text});
    assert.equal(calls.at(-2)?.url,base+"/models");
    assert.equal(calls.at(-1)?.url,base+"/chat/completions");
    assert.equal(calls.at(-1)?.headers.get("authorization"),"Bearer write-key");
  }
  assert.equal((await route("zai","models","https://open.bigmodel.cn.other.test")).status,400);
});

test("only a missing catalog offers presets, never provider authorization or rate errors",async()=>{
  replies.push(new Response(null,{status:404}),new Response(null,{status:401}),new Response(null,{status:429}));
  const result = await (await route("zai")).json();
  assert.ok(result.preset && result.models.includes("glm-4.7"));
  assert.equal((await route("zai")).status,502);
  assert.equal((await route("zai")).status,502);
});

test("editing instructions reach every official provider without the full-article prompt", async () => {
  const payload = { ...brief, polish:"concise", direction:"保留数字", prompt:"这次有五次机会。" };
  for (const provider of hostedProviders) {
    replies.push({ ...chat, output:[{content:[{type:"output_text",text}]}], content:[{type:"text",text}], stop_reason:"end_turn" });
    const req = new Request("https://example.test/api/generate", {
      method:"POST", headers:{authorization:"Bearer test","Content-Type":"application/json"},
      body:JSON.stringify({...payload,provider,base:defaultWriter.accounts[provider].base}),
    });
    assert.equal((await POST(req,{params:Promise.resolve({action:"generate"})})).status,200);
    const sent = JSON.stringify(calls.at(-1)!.body);
    assert.match(sent,/保留数字/);
    assert.match(sent,/concise/);
    assert.doesNotMatch(sent,/publication-ready/);
  }
});

test("private editing keeps original boundary whitespace and rejects new remote images", async () => {
  const writer = structuredClone(defaultWriter);
  writer.provider = "custom";
  writer.accounts.custom.base = "https://example.test/v1";
  const edit = {...brief,prompt:"  一小段文字。\n",polish:"friendly" as const};
  const signal = new AbortController().signal;
  replies.push({choices:[{message:{content:"一段话。"}}]},{choices:[{message:{content:"![new](https://example.test/image.jpg)"}}]});
  assert.equal(await polishSelection(writer,edit,signal),"  一段话。\n");
  assert.equal(calls[0].url,"https://example.test/v1/chat/completions");
  assert.match(JSON.stringify(calls[0].body),/conversational/);
  await assert.rejects(polishSelection(writer,edit,signal),/image link/);
});

test("server never proxies arbitrary URLs or exposes upstream errors", async () => {
  assert.equal((await route("custom","models","http://localhost:5000/v1")).status,400);
  assert.equal((await route("qwen","generate","https://dashscope.aliyuncs.com.example.org")).status,400);
  assert.equal((await route("tencent","models","https://example.org")).status,400);
  assert.equal((await route("openai","models","","")).status,401);
  assert.equal(calls.length,0);
  replies.push(new Response("sensitive information",{status:429}));
  const response = await route("openai","models","https://example.org");
  assert.equal(calls[0].url,"https://api.openai.com/v1/models");
  assert.equal(calls[0].request.redirect,"error");
  assert.doesNotMatch(await response.text(),/sensitive|write-key/);
});

test("automatic model follows the first available result and a missing selection never silently changes", () => {
  assert.equal(resolveModel([], ""), "");
  assert.equal(resolveModel(["current","previous"], ""), "current");
  assert.equal(resolveModel(["current","previous"], "previous"), "previous");
  assert.equal(resolveModel(["current"], "previous"), "");
});

test("private model lists accept IDs and objects, filter unsuitable entries and report discovery errors", async () => {
  const writer = structuredClone(defaultWriter);
  writer.provider = "custom";
  writer.accounts.custom.base = "http://localhost:8888/v1";
  const signal = new AbortController().signal;
  replies.push({models:["a","a","",null,"example-embedding-1",{name:"b"},{id:"c",status:"offline"},{model:"d"}]},
    { data:[{id:"a"}, "a", {id:"b"}] }, { unexpected:true }, new Response(null,{status:404}));
  assert.deepEqual(await fetchModels(writer,signal),["a","b","d"]);
  assert.deepEqual(await fetchModels(writer,signal),["a","b"]);
  await assert.rejects(fetchModels(writer,signal),/Cannot load models/);
  await assert.rejects(fetchModels(writer,signal),/Cannot load models/);
});

test("browser-only compatible endpoint supports keyless localhost and model discovery", async () => {
  const writer = structuredClone(defaultWriter);
  writer.provider = "custom";
  writer.accounts.custom.base = "http://localhost:8888/v1/";
  const signal = new AbortController().signal;
  replies.push({data:[{id:"private"}]}, chat);
  assert.deepEqual(await fetchModels(writer,signal),["private"]);
  assert.equal((await writeArticle(writer,brief,signal)).title,"海边的清晨");
  assert.equal(calls[0].url,"http://localhost:8888/v1/models");
  assert.equal(calls[1].url,"http://localhost:8888/v1/chat/completions");
  assert.equal(calls[1].request.credentials,"omit");
  assert.ok(!calls[1].headers.has("authorization"));
  assert.throws(() => providerBase("custom","https://key@example.test/v1"));
  assert.throws(() => providerBase("custom","http://private.example.test/v1"));
  assert.throws(() => parseArticle("only a body","en"));
  assert.match(parseArticle(text,"zh").markdown,/本文由 AI 辅助生成。/);
});

function setup() {
  const writer = structuredClone(defaultWriter);
  writer.accounts.openai.key = "write-key";
  const settings = normalize({ ...defaults, writer, apiKey:"check-key", appId:"wxTest", appSecret:"secret", allowPublish:true, coverId:"cover" });
  const saved: Draft[] = [];
  const control = new AbortController();
  const opts = {
    start:"write" as const, article:newDraft(), brief, settings, automation:{enabled:true,maxAI:65},
    signal:control.signal, progress:() => {}, checkpoint:async (d: Draft) => { saved.push(d); },
  };
  return { opts, saved, control };
}
const result = { ratios:[.1,.65,.25],segments:[] };
const draft = { mediaId:"media" };
const publication = { publishId:"id" };

test("old settings migrate with automation disabled and generation alone only writes locally", async () => {
  const { opts, saved } = setup();
  const { writer: _, ...legacy } = opts.settings;
  assert.deepEqual(normalize(legacy as typeof opts.settings).writer,defaultWriter);
  assert.equal(manual.enabled,false);
  replies.push({text});
  await runWorkflow({...opts,automation:manual});
  assert.equal(calls.length,1);
  assert.equal(saved[0].title,"海边的清晨");
  assert.equal(saved[0].report,undefined);
});

test("automatic run uses service-specific keys, checkpoints each step and reads status", async () => {
  const { opts,saved } = setup();
  replies.push({text}, result, draft, publication, {status:0});
  await runWorkflow(opts);
  assert.deepEqual(calls.map(c=>c.url),["/api/generate","/api/check","/api/draft","/api/publish","/api/status"]);
  assert.deepEqual(calls.map(c=>c.headers.get("authorization")),["Bearer write-key","Bearer check-key",...Array(3).fill("Basic " + btoa("wxTest:secret"))]);
  assert.deepEqual(calls[3].body,{mediaId:"media",allowPublish:true,confirm:true});
  assert.equal(saved.length,5);
  assert.deepEqual(saved[1].report,result);
  assert.equal(saved[2].delivery?.mediaId,"media");
  assert.equal(saved[3].delivery?.publishId,"id");
  assert.equal(saved[4].delivery?.status,0);
});

test("missing prerequisites block automatic generation before any paid step", async () => {
  const { opts } = setup();
  for (const patch of [{allowPublish:false},{apiKey:""},{coverId:""},{appSecret:""}]) {
    await assert.rejects(runWorkflow({...opts,settings:{...opts.settings,...patch}}));
  }
  assert.equal(calls.length,0);
});

test("bad generation, detection failure and a high AI percentage cannot reach WeChat", async () => {
  for (const report of [{ratios:[0,0,0]}, {ratios:[1,2]}, {ratios:[.1,.9,0],segments:[]}, new Response(null,{status:502})]) {
    const { opts } = setup();
    replies.push({text},report);
    await assert.rejects(runWorkflow(opts));
  }
  replies.push({text:text+"\n\n![image](https://example.org/test.jpg)"});
  await assert.rejects(runWorkflow(setup().opts),/image link/);
  assert.ok(calls.every(c => c.url === "/api/generate" || c.url === "/api/check"));
});

test("local write failure, cancellation or an ambiguous publish error stops the pipeline", async () => {
  const { opts, control } = setup();
  replies.push({text});
  await assert.rejects(runWorkflow({...opts,checkpoint:async()=>{throw Error("quota");}}),/quota/);
  assert.equal(calls.length,1);
  replies.push({text},result,draft);
  await assert.rejects(runWorkflow({...opts,checkpoint:async d=>{ if(d.delivery) control.abort(); }}),/abort/i);
  assert.equal(calls.at(-1)?.url,"/api/draft");
  replies.push({text},result,draft,new Response(null,{status:504}));
  await assert.rejects(runWorkflow(setup().opts));
  assert.equal(calls.filter(c=>c.url === "/api/publish").length,1);
  assert.equal(calls.at(-1)?.url,"/api/publish");
});
