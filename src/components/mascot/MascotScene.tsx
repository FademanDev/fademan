"use client";
/**
 * Single R3F canvas per living mascot. Rendered only while the section is near the viewport
 * (`frameloop` switches to "never" off-screen), DPR ≤ 1.5, warm brass lighting, contact shadow.
 * Loaded through next/dynamic from Mascot3D so three.js never enters the initial bundle.
 */
import { Canvas } from "@react-three/fiber";
import { ContactShadows } from "@react-three/drei";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { MascotRig } from "@/components/mascot/MascotRig";
import { PlaceholderRig } from "@/components/mascot/PlaceholderRig";
import { MascotParticles } from "@/components/mascot/MascotParticles";
import type { MascotState } from "@/lib/score";

export interface MascotSceneProps {
  url: string | null; // null → placeholder rig
  state: MascotState;
  active: boolean;
  label: string;
  onReady: () => void;
  onError: (err: unknown) => void;
}

export default function MascotScene({ url, state, active, label, onReady, onError }: MascotSceneProps) {
  const pointer = useRef({ x: 0, y: 0 });
  const [hovered, setHovered] = useState(false);
  const fine = typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches;

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!fine) return;
      const r = e.currentTarget.getBoundingClientRect();
      pointer.current = {
        x: Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2)),
        y: Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) * 2)),
      };
    },
    [fine],
  );

  return (
    <div
      className="m3d-canvas"
      role="img"
      aria-label={label}
      onPointerMove={onPointerMove}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => {
        setHovered(false);
        pointer.current = { x: 0, y: 0 };
      }}
    >
      <Canvas
        frameloop={active ? "always" : "never"}
        dpr={[1, 1.5]}
        shadows
        gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}
        camera={{ position: [0, 1.1, 3.6], fov: 32 }}
        onCreated={({ gl }) => {
          gl.setClearColor(0x000000, 0);
        }}
      >
        {/* lighting per DESIGN_SYSTEM §7.1: warm brass key, cream fill, green rim */}
        <ambientLight intensity={0.35} />
        <directionalLight position={[2.5, 4, 3]} intensity={1.2} color="#e2c27f" castShadow shadow-mapSize={[1024, 1024]} />
        <directionalLight position={[-3, 2, 2]} intensity={0.4} color="#efe6d2" />
        <directionalLight position={[0, 2, -3]} intensity={0.3} color="#86d4a8" />
        <Suspense fallback={null}>
          <ErrorCatcher onError={onError}>
            {url ? <MascotRig url={url} state={state} pointer={pointer} hovered={hovered} onReady={onReady} /> : <PlaceholderReady state={state} pointer={pointer} onReady={onReady} />}
          </ErrorCatcher>
          <MascotParticles />
          <ContactShadows position={[0, 0, 0]} opacity={0.45} blur={2} scale={3} far={2} color="#10140f" />
        </Suspense>
      </Canvas>
    </div>
  );
}

function PlaceholderReady({ state, pointer, onReady }: { state: MascotState; pointer: React.MutableRefObject<{ x: number; y: number }>; onReady: () => void }) {
  useEffect(() => {
    onReady();
  }, [onReady]);
  return <PlaceholderRig state={state} pointer={pointer} />;
}

import { Component, type ReactNode } from "react";

class ErrorCatcher extends Component<{ onError: (e: unknown) => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
