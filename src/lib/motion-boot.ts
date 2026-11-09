/**
 * Inline boot script for scroll motion and the page loader (DESIGN_SYSTEM §7.3 rules 5-7; v2 UI 2026-11-10).
 * Runs before first paint as the first child of <body>:
 *  - marks <html data-motion="on" | "reduced"> and mirrors the OS setting live;
 *  - adds html.is-loading, which shows the server-rendered #loader (without JS the loader never appears);
 *  - fail-safes: if React never signals `data-motion-ready` within 4 s (blocked JS, failed hydration) motion flips to
 *    "off" and the loader is released; whatever happens, the loader is released after 15 s.
 * TODO(decision): when a Content-Security-Policy is introduced, allow this script by hash.
 */
export const MOTION_BOOT_SCRIPT = [
  "(function(){try{",
  "var d=document.documentElement,m=matchMedia('(prefers-reduced-motion: reduce)');",
  "function set(){d.dataset.motion=m.matches?'reduced':'on'}",
  "set();m.addEventListener('change',set);",
  "d.classList.add('is-loading');",
  "function release(){d.classList.remove('is-loading')}",
  "setTimeout(function(){if(!d.hasAttribute('data-motion-ready')){if(d.dataset.motion==='on')d.dataset.motion='off';release()}},4000);",
  "setTimeout(release,15000)",
  "}catch(e){}})();",
].join("");
