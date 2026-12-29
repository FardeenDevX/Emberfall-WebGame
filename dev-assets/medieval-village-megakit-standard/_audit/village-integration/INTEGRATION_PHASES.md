# EMBERFALL — Phased Village Integration Roadmap

> **Purpose:** Turn this read-only audit into a low-risk, reversible, step-by-step implementation sequence where every phase has explicit dependencies, deliverables, risks, mitigations, and acceptance gates.

---

## Recommended Execution Order

```text
Phase A (Pipeline & Shared Cache)
   │
   ├──► Phase B (Static Cottage @ -12, 36)
   │       │
   │       └──► Phase C (Static Merchant House @ -38, -22)
   │               │
   │               └──► Phase D (Texture KTX2 / Corner LOD / Dressing)
   │                       │
   │                       └──► Phase E (Optional: Blacksmith house-2 Migration, Feature-Flagged)
   │                               │
   │                               └──► Phase F (Local RTX 2050 Perf & Regression Sign-Off)
```

---

## Phase A — Runtime Asset Pipeline & Shared MegaKit Cache
- **Goal:** Prepare shared optimized textures and `VillageAssets.ts` caching/merging infrastructure *before* mounting any MegaKit building in the village.
- **Prerequisites:** Local Windows workspace with full `176`-GLTF pack (specifically `Roof_RoundTiles_6x6.gltf`).
- **Tasks:**
  1. Write `scripts/prepare-megakit-buildings.ts` (mirroring `scripts/prepare-medieval-village-assets.ts` conventions):
     - Export deduplicated `19` MegaKit textures downscaled `2048² → 1024²` (keep `T_VineLeaf_png.png` `512²`) to `public/assets/environment/medieval-village/megakit/textures/`.
     - Bake `Static_Cottage_01.glb` and `Static_Merchant_01.glb` merged by material with external texture URIs (no embedded duplicate PNGs!).
  2. Add `createMegaKitResourceCache()` (`internTexture` + `internMaterial`) and `mergeStaticBuildingByMaterial()` to `src/game/VillageAssets.ts`.
  3. Update `scripts/check-assets.ts` run to validate new GLBs and external URIs.
- **Risk:** Wrong colorSpace on `_Normal`/`_ORM` maps makes bricks look washed out or glossy.
  - **Mitigation:** Enforce `THREE.NoColorSpace` on all non-`BaseColor` maps inside `internTexture()`.
- **Acceptance Gate:** `scripts/check-assets.ts` passes; `public/assets/environment/medieval-village/megakit/` contains `19` textures totaling `<= 16 MB`; `bun run test` passes unchanged.

---

## Phase B — Integrate Static Residential Cottage (`static-cottage-01`)
- **Goal:** Place **Southway Cottage** at `(-12.0, 0, 36.0)`, `rotY = -π/2` (facing East onto Grand South Avenue).
- **Tasks:**
  1. Register `static-cottage-01` (`keepoutRadius: 5.6`, `destructible: false`) in `VillageLayout.ts` (either inside `LANDMARK_PLACEMENTS` or a shared static array consumed by `isPointNearAnyStructure`, `VillageNavigation`, and `BuildingDestructionRegistry`).
  2. Mount `Static_Cottage_01.glb` in `VillageWorld.ts` with `1` static box collider (`3.15 × 3.0 × 3.15`), contact shadow, `castShadow = false` on floor/glass.
  3. Measure & record exact `Roof_RoundTiles_6x6.gltf` triangle count.
- **Risk:** Local door axis accidentally rotated backward away from the road.
  - **Mitigation:** Verified `-Z` door rotated by `-π/2` faces `(+1, 0, 0)` (East). Confirm visually from spawn `(0, 18.5)` looking south-west.
- **Acceptance Gate:** Cottage sits flush on `y = 0`; door faces Grand South Avenue; `0` trees/bushes/rocks displaced; `terrain-landscaping.test.ts` + `k35-k4-k5.test.ts` + `quality-correction.test.ts` pass.

---

## Phase C — Integrate Two-Storey Merchant House (`static-merchant-01`)
- **Goal:** Place **Merchant Guild House** at `(-38.0, 0, -22.0)`, `rotY = +0.35 rad` (balcony facing SE toward Tavern Hall & E–W Avenue).
- **Tasks:**
  1. Register `static-merchant-01` (`keepoutRadius: 7.4`, `destructible: false`) in `VillageLayout.ts`.
  2. Mount `Static_Merchant_01.glb` using the **same** 19-texture cache (`+0 MB` texture VRAM!) with `3` static box colliders (hall, balcony deck, exterior stair).
  3. Confirm the single bush at `3.1 m` is automatically cleared by `isPointNearAnyStructure()`.
  4. Verify `MI_Vine` renders crisp cutout (`alphaTest: 0.45`, `depthWrite: true`, no black rectangles or sorting flicker) and `MI_WindowGlass` stays transparent without casting shadows.
