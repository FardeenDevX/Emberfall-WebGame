# EMBERFALL — Current Village Layout Audit

> **Status:** Read-only planning audit (Phase 4). No files inside `src/` or `public/assets/` were modified, and no Git commits were made.
> **Data Source:** Every coordinate, radius, count, triangle metric, and file size below was verified directly from `src/game/VillageLayout.ts`, `src/game/VillageWorld.ts`, `src/game/BuildingDestructionRegistry.ts`, `src/game/StructuralSupportGraph.ts`, `src/game/VillageNavigation.ts`, and binary parsing of `public/assets/environment/medieval-village/**/*.glb`.

---

## 1. Environment Phase Verification Matrix

Before planning Phase 4 modular MegaKit integration, each previously reported environment phase was checked directly against the live workspace source and `public/assets/`.

| Phase | Scope | Workspace Status | Verified Evidence |
| --- | --- | --- | --- |
| **Phase 1 — Nature Overhaul** | Authored trees, bushes, grass | **PRESENT** | `src/game/VillageWorld.ts` lines 838–1288 & 2093–2195; `public/assets/environment/quaternius-stylized-nature/` (4 GLTFs, 6 textures, `4.57 MB`) & `quaternius-stylized-nature-expansion/` (5 GLTFs, 11 textures, `25.25 MB`) |
| **Phase 2 — Medieval Village Architecture & Props** | 6 destructible houses, 5 landmarks, 21 props, Fantasy Props vignettes | **PRESENT** | `src/game/VillageLayout.ts`, `src/game/VillageAssets.ts`, `src/game/VillageBuildings.ts`, `public/assets/environment/medieval-village/buildings/` (10 GLBs, `6.41 MB`, `0` PNG textures), `props/` (21 GLBs, `1.30 MB`), `props/expansion/fantasy-props/` (26 GLTFs, 12 textures, `31.20 MB`) |
| **Phase 3 — Terrain, Roads & Landscaping** | Flat plateau + rolling rim, cobblestone avenues, road-edge stones, wildflowers, foothills | **PRESENT** | `src/game/VillageWorld.ts`: `groundHeightAt()` (`flatPlateauRadius = 58 m`), `getGroundSurfaceMaterial()`, `roadEdgeSpots` / `roadStoneInst` (L257–336), `flowerSpots` / `flowerInst` (L339–382), `hillInst` (28 distant foothills, L2197–2238) |
| **Phase 4 — Lighting, Atmosphere & Perf** | Fog, warm/cool lighting, shadow frustum, PMREM, selective `castShadow` | **PRESENT** | `src/game/VillageWorld.ts`: `FogExp2(0x5d3b2e, 0.0044)` (L119–120), `hemiLight` `0x8ca6d6/0x463222` `0.68`, `sunLight` `0xffb46a` `2.02` at `(-48, 28, -36)` (`±62 m` shadow frustum, `2048²`/`1024²`/off), `twilightRim` `0x7c8ee8` `0.44` at `(28, 16, 30)`, 5 `PointLight`s (3 lanterns + 2 bonfires), `SandboxEngine.ts` ACES Filmic `1.04` + `RoomEnvironment` PMREM |
| **MegaKit Standard Prototypes (Isolated Audits)** | Cottage, Brick Blacksmith, Two-Storey Merchant House | **ISOLATED IN `_audit/`** | `dev-assets/medieval-village-megakit-standard/_audit/` (`prototype/`, `workshop-prototype/`, `merchant-prototype/`). **None integrated into `src/` or `public/assets/`.** |

> **Workspace Hydration Note:** Only the `38` GLTF files used by the Workshop and Merchant prototypes are currently hydrated inside `dev-assets/medieval-village-megakit-standard/glTF/`. `Roof_RoundTiles_6x6.gltf` (used by the Phase 1 Cottage prototype) is verified in `gltf_audit.json` (`176` full pack records) and exists in the user's full local Windows pack.

---

## 2. World Geometry, Terrain, Plaza & Spawn

Source: `WORLD_LAYOUT` (`src/game/VillageLayout.ts:41–58`) and `groundHeightAt()` (`src/game/VillageWorld.ts:43`).

