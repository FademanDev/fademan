"use client";
/**
 * Floating particle background on one fixed 2D canvas behind the whole page (DESIGN_SYSTEM.md §6.2).
 * 2026-11-10: particle set ported from the owner's voxel-particles-v2.html: pills (signals + meme trading phrases),
 * rubber stamps, candlesticks and the emoji cast, each picked by weight (`w`, higher = more often).
 * Colours and the mono font come from the @theme tokens at runtime (no hex literals); sprites are drawn once to
 * offscreen canvases; the rAF loop stops while the tab is hidden; nothing renders under prefers-reduced-motion
 * (§7.3) or with Save-Data on. Currently not mounted (layout.tsx keeps it commented out, owner 2026-11-10).
 */
import { useEffect, useRef } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";

const CONFIG = {
  count: 26, // desktop particle count; mobile = count × mobileFactor
  speed: 0.32,
  parallax: 22, // px of pointer parallax at z = 1
  mobileWidth: 640,
  mobileFactor: 0.5,
  maxDpr: 1.5,
} as const;

/** @theme colour tokens read from the root element at runtime. */
type Tone = "--color-wrong" | "--color-right" | "--color-brass" | "--color-muted";
const RED: Tone = "--color-wrong";
const GREEN: Tone = "--color-right";
const BRASS: Tone = "--color-brass";
const MUTED: Tone = "--color-muted";

type Item =
  | { kind: "pill"; text: string; icon?: string; tone: Tone; w: number }
  | { kind: "stamp"; text: string; tone: Tone; w: number }
  | { kind: "candle"; up: boolean; w: number }
  | { kind: "emoji"; text: string; w: number };

// Same list and weights as voxel-particles-v2.html.
const ITEMS: readonly Item[] = [
  // core signals
  { kind: "pill", text: "WRONG", tone: RED, w: 10 },
  { kind: "pill", text: "DOWN", icon: "▼", tone: RED, w: 8 },
  { kind: "pill", text: "UP", icon: "▲", tone: GREEN, w: 8 },
  { kind: "pill", text: "RIGHT", tone: GREEN, w: 3 },
  { kind: "pill", text: "VOID", tone: MUTED, w: 2 },
  { kind: "pill", text: "$FADE", tone: BRASS, w: 7 },
  { kind: "pill", text: "FADED", tone: BRASS, w: 4 },
  { kind: "pill", text: "T+24H", icon: "⏳", tone: MUTED, w: 3 },
  // meme trading phrases
  { kind: "pill", text: "NGMI", tone: RED, w: 4 },
  { kind: "pill", text: "COPE", tone: RED, w: 3 },
  { kind: "pill", text: "HOPIUM", tone: GREEN, w: 3 },
  { kind: "pill", text: "BUY HIGH", tone: RED, w: 3 },
  { kind: "pill", text: "SELL LOW", tone: RED, w: 3 },
  { kind: "pill", text: "TRUST ME", tone: BRASS, w: 3 },
  { kind: "pill", text: "IT ONLY GOES UP", tone: BRASS, w: 2 },
  { kind: "pill", text: "FADE ME", tone: RED, w: 3 },
  { kind: "pill", text: "INVERSE", tone: BRASS, w: 2 },
  { kind: "pill", text: "TOP 10", icon: "🏆", tone: BRASS, w: 2 },
  { kind: "pill", text: "+1,250,000 $FADE", tone: BRASS, w: 2 },
  // rubber stamps (rare, loud)
  { kind: "stamp", text: "WRONG", tone: RED, w: 3 },
  { kind: "stamp", text: "LOCKED", tone: RED, w: 2 },
  { kind: "stamp", text: "0 CORRECT", tone: RED, w: 2 },
  { kind: "stamp", text: "100% WRONG", tone: RED, w: 2 },
  { kind: "stamp", text: "PAID", tone: BRASS, w: 2 },
  { kind: "stamp", text: "CERTIFIED", tone: BRASS, w: 1 },
  // candlesticks
  { kind: "candle", up: false, w: 5 },
  { kind: "candle", up: true, w: 3 },
  // emoji cast
  { kind: "emoji", text: "🤡", w: 5 },
  { kind: "emoji", text: "💀", w: 4 },
  { kind: "emoji", text: "📉", w: 4 },
  { kind: "emoji", text: "📈", w: 2 },
  { kind: "emoji", text: "🎩", w: 3 },
  { kind: "emoji", text: "🔮", w: 2 },
  { kind: "emoji", text: "⏳", w: 2 },
  { kind: "emoji", text: "🏆", w: 2 },
  { kind: "emoji", text: "🦀", w: 2 },
  { kind: "emoji", text: "🐓", w: 2 },
  { kind: "emoji", text: "🪂", w: 2 },
  { kind: "emoji", text: "💸", w: 2 },
  { kind: "emoji", text: "🧾", w: 1 },
  { kind: "emoji", text: "☎️", w: 1 },
  { kind: "emoji", text: "🫠", w: 1 },
];
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

