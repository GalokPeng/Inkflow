import { api, pushToDrafts } from "./browser";
import type { Brief } from "./providers";
import type { StudioSettings } from "./settings";
import type { Delivery, Draft, Report } from "./types";
import { imagesConfigured, illustrateOpening } from "./illustrations";
import { writeArticle } from "./writing-client";

export type Step = "write" | "check" | "draft" | "publish" | "status";
type Progress = Step | "illustrate";
export type Automation = { enabled: boolean; maxAI: number };
export const manual: Automation = { enabled: false, maxAI: 100 };

export function missingForAuto(settings: StudioSettings, cover: string) {
  if (!settings.apiKey) return "Set up Zhuque before starting automation.";
  if (!settings.appId || !settings.appSecret) return "Enter your WeChat AppID and AppSecret in Settings.";
  if (!settings.allowPublish) return "Enable publishing in Settings before starting automation.";
  if (!cover && !settings.coverId) return "Choose a cover image for WeChat.";
  return "";
}

type Options = {
  start: Step;
  article: Draft;
  settings: StudioSettings;
  brief: Brief;
  automation: Automation;
  signal: AbortSignal;
  illustrate?: boolean;
  progress: (step: Progress, detail?: string) => void;
  checkpoint: (draft: Draft) => Promise<void>;
};

function waitForStatus(signal: AbortSignal) {
  return new Promise<void>((resolve,reject) => {
    const timer = setTimeout(() => { signal.removeEventListener("abort", cancel); resolve(); }, 3000);
    function cancel() { clearTimeout(timer); reject(signal.reason); }
    signal.addEventListener("abort", cancel, { once: true });
  });
}

// One explicit start per run. Save each successful result before advancing.
// Only status reads are retried, never writes to WeChat or paid generation.
export async function runWorkflow(options: Options) {
  const { start, settings, brief, automation, signal, progress, checkpoint } = options;
  let current = options.article;
  const auto = automation.enabled;
  if (auto) {
    if (start !== "write" || !Number.isFinite(automation.maxAI) || automation.maxAI < 0 || automation.maxAI > 100) {
      throw new Error("Check the automation settings.");
    }
    const missing = missingForAuto(settings, current.cover);
    if (missing) throw new Error(missing);
  }
  if (start === "write") {
    signal.throwIfAborted();
    if (options.illustrate && !imagesConfigured(settings.images)) throw new Error("Set up the image API in Settings.");
    progress("write");
    const article = await writeArticle(settings.writer, brief, signal);
    signal.throwIfAborted();
    current = { ...current, ...article, updated: Date.now(), delivery: undefined, report: undefined };
    await checkpoint(current);
    if (options.illustrate) {
      signal.throwIfAborted();
      progress("illustrate");
      current = await illustrateOpening(current,settings.images,signal,brief.language === "zh");
      await checkpoint(current);
    }
    if (!auto) return;
  }
  if (auto || start === "check") {
    signal.throwIfAborted();
    progress("check");
    const report = await api<Report>("check", settings, { markdown: current.markdown, gateway: settings.gateway }, signal);
    if (!Array.isArray(report.ratios) || report.ratios.length !== 3 ||
        !report.ratios.every(n => Number.isFinite(n) && n >= 0 && n <= 1) || report.ratios.every(n => n === 0)) {
      throw new Error("Zhuque returned no usable report. Check the text length and your EdgeOne provider configuration.");
    }
    current = { ...current, report };
    await checkpoint(current);
    if (!auto) return;
    if (report.ratios[1] > automation.maxAI / 100) {
      throw new Error("AI content exceeds your limit. The article is saved locally for review.");
    }
  }
  if (auto || start === "draft") {
    signal.throwIfAborted();
    if (!current.report || current.delivery) throw new Error("Review the draft before continuing.");
    progress("draft");
    const delivery = await pushToDrafts(current, settings, detail => progress("draft", detail), signal);
    current = { ...current, delivery };
    await checkpoint(current);
    if (!auto) return;
  }
  if (!current.delivery || current.delivery.appId !== settings.appId) throw new Error("Check your WeChat account.");
  let delivery: Delivery = current.delivery;
  if (auto || start === "publish") {
    signal.throwIfAborted();
    if (!settings.allowPublish || !current.report || !delivery.mediaId || delivery.publishId) {
      throw new Error("Review the draft before continuing.");
    }
    progress("publish");
    const { publishId } = await api<{ publishId: string }>("publish", settings, {
      mediaId: delivery.mediaId, allowPublish: true, confirm: true,
    });
    delivery = { ...delivery, publishId };
    await checkpoint({ ...current, delivery });
  }
  if (!delivery.publishId) throw new Error("No publish status returned by WeChat.");
  for (let attempt = 0; attempt < 8; attempt++) {
    signal.throwIfAborted();
    progress("status");
    if (attempt) await waitForStatus(signal);
    const { status, url } = await api<Delivery>("status", settings, { publishId: delivery.publishId }, signal);
    delivery = { ...delivery, status, url };
    await checkpoint({ ...current, delivery });
    if (status !== 1) break;
  }
}
