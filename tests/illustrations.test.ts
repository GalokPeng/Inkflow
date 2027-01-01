import { test } from "node:test";
import assert from "node:assert/strict";
import { POST } from "../app/api/[action]/route";
import { imageEdits, imageModel, imagePrompt } from "../lib/illustrations";
import { illustrationTargets, renderArticle } from "../lib/markdown";
import { defaults, normalize } from "../lib/settings";
import { imageModels, textModels, tencent, type Provider } from "../lib/providers";
import { newDraft } from "../lib/types";
import { runWorkflow } from "../lib/workflow";

test("image settings migrate independently of existing writing keys and custom endpoints",()=>{
  const {images:_,...legacy} = structuredClone(defaults);
  legacy.writer.accounts.openai.key="write-only";
  const settings=normalize(legacy as typeof defaults);
  assert.equal(settings.images.accounts.openai.key,"");
  settings.images.accounts.custom.base="http://example.org/v1";
  assert.throws(()=>normalize(settings),/HTTPS/);
  settings.images.accounts.custom.base="http://localhost:8989/v1/";
  settings.images.accounts.openai.key="image-only";
  const saved=normalize(settings);
  assert.equal(saved.images.accounts.custom.base,"http://localhost:8989/v1");
  assert.equal(saved.writer.accounts.openai.key,"write-only");
  assert.equal(saved.writer.accounts.custom.base,"");
});

test("existing two-provider image settings keep their selected account when adding services",()=>{
  const before = structuredClone(defaults);
  before.images.provider="custom";
  const custom={base:"https://private.example.test/v1",key:"old-image",model:"art"};
  const openai={...before.images.accounts.openai,key:"second-image"};
  const saved = normalize({...before,images:{provider:"custom",accounts:{custom,openai}}} as typeof defaults);
  assert.equal(saved.images.provider,"custom");
  assert.deepEqual(saved.images.accounts.custom,custom);
  assert.deepEqual(saved.images.accounts.openai,openai);
  assert.equal(saved.images.accounts.zai.base,"https://open.bigmodel.cn/api/paas/v4");
  assert.equal(saved.images.accounts.byte.key,"");
  saved.images.accounts.tencent.key="illustrate";
  assert.equal(saved.writer.accounts.tencent.key,"");
  assert.equal(defaults.images.accounts.tencent.key,"");
});

test("model catalogs distinguish text, OpenAI images, inactive models and private aliases",()=>{
  const rows=["example-writing","gpt-image-example",{id:"gpt-image-example"},{id:"gpt-image-old",status:"offline"}];
  assert.deepEqual(imageModels(rows),["gpt-image-example"]);
  assert.deepEqual(textModels(rows),["example-writing"]);
  assert.deepEqual(imageModels(["my-local","flux-dev"],"custom"),["flux-dev","my-local"]);
});

test("image API uses the fixed provider URL, filters the catalog and returns only image data",async t=>{
  const urls:string[]=[];
  t.mock.method(globalThis,"fetch",async (url:string,init:RequestInit)=>{
    urls.push(url);
    assert.equal(new Headers(init.headers).get("authorization"),"Bearer image-only");
    if (url.endsWith("/models")) return Response.json({data:[{id:"gpt-image-demo"},{id:"writer-model"}]});
    assert.deepEqual(JSON.parse(String(init.body)),{model:"gpt-image-demo",prompt:"Forest",n:1,size:"1536x1024",output_format:"jpeg",output_compression:85});
    return Response.json({data:[{b64_json:"abcd",url:"https://unused.example"}],other:"debug"});
  });
  function request(action:string,provider="openai"){
    return POST(new Request("http://localhost/api/"+action,{method:"POST",
      headers:{authorization:"Bearer image-only","content-type":"application/json"},
      body:JSON.stringify({provider,base:"https://ignored.example",images:true,model:"gpt-image-demo",prompt:"Forest"})}),
      {params:Promise.resolve({action})});
  }
  assert.deepEqual(await (await request("models")).json(),{models:["gpt-image-demo"]});
  const result=await request("illustrate");
  assert.equal(result.headers.get("cache-control"),"private, no-store");
  assert.deepEqual(await result.json(),{data:[{b64_json:"abcd"}]});
  assert.equal((await request("illustrate","custom")).status,400);
  assert.equal((await request("illustrate","qwen")).status,400);
  assert.deepEqual(urls,["https://api.openai.com/v1/models","https://api.openai.com/v1/images/generations"]);
});

test("custom image model lookup is direct and fails closed for a missing pinned model",async t=>{
  const images=structuredClone(defaults.images);
  images.provider="custom";
  images.accounts.custom={base:"http://127.0.0.1:8200/v1",key:"",model:"gone"};
  t.mock.method(globalThis,"fetch",async (url:string,init:RequestInit)=>{
    assert.equal(url,"http://127.0.0.1:8200/v1/models");
    assert.equal(init.credentials,"omit");
    assert.ok(!new Headers(init.headers).has("authorization"));
    return Response.json({data:[{id:"new-model"}]});
  });
  await assert.rejects(imageModel(images,new AbortController().signal),/no longer listed/);
});

