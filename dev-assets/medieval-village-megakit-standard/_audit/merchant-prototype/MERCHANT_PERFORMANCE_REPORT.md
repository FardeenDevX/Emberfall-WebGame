# EMBERFALL — Two-Storey Merchant House Performance Report

> **Important:** Hardware FPS measurements were **not** executed in this headless container (`NO_BROWSER_BIN`, `NO_GPU_DRI`). All figures below are exact static asset/geometry metrics and theoretical memory budgets derived directly from the GLTF, BIN, and PNG files.

## 1. Draw-Call, Triangle & Disk Summary

| Metric | Value | Notes |
| --- | ---: | --- |
| Unique GLTF models | **29** | `100.2 KB` JSON + `714.5 KB` `.bin` geometry |
| Total placed pieces | **145** | Including `28` brick floor + `21` wood floor tiles |
| Total triangles (rendered) | **34,907** | Single building hero asset |
| Raw draw calls (uninstanced) | **234** | 1 call per primitive |
| Optimized draw calls (`InstancedMesh`) | **188** | `3` instanced batches save `46` calls |
| Shared materials (after `internMaterial`) | **9** | Eliminates duplicate material state switches |
| Unique textures (after `internTexture`) | **19** | `48.39 MB` on disk |
| Estimated GPU VRAM (RGBA8 + mipmaps, current) | **`~385.3 MB`** | 18 × `2048²` + 1 × `512²` |
| Estimated GPU VRAM (`1024²` texture cap) | **`~97.3 MB`** | Recommended production target for RTX 2050 4 GB |

## 2. Layer-by-Layer Breakdown

| Layer | Pieces | Triangles | Raw Calls | Optimized Calls |
| --- | ---: | ---: | ---: | ---: |
| `groundFloors` | 28 | 112 | 28 | 1 |
| `lowerWalls` | 16 | 1,124 | 48 | 48 |
| `lowerOpenings` | 4 | 4,388 | 6 | 6 |
| `upperStorey` | 34 | 2,354 | 61 | 46 |
| `balcony` | 15 | 4,276 | 15 | 11 |
| `awning` | 3 | 368 | 6 | 6 |
| `windows` | 15 | 2,400 | 30 | 30 |
| `shutters` | 5 | 600 | 5 | 5 |
| `roof` | 5 | 6,200 | 14 | 14 |
| `chimney` | 4 | 1,008 | 5 | 5 |
| `trim` | 16 | 12,077 | 16 | 16 |

## 3. Heaviest Assets (Optimization Focus)

| Asset Key | GLTF Model | Count | Tris / Unit | Total Tris | Share | Notes |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| `cornerBrick` | `Corner_ExteriorWide_Brick.gltf` | 4 | 2,882 | 11,528 | 33.0% | 4 quoins = 33.0% of total tris; prime candidate for village-wide instancing or LOD decimation |
| `roofMain` | `Roof_RoundTiles_8x8.gltf` | 1 | 3,888 | 3,888 | 11.1% | Hero tiled roof; single mesh, keep LOD0 close |
| `doorFrameBrick` | `DoorFrame_Flat_Brick.gltf` | 2 | 1,880 | 3,760 | 10.8% | 2 stone surrounds; consider decimation beyond 30 m |
| `stair` | `Stair_Interior_Rails.gltf` | 1 | 3,144 | 3,144 | 9.0% | 3,144 tris for exterior stair; good LOD candidate |
| `window` | `Window_Wide_Flat1.gltf` | 15 | 160 | 2,400 | 6.9% | 15 instances; prime `InstancedMesh` candidate in full village |
| `dormer` | `Roof_Dormer_RoundTile.gltf` | 2 | 904 | 1,808 | 5.2% | 2 dormers; clean low-count silhouette accents |
| `door` | `Door_1_Flat.gltf` | 3 | 314 | 942 | 2.7% | Modular exterior bay |
| `wallPlasterWin` | `Wall_Plaster_Window_Wide_Flat.gltf` | 9 | 96 | 864 | 2.5% | Modular exterior bay |

## 4. Texture Inventory & VRAM Budget

