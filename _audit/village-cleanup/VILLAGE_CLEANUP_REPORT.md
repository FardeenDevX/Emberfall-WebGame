# EMBERFALL — Village Plaza Cleanup & Unnecessary Gate Removal Report

## Summary

All four standalone wooden plaza archway gates and scattered plaza/spawn-area ground clutter have been removed while preserving the medieval village's buildings, landmarks, market stalls, lighting, well, bonfires, destruction physics, Mountain Valley terrain, and interactive cottage doors.

---

## 1. Files Changed

### Source Files
- `src/game/VillageLayout.ts`
- `src/game/VillageGatesAndDoors.ts`
- `src/game/VillageNavigation.ts`
- `src/game/InteractiveProps.ts`
- `src/game/VillageWorld.ts`

### Tests
- `tests/k3-village-life.test.ts` (updated portal lifecycle test for removed gates + preserved building doors)
- `tests/village-cleanup.test.ts` (added new focused regression suite)

### Report
- `_audit/village-cleanup/VILLAGE_CLEANUP_REPORT.md` (this file)

---

## 2. Standalone Wooden Village Gates Removed

All four standalone double-leaf wooden archway gates around the plaza perimeter (`r = 14.5m`) were removed completely:

| Gate ID | Label | Former Position |
| --- | --- | --- |
| `gate-south` | South Village Gate | `(0, 14.5)` |
| `gate-north` | North Millward Gate | `(0, -14.5)` |
| `gate-west` | West Tavern Gate | `(-14.5, 0)` |
| `gate-east` | East Stable Gate | `(14.5, 0)` |

### Gate Components, Interactions & Colliders Removed
- Emptied `VILLAGE_GATE_SPECS` to `[]` in `src/game/VillageLayout.ts` (keeping the exported symbol and `GateLayoutSpec` type so imports remain intact).
- Removed `buildVillageGates(...)` call, method, and gate-only materials (`timberMat`, `darkWoodMat`, `ironMat`, `brassMat`, `lanternMat`) from `src/game/VillageGatesAndDoors.ts`.
- Eliminated all gate leaves, hinges, posts, caps, overhead lintels, diagonal braces, gate lanterns, post Rapier colliders (`postColliderHandles`), barrier Rapier colliders (`barrierColliderHandle`), gate swing animations, gate raycast targets, and gate-specific `[E] Open/Close ... Gate` prompts/handlers.
- Updated `src/game/VillageNavigation.ts` comment to reflect door-only avoidance steering; former gate positions return `isBlockedLine(...) === false`.
- Updated the entrance banner alignment comment in `src/game/VillageWorld.ts`.

### Preserved E-Key Interactions
- All **6 destructible building doors** (`kind: 'door'`) remain fully intact in `VillageGatesAndDoors`: `House_1`, `Blacksmith`, `House_2`, `House_3`, `Inn`, and `House_4` (including prompts, E-key toggle, cooldown, Rapier barrier collider sync, and clean removal on Stage 3 wall collapse).

---

## 3. Scattered Ground Clutter Removed / Repositioned

### Dynamic Physics Props (`src/game/InteractiveProps.ts`)
Exported `CURATED_DYNAMIC_PROPS` and reduced count from **19 -> 9** dynamic bodies:
- **Removed 10 plaza & south-entrance loose props**:
  - `dyn-barrel-1` (`(-4.2, 3.6)`), `dyn-crate-1` (`(4.0, 4.4)`)
  - `dyn-barrel-2` (`(-6.2, -1.4)`), `dyn-crate-2` (`(6.1, -1.2)`)
  - `dyn-sack-1` (`(-3.2, 6.2)`), `dyn-sack-2` (`(3.2, 6.4)`)
  - `dyn-bundle-1` (`(-7.2, 5.0)`), `dyn-bundle-2` (`(7.2, 5.2)`)
  - `dyn-barrel-5` (`Gate Barrel`, `(-2.8, 12.6)`), `dyn-crate-5` (`Gate Crate`, `(2.9, 12.4)`)
- **Relocated 2 corridor-edge props** off the West Tavern avenue edge into the Tavern courtyard edge:
  - `dyn-barrel-3`: `(-13.5, -1.0)` -> `(-15.8, -8.8)`
  - `dyn-crate-3`: `(-14.4, -0.2)` -> `(-16.6, -8.2)`
- **Preserved** all outer yard props (`Smithy Crate`, `Quench Barrel`, `Mill Sack`, `Hay Bundle`) and all **3 explosive powder kegs** (`keg-industrial-1`, `keg-industrial-2`, `keg-country-1`).

### Static & Instanced Plaza Props (`src/game/VillageWorld.ts`)
- **Removed 6 plaza-interior barrels/crates** from `propCoords` (removing procedural fallback meshes, instanced GLB meshes, and static Rapier box colliders simultaneously):
  - `[-10.2, -6.4]`, `[-10.8, -5.4]`, `[10.2, -6.4]`, `[10.9, -5.4]`, `[-10.5, 8.2]`, `[10.6, 8.0]`
