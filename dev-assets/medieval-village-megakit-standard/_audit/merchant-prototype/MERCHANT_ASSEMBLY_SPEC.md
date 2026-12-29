# EMBERFALL — Two-Storey Merchant House Assembly Specification

> **Status:** Isolated modular prototype — validated via automated GLTF/BIN geometry, syntax, and local HTTP checks. Zero modifications were made to `src/`, `public/assets/`, the accepted cottage prototype, or the completed blacksmith workshop prototype.

## 1. Architectural Overview

| Metric | Value |
| --- | --- |
| Prototype path | `dev-assets/medieval-village-megakit-standard/_audit/merchant-prototype/index.html` |
| Asset source | Quaternius Medieval Village MegaKit `[Standard]` (`CC0 1.0 Universal`) |
| Unique GLTF models used | **29** (all referenced `.bin` and `.png` verified, `0` missing) |
| Total placed pieces | **145** |
| Total triangles | **34,907** |
| Materials (deduplicated) | **9** (`MI_Brick`, `MI_Plaster`, `MI_RockTrim`, `MI_RoundTiles`, `MI_UnevenBrick`, `MI_Vine`, `MI_WindowGlass`, `MI_WoodTrim`, `MI_WoodTrim_Wear`) |
| Shared textures | **19** (`18 × 2048²` PBR maps + `1 × 512²` RGBA leaf cutout) |
| Overall bounding box (X × Y × Z) | **12.10 × 12.20 × 11.19 m** (`min [-6.00, -0.02, -5.08]`, `max [6.10, 12.18, 6.10]`) |
| Interior footprint | **8.00 × 8.00 m** (4 × 4 bays at 2.00 m module) |
| Storeys | **2 distinct storeys** — uneven-brick ground shop (`Y = 0–3 m`) + timber-and-plaster residence (`Y = 3–6 m`) |
| Ridge / chimney apex | Main roof ridge **`12.00 m`**, chimney flue crown **`12.18 m`** (`+0.18 m` proud above ridge) |

## 2. Storeys & Massing Strategy

1. **Ground Storey — Uneven-Brick Commercial Hall (`Y = 0.00–3.00 m`)**
   - 16 interior `Floor_Brick` tiles (`4×4` grid) plus 12 exterior apron/walkway tiles (`3` front porch apron under balcony, `5` east stair landing/walkway, `4` west market arcade under awning) = **28 brick floor tiles** batched into **1 `InstancedMesh`**.
   - 16 modular `Wall_UnevenBrick_*` bays (`Straight`, `Door_Flat`, `Window_Wide_Flat`) forming an enclosed `8 × 8 m` perimeter with 4 exterior `Corner_ExteriorWide_Brick` stone quoins.
   - 2 entrances: main merchant door on front facade (`DF1-F`/`DR1-F`, `[-1, 0, 4]`) and rear service door (`DF1-R`/`DR1-R`, `[1, 0, -4]`).
   - 6 wide ground windows (`W1N-F1`, `W1N-F3` shuttered, `W1N-E1`, `W1N-R4`, `W1N-W2`, `W1N-W3`).

2. **Upper Storey — Timber-and-Plaster Residence (`Y = 3.00–6.00 m`)**
   - 16 interior `Floor_WoodDark` tiles (`4×4` grid at `Y = 3.00 m`) batched into **1 `InstancedMesh`**.
   - 16 modular `Wall_Plaster_*` bays giving crisp material contrast over the heavy masonry base, framed by 4 `Corner_Exterior_Wood` corner timbers.
   - Upper balcony access doorway (`DF2-F`/`DR2-F` using `DoorFrame_Flat_WoodDark` + `Door_1_Flat`) opening onto the front balcony deck.
   - 9 wide upper windows (`W2N-F1` shuttered, `W2N-F2`, `W2N-F4`, `W2N-E1`, `W2N-E3` shuttered, `W2N-R2`, `W2N-R4` shuttered, `W2N-W2`, `W2N-W3` shuttered).

3. **Projecting L-Shaped Balcony & Exterior Staircase**
   - 5 `Floor_WoodDark` deck tiles (`BK-D1..5` at `Y = 3.00 m`) batched into **1 `InstancedMesh`**, projecting `+2.00 m` south across `X ∈ [-2, 6]` and wrapping north along the east wall (`BK-D5`, `X ∈ [4, 6], Z ∈ [2, 4]`).
   - Supported by 4 grounded `Corner_Exterior_Wood` posts (`BK-P1..4`, `Y = 0.00–3.00 m`).
   - Perimeter protected by low-poly cross-braced railings (`Balcony_Cross_Corner` × 2, `Balcony_Cross_Straight` × 3 — **132/264 tris** each, chosen over `Balcony_Simple_*` at 1,120/2,240 tris). North edge of `BK-D5` (`Z = 2.00`) is left **open** for stair arrival.
   - Exterior `Stair_Interior_Rails` (`ST-01`, `pos: [5, 0.06, -2.32], rotY: π`) climbs south (`+Z`) from the east brick entry pad (`Z = -2.56, Y = 0.083`) straight onto the landing (`Z = 1.999`, top tread `Y = 2.996 m`).

