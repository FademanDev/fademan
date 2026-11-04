"use client";
/** Lazy wrapper: three/R3F/drei load only here, via next/dynamic (ssr: false), when a section is near the viewport. */
import dynamic from "next/dynamic";
import type { MascotSceneProps } from "@/components/mascot/MascotScene";

const Scene = dynamic(() => import("@/components/mascot/MascotScene"), { ssr: false, loading: () => null });

export function Mascot3D(props: MascotSceneProps) {
  return <Scene {...props} />;
}
