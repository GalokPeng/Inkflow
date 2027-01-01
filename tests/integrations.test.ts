import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { POST } from "../app/api/[action]/route";
import { renderArticle, wordCount } from "../lib/markdown";
import { newDraft, sampleText } from "../lib/types";
import { defaultGateway, defaults, normalize } from "../lib/settings";
import { articleBackup, restoreArticle } from "../lib/article-file";

const zhuque = "Bearer secret-api-key";
const wechat = "Basic " + btoa("wxTest:wechat-secret");
const originalFetch = globalThis.fetch;
const context = (action: string) => ({ params: Promise.resolve({ action }) });
let calls: { url: URL; init: RequestInit }[] = [];
let replies: object[] = [];

beforeEach(() => {
  calls = [];
  replies = [];
  globalThis.fetch = async (input, init) => {
    calls.push({ url: new URL(String(input)), init: init! });
    const body = replies.shift();
    return body ? Response.json(body) : new Response("", { status: 503 });
  };
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function request(action: string, body: object, authorization = action === "check" ? zhuque : wechat) {
  return POST(new Request("https://studio.test/api/" + action, {
    method: "POST", headers: { authorization, ...(!(body instanceof FormData) && { "content-type": "application/json" }) },
    body: body instanceof FormData ? body : JSON.stringify(body),
  }), context(action));
}

test("plain text excludes Markdown syntax, images, and link targets", () => {
  const output = renderArticle("## 中文\n\n**Hello** [test](https://example.org)\n\n![photo](local.jpg)", "Jade");
  assert.equal(output.text, "中文\nHello test");
  assert.equal(wordCount(output.text), 4);
  assert.deepEqual(output.images, ["local.jpg"]);
  assert.match(output.html, /<h2 style=/);
  assert.match(output.html, /<strong style=/);
});

test("raw HTML and unsafe protocols cannot become active in the preview", () => {
  const { html } = renderArticle('<script>alert(1)</script>\n\n![x](javascript:alert)\n\n[x](javascript:test)\n\n![a" src="b](local.png)', "Ocean");
  assert.doesNotMatch(html, /<script|href="javascript|src="javascript|src="b/);
});

test("each provider requires its own credentials, with no shared studio key", async () => {
  for (const action of ["draft", "image", "publish", "status", "check"]) {
    const missing = await request(action, {}, "");
    assert.equal(missing.status, 401);
    assert.equal(missing.headers.get("cache-control"), "private, no-store");
    assert.equal((await request(action, {}, action === "check" ? wechat : zhuque)).status, 401);
  }
  assert.equal((await request("check", { markdown: sampleText }, "Bearer a key")).status, 401);
  assert.equal((await request("draft", {}, "Basic " + btoa("wx:"))).status, 401);
  assert.equal((await request("unlock", {})).status, 404);
  assert.equal(calls.length, 0);
});

test("settings support either provider independently and catch incomplete pairs", () => {
  assert.equal(normalize({ ...defaults, apiKey:"  key  " }).apiKey, "key");
  assert.equal(normalize({ ...defaults, appId:"wxTest", appSecret:"mysecret" }).allowPublish, false);
  assert.equal(normalize({ ...defaults, gateway:"https://ai-gateway.edgeone.link/v1/" }).gateway, defaultGateway);
  assert.throws(() => normalize({ ...defaults, appId:"wxTest" }));
  assert.throws(() => normalize({ ...defaults, allowPublish:true }));
});

test("portable files preserve local images but cannot restore delivery, credentials or content checks", () => {
  const original = {
    ...newDraft(true), cover:"image.jpg", assets:{ "image.jpg":"data:image/jpeg;base64,/9j/" },
    markdown:"![cover](image.jpg)", delivery:{ mediaId:"private-id" }, apiKey:"private-key",
  };
  const serialized = articleBackup(original);
  assert.doesNotMatch(serialized, /private-id|private-key/);
  const restored = restoreArticle(serialized);
  assert.deepEqual(restored.assets, original.assets);
  assert.equal(restored.cover, original.cover);
  assert.notEqual(restored.id, original.id);
  assert.equal(restored.delivery, undefined);
  assert.throws(() => restoreArticle(serialized.replace("data:image/jpeg", "data:text/html")));
});

test("sends plain text using the official synchronous Zhuque route and preserves the three labels", async () => {
  const segment = { text: "山上的早晨", label: 2, conf: 0.6 };
  replies.push({ status: "success", labels_ratio: { 0: .6, 1: .1, 2: .3 }, segment_labels: [segment] });
  const response = await request("check", { markdown: "## 山上的早晨\n\n![湖面](image.jpg)" });
  assert.deepEqual(await response.json(), { ratios: [.6,.1,.3], segments: [segment] });
  assert.equal(calls[0].url.href, "https://ai-gateway.edgeone.link/v1/providers/zhuque-text/classify");
  assert.equal(new Headers(calls[0].init.headers).get("Authorization"), "Bearer secret-api-key");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { text: "山上的早晨", is_merge: false });
});

test("a malformed report, non-HTTPS gateway or image-only input produces no score", async () => {
  assert.equal((await request("check", { markdown: "![x](pic.png)" })).status, 400);
  replies.push({ status: "success", labels_ratio: { 0: 1 } });
  assert.equal((await request("check", { markdown: "Test" })).status, 502);
  for (const gateway of ["http://ai-gateway.edgeone.link", "evil.example", "ai-gateway.edgeone.link.other.test", "localhost", "127.0.0.1", "user@example.edgeone.link", "https://host.edgeone.link/a"]) {
    assert.equal((await request("check", { markdown: "Test", gateway })).status, 400);
  }
  assert.equal(calls.length, 1);
});

const token = { access_token: "test-token" };
const wxUrl = "https://mmbiz.qpic.cn/mmbiz_jpg/sample/0";
const draft = { title: "慢下来", digest: "", author: "陈", markdown: sampleText,
  images: { "misty-lake.jpg": wxUrl }, theme: "Jade", coverId: "cover-id" };

test("uploads covers and inline images separately with multipart media", async () => {
  replies.push(token, { media_id: "cover-id" }, token, { url: wxUrl.replace("https:", "http:") });
  const form = new FormData();
  form.set("image", new File([Uint8Array.from([255,216,255,1])], "file.jpg", {type:"image/jpeg"}));
  form.set("kind", "cover");
  assert.deepEqual(await (await request("image", form)).json(), { mediaId: "cover-id" });
  form.set("kind", "body");
  assert.deepEqual(await (await request("image", form)).json(), { url: wxUrl });
  assert.equal(calls[1].url.pathname, "/cgi-bin/material/add_material");
  assert.equal(calls[1].url.searchParams.get("type"), "image");
  assert.equal(calls[3].url.pathname, "/cgi-bin/media/uploadimg");
  assert.ok((calls[3].init.body as FormData).get("media") instanceof File);
});

test("draft uses stable token and server-rendered body without publishing", async () => {
  replies.push(token, { media_id: "draft-id" });
  assert.deepEqual(await (await request("draft", draft)).json(), { mediaId: "draft-id" });
  assert.equal(calls[0].url.href, "https://api.weixin.qq.com/cgi-bin/stable_token");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), {
    grant_type: "client_credential", appid: "wxTest", secret: "wechat-secret", force_refresh: false,
  });
  assert.equal(calls[1].url.href, "https://api.weixin.qq.com/cgi-bin/draft/add?access_token=test-token");
  const article = JSON.parse(String(calls[1].init.body)).articles[0];
  assert.equal(article.thumb_media_id, draft.coverId);
  assert.equal(article.title, draft.title);
  assert.ok(article.content.includes(wxUrl));
  assert.doesNotMatch(article.content, /misty-lake.jpg/);
  assert.equal(calls.length, 2);
});

