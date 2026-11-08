/**
 * Inline boot script for scroll motion (DESIGN_SYSTEM §7.3 rules 5-7). Runs before first paint as the first child of
 * <body> and marks <html data-motion="on" | "reduced">; mirrors the OS setting live. If React never signals
 * `data-motion-ready` within 4 s (blocked JS, failed hydration) it flips to "off" so nothing stays hidden.
 * TODO(decision): when a Content-Security-Policy is introduced, allow this script by hash.
 */
export const MOTION_BOOT_SCRIPT = [
  "(function(){try{",
  "var d=document.documentElement,m=matchMedia('(prefers-reduced-motion: reduce)');",
  "function set(){d.dataset.motion=m.matches?'reduced':'on'}",
  "set();m.addEventListener('change',set);",
  "setTimeout(function(){if(d.dataset.motion==='on'&&!d.hasAttribute('data-motion-ready'))d.dataset.motion='off'},4000)",
  "}catch(e){}})();",
].join("");
