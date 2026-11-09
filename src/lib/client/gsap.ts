"use client";
/**
 * GSAP for the v2 UI (owner-approved dependency 2026-11-10). Components import `gsap` from here. Scroll-linked
 * starts use IntersectionObserver (or the CSS Reveal system) instead of ScrollTrigger, because the page height keeps
 * changing as live data loads. Helpers below answer "may we animate?" synchronously in effects and handlers
 * (the React hook `useReducedMotion` is for render-time decisions).
 */
import { gsap } from "gsap";

export { gsap };

/** True when the OS asks for reduced motion (read live). */
export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** True on touch-first devices (v2 skips mouse parallax and tilt there). */
export function isTouchOnly(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(hover: none)").matches;
}
