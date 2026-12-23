# EMBERFALL — Nature Expansion Changelog

This archive contains only the code changes and tests for the first Quaternius Stylized Nature expansion implemented in the Google AI Studio workspace. It has **not** been synchronized with any external/local Windows repository.

## Files Included

1. `src/game/VillageWorld.ts` — Complete updated file.
2. `tests/nature-expansion.test.ts` — Complete unit test file covering loading, fallback, and cleanup behavior.
3. `NATURE_EXPANSION_CHANGELOG.md` — This changelog.

## Exact Code Changes (`src/game/VillageWorld.ts`)

- Added `NATURE_EXPANSION_BASE = '/assets/environment/quaternius-stylized-nature-expansion'`.
- Hoisted `addNatureTree()` out of `treeModelsReady` so existing and expansion trees share identical placement (`groundHeightAt(x, z)`), rotation (`phase * 1.7`), scaling, shadow flags (`!isSoftwareGl`), resource tracking (`trackObjectResources(tree, track, maxAniso)`), destructible tagging (`tagObj()`), and `natureSwayNodes` registration.
- Added helpers:
  - `pickUnusedIndex(length, ratio, used)` — deterministically selects non-overlapping replacement indexes.
  - `hidePineInstance(index)` — hides procedural pine trunk + 3 cone layers at the chosen index.
  - `hideOakInstance(index)` — hides procedural oak trunk + 4 canopy clusters at the chosen index.
- Added `expansionTreeModelsReady` (`Promise.allSettled`) loading `DeadTree_1.gltf`, `BirchTree_1.gltf`, and `MapleTree_1.gltf` independently with per-model failure handling.
- Narrowed `bushReplacementIndexes` from `{4, 12, 20, 30, 40}` to `{4, 20, 30}` so `Bush_Large_Flowers.gltf` can occupy indexes `12` and `40` without duplicating existing common/flowering bush placements.
- Added `largeFlowerBushReady` loading `Bush_Large_Flowers.gltf` independently and mounting at indexes `12` and `40` with `groundHeightAt(x, z)` alignment, `trackObjectResources()`, and `natureSwayNodes` registration.
- Recorded valid (cleared) positions from the existing deterministic 320-position meadow tuft loop (`274` valid positions) without altering coordinates, clearance rules, or procedural fallback visuals.
- Added `grassExpansionReady` loading `Grass_Large.gltf`, baking `sourceMesh.matrixWorld` into a cloned `BufferGeometry`, disposing the unbaked template geometry, tracking the geometry/material/textures (with `THREE.DoubleSide` and `maxAniso`), and creating **one single `THREE.InstancedMesh`** with `36` evenly spaced meadow positions (`castShadow = false`, `receiveShadow = false`, no physics colliders, not added to `collidableTargets`).
- Included `expansionTreeModelsReady`, `largeFlowerBushReady`, and `grassExpansionReady` in `VillageWorldHandles.ready`.

## Replacement Indexes

### Trees (Existing colliders reused; zero duplicate physics colliders)
- Existing preserved:
  - `Pine_1.gltf`: pine indexes `18`, `51` (of `75`)
  - `CommonTree_1.gltf`: broadleaf indexes `13`, `32` (of `45`)
- Expansion added:
  - `DeadTree_1.gltf`: pine index **`34`** (`x = 25.07, z = -78.40, scale = 0.95`, `surfaceMaterial: 'wood'`, label `'Dead Tree'`)
  - `BirchTree_1.gltf`: broadleaf index **`7`** (`x = 63.35, z = -53.20, scale = 1.00`, `surfaceMaterial: 'foliage'`, label `'Birch Tree'`)
  - `MapleTree_1.gltf`: broadleaf index **`23`** (`x = 61.18, z = -82.00, scale = 1.00`, `surfaceMaterial: 'foliage'`, label `'Maple Tree'`)

### Flowering Bushes
- Existing preserved (`Bush_Common.gltf` / `Bush_Common_Flowers.gltf`): indexes **`4`, `20`, `30`**
- Expansion added (`Bush_Large_Flowers.gltf`):
  - Index **`12`** (`x = 16.76, z = 27.26`)
  - Index **`40`** (`x = -58.68, z = 12.49`)

### Meadow Grass
- Existing procedural `tuftInst`: `320` instances (`274` passing clearance rules).
- Expansion added (`Grass_Large.gltf`): **`36`** deterministically distributed valid positions upgraded into **1 single `THREE.InstancedMesh`**, hiding only the replaced procedural tuft cones after load succeeds.

## Loading & Fallback Behavior

- Uses the existing `GLTFLoader` instance and `assetUrl()` helper.
- Every optional expansion load (`DeadTree_1`, `BirchTree_1`, `MapleTree_1`, `Bush_Large_Flowers`, `Grass_Large`) runs independently and catches failures gracefully without unhandled promise rejections.
- Procedural trees, bushes (indexes `12` and `40`), and meadow grass cones are **not** hidden ahead of time; they are hidden via `hideInstance()` only after the corresponding GLTF loads successfully and `!disposed`.
- Failure of any expansion model leaves its procedural fallback visible and does not affect existing `Pine_1`, `CommonTree_1`, `Bush_Common`, or `Bush_Common_Flowers` loading.

## Cleanup & Resource Management

- Before mounting any resolved expansion model, each promise checks `if (disposed)`.
- If the world was already disposed while loads were in flight, `disposeLoadedScene(gltf.scene)` disposes all geometries, materials, and textures and mounts nothing to `group`.
- Mounted expansion trees and bushes register all geometries, materials, and textures via `trackObjectResources(..., track, maxAniso)` (deduplicated through `trackedDisposables` `Set`).
- For `Grass_Large`, the baked `BufferGeometry` clone, material, and textures are tracked via `track()`, and the unbaked source geometry is disposed immediately.

## Performance & Gameplay Preservation

- No changes were made to `VillageBuildings.ts`, `BuildingDestructionRegistry.ts`, `StructuralSupportGraph.ts`, `ExplosionSystem.ts`, `FireballSystem.ts`, `PhysicsWorld.ts`, house structural sections/HP, colliders, player controls, spells, UI, HUD, or layout/roads.
- Zero extra dynamic lights, zero extra physics colliders, zero per-frame allocations added.
- Additional draw-call estimate when all 5 assets load: **+1** for `Grass_Large` (`InstancedMesh`) plus **1–2** per mesh primitive across 3 trees and 2 bushes (~**7–11** total).

## Verification Results (Google AI Studio Workspace)

- `bun run test`: **57/57 passed** (`0` failed, 31.2s — includes all 54 prior tests + 3 new tests in `tests/nature-expansion.test.ts`).
- `bun run lint` (`tsc --noEmit`): **0 errors**.
- `GITHUB_PAGES=true bun run build`: **succeeded** in 4.61s.
- `compile_applet`: **succeeded**.
- `git diff --check`: not run (no `.git` directory in this workspace).

## Workspace Limitation Note

`public/assets/environment/quaternius-stylized-nature-expansion/` was not present in the Google AI Studio workspace during implementation. On-disk verification of the 5 GLTF files, their `.bin` sidecars, converted 8-bit normal maps, and live WebGL visual verification (scale, grounding, foliage shading, sway) should be completed after copying these files into your local `feat/village-asset-expansion` branch.
