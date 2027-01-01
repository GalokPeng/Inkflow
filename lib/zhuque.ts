import { z } from "zod";
import { ApiError, upstream } from "./server";
import { renderArticle } from "./markdown";
import type { Report } from "./types";

import { gatewayHost } from "./settings";

const ratio = z.number().min(0).max(1);
const response = z.object({
  status: z.literal("success"),
  labels_ratio: z.object({ 0: ratio, 1: ratio, 2: ratio }),
  segment_labels: z.array(z.object({
    text: z.string(), label: z.union([z.literal(0), z.literal(1), z.literal(2)]),
    conf: ratio.optional(),
  })).default([]),
});

export async function checkArticle(markdown: string, host: string, key: string): Promise<Report> {
  const gateway = gatewayHost(host);
  if (!gateway) throw new ApiError("Use a valid EdgeOne gateway domain.");
  const { text } = renderArticle(markdown, "Jade");
  if (!text) throw new ApiError("Write some article text before checking.");
  const url = "https://" + gateway + "/v1/providers/zhuque-text/classify";
  const raw = await upstream(url, { text, is_merge: false }, "Zhuque", key);
  const result = response.safeParse(raw);
  if (!result.success) {
    throw new ApiError("Zhuque returned no usable report. Check the text length and your EdgeOne provider configuration.", 502);
  }
  const { labels_ratio: r, segment_labels } = result.data;
  return { ratios: [r[0], r[1], r[2]], segments: segment_labels };
}
