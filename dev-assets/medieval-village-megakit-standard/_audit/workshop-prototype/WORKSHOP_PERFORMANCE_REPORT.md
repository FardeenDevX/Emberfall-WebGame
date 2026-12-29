# Workshop Performance Report — CPU-Measured Metrics & VRAM Estimates

> **Honesty note:** No GPU DRI device exists in this container, so draw calls, triangles, geometry counts, and disk sizes below are **exact CPU-verified values** from the actual GLTF/BIN/PNG files and `PLACEMENTS` array. VRAM and frame-time figures are **estimates**, not measured RTX 2050 GPU benchmarks.

## 1. Geometry & Draw-Call Breakdown (by Layer)

| Layer | Pieces | Triangles | Raw Draw Calls | Optimized Draw Calls | Notes |
| --- | ---: | ---: | ---: | ---: | --- |
| `floors` | 22 | 88 | 22 | 1 | `InstancedMesh` (22 tiles → 1 call) |
| `walls` | 16 | 1,124 | 48 | 48 | Shared geometry/material clones |
| `decor` | 6 | 11,648 | 6 | 6 | Shared geometry/material clones |
| `openings` | 4 | 4,388 | 6 | 6 | Shared geometry/material clones |
| `windows` | 6 | 960 | 12 | 12 | Shared geometry/material clones |
| `shutters` | 3 | 360 | 3 | 3 | Shared geometry/material clones |
| `roof` | 3 | 4,392 | 6 | 6 | Shared geometry/material clones |
| `chimneys` | 6 | 1,756 | 8 | 8 | Shared geometry/material clones |
| **Workshop Subtotal** | **66** | **24,716** | **111** | **90** | **-21 draw calls from floor instancing** |
| Studio Ground / Contact Shadow / Grid | 3 | — | 3 | 3 | Preview scene helpers only |
| **Total Color Pass (est.)** | — | **~24,716+** | **114** | **93** | Shadow pass adds casters (excl. ground/floors/grid) |

### Heaviest Individual Assets (Triangle Budget Insight)

| GLTF File | Tris / Instance | Instances | Total Tris | Optimization Opportunity for Runtime |
| --- | ---: | ---: | ---: | --- |
| `Corner_ExteriorWide_Brick.gltf` | 2,882 | 4 | 11,528 | **High impact:** 4 corners = **46.6% of total workshop triangles**; decimate/bake or instance in runtime |
| `Roof_RoundTiles_8x8.gltf` | 3,888 | 1 | 3,888 | Hero silhouette; keep intact or provide LOD1 |
| `DoorFrame_Flat_Brick.gltf` | 1,880 | 2 | 3,760 | High stone bevel detail; simplify for distant LOD |
| `Prop_Chimney.gltf` | 618 | 2 | 1,236 | Low count (2 stacks) |
| `Wall_UnevenBrick_*` (all 3 types) | 56–88 | 16 | 1,124 | Very cheap geometry; batch per material/variant with `InstancedMesh` (48 → **~9 draw calls**) in runtime |

## 2. Materials & Texture Deduplication

- **Unique PBR Materials (`internMaterial`)**: **8** (`MI_Brick, MI_Plaster, MI_RockTrim, MI_RoundTiles, MI_UnevenBrick, MI_WindowGlass, MI_WoodTrim, MI_WoodTrim_Wear`).
- **Unique GPU Textures (`internTexture`)**: **18** (`2048×2048` PNGs, 6 material sets × 3 maps).
- **Disk footprint**: GLTF JSON **`48.6 KB`** + BIN buffers **`433.3 KB`** = **`481.8 KB` geometry**; PNG textures = **`48.24 MB`**.
- **Estimated uncompressed RGBA8 + mipmaps VRAM (deduplicated)**: **`~384.0 MB`** *(vs. naive un-deduplicated GLTF loading across 14 files, which duplicates shared texture references ~3.5–4×!)*. 
- **Runtime compression recommendation (RTX 2050 4 GB target)**: Downscaling the 6 shared PBR sets from `2048²` to `1024²` cuts estimated uncompressed RGBA8+mip VRAM **4× to `~96.0 MB`** (or KTX2/Basis UASTC/ETC1S for even lower VRAM and faster upload).

## 3. All 18 Shared Textures Verified on Disk

| Texture File | Dimensions | Disk Size |
| --- | --- | ---: |
| `T_Brick_BaseColor.png` | `2048×2048` | `2.33 MB` |
| `T_Brick_Normal.png` | `2048×2048` | `4.27 MB` |
| `T_Brick_Roughness.png` | `2048×2048` | `0.66 MB` |
| `T_Plaster_BaseColor.png` | `2048×2048` | `3.16 MB` |
| `T_Plaster_Normal.png` | `2048×2048` | `4.39 MB` |
| `T_Plaster_ORM.png` | `2048×2048` | `2.27 MB` |
| `T_RockTrim_BaseColor.png` | `2048×2048` | `1.82 MB` |
| `T_RockTrim_Normal.png` | `2048×2048` | `3.74 MB` |
| `T_RockTrim_ORM.png` | `2048×2048` | `1.55 MB` |
| `T_RoundTiles_BaseColor.png` | `2048×2048` | `4.15 MB` |
| `T_RoundTiles_Normal.png` | `2048×2048` | `3.62 MB` |
| `T_RoundTiles_Roughness.png` | `2048×2048` | `1.55 MB` |
| `T_UnevenBrick_BaseColor.png` | `2048×2048` | `2.81 MB` |
| `T_UnevenBrick_Normal.png` | `2048×2048` | `3.69 MB` |
| `T_UnevenBrick_Roughness.png` | `2048×2048` | `1.19 MB` |
| `T_WoodTrim_BaseColor.png` | `2048×2048` | `1.99 MB` |
| `T_WoodTrim_Normal.png` | `2048×2048` | `3.43 MB` |
| `T_WoodTrim_Roughness.png` | `2048×2048` | `1.62 MB` |

## 4. Runtime Recommendations (Before Integrating Into Emberfall)

1. **Merge static wall/trim primitives or batch by material**: drops the workshop's `90` prototype draw calls down to **~8–10 draw calls** (1 per unique PBR material: `Brick`, `UnevenBrick`, `Plaster`, `RockTrim`, `RoundTiles`, `WoodTrim`, `WoodTrim_Wear`, `WindowGlass`).
2. **Resize/transcode shared `2048²` textures** to `1024²` or KTX2 before placing in `public/assets/` alongside existing village textures.
3. **Decimate `Corner_ExteriorWide_Brick` and `DoorFrame_Flat_Brick` for mid/far LOD** — together those 6 stone trim pieces account for **`15,288` of `24,716` triangles (`61.9%`)**.
4. **Keep a single compound static box collider** (or destructible building proxy in a future milestone) rather than 66 individual Rapier colliders.
5. **Preserve texture/material deduplication** and `beforeunload` disposal patterns implemented in `index.html`.

## 5. Untested Items (Headless Container)
- Real GPU frame time (ms / FPS) on AMD Ryzen 7 7435HS + NVIDIA RTX 2050 4 GB.
- Actual driver-allocated WebGL VRAM (`renderer.info.memory` live values confirm 18 textures in JS after browser load).