| Feature | Exact Value / Coordinates | Notes |
| --- | --- | --- |
| Ground plane | `220 × 220 m` (`±110 m`) | Procedural canvas textures via `VillageTextures.ts` |
| Flat plateau (`y = 0`) | Radius **`58.0 m`** | `groundHeightAt(x, z) === 0` for `hypot(x, z) <= 58` |
| Rolling terrain rim | `hypot(x, z) > 58.0 m` | Domain-warped rising hills; distant foothill skirt at `R = 104–134 m` |
| Playable walled perimeter | `±92.0 m` (`184 × 184 m` = `33,856 m²`) | 4 static wall box colliders at `±92 m` (`VillageWorld.ts:2241–2246`) |
| Central plaza | Center `(0, 0)`, radius **`14.0 m`** | 40 perimeter curb stones (gaps on N/S/E/W axes) |
| Village Well | `(0, 0)` | Authored `Well.glb`; NPC avoidance radius `2.2 m` |
| Plaza Bonfire | `(5.2, 2.2)` | `Bonfire_Lit.glb` (scale `0.85`) + `PointLight` |
| Tavern Bonfire | `(-14.8, -7.8)` | `Bonfire_Lit.glb` (scale `1.0`) + `PointLight` |
| **Player Spawn** | **`(0, 0.95, 18.5)`** | Facing `-Z` (north through open South Gate toward Well & Plaza) |

---

## 3. Roads, Spurs & Village Gates

### Main Cobblestone Avenues (`VillageWorld.ts` + `VillageTextures.ts`)
| Corridor | Rendered Surface | Flower Cleared | Tree Cleared |
| --- | --- | --- | --- |
| **N–S Grand Avenue** | `|x| < 2.6 m`, `z ∈ (-30, 36)` (shoulder stones `z ∈ [-44, 62]`) | `|x| < 3.55 m`, `z ∈ (-40, 64)` | `|x| < 4.8 m`, `z ∈ (-66, 66)` |
| **E–W Avenue** | `|z| < 2.4 m`, `x ∈ (-26, 26)` (shoulder stones `x ∈ [-32, 33]`) | `|z| < 3.35 m`, `x ∈ (-42, 36)` | `|z| < 4.6 m`, `x ∈ (-48, 42)` |

### District Spur Roads (`spurWaypoints`, `VillageWorld.ts:299–305`)
- **SW Residential:** `(-10, 17.5) → (-16, 18.0) → (-25, 20.5) → (-32, 22.0)`
- **SE Residential:** `(8, 18.0) → (14, 17.2) → (19, 15.8)`
- **NE Industrial:** `(8, -20.0) → (16, -21.8) → (26, -22.2) → (34, -21.6)`
- **Windmill Ridge:** `(6, -29.5) → (9, -34.5)`
- **Stable Lane:** `(28, 19.8) → (35, 23.8) → (40, 26.2)`

### Four Village Gates (`VILLAGE_GATE_SPECS`, `VillageLayout.ts:186–227`)
| ID | Label | Pos `(x, z)` | `rotY` | Clear Aperture | Initial State |
| --- | --- | --- | ---: | --- | --- |
| `gate-south` | South Village Gate | `(0, 14.5)` | `0` | `3.0 × 3.0 m` | **OPEN** |
| `gate-north` | North Millward Gate | `(0, -14.5)` | `0` | `3.0 × 3.0 m` | Closed |
| `gate-west` | West Tavern Gate | `(-14.5, 0)` | `π/2` | `3.0 × 3.0 m` | Closed |
| `gate-east` | East Stable Gate | `(14.5, 0)` | `π/2` | `3.0 × 3.0 m` | Closed |

---

## 4. Six Destructible Buildings (`HOUSE_BLUEPRINTS` + `BUILDING_DESTRUCTION_SPECS`)

All 6 building GLBs in `public/assets/environment/medieval-village/buildings/` are pre-split into `section_<key>` groups with **zero PNG textures** (flat PBR vertex/material colors).

