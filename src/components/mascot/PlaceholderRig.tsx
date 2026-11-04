"use client";
/**
 * PLACEHOLDER — procedural stand-in used ONLY with `?mascot=placeholder` to verify the animation pipeline
 * (state changes, pointer-follow on a `Head` node, win/lose triggers). It is not the character.
 */
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group } from "three";
import type { MascotState } from "@/lib/score";

export function PlaceholderRig({ state, pointer }: { state: MascotState; pointer: React.MutableRefObject<{ x: number; y: number }> }) {
  const root = useRef<Group>(null);
  const head = useRef<Group>(null);
  const t = useRef(0);
  const phase = useRef(0);

  useFrame((_, dt) => {
    t.current += dt;
    const r = root.current;
    const h = head.current;
    if (!r || !h) return;
    // idle breathing + sway
    r.scale.y = 1 + Math.sin(t.current * 1.6) * 0.015;
    r.rotation.z = Math.sin(t.current * 0.7) * 0.03;
    // state gestures
    if (state === "react") phase.current = Math.min(1, phase.current + dt * 3);
    else phase.current = Math.max(0, phase.current - dt * 3);
    r.position.y = phase.current * 0.08 + (state === "win" ? Math.abs(Math.sin(t.current * 6)) * 0.12 : 0);
    const droop = state === "lose" ? 0.35 : 0;
    // pointer follow on the Head node: yaw ±20°, pitch ±10°, lerp 0.08
    const yaw = pointer.current.x * 0.35;
    const pitch = pointer.current.y * 0.17 + droop;
    h.rotation.y += (yaw - h.rotation.y) * 0.08;
    h.rotation.x += (pitch - h.rotation.x) * 0.08;
    if (state === "talk") h.scale.setScalar(1 + Math.abs(Math.sin(t.current * 10)) * 0.04);
    else h.scale.setScalar(1);
  });

  return (
    <group ref={root} name="PLACEHOLDER">
      {/* body: felt-green capsule */}
      <mesh position={[0, 0.7, 0]} castShadow>
        <capsuleGeometry args={[0.32, 0.8, 8, 16]} />
        <meshStandardMaterial color="#16352c" roughness={0.8} />
      </mesh>
      {/* bowler-hat brim + crown on the Head node */}
      <group ref={head} name="Head" position={[0, 1.5, 0]}>
        <mesh castShadow>
          <sphereGeometry args={[0.3, 24, 24]} />
          <meshStandardMaterial color="#efe6d2" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.02, 0.3]}>
          <sphereGeometry args={[0.07, 16, 16]} />
          <meshStandardMaterial color="#e2604f" />
        </mesh>
        <mesh position={[0, 0.28, 0]}>
          <cylinderGeometry args={[0.36, 0.36, 0.03, 24]} />
          <meshStandardMaterial color="#10140f" />
        </mesh>
        <mesh position={[0, 0.4, 0]}>
          <cylinderGeometry args={[0.22, 0.24, 0.24, 24]} />
          <meshStandardMaterial color="#10140f" />
        </mesh>
      </group>
      {/* brass tie */}
      <mesh position={[0, 1.0, 0.3]} rotation={[0.2, 0, 0]}>
        <boxGeometry args={[0.08, 0.5, 0.02]} />
        <meshStandardMaterial color="#c9a45c" metalness={0.4} roughness={0.4} />
      </mesh>
    </group>
  );
}