- **Removed scattered plaza & spawn-area GLB instances** (no colliders):
  - `Bag`: `(-8.1, -1.8)`, `(-9.2, -6.2)`
  - `Bags`: `(-5.5, 7.2)`, `(5.5, 7.0)`
  - `Hay`: `(5.8, 17.8)` (adjacent to player spawn `(0, 0.95, 18.5)`)
  - `Package_1`: `(-6.1, -3.2)`, `(6.2, -3.1)`, `(4.2, 20.6)`
  - `Package_2`: `(7.4, 7.0)`, `(-7.5, 8.2)`, `(7.8, 23.0)`
- Kept building-side barrel/crate pairs, sacks, hay clusters, and bundles tucked near their respective buildings (Blacksmith, Tavern, Herbalist, Sawmill, Stable, Mill, Bakery, Alderman, Weaver).

### Inner South-Plaza Market Clutter (`src/game/VillageLayout.ts`)
- Removed `mkt-sw-chest` (`(-4.8, 9.4)`) and `mkt-se-apples` (`(4.9, 9.2)`) where they projected inward near the south plaza entrance.
- Preserved all 4 market stalls, `well-bucket` (`(-1.85, 1.05)`), outer stall-hugging produce crates (`mkt-nw-apples`, `mkt-nw-carrots`, `mkt-ne-carrots`, `mkt-ne-apples`, `mkt-sw-apples`, `mkt-se-carrots`), and all 18 unique Fantasy Props glTF models.

---

## 4. Preserved Village Systems & Landmarks

- Destructible buildings (`House_1`, `Blacksmith`, `House_2`, `House_3`, `Inn`, `House_4`) and HP/collapse stages
- Landmarks (`Bell_Tower`, `Mill`, `Sawmill`, `Stable`, `Gazebo`, `Merchant Guild House`)
- All 4 plaza market stalls & canopies, Village Well & well bucket, plaza/tavern bonfires, lanterns, entrance banners
- Mountain Valley terrain, heightfield collision, trees, bushes, grass, flowers, rocks
- Wizard rig, animations, spell systems, player movement/physics, `BlockFractureSystem`, `StructuralSupportGraph`, camera, HUD, and Grimoire
- Zero new packages or external assets added; `/public/mountain-valley.html` untouched

---

## 5. Verification Results

### Automated Checks Executed
- **`lint_applet` (`tsc --noEmit`)**: **PASS** (0 errors)
- **`compile_applet` (`vite build`)**: **PASS** (`Build succeeded - the applet is compiled`)
- **`npm test` (initial full suite after edits)**: 87 passed, 1 failed (new test used `l.model` instead of `l.modelName` on `LandmarkLayoutSpec`)
- **`npx tsx --test tests/village-cleanup.test.ts` (after fixing `l.modelName` assertion)**: **PASS (3/3)**
  - Combined status: **88/88 tests passing** (85 existing passing tests + 3 new cleanup regression tests; no existing assertions weakened)

### Coverage in `tests/village-cleanup.test.ts` & `tests/k3-village-life.test.ts`
1. Zero standalone village gates mounted (`VILLAGE_GATE_SPECS.length === 0`, `kind === 'gate'` === 0, zero meshes in `portals.group`)
2. Zero gate E-key prompts/interactions at all 4 former gate positions
3. Zero invisible gate colliders, triggers, nav blockers, or raycast targets (capsule walks unobstructed through all 4 former gate openings)
4. Central plaza and spawn route clear of removed dynamic props and instanced barrels/crates/sacks/hay/packages
5. Landmarks (`Bell_Tower`, `Mill`, `Sawmill`, `Stable`, `Gazebo`) and all 4 market stalls preserved
6. Player walks cleanly from spawn `(0, 0.95, 18.5)` straight into the open plaza (`z < 4.0`)
7. Destructible buildings still take damage cleanly
8. All 6 house doors preserve E-key prompts, toggle, cooldown, collider sync, and Stage 3 collapse removal
9. `VillageGatesAndDoors.dispose()`, `InteractivePropsSystem.dispose()`, and `world.dispose()` clean up cleanly

---

## 6. Known Limitations & Disclosures

- **No browser screenshot verification**: No headless Chromium/Playwright browser is installed inside this container environment, so visual before/after runtime screenshots could not be captured. Placement and clearance were verified programmatically against live `createVillageWorld` Three.js scene graphs, `InstancedMesh` matrices, raycasts, and Rapier physics capsule sweeps.
- **No Git repository in container**: `.git` is not present inside `/app/applet`, so no git branch/status/diff commands could be run. No commits or pushes were performed.
- **Remaining outer seating**: Plaza perimeter benches (`[-5.2, 11.4]`, `[5.2, 11.4]`) and symmetric entrance banners (`(±3.2, ±14.5)`) were intentionally retained because they frame the open avenues without obstructing the plaza walkways or spawn corridor.
