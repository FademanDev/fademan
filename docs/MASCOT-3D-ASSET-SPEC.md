# FADEMAN — Mascot 3D asset spec

| | |
|---|---|
| Version | v0.1 · 2026-11-04 |
| Audience | 3D artist or whoever generates the models; the site developer |
| Status | Contract. The site already loads these files when they exist; no code change is needed |

## 1. What is needed

Twelve characters, one glTF 2.0 binary (`.glb`) per character, dropped into `public/assets/mascot/3d/` and listed in `public/assets/mascot/3d/manifest.json`. Ten characters have a finished 2D illustration in `public/assets/mascot/2d/<pose>.webp`, which is the visual source of truth. Two characters (`headset`, `lazy`) have no illustration yet; their 2D art must be made first, in the same style, before a model.

The site works fully without any GLB: every mascot slot shows the WebP with a CSS "living" rig. When a GLB for a pose is present and listed in the manifest, the 3D version replaces the WebP automatically on capable devices.

| File | Character (caption on the site) | 2D source |
|---|---|---|
| `classic.glb` | Fademan Classic — senior broker, bowler hat, tie that points down; on the phone | `2d/classic.webp` |
| `confident.glb` | The Confident Clown — arms wide open, laughing | `2d/confident.webp` |
| `analyst.glb` | The Failed Analyst — chin in hand, watching a red chart | `2d/analyst.webp` |
| `crystal.glb` | The Crystal Ball Trader — magnifying glass over a chart under a glass dome | `2d/crystal.webp` |
| `hall.glb` | Hall of Wrong — hugging a trophy | `2d/hall.webp` |
| `paper.glb` | The Paper Trader — cheering at a falling chart | `2d/paper.webp` |
| `waiting.glb` | The Waiting Clown — holding an hourglass | `2d/waiting.webp` |
| `rules.glb` | House Rules Fademan — pointing at a House Rules scroll | `2d/rules.webp` |
| `crab.glb` | Inverse Crab — crab with a sign showing both arrows | `2d/crab.webp` |
| `rooster.glb` | Wrong Direction Rooster — weathervane rooster | `2d/rooster.webp` |
| `headset.glb` | Call Desk Fademan — headset, taking calls | **no 2D yet** (brief) |
| `lazy.glb` | Lazy Broker | **no 2D yet** (brief); placement on the site still open |

## 2. File contract

| Item | Requirement |
|---|---|
| Format | glTF 2.0 binary (`.glb`), embedded textures. Draco or Meshopt compression welcome; the loader has both decoders |
| Size | ≤ 1.5 MB per file |
| Geometry | ≤ 30 000 triangles per character (target 15 000). One mesh or a few; no separate props as extra files |
| Units / scale | 1 unit = 1 m. Character height **1.8 units** (crab and rooster ~1.0), measured bounding box |
| Origin / pivot | At the feet, centred (x = 0, z = 0, y = 0 is the floor) |
| Axes | +Y up, **−Z forward** (the character faces the camera when the camera looks down −Z … i.e. standard glTF forward) |
| Rig | Skeleton with a bone named exactly **`Head`** (pointer-follow rotates it). Optional `Neck`, `Spine`. Max 60 bones, max 4 influences per vertex |
| Textures | PBR metal/rough. Max 2048 px, ideally one 1024 px atlas; PNG/JPEG inside the GLB (KTX2 optional). No transmission/clearcoat/sheen |
| Materials | Palette of the 2D art: felt green `#0f2620`, brass `#c9a45c`, cream `#efe6d2`, red `#e2604f`, green `#86d4a8`. Unlit look is fine; the scene adds warm key light |
| Props | Phone, hourglass, trophy, scroll, magnifying glass, sign are part of the character mesh |

## 3. Animation clips (names are exact, lower-case)

| Clip | Length | Loop | What happens |
|---|---|---|---|
| `idle` | 4–8 s | yes | Breathing (±1.5 % scale on the chest), small sway, occasional blink. Must loop seamlessly |
| `react` | 0.4–0.8 s | no | Quick surprise or nod on hover/tap; returns to the idle pose at the last frame |
| `talk` | 1–2 s | no | Mouth/hand gesture as if speaking (hero speech bubble, Call Desk ticket change) |
| `win` | 1–2 s | no | Celebration (used when the user is *wrong*, Fademan wins). Ends in idle pose |
| `lose` | 1–2 s | no | Deflation / head drop (used when the user is right). Ends in idle pose |

Rules: every clip ends on the same rest pose as `idle` frame 0 so crossfades (250 ms) look clean. No root motion (the character stays on its origin). 30 fps sampling is enough. Extra clips are ignored.

## 4. Manifest

`public/assets/mascot/3d/manifest.json` lists which poses have a model. Only listed poses load in 3D.

```json
{ "poses": ["classic", "paper"] }
```

Add a pose name once its `.glb` passes the checklist. Removing a name instantly falls the site back to 2D for that pose.

## 5. Making models from the 2D art

1. **Reference**: use the WebP as the front view. Keep proportions (big head, small body), the bowler hat, red nose, pinstripe suit, brass details.
2. **Image-to-3D**: Meshy, Tripo or Rodin can produce a first mesh from a single front image. Expect to clean it in Blender: fix the back, remove floating pieces, re-topologise to ≤ 30k triangles, bake one texture.
3. **Rig**: Mixamo auto-rig works for the humanoid poses; rename the head bone to `Head`. Crab and rooster need a simple custom rig (body + sign/vane + legs).
4. **Animate**: block the five clips in Blender (or retarget Mixamo "idle", "excited", "defeated" and trim). Name the NLA tracks exactly.
5. **Export**: Blender → glTF Binary, +Y up, "Apply modifiers", "Compress" (Draco), include animations, materials "Export". Verify in https://gltf-viewer.donmccurdy.com: clips listed, height ≈ 1.8, origin at feet.
6. **Deliver**: copy to `public/assets/mascot/3d/<pose>.glb`, add the pose to `manifest.json`, open the site with a WebGL device. No code change is needed.

## 6. Acceptance checklist (per file)

- [ ] Opens in the glTF viewer without warnings; one scene; animations `idle`, `react`, `talk`, `win`, `lose` present and named exactly.
- [ ] Bone `Head` exists and rotates the head.
- [ ] ≤ 30k triangles, ≤ 1.5 MB, textures ≤ 2048 px.
- [ ] Height within 10 % of spec; origin at feet; faces forward.
- [ ] Looks like the WebP from the front at the site's camera angle.
- [ ] On the site: 2D shows first, then crossfades to 3D; `?mascot=2d` and `prefers-reduced-motion` still show the WebP; no console errors.

## 7. Placeholder on the site

Until real models exist, the site includes a clearly marked procedural placeholder (`src/components/mascot/PlaceholderRig.tsx`: a capsule body with a sphere head and a bone named `Head`) that is only shown when the URL has `?mascot=placeholder`. It exists to verify the animation pipeline (clip crossfade, pointer follow, win/lose triggers), not to represent the character.
