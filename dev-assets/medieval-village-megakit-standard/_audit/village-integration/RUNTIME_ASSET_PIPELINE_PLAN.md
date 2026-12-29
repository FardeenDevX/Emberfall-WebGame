# EMBERFALL — Runtime Asset Pipeline Plan

> **Scope:** Design the production pipeline to move only the curated Quaternius Medieval Village MegaKit assets required for the Cottage, Merchant House, and (optional) Blacksmith migration from `dev-assets/` into `public/assets/`, maximizing reuse of `src/game/VillageAssets.ts` and `scripts/prepare-medieval-village-assets.ts` conventions.

---

## 1. Key Discovery: 100% Texture & Material Sharing Across All 3 Prototypes

Programmatic inspection of the GLTF/BIN/PNG dependencies across all three completed prototypes shows:

| Prototype | Unique GLTFs | Unique Materials | Unique Textures | Notes |
| --- | ---: | ---: | ---: | --- |
| **Cottage (`static-cottage-01`)** | `10` | `7` | `15` | Only `Roof_RoundTiles_6x6.gltf` is unique to Cottage |
| **Blacksmith Workshop (`house-2` upgrade)** | `14` | `8` | `18` | `14/14` GLTFs are already in Merchant House! |
| **Merchant House (`static-merchant-01`)** | `29` | `9` | `19` | Superset of all materials & textures |
| **UNION of ALL 3 Buildings** | **`30`** | **`9`** | **`19`** | **`18 × 2048²` + `1 × 512²` = `48.39 MB` raw PNG disk** |

### Why Cross-GLTF Deduplication Is Mandatory
Parsing all `29` hydrated Merchant GLTFs revealed:
- **`131` raw image references → `19` unique PNGs (`112` duplicate uploads avoided!)**
- **`51` raw material references → `9` unique materials (`42` duplicate material states avoided!)**

Currently, `loadMedievalAssetBatch()` (`src/game/VillageAssets.ts:68–97`) deduplicates **by GLTF URL only**. It does **NOT** deduplicate textures or materials shared across *different* GLTF files. Loading 29 separate MegaKit GLTFs directly through `loadMedievalAssetBatch()` without caching would allocate **up to ~6.9× redundant texture objects** in memory unless fixed first!

---

## 2. Proposed `public/assets/` Directory Structure

Follow the existing `AssetPaths.ts` + `VillageAssets.ts` (`MEDIEVAL_BASE = '/assets/environment/medieval-village'`) convention so `scripts/check-assets.ts` validates every file automatically:

```text
public/assets/environment/medieval-village/
├── buildings/
│   ├── Bell_Tower.glb ... Stable.glb         # (existing 10 flat-shaded GLBs — untouched)
│   ├── Static_Cottage_01.glb                 # NEW (optional pre-baked static merged GLB, ~9 mats)
│   ├── Static_Merchant_01.glb                # NEW (optional pre-baked static merged GLB, ~9 mats)
│   └── Blacksmith_MegaKit.glb                # Phase E ONLY (10 pre-split section_* nodes)
├── megakit/                                  # NEW shared runtime texture & modular kit directory
│   ├── textures/                             # 19 deduplicated textures (1024² WebP/PNG or KTX2)
│   │   ├── T_Brick_{BaseColor,Normal,Roughness}.png (or .ktx2)
│   │   ├── T_Plaster_{BaseColor,Normal,ORM}.png
│   │   ├── T_RockTrim_{BaseColor,Normal,ORM}.png
│   │   ├── T_RoundTiles_{BaseColor,Normal,Roughness}.png
│   │   ├── T_UnevenBrick_{BaseColor,Normal,Roughness}.png
│   │   ├── T_WoodTrim_{BaseColor,Normal,Roughness}.png
│   │   └── T_VineLeaf_png.png                # 512×512 alpha cutout
│   └── modules/                              # Optional: individual geometry-only GLBs if runtime-assembled
└── props/                                    # (existing 21 props + fantasy-props — untouched)
```

> **Path Safety:** All runtime URLs must go through `assetUrl()` in `src/game/AssetPaths.ts` (`import.meta.env.BASE_URL`) so both dev server and subpath builds pass `scripts/check-assets.ts --check-dist`.

---

## 3. Recommended Format: Pre-Baked Static GLB + Shared External Textures

Compare the two candidate pipelines:

| Strategy | HTTP Requests | Draw Calls (Cottage + Merchant) | Texture Dedup | Maintenance | Verdict |
| --- | ---: | ---: | --- | --- | --- |
| **A. Runtime-load 30 separate GLTFs + 30 BINs** | `60+` requests | `188 + ~47 = ~235` (needs `InstancedMesh` code) | Requires runtime `internTexture`/`internMaterial` in `VillageAssets.ts` | Mirrors prototypes directly | Good for Phase B quick test |
| **B. Pre-baked GLBs (`Static_Cottage_01.glb`, `Static_Merchant_01.glb`) merged by material + shared external `megakit/textures/`** | **`2` GLBs + `19` textures** | **`~16` calls total** (`~7` Cottage + `~9` Merchant!) | **Guaranteed 19 textures total** (externalized URI or shared cache) | Reproducible via `scripts/prepare-megakit-buildings.ts` | **RECOMMENDED FOR PRODUCTION** |
| **C. Pre-baked self-contained GLBs (embedded textures)** | `2` GLBs | `~16` calls total | **BAD** — embeds duplicate copies of the 19 textures in every GLB (`~3×` download/VRAM!) | Simple | **REJECT** |

