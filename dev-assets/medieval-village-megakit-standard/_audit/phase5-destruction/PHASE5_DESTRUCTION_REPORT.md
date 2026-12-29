# Emberfall Phase 5 — Advanced Block Destruction Polish Report

Date: 2026-12-26  
Scope: Surgical quality, physics, material, support-graph, and pooling upgrades to the existing `BlockFractureSystem` across all 6 destructible buildings (`House_1`, `Blacksmith`, `House_2`, `House_3`, `Inn`, `House_4`).

---

## Changed Files

- `src/game/BlockFractureSystem.ts` (upgraded existing system in place; preserved all exported APIs)
- `tests/block-fracture.test.ts` (added Phase 5 regression tests)
- `dev-assets/medieval-village-megakit-standard/_audit/phase5-destruction/PHASE5_DESTRUCTION_REPORT.md` (new report)

No protected systems were modified (`Wizard.gltf`/skeleton, movement, camera, spell costs/cooldowns, village layout, terrain, mountain valley environment, building registries, building HP values, or `VillageBuildings.ts`).

---

## Key Improvements

### 1. Deterministic Running-Bond Masonry & Variation
- Added deterministic FNV-1a seeded variation (`deterministicUnit`) producing subtle per-block dimensional variation (`±8%` X/Z, `±6%` Y) with zero `Math.random()`.
- Applied running-bond horizontal stagger on odd `masonry` and `chimney_brick` courses while clamping within section bounds so intact building silhouettes remain unchanged.
- Refined `classifySectionKind()` so timber-framed `wall_` sections (`House_1`, `Blacksmith`, `House_3`, `House_4`) fracture into thin plaster slabs framed by timber corner beams, while stone `wall_` sections (`House_2`, `Inn`, and authored stone GLB walls) fracture into heavy rectangular masonry blocks.

### 2. Shared Procedural Exposed-Surface Textures & 5 Distinct Material Geometries
- Generated 6 compact shared `128×128` procedural `CanvasTexture`s once per `BlockFractureSystem` (reused across all 6 houses, disposed cleanly in `dispose()`):
  - `masonry` — uneven ashlar stone/brick with mortar joints and chipped speckles.
  - `plaster` — lime plaster slab with hairline cracks and grit edges.
  - `beam` — oak timber plank grain and split-end bevels.
  - `roof_tile` — overlapping terracotta tile ridges.
  - `chimney_brick` — smaller running-bond hearth bricks with ash mortar and soot.
  - `cavity` — deep warm charred interior rubble texture (replacing flat black cubes).
- Added 5 shared material-specific geometries scaled cleanly against per-block Rapier `halfExtents`:
  - `masonryGeo`, `plasterGeo` (thin slab capped at `≤ 0.14 m` half-thickness), `beamGeo`, `roofTileGeo`, `chimneyBrickGeo`, plus `cavityGeo`.
- Preserved per-building sampled color tints and progressive charring factor across damage stages 0–5.

### 3. Material-Specific Resistance & Localized Outward Impulses
- Added exported `BLOCK_MATERIAL_PROFILES` defining distinct `maxHealth`, `blastResistance`, `impulseScale`, `roughness`, `metalness`, and `surfaceMaterial`:
  - `masonry`: `42 HP`, `1.00` resistance, `0.72` impulse scale
  - `beam`: `30 HP`, `0.88` resistance, `0.82` impulse scale
  - `chimney_brick`: `26 HP`, `0.78` resistance, `0.88` impulse scale
  - `plaster`: `20 HP`, `0.62` resistance, `1.08` impulse scale
  - `roof_tile`: `16 HP`, `0.55` resistance, `1.18` impulse scale
- Blended actual outward vector (`normalize(block.worldCenter - impactOrigin)`) with surface normal (`0.68 / 0.32`) and clamped impulse force (`MAX_BLOCK_IMPULSE_FORCE = 14`) to prevent uncontrolled Rapier explosions.
- Transformed world-space normals into building-local space when recessing breach cavity meshes so rotated buildings align cleanly.

### 4. Multi-Support Dependency Graph & Progressive Chimney Collapse
- Upgraded cross-section support wiring so elevated roof tiles, upper walls, gables, and chimney bases link to up to **2 nearest lower supporting nodes** (reducing premature single-brick distant collapses).
- Kept chimney courses chained bottom-up (`iy - 1 -> iy`), tagging unsupported chimney bricks as `tier = 3` with course-progressive delays (`gridCoord[1] * 0.085 s`) so chimneys visibly crumble downward course by course.

### 5. Performance & Mesh Object Pooling (RTX 2050 4 GB Target)
- Added `blockMeshPool` (`MAX_POOLED_BLOCK_VISUALS = 48`) so evicted, distance-cleaned, and reset block `THREE.Mesh` instances are recycled instead of reallocated.
- Reused 6 tiny shared `128×128` textures and 6 shared `BoxGeometry` instances across all 6 destructible houses.
- Maintained strict Rapier active debris caps, simplified cuboid collision shapes, distance cleanup (`68 m`), and sleeping dynamic bodies via `DebrisManager` (`persistAsRubble: true`, `noSelfCollision: true`).
- Exposed `pooledBlockVisuals` on `BlockSystemStats`.

---

## Verification Results

- `tsc --noEmit` (`lint_applet`): **0 errors**
- Production build (`compile_applet`): **Succeeded**
- Full automated test suite (`npm run test`): **85 / 85 passed (`0 failed`)**
- Asset integrity check (`npx tsx scripts/check-assets.ts --check-dist`): run immediately alongside this report.
- All 6 destructible houses verified (`House_1` 235 HP, `Blacksmith` 260 HP / `≥ 10` sections, `House_2` 295 HP, `House_3` 210 HP, `Inn` 360 HP, `House_4` 175 HP).
- Simultaneous 6-house Fireball stress test confirmed strict debris caps, distinct reused geometries, mesh pooling (`pooledBlockVisuals > 0`), and clean reset/disposal.

## Environment Limitations

- Headless verification environment has no physical GPU or browser viewport; real visual rendering inspection and measured RTX 2050 4 GB FPS/VRAM timings were not captured here.
- No Git repository exists in the workspace; nothing was committed or pushed.
