# Emberfall Asset Mapping — MegaKit Integration Audit

This report is generated from local filenames and a read-only presence/keyword check of the current Emberfall source files. It does not edit runtime code.

## Existing integration files

| Source file | Status | Detected integration symbols |
| --- | --- | --- |
| src/game/VillageWorld.ts | Present | loadMedievalAssetBatch, createInstancedPropMeshes, trackObjectResources, disposeObjectResources, assetUrl, House_1, Blacksmith, House_2, House_3, Inn, House_4 |
| src/game/VillageLayout.ts | Present | House_1, Blacksmith, House_2, House_3, Inn, House_4 |
| src/game/VillageAssets.ts | Present | loadMedievalAssetBatch, createInstancedPropMeshes, trackObjectResources, disposeObjectResources, assetUrl, House_1, Inn |
| src/game/VillageBuildings.ts | Present | No known audit keywords found |
| src/game/AssetPaths.ts | Present | assetUrl |

## Existing MegaKit inventory by category

| New pack category | Model count |
| --- | --- |
| Balconies | 2 |
| Chimneys | 2 |
| Corners | 19 |
| Decorative architectural props | 14 |
| Doors and doorframes | 17 |
| Fences | 5 |
| Floors | 8 |
| Roofs | 43 |
| Stairs | 20 |
| Structural supports | 17 |
| Walls | 8 |
| Windows and shutters | 21 |

## Suggested opportunities

- Use modular wall/corner/door/window/roof pieces to prototype new static buildings or architectural extensions first.
- Reuse shared materials and geometry where the measured models permit it; the filename inventory alone cannot prove material compatibility.
- Prefer a small number of reusable structural modules plus instanced decorative props over thousands of independent meshes.
- Validate texture URI paths, alpha materials, world bounds, and pivots in the catalogue before converting assets into the runtime asset pipeline.
- The six existing destructible buildings (House_1, Blacksmith, House_2, House_3, Inn, House_4) must remain on their current registries, health, staged destruction, detachment, collider, and Rapier debris paths until a separate migration is designed and tested.

## Current runtime protection checklist

- No runtime assets copied or overwritten by this audit.
- No source files edited by this audit.
- No building placements, health values, colliders, destruction stages, physics, wizard, spells, camera, or controls changed.
- Static code keyword detection is not a substitute for reading and reviewing the full relevant implementation before integration.
