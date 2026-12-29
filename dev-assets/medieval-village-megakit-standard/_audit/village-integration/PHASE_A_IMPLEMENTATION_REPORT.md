# EMBERFALL — PHASE A STATIC BUILDING INTEGRATION REPORT

Date: 2026-12-26  
Scope: Phase A (Static Building Integration + GLTF Texture Loading Error Fix)  
Git Status: No repository initialized (`.git` absent); nothing committed or pushed.

---

## 1. Executive Summary

| Deliverable | Status | Details |
|---|---|---|
| **GLTF Texture Loading Errors (10 runtime errors)** | **FIXED** | Added cross-GLTF URL-deduplicating texture loader (`createCachedAssetLoader`) backed by `THREE.TextureLoader` with retry-once + bounded `loadMedievalAssetBatch` concurrency (`maxConcurrency = 6`). Eliminated the ~108-request parallel `ImageBitmapLoader` burst. |
| **Merchant Guild House (`static-merchant-01`)** | **INTEGRATED** | Mounted at approved primary position `(-38.0, 0, -22.0)`, `rotY = 0.35 rad` (SSE) in Northwest Trade Quarter. Exact 29 GLTFs / 145 modular pieces preserved, merged by material into ~9–11 draw calls, 3 static oriented box colliders, contact shadow, NPC obstacle avoidance. |
| **Southway Cottage (`static-cottage-01`)** | **BLOCKED (External Asset Missing)** | Registered as metadata only (`status: 'blocked_missing_asset'`) at approved coordinates `(-12.0, 0, 36.0)`, `rotY = -Math.PI / 2` (East). **Missing `Roof_RoundTiles_6x6.gltf` and `Roof_RoundTiles_6x6.bin`** — absent from `dev-assets/` and all `.zip` archives. Not fabricated or silently substituted. |
| **Runtime Asset Pipeline** | **COMPLETE** | Reproducible script `scripts/prepare-megakit-assets.mjs` copied only the 29 Merchant GLTFs + 29 BINs + 19 runtime-optimized textures into `public/assets/environment/medieval-village/megakit/glTF/`. Original `2048²` PNGs in `dev-assets/` remain untouched. |
| **Core Protections** | **100% INTACT** | Zero changes to `House_1`, `Blacksmith`, `House_2`, `House_3`, `Inn`, `House_4`, building health/destruction stages, `StructuralSupportGraph.ts`, debris/Rapier detachment, or wizard/controls/camera. No duplicate Blacksmith created. |

---

## 2. GLTF Texture Loading Errors — Root Cause & Fix

All 10 reported textures existed on disk with exact case and passed CRC32 + `zlib` decompression:
- `Bark_NormalTree.png`, `Bark_NormalTree_Normal.png` (`quaternius-stylized-nature`, loaded 2× concurrently)
- `T_Trim_Props_ORM.png`, `T_Trim_Props_Normal.png`, `T_Trim_Cloth_BaseColor.png`, `T_Trim_Cloth_ORM.png`, `T_Trim_Furniture_Normal.png`, `T_Trim_Furniture_ORM.png`, `T_Trim_Furniture_BaseColor.png`, `T_Trim_Metal_Normal.png` (`fantasy-props`, 20 GLTFs issuing **108 simultaneous loads for only 12 unique `2048×2048` PNGs**, totaling ~246 MB HTTP burst).

**Fix in `src/game/VillageAssets.ts` & `src/game/VillageWorld.ts`**:
1. `createCachedAssetLoader()` attaches a `DeduplicatingTextureLoader` handler via `THREE.LoadingManager.addHandler(/\.(png|jpe?g|webp)(\?.*)?$/i, ...)` so `GLTFLoader` deduplicates in-flight texture promises by resolved URL, clones `THREE.Texture` wrappers sharing a single underlying `THREE.Source`, retries once on transient errors (`200 ms`), and disposes cleanly on `world.dispose()`.
2. `loadMedievalAssetBatch()` now enforces bounded concurrency (`maxConcurrency = 6`, backwards-compatible default).
3. Shared-managed textures are marked (`__sharedCacheManaged`) so disposing individual props never prematurely disposes another prop's `THREE.Source`.

---

## 3. Approved Placements & Spatial Validation

### A. Merchant Guild House (`static-merchant-01`) — Active
- **Position**: `(-38.0, 0, -22.0)`
- **Orientation**: `rotY = 0.35 rad` (`+20.1°`, front balcony faces SSE)
- **District**: Northwest Trade Quarter
- **Keepout Radius**: `7.4 m`
- **Terrain**: `groundHeightAt === 0` at center and all 4 rotated corners (`max R = 52.09 m`, `+5.91 m` inside `flatPlateauRadius = 58 m`).
- **Clearances**: Tavern Hall `25.10 m`, Bell Tower `24.74 m`, all other houses/landmarks well above keepout thresholds; spawn distance `> 25 m`.
- **Vegetation Impact**: `0` trees displaced, `0` rocks displaced, **`1` bush auto-cleared** (`64 → 63` instanced bushes), **`3` grass tufts auto-cleared** (`274 → 271`).
- **Physics Colliders** (3 static oriented boxes):
  - Main hall: local `[0.0, 4.5, 0.0]`, half `[4.1, 4.5, 4.1]`
  - Balcony deck: local `[1.0, 3.05, 5.0]`, half `[4.0, 0.15, 1.0]`
  - East stair: local `[5.0, 1.8, 0.0]`, half `[1.0, 1.8, 3.1]`
