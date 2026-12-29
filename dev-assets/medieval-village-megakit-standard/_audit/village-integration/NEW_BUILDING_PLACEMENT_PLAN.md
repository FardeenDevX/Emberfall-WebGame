# EMBERFALL — New Building Placement Plan

> **Special Blacksmith Rule (STRICTLY ENFORCED):** **NO duplicate blacksmith building is proposed.** Emberfall already contains a destructible Blacksmith Forge (`house-2`, `Blacksmith.glb`) at `(22.0, -22.0)` with outdoor smithing vignettes (`bs-workbench`, `bs-anvil-log`, `bs-bucket`, `bs-chest`, `bs-spare-anvil`). The Phase 2 Brick Blacksmith Workshop prototype is planned strictly as an **in-place exterior migration** of `house-2` — see `BLACKSMITH_MIGRATION_SAFETY_PLAN.md`.

Only **two new static MegaKit buildings** are proposed for placement on the `y = 0` flat plateau (`R ≤ 58.0 m`).

---

## 1. Real Prototype Footprints & Orientation Conventions

| Prototype | Source Spec | Local Footprint `[W × H × D]` | Local Front Door / Hero Facade | Proposed Role |
| --- | --- | --- | --- | --- |
| **Phase 1: Timber-and-Plaster Cottage** | `_audit/prototype/index.html` + `gltf_audit.json` (`Roof_RoundTiles_6x6`) | **`8.25 × 8.80 × 8.03 m`** (roof eaves over `6×6 m` core; wall `3.125 m` + roof `5.672 m`) | **`-Z`** (`door` at `z = -3.235`) | **NEW Static** (`static-cottage-01`) |
| **Phase 3: Two-Storey Merchant House** | `_audit/merchant-prototype/` (verified) | **`12.10 × 12.20 × 11.19 m`** (`8×8 m` hall + balcony + stair + awning) | **`+Z`** balcony (`z = +5.0`), **`-X`** market awning (`x = -4.0`), **`+X`** exterior stair (`x = +5.0`) | **NEW Static** (`static-merchant-01`) |
| **Phase 2: Brick Blacksmith Workshop** | `_audit/workshop-prototype/` (verified) | **`10.98 × 9.20 × 11.08 m`** (`8×8 m` hall + L-apron) | **`+Z`** main entrance (`WL-F2` at `z = +4.0`) | **NO NEW SLOT** — migrates `house-2` (`22.0, -22.0`) |

> **Rotation formula (Three.js right-handed `+Y` up):** `x' = x·cos(θ) + z·sin(θ)`, `z' = -x·sin(θ) + z·cos(θ)`. Verified against all three prototype source files so doors face roads and aprons rather than walls or trees.

---

## 2. Recommended Primary Placement Pair (Zero Trees / Zero Rocks Disturbed)

### A. `static-cottage-01` — Southway Cottage (Residential District Extension)
- **Position:** `(-12.0, 0, 36.0)`
- **Rotation (`rotY`):** `-1.5708 rad` (`-90.0°`) → local front door `(0, 0, -1)` faces **`(+1, 0, 0)` (due East straight onto Grand South Avenue!)**.
- **Keepout radius:** `5.6 m` (outer roof corners `max R = 43.20 m`, **`+14.80 m` inside `R = 58 m` flat plateau**).
- **World-space outer roof corners `(x, z, R)`:** `(-7.99, 31.88, 32.86)`, `(-16.02, 31.88, 35.67)`, `(-7.99, 40.12, 40.91)`, `(-16.02, 40.12, 43.20)`.
- **Why this site wins:** Extends the Southwest Residential District cleanly south of Bakery Cottage (`house-1`), anchors the player's arrival corridor along Grand South Avenue without crowding spawn (`21.22 m` away), and disturbs **0 trees, 0 bushes, and 0 rocks**.
- **Suggested future dressing (not required in Phase B):** `~6 m` stepped cobble walkway from `x = -8.0, z = 36.0` east to `x = -2.6, z = 36.0` plus 1 fence segment on south yard edge.

### B. `static-merchant-01` — Merchant Guild House (Northwest Trade Quarter)
- **Position:** `(-38.0, 0, -22.0)`
- **Rotation (`rotY`):** `+0.3500 rad` (`+20.1°`) →
  - Balcony (`+Z`) faces **`(+0.34, 0, +0.94)`** (South-Southeast toward Tavern Hall, E–W Avenue & Plaza crossroads).
  - Exterior Stair (`+X`) faces **`(+0.94, 0, -0.34)`** (East-Northeast toward Bell Tower).
  - Market Awning (`-X`) faces **`(-0.94, 0, +0.34)`** (West-Southwest onto open trade forecourt).