| ID | Label | GLB | Style | Pos `(x, z)` | `rotY` (rad) | Keepout `r` | Max HP | Sections | GLB Size `[W, H, D]` (m) | Tris | Prims | Mats | Disk (KB) |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: |
| `house-1` | Bakery Cottage | `House_1.glb` | `cottage_porch` | `(-22.0, 18.0)` | `0.35` | `6.4 m` | `235` | `14` | `8.68 × 14.18 × 10.77` | `5,758` | `70` | `9` | `596.8` |
| `house-2` | **Blacksmith Forge** | `Blacksmith.glb` | `workshop_leanto` | `(22.0, -22.0)` | `-0.25` | `6.6 m` | `260` | `10` | `10.89 × 9.06 × 9.19` | `7,659` | `48` | `8` | `758.1` |
| `house-3` | Alderman Manor | `House_2.glb` | `two_story_manor` | `(-40.0, 22.0)` | `0.45` | `7.2 m` | `295` | `14` | `7.99 × 12.25 × 12.31` | `7,162` | `72` | `9` | `730.1` |
| `house-4` | Weaver House | `House_3.glb` | `cottage_porch` | `(24.0, 14.0)` | `-0.35` | `6.4 m` | `210` | `9` | `7.84 × 8.91 × 8.60` | `4,668` | `40` | `6` | `353.3` |
| `house-5` | Tavern Hall | `Inn.glb` | `two_story_manor` | `(-20.5, -4.0)` | `π/2` | `7.4 m` | `360` | `13` | `13.09 × 12.25 × 13.07` | `7,756` | `64` | `7` | `779.2` |
| `house-6` | Herbalist Hut | `House_4.glb` | `workshop_leanto` | `(38.0, -2.0)` | `-π/2` | `5.8 m` | `175` | `9` | `8.81 × 5.43 × 9.66` | `3,024` | `34` | `5` | `311.5` |
| **Subtotal** | **6 destructible** | | | | | | | **`69`** | | **`36,027`** | **`328`** | — | **`3,529.0`** |

> Note: `house-2` (`Blacksmith.glb`) is single-story (`9` destructible sections + permanent `plinth`; no `upper_*` panels). See `BLACKSMITH_MIGRATION_SAFETY_PLAN.md`.

---

## 5. Five Static Landmarks (`LANDMARK_PLACEMENTS`, `destructible: false`)

| ID | Label | GLB | Pos `(x, z)` | `rotY` (rad) | Keepout `r` | Shadow Scale | GLB Size `[W, H, D]` (m) | Tris | Prims | Mats | Disk (KB) |
| --- | --- | --- | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: |
| `landmark-bell-tower` | Bell Tower | `Bell_Tower.glb` | `(-14.0, -28.0)` | `0.28` | `5.2 m` | `9.8` | `7.55 × 19.02 × 8.69` | `11,799` | `10` | `10` | `1,181.1` |
| `landmark-mill` | Windmill | `Mill.glb` | `(12.0, -42.0)` | `-0.22` | `5.8 m` | `10.8` | `10.36 × 18.36 × 7.99` | `8,126` | `14` | `10` | `790.8` |
| `landmark-sawmill` | Sawmill | `Sawmill.glb` | `(44.0, -22.0)` | `-0.35π` | `6.8 m` | `12.8` | `12.54 × 8.84 × 9.36` | `4,335` | `11` | `10` | `437.8` |
| `landmark-stable` | Village Stable | `Stable.glb` | `(46.0, 28.0)` | `-0.45π` | `7.6 m` | `13.8` | `14.81 × 8.69 × 10.48` | `6,246` | `8` | `8` | `627.0` |
| `landmark-gazebo` | Village Gazebo | `props/Gazebo.glb` | `(12.0, 22.0)` | `-0.45` | `3.4 m` | `6.2` | *(in `props/`)* | *(see props)* | — | — | `71.5` |
| **Building GLB Subtotal (4 landmarks)** | | | | | | | | **`30,506`** | **`43`** | — | **`3,036.7`** |

> All **10** building GLBs (`6` houses + `4` landmarks) total **`66,533` triangles**, **`371` primitives**, **`6.41 MB` disk**, **`0` PNG textures**. All **21** `props/*.glb` files total **`16,320` triangles**, **`51` primitives**, **`1.30 MB` disk**.

---

## 6. Props, Vegetation & Distant Terrain Inventory

