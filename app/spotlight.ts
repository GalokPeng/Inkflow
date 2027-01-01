"use client";

import { useLayoutEffect, useRef } from "react";

// Leave just the requested control and the guide reachable by pointer and keyboard.
function isolate(studio: HTMLElement, target: HTMLElement | null) {
  const blocked: HTMLElement[] = [];
  function block(element: Element) {
    if (element instanceof HTMLElement && !element.inert) {
      element.inert = true;
      blocked.push(element);
    }
  }
  if (!target) block(studio);
  for (let node = target; node && node !== studio; node = node.parentElement) {
    for (const sibling of node.parentElement!.children) if (sibling !== node) block(sibling);
  }
  return () => { for (const element of blocked) element.inert = false; };
}

function place(card: HTMLElement, ring: HTMLElement, target: HTMLElement | null) {
  const viewport = window.visualViewport;
  const x = viewport?.offsetLeft ?? 0;
  const y = viewport?.offsetTop ?? 0;
  const width = viewport?.width ?? innerWidth;
  const height = viewport?.height ?? innerHeight;
  const margin = 12;
  const gap = target?.closest(".polish-bubble") ? 42 : 21;
  const maxHeight = height - 2 * margin;
  card.style.width = Math.min(340, width - 2 * margin) + "px";
  const w = card.offsetWidth;
  const h = Math.min(card.scrollHeight, maxHeight);
  let left = x + (width - w) / 2;
  let top = y + (height - h) / 2;
  let available = maxHeight;
  ring.hidden = !target;

  if (target) {
    const rect = target.getBoundingClientRect();
    Object.assign(ring.style, {
      left:rect.left - 5 + "px", top:rect.top - 5 + "px",
      width:Math.min(rect.width + 10, innerWidth - rect.left + 5) + "px", height:rect.height + 10 + "px",
    });
    const below = y + height - rect.bottom - margin - gap;
    const above = rect.top - y - margin - gap;
    if (rect.right + gap + w + margin <= x + width || rect.left - gap - w - margin >= x) {
      left = rect.right + gap + w + margin <= x + width ? rect.right + gap : rect.left - gap - w;
      top = rect.top + (rect.height - h) / 2;
    } else {
      left = rect.left + (rect.width - w) / 2;
      const after = below >= h || below >= above;
      available = Math.min(maxHeight, Math.max(96, after ? below : above));
      top = after ? rect.bottom + gap : rect.top - gap - Math.min(available, h);
    }
  }
  card.style.maxHeight = available + "px";
  card.style.left = Math.max(x + margin, Math.min(left, x + width - w - margin)) + "px";
  card.style.top = Math.max(y + margin, Math.min(top, y + height - Math.min(available, h) - margin)) + "px";
}

export function useSpotlight(selector: string) {
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLElement>(null);
  const ring = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = dialog.current!;
    root.showModal();
    return () => root.close();
  }, []);

  useLayoutEffect(() => {
    const root = dialog.current!;
    const studio = root.querySelector<HTMLElement>(".studio")!;
    const prompt = card.current!;
    const focus = ring.current!;
    let target: HTMLElement | null = null;
    let release = isolate(studio, null);
    let frame = 0;
    const layout = () => place(prompt, focus, target);
    const resize = new ResizeObserver(layout);
    resize.observe(prompt);
    function locate() {
      const current = selector ? studio.querySelector<HTMLElement>(selector) : null;
      if (current !== target) {
        if (target) resize.unobserve(target);
        target = current;
        release();
        release = isolate(studio, target);
        if (target) {
          resize.observe(target);
          if (target instanceof HTMLImageElement) {
            target.tabIndex = 0;
            target.setAttribute("role", "button");
          }
          target.scrollIntoView({ block:"nearest", inline:"nearest" });
          target.setAttribute("aria-describedby", "guide-instruction");
          target.focus({ preventScroll:true });
        }
        // CodeMirror finishes measuring and moving its tooltip on the next frame.
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => { frame = requestAnimationFrame(layout); });
      }
      layout();
    }
    prompt.scrollTop = 0;
    locate();
    if (!selector) prompt.querySelector<HTMLButtonElement>("button.primary")?.focus({preventScroll:true});
    // The polish tooltip mounts asynchronously and the preview can replace its image.
    const changes = new MutationObserver(locate);
    changes.observe(studio, { childList:true, subtree:true });
    root.addEventListener("scroll", layout, true);
    window.addEventListener("resize", layout);
    window.visualViewport?.addEventListener("resize", layout);
    window.visualViewport?.addEventListener("scroll", layout);
    return () => {
      release();
      target?.removeAttribute("aria-describedby");
      if (target instanceof HTMLImageElement) {
        target.removeAttribute("role");
        target.removeAttribute("tabindex");
      }
      cancelAnimationFrame(frame);
      changes.disconnect();
      resize.disconnect();
      root.removeEventListener("scroll", layout, true);
      window.removeEventListener("resize", layout);
      window.visualViewport?.removeEventListener("resize", layout);
      window.visualViewport?.removeEventListener("scroll", layout);
    };
  }, [selector]);

  return { dialog, card, ring };
}
