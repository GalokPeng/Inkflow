import { z } from "zod";
import { ApiError, failure, json, wechatCredentials, zhuqueKey } from "@/lib/server";
import { defaultGateway } from "@/lib/settings";
import { checkArticle } from "@/lib/zhuque";
import { writingApi } from "@/lib/writing-api";
import { publication, sendDraft, submit, uploadImage } from "@/lib/wechat";

export const maxDuration = 120;
type Context = { params: Promise<{ action: string }> };

async function readBody(req: Request) {
  if (!req.headers.get("content-type")?.startsWith("application/json")) throw new ApiError("Expected JSON.", 415);
  return req.json().catch(() => { throw new ApiError("Invalid JSON."); });
}

export async function POST(req: Request, { params }: Context) {
  try {
    const { action } = await params;
    if (req.headers.get("sec-fetch-site") === "cross-site") throw new ApiError("Use the studio on this site.", 403);
    if (action === "models" || action === "generate" || action === "illustrate") {
      return await writingApi(action, req, await readBody(req));
    }
    if (action === "check") {
      const key = zhuqueKey(req);
      const { markdown, gateway } = z.object({
        markdown: z.string().max(100000),
        gateway: z.string().max(300).default(defaultGateway),
      }).parse(await readBody(req));
      return json(await checkArticle(markdown, gateway, key));
    }
    if (!["image", "draft", "publish", "status"].includes(action)) throw new ApiError("Unknown action.", 404);
    const account = wechatCredentials(req);
    if (action === "image") {
      const form = await req.formData().catch(() => { throw new ApiError("Expected an image upload."); });
      return json(await uploadImage(account, form));
    }
    const input = await readBody(req);
    if (action === "draft") return json(await sendDraft(account, input));
    if (action === "publish") return json(await submit(account, input));
    return json(await publication(account, input));
  } catch (error) {
    return failure(error);
  }
}
