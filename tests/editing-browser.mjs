import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const url = process.env.STUDIO_URL || "http://127.0.0.1:3000";
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath:process.env.CHROME_PATH } : { channel:"chrome" });
const page = await browser.newPage({ locale:"en-US", viewport:{width:1440, height:910},
  permissions:["clipboard-read","clipboard-write"], reducedMotion:"reduce" });
page.setDefaultTimeout(8000);
const errors = [];
page.on("pageerror", e => errors.push(e.message));
const photo = async name => { if (process.env.STUDIO_SCREENSHOTS) await page.screenshot({path:".test-output/" + name + ".png"}); };
const button = name => page.getByRole("button", { name, exact:true });
const click = name => button(name).click();
const input = name => page.getByLabel(name,{exact:true});
const editor = page.locator(".cm-content");
const article = page.locator(".article");
const write = async text => {
  await editor.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(text);
};
const calls = [];
let held;
let failed = false;
let lookups = 0;
await page.route("**/api/*", async route => {
  const request = route.request();
  const body = request.postDataJSON();
  assert.equal(await request.headerValue("authorization"), "Bearer edit-test");
  if (request.url().endsWith("/models")) {
    lookups++;
    return route.fulfill({json:{models:["editor-test","saved-model"]}});
  }
  assert.ok(request.url().endsWith("/generate"));
  calls.push(body);
  if (failed) return route.fulfill({status:502,json:{error:"The writing provider did not respond."}});
  if (held) await held;
  return route.fulfill({json:{text:body.language === "zh" ? "清晨静谧" : "The morning felt calm."}});
});

