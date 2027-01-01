import { z } from "zod";
import { validAccount, validKey } from "./settings";

export class ApiError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export function wechatCredentials(req: Request) {
  const encoded = /^Basic ([a-zA-Z0-9+/]{1,3000}={0,2})$/.exec(req.headers.get("authorization") ?? "");
  if (encoded) {
    const raw = Buffer.from(encoded[1], "base64").toString("utf8");
    const split = raw.indexOf(":");
    const credentials = { appId: raw.slice(0, split), appSecret: raw.slice(split + 1) };
    if (split > 0 && validAccount(credentials)) return credentials;
  }
  throw new ApiError("Enter your WeChat AppID and AppSecret in Settings.", 401);
}

export function zhuqueKey(req: Request) {
  const header = req.headers.get("authorization") ?? "";
  const key = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!validKey(key)) throw new ApiError("Enter your Zhuque API key in Settings.", 401);
  return key;
}

export function json(data: object, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function failure(error: unknown) {
  const err = error instanceof ApiError ? error : error instanceof z.ZodError
    ? new ApiError("Check the article fields and try again.")
    : new ApiError("The request could not be completed. Check the service before retrying.", 502);
  return json({ error: err.message }, err.status);
}

export async function upstream(url: string, body: object, provider: string, token?: string) {
  const multipart = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST", redirect: "error", cache: "no-store",
      headers: {
        ...(!multipart && { "Content-Type": "application/json" }),
        ...(token && { Authorization: "Bearer " + token }),
      },
      body: multipart ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(provider === "Zhuque" ? 45000 : 20000),
    });
  } catch {
    throw new ApiError(provider + " did not respond. Check the service before retrying.", 502);
  }
  if (!res.ok) {
    const messages: Record<number, string> = {
      401: "check the API key", 403: "check provider permissions",
      404: "check the gateway address", 429: "rate limited, try again later",
    };
    throw new ApiError(provider + " returned HTTP " + res.status + ". " + (messages[res.status] || "Please try again later."), 502);
  }
  const data: unknown = await res.json().catch(() => null);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new ApiError("Invalid response from " + provider + ".", 502);
  return data as Record<string, unknown>;
}