| Texture File | Resolution | Disk Size | Est. VRAM (RGBA8+mip) | Est. VRAM (1024² cap) |
| --- | --- | ---: | ---: | ---: |
| `T_Brick_BaseColor.png` | 2048×2048 | 2389.8 KB | 21.33 MB | 5.33 MB |
| `T_Brick_Normal.png` | 2048×2048 | 4369.4 KB | 21.33 MB | 5.33 MB |
| `T_Brick_Roughness.png` | 2048×2048 | 673.1 KB | 21.33 MB | 5.33 MB |
| `T_Plaster_BaseColor.png` | 2048×2048 | 3238.7 KB | 21.33 MB | 5.33 MB |
| `T_Plaster_Normal.png` | 2048×2048 | 4499.6 KB | 21.33 MB | 5.33 MB |
| `T_Plaster_ORM.png` | 2048×2048 | 2325.8 KB | 21.33 MB | 5.33 MB |
| `T_RockTrim_BaseColor.png` | 2048×2048 | 1864.1 KB | 21.33 MB | 5.33 MB |
| `T_RockTrim_Normal.png` | 2048×2048 | 3833.9 KB | 21.33 MB | 5.33 MB |
| `T_RockTrim_ORM.png` | 2048×2048 | 1587.7 KB | 21.33 MB | 5.33 MB |
| `T_RoundTiles_BaseColor.png` | 2048×2048 | 4250.0 KB | 21.33 MB | 5.33 MB |
| `T_RoundTiles_Normal.png` | 2048×2048 | 3703.5 KB | 21.33 MB | 5.33 MB |
| `T_RoundTiles_Roughness.png` | 2048×2048 | 1586.6 KB | 21.33 MB | 5.33 MB |
| `T_UnevenBrick_BaseColor.png` | 2048×2048 | 2876.3 KB | 21.33 MB | 5.33 MB |
| `T_UnevenBrick_Normal.png` | 2048×2048 | 3776.0 KB | 21.33 MB | 5.33 MB |
| `T_UnevenBrick_Roughness.png` | 2048×2048 | 1217.0 KB | 21.33 MB | 5.33 MB |
| `T_VineLeaf_png.png` | 512×512 | 158.6 KB | 1.33 MB | 1.33 MB |
| `T_WoodTrim_BaseColor.png` | 2048×2048 | 2033.5 KB | 21.33 MB | 5.33 MB |
| `T_WoodTrim_Normal.png` | 2048×2048 | 3512.2 KB | 21.33 MB | 5.33 MB |
| `T_WoodTrim_Roughness.png` | 2048×2048 | 1657.3 KB | 21.33 MB | 5.33 MB |

## 5. RTX 2050 (4 GB VRAM) Production Integration Recommendations

1. **Texture compression & resolution cap:** The 18 `2048²` PNG maps dominate VRAM (`~385.3 MB` uncompressed RGBA8+mipmaps). Capping diffuse/normal/ORM maps at `1024²` reduces VRAM to **`~97.3 MB`**, and converting to KTX2/Basis (BC7/BC5) shrinks resident VRAM below `~30 MB` across the entire MegaKit collection.
2. **Merge static village shell:** For production (`VillageBuildings`), merging static non-destructible meshes by material across the 9 unique materials would drop this building from **`188` calls → `~9` calls** (1 call per material, keeping `MI_WindowGlass` transparent pass and `MI_Vine` alpha-tested pass separate).
3. **Instancing candidates:** Across multiple merchant houses, `Window_Wide_Flat1` (`15`/house), `Wall_Plaster_*` (`16`/house), `Wall_UnevenBrick_*` (`16`/house), `Floor_Brick` (`28`/house), `Floor_WoodDark` (`21`/house), `Corner_Exterior_Wood` (`8`/house), and `Corner_ExteriorWide_Brick` (`4`/house) should be pooled into shared `InstancedMesh` buffers.
4. **Shadow optimization:** Disable shadow casting on flat brick floor tiles (`GF-*`, already done in prototype) and `MI_WindowGlass` panes; keep shadow casting on exterior structural walls, roof, balcony, awning, chimney, and stairs.