> **Important Note on Existing Assets:** Existing `public/assets/environment/medieval-village/buildings/*.glb` (`6.41 MB`) use flat PBR vertex/material colors (zero PNGs). By contrast, MegaKit Standard uses `2048²` PBR maps (`48.39 MB`). **Texture downscaling is mandatory before shipping to `public/assets/`**, and the existing `quaternius-stylized-nature-expansion` bark normal maps (`BirchTree_Bark_Normal.png` `8.5 MB`, `MapleTree_Bark_Normal.png` `7.7 MB`, `NormalTree_Bark_Normal.png` `5.9 MB`) should be included in the same `1024²` pass to free substantial headroom on RTX 2050 4 GB!

---

## 4. Texture Optimization Pipeline

1. **Resize `2048² → 1024²` (Immediate Phase A requirement):**
   - Tool: `sharp` / Pillow / Blender CLI (reproducible build script reading `dev-assets/` → writing `public/assets/environment/medieval-village/megakit/textures/`).
   - Keep `T_VineLeaf_png.png` at `512×512` (already compact, `1.33 MB` est. RGBA8+mip).
   - Preserves crisp texel density at typical 3rd-person camera distances (`8–40 m`) while cutting MegaKit disk from `48.39 MB` → **`~12–14 MB`** and est. uncompressed RGBA8+mip VRAM from `~385.3 MB` → **`~97.3 MB`** (a **74.7% reduction!**).
2. **Normal / ORM channel rules:**
   - Never convert `_Normal.png` or `_ORM.png` to sRGB; keep linear (`THREE.NoColorSpace`).
   - Apply `maxAniso` in `VillageAssets.ts` (already done by `trackObjectResources()`).
3. **Phase D upgrade — KTX2 / Basis Universal (`toktx` + `KTX2Loader`):**
   - Encode `BaseColor` / `Roughness` / `ORM` as UASTC/BC7 and `Normal` as BC5/RG.
   - Estimated GPU resident VRAM drops from `~97.3 MB` → **`~20–28 MB`** across all 19 textures.
   - Keep PNG fallback if `KTX2Loader` transcoder is omitted for offline builds.
4. **Alpha / transparency hygiene:**
   - `MI_Vine` (`T_VineLeaf_png.png`): set `alphaTest: 0.45`, `transparent: false`, `depthWrite: true`, `side: THREE.DoubleSide`, `castShadow: false` (matches `VillageWorld.ts` cutout foliage convention for zero overdraw sorting glitches!).
   - `MI_WindowGlass`: keep `transparent: true`, `depthWrite: false`, `castShadow: false`, `receiveShadow: false`.

---

## 5. Required Minimal Changes to `src/game/VillageAssets.ts` (Future Phase A)

Reuse existing `loadMedievalAssetBatch()`, `trackObjectResources()`, and `disposeObjectResources()` — add only 3 focused helpers:

1. **`createMegaKitResourceCache()`** (matching the proven `internTexture()` / `internMaterial()` pattern from `merchant-prototype/index.html`):
   - Caches `THREE.Texture` by canonical filename (`T_Brick_BaseColor.png`, etc.).
   - Caches `THREE.Material` by GLTF material name (`MI_Brick`, `MI_Plaster`, etc.) with `alphaTest` / `side` / `colorSpace` policies enforced once.
   - Allows `Blacksmith_MegaKit.glb` (Phase E) to call `mat.clone()` for per-building charring **while keeping `clonedMat.map === cachedTex`**.
2. **`mergeStaticBuildingByMaterial(group)`** (using `BufferGeometryUtils.mergeGeometries` from `three/addons/utils/BufferGeometryUtils.js`):
   - Collapses static non-destructible building groups into `1` draw call per unique material (`~7–9` calls per building instead of `47–234`).
   - Preserves separate `castShadow = false` pass flags for flat brick floor tiles, `MI_WindowGlass`, and `MI_Vine`.
3. **Disposal Lifecycle Safety:**
   - Track the **shared** `THREE.Texture` and `THREE.Material` cache entries **once** at village scope via `track()` (NOT inside every building clone's disposal list) so destroying/unloading a scene never disposes a texture still bound by another building.
   - Dispose temporary source GLTF geometries immediately after baking/merging (matching `createInstancedNatureMeshes()` in `VillageWorld.ts:950`).

---

## 6. Asset Validation Gate (`scripts/check-assets.ts`)

`scripts/check-assets.ts` already verifies:
- Exact case-sensitive `/assets/...` paths in `src/`
- Valid GLB magic header (`0x46546C67`) & byte length
- Every external `uri` in `.gltf` files exists with exact casing

> **Rule:** Never place unoptimized `2048²` PNGs or unused raw FBX/OBJ/MTL files inside `public/assets/`. Keep all `dev-assets/` strictly excluded from Vite `publicDir` and production builds.
