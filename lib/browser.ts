import { exceedsSize, inspectArticle, sizeError } from "./preflight";
import { imageSource, isWechatImage, renderArticle } from "./markdown";
import type { Draft } from "./types";
import type { StudioSettings } from "./settings";

export async function api<T>(action: "check" | "image" | "draft" | "publish" | "status", settings: StudioSettings, data: FormData | object, signal?: AbortSignal): Promise<T> {
  const form = data instanceof FormData;
  const authorization = action === "check"
    ? "Bearer " + settings.apiKey
    : "Basic " + btoa(settings.appId + ":" + settings.appSecret);
  const res = await fetch("/api/" + action, {
    method: "POST", mode: "same-origin", redirect: "error", cache: "no-store",
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(65000)]) : AbortSignal.timeout(65000),
    headers: { Authorization: authorization, ...(!form && { "Content-Type": "application/json" }) },
    body: form ? data : JSON.stringify(data),
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload) throw new Error(payload?.error || "Could not reach the studio. Check your connection.");
  return payload;
}

export function readImage(file: File, cover = false) {
  if (!["image/jpeg", "image/png"].includes(file.type) || file.size > (cover ? 2 : 1) * 1024 * 1024) {
    throw new Error("Choose a JPEG or PNG up to " + (cover ? 2 : 1) + " MB.");
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read this image."));
    reader.readAsDataURL(file);
  });
}

export function imageName(file: File, assets: Draft["assets"]) {
  const base = file.name.replace(/\.[^.]+$/, "").replace(/[^\p{L}\d_-]/gu, "-").slice(0,50) || "image";
  const ext = file.type === "image/png" ? ".png" : ".jpg";
  let name = base + ext;
  for (let i = 2; Object.hasOwn(assets, name); i++) name = base + "-" + i + ext;
  return name;
}

export async function copyArticle(draft: Draft) {
  if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
    throw new Error("Rich copy needs a browser with clipboard access on HTTPS or localhost.");
  }
  const { html, text } = renderArticle(draft.markdown, draft.theme, draft.assets, draft.layout);
  async function richBody() {
    let body = html;
    if (body.includes('src="/misty-lake.jpg"')) {
      const url = new URL("/misty-lake.jpg", location.href);
      const src = url.protocol === "https:" ? url.href :
        await readImage(new File([await (await fetch(url)).blob()], "misty-lake.jpg", { type: "image/jpeg" }));
      body = body.replaceAll('src="/misty-lake.jpg"', 'src="' + src + '"');
    }
    return new Blob([body], { type: "text/html" });
  }
  await navigator.clipboard.write([new ClipboardItem({
    "text/html": richBody(),
    "text/plain": new Blob([text], { type: "text/plain" }),
  })]);
}

export async function pushToDrafts(draft: Draft, settings: StudioSettings, progress: (text: string) => void, signal?: AbortSignal) {
  const { title, author, digest, markdown, theme, layout, cover, assets } = draft;
  const { images:names, errors } = inspectArticle(draft, settings.coverId);
  if (errors.length) throw new Error(errors[0]);
  const files = new Map<string, Blob>();
  // Resolve files in the browser. The server never requests a user-supplied URL.
  for (const name of new Set([...names, cover].filter(Boolean))) {
    if (isWechatImage(name) && name !== cover) continue;
    const src = imageSource(name, assets);
    const res = src && await fetch(src, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(12000) }).catch(() => null);
    const file = res && res.ok ? await res.blob() : null;
    const limit = names.includes(name) ? 1 : 2;
    if (!file || !["image/jpeg", "image/png"].includes(file.type) || file.size > limit * 1024 * 1024) {
      throw new Error("Cannot upload " + name.slice(0, 80) + ". Insert a local JPEG or PNG up to " + limit + " MB.");
    }
    files.set(name, file);
  }
  function upload(name: string, kind: "body" | "cover") {
    signal?.throwIfAborted();
    const data = new FormData();
    data.set("image", files.get(name)!, name);
    data.set("kind", kind);
    return api<{ url?: string; mediaId?: string }>("image", settings, data);
  }
  const images: Record<string, string> = Object.create(null);
  for (const [i, name] of names.entries()) {
    progress("Uploading image " + (i+1) + " of " + names.length + "…");
    images[name] = isWechatImage(name) ? name : (await upload(name, "body")).url!;
  }
  // Hosted URLs can be longer than our estimate. Check them before adding
  // permanent cover material to the account.
  if (names.length && exceedsSize(renderArticle(markdown, theme, images, layout).html)) throw new Error(sizeError);
  if (cover) progress("Uploading cover…");
  const coverId = cover ? (await upload(cover, "cover")).mediaId : settings.coverId;
  signal?.throwIfAborted();
  progress("Sending draft…");
  const result = await api<{ mediaId: string }>("draft", settings, { title, author, digest, theme, layout, markdown, images, coverId });
  return { mediaId: result.mediaId, appId: settings.appId, sentAt:Date.now() };
}
