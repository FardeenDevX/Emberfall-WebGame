# Workshop Assembly Specification — Medieval Brick Blacksmith Workshop

**Prototype status:** Isolated Three.js preview only (`_audit/workshop-prototype/index.html`). No Emberfall runtime files (`src/game/`, `public/assets/`, physics, destruction, wizard, or cottage prototype) were modified.

## 1. Architectural Concept & Proportions

- **Building type:** Heavy uneven-brick medieval village smithy with attached exterior forge apron and twin chimneys.
- **Footprint comparison vs. accepted cottage prototype:**
  - Cottage prototype: `6.0 × 6.0 m` (`36 m²` interior).
  - Blacksmith workshop hall: **`8.0 × 8.0 m` (`64 m²` interior, +78% larger floor area)**.
  - Paved exterior brick apron: **`+4.0 × 2.0 m` front entrance stoop** and **`+2.0 × 8.0 m` west forge yard** (`10.0 × 10.0 m` stepped L-apron, `22` `Floor_Brick` tiles total).
- **Overall envelope:** **`10.98 × 9.20 × 11.08 m`** (eaves overhang `+0.98 m` east/west, `+1.25 m` front, `+1.09 m` rear; master chimney crowns at `9.18 m`).
- **Why it avoids a plain rectangular box silhouette:**
  - Asymmetric stepped brick courtyard apron wrapping the entrance and west forge side.
  - Hero front entrance bay (`DoorFrame_Flat_Brick` + recessed `Door_1_Flat`) paired with uneven rhythm of open forge windows, shuttered storage windows, and solid brick piers.
  - Deep `8×8` round-tile gable roof with proud timber corbel bracket bands (`Roof_FrontSupports`) on both front and rear facades.
  - Heavy carved stone exterior corner quoins (`Corner_ExteriorWide_Brick`) proud `+0.222 m` beyond all 4 wall intersections.
  - **Twin blacksmith chimney silhouette:** tall master west forge stack (`9.18 m`, rising above the `9.00 m` ridge) paired with a lower exterior brick hearth buttress (`2.22 m` tucked under the west eave) and a secondary east-rear quenching flue (`6.18 m`).

## 2. Exact Coordinate Convention & Authored Snap Rules

All 14 Quaternius GLTF models were measured directly from `.bin` vertex buffers (no guessed origins):

