# EMBERFALL — Blacksmith (`house-2`) Migration Safety Plan

> **Objective:** Upgrade the exterior visual fidelity of the **existing destructible Blacksmith Forge (`house-2`, `Blacksmith.glb`)** at `(22.0, -22.0)` using the Phase 2 Brick Blacksmith Workshop prototype (`66` modular MegaKit pieces) **without adding a duplicate building** and **without breaking any structural destruction, physics, charring, smoke, or test contract**.

---

## 1. Current `house-2` Baseline Contract (Verified from Source)

| Property | Current Value | Source File |
| --- | --- | --- |
| Building ID / Name / Model | `'house-2'` / `'Blacksmith Forge'` / `'Blacksmith'` | `src/game/VillageLayout.ts:76–87` |
| Position / Rotation / Keepout | `(22.0, 0, -22.0)`, `rotY = -0.25 rad`, `keepoutRadius = 6.6 m` | `src/game/VillageLayout.ts:81–86` |
| Destruction Spec | `destructible: true`, `maxHealth: 260`, `DEFAULT_STAGE_THRESHOLDS` (`0.85/0.65/0.45/0.25/0`) | `src/game/BuildingDestructionRegistry.ts:83–94` |
| Section Count | `10` total: **`plinth`** (permanent) + **`9` destructible** (`wall_front`, `wall_back`, `wall_left`, `wall_right`, `roof_front`, `roof_back`, `roof_tile_front`, `roof_tile_back`, `chimney`) | `StructuralSupportGraph.ts:76–112`, `Blacksmith.glb` |
| Single-Storey Flag | **No `upper_*` sections** | `StructuralSupportGraph.ts:77` |
| Current GLB Size / Complexity | `10.89 × 9.06 × 9.19 m`, `7,659` tris, `48` prims, `8` mats, `0` PNGs (`758.1 KB`) | Binary GLB parse |
| Floorboards | `16` interior destructible wooden planks scaled from `computeGroundWallBox()` (`y = 0.65..2.45 m`) | `src/game/VillageAssets.ts:106–130, 319–342` |
| Wall Colliders | `3` vertex-calibrated horizontal slices per wall (`12` wall boxes total), inset `0.26 m`, `halfThick = 0.16 m` | `src/game/VillageAssets.ts:374–453` |
| Charring / Damage Feedback | Per-building cloned `damageMaterials` darkening (`0.82 → 0.66 → 0.48 → 0.32 → 0.20`) | `src/game/VillageBuildings.ts:313–318` |
| Smoke Plume Offset | `{ modelName: 'Blacksmith', lx: -2.2, ly: 8.8, lz: -1.2 }` (**rear-left**) | `src/game/VillageWorld.ts:2282` |

### Critical Source Discrepancies Discovered During Audit
1. **Chimney side mismatch (existing codebase!):**
   - `StructuralSupportGraph.ts:83, 104` documents `Blacksmith.glb` chimney at **rear-right `(+1.08, 7.51, -2.58)`** with `supportedBy: ['wall_back', 'wall_right', 'roof_back']`.
   - `VillageWorld.ts:2282` emits smoke at **rear-left `(-2.2, 8.8, -1.2)`**.
   - **Workshop prototype** has its **main forge flue on rear-left** (`CH-W1..W3` at `(-2.65, 0..8.6, -1.35)` + hearth buttress `(-4.43, 0, -1.35)`) and a **secondary flue on rear-right** (`CH-E1..E2` at `(2.85, 0..5.6, -2.05)`).
   - **Action on migration:** Update `BLACKSMITH_SUPPORT_GRAPH.chimney.supportedBy` to `['wall_back', 'wall_left', 'roof_back']` (or split `chimney` visually into main+buttress with `['wall_back', 'wall_left', 'roof_back']` and attach the secondary rear-right flue to `wall_right` / `roof_back`), AND align `chimneyOffsets` smoke plume exactly to the main flue crown (`lx: -2.65, ly: 9.25, lz: -1.35`).
