"use client";
/**
 * Hand-off between the page loader and the hero intro (v2 UI 2026-11-10). The loader fires `playIntro()` once it has
 * gone (with `landed = true` when its mascot flew into the hero image); the hero subscribes with `onIntro()`. If the
 * intro already fired before the hero subscribed, the callback runs immediately. Replaces v2's `window.__fademanHeroIntro`.
 */
type IntroFn = (landed: boolean) => void;

let fired: { landed: boolean } | null = null;
const listeners = new Set<IntroFn>();

export function playIntro(landed: boolean): void {
  if (fired) return;
  fired = { landed };
  for (const fn of listeners) fn(landed);
}

export function onIntro(fn: IntroFn): () => void {
  if (fired) {
    fn(fired.landed);
    return () => {};
  }
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The loader is (still) covering the page: the boot script set html.is-loading and nobody released it yet. */
export function loaderActive(): boolean {
  return typeof document !== "undefined" && document.documentElement.classList.contains("is-loading");
}