Computed directly by executing the exact deterministic formulas in `src/game/VillageWorld.ts` and `src/game/VillageLayout.ts`:

| Category | Count | Source Location | Colliders | Notes |
| --- | ---: | --- | --- | --- |
| Market Stalls | `4` | `STALL_LOCATIONS` (`(±6.8, ±8.2)`) | `4` oriented boxes | `MarketStand_1`/`2.glb` |
| Banners | `7` | `BANNER_PLACEMENTS` | `0` | Replaced by `Banner_1`/`2.gltf` |
| Lantern Posts | `10` | `lanternPositions` (L647–658) | `0` | First `3` have `PointLight` |
| Wooden Fences | `22` | `fenceConfigs` (L527–551) | `22` oriented boxes | Upgraded to `Fence.glb` |
| Barrels & Crates | `30` | `propCoords` (L577–609) | `30` boxes | Upgraded to `Barrel`/`Crate.glb` |
| Benches | `7` | `benchCoords` (L1388–1397) | `7` boxes | `Bench_1`/`2.glb` |
| Carts / Cauldrons / Bonfires / Saw | `8` | `WORLD_LAYOUT` | `8` boxes/cyls | `3` carts, `2` cauldrons, `2` bonfires, `1` sawmill saw |
| Fantasy Prop Vignettes | `27` roots (+attached children) | `FANTASY_PROP_VIGNETTES` | Static boxes per `colliderHalfExtents` | Blacksmith yard, Plaza market, Tavern, Herbalist, Workyards |
| **Trees (exact cleared count)** | **`120`** (`75` pine, `45` oak) | `pineCoords` / `oakCoords` (L703–720) | `120` static cylinders | Upgraded to `Pine_1`, `CommonTree_1`, `BirchTree_1`, `MapleTree_1`, `DeadTree_1` |
| **Bushes (exact cleared count)** | **`64`** valid (of `92` slots) | `bushCoords` (L1169–1191) | `0` | `Bush_Common`, `Bush_Common_Flowers`, `Bush_Large_Flowers` |
| **Boulders (exact cleared count)** | **`33`** valid (of `44` slots) | `rockPlacements` (L1294–1322) | `0` | `Rock_1..3.glb` |
| Grass Tufts | `<=320` slots | `validGrassPlacements` | `0` | `Grass_Large.gltf` (`1` instanced mesh, no shadows) |
| Meadow Wildflowers | `<=240` attempts | `flowerSpots` (L345–362) | `0` | `1` `InstancedMesh` |
| Distant Foothills | `28` | `hillInst` (L2210–2238) | `0` | `R = 104–134 m` dusk silhouette skirt |

---

## 7. Closest Existing Structure Pairs & Free-Space Map

Measured center-to-center and keepout-gap distances among all 11 existing structures:

| Structure A | Structure B | Center Distance | Keepout Gap |
| --- | --- | ---: | ---: |
| `house-4` (Weaver) | `landmark-gazebo` | `14.42 m` | `4.62 m` |
| `house-1` (Bakery) | `house-3` (Alderman) | `18.44 m` | `4.84 m` |
| `house-6` (Herbalist) | `landmark-sawmill` | `20.88 m` | `8.28 m` |
| `house-4` (Weaver) | `house-6` (Herbalist) | `21.26 m` | `9.06 m` |
| `house-2` (Blacksmith) | `landmark-sawmill` | `22.00 m` | `8.60 m` |
| `house-1` (Bakery) | `house-5` (Tavern) | `22.05 m` | `8.25 m` |
| `house-2` (Blacksmith) | `landmark-mill` | `22.36 m` | `9.96 m` |
| `house-5` (Tavern) | `landmark-bell-tower` | `24.86 m` | `12.26 m` |

### ASCII Flat-Plateau Map (`-56..+56 m`, step `4 m`, `R ≤ 58 m`)
Legend: `W`=Well, `S`=Spawn, `P`=Plaza, `|`=N–S Road, `-`=E–W Road, `1–6`=Destructible Houses, `B`=Bell Tower, `M`=Windmill, `Z`=Sawmill, `T`=Stable, `G`=Gazebo, `t`=Tree, `f`=Fence, `.`=Free Flat Ground.