2. **Depth growth (`+1.89 m`) vs adjacent props at `(22.0, -22.0)`:**
   - Existing `Blacksmith.glb`: `10.89 W × 9.06 H × 9.19 D m`.
   - Workshop prototype: `10.98 W × 9.20 H × 11.08 D m` (`+0.09 W`, `+0.14 H`, **`+1.89 D`**).
   - Measured distances from `(22.0, -22.0)` to nearby props:
     - `barrel-1` `(16.5, -18.5)`: **`6.52 m`** (tightest — check visually against SW L-apron / corner quoin, shift `~0.8 m` west-south if touching!).
     - `banner-5` `(18.0, -16.5)`: **`6.80 m`** (verify sightline to front entrance).
     - `bs-bucket` `(15.1, -24.1)`: **`7.21 m`** (clear).
     - `crate-1` `(16.9, -16.8)`: **`7.28 m`** (clear).
     - `bs-spare-anvil` `(15.8, -26.2)`: **`7.49 m`** (clear).
     - `bs-anvil-log` `(14.4, -25.4)`: **`8.33 m`** (clear).
     - `bs-workbench` `(13.4, -23.6)`: **`8.75 m`** (clear).
     - `bs-chest` `(13.2, -21.2)`: **`8.84 m`** (clear).
     - `Sawmill` `(44.0, -22.0)`: `22.00 m` (plenty of room).
     - `Windmill` `(12.0, -42.0)`: `22.36 m` (plenty of room).

---

## 2. Exact Section-Mapping Plan (66 Workshop Pieces → 10 `section_<key>` Groups)

To remain **100% drop-in compatible** with `applyMedievalModelToBuilding()` (`VillageAssets.ts`), pre-bake the Workshop prototype into a single multi-node GLB (`Blacksmith_MegaKit.glb`) whose scene root contains these exact 10 named child groups:

| `section_<key>` Node | Destructible? | Assigned Workshop Prototype Pieces | Support Graph Rule | Material Tag |
| --- | --- | --- | --- | --- |
| `section_plinth` | **Permanent** | Brick ground floor & L-apron tiles (`Floor_Brick ×21`, flattened/baked into 1 mesh; no `castShadow`) | Grounded foundation | `stone` |
| `section_wall_front` | Yes (Tier 0) | Front wall bays (`WL-F*`, `Wall_UnevenBrick_*`), `DoorFrame_Flat_Brick` (`DF-F`), `Door_1_Flat` (`DR-F`), front windows/shutters, front brick corners (`Corner_ExteriorWide_Brick` SW/SE) | Supported by `plinth` | `stone` |
| `section_wall_back` | Yes (Tier 0) | Rear wall bays (`WL-R*`), rear service door (`WL-R2`) & frame, rear windows, rear corners | Supported by `plinth` | `stone` |
| `section_wall_left` | Yes (Tier 0) | West wall bays (`WL-W*`), west windows/shutters | Supported by `plinth` | `stone` |
| `section_wall_right` | Yes (Tier 0) | East wall bays (`WL-E*`), east windows/shutters | Supported by `plinth` | `stone` |
| `section_roof_front` | Yes (Tier 2) | Front gable triangle (`Roof_Front_Brick4`), front supports (`Roof_FrontSupports`), front half of `Roof_RoundTiles_8x8` (or split/cloned structural shell) | `wall_front`, `wall_left`, `wall_right` (min 2) | `wood` |
| `section_roof_back` | Yes (Tier 2) | Rear gable triangle & rear supports, rear half of roof structure | `wall_back`, `wall_left`, `wall_right` (min 2) | `wood` |
| `section_roof_tile_front` | Yes (Tier 3) | Front tiled eave trim / shingles (`MI_RoundTiles` sub-mesh split from roof front) | `roof_front` (min 1) | `stone` |
| `section_roof_tile_back` | Yes (Tier 3) | Rear tiled eave trim / shingles (`MI_RoundTiles` sub-mesh split from roof back) | `roof_back` (min 1) | `stone` |
| `section_chimney` | Yes (Tier 3) | Main forge flue (`CH-W1..W3`), hearth buttress (`CH-WB`), secondary flue (`CH-E1..E2`) | Update to `wall_back`, `wall_left`, `roof_back` (min 1) | `stone` |