interface Sprite {
  c: HTMLCanvasElement;
  w: number;
  h: number;
  /** Max starting rotation (radians) for this kind. */
  tilt: number;
  /** Pick weight. */
  weight: number;
}

interface Particle {
  sp: Sprite;
  /** 0 = far, 1 = near */
  z: number;
  scale: number;
  alpha: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  wob: number;
}

type Ctx = CanvasRenderingContext2D;

function roundRectPath(g: Ctx, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  if (typeof g.roundRect === "function") g.roundRect(x, y, w, h, r);
  else g.rect(x, y, w, h);
}

function newCanvas(w: number, h: number, dpr: number): { c: HTMLCanvasElement; g: Ctx } | null {
  const c = document.createElement("canvas");
  const g = c.getContext("2d");
  if (!g) return null;
  c.width = Math.ceil(w * dpr);
  c.height = Math.ceil(h * dpr);
  g.scale(dpr, dpr);
  return { c, g };
}

function measure(font: string, text: string): number {
  const g = document.createElement("canvas").getContext("2d");
  if (!g) return text.length * 12;
  g.font = font;
  return g.measureText(text).width;
}

function pillSprite(text: string, icon: string | undefined, color: string, mono: string, dpr: number): Omit<Sprite, "weight"> | null {
  const fs = 18;
  const pad = 14;
  const gap = 8;
  const font = `700 ${fs}px ${mono}`;
  const label = text.split("").join(" "); // hair-space letter-spacing
  const tw = measure(font, label);
  const iw = icon ? measure(font, icon) + gap : 0;
  const w = Math.ceil(tw + iw + pad * 2);
  const h = fs + 20;
  const made = newCanvas(w + 8, h + 8, dpr);
  if (!made) return null;
  const { c, g } = made;
  g.translate(4, 4);
  roundRectPath(g, 0, 0, w, h, h / 2);
  g.fillStyle = color;
  g.globalAlpha = 0.16; // tinted fill from the same token, no rgba literal
  g.fill();
  g.lineWidth = 1.4;
  g.strokeStyle = color;
  g.globalAlpha = 0.85;
  g.stroke();
  g.globalAlpha = 1;
  g.font = font;
  g.textBaseline = "middle";
  g.fillStyle = color;
  let x = pad;
  if (icon) {
    g.fillText(icon, x, h / 2 + 1);
    x += iw;
  }
  g.fillText(label, x, h / 2 + 1);
  return { c, w: w + 8, h: h + 8, tilt: 0.5 };
}

function stampSprite(text: string, color: string, mono: string, dpr: number): Omit<Sprite, "weight"> | null {
  const fs = 22;
  const pad = 16;
  const font = `800 ${fs}px ${mono}`;
  const label = text.split("").join(" ");
  const w = Math.ceil(measure(font, label) + pad * 2);
  const h = fs + 22;
  const made = newCanvas(w + 12, h + 12, dpr);
  if (!made) return null;
  const { c, g } = made;
  g.translate(6, 6);
  g.lineWidth = 3.5;
  g.strokeStyle = color;
  g.globalAlpha = 0.9;
  roundRectPath(g, 0, 0, w, h, 6);
  g.stroke();
  g.lineWidth = 1;
  g.globalAlpha = 0.5;
  roundRectPath(g, 4, 4, w - 8, h - 8, 4);
  g.stroke();
  g.globalAlpha = 0.95;
  g.font = font;
  g.textBaseline = "middle";
  g.textAlign = "center";
  g.fillStyle = color;
  g.fillText(label, w / 2, h / 2 + 1);
  return { c, w: w + 12, h: h + 12, tilt: 0.9 };
}

function candleSprite(up: boolean, color: string, dpr: number): Omit<Sprite, "weight"> | null {
  const w = 26;
  const h = 64;
  const made = newCanvas(w, h, dpr);
  if (!made) return null;
  const { c, g } = made;
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(w / 2, 2);
  g.lineTo(w / 2, h - 2);
  g.stroke(); // wick
  const bodyTop = up ? 26 : 12;
  const bodyH = up ? 26 : 30;
  g.globalAlpha = 0.9;
  roundRectPath(g, 5, bodyTop, w - 10, bodyH, 3);
  g.fill();
  return { c, w, h, tilt: 0.35 };
}

