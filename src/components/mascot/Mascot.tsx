"use client";
/**
 * Public mascot API (ARCHITECTURE §10.1): always renders the 2D WebP first (LCP), then — when the device is
 * capable, the pose has a GLB in the manifest (or `?mascot=placeholder`), and the section is near the viewport —
 * mounts the 3D scene and crossfades. Any 3D error falls back to 2D silently (one console.warn).
 */
import { useCallback, useState } from "react";
import { Mascot2D, type MascotSize } from "@/components/mascot/Mascot2D";
import { Mascot3D } from "@/components/mascot/Mascot3D";
import { glbPath } from "@/components/mascot/poses";
import { useMascotCapability } from "@/components/mascot/useMascotCapability";
import { useInView } from "@/hooks/useInView";
import type { MascotState } from "@/lib/score";
import type { MascotPose } from "@/types/domain";

export interface MascotProps {
  pose: MascotPose;
  alt: string;
  size: MascotSize;
  /** Living (rig/3D) or a plain image. Non-3D sections pass false. */
  live?: boolean;
  state?: MascotState;
  priority?: boolean;
  chips?: boolean;
  /** Bump to trigger a one-shot react. */
  reactKey?: number;
  className?: string;
  children?: React.ReactNode;
}

let warned = false;

export function Mascot({ pose, alt, size, live = true, state = "idle", priority, chips, reactKey, className, children }: MascotProps) {
  const cap = useMascotCapability();
  const { ref, inView } = useInView<HTMLDivElement>("100% 0px");
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  const wants3d = live && cap.ready && !failed && (cap.mode === "placeholder" || (cap.mode === "3d" && cap.available.has(pose)));
  const url = cap.mode === "placeholder" ? null : glbPath(pose);
  const liveRig = live && !cap.reducedMotion;

  const onError = useCallback((err: unknown) => {
    if (!warned) {
      console.warn("[mascot] 3D failed, using 2D fallback:", err);
      warned = true;
    }
    setFailed(true);
  }, []);
  const onReady = useCallback(() => setReady(true), []);
  const showReady = ready && wants3d;

  return (
    <div ref={ref} className={`m3d-frame mascot-live ${showReady ? "ready" : ""} ${className ?? ""}`} data-mode={wants3d ? (cap.mode === "placeholder" ? "placeholder" : "3d") : "2d"}>
      <Mascot2D pose={pose} alt={alt} size={size} live={liveRig} active={inView && liveRig && !showReady} priority={priority} chips={chips} reactKey={reactKey} />
      {wants3d && inView && <Mascot3D url={url} state={state} active={inView} label={alt} onReady={onReady} onError={onError} />}
      {wants3d && cap.mode === "placeholder" && <span className="m3d-badge">placeholder rig</span>}
      {children}
    </div>
  );
}
