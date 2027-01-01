import { defaultWriter, normalizeWriter, type WriterSettings, tencent } from "./providers";

export const defaultGateway = "ai-gateway.edgeone.link";

export type WeChatAccount = { appId: string; appSecret: string };
export type WeChatProfile = WeChatAccount & {
  accountName?:string;
  coverId: string;
  allowPublish: boolean;
};

export type ImageSettings = WriterSettings;
export const defaultImages: ImageSettings = structuredClone(defaultWriter);

function normalizeImages(images:ImageSettings = defaultImages):ImageSettings {
  // Older profiles only have OpenAI and custom image accounts.
  const settings = normalizeWriter(images, true);
  if (settings.accounts.tencent.base === tencent[2]) throw new Error("Choose a TokenHub image endpoint.");
  return settings;
}

export type StudioSettings = WeChatProfile & {
  writer: WriterSettings;
  images: ImageSettings;
  gateway: string;
  apiKey: string;
  extraAccounts?: WeChatProfile[];
};

export const blankAccount:WeChatProfile = { accountName:"", appId:"", appSecret:"", coverId:"", allowPublish:false };

export const defaults: StudioSettings = {
  extraAccounts:[],
  accountName:"",
  writer: defaultWriter,
  images: defaultImages,
  gateway: defaultGateway,
  apiKey: "",
  appId: "",
  appSecret: "",
  coverId: "",
  allowPublish: false,
};

// Visitors choose their own credentials. Never relay requests to arbitrary hosts.
export function gatewayHost(input: string) {
  const host = input.trim().toLowerCase().replace(/^https:\/\//, "").replace(/\/(?:v1\/?)?$/, "");
  return host.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+edgeone\.link$/.test(host)
    ? host : null;
}

export function validKey(value: string) {
  return /^[!-~]{1,2048}$/.test(value);
}

export function validAccount({ appId, appSecret }: WeChatAccount) {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(appId) && validKey(appSecret);
}

function profile(input:WeChatProfile):WeChatProfile {
  const appId = input.appId.trim();
  const appSecret = input.appSecret.trim();
  const coverId = input.coverId.trim();
  if ((appId || appSecret || coverId || input.allowPublish) && !validAccount({ appId, appSecret })) {
    throw new Error("Enter both WeChat AppID and AppSecret, or leave the WeChat section empty.");
  }
  if (coverId && (!validKey(coverId) || coverId.length > 256)) throw new Error("Enter a valid permanent cover media ID.");
  return { accountName:input.accountName?.trim().slice(0,50) ?? "", appId, appSecret, coverId, allowPublish:input.allowPublish === true };
}

export function switchAccount(input:StudioSettings, index:number, remove = false): WeChatProfile & { extraAccounts: WeChatProfile[] } {
  const extraAccounts = [...(input.extraAccounts ?? [])];
  const next = index < 0 ? blankAccount : extraAccounts.splice(index,1)[0] ?? blankAccount;
  if (!remove && (input.appId.trim() || input.appSecret.trim())) extraAccounts.push(profile(input));
  return { ...next, extraAccounts };
}

export function normalize(input: StudioSettings): StudioSettings {
  const gateway = gatewayHost(input.gateway || defaultGateway);
  const apiKey = input.apiKey.trim();
  if (!gateway) throw new Error("Use your HTTPS EdgeOne gateway domain ending in .edgeone.link.");
  if (apiKey && !validKey(apiKey)) throw new Error("Check the Zhuque API key for spaces or invalid characters.");
  const active = profile(input);
  const extraAccounts = (input.extraAccounts ?? []).map(profile);
  const ids = new Set([active.appId]);
  for (const other of extraAccounts) {
    if (!other.appId || ids.has(other.appId)) throw new Error("Each account needs a different AppID.");
    ids.add(other.appId);
  }
  return { writer: normalizeWriter(input.writer), images:normalizeImages(input.images), gateway, apiKey, ...active, extraAccounts };
}