test("WeChat receives the exact themed HTML including caption, frame and link notes", async () => {
  const layout = {width:75, caption:"note" as const, frame:"shadow" as const, references:true};
  const markdown = '![alt](misty-lake.jpg "Photography by Z")\n\n## Example\n\n[Visit](https://example.org/)';
  const data = { ...draft, theme:"Petal", layout, markdown };
  replies.push(token,{media_id:"styled"});
  assert.equal((await request("draft",data)).status,200);
  const {content} = JSON.parse(String(calls[1].init.body)).articles[0];
  assert.equal(content,renderArticle(markdown,"Petal",draft.images,layout).html);
  assert.match(content,/Photography by Z/);
  assert.match(content,/References/);
  assert.equal((await request("draft",{...data,layout:{width:800}})).status,400);
  assert.equal(calls.length,2);
});

test("invalid drafts fail before any request and upstream error messages stay private", async () => {
  for (const patch of [{ coverId: undefined }, { title: "" }, { images: {} }, { images: { "misty-lake.jpg": "https://bogus.test" } }, { markdown: "x".repeat(20001) }]) {
    assert.equal((await request("draft", { ...draft, ...patch })).status, 400);
  }
  assert.equal(calls.length, 0);
  replies.push({ errcode: 40164, errmsg: "secret details" });
  const error = await (await request("draft", draft)).text();
  assert.match(error, /allowlist/);
  assert.doesNotMatch(error, /secret/);
});

test("public release needs both local opt-in and confirmation, then status is queried separately", async () => {
  const body = { mediaId: "draft-id", allowPublish: true, confirm: true };
  assert.equal((await request("publish", { ...body, allowPublish: false })).status, 400);
  assert.equal((await request("publish", { ...body, confirm: false })).status, 400);
  assert.equal(calls.length, 0);
  const url = "https://mp.weixin.qq.com/s/example";
  replies.push(token, { publish_id: "123" }, token, { publish_status: 0, article_detail: { item: [{article_url:url}] } });
  assert.deepEqual(await (await request("publish", body)).json(), { publishId: "123" });
  assert.deepEqual(await (await request("status", { publishId: "123" })).json(), { status: 0, url });
  assert.equal(calls[1].url.pathname, "/cgi-bin/freepublish/submit");
  assert.equal(calls[3].url.pathname, "/cgi-bin/freepublish/get");
});

test("two consecutive visitors never share provider credentials or response data", async () => {
  for (const user of ["alpha", "beta"]) {
    calls.length = 0;
    replies.push({ access_token: user + "-token" }, { media_id: user + "-id" });
    const response = await request("draft", draft, "Basic " + btoa("wx" + user + ":" + user + "-secret"));
    assert.deepEqual(await response.json(), { mediaId: user + "-id" });
    const login = JSON.parse(String(calls[0].init.body));
    assert.equal(login.appid, "wx" + user);
    assert.equal(login.secret, user + "-secret");
    assert.equal(calls[1].url.searchParams.get("access_token"), user + "-token");
    assert.equal(calls[1].init.redirect, "error");
    assert.equal(calls[1].init.cache, "no-store");
  }
});
