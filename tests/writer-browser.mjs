import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = process.env.STUDIO_URL || "http://127.0.0.1:3000";
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
const page = await browser.newPage({ locale: "en-US", viewport: { width: 1280, height: 860 } });
page.setDefaultTimeout(7500);
const errors = [];
page.on("pageerror", e => errors.push(e.message));
const dialog = page.locator("dialog");
const button = name => page.getByRole("button", { name, exact: true });
const click = name => button(name).click();
const field = name => dialog.getByLabel(name, { exact: true });
const auto = dialog.getByRole("switch");
const actions = [];
let version = 1;
let modelOverride;
const catalogs = [];
let articles = 0;
let holdCheck;
const keys = { byte:"byte-test", zai:"zai-test", openai: "openai_test", anthropic: "claude_test", custom: "private_test", qwen: "qwen_test", tencent: "tencent_test", zhuque: "detector_test" };
const appId = "wxEditor", secret = "wechat_test";
const basic = "Basic " + btoa(appId + ":" + secret);
const text = "# A new day\n\n## First paragraph\n\nA new beginning.";

await page.route("**/api/*", async route => {
  const req = route.request();
  const data = req.postDataJSON();
  const action = req.url().split("/").pop();
  const writer = action === "models" || action === "generate";
  const auth = writer ? "Bearer " + keys[data.provider] : action === "check" ? "Bearer " + keys.zhuque : basic;
  assert.equal(await req.headerValue("authorization"), auth);
  for (const key of [...Object.values(keys), secret]) assert.ok(!req.postData().includes(key));
  const reply = json => route.fulfill({ json });
  if (action === "models") {
    catalogs.push(data.provider);
    if (modelOverride === "error") return route.fulfill({status:502,json:{error:"Check the writing API key."}});
    return reply({ models: modelOverride ?? [data.provider + "-model", data.provider + "-" + version] });
  }
  actions.push(action);
  if (action === "generate") {
    assert.equal(data.model, "openai-model");
    assert.equal(data.language, "en");
    return reply({ text: text.replace("day", "day " + ++articles) });
  }
  if (action === "check") {
    assert.match(data.markdown, /generated with AI assistance/);
    if (holdCheck) await holdCheck;
    return reply({ ratios: [.3, .5, .2], segments: [] });
  }
  if (action === "draft" && data.coverId === "cover") return reply({ mediaId: "draft" });
  if (action === "publish" && data.confirm && data.mediaId === "draft") return reply({ publishId: "submitted" });
  if (action === "status" && data.publishId === "submitted") return reply({ status: 0, url: "https://mp.weixin.qq.com/s/abc" });
  return route.fulfill({ status: 400, json: { error: "Unexpected request" } });
});
const privateCalls = [];
await page.route("https://private.example.test/**", async route => {
  const req = route.request();
  const path = new URL(req.url()).pathname;
  privateCalls.push(path);
  assert.equal(await req.headerValue("authorization"), "Bearer " + keys.custom);
  const headers = { "Access-Control-Allow-Origin": "*" };
  if (path.endsWith("/models")) return route.fulfill({ headers, json: { data: [{ id: "private-model" }] } });
  assert.equal(req.postDataJSON().model, "private-model");
  return route.fulfill({ headers, json: { choices: [{ message: { content: text } }] } });
});
const open = async () => { await click("AI Assistant"); await auto.waitFor(); assert.equal(await auto.isChecked(), false); };
const close = async () => { await click("Close"); await dialog.waitFor({ state: "detached" }); };
const brief = field("Article brief");
const screenshot = async name => {
  if (process.env.STUDIO_SCREENSHOTS) await page.screenshot({path: ".test-output/" + name + ".png"});
};
try {
  await page.clock.install();
  await page.goto(base);
  await click("Skip guide");
  await page.locator(".cm-content").waitFor();
  await open();
  assert.equal(await dialog.evaluate(el=>el.matches(":modal")),false);
  assert.equal(await button("AI Assistant").getAttribute("aria-expanded"),"true");
  await brief.fill("A morning by the lake");
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.insertText("Still editing.");
  assert.match(await page.locator(".article").innerText(),/Still editing/);
  assert.equal(await brief.inputValue(),"A morning by the lake");
  await page.keyboard.press("ControlOrMeta+z");
  await screenshot("assistant-dock");
  await click("Open settings");
  const defaultModel = field("Default model");
  const waitModel = (id, picker = defaultModel) => picker.locator('option[value="' + id + '"]').waitFor({state:"attached"});
  assert.ok(await defaultModel.isDisabled());
  assert.equal(await dialog.locator(".models input").count(), 0);
  await field("Writing API key").fill("partial");
  await field("Writing API key").fill(keys.openai);
  await waitModel("openai-model");
  assert.deepEqual(catalogs, ["openai"]);
  assert.equal(await defaultModel.inputValue(), "");
  await defaultModel.selectOption("openai-1");
  version = 2;
  await page.clock.fastForward(60000);
  await waitModel("openai-2");
  assert.equal(await defaultModel.inputValue(), "openai-1");
  await dialog.getByText("This model is no longer listed. Choose another model.").waitFor();
  await defaultModel.selectOption("openai-model");
  version = 3;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await waitModel("openai-3");
  assert.equal(await defaultModel.inputValue(), "openai-model");
  await screenshot("settings-models");
  modelOverride = [];
  await click("Refresh models");
  await dialog.getByText("No writing models found.").waitFor();
  assert.ok(await defaultModel.isDisabled());
  modelOverride = "error";
  await click("Refresh models");
  await dialog.getByText("Check the writing API key.").waitFor();
  assert.equal(await dialog.locator(".models input").count(), 0);
  modelOverride = undefined;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await waitModel("openai-model");
  assert.equal(await defaultModel.inputValue(), "openai-model");
  for (const id of ["byte", "anthropic", "qwen", "zai", "tencent"]) {
    await field("Provider").selectOption(id);
    assert.ok(await defaultModel.isDisabled());
    assert.equal(await defaultModel.locator('option[value="openai-model"]').count(),0);
    await field("Writing API key").fill(keys[id]);
    await waitModel(id + "-model");
    await defaultModel.selectOption(id + "-model");
  }
  await field("Endpoint").selectOption({index:1});
  assert.equal(await field("Writing API key").inputValue(),"");
  assert.ok(await defaultModel.isDisabled());
  await field("Provider").selectOption("custom");
  await field("API base URL").fill("https://private.example.test/v1");
  await field("Writing API key").fill(keys.custom);
  await waitModel("private-model");
  assert.equal(await defaultModel.inputValue(),"");
  await field("Provider").selectOption("openai");
  assert.equal(await field("Writing API key").inputValue(), keys.openai);
  await waitModel("openai-model");
  assert.equal(await defaultModel.inputValue(),"openai-model");
  console.log("Passed automatic discovery in Settings for all providers, polling, key changes, empty lists and error recovery.");
  await click("Zhuque");
  await field("Zhuque API key").fill(keys.zhuque);
  await click("WeChat Official API");
  await field("WeChat AppID").fill(appId);
  await field("WeChat AppSecret").fill(secret);
  await field("Default cover media ID").fill("cover");
  await field("Allow publishing after confirmation").check();
  await click("Save settings");
  await dialog.getByText(/OpenAI · openai-model/).waitFor();
  assert.equal(await dialog.locator(".models, .settings-form").count(),0);
  assert.equal(await brief.inputValue(), "A morning by the lake");
  modelOverride = ["replacement"];
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await dialog.getByText("This model is no longer listed. Choose another model.").waitFor();
  assert.ok(await button("Generate article").isDisabled());
  modelOverride = undefined;
  version++;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await dialog.getByText(/OpenAI · openai-model/).waitFor();
  await screenshot("writer");
  await click("Generate article");
  await button("Run Zhuque check").waitFor();
  assert.deepEqual(actions, ["generate"]);
  await click("Run Zhuque check");
  await button("Send to WeChat drafts").waitFor();
  assert.deepEqual(actions, ["generate", "check"]);
  await click("Send to WeChat drafts");
  await button("Confirm public release").waitFor();
  assert.deepEqual(actions, ["generate", "check", "draft"]);
  await click("Confirm public release");
  await dialog.getByText("Published", {exact: true}).waitFor();
  await close();
  await page.reload();
  await page.locator(".cm-content").waitFor();
  assert.equal(await page.locator(".article-title").inputValue(), "A new day 1");
  await page.getByRole("complementary", {name:"My drafts"}).waitFor();
  assert.equal(await page.locator(".select-draft").count(), 2);
  assert.match(await page.locator(".select-draft[aria-current]").innerText(), /A new day 1/);
  console.log("Passed per-provider keys, catalog refresh and guided steps with local article recovery.");
  actions.length = 0;
  await open();
  await brief.fill("Draft two");
  await auto.check();
  await dialog.getByRole("spinbutton").fill("30");
  await screenshot("writer-auto");
  await click("Run & publish");
  await dialog.getByRole("alert").waitFor();
  assert.deepEqual(actions, ["generate", "check"]);
  await close();
  actions.length = 0;
  await open();
  await brief.fill("Draft three");
  await auto.check();
  await click("Run & publish");
  await dialog.getByText("Published", {exact: true}).waitFor();
  await screenshot("writer-done");
  assert.deepEqual(actions, ["generate", "check", "draft", "publish", "status"]);
  await close();
  console.log("Passed automation off by default, pause above limit, one-run publishing and automatic status check.");
  for (const mode of ["stop", "other tab"]) {
    actions.length = 0;
    let release;
    holdCheck = new Promise(resolve => { release = resolve; });
    await open();
    await brief.fill("Cancel during detection");
    await auto.check();
    const pending = page.waitForRequest("**/api/check");
    await click("Run & publish");
    await pending;
    if (mode === "stop") {
      await click("Stop");
      await dialog.getByRole("alert").waitFor();
      await close();
    } else {
      await page.evaluate(() => {
        const channel = new BroadcastChannel("inkflow:settings");
        channel.postMessage("changed");
        channel.close();
      });
      await dialog.waitFor({state:"detached"});
    }
    release();
    holdCheck = undefined;
    assert.deepEqual(actions, ["generate","check"]);
  }
  console.log("Passed stop control and cross-tab settings changes during detection.");
  actions.length = 0;
  await open();
  await dialog.getByRole("button",{name:"Settings",exact:true}).click();
  await field("Provider").selectOption("custom");
  await waitModel("private-model");
  assert.equal(await defaultModel.inputValue(),"");
  await click("Save settings");
  await dialog.getByText(/private-model/).waitFor();
  await brief.fill("Draft four");
  await click("Generate article");
  await button("Run Zhuque check").waitFor();
  assert.deepEqual(actions, []);
  assert.deepEqual(privateCalls, ["/v1/models", "/v1/models", "/v1/models", "/v1/chat/completions"]);
  await close();
  await page.setViewportSize({width: 375, height: 812});
  await click("Language");
  await click("简体中文");
  await click("AI 助手");
  await dialog.getByText(/private-model/).waitFor();
  assert.equal(await field("文章语言").inputValue(), "zh");
  await screenshot("writer-zh");
  assert.ok(await dialog.evaluate(el=>el.matches(":modal")));
  await dialog.getByRole("button", {name:"设置", exact:true}).click();
  await waitModel("private-model",field("默认模型"));
  await screenshot("settings-models-zh");
  assert.ok(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth + 1));
  await click("返回助手");
  for (const width of [320, 375, 390, 510, 525, 760, 821, 991, 1011, 1161, 1200, 1280, 1440, 1680]) {
    await page.setViewportSize({width, height: 820});
    assert.ok(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth + 1), "Writer overflow at " + width);
    assert.ok(await page.evaluate(() => document.querySelector(".topbar").scrollWidth <= innerWidth));
    if (width>820) {
      await page.locator(".assistant-sidebar:not(:modal)").waitFor();
      assert.ok(await page.evaluate(()=>{
        const sidebar = document.querySelector(".assistant-sidebar");
        const split = document.querySelector(".split");
        return sidebar.offsetLeft+sidebar.offsetWidth===innerWidth && split.offsetLeft+split.offsetWidth<=sidebar.offsetLeft+1;
      }), "Dock overlaps editor at " + width);
      assert.ok(await page.locator(".editor-pane").isVisible());
      if(width>=1200) assert.ok(await page.locator(".preview-pane").isVisible());
      if([821,1200,1680].includes(width)) await screenshot("assistant-dock-zh-"+width);
    }
  }
  await page.keyboard.press("Escape");
  await dialog.waitFor({state:"detached"});
  assert.deepEqual(errors, []);
  console.log("Passed direct private endpoint, Chinese localization, mobile and desktop layouts.");
} catch (e) {
  console.error(errors, await dialog.innerText({ timeout: 500 }).catch(() => "No dialog"));
  throw e;
} finally {
  await browser.close();
}