test("paragraph placement respects wrapped lines, repeated text, lists, code and Markdown syntax",()=>{
  const markdown = "## 标题\n\n**晨雾**\n远山\n\n![photo](lake.jpg)\n\n- A\n- B\n\n~~~js\n1 + 2\n~~~\n\n晨雾 远山";
  const {paragraphs,after} = illustrationTargets(markdown,markdown.indexOf("雾"));
  assert.equal(after,markdown.indexOf("\n\n![photo]"));
  assert.equal(illustrationTargets(markdown,markdown.indexOf("- A")).after,markdown.indexOf("\n\n~~~js"));
  assert.deepEqual(paragraphs.map(p=>p.text),["晨雾 远山","晨雾 远山"]);
  const draft={...newDraft(),markdown,assets:{"lake.jpg":"data:image/jpeg;base64,Yg=="}};
  const {changes,assets} = imageEdits(draft,paragraphs.reverse().map(p=>({...p,src:"data:image/jpeg;base64,YQ==",alt:"An image"})));
  const result = changes.reduceRight((text,c)=>text.slice(0,c.from)+c.insert+text.slice(c.from),markdown);
  assert.equal(renderArticle(result,"Jade",assets).figures.length,3);
  assert.deepEqual(renderArticle(result,"Jade",assets).text.split("\n").filter(Boolean),renderArticle(markdown,"Jade").text.split("\n").filter(Boolean));
  assert.equal(Object.keys(assets).length,3);
  assert.equal(Object.keys(draft.assets).length,1);
  assert.equal(imagePrompt("x".repeat(9000),"").match(/x{100,}/)?.[0].length,4000);
});

test("a failed opening illustration preserves the written draft and stops before checks or publishing",async t=>{
  const settings=structuredClone(defaults);
  settings.writer.accounts.openai.key="writer";
  settings.images.accounts.openai.key="images";
  Object.assign(settings,{appId:"wxTest",appSecret:"secret",apiKey:"check",allowPublish:true,coverId:"cover"});
  const calls:string[]=[];
  const saved:string[]=[];
  t.mock.method(globalThis,"fetch",async(url:string)=>{
    calls.push(url);
    if (url==="/api/generate") return Response.json({text:"# Forest\n\nCold air."});
    if (url==="/api/models") return Response.json({models:["gpt-image-example"]});
    return Response.json({error:"Image generation failed."},{status:502});
  });
  await assert.rejects(runWorkflow({settings,article:newDraft(),illustrate:true,start:"write",
    automation:{enabled:true,maxAI:100},brief:{prompt:"Forest",model:"demo",language:"en"},
    signal:new AbortController().signal,progress:()=>{},checkpoint:async d=>{saved.push(d.title);}
  }),/Image generation failed/);
  assert.deepEqual(saved,["Forest"]);
  assert.deepEqual(calls,["/api/generate","/api/models","/api/illustrate"]);
});

function imageRequest(provider:Provider, model="", base=defaults.images.accounts[provider].base) {
  const action = model ? "illustrate" : "models";
  return POST(new Request("http://localhost/api/"+action,{method:"POST",
    headers:{authorization:"Bearer test-image","content-type":"application/json"},
    body:JSON.stringify({provider,base,images:true,model,prompt:"Forest"})}), {params:Promise.resolve({action})});
}

test("independent catalogs and generation use the correct service protocol",async t=>{
  const requests:{url:string;body:Record<string,unknown>}[]=[];
  const img = "https://images.example.org/forest.png";
  const replies:object[]=[
    {data:[{id:"doubao-seedream-4-5-251128"},{id:"doubao-seed-2-1"},{id:"doubao-seedance-1"}]},
    {data:[{b64_json:"abcd"}]},
    {output:{models:[{model:"qwen-image-3.5",capabilities:["IG"]},{model:"qwen-image-plus",capabilities:["IG"]},{model:"qwen-image-edit",capabilities:["IG"]}],total:3}},
    {data:[{b64_json:"abcd"}]},
    {output:{choices:[{message:{content:[{image:img}]}}]}},
    {data:[{id:"glm-image"},{id:"glm-5.1"}]},
    {data:[{url:img}]},
    {data:[{id:"hunyuan-chat"}]},
    {status:"succeeded",choices:[{delta:{image:{url:img}}}]},
    {choices:[{delta:{image:{url:img}}}]},
  ];
  t.mock.method(globalThis,"fetch",async (url:string,init:RequestInit)=>{
    requests.push({url,body:JSON.parse(String(init.body??"{}"))});
    assert.equal(new Headers(init.headers).get("authorization"),"Bearer test-image");
    return Response.json(replies.shift());
  });
  const image={data:[{url:img}]}, encoded={data:[{b64_json:"abcd"}]};
  assert.deepEqual(await (await imageRequest("byte")).json(),{models:["doubao-seedream-4-5-251128"]});
  assert.deepEqual(await (await imageRequest("byte","doubao-seedream-4-5-251128")).json(),encoded);
  assert.equal(requests[1].url,"https://ark.cn-beijing.volces.com/api/v3/images/generations");
  assert.equal(requests[1].body.response_format,"b64_json");
  assert.deepEqual(await (await imageRequest("qwen")).json(),{models:["qwen-image-3.5","qwen-image-plus"]});
  assert.match(requests[2].url,/capabilities=IG/);
  assert.deepEqual(await (await imageRequest("qwen","qwen-image-3.5")).json(),encoded);
  assert.match(requests[3].url,/compatible-mode\/v1\/images\/generations$/);
  assert.deepEqual(await (await imageRequest("qwen","qwen-image-plus")).json(),image);
  assert.match(requests[4].url,/multimodal-generation\/generation$/);
  assert.deepEqual(await (await imageRequest("zai")).json(),{models:["glm-image"]});
  assert.deepEqual(await (await imageRequest("zai","glm-image")).json(),image);
  assert.equal(requests[6].url,"https://open.bigmodel.cn/api/paas/v4/images/generations");
  assert.equal((await (await imageRequest("tencent")).json()).preset,true);
  assert.deepEqual(await (await imageRequest("tencent","hy-image-v3.5")).json(),image);
  assert.match(requests[8].url,/wand\/hunyuan-image\/generation$/);
  assert.equal(requests[8].body.task_type,"text2image");
  assert.deepEqual(await (await imageRequest("tencent","hy-image-v3.5-preview")).json(),image);
  assert.match(requests[9].url,/v35-generation$/);
  assert.equal((await imageRequest("tencent","hy-image-v3.5",tencent[2])).status,400);
  assert.equal((await imageRequest("byte","glm-image")).status,400);
  assert.equal(requests.length,10);
});