function emojiSprite(text: string, dpr: number): Omit<Sprite, "weight"> | null {
  const s = 52;
  const made = newCanvas(s, s, dpr);
  if (!made) return null;
  const { c, g } = made;
  g.font = `${s * 0.72}px ${EMOJI_FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, s / 2, s / 2 + 3);
  return { c, w: s, h: s, tilt: 0.6 };
}

function pick(sprites: Sprite[], total: number): Sprite {
  let r = Math.random() * total;
  for (const sp of sprites) {
    r -= sp.weight;
    if (r <= 0) return sp;
  }
  return sprites[0];
}

function spawn(sp: Sprite, W: number, H: number, initial: boolean): Particle {
  const z = Math.random();
  return {
    sp,
    z,
    scale: 0.5 + z * 0.75,
    alpha: 0.14 + z * 0.42,
    x: Math.random() * W,
    y: initial ? Math.random() * H : H + sp.h * 2,
    vy: -(0.25 + z * 0.9) * CONFIG.speed,
    vx: (Math.random() - 0.5) * 0.25,
    rot: (Math.random() - 0.5) * sp.tilt,
    vr: (Math.random() - 0.5) * 0.004,
    wob: Math.random() * Math.PI * 2,
  };
}

export function VoxelParticles() {
  const reduced = useReducedMotion();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (reduced || !root || !canvas) return;
    const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (nav.connection?.saveData) return; // [ASUMSI] same heuristic as useMascotCapability
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, CONFIG.maxDpr);
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    let alive = true;
    let raf = 0;
    let running = false;
    let W = 0;
    let H = 0;
    let sprites: Sprite[] = [];
    let total = 0;
    let particles: Particle[] = [];
    let mx = 0;
    let my = 0;
    let tx = 0;
    let ty = 0;

    const buildSprites = () => {
      const rootStyle = getComputedStyle(document.documentElement);
      const fallbackColor = getComputedStyle(document.body).color; // cream
      const color = (t: Tone) => rootStyle.getPropertyValue(t).trim() || fallbackColor;
      const mono = rootStyle.getPropertyValue("--font-mono").trim() || "monospace";
      const list: Sprite[] = [];
      for (const it of ITEMS) {
        const sp =
          it.kind === "pill"
            ? pillSprite(it.text, it.icon, color(it.tone), mono, dpr)
            : it.kind === "stamp"
              ? stampSprite(it.text, color(it.tone), mono, dpr)
              : it.kind === "candle"
                ? candleSprite(it.up, color(it.up ? GREEN : RED), dpr)
                : emojiSprite(it.text, dpr);
        if (sp) list.push({ ...sp, weight: it.w });
      }
      sprites = list;
      total = list.reduce((a, s) => a + s.weight, 0);
    };

    const resize = () => {
      W = root.clientWidth;
      H = root.clientHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = W < CONFIG.mobileWidth ? Math.round(CONFIG.count * CONFIG.mobileFactor) : CONFIG.count;
      particles = sprites.length > 0 ? Array.from({ length: n }, () => spawn(pick(sprites, total), W, H, true)) : [];
    };

    const frame = () => {
      if (!running) return;
      ctx.clearRect(0, 0, W, H);
      mx += (tx - mx) * 0.05;
      my += (ty - my) * 0.05;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.wob += 0.01;
        p.x += p.vx + Math.sin(p.wob) * 0.12;
        p.y += p.vy;
        p.rot += p.vr;
        if (p.y < -p.sp.h * 2) {
          particles[i] = spawn(pick(sprites, total), W, H, false);
          continue;
        }
        if (p.x < -200) p.x = W + 100;
        else if (p.x > W + 200) p.x = -100;
        const ox = mx * CONFIG.parallax * p.z;
        const oy = my * CONFIG.parallax * p.z;
        ctx.save();
        ctx.translate(p.x + ox, p.y + oy);
        ctx.rotate(p.rot);
        ctx.scale(p.scale, p.scale);
        ctx.globalAlpha = p.alpha;
        ctx.drawImage(p.sp.c, -p.sp.w / 2, -p.sp.h / 2, p.sp.w, p.sp.h);
        ctx.restore();
      }
      raf = requestAnimationFrame(frame);
    };

    const start = () => {
      if (running || !alive) return;
      running = true;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };
    const onVisibility = () => (document.hidden ? stop() : start());
    const onMove = (e: MouseEvent) => {
      tx = (e.clientX / window.innerWidth - 0.5) * 2;
      ty = (e.clientY / window.innerHeight - 0.5) * 2;
    };

    const ro = new ResizeObserver(resize);
    ro.observe(root);
    document.addEventListener("visibilitychange", onVisibility);
    if (fine) window.addEventListener("mousemove", onMove, { passive: true });

    // Pills and stamps use the next/font mono family, so draw them only once the fonts are in.
    void document.fonts.ready.then(() => {
      if (!alive) return;
      buildSprites();
      resize();
      if (!document.hidden) start();
    });

    return () => {
      alive = false;
      stop();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      if (fine) window.removeEventListener("mousemove", onMove);
      ctx.clearRect(0, 0, W, H);
    };
  }, [reduced]);

  if (reduced) return null;
  return (
    <div ref={rootRef} className="voxel-particles" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
