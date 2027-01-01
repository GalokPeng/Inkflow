import { exceedsSize, sizeError } from "./preflight";
import { layoutSchema, themeSchema } from "./design";
import { z } from "zod";
import { ApiError, upstream } from "./server";
import { isWechatImage, renderArticle } from "./markdown";

import type { WeChatAccount } from "./settings";

const api = "https://api.weixin.qq.com/cgi-bin/";
const errors: Record<number, string> = {
  40001: "Check the AppSecret or account token.",
  40007: "Invalid media ID. Re-upload the cover or check the draft in WeChat.",
  40013: "Check your WeChat AppID.",
  40014: "Invalid WeChat access token.",
  40125: "Check the AppSecret.",
  40164: "Add your server’s outbound IP to the WeChat API allowlist.",
  42001: "The access token expired. Try again.",
  45009: "WeChat API quota exceeded.",
  45003: "Shorten the article title.",
  45004: "Shorten the article body.",
  45008: "Shorten the article summary.",
  48001: "This account lacks the required API permission. Use the WeChat dashboard.",
  53503: "Remove external links from the article and try again.",
};

async function post(path: string, body: object) {
  const data = await upstream(api + path, body, "WeChat");
  if (data.errcode && Number(data.errcode) !== 0) {
    const code = Number(data.errcode);
    throw new ApiError("WeChat " + code + ". " + (errors[code] || "Check your article and account settings."), 502);
  }
  return data;
}

function requiredString(value: unknown) {
  if (typeof value !== "string" || !value) throw new ApiError("WeChat returned an incomplete response. Check your dashboard before retrying.", 502);
  return value;
}

async function call(account: WeChatAccount, path: string, body: object, query = "") {
  const { appId: appid, appSecret: secret } = account;
  // Stable tokens can be requested from different serverless instances without revoking one another.
  const { access_token } = await post("stable_token", { grant_type: "client_credential", appid, secret, force_refresh: false });
  return post(path + "?access_token=" + encodeURIComponent(requiredString(access_token)) + query, body);
}

export async function uploadImage(account: WeChatAccount, form: FormData) {
  const image = form.get("image");
  const cover = form.get("kind") === "cover";
  if (!(image instanceof File) || !image.size || image.size > (cover ? 2 : 1) * 1024 * 1024) {
    throw new ApiError("Use a JPEG or PNG up to " + (cover ? 2 : 1) + " MB.");
  }
  const signature = Buffer.from(await image.slice(0, 8).arrayBuffer()).toString("hex");
  const png = signature === "89504e470d0a1a0a";
  if (!png && !signature.startsWith("ffd8ff")) throw new ApiError("Only JPEG and PNG images are supported.");
  const data = new FormData();
  data.set("media", image, png ? "article.png" : "article.jpg");
  if (cover) {
    const result = await call(account, "material/add_material", data, "&type=image");
    return { mediaId: requiredString(result.media_id) };
  }
  const result = await call(account, "media/uploadimg", data);
  const url = requiredString(result.url);
  if (!isWechatImage(url)) throw new ApiError("WeChat did not return a recognized image URL.", 502);
  return { url: url.replace(/^http:/, "https:") };
}

const media = z.string().trim().min(1).max(256);
const article = z.object({
  title: z.string().trim().min(1).max(64),
  author: z.string().trim().max(16),
  digest: z.string().trim().max(120),
  markdown: z.string().trim().min(1).max(100000),
  theme: themeSchema,
  layout: layoutSchema.optional(),
  coverId: media.optional(),
  images: z.record(z.string(), z.string().max(4096).refine(isWechatImage)),
});

export async function sendDraft(account: WeChatAccount, input: unknown) {
  const { title, author, digest, markdown, theme, layout, coverId, images } = article.parse(input);
  const thumb_media_id = coverId;
  if (!thumb_media_id) throw new ApiError("Choose a cover image for WeChat.");
  const { html, images: names } = renderArticle(markdown, theme, images, layout);
  if (names.some(name => !isWechatImage(images[name] || name))) throw new ApiError("Upload all article images to WeChat first.");
  if (exceedsSize(html)) {
    throw new ApiError(sizeError);
  }
  const result = await call(account, "draft/add", {
    articles: [{ article_type: "news", title, author, digest, content: html, thumb_media_id }],
  });
  return { mediaId: requiredString(result.media_id) };
}

export async function submit(account: WeChatAccount, input: unknown) {
  const { mediaId } = z.object({ mediaId: media, allowPublish: z.literal(true), confirm: z.literal(true) }).parse(input);
  const result = await call(account, "freepublish/submit", { media_id: mediaId });
  return { publishId: requiredString(result.publish_id) };
}

export async function publication(account: WeChatAccount, input: unknown) {
  const { publishId } = z.object({ publishId: media }).parse(input);
  const result = await call(account, "freepublish/get", { publish_id: publishId });
  if (typeof result.publish_status !== "number") throw new ApiError("No publish status returned by WeChat.", 502);
  const detail = result.article_detail as { item?: { article_url?: string }[] } | undefined;
  const url = detail?.item?.[0]?.article_url;
  return { status: result.publish_status, url: url && /^https?:\/\/mp\.weixin\.qq\.com\//.test(url) ? url : undefined };
}