> **Important Geometry Check:** In the existing `VillageAssets.ts:374–453`, `buildCalibratedWallCollider()` creates **3 horizontal slices per wall** using vertex quantile `0.65` (front/right) / `0.35` (back/left) for vertices in `y ∈ [0.72, 2.55]`. Because **`Corner_ExteriorWide_Brick` (`2,882` tris each)** adds dense bevel geometry at wall edges, those corner meshes will slightly skew vertex quantiles unless placed in `section_plinth`/trim OR verified via `quantile(0.65)` after baking! Validate collider thickness & recessed doorway raycast explicitly.
>
> **Important Material Cloning Rule:** `VillageBuildings.ts` clones materials per building so charring `house-2` does **not** darken `house-1` or static buildings (`tests/medieval-village.test.ts:373`). For `Blacksmith_MegaKit.glb`, **clone the 8 `THREE.MeshStandardMaterial` wrappers per building while sharing the underlying `THREE.Texture` references** (`clonedMat.map === sharedTex`)! That gives unique per-building charring with **0 MB extra VRAM**.

---

## 3. Feature-Flagged Migration & Zero-Risk Rollback

1. Keep `public/assets/environment/medieval-village/buildings/Blacksmith.glb` **untouched** as the rollback asset.
2. Add the new baked asset as `Blacksmith_MegaKit.glb` behind a single config flag (e.g. `USE_MEGAKIT_BLACKSMITH = false` by default during development).
3. Test all destruction, raycast, collider, charring, smoke, and visual checks with `USE_MEGAKIT_BLACKSMITH = true`.
4. **Rollback:** flipping `USE_MEGAKIT_BLACKSMITH = false` instantly restores the original `Blacksmith.glb` with zero schema or layout changes.

---

## 4. Dedicated Verification Checklist (Required Before Merging Phase E)

- [ ] **No duplicate Blacksmith:** Verify `HOUSE_BLUEPRINTS.length === 6` and total blacksmith structures in scene === `1` (`house-2`).
- [ ] **Height & bounds parity:** Verify `Blacksmith_MegaKit.glb` bounding box height `>= 7.8 m` (`tests/medieval-village.test.ts:227`), width `~10.98 m`, depth `~11.08 m`.
- [ ] **Doorway raycast & walk-in test:** Update/verify recessed doorway probe in `tests/medieval-village.test.ts:549` (front door bay shifts from `Blacksmith.glb` `cx: 1.79` to Workshop `x = -1.0, z = +4.0` unless centered during baking!).
- [ ] **16 interior floorboards:** Confirm `computeGroundWallBox()` (`y ∈ [0.65, 2.45]`) tightly fits the `8×8 m` brick interior so all 16 destructible planks sit inside walls without clipping outside.
- [ ] **Progressive destruction Stages 0→5:** Verify `maxHealth === 260`, 8 ordinary / 5 charged Fireballs reach Stage 5, and `house-2` charring does **not** darken `static-cottage-01`, `static-merchant-01`, or `house-1..6`.
- [ ] **Cascading collapse (`BLACKSMITH_SUPPORT_GRAPH`):**
  - Destroying `wall_front` + `wall_left` triggers `roof_front` → `roof_tile_front`.
  - Destroying `wall_back` + `wall_left` triggers `roof_back` → `roof_tile_back` + `chimney`.
- [ ] **Chimney smoke alignment:** Visual check that smoke wisps emit from the stone flue crown (`~9.2 m`), not mid-roof.
- [ ] **Neighbor prop clearance:** Inspect `barrel-1` `(16.5, -18.5)` and `banner-5` `(18.0, -16.5)` for clipping against the `+1.89 m` deeper brick apron.
- [ ] **Draw calls & VRAM:** Verify `Blacksmith_MegaKit.glb` reuses the shared MegaKit texture cache (`0 MB` additional texture VRAM when Merchant House is already loaded).
- [ ] **Full test suite:** `bun run test` passes, including `medieval-village.test.ts`, `destruction-v2.test.ts`, `destruction-v2-v3.test.ts`, `rune-destruction.test.ts`, and `quality-correction.test.ts`.
