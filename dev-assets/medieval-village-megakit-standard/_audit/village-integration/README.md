# EMBERFALL — Phase 4 Complete Village Integration Audit

> **STRICTLY READ-ONLY PLANNING DELIVERABLE.** Zero files inside `src/` or `public/assets/` were modified, zero existing prototypes were altered, and no Git commits or pushes were made.
>
> **Measurement Disclosure:** This headless container has no browser binary or GPU (`NO_BROWSER_BIN`, `NO_GPU_DRI`). All geometry, coordinate, clearance, and disk figures were computed directly from source code and binary GLB/GLTF files. All VRAM and frame-rate numbers are clearly marked **estimates** to be verified locally on the target **AMD Ryzen 7 7435HS / 16 GB RAM / NVIDIA RTX 2050 (4 GB VRAM)** laptop.

---

## Executive Summary

1. **Existing Environment Status:** Phases 1–4 (Nature Overhaul, Medieval Village Architecture & Fantasy Props, Terrain/Roads/Landscaping, and Lighting/Atmosphere) are **all present** in the active workspace. None of the three MegaKit Standard prototypes are integrated into `src/` or `public/assets/` yet.
2. **Proposed New Static Buildings (No Duplicate Blacksmith!):**
   - **`static-cottage-01` — Southway Cottage** (Phase 1 Cottage prototype) at **`(-12.0, 0, 36.0)`**, `rotY = -90°` (facing East onto Grand South Avenue) — **`0` trees, `0` bushes, `0` rocks displaced**, `+14.8 m` inside the flat plateau rim.
   - **`static-merchant-01` — Merchant Guild House** (Phase 3 Merchant prototype) at **`(-38.0, 0, -22.0)`**, `rotY = +20.1°` (balcony facing SSE toward Tavern Hall & E–W Avenue) — **`0` trees, `0` rocks, `1` auto-cleared bush**, `+5.9 m` inside the flat plateau rim.
   - **`house-2` — Blacksmith Forge** (Phase 2 Workshop prototype) is planned **strictly as an in-place, feature-flagged exterior migration** at `(22.0, -22.0)` preserving all `10` sections, `260 HP`, collapse cascade, and charring isolation.
3. **100% Texture Sharing Discovery:** Across all 3 prototypes (`30` unique GLTFs), there are only **`9` unique materials** and **`19` unique textures** (`131` raw image refs → `19` unique!). Downscaling `2048² → 1024²` cuts disk from `48.39 MB → ~12–14 MB` and estimated RGBA8+mip VRAM from **`~385.3 MB → ~97.3 MB`** (`-74.7%`), and **adding the 2nd and 3rd buildings costs `0 MB` extra texture VRAM** once shared caching is wired into `VillageAssets.ts`.
4. **Two Real Source Caveats Flagged Before Implementation:**
   - `Roof_RoundTiles_6x6.gltf` (Cottage roof) is verified in `gltf_audit.json` (`8.25 × 5.67 × 8.03 m`, `2` primitives) but not currently hydrated inside `dev-assets/` (only the `38` Workshop+Merchant GLTFs are present here); its triangle count must be read from the full local Windows pack during Phase B.
   - Existing `Blacksmith.glb` (`house-2`) has a chimney side discrepancy between `StructuralSupportGraph.ts` (rear-right `(+1.08, 7.51, -2.58)`) and `VillageWorld.ts` smoke plume (rear-left `(-2.2, 8.8, -1.2)`). Phase E aligns both to the Workshop's main rear-left flue `(-2.65, 9.25, -1.35)`.

---

## Deliverable Index

| File | Contents |
| --- | --- |
| [`CURRENT_VILLAGE_LAYOUT_AUDIT.md`](./CURRENT_VILLAGE_LAYOUT_AUDIT.md) | Phase 1–4 verification matrix, exact inventory of 6 destructible houses, 5 landmarks, 4 gates, roads/spurs, props, 120 trees / 64 bushes / 33 rocks, GLB metrics, ASCII plateau map, and test invariants |
| [`NEW_BUILDING_PLACEMENT_PLAN.md`](./NEW_BUILDING_PLACEMENT_PLAN.md) | Real prototype footprints, verified door/facade orientations, full clearance matrices for Primary Pair + Alternative Option A, district layout sketch, and physics/navigation hooks |
| [`BLACKSMITH_MIGRATION_SAFETY_PLAN.md`](./BLACKSMITH_MIGRATION_SAFETY_PLAN.md) | Complete `house-2` destruction contract, 66-piece → 10 `section_<key>` mapping, chimney mismatch fix, `+1.89 m` apron clearance check, feature-flag rollback plan, and test checklist |
| [`RUNTIME_ASSET_PIPELINE_PLAN.md`](./RUNTIME_ASSET_PIPELINE_PLAN.md) | 100% texture sharing proof, `public/assets/` layout, baked external-texture GLB strategy, `1024²` + KTX2 pipeline, `VillageAssets.ts` cache/merge helpers, and disposal lifecycle |
| [`PERFORMANCE_BUDGET.md`](./PERFORMANCE_BUDGET.md) | Exact current baseline vs incremental geometry/draw-call/collider impact, `Corner_ExteriorWide_Brick` hotspot, honest VRAM estimates (`2048²` vs `1024²` vs KTX2), shadow-caster rules, and RTX 2050 targets |
| [`INTEGRATION_PHASES.md`](./INTEGRATION_PHASES.md) | Ordered Phase A → F execution roadmap with dependencies, risks, mitigations, and acceptance gates |
| [`proposed_placements.json`](./proposed_placements.json) | Machine-readable JSON of verified current structures, proposed static placements, Blacksmith migration metadata, Alternative Option A, and shared resource budget |
| `README.md` | This executive summary and index |

---

## Recommended Immediate Next Action

Review `NEW_BUILDING_PLACEMENT_PLAN.md` and confirm whether you prefer the **Primary Pair** (`Cottage @ (-12, 36)` + `Merchant @ (-38, -22)`) or **Alternative Option A** (`Merchant @ (-12, 38)` + `Cottage @ (-34, -28)`), then approve **Phase A** (`scripts/prepare-megakit-buildings.ts` + `createMegaKitResourceCache()` in `src/game/VillageAssets.ts`).