```text
  Z
-56     t       t         t . . . . t .   t       t
-52           t     . . . . . t . . . . . . .   t
-48       t t   . . . t t . . . . . . . . . t t .       t
-44       t   . . . . . t . . . . . . M . . t . . .
-40         . . . . . . . . . . | . . M . . . . . . .
-36       . . . . . . . . . . . | . . . . . . . . . . .
-32 t   . . . . . . . . . . . . | . . . f . . . . . . . .
-28     . . . . . . . . B B . . | . . . . . . . f . f . .
-24   . . . . . . . f f . . . . | . . . . 2 2 . . . . Z . .
-20   . . . . . . . . . . . . . | . . . . 2 2 . . . . Z . .
-16   . . . . . . . . . . . . . | . . . . . . . . . . . . .
-12 . . . . . . . f . . . . P P P P P . . . . . . . . . . . .
 -8 . . . . . . . . . 5 . P P P P P P P . . . . . . . . . . .
 -4 . . . . . . . . 5 5 . P P P P P P P . . . . . 6 6 . . . .
  0 t . . . - - - - - 5 - P P P W P P P - - - - - 6 6 . . . t
  4 . . . . . . . . . . . P P P P P P P . . . . . . . . . . .
  8 . . . . . . . . . . . P P P P P P P . . . . . . . . . . .
 12 . . . . . . . . . . . . P P P P P . f 4 4 4 f . . . . . .
 16   . . . . . f . 1 1 . . . . | . . . . 4 4 4 . . . . . .
 20   . f 3 3 3 . . 1 1 . . f . S . . G . . . f . . . . . .
 24   . . 3 3 3 . f . . f f . . | . . G . . . . . . . . . .
 28     . . . f f . . . . . . . | . . . . . . . . . . T T
 32     . f . . . . . . . . . . | . . . . . . . . . . . .   t
 36       . . . . . . . . . . . | . . . . . . . . . f f
 40   t     t . . . . . . . . . | . . . . . . . . . t
 44           . . . . . . . . . | . . . . . . . . .
 48             . . . . . . . . | . . . . . . . .
 52                 . . . . . . | . . . . . .       t
 56             t         . . . | . . .
```

### Largest Verified Open Building Pockets (`R ≤ 58 m`, `y = 0`)
1. **Grand South Avenue West (`x ∈ [-18, -8], z ∈ [32, 48]`)** — flat, road-adjacent, completely free of trees, fences, and rocks. Ideal for residential arrival framing.
2. **Northwest Trade Quarter (`x ∈ [-46, -26], z ∈ [-36, -14]`)** — largest unoccupied district in Emberfall; clear of all roads, fences, and trees. Ideal for a monumental Two-Storey Merchant Guild House.
3. **Grand South Avenue East (`x ∈ [10, 22], z ∈ [32, 46]`)** — open meadow south of Gazebo; secondary candidate (closer to Gazebo).
4. **North-West Meadow (`x ∈ [-46, -28], z ∈ [-38, -26]`)** — quiet greenfield corner west of Bell Tower.

---

## 8. Existing Coupling & Test Invariants to Respect

- `tests/quality-correction.test.ts:185`: asserts `snapshot.length === 6 + LANDMARK_PLACEMENTS.length` (dynamic, safe if new static buildings are added to `LANDMARK_PLACEMENTS` or kept in a separate static list).
- `tests/quality-correction.test.ts:191`: asserts `Blacksmith.maxHealth === 260`.
- `tests/medieval-village.test.ts:227, 549`: probes `Blacksmith.glb` minimum height (`7.8 m`) and recessed doorway geometry (`cx: 1.79, zMin: 2.4, zMax: 4.6`).
- `tests/destruction-v2-v3.test.ts:129–158`: asserts `house-1..6` IDs, non-destructibility of `LANDMARK_PLACEMENTS`, and existence of `house-2` `chimney` support rule.
- `tests/terrain-landscaping.test.ts:68–82` & `tests/k35-k4-k5.test.ts:99–112`: assert every structure sits on `y = 0` inside `flatPlateauRadius = 58 m`.
- `src/game/VillageNavigation.ts:15–27`: automatically inherits static obstacles from `LANDMARK_PLACEMENTS` (excluding `Gazebo`).