try {
  await page.goto(url);
  await editor.waitFor();
  const guide = page.getByRole("dialog",{name:"Getting started"});
  await guide.waitFor();
  async function walkthrough(zh = false) {
    const root = page.locator("dialog.guide");
    const source = root.locator(".cm-content");
    const preview = root.locator(".article");
    const next = zh ? "继续" : "Continue";
    async function step(name, target) {
      await page.locator('dialog[data-step="' + name + '"]').waitFor();
      const control = root.locator(target);
      await control.waitFor();
      await page.waitForFunction(selector => {
        const rect = document.querySelector("dialog.guide " + selector)?.getBoundingClientRect();
        const ring = document.querySelector(".guide-focus").getBoundingClientRect();
        return rect && Math.abs(ring.top - rect.top + 5) < 2 && Math.abs(ring.left - rect.left + 5) < 2;
      }, target);
      const box = await control.boundingBox();
      const card = await root.locator(".guide-card").boundingBox();
      assert.ok(card.y + card.height <= box.y || card.y >= box.y + box.height ||
        card.x + card.width <= box.x || card.x >= box.x + box.width, name + " overlaps the instruction card");
      assert.ok(await root.evaluate(el => el.scrollWidth <= el.clientWidth + 1),name);
      return control;
    }
    const title = await step("title",".article-title");
    await photo(zh ? "guide-zh-mobile" : "guide");
    assert.ok(await button(next).isDisabled());
    await title.fill(zh ? "练习" : "Practice title");
    await click(next);
    if (!zh) {
      await step("polish",".polish-primary button:first-child");
      await click("Previous step");
      assert.equal(await title.inputValue(),"Practice title");
      await title.press("Enter");
    }
    const polish = await step("polish",".polish-primary button:first-child");
    await photo(zh ? "guide-polish-mobile" : "guide-polish");
    await polish.click();
    const revert = await step("revert",".polish-bubble .revert");
    assert.match(await source.textContent(),zh ? /晨光初照/ : /still at dawn/);
    await revert.click();
    assert.match(await source.textContent(),zh ? /非常非常/ : /very, very/);
    if (!zh) {
      await step("themes",".theme-btn");
      await click("Previous step");
      await step("revert",".polish-bubble .revert");
      await click("Previous step");
      await (await step("polish",".polish-primary button:first-child")).click();
      await (await step("revert",".polish-bubble .revert")).click();
      assert.match(await source.textContent(),/very, very/);
    }
    if (zh) await (await step("preview",".mode button:nth-child(2)")).click();
    await (await step("themes",".theme-btn")).click();
    const theme = await step("choose",".theme-Ocean");
    await photo(zh ? "guide-theme-mobile" : "guide-theme");
    await theme.click();
    const image = await step("photo",".article img");
    assert.match(await preview.textContent(),zh ? /湖上的清晨/ : /Morning on the lake/);
    await photo(zh ? "guide-photo-mobile" : "guide-photo");
    await image.click();
    const field = await step("caption",".caption-editor input");
    assert.ok(await button(next).isDisabled());
    await field.fill(zh ? "摄影练习" : "Practice caption");
    assert.match(await preview.textContent(),zh ? /摄影练习/ : /Practice caption/);
    await photo(zh ? "guide-caption-mobile" : "guide-caption");
    await click(next);
    await (await step("check",".topbar .ai")).click();
    await (await step("send",".push-btn")).click();
    await click(zh ? "开始写作" : "Start writing");
    await root.waitFor({state:"detached"});
  }
  await walkthrough();
  assert.equal(await input("Article title").inputValue(),"The Art of Slowing Down");
  assert.equal(lookups,0);
  await page.reload();
  await editor.waitFor();
  assert.equal(await guide.count(),0);
  await click("Getting started");
  await guide.getByText("Welcome to Inkflow").waitFor();
  await click("Skip guide");
  assert.equal(calls.length,0);
  console.log("Passed first-run instructions, step navigation, completion, saved dismissal and replay.");
  await click("Article theme");
  await page.locator(".theme-grid").waitFor();
  assert.equal(await page.locator(".theme-card").count(),12);
  await click("Sienna");
  assert.match(await article.locator("h2").first().textContent(),/^01 \/ /);
  await photo("gallery");
  await click("Typography");
  await input("Font size").press("ArrowRight");
  await click("Justify paragraphs");
  assert.equal(await article.locator("section").first().evaluate(s => s.style.fontSize),"17px");
  await photo("type");
  await article.locator("img").click();
  const fallback = "Use alt text when caption is empty";
  assert.equal(await button(fallback).getAttribute("aria-pressed"),"true");
  await click(fallback);
  assert.doesNotMatch(await article.textContent(),/Morning on the lake/);
  await click(fallback);
  assert.match(await article.textContent(),/Morning on the lake/);
  await input("Image caption").fill('Dawn "by" the lake & 晨光');
  await input("Caption style").selectOption("number");
  await click("Border");
  assert.ok((await article.textContent()).includes('01Dawn "by" the lake & 晨光'));
  assert.equal(await article.locator("img").getAttribute("alt"),"Morning on the lake");
  await photo("pictures");
  await click("Set as default");
  await click("Done");
  await click("Copy");
  await page.getByText("Formatted article copied",{exact:true}).waitFor();
  const copied = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const html = await (await item.getType("text/html")).text();
    const node = new DOMParser().parseFromString(html,"text/html");
    return [node.body.textContent.includes('01Dawn "by" the lake & 晨光'),node.querySelector("section").style.fontSize];
  });
  assert.deepEqual(copied,[true,"17px"]);
  await page.reload();
  await editor.waitFor();
  assert.ok((await article.textContent()).includes('01Dawn "by" the lake & 晨光'));
  await click("New draft");
  await click("Article formatting");
  await click("Images");
  assert.equal(await button(fallback).getAttribute("aria-pressed"),"true");
  await click(fallback);
  await click("Done");
  await page.reload();
  await editor.waitFor();
  await click("Article formatting");
  await click("Images");
  assert.equal(await button(fallback).getAttribute("aria-pressed"),"false");
  await click(fallback);
  await click("Done");
  await write("## First\n\nThe morning was very very calm.\n\nThis must remain untouched.");
  assert.match(await article.locator("h2").first().textContent(),/^01 \/ /);
  assert.equal(await article.locator("section").first().evaluate(s => s.style.fontSize),"17px");
  console.log("Passed theme gallery, captions, WeChat clipboard, persistence and new draft defaults.");

  async function selectPassage() {
    await editor.click();
    await page.keyboard.press("ControlOrMeta+Home");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Home");
    await page.keyboard.press("Shift+End");
    await button("Polish selection").waitFor();
  }
  await selectPassage();
  await photo("selection");
  await click("Polish selection");
  const hint = page.getByText("No writing API is connected.");
  await hint.waitFor();
  await photo("no-api");
  assert.equal(await page.locator("dialog").count(),0);
  await hint.waitFor({ state:"detached",timeout:5000 });
  assert.equal(lookups,0);
  assert.equal(calls.length,0);
  assert.match(await article.textContent(),/very very calm/);
  await click("Settings");
  await click("Text to Text API");
  assert.ok(await input("Default model").isDisabled());
  await input("Writing API key").fill("edit-test");
  await input("Default model").locator('option[value="editor-test"]').waitFor({state:"attached"});
  assert.equal(await input("Default model").inputValue(),"");
  assert.match(await input("Default model").locator("option:checked").innerText(),/Automatic · editor-test/);
  await click("Save settings");
  await selectPassage();
  await click("Polish selection");
  await button("Revert").waitFor();
  await photo("polished");
  assert.equal(await page.locator("dialog").count(),0);
  assert.equal(lookups,2);
  assert.equal(calls.length,1);
  assert.equal(calls[0].prompt,"The morning was very very calm.");
  assert.equal(calls[0].polish,"polish");
  assert.equal(calls[0].model,"editor-test");
  assert.doesNotMatch(JSON.stringify(calls), /untouched|edit-test/);
  assert.match(await article.textContent(),/morning felt calm/);
  await click("Revert");
  assert.match(await article.textContent(),/very very calm/);
  await click("Settings");
  await click("Text to Text API");
  await input("Default model").selectOption("saved-model");
  await click("Save settings");
  await selectPassage();
  await click("More writing styles");
  await input("Editing instructions").fill("Use past tense");
  await click("Shorten");
  await button("Revert").waitFor();
  assert.equal(lookups,3);
  assert.equal(calls[1].model,"saved-model");
  assert.equal(calls[1].polish,"concise");
  assert.equal(calls[1].direction,"Use past tense");
  assert.match(await article.textContent(),/The morning felt calm./);
  assert.match(await article.textContent(),/This must remain untouched/);
  assert.match(await article.textContent(),/First/);
  await click("Undo");
  assert.match(await article.textContent(),/very very calm/);
  await click("Redo");
  assert.match(await article.textContent(),/morning felt calm/);
  await click("Undo");
  failed = true;
  await selectPassage();
  await click("Polish selection");
  await page.getByText("The writing provider did not respond.").waitFor();
  assert.match(await article.textContent(),/very very calm/);
  assert.equal(await page.locator("dialog").count(),0);
  failed = false;
  for (const action of ["Cancel","Settings changed","change"]) {
    await selectPassage();
    let release;
    held = new Promise(resolve => {release = resolve;});
    const started = page.waitForRequest("**/api/generate");
    await page.keyboard.press("ControlOrMeta+Alt+p");
    await started;
    if (action === "Cancel") await click("Cancel");
    else if (action === "Settings changed") await page.evaluate(() => {
      const channel = new BroadcastChannel("inkflow:settings");
      channel.postMessage("changed");
      channel.close();
    });
    else await page.keyboard.insertText("My own edit.");
    await page.locator(".polish-bubble.busy").waitFor({state:"detached"});
    release();
    held = undefined;
    assert.match(await article.textContent(), action === "change" ? /My own edit/ : /very very calm/);
  }
  console.log("Passed fading unconfigured hint, direct polish, automatic model choice, revert, undo, redo and in-flight cancellation.");

  await click("Language");
  await click("简体中文");
  await page.setViewportSize({width:320,height:640});
  await click("新手指南");
  await page.getByText("欢迎使用 Inkflow").waitFor();
  const beforeGuide = await page.locator("[hidden] .cm-content").textContent();
  const beforeCalls = calls.length;
  await walkthrough(true);
  assert.equal(await editor.textContent(),beforeGuide);
  assert.equal(calls.length,beforeCalls);
  assert.equal(lookups,3);
  await page.setViewportSize({width:1440,height:910});
  await write("湖畔的清晨格外安静，只有鸟鸣。");
  const coords = await editor.locator(".cm-line").first().evaluate(el => {
    const text = el.firstChild;
    const range = document.createRange();
    range.setStart(text,3);
    range.setEnd(text,9);
    const rect = range.getBoundingClientRect();
    return [rect.left + 1, rect.right - 1, rect.top + rect.height / 2];
  });
  await page.mouse.move(coords[0],coords[2]);
  await page.mouse.down();
  await page.mouse.move(coords[1],coords[2],{steps:12});
  await page.mouse.up();
  await click("润色选中文本");
  await button("还原").waitFor();
  assert.equal(calls.at(-1).prompt,"清晨格外安静");
  assert.match(await article.textContent(),/湖畔的清晨静谧，只有鸟鸣/);
  await click("还原");
  assert.match(await article.textContent(),/清晨格外安静/);
  await page.getByRole("complementary",{name:"我的草稿"}).waitFor();
  await page.locator(".select-draft").filter({hasText:"Slowing Down"}).click();
  await write('![一](misty-lake.jpg "甲")\n\n![二](misty-lake.jpg "乙")');
  await article.locator("img").last().click();
  assert.equal(await input("图片说明").inputValue(),"乙");
  await input("图片说明").fill("改动后的图注");
  assert.match(await article.textContent(),/甲/);
  assert.match(await article.textContent(),/改动后的图注/);
  await photo("captions-zh");
  await click("主题");
  await photo("themes-zh");
  for (const width of [1520,1366,1260,1200,930,821,800,390,320]) {
    await page.setViewportSize({width,height:820});
    if (width === 800) await click("预览");
    await page.waitForTimeout(150);
    if (width === 390) await photo("themes-zh-mobile");
    for (const selector of [".design-panel",".preview-bar",".design-scroll",".canvas"]) {
      assert.ok(await page.locator(selector).evaluate(el => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth+1),selector+" at "+width);
    }
  }
  await click("图片");
  await photo("captions-zh-mobile");
  await click("完成");
  assert.deepEqual(errors,[]);
  console.log("Passed independent captions for repeated images and responsive Chinese formatting controls.");
} catch(e) {
  console.error(errors, await page.locator("body").innerText().then(x=>x.slice(-500)));
  await photo("editing-error");
  throw e;
} finally {
  await browser.close();
}