- **Risk:** Distant corner `(-45.6, -25.2)` approaches flat plateau rim (`R = 52.09 m` vs `58.0 m`).
  - **Mitigation:** `+5.91 m` margin verified mathematically; verify no ground slope clips under the west awning forecourt.
- **Acceptance Gate:** Both Cottage + Merchant render with **`<= 19` unique MegaKit textures** and **`~16` combined draw calls**; `bun run test` passes; NPCs steer cleanly around both buildings.

---

## Phase D — Optimization, Nature Texture Pass & Environmental Dressing
- **Goal:** Maximize RTX 2050 headroom and knit the two new buildings seamlessly into Emberfall's existing road & district art.
- **Tasks:**
  1. Decimate `Corner_ExteriorWide_Brick.gltf` (`2,882 → ~350–500` tris) or add distance LOD beyond `30 m` (saves `~19k–20k` tris when Blacksmith is included).
  2. Downscale the existing oversized nature-expansion bark normals (`BirchTree_Bark_Normal.png` `8.5 MB`, `MapleTree_Bark_Normal.png` `7.7 MB`, `NormalTree_Bark_Normal.png` `5.9 MB`) to `1024²`.
  3. Optionally encode the `19` MegaKit maps to KTX2/Basis (`~20–28 MB` est. VRAM).
  4. Add gentle connecting footpaths/cobble aprons (Cottage east door → N–S Avenue; Merchant SE balcony/awning → E–W Avenue) + 2–3 reused props (fence segment, crates/barrels, optional lantern).
- **Acceptance Gate:** Zero visual regressions; measurable reduction in load payload and GPU memory on target laptop.

---

## Phase E — Optional Blacksmith (`house-2`) Destructible Exterior Migration
- **Goal:** Replace the visual shell of existing destructible `house-2` (`Blacksmith.glb`) at `(22.0, -22.0)` with the Phase 2 Brick Blacksmith Workshop — **keeping `HOUSE_BLUEPRINTS.length === 6` and NO duplicate blacksmith**.
- **Tasks:** Follow `BLACKSMITH_MIGRATION_SAFETY_PLAN.md` strictly:
  1. Bake `Blacksmith_MegaKit.glb` with the 10 `section_<key>` nodes.
  2. Gate behind `USE_MEGAKIT_BLACKSMITH` flag (keep `Blacksmith.glb` untouched for instant rollback).
  3. Clone only lightweight material wrappers per building so charring stays isolated to `house-2`.
  4. Reconcile chimney smoke offset (`lx: -2.65, ly: 9.25, lz: -1.35`) and `BLACKSMITH_SUPPORT_GRAPH.chimney.supportedBy`.
  5. Check/nudge `barrel-1` `(16.5, -18.5)` and `banner-5` `(18.0, -16.5)` if touching the `+1.89 m` deeper apron.
  6. Update `tests/medieval-village.test.ts:549` doorway probe if door center shifts.
- **Risk:** Breaking Stage 0→5 collapse cascade, floorboard fitting, or recessed doorway raycasts.
- **Mitigation:** Feature flag rollback + full checklist in `BLACKSMITH_MIGRATION_SAFETY_PLAN.md`.
- **Acceptance Gate:** Every item on the Blacksmith Migration Verification Checklist passes + full `bun run test` passes.

---

## Phase F — Local RTX 2050 Verification & Sign-Off
- **Goal:** Collect real hardware measurements (cannot be performed in this headless container).
- **Tasks:**
  1. Run dev server / built preview locally on AMD Ryzen 7 7435HS + RTX 2050 (4 GB VRAM).
  2. Capture FPS (idle, walking, orbiting all 3 MegaKit buildings, destroying `house-2`), `renderer.info` calls/tris/textures/geometries, Task Manager VRAM, and cold load time.
  3. Visually inspect seams, shadows, vine alpha cutouts, window glass reflections, road aprons, and dusk fog blending at close (`6 m`), mid (`20 m`), and plaza overview (`45 m`) distances.
  4. Verify dispose/reload produces zero texture or geometry leaks.
- **Acceptance Gate:** User visual sign-off + `>= 60 FPS` target at 1080p Medium/High + VRAM comfortably `< 2.5 GB`.
