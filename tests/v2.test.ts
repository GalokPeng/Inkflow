import assert from "node:assert/strict";
import { test } from "node:test";
import { libraryBackup, restoreBackup } from "../lib/article-file";
import { pushToDrafts } from "../lib/browser";
import { palette } from "../lib/design";
import { flaggedLines } from "../lib/highlights";
import { renderArticle } from "../lib/markdown";
import { exceedsSize, inspectArticle, sizeError } from "../lib/preflight";
import { changeDraft, remember } from "../lib/revisions";
import { defaults, normalize, switchAccount } from "../lib/settings";
import { newDraft, sampleImage, type Draft, type Report } from "../lib/types";
import { titleSuggestions } from "../lib/writing-client";

const report: Report = { ratios:[0.2,0.7,0.1], segments:[] };
const delivery = {appId:"wxA",mediaId:"first",publishId:"submitted",status:0,sentAt:5678};

test("editing archives the previous delivery, formatting retains the report and text changes clear it", () => {
  const draft = { ...newDraft(true), delivery, report };
  const formatted = changeDraft(draft,{theme:"Ocean"});
  assert.equal(formatted.delivery,undefined);
  assert.deepEqual(formatted.deliveries,[{...delivery,title:draft.title}]);
  assert.equal(formatted.report,report);
  const edited = changeDraft(formatted,{markdown:"New body"});
  assert.equal(edited.report,undefined);
  assert.deepEqual(edited.deliveries,formatted.deliveries);
  const other = changeDraft(draft,{delivery:{...delivery,appId:"wxB"}});
  assert.equal(other.deliveries?.[0].appId,"wxA");
  assert.equal(changeDraft(draft,{delivery:{...delivery,status:1}}).deliveries,undefined);
});

test("versions are bounded, omit assets and preserve edits made before restoring", () => {
  let d:Draft = newDraft(true);
  for (let i=0;i<35;i++) d = changeDraft(d,{title:String(i)},true);
  assert.equal(d.versions?.length,30);
  const prior = d.versions!.at(-1)!;
  assert.equal(prior.title,"4");
  assert.ok(!("assets" in prior));
  d = changeDraft(d,prior,true);
  assert.equal(d.title,"4");
  assert.equal(d.versions?.[0].title,"34");
  assert.equal(d.assets[sampleImage],"/"+sampleImage);
  const saved = {...d,versions:remember(d)};
  assert.equal(remember(saved),saved.versions);
});

test("bulk files import new copies with formatting and only referenced assets", () => {
  const original = { ...newDraft(true,true), layout:{accent:"#cc1122"}, folder:"随笔",tags:["湖"],
    report,delivery,apiKey:"do-not-export",versions:remember(newDraft(true)) };
  original.assets["other.jpg"]="data:image/jpeg;base64,YQ==";
  const backup = libraryBackup([original,newDraft()]);
  assert.doesNotMatch(backup,/other\.jpg|do-not-export|versions|report|submitted/);
  const data = JSON.parse(backup);
  Object.assign(data.articles[0],{id:original.id,apiKey:"untrusted",deletedAt:1,report,delivery});
  const copies = restoreBackup(JSON.stringify(data));
  assert.equal(copies.length,2);
  const [copy] = copies;
  assert.notEqual(copy.id,original.id);
  for (const key of ["apiKey","deletedAt","delivery","report"]) assert.ok(!(key in copy));
  assert.equal(copy.folder,original.folder);
  assert.deepEqual(copy.tags,original.tags);
  assert.deepEqual(copy.layout,original.layout);
  assert.deepEqual(Object.keys(copy.assets),[sampleImage]);
  data.articles[1].layout={accent:"red;position:fixed"};
  assert.throws(()=>restoreBackup(JSON.stringify(data)),/valid Inkflow/);
});