- **Keepout radius:** `7.4 m` (matches Tavern Hall `Inn`; outer corners `max R = 52.09 m`, **`+5.91 m` inside `R = 58 m` flat plateau**).
- **World-space outer corners `(x, z, R)`:** `(-45.60, -25.18, 52.09)`, `(-41.76, -14.67, 44.27)`, `(-34.24, -29.33, 45.08)`, `(-30.40, -18.82, 35.75)`.
- **Why this site wins:** Occupies the single largest unused flat quadrant on the village map (`NW Trade Quarter`), creates strong architectural balance opposite the NE Industrial District (Blacksmith + Sawmill), leaves generous breathing room around Tavern Hall (`25.10 m`) and Bell Tower (`24.74 m`), and disturbs **0 trees and 0 rocks** (only **1** bush at `3.1 m` is auto-cleared by `isPointNearAnyStructure()`).
- **Suggested future dressing (Phase C polish):** Curved dirt/cobble trade spur branching north-west off E–W Avenue around `(-28, 0)` up to `(-36, -14)` plus 2 merchant crates/barrels under the west awning.

---

## 3. Full Mathematical Clearance Matrices

### `static-cottage-01` @ `(-12.0, 36.0)`, `keepout = 5.6 m`
| Reference | Pos `(x, z)` | Center Dist | Keepout Gap | Status |
| --- | --- | ---: | ---: | --- |
| `house-1` (Bakery Cottage) | `(-22.0, 18.0)` | `20.59 m` | `+8.59 m` | CLEAR (exceeds existing min `18.44 m`) |
| `house-3` (Alderman Manor) | `(-40.0, 22.0)` | `31.30 m` | `+18.50 m` | CLEAR |
| `house-5` (Tavern Hall) | `(-20.5, -4.0)` | `40.89 m` | `+27.89 m` | CLEAR |
| `house-4` (Weaver House) | `(24.0, 14.0)` | `42.19 m` | `+30.19 m` | CLEAR |
| `house-6` (Herbalist Hut) | `(38.0, -2.0)` | `62.80 m` | `+51.40 m` | CLEAR |
| `house-2` (Blacksmith Forge) | `(22.0, -22.0)` | `67.23 m` | `+55.03 m` | CLEAR |
| `landmark-gazebo` | `(12.0, 22.0)` | `27.78 m` | `+18.78 m` | CLEAR |
| `landmark-stable` | `(46.0, 28.0)` | `58.55 m` | `+45.35 m` | CLEAR |
| `landmark-bell-tower` | `(-14.0, -28.0)` | `64.03 m` | `+53.23 m` | CLEAR |
| `landmark-sawmill` | `(44.0, -22.0)` | `80.62 m` | `+68.22 m` | CLEAR |
| `landmark-mill` | `(12.0, -42.0)` | `81.61 m` | `+70.21 m` | CLEAR |
| `static-merchant-01` (new) | `(-38.0, -22.0)` | `63.56 m` | `+50.56 m` | CLEAR |
| Spawn / Well / Plaza Rim | `(0, 18.5)` / `(0, 0)` | `21.22 m` / `37.95 m` | `+23.95 m` past plaza | CLEAR |
| N–S Road centerline | `x = 0` | `12.00 m` | `~5.4 m` front apron | CLEAR |
| Nearest Fence / Prop / Bench / Cart | `(-13.0, 24.5)` etc. | `11.5 m` / `20.4 m` / `14.4 m` / `23.3 m` | — | CLEAR |
| Nearest Tree / Bush / Rock | deterministic | **`20.3 m` / `6.3 m` / `9.0 m`** | **`0` displaced** | **ZERO DISPLACEMENT** |

