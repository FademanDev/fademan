"use client";
/** ≤ 24 slow brass/cream points drifting around the character (DESIGN_SYSTEM §7.1). */
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { BufferGeometry, Float32BufferAttribute, Points } from "three";

/** Deterministic point cloud (seeded LCG) so render stays pure and layout is stable across renders. */
function buildGeometry(count: number): BufferGeometry {
  let seed = 1337;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const g = new BufferGeometry();
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (rnd() - 0.5) * 2.4;
    pos[i * 3 + 1] = rnd() * 2.2;
    pos[i * 3 + 2] = (rnd() - 0.5) * 1.2;
    const brass = rnd() < 0.6;
    col[i * 3] = brass ? 0.79 : 0.94;
    col[i * 3 + 1] = brass ? 0.64 : 0.9;
    col[i * 3 + 2] = brass ? 0.36 : 0.82;
  }
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  return g;
}

export function MascotParticles({ count = 24 }: { count?: number }) {
  const ref = useRef<Points>(null);
  const geometry = useMemo(() => buildGeometry(count), [count]);

  useFrame((_, dt) => {
    const p = ref.current;
    if (!p) return;
    const attr = p.geometry.getAttribute("position") as Float32BufferAttribute;
    for (let i = 0; i < count; i++) {
      let y = attr.getY(i) + dt * 0.08;
      if (y > 2.3) y = 0;
      attr.setY(i, y);
      attr.setX(i, attr.getX(i) + Math.sin(y * 2 + i) * dt * 0.02);
    }
    attr.needsUpdate = true;
  });

  return (
    <points ref={ref} geometry={geometry}>
      <pointsMaterial size={0.035} vertexColors transparent opacity={0.8} depthWrite={false} />
    </points>
  );
}
