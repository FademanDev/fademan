"use client";
/**
 * Floating pill/emoji particle background on one fixed 2D canvas behind the whole page (DESIGN_SYSTEM.md §6.2,
 * owner request 2026-11-09, ported from the owner's voxel-particles.html prototype). Colours and the mono font come
 * from the @theme tokens at runtime (no hex literals); sprites are drawn once to offscreen canvases; the rAF loop
 * stops while the tab is hidden; nothing renders under prefers-reduced-motion (§7.3) or with Save-Data on.
 */
import { useEffect, useRef } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";

const CONFIG = {
  count: 24, // desktop particle count; mobile = count × mobileFactor
  speed: 0.35,
  parallax: 22, // px of pointer parallax at z = 1
  emojiRatio: 0.28,
  mobileWidth: 640,
  mobileFactor: 0.55,
  maxDpr: 2,
} as const;

interface LabelSpec {
  text: string;
  icon: string;
  /** @theme colour token read from the root element at runtime. */
  token: "--color-wrong" | "--color-right" | "--color-brass";
}

const LABELS: readonly LabelSpec[] = [
  { text: "WRONG", icon: "", token: "--color-wrong" },
  { text: "DOWN", icon: "▼", token: "--color-wrong" },
  { text: "UP", icon: "▲", token: "--color-right" },
  { text: "$FADE", icon: "", token: "--color-brass" },
];
const EMOJIS: readonly string[] = ["💀", "🤡"];
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

interface Sprite {
  c: HTMLCanvasElement;
  w: number;
  h: number;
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

function makePillSprite(l: LabelSpec, color: string, font: string, dpr: number): Sprite | null {
  const c = document.createElement("canvas");
  const g = c.getContext("2d");
  if (!g) return null;
  const fs = 20;
  const pad = 14;
  const gap = 8;
  const f = `700 ${fs}px ${font}`;
  g.font = f;
  const label = l.text.split("").join(" "); // hair-space letter-spacing
  const tw = g.measureText(label).width;
  const iw = l.icon ? g.measureText(l.icon).width + gap : 0;
  const w = Math.ceil(tw + iw + pad * 2);
  const h = fs + 22;
  c.width = (w + 8) * dpr;
  c.height = (h + 8) * dpr;
  g.scale(dpr, dpr);
  g.translate(4, 4);
  g.beginPath();
  g.roundRect(0, 0, w, h, h / 2);
  g.fillStyle = color;
  g.globalAlpha = 0.18; // tinted fill from the same token, no rgba literal
  g.fill();
  g.globalAlpha = 0.85;
  g.lineWidth = 1.6;
  g.strokeStyle = color;
  g.stroke();
  g.globalAlpha = 1;
  g.font = f;
  g.textBaseline = "middle";
  g.fillStyle = color;
  let x = pad;
  if (l.icon) {
    g.fillText(l.icon, x, h / 2 + 1);
    x += iw;
  }
  g.fillText(label, x, h / 2 + 1);
  return { c, w: w + 8, h: h + 8 };
}

function makeEmojiSprite(e: string, dpr: number): Sprite | null {
  const c = document.createElement("canvas");
  const g = c.getContext("2d");
  if (!g) return null;
  const s = 56;
  c.width = s * dpr;
  c.height = s * dpr;
  g.scale(dpr, dpr);
  g.font = `${s * 0.75}px ${EMOJI_FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(e, s / 2, s / 2 + 3);
  return { c, w: s, h: s };
}

function spawn(sprites: Sprite[], labelCount: number, W: number, H: number, initial: boolean): Particle {
  const isEmoji = sprites.length > labelCount && Math.random() < CONFIG.emojiRatio;
  const sp = isEmoji
    ? sprites[labelCount + Math.floor(Math.random() * (sprites.length - labelCount))]
    : sprites[Math.floor(Math.random() * labelCount)];
  const z = Math.random();
  return {
    sp,
    z,
    scale: 0.55 + z * 0.75,
    alpha: 0.18 + z * 0.55,
    x: Math.random() * W,
    y: initial ? Math.random() * H : H + sp.h * 2,
    vy: -(0.25 + z * 0.9) * CONFIG.speed,
    vx: (Math.random() - 0.5) * 0.25,
    rot: (Math.random() - 0.5) * 0.5,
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
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, CONFIG.maxDpr);
    const fine = window.matchMedia("(pointer: fine)").matches;
    let alive = true;
    let raf = 0;
    let running = false;
    let W = 0;
    let H = 0;
    let sprites: Sprite[] = [];
    let labelCount = 0;
    let particles: Particle[] = [];
    let mx = 0;
    let my = 0;
    let tx = 0;
    let ty = 0;

    const buildSprites = () => {
      const rootStyle = getComputedStyle(document.documentElement);
      const fallbackColor = getComputedStyle(document.body).color; // cream
      const font = rootStyle.getPropertyValue("--font-mono").trim() || "monospace";
      const pills = LABELS.map((l) => makePillSprite(l, rootStyle.getPropertyValue(l.token).trim() || fallbackColor, font, dpr));
      const emojis = EMOJIS.map((e) => makeEmojiSprite(e, dpr));
      const list = pills.filter((s): s is Sprite => s !== null);
      labelCount = list.length;
      sprites = [...list, ...emojis.filter((s): s is Sprite => s !== null)];
    };

    const resize = () => {
      W = root.clientWidth;
      H = root.clientHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = W < CONFIG.mobileWidth ? Math.round(CONFIG.count * CONFIG.mobileFactor) : CONFIG.count;
      particles = labelCount > 0 ? Array.from({ length: n }, () => spawn(sprites, labelCount, W, H, true)) : [];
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
          particles[i] = spawn(sprites, labelCount, W, H, false);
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

    // Sprites use the next/font mono family, so draw them only once the fonts are in.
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
