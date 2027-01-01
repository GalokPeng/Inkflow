import type { Draft, Revision } from "./types";

function snapshot({ title, author, markdown, digest, theme, layout, cover, updated }: Draft): Revision {
  return { title, author, markdown, digest, theme, layout, cover, updated };
}

export function remember(draft: Draft, force = true) {
  const previous = draft.versions ?? [];
  const newest = previous[0];
  if (newest && (!force && Date.now() - newest.updated < 30000 ||
      JSON.stringify(newest) === JSON.stringify(snapshot(draft)))) return previous;
  return [snapshot(draft), ...previous].slice(0, 30);
}

export function changeDraft(draft: Draft, patch: Partial<Draft>, checkpoint = false): Draft {
  const changed = Object.keys(snapshot(draft)).some(field => field !== "updated" && field in patch &&
    patch[field as keyof Draft] !== draft[field as keyof Draft]);
  const previous = draft.delivery;
  const archive = previous && (changed || (patch.delivery && (patch.delivery.mediaId !== previous.mediaId ||
    patch.delivery.appId !== previous.appId)));
  return {
    ...draft, ...patch,
    ...(changed && { updated:Date.now(), versions:remember(draft, checkpoint), delivery:undefined }),
    ...(archive && { deliveries:[{...previous, title:draft.title, sentAt:previous.sentAt ?? draft.updated}, ...(draft.deliveries ?? [])] }),
    ...(patch.markdown !== undefined && patch.markdown !== draft.markdown && { report:undefined }),
  };
}
