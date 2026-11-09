"use client";
/**
 * Confetti bursts (v2 UI 2026-11-10, owner-approved `canvas-confetti`). Loaded on first use, never under reduced
 * motion. Colours come from the theme tokens at runtime, so no hex literal lives in component code.
 */
import type { Options } from "canvas-confetti";
import { prefersReducedMotion } from "@/lib/client/gsap";

const TOKENS = ["--color-wrong", "--color-brass", "--color-cream", "--color-right"] as const;

function themeColors(names: readonly string[] = TOKENS): string[] {
  const cs = getComputedStyle(document.documentElement);
  return names.map((n) => cs.getPropertyValue(n).trim()).filter(Boolean);
}

/** Fire one burst. `colorTokens` overrides the default palette with other CSS custom properties. */
export async function popConfetti(opts: Options = {}, colorTokens?: readonly string[]): Promise<void> {
  if (typeof window === "undefined" || prefersReducedMotion()) return;
  try {
    const { default: confetti } = await import("canvas-confetti");
    await confetti({
      particleCount: 90,
      spread: 70,
      origin: { y: 0.7 },
      colors: themeColors(colorTokens),
      disableForReducedMotion: true,
      zIndex: 90,
      ...opts,
    });
  } catch {
    /* decorative only */
  }
}