- **Ground datum:** Studio ground plane at `Y = -0.012 m`; `Floor_Brick` (`Y ∈ [-0.01, +0.01]`) placed at `Y = 0.000 m`.
- **Walls (`Wall_UnevenBrick_*`):** `X ∈ [-1.000, +1.000]` (`2.000 m` exact), `Y ∈ [0.000, 3.000]` masonry with wood wall-plate `Y ∈ [2.877, 3.123]`. Exterior uneven-brick face sits at authored local **`Z = 0.000`** (normal **`+Z`**); interior plaster sits at `Z = -0.200`. Placed directly on the `X = ±4.0`, `Z = ±4.0` perimeter with outward `rotY` (`Front=0`, `East=+π/2`, `Rear=π`, `West=-π/2`).
- **Wide stone corner quoins (`Corner_ExteriorWide_Brick`):** L-shaped corner wraps `(+4, -4)` at `rotY=0`, `(+4, +4)` at `rotY=-π/2`, `(-4, +4)` at `rotY=π`, `(-4, -4)` at `rotY=+π/2`.
- **Entrances (`DoorFrame_Flat_Brick` + `Door_1_Flat`):** Doorframe snaps directly to the door wall's authored origin (`X ∈ [-0.788, +0.786]`, inner clear width `1.109 m`, lintel `2.1354 m`). Because `Door_1_Flat` is hinged at `X = 0` (`X ∈ [-0.046, +1.072]`, top `2.1349 m`), it is shifted locally `(-0.5123, 0, -0.060)` to center inside the stone jamb with `+0.5 mm` lintel clearance.
- **Windows & Shutters:** Both `Window_Wide_Flat1` (`MI_WindowGlass` configured `transparent: true, depthWrite: false, opacity: 0.42`) and `WindowShutters_Wide_Flat_Closed` snap directly to the authored origin of each `Wall_UnevenBrick_Window_Wide_Flat` bay. Shutters are applied asymmetrically to 3 flanking/storage bays (`SH-F1`, `SH-E3`, `SH-R4`), leaving the front forge bay (`WN-F3`), east workbench (`WN-E1`), and west yard (`WN-W3`) windows open.
- **Roof & Timber Corbels:** `Roof_RoundTiles_8x8` sits at `(0, 3.00, 0)` (ridge along Z, wall plate rests at `Y = 2.987 m` on top of the `3.00 m` walls). `Roof_FrontSupports` (`5.49 m` wide carved corbels) sit centered on front/rear facades at `Y = 2.98 m` (`+0.488 m` clear above doorframes, `+0.337 m` above windows).
- **Gable Sealing Adaptation (Documented):** The 14-file handoff subset does not include an 8 m gable-end module (e.g., `Roof_Front_Brick8`). `Roof_Front_Brick4` (`4.30 × 2.92 m`, pitch `53.62°` matching the roof's `54.47°` pitch) is adapted with `scale = (1.83, 1.82, 1.0)` at `Y = 3.12 m` on both `Z = ±4.0` ends so it seats on the wall plate (`Y = 2.880 m`) and seals the entire triangle cleanly inside the roof tiles (apex `8.465 m`, `0.536 m` below ridge).
- **Twin Forge Chimneys:** Stacked flush (`0.000 m` vertical seam, zero coplanar brick-face Z-fighting): master west flue `CH-W1/W2/W3` (`0 → 3 → 6 → 9.18 m`), lower exterior forge hearth buttress `CH-WB` (`scaleY = 0.74`, `0 → 2.22 m`, `+0.107 m` clear under lowest west eave rafter `2.327 m`), and secondary east-rear flue `CH-E1/E2` (`0 → 3 → 6.18 m`).

## 3. Material & Lighting Setup (Preview)

- **8 shared PBR materials** (deduplicated across 14 GLTFs): `MI_UnevenBrick`, `MI_Brick`, `MI_Plaster`, `MI_RockTrim`, `MI_RoundTiles`, `MI_WoodTrim`, `MI_WoodTrim_Wear`, `MI_WindowGlass`.
- **18 shared `2048×2048` textures** deduplicated via `internTexture()` so GPU texture memory is never multiplied per GLTF.
- **Renderer:** `ACESFilmicToneMapping` (`exposure = 1.06`), `SRGBColorSpace`, `RoomEnvironment` PMREM (`environmentIntensity = 0.42`), warm golden-hour key light + cool sky/ground `HemisphereLight` + cool rim light, horizon-matched `FogExp2`, `PCFSoftShadowMap` with `isSoftwareGl` guard, and on-demand `requestRender()`.

## 4. Controls & Lifecycle

- **Camera:** Orbit (left drag), zoom (wheel), pan (right drag), presets (`Hero`, `Front`, `Forge Side`, `Rear`, `Fit`).
- **Layer toggles:** `Roof & Gables`, `Chimneys`, `Windows`, `Shutters`, `Quoins & Supports`, `Bounds`, `Grid`.
- **HUD:** Collapsible bottom dock (`H` key or handle button); compact top-left badge shows live `renderer.info` stats.
- **Single-building & cleanup invariant:** `Rebuild` cleanly clears the previous workshop group without touching cached templates; `beforeunload` disposes all cached geometries, materials, textures, PMREM target, ground helpers, controls, and renderer.

## 5. Local Preview URL (Windows / RTX 2050)

Serve the project root and open:

`http://localhost:3000/dev-assets/medieval-village-megakit-standard/_audit/workshop-prototype/index.html`

## 6. Future Emberfall Integration Notes

- Classify initially as **non-destructible modular building** or **static environment**; do **not** replace any of the 6 existing destructible buildings without a dedicated structural-support & Rapier debris migration design.
- Before runtime export to `public/assets/`, merge static geometry per material, decimate corner quoins/doorframes for LOD, and downscale/transcode shared `2048²` PNGs to `1024²` or KTX2.