test("only the fixed Tencent image bucket is fetched by the server and never receives credentials",async t=>{
  const host = "hunyuan-image-tob-1258344703.cos.ap-guangzhou.myqcloud.com";
  const urls = ["http://"+host+"/pic.png","http://"+host+".example.org/pic.png"];
  let downloads=0;
  t.mock.method(globalThis,"fetch",async (url:URL|string,init:RequestInit)=>{
    if (init.method==="POST") return Response.json({choices:[{delta:{image:{url:urls.shift()}}}]});
    downloads++;
    assert.equal(String(url),"https://"+host+"/pic.png");
    assert.equal(init.redirect,"error");
    assert.equal(init.credentials,"omit");
    assert.ok(!new Headers(init.headers).has("authorization"));
    return new Response("bytes");
  });
  const result = await imageRequest("tencent","hy-image-v3.5");
  assert.equal(result.headers.get("content-type"),"application/octet-stream");
  assert.equal(await result.text(),"bytes");
  assert.equal((await imageRequest("tencent","hy-image-v3.5")).status,502);
  assert.equal(downloads,1);
});

test("Alibaba result downloads stay on approved origins and large base64 responses stream as binary",async t=>{
  const host = "dashscope-result-sz.oss-cn-shenzhen.aliyuncs.com";
  const source = "https://"+host+"/pic.png?Expires=1";
  const encoded = Buffer.alloc(3_100_000,17).toString("base64");
  const responses = [{data:[{url:source}]},{data:[{url:source}]},{data:[{b64_json:encoded}]}];
  let downloads=0;
  t.mock.method(globalThis,"fetch",async(url:string|URL,init:RequestInit)=>{
    if (init.method==="POST") return Response.json(responses.shift());
    downloads++;
    assert.equal(String(url),source);
    assert.equal(init.redirect,"error");
    assert.ok(!new Headers(init.headers).has("authorization"));
    return new Response("raw-image");
  });
  assert.equal(await (await imageRequest("qwen","qwen-image-plus")).text(),"raw-image");
  assert.deepEqual(await (await imageRequest("zai","glm-image")).json(),{data:[{url:source}]});
  assert.equal(downloads,1);
  const result=await imageRequest("byte","doubao-seedream-4-5");
  assert.equal(result.headers.get("content-type"),"application/octet-stream");
  assert.equal((await result.arrayBuffer()).byteLength,3_100_000);
});

test("Claude vector illustrations accept only bounded paths and colors", async t=>{
  const drawing = {background:"#eeeeee",layers:[{path:"M0 0 L100 0 L0 100 Z",fill:"#345678"}]};
  const replies = [drawing,{...drawing,layers:[{path:"<script>",fill:"#111111"}]}, {...drawing,background:"url(https://example.org)"}];
  t.mock.method(globalThis,"fetch",async(url:string,init:RequestInit)=>{
    assert.equal(url,"https://api.anthropic.com/v1/messages");
    assert.equal(new Headers(init.headers).get("x-api-key"),"test-image");
    assert.ok(!new Headers(init.headers).has("authorization"));
    return Response.json({stop_reason:"end_turn",content:[{type:"text",text:JSON.stringify(replies.shift())}]});
  });
  assert.deepEqual(await (await imageRequest("anthropic","claude-sonnet-4-6")).json(),{drawing});
  assert.equal((await imageRequest("anthropic","claude-sonnet-4-6")).status,502);
  assert.equal((await imageRequest("anthropic","claude-sonnet-4-6")).status,502);
});
