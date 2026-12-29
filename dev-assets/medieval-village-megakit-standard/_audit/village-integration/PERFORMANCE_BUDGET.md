# EMBERFALL — Phase 4 Incremental Performance Budget

> **Honesty & Measurement Notice:** This headless container has **no browser binary or GPU (`NO_BROWSER_BIN`, `NO_GPU_DRI`)**. **Zero FPS, frame-time, or actual GPU VRAM measurements were taken.** Every triangle, primitive, disk byte, and collider count below is **exact from source/binary assets**; every VRAM figure is a **theoretical RGBA8 + mipmap (`width × height × 4 × 4/3`) estimate** and must be validated locally on the target laptop.
>
> **Target Hardware:** AMD Ryzen 7 7435HS · 16 GB RAM · **NVIDIA RTX 2050 (4 GB VRAM)**

---

## 1. Current Baseline (Verified from `public/assets/` & `src/game/`)

| Subsystem | Asset Count | Exact Triangles | Exact Primitives / Calls (pre-merge) | Disk Size | PNG Textures |
| --- | ---: | ---: | ---: | ---: | ---: |
| 6 Destructible Buildings (`House_1..4`, `Blacksmith`, `Inn`) | `6` GLBs | **`36,027`** | `328` (per-building sections) | `3.45 MB` | **`0`** (flat PBR) |
| 4 Static Building Landmarks (`Bell_Tower`, `Mill`, `Sawmill`, `Stable`) | `4` GLBs | **`30,506`** | `43` | `2.97 MB` | **`0`** (flat PBR) |
| 21 Medieval Props (`props/*.glb`, incl. `Gazebo`, `Well`, `Cart`, etc.) | `21` GLBs | **`16,320`** | `51` (plus instanced copies) | `1.30 MB` | **`0`** (flat PBR) |
| Stylized Nature (`stylized-nature/`) | `4` GLTFs | instanced | `~10` instanced batches | `4.57 MB` | `6` (`3.61 MB`) |
| Nature Expansion (`quaternius-stylized-nature-expansion/`) | `5` GLTFs | instanced | `~10` instanced batches | `25.25 MB` | `11` (`24.76 MB`)* |
| Fantasy Props (`fantasy-props/Exports/glTF/`) | `26` GLTFs | instanced/placed | `~35+` | `31.20 MB` | `12` (`29.42 MB`) |

*\*Includes three very large bark normal maps already resident in `public/assets/`: `BirchTree_Bark_Normal.png` (`8.5 MB`), `MapleTree_Bark_Normal.png` (`7.7 MB`), and `NormalTree_Bark_Normal.png` (`5.9 MB`). Downscaling these alongside the MegaKit textures is a major RTX 2050 win.*

---

## 2. Incremental Geometry & Draw-Call Delta (New Static Buildings + Blacksmith Upgrade)

| Addition | Pieces | Exact Triangles | Raw Calls | Instanced Calls (prototype) | **Merged-by-Material Calls (target)** |
| --- | ---: | ---: | ---: | ---: | ---: |
| **`static-cottage-01` (Southway Cottage)** | `30` (with shutters) | `2,152` + `Roof_RoundTiles_6x6`* | `47` | `~47` | **`~7`** (`7` unique mats) |
| **`static-merchant-01` (Merchant Guild House)** | `145` | **`34,907`** | `234` | `188` (`3` instanced batches) | **`~9`** (`9` unique mats) |
| **Combined New Static Additions (Cottage + Merchant)** | **`175`** | **`~37,059 + roof6x6*`** | `281` | `~235` | **`~16`** |
| **Optional Phase E: `house-2` Blacksmith Swap** | `66` (replaces `Blacksmith.glb`) | **`24,716`** (replaces `7,659` → **`+17,057` net**) | `111` | `90` (`-48` old prims → `+42` net) | `~24–40` (per-section charring prevents full merge across all 10 `section_*` nodes) |

*\*`Roof_RoundTiles_6x6.gltf` is not currently hydrated in `dev-assets/` (verified in `gltf_audit.json`, `2` primitives, `[8.25, 5.67, 8.03] m`). Its triangle count must be read on the local Windows machine during Phase B. For budget planning only, `Roof_RoundTiles_8x8.gltf` (`3,888` tris) gives a conservative upper-bound estimate of **`<= 3,888` tris** → total Cottage **`~4,500–6,040` tris** (estimate, NOT measured).*

### Key Triangle Hotspot (`Corner_ExteriorWide_Brick.gltf`)
- `Corner_ExteriorWide_Brick.gltf` = **`2,882` triangles per quoin**.
- In **Merchant House** (`×4`): `11,528` tris = **`33.0%`** of the entire building.
- In **Blacksmith Workshop** (`×4`): `11,528` tris = **`46.6%`** of the entire building.
- **Optimization action (Phase D):** Decimate `Corner_ExteriorWide_Brick` (`2,882 → ~350–500` tris) or replace with a lower-poly bevelled corner variant — saves **`~19,000–20,000` triangles** across just two buildings with negligible silhouette difference at `>8 m`!
- Other notable Merchant House costs: `Roof_RoundTiles_8x8` (`3,888` tris, `11.1%`), `DoorFrame_Flat_Brick` (`×2`, `3,760` tris, `10.8%`), `Stair_Interior_Rails` (`3,144` tris, `9.0%`).