### `static-merchant-01` @ `(-38.0, -22.0)`, `keepout = 7.4 m`
| Reference | Pos `(x, z)` | Center Dist | Keepout Gap | Status |
| --- | --- | ---: | ---: | --- |
| `house-5` (Tavern Hall) | `(-20.5, -4.0)` | `25.10 m` | `+10.30 m` | CLEAR |
| `house-1` (Bakery Cottage) | `(-22.0, 18.0)` | `43.08 m` | `+29.28 m` | CLEAR |
| `house-3` (Alderman Manor) | `(-40.0, 22.0)` | `44.05 m` | `+29.45 m` | CLEAR |
| `house-2` (Blacksmith Forge) | `(22.0, -22.0)` | `60.00 m` | `+46.00 m` | CLEAR |
| `house-4` (Weaver House) | `(24.0, 14.0)` | `71.69 m` | `+57.89 m` | CLEAR |
| `house-6` (Herbalist Hut) | `(38.0, -2.0)` | `78.59 m` | `+65.39 m` | CLEAR |
| `landmark-bell-tower` | `(-14.0, -28.0)` | `24.74 m` | `+12.14 m` | CLEAR |
| `landmark-mill` | `(12.0, -42.0)` | `53.85 m` | `+40.65 m` | CLEAR |
| `landmark-gazebo` | `(12.0, 22.0)` | `66.60 m` | `+55.80 m` | CLEAR |
| `landmark-sawmill` | `(44.0, -22.0)` | `82.00 m` | `+67.80 m` | CLEAR |
| `landmark-stable` | `(46.0, 28.0)` | `97.75 m` | `+82.75 m` | CLEAR |
| `static-cottage-01` (new) | `(-12.0, 36.0)` | `63.56 m` | `+50.56 m` | CLEAR |
| Spawn / Well / Plaza Rim | `(0, 18.5)` / `(0, 0)` | `55.54 m` / `43.91 m` | `+29.91 m` past plaza | CLEAR |
| E–W Road centerline | `z = 0` | `22.00 m` | — | CLEAR |
| Nearest Fence / Prop | `(-29.5, -10.5)` / `(-18.6, -12.4)` | `14.3 m` / `21.6 m` | — | CLEAR |
| Nearest Tree / Bush / Rock | deterministic | **`15.6 m` / `3.1 m` / `9.1 m`** | **`1` bush auto-cleared** | CLEAR (via `isPointNearAnyStructure`) |

---

## 4. Alternative Option (If Merchant House Is Desired on Grand South Avenue)

If during visual review the user prefers the **Two-Storey Merchant House** to be the hero building flanking the player's main arrival avenue instead of the NW quarter:

| Building | Position `(x, z)` | `rotY` | Road Dist | Nearest Structure | Displaced Vegetation |
| --- | --- | ---: | ---: | --- | --- |
| `static-merchant-01` (Alt A) | `(-12.0, 38.0)` | `+π/2` (`+90°`, balcony faces `+X` Grand Avenue) | `12.0 m` | `house-1` `22.4 m` (`+8.6 m` gap) | `0` trees, `0` rocks, `1` bush (`4.4 m`, auto-cleared) |
| `static-cottage-01` (Alt A) | `(-34.0, -28.0)` | `+0.50 rad` (`+28.6°`, door faces NW? **No — adjust to `rotY = -2.64 rad` so `-Z` faces SE!**) | `28.0 m` | `landmark-bell-tower` `20.0 m` (`+9.2 m` gap) | `0` trees, `0` bushes, `1` rock (`3.2 m`, auto-cleared) |

> **Recommendation:** Stick with the **Primary Pair** (`Cottage @ (-12, 36)` + `Merchant @ (-38, -22)`) first because it achieves **0 displaced trees, 0 displaced rocks, only 1 auto-cleared bush**, higher plateau margin on the arrival cottage (`+14.8 m`), and preserves an unobstructed south sightline around spawn.

---

## 5. Updated District Layout Sketch (`R ≤ 58 m`)

```text
  NW Quarter: [N2] Merchant Guild House (-38, -22)   |   NE Industrial: [B] Bell Tower, [M] Mill, [2*] Blacksmith, [Z] Sawmill
  ----------------------------------------------------+-----------------------------------------------------------------------
  West Plaza: [5] Tavern Hall (-20.5, -4)             |   East Plaza:    [6] Herbalist Hut (38, -2)
  ----------------------------------------------------+-----------------------------------------------------------------------
  SW Resid.:  [3] Alderman, [1] Bakery,               |   SE / Farmland: [4] Weaver, [G] Gazebo, [T] Stable
              [N1] Southway Cottage (-12, 36)         |
```
*(Legend: `[N1]` = new static Cottage, `[N2]` = new static Merchant House, `[2*]` = existing destructible Blacksmith enhanced in place — NO duplicate blacksmith.)*

---

## 6. Physics & NPC Navigation Registration

- **Colliders:** Add simplified **static compound box colliders** (`1`–`3` oriented boxes per building, NOT triangle meshes and NOT wall-sliced destructible shells):
  - `static-cottage-01`: `1` solid box (`[3.15, 3.0, 3.15]` half-extents at `y = 3.0`).
  - `static-merchant-01`: `3` boxes (`main 4.1×4.5×4.1`, `balcony 4.0×0.15×1.0` + post strip, `east stair ramp/block 1.0×1.8×3.1`).
- **Destruction Registry:** Add both as `destructible: false` (`classification: 'static_landmark'`) in a new `STATIC_MEGA_BUILDINGS` array (or append to `LANDMARK_PLACEMENTS`, which `VillageNavigation.ts` and `tests/quality-correction.test.ts:185` both consume dynamically!). Note: adding to `LANDMARK_PLACEMENTS` automatically keeps `isPointNearAnyStructure()`, `groundHeightAt()` tests, and NPC obstacle avoidance 100% consistent.