test("an oversized rendered article stops before any file read or WeChat request",async t=>{
  const network = t.mock.method(globalThis,"fetch",async()=>{throw new Error("Unexpected call");});
  const d = { ...newDraft(true),markdown:"![lake](misty-lake.jpg)\n\n"+"Short paragraph.\n\n".repeat(420) };
  assert.ok(d.markdown.length<20000);
  assert.ok(inspectArticle(d).errors.includes(sizeError));
  await assert.rejects(pushToDrafts(d,defaults,()=>{}),/Formatted HTML/);
  assert.equal(network.mock.callCount(),0);
  assert.equal(exceedsSize("🌲".repeat(19999)),false);
  assert.equal(exceedsSize("🌲".repeat(20000)),true);
});

test("long uploaded image URLs cannot trigger an unnecessary permanent cover upload", async t=>{
  const kinds:string[] = [];
  t.mock.method(globalThis,"fetch",async(url:string,init:RequestInit)=>{
    if (url==="/"+sampleImage) return new Response("data",{headers:{"Content-Type":"image/jpeg"}});
    assert.equal(url,"/api/image");
    kinds.push(String((init.body as FormData).get("kind")));
    return Response.json({url:"https://mmbiz.qpic.cn/"+"i".repeat(800)});
  });
  const d = {...newDraft(true),markdown:"![湖](misty-lake.jpg)\n\n".repeat(22)};
  assert.deepEqual(inspectArticle(d).errors,[]);
  await assert.rejects(pushToDrafts(d,defaults,()=>{}),/Formatted HTML/);
  assert.deepEqual(kinds,["body"]);
});

test("preflight excludes embedded bytes and rejects missing image sources",()=>{
  const d=newDraft(true);
  d.assets[sampleImage]="data:image/jpeg;base64,"+"a".repeat(28000);
  assert.deepEqual(inspectArticle(d).errors,[]);
  assert.match(inspectArticle({...d,assets:{}}).errors.join(" "),/images are missing/);
});

test("Zhuque matches rendered text in order and highlights the correct Markdown lines",()=>{
  const article = renderArticle("**重复**段落\n\n重复段落\n\n## **章节**\n\n多行\n文字","Jade");
  assert.deepEqual(article.headings,[{text:"章节",depth:2,line:5}]);
  const lines=flaggedLines(article,{...report,segments:[
    {text:"重复段落",label:0},{text:"重复段落",label:1},{text:"no match",label:1},{text:"多行\n文字",label:2}
  ]});
  assert.deepEqual([...lines],[[3,1],[7,2],[8,2]]);
});

test("headline choices remove numbering, duplicates and long entries and stop at five",()=>{
  const text=["1. “First”","- First","x".repeat(65),"2、标题","• Third"," Fourth ","Fifth","Sixth"].join("\n");
  assert.deepEqual(titleSuggestions(text),["First","标题","Third","Fourth","Fifth"]);
});

test("each account keeps its own credentials, cover and permission across switches",()=>{
  const first = {...defaults,appId:"one",appSecret:"one-key",allowPublish:true,coverId:"one-cover",accountName:"One"};
  const added = {...first,...switchAccount(first,-1)};
  assert.equal(added.allowPublish,false);
  assert.equal(added.appSecret,"");
  assert.equal(added.coverId,"");
  const second = {...added,appId:"two",appSecret:"two-key"};
  const active = normalize({...second,...switchAccount(second,0)});
  assert.equal(active.coverId,"one-cover");
  assert.equal(active.appSecret,"one-key");
  assert.equal(active.allowPublish,true);
  const removed = switchAccount(active,0,true);
  assert.equal(removed.appSecret,"two-key");
  assert.equal(removed.allowPublish,false);
  assert.deepEqual(removed.extraAccounts,[]);
  assert.throws(()=>normalize({...second,appId:" one "}),/different AppID/);
});

test("a custom accent is shared by the renderer and palette and ignores invalid CSS",()=>{
  const color="#804010";
  assert.equal(palette("Jade",color).accent,color);
  assert.match(renderArticle("## Test","Jade",{},{accent:color}).html,/#804010/);
  assert.deepEqual(palette("Jade","#123456;position:fixed"),palette("Jade"));
});