---

## 3. Texture Disk & Estimated GPU VRAM Budget (Shared Across ALL 3 Buildings!)

Because **100% of Cottage (`15/15`) and Workshop (`18/18`) textures are already inside Merchant House's `19` PNG set**, total MegaKit texture memory is paid **ONCE** (assuming `createMegaKitResourceCache()` is added to `VillageAssets.ts`):

| Pipeline Tier | Textures | Disk Size | **Est. RGBA8 + Mipmap VRAM** *(NOT measured)* | Savings vs Raw | Verdict for RTX 2050 (4 GB) |
| --- | ---: | ---: | ---: | ---: | --- |
| **Unoptimized (NO dedup, 2048²)** | `131` refs | `48.39 MB` | *up to `~2.6 GB` worst case if uncached!* | — | **CRASH / OOM RISK** |
| **Deduplicated `2048²` PNGs (prototype)** | `19` unique | `48.39 MB` | **`~385.3 MB`** (`18×21.33 + 1×1.33`) | Baseline | Heavy for 4 GB VRAM alongside nature/fantasy packs |
| **Deduplicated `1024²` PNGs (Phase A target)** | `19` unique | **`~12–14 MB`** | **`~97.3 MB`** (`18×5.33 + 1×1.33`) | **`-74.7%`** | **SAFE & RECOMMENDED** |
| **Deduplicated `1024²` KTX2 / Basis (Phase D)** | `19` unique | **`~4–7 MB`** | **`~20–28 MB`** *(BC7/BC5 est.)* | **`-93%`** | **EXCELLENT HEADROOM** |

> **Incremental Texture VRAM Rule:** Adding Cottage (Phase B) **after** Merchant House (or vice versa) adds **`0 MB` VRAM** once the shared 19-texture cache is resident. Adding Blacksmith Workshop (Phase E) also adds **`0 MB` texture VRAM**.

---

## 4. Shadow-Caster Budget (`sunLight`, `±62 m` Frustum)

Current `VillageWorld.ts:2335–2358` renders a single directional shadow map (`2048²` High / `1024²` Medium / off Low) covering **`±62 m`** centered on `(0, 0)`.

- Check world bounds of new buildings against the `±62 m` frustum:
  - `static-cottage-01` @ `(-12, 36)` (corners `x ∈ [-16.0, -8.0], z ∈ [31.9, 40.1]`) → **100% inside `±62 m`!**
  - `static-merchant-01` @ `(-38, -22)` (corners `x ∈ [-45.6, -30.4], z ∈ [-29.3, -14.7]`) → **100% inside `±62 m`!**
- **Selective `castShadow` Policy (Mandatory):**
  - `castShadow = false`: `Floor_Brick` / `Floor_WoodDark` ground pads, `MI_WindowGlass`, `MI_Vine` leaf cards, contact shadow planes.
  - `castShadow = true`: Exterior walls, roof tiles/gables, balcony deck/posts/rails, exterior stair, awning frame, chimneys, timber corners.
  - **Net extra shadow-pass draw calls (merged by material):** **`~10–12` calls** total for both Cottage + Merchant (`~5` Cottage + `~6` Merchant).

---

## 5. Static Collision Complexity Delta (Rapier3D)

| Building | Collider Strategy | Extra Static Colliders | Impact |
| --- | --- | ---: | --- |
| `static-cottage-01` | `1` oriented box (`3.15 × 3.0 × 3.15`) | **`+1`** | Negligible |
| `static-merchant-01` | `3` oriented boxes (main hall, balcony deck, stair mass) | **`+3`** | Negligible |
| **Phase E `house-2` Blacksmith** | Replaces existing `10`-section sliced wall colliders (`12` wall + plinth + `16` planks) | **`0` net** | Same cost |

No triangle-mesh (`Trimesh`) colliders are proposed anywhere.

---

## 6. Memory Lifecycle & Cleanup Checklist

- Track all `19` shared MegaKit `THREE.Texture`s and `9` shared `THREE.Material`s **once** inside `VillageWorld`'s `track()` set — never inside individual building meshes or temporary clones.
- Dispose unbaked GLTF source geometries immediately after merging/instancing (following `VillageWorld.ts:950`).
- Verify `renderer.info.memory.textures` and `.geometries` stay flat across repeated village reload/dispose cycles during Phase F local verification.
- On `house-2` charring (Phase E), clone only the lightweight `MeshStandardMaterial` wrappers (`8` objects), never the underlying `THREE.Texture` objects.

---

## 7. Local RTX 2050 Acceptance Targets (Phase F — To Be Measured Locally)

Because this environment cannot benchmark GPU performance, verify these targets locally on the **Ryzen 7 7435HS / RTX 2050 4 GB**:
- `1080p` target: **`>= 60 FPS`** at Medium/High quality (and zero stutter entering NW Trade Quarter or South Avenue).
- Total draw calls (color + shadow): keep color pass well under **`~250` calls** after static material merging (`+16` vs baseline).
- Total process GPU VRAM (Task Manager / `chrome://gpu`): comfortably below **`2.5 GB`** (leaving `>1.5 GB` margin on 4 GB VRAM).
- Cold load asset transfer: keep total added MegaKit payload **`<= 16 MB`** (`1024²` PNGs + baked GLBs).
