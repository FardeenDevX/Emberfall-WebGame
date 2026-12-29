# Workshop Validation Report — Automated Geometry & Asset Checks

All measurements below were executed directly against the actual extracted `.gltf`, `.bin`, and `.png` files and the exact `PLACEMENTS` array inside `index.html`.

## Summary Status

| Check | Result | Details |
| --- | --- | --- |
| 1. Asset dependencies | **PASS** | `14/14` GLTF, `14/14` BIN (byte lengths verified), `18/18` PNG, `0` missing |
| 2. JS module syntax | **PASS** | `OK (node --check passed, 0 syntax errors)` |
| 3. HTTP serving (port 3000) | **PASS** | `51/51` URLs returned HTTP `200` (`0` failed) |
| 4. Duplicate placements | **PASS** | `0` duplicate `(asset, pos, rotY)` entries |
| 5. Grounding & wall seams | **PASS** | Floor `Y=[-0.010, +0.010]` over ground `-0.012`; all 12 wall-to-wall seams `0.00000 m` |
| 6. Entrance & window alignment | **PASS** | Both doors clear `DoorFrame_Flat_Brick` lintel (`2.1354 - 2.1349 = +0.0005 m`); all 6 windows & 3 shutters snapped at exact wall-bay origins |
| 7. Roof, gable & chimney clearance | **PASS** | Ridge `9.001 m`, master chimney crown `9.178 m` (`+0.177 m` proud), west buttress top `2.220 m` (`+0.107 m` under lowest eave `2.327 m`), 0.0000 m vertical flue gaps |
| 8. Texture loading & integrity | **PASS** | `18/18` PNGs valid IHDR, all `2048×2048`, deduplicated to 18 shared GPU textures |
| 9. Browser / GPU WebGL screenshot | **UNAVAILABLE** | Headless container has `NO_BROWSER_BIN` and `NO_GPU_DRI` — live visual inspection remains pending locally on Windows / RTX 2050 |

## Defects Caught & Fixed During Validation

1. **West exterior buttress eave collision (FIXED):** Initial `CH-WB` placement at `X = -4.45`, `scaleY = 0.84` (`maxY = 2.520 m`) reached `X = -4.950`, clipping `0.19 m` into the `X = -4.7` eave rafters (`2.327 m`). Fixed by shifting to `pos = [-4.43, 0.0, -1.35]`, `scale = [1, 0.74, 1]` (`maxY = 2.220 m`, **`+0.107 m` clear** under the lowest eave vertex `2.327 m` and tucked `1.6 cm` into the west wall at `X = -4.000`).
2. **Gable sill lip overlap (FIXED):** Initial `GB-F`/`GB-R` at `Y = 2.98`, `scaleY = 1.86` dipped its bottom sill lip to `Y = 2.735 m`, overlapping `Roof_FrontSupports` (`Y = 2.862..3.093`). Fixed by raising to `Y = 3.12`, `scale = [1.83, 1.82, 1.0]` so the bottom sill sits at `Y = 2.880 m` (matching the wall-plate `2.877 m`) and the apex settles cleanly at `Y = 8.465 m` (`0.536 m` inside the `9.001 m` ridge tiles).

## Detailed Measurements

### Wall-to-Wall Seam Gaps (2.000 m Modular Grid)
| Facade | Adjacent Seam Gaps (m) |
| --- | --- |
| Front (Z = +4) | `[-0.0, -0.0, -0.0]` |
| Rear (Z = -4) | `[-0.0, -0.0, -0.0]` |
| East (X = +4) | `[-0.0, -0.0, -0.0]` |
| West (X = -4) | `[-0.0, -0.0, -0.0]` |

### Entrance Clearances
- **Front (`DF-F` / `DR-F`)**: frame `X=[-1.7882, -0.2136]`, `Y=[-0.0017, 2.3740]`, `Z=[3.7049, 4.1992]`; leaf `X=[-1.5586, -0.4407]`, `Y=[0.0352, 2.1349]`, `Z=[3.8824, 4.0031]`.
- **Rear (`DF-R` / `DR-R`)**: frame `X=[0.2136, 1.7882]`, `Y=[-0.0017, 2.3740]`, `Z=[-4.1992, -3.7049]`; leaf `X=[0.4407, 1.5586]`, `Y=[0.0352, 2.1349]`, `Z=[-4.0031, -3.8824]`.
- Both door leaves sit recessed inside the stone jamb with `+0.0005 m` lintel clearance (`Door_1_Flat` top `2.1349 m` vs `DoorFrame_Flat_Brick` inner lintel `2.1354 m`).

### Roof Overhangs & Adapted Gable Clearance
- **`Roof_RoundTiles_8x8` world bounds**: `X=[-4.976, 4.976]`, `Y=[2.220, 9.001]`, `Z=[-5.085, 5.247]`.
- **Overhangs beyond `8×8 m` brick walls**: East `+0.976 m`, West `-0.976 m`, Front `+1.247 m`, Rear `-1.085 m`.
- **`Roof_FrontSupports` clearance**: `+0.488 m` above front stone doorframe, `+0.337 m` above wide windows.

| Gable Check Point | Scaled World `(±X, Y)` | Roof Wood Min Y | Roof Top Tile Max Y | Clearance |
| --- | --- | ---: | ---: | --- |
| Apex | `(±0.000, 8.465)` | `8.066` | `9.001` | `+0.536 m inside top tile` |
| Mid-slope | `(±1.610, 6.329)` | `5.814` | `6.761` | `+0.432 m inside top tile` |
| Base corner | `(±3.944, 3.155)` | `2.987` | `3.598` | `+0.444 m inside top tile` |

### Chimney Stack Seams & Protrusion
- **Master West Stack (`CH-W1`→`CH-W2`→`CH-W3`)**: `Y = 0.000 → 3.000 → 6.000 → 9.178 m` (vertical seams: `0.0000 m`, `0.0000 m`; **`+0.177 m` proud above ridge**, zero brick-face Z-fighting).
- **West Exterior Buttress (`CH-WB`)**: `X=[-4.930, -3.984]`, `Y=[0.000, 2.220]` (`+0.107 m` below lowest roof/rafter vertex `2.327 m`).
- **Secondary East-Rear Flue (`CH-E1`→`CH-E2`)**: `Y = 0.000 → 3.000 → 6.178 m` (vertical seam: `0.0000 m`; rises above east slope at `X=+2.85`).

### Honest Limitations & Remaining Local Visual Checks
- **No live WebGL screenshots or GPU tests were captured** in this headless container (`NO_BROWSER_BIN`, `NO_GPU_DRI`).
- **Adapted gable infill (`Roof_Front_Brick4`)**: the 14-file handoff does not include an 8 m brick gable module (`Roof_Front_Brick8`), so `Roof_Front_Brick4` is scaled `1.83×` X / `1.82×` Y (`Z = 1.0×`). Visually inspect timber beam thickness & plaster tiling on your local RTX 2050.
- Visually inspect the **exterior brick buttress** (`CH-WB`) proportion under the west eave, **chimney-through-roof tile intersection**, **stone corner quoins** wrapping the uneven-brick seams, and **`MI_WindowGlass`** transparency.
- Open locally via: `http://localhost:3000/dev-assets/medieval-village-megakit-standard/_audit/workshop-prototype/index.html`.