4. **West Market Awning**
   - 3 cantilevered shingle awning modules (`Roof_Wooden_2x1_L`, `Center`, `R`) spanning `6.26 m` wide × `1.56 m` projection (`X ∈ [-5.52, -3.96]`) over the west arcade paving.
   - Mounted at **`Y = 2.75 m`** so the front lip (`2.589 m`) clears ground market windows (`2.524 m`) by `+6.5 cm` and the back beam (`3.837 m`) clears upper window sills (`3.944 m`) by `+10.7 cm`.

5. **Roof, Sealed Gables, Diagonal Dormers & Chimney**
   - `Roof_RoundTiles_8x8` (`RF-MAIN` at `[0, 6, 0]`, peak `12.001 m`, eave overhang `X ∈ [-4.98, 4.98], Z ∈ [-5.08, 5.25]`).
   - 2 adapted `Roof_Front_Brick4` gables (`GB-F`, `GB-R`) at `pos.y = 6.00`, `scale = [1.79, 1.82, 1.0]`, sealing both gable triangles cleanly inside the roof slopes with `0.000 m` outward protrusion, braced visually by `Roof_FrontSupports` (`SP-F`, `SP-R`).
   - 2 `Roof_Dormer_RoundTile` dormers arranged **diagonally**:
     - `DM-E` (`[1.70, 6.80, -1.20], rotY = 0`) facing east over the rear stair run.
     - `DM-W` (`[-1.70, 6.80, 1.20], rotY = π`) facing west over the market awning — clearing the NW chimney by **`2.03 m`**.
   - 4-part hearth chimney (`CH-1..3` `Prop_Chimney2` + `CH-4` `Prop_Chimney`) at `[-2.55, y, -2.55]`, rising continuously from `0.00 → 12.178 m`.

6. **Material & Foliage Dressing**
   - `MI_WindowGlass`: `transparent: true, opacity: 0.42, depthWrite: false, roughness: 0.12, metalness: 0.15, side: DoubleSide`.
   - `MI_Vine`: `transparent: false, alphaTest: 0.45, side: DoubleSide` (`T_VineLeaf_png.png`, `512×512` RGBA cutout).
   - 6 climbing ivy vines (`VN-1..6`, 3×`Prop_Vine1`, 3×`Prop_Vine2`) placed exclusively on solid windowless wall bays with zero overlaps against windows, shutters, doors, awning, stairs, corners, corbels, or roof eaves.

## 3. Unique Assets Used (29 GLTFs)