- **Destructibility**: Non-destructible (`destructible: false`, raycast tag `{ kind: 'prop', propName: 'Merchant Guild House', surfaceMaterial: 'stone' }`).
- **NPC Avoidance**: Added to `LANDMARK_OBSTACLES` in `src/game/VillageNavigation.ts`.

### B. Southway Cottage (`static-cottage-01`) — Blocked Pending Missing Asset
- **Position**: `(-12.0, 0, 36.0)`, East (`rotY = -Math.PI / 2`), Grand South Avenue.
- **Status**: `blocked_missing_asset` (metadata only; **not mounted**).
- **Missing Files**: `Roof_RoundTiles_6x6.gltf` and `Roof_RoundTiles_6x6.bin`.
- **Unblock Step**: Supply `Roof_RoundTiles_6x6.gltf` (+ `.bin`) from the local Windows MegaKit export under `dev-assets/medieval-village-megakit-standard/glTF/`, re-run `scripts/prepare-megakit-assets.mjs` extended with the cottage manifest, and mount through the same `StaticMegaBuildings.ts` pipeline.

---

## 4. Runtime Asset Optimization (Merchant Guild House)

Generated via `node scripts/prepare-megakit-assets.mjs` into `public/assets/environment/medieval-village/megakit/glTF/` (sibling layout matching `scripts/check-assets.ts` conventions; `dev-assets/` originals untouched):

| Asset Class | Count | Original Disk Size | Runtime Disk Size | Savings |
|---|---|---|---|---|
| GLTF JSON | 29 | 100 KB | 75 KB | 25.0% |
| BIN Geometry | 29 | 714 KB | 714 KB | 0.0% |
| PNG Textures (18× `2048² → 1024²`, 1× `T_VineLeaf_png.png` kept `512²`) | 19 | **48.39 MB** | **12.05 MB** | **75.1%** |

- Normal/ORM/Roughness maps resized with `-filter Triangle -strip` preserving linear pixel means (`T_Brick_Normal.png` mean `(49.94%, 49.94%, 94.22%) → (49.75%, 49.74%, 94.00%)`).
- BaseColor maps resized with `-filter Lanczos -strip`; alpha channels preserved (`PNG32`) on `T_RoundTiles_BaseColor.png` and `T_RoundTiles_Normal.png`.
- **GPU/VRAM Honesty Note**: File-size and resolution reductions are verified on disk. Live browser WebGL draw-call timing and actual GPU VRAM usage were **not measured** in this headless environment (`NO_BROWSER_BIN`, `NO_GPU_DRI`).

---

## 5. Performance & Draw-Call Batching

- `mergeStaticBuildingByMaterial()` batches the 145 modular Merchant Guild House pieces by `(material, castShadow)` bucket into **~11 draw calls** (9 unique materials, `castShadow = false` on `Floor_Brick`, `MI_WindowGlass`, `MI_Vine`) instead of 230+ unmerged meshes.
- `MI_Vine` preserves cutout transparency (`alphaTest = 0.45`, `DoubleSide`, `transparent = false`).
- `MI_WindowGlass` preserves glass transparency (`opacity = 0.42`, `depthWrite = false`, `DoubleSide`).

---

## 6. Files Added / Modified

- **Added**:
  - `scripts/prepare-megakit-assets.mjs`
  - `public/assets/environment/medieval-village/megakit/glTF/*` (29 GLTFs, 29 BINs, 19 optimized PNGs)
  - `src/game/StaticMegaBuildings.ts` (exact 29 `FILES` + 145 `PLACEMENTS` from `merchant-prototype/index.html`)
  - `tests/phase-a-static-buildings.test.ts`
  - `dev-assets/medieval-village-megakit-standard/_audit/village-integration/PHASE_A_IMPLEMENTATION_REPORT.md`
- **Modified**:
  - `src/game/VillageAssets.ts`
  - `src/game/VillageLayout.ts`
  - `src/game/VillageNavigation.ts`
  - `src/game/VillageWorld.ts`
  - `tests/nature-expansion.test.ts` (updated bush count `64 → 63` and grass count `274 → 271` matching vegetation auto-cleared by Merchant Guild House)

---

## 7. Verification Status

- `npm run lint` (`tsc --noEmit`): **PASS** (0 errors)
- `npm run build` (`vite build`): **PASS**
- `npx tsx scripts/check-assets.ts --check-dist`: **PASS** (see final run summary)
- `npm run test`: **72 / 72 PASS** (all core building destruction tests, Wizard tests, nature tests, and `tests/phase-a-static-buildings.test.ts` pass; 0 regressions)
