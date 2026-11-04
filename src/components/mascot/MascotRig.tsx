"use client";
/* eslint-disable react-hooks/immutability -- three.js AnimationAction/Object3D instances are mutable by design; they are not React state */
/**
 * One GLB character: plays clips by `state` (idle loop, react/talk/win/lose one-shot with 250 ms crossfade),
 * follows the pointer with the `Head` bone (yaw ±20°, pitch ±10°, lerp 0.08), hover scale.
 * Asset contract: docs/MASCOT-3D-ASSET-SPEC.md.
 */
import { useAnimations, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Box3, Group, LoopOnce, LoopRepeat, Object3D, Vector3 } from "three";
import type { MascotState } from "@/lib/score";

const DRACO_PATH = "/draco/";
const MAX_YAW = (20 * Math.PI) / 180;
const MAX_PITCH = (10 * Math.PI) / 180;

export function MascotRig({
  url, state, pointer, hovered, onReady,
}: {
  url: string;
  state: MascotState;
  pointer: React.MutableRefObject<{ x: number; y: number }>;
  hovered: boolean;
  onReady?: () => void;
}) {
  const group = useRef<Group>(null);
  const { scene, animations } = useGLTF(url, DRACO_PATH, true);
  const { actions, names } = useAnimations(animations, group);
  const head = useMemo<Object3D | null>(() => {
    let found: Object3D | null = null;
    scene.traverse((o) => {
      if (!found && o.name === "Head") found = o;
    });
    return found;
  }, [scene]);

  // normalise scale: character height ≈ 1.8 units regardless of export scale
  const scale = useMemo(() => {
    const box = new Box3().setFromObject(scene);
    const size = new Vector3();
    box.getSize(size);
    return size.y > 0 ? 1.8 / size.y : 1;
  }, [scene]);

  useEffect(() => {
    scene.traverse((o) => {
      const m = o as Object3D & { castShadow?: boolean };
      if ("isMesh" in o) m.castShadow = true;
    });
    onReady?.();
  }, [scene, onReady]);

  // clip playback
  useEffect(() => {
    const idle = actions.idle;
    if (idle) {
      idle.reset().setLoop(LoopRepeat, Infinity).fadeIn(0.25).play();
    }
    return () => {
      idle?.fadeOut(0.25);
    };
  }, [actions]);

  useEffect(() => {
    if (state === "idle") return;
    const action = actions[state];
    const idle = actions.idle;
    if (!action) return; // clip missing in this GLB: stay idle (not an error)
    action.reset().setLoop(LoopOnce, 1).clampWhenFinished = false;
    idle?.crossFadeTo(action, 0.25, false);
    action.play();
    const dur = action.getClip().duration * 1000;
    const id = window.setTimeout(() => {
      if (idle) action.crossFadeTo(idle.reset().play(), 0.25, false);
    }, Math.max(200, dur - 250));
    return () => window.clearTimeout(id);
  }, [state, actions, names]);

  useFrame(() => {
    if (head) {
      const yaw = pointer.current.x * MAX_YAW;
      const pitch = pointer.current.y * MAX_PITCH;
      head.rotation.y += (yaw - head.rotation.y) * 0.08;
      head.rotation.x += (pitch - head.rotation.x) * 0.08;
    }
    const g = group.current;
    if (g) {
      const target = hovered ? scale * 1.03 : scale;
      g.scale.x += (target - g.scale.x) * 0.1;
      g.scale.y = g.scale.z = g.scale.x;
    }
  });

  return (
    <group ref={group} scale={scale}>
      <primitive object={scene} />
    </group>
  );
}
