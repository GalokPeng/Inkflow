import { test } from "node:test";
import assert from "node:assert/strict";
import { themeNames, type Layout } from "../lib/design";
import { articleBackup, restoreArticle } from "../lib/article-file";
import { renderArticle } from "../lib/markdown";
import { newDraft } from "../lib/types";

const assets = { "湖.jpg":"https://mmbiz.qpic.cn/image" };
const markdown = '![替代文本](湖.jpg "早晨的湖")\n\n正文\n\n![第二张](湖.jpg "傍晚的湖")';

test("each theme has an inline heading treatment and respects typography overrides", () => {
  const styles = new Set<string>();
  for (const name of themeNames) {
    const { html, text } = renderArticle("## **Title**\n\nBody\n\n> Quote", name, {}, {
      size:19, leading:2.1, face:"serif", indent:true, justify:true, spacing:24, tracking:1.3,
    });
    styles.add(html.match(/<h2 style="(.*?)">/)![1]);
    assert.match(html,/font-size:19px;line-height:2.1;letter-spacing:1.3px;font-family:Georgia/);
    assert.match(html,/margin:0 0 24px;text-indent:2em;text-align:justify/);
    assert.equal(text,"Title\nBody\nQuote");
  }
  assert.equal(styles.size,12);
});

test("figure numbers count occurrences, uploads count distinct files and plain text excludes captions", () => {
  const article = renderArticle(markdown, "Jade", assets, {caption:"number", width:80, frame:"border"});
  assert.deepEqual(article.images,["湖.jpg"]);
  assert.deepEqual(article.figures.map(f => [f.line,f.imageIndex,f.title]),[[0,0,"早晨的湖"],[4,1,"傍晚的湖"]]);
  assert.equal(article.text,"正文");
  assert.match(article.html,/01<\/strong>早晨的湖/);
  assert.match(article.html,/02<\/strong>傍晚的湖/);
  assert.match(article.html,/width:80%/);
  assert.match(article.html,/alt="替代文本"/);
});

test("alt fallback is on by default and explicit captions, opt-outs and hidden captions take precedence", () => {
  const inline = renderArticle('Photo ![logo](湖.jpg "hidden") in text.\n\n    ![test](湖.jpg)', "Ink", assets);
  assert.equal(inline.figures.length,0);
  assert.doesNotMatch(inline.html,/hidden/);
  assert.doesNotMatch(renderArticle(markdown, "Ink", assets, {caption:"hidden"}).html,/早晨的湖/);
  const fallback = "![说明](湖.jpg)";
  assert.match(renderArticle(fallback,"Ink",assets).html,/>说明</);
  assert.match(renderArticle('![说明](湖.jpg "   ")',"Ink",assets).html,/>说明</);
  assert.doesNotMatch(renderArticle(fallback,"Ink",assets,{useAlt:false}).html,/>说明</);
  assert.doesNotMatch(renderArticle(fallback,"Ink",assets,{caption:"hidden"}).html,/>说明</);
  assert.doesNotMatch(renderArticle(markdown,"Ink",assets).html,/>替代文本</);
  assert.match(renderArticle(markdown,"Ink",assets,{useAlt:false}).html,/>早晨的湖</);
  const credit = renderArticle('![A & B](湖.jpg "<script> & 标签")',"Teal",assets,{caption:"credit"});
  assert.match(credit.html,/text-align:right/);
  assert.doesNotMatch(credit.html,/<script>/);
  assert.match(credit.html,/&lt;script&gt; &amp; 标签/);
  assert.match(credit.html,/alt="A &amp; B"/);
});

test("link references deduplicate, retain WeChat URLs and preserve detection text", () => {
  const source = "[介绍](https://example.com) [相关](https://example.com) [微信](https://mp.weixin.qq.com/s/example)";
  const {html,text} = renderArticle(source,"Bamboo",{},{references:true});
  assert.match(html,/参考链接/);
  assert.equal(html.match(/https:\/\/example.com/g)?.length,1);
  assert.equal(html.match(/<sup/g)?.length,2);
  assert.match(html,/href="https:\/\/mp.weixin.qq.com/);
  assert.equal(text,"介绍 相关 微信");
});

test("portable styles accept old files and reject malformed style values", () => {
  const layout: Layout = {face:"serif",caption:"note",width:70,references:true};
  const draft = {...newDraft(true),layout};
  const saved = articleBackup(draft);
  assert.deepEqual(restoreArticle(saved).layout,layout);
  const old = JSON.parse(saved);
  delete old.layout;
  assert.equal(restoreArticle(JSON.stringify(old)).layout,undefined);
  for (const invalid of [{face:'"><script>'},{width:400},{caption:"other"},{leading:0}]) {
    assert.throws(()=>restoreArticle(JSON.stringify({...old,layout:invalid})));
  }
});