| Key | GLTF Filename | Count | Tris (each) | Total Tris | Prims | Materials |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| `cornerBrick` | `Corner_ExteriorWide_Brick.gltf` | 4 | 2,882 | 11,528 | 1 | `MI_RockTrim` |
| `roofMain` | `Roof_RoundTiles_8x8.gltf` | 1 | 3,888 | 3,888 | 2 | `MI_RoundTiles`, `MI_WoodTrim` |
| `doorFrameBrick` | `DoorFrame_Flat_Brick.gltf` | 2 | 1,880 | 3,760 | 1 | `MI_RockTrim` |
| `stair` | `Stair_Interior_Rails.gltf` | 1 | 3,144 | 3,144 | 1 | `MI_WoodTrim` |
| `window` | `Window_Wide_Flat1.gltf` | 15 | 160 | 2,400 | 2 | `MI_WindowGlass`, `MI_WoodTrim` |
| `dormer` | `Roof_Dormer_RoundTile.gltf` | 2 | 904 | 1,808 | 4 | `MI_Plaster`, `MI_RoundTiles`, `MI_WindowGlass`, `MI_WoodTrim` |
| `door` | `Door_1_Flat.gltf` | 3 | 314 | 942 | 2 | `MI_WindowGlass`, `MI_WoodTrim` |
| `wallPlasterWin` | `Wall_Plaster_Window_Wide_Flat.gltf` | 9 | 96 | 864 | 3 | `MI_Brick`, `MI_Plaster`, `MI_WoodTrim` |
| `floorWood` | `Floor_WoodDark.gltf` | 21 | 32 | 672 | 1 | `MI_WoodTrim` |
| `chimney` | `Prop_Chimney.gltf` | 1 | 618 | 618 | 2 | `MI_Brick`, `MI_RockTrim` |
| `shutters` | `WindowShutters_Wide_Flat_Closed.gltf` | 5 | 120 | 600 | 1 | `MI_WoodTrim_Wear` |
| `wallBrickWin` | `Wall_UnevenBrick_Window_Wide_Flat.gltf` | 6 | 88 | 528 | 3 | `MI_Plaster`, `MI_UnevenBrick`, `MI_WoodTrim` |
| `balconyCorner` | `Balcony_Cross_Corner.gltf` | 2 | 264 | 528 | 1 | `MI_WoodTrim` |
| `wallPlaster` | `Wall_Plaster_Straight.gltf` | 6 | 86 | 516 | 2 | `MI_Plaster`, `MI_WoodTrim` |
| `gable` | `Roof_Front_Brick4.gltf` | 2 | 252 | 504 | 2 | `MI_Plaster`, `MI_WoodTrim` |
| `wallBrick` | `Wall_UnevenBrick_Straight.gltf` | 8 | 56 | 448 | 3 | `MI_Plaster`, `MI_UnevenBrick`, `MI_WoodTrim` |
| `balconyStraight` | `Balcony_Cross_Straight.gltf` | 3 | 132 | 396 | 1 | `MI_WoodTrim` |
| `chimney2` | `Prop_Chimney2.gltf` | 3 | 130 | 390 | 1 | `MI_UnevenBrick` |
| `vine1` | `Prop_Vine1.gltf` | 3 | 82 | 246 | 1 | `MI_Vine` |
| `awningL` | `Roof_Wooden_2x1_L.gltf` | 1 | 158 | 158 | 2 | `MI_WoodTrim`, `MI_WoodTrim_Wear` |
| `awningR` | `Roof_Wooden_2x1_R.gltf` | 1 | 158 | 158 | 2 | `MI_WoodTrim`, `MI_WoodTrim_Wear` |
| `wallBrickDoor` | `Wall_UnevenBrick_Door_Flat.gltf` | 2 | 74 | 148 | 3 | `MI_Plaster`, `MI_UnevenBrick`, `MI_WoodTrim` |
| `vine2` | `Prop_Vine2.gltf` | 3 | 45 | 135 | 1 | `MI_Vine` |
| `supports` | `Roof_FrontSupports.gltf` | 2 | 60 | 120 | 1 | `MI_WoodTrim` |
| `floorBrick` | `Floor_Brick.gltf` | 28 | 4 | 112 | 1 | `MI_Brick` |
| `cornerWood` | `Corner_Exterior_Wood.gltf` | 8 | 12 | 96 | 1 | `MI_WoodTrim` |
| `wallPlasterDoor` | `Wall_Plaster_Door_Flat.gltf` | 1 | 92 | 92 | 3 | `MI_Plaster`, `MI_RockTrim`, `MI_WoodTrim` |
| `doorFrameWood` | `DoorFrame_Flat_WoodDark.gltf` | 1 | 56 | 56 | 1 | `MI_WoodTrim` |
| `awningC` | `Roof_Wooden_2x1_Center.gltf` | 1 | 52 | 52 | 2 | `MI_WoodTrim`, `MI_WoodTrim_Wear` |

## 4. Viewer Controls & Runtime Features

- **Lighting & Tone Mapping:** `RoomEnvironment` PMREM (`environmentIntensity = 0.42`), `ACESFilmicToneMapping` (`1.06`), `SRGBColorSpace`, warm directional key light with `2048²` PCFSoft shadows (disabled automatically under software WebGL), cool sky rim light, hemisphere fill, subtle radial contact shadow plane, and `FogExp2`.
- **Interactive Dock (collapsible via `H`):** Layer toggles for `Roof & Dormers`, `Upper Storey`, `Balcony & Stair`, `Awning`, `Chimney`, `Windows`, `Shutters`, `Vines & Trim`, `Bounds`, and `Grid`; camera presets (`Hero`, `Balcony/Stair`, `Market Side`, `Rear`, `Fit`); and `Rebuild`.
- **Memory & Render Discipline:** Deduplicated textures & materials (`internTexture` / `internMaterial`), 3 `InstancedMesh` batches (`Floor_Brick` 28→1, upper `Floor_WoodDark` 16→1, balcony `Floor_WoodDark` 5→1), coalesced on-demand `requestRender()`, software WebGL `afterDraw` GPU sync fence, and complete `beforeunload` disposal.
