# EMBERFALL — Two-Storey Merchant House Validation Report

## 1. Automated Verification Summary

All automated static, dependency, geometry, and local HTTP checks were executed directly against `dev-assets/medieval-village-megakit-standard/_audit/merchant-prototype/index.html` and the extracted GLTF/BIN/PNG files.

| Check | Result | Details |
| --- | --- | --- |
| JavaScript module syntax (`node --check`) | **PASS** | Exit code `0`, zero syntax errors |
| Unique GLTF assets | **PASS** | `29/29` loaded, `0` unused keys in `FILES` |
| External `.bin` buffers | **PASS** | `29/29` present, `0` missing |
| Referenced `.png` textures | **PASS** | `19/19` present, `0` missing |
| Unique placement IDs | **PASS** | `145/145` unique |
| Exact duplicate `(asset, pos, rotY, scale)` | **PASS** | `0` duplicates |
| Window / wall opening parity | **PASS** | `15` windowed walls = `15` wide windows (`6` ground + `9` upper), `5` closed shutters all paired with windows |
| Local dev-server HTTP check (`localhost:3000`) | **PASS** | `82/82` HTTP `200` (`index.html` + `4` Three.js modules + `29` GLTF + `29` BIN + `19` PNG), `0` errors |
| Overall bounding box | **PASS** | `12.10 × 12.20 × 11.19 m` (`Y: -0.019 → 12.178 m`) |

## 2. Geometry, Clearance & Seam Checks

| Assembly Check | Measured Result | Status |
| --- | --- | --- |
| Ground brick floor datum (`GF-*`) | `Y ∈ [-0.010, +0.010] m` (flush on ground plane `-0.012 m`) | **PASS** |
| Upper wood floor datum (`UF-*`, `BK-D*`) | `Y ∈ [2.990, 3.010] m` | **PASS** |
| Ground doors in stone frames (`DF1-F`/`DR1-F`, `DF1-R`/`DR1-R`) | Opening `X[-0.554, 0.555], topY=2.135`; door `X[-0.559, 0.559], Y[0.035, 2.135]` (`+0.5 mm` lintel clearance, `-4.2 mm` snug jamb seat per side) | **PASS** |
| Upper balcony door in wood frame (`DF2-F`/`DR2-F`) | Opening `X[-0.559, 0.559], topY=2.246`; door `X[-0.559, 0.559], Y[0.035, 2.135]` (`+11.1 cm` lintel clearance, snug jamb seat) | **PASS** |
| Exterior staircase (`ST-01`) arrival | Low step `Y=0.083 m` at `Z=-2.564 m`; top tread `Y=2.996 m` at `Z=1.999 m` meeting `BK-D5` (`Y=3.00 m, Z=2.00 m`) with open north edge | **PASS** |
| `ST-01` vs upper east window (`W2N-E3`) | Full AABBs overlap slightly only due to vertical span; **actual `ST-01` vertices inside `W2N-E3`, `W2N-E1`, `SH-2E3` = `0`** (`Y_max=2.736 m` vs window sill `3.944 m`, **`+1.21 m` clearance**) | **PASS** |
| Balcony support posts (`BK-P1..4`) | All 4 grounded `Y = 0.000 → 3.000 m` directly under balcony deck outer corners | **PASS** |
| West market awning (`AW-L/C1/R`) | Seamless joins at `Z = -1.000 m` and `Z = +1.000 m`; outer L/R trims face `-Z`/`+Z` correctly; front lip `Y = 2.589 m` (**`+6.5 cm` above ground windows `2.524 m`**); back beam `Y = 3.837 m` (**`+10.7 cm` below upper sills `3.944 m`**) | **PASS** |
| Sealed gables (`GB-F`, `GB-R`) vs roof | `pos.y = 6.00`, `scale = [1.79, 1.82, 1.0]`, **`0.000 m` protrusion** outside roof slope | **PASS** |
| Dormers (`DM-E`, `DM-W`) vs roof & chimney | Seated at `pos.y = 6.80` (front base `6.83 m` tucked solidly into `6.75–7.00 m` tiles; back ridge `9.47 m` meeting roof slope `9.76 m`); diagonal offset clears NW chimney `CH-1..4` by **`+2.03 m`** | **PASS** |
| Chimney stack (`CH-1..4`) | Continuous shaft `Y = 0.000 → 12.178 m` (`+0.18 m` proud above `12.001 m` ridge); overlaps only `RF-MAIN` intentionally where flue exits roof | **PASS** |
| Climbing vines (`VN-1..6`) | **0 AABB overlaps** across all windows, shutters, doors, awning, stairs, corners, corbels, and roof eaves (`VN-1..6` all return `[]`) | **PASS** |

## 3. Defects Found & Fixed During Validation

1. **West awning clipping ground windows (`AW-L/C1/R`):** Original `Y = 2.45` dropped front lip to `2.289 m`, overlapping `W1N-W2`/`W1N-W3` (`maxY = 2.524 m`) by `0.235 m`. **Fixed:** Raised to `Y = 2.75` (`0` overlaps, `+6.5 cm` lower clearance, `+10.7 cm` upper sill clearance).
2. **West dormer intersecting chimney (`DM-W` vs `CH-3/CH-4`):** Original `DM-W` at `Z = -1.10` (`Z ∈ [-2.32, +0.12]`) overlapped `CH-3/4` (`Z ∈ [-3.05, -2.05]`) by `0.26–0.27 m`. **Fixed:** Re-arranged dormers diagonally (`DM-E` at `Z = -1.20`, `DM-W` at `Z = +1.20`), yielding `+2.03 m` chimney clearance.
3. **Dormer base floating above roof tiles (`DM-E`/`DM-W`):** Original `pos.y = 7.25` left front base (`7.28 m`) floating `+22–87 cm` above roof tiles (`6.49–7.06 m`). **Fixed:** Lowered to `pos.y = 6.80` so both front cheek and rear ridge embed cleanly into the slope.
4. **Gable width slightly poking through roof slope (`GB-F`/`GB-R`):** Original `pos.y = 6.12, scale = [1.83, 1.82, 1.0]` poked `0.169 m` (6 vertices) outside the slope. **Fixed:** Adjusted to `pos.y = 6.00, scale = [1.79, 1.82, 1.0]` (`0.000 m` protrusion).
5. **Vine overlaps (`VN-1..6`):** Original `VN-2` covered shuttered window `W2N-F1`/`SH-2F1`; `VN-3`/`VN-4` overlapped `ST-01`; `VN-6` overlapped `AW-R`; upper vines extended into `RF-MAIN` eave. **Fixed:** Relocated and scaled all 6 vines onto solid windowless bays (`0` overlaps on all 6).
6. **Comment mismatch:** Updated window count comment from `5 ground + 8 upper = 13` to `6 ground + 9 upper = 15`.

## 4. Verification Limitations (Honest Disclosure)

- This container is **headless** with **no browser binary** (`NO_BROWSER_BIN`) and **no hardware GPU device** (`NO_GPU_DRI`).
- Consequently, **no visual WebGL screenshots, interactive orbit tests, or NVIDIA RTX 2050 FPS benchmarks** were performed in this environment.
- Visual sign-off should be performed locally in a desktop browser at:
  `http://localhost:3000/dev-assets/medieval-village-megakit-standard/_audit/merchant-prototype/index.html`

## 5. Protection Invariants

Untouched: `src/`, `public/assets/`, `dev-assets/medieval-village-megakit-standard/_audit/prototype/index.html` (accepted cottage), and `dev-assets/medieval-village-megakit-standard/_audit/workshop-prototype/` (completed blacksmith workshop). No Git commits or pushes performed.
