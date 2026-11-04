"use client";
import { useEffect, useState } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { MANIFEST_PATH } from "@/components/mascot/poses";
import type { MascotPose } from "@/types/domain";

export type MascotMode = "3d" | "2d" | "placeholder";

export interface MascotCapability {
  /** Final decision for this device/session. `placeholder` only via `?mascot=placeholder` (pipeline check). */
  mode: MascotMode;
  reducedMotion: boolean;
  /** Why 2D was chosen; empty when 3D. */
  reason: string;
  /** Poses that have a GLB according to the manifest. */
  available: ReadonlySet<MascotPose>;
  ready: boolean;
}

let manifestPromise: Promise<Set<MascotPose>> | null = null;

function loadManifest(): Promise<Set<MascotPose>> {
  if (!manifestPromise) {
    manifestPromise = fetch(MANIFEST_PATH, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { poses: [] }))
      .then((j: { poses?: unknown }) => new Set((Array.isArray(j.poses) ? j.poses : []).filter((p): p is MascotPose => typeof p === "string")))
      .catch(() => new Set<MascotPose>());
  }
  return manifestPromise;
}

function detect(reduced: boolean): { mode: MascotMode; reason: string } {
  if (typeof window === "undefined") return { mode: "2d", reason: "ssr" };
  const q = new URLSearchParams(window.location.search).get("mascot");
  if (q === "2d") return { mode: "2d", reason: "query" };
  if (reduced) return { mode: "2d", reason: "reduced-motion" };
  if (q === "placeholder") return { mode: "placeholder", reason: "" };
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData) return { mode: "2d", reason: "save-data" };
  if (typeof nav.deviceMemory === "number" && nav.deviceMemory < 4) return { mode: "2d", reason: "low-memory" };
  if (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency < 4) return { mode: "2d", reason: "low-cpu" };
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    if (!gl) return { mode: "2d", reason: "no-webgl2" };
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    return { mode: "2d", reason: "no-webgl2" };
  }
  return { mode: q === "3d" ? "3d" : "3d", reason: "" };
}

/** Decides 3D vs 2D once on the client and reacts to live reduced-motion changes (ARCHITECTURE §10.1, §10.4). */
export function useMascotCapability(): MascotCapability {
  const reduced = useReducedMotion();
  const [state, setState] = useState<MascotCapability>({ mode: "2d", reducedMotion: false, reason: "ssr", available: new Set(), ready: false });

  useEffect(() => {
    let alive = true;
    const { mode, reason } = detect(reduced);
    void loadManifest().then((available) => {
      if (alive) setState({ mode, reducedMotion: reduced, reason, available, ready: true });
    });
    return () => {
      alive = false;
    };
  }, [reduced]);

  return state;
}
