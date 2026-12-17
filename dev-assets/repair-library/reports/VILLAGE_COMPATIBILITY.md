# Village Compatibility Audit

## Summary

The Medieval Village pack offers a substantial visual upgrade, but its buildings should be treated as **render meshes**, not as replacements for the game's destructible/physical building representation. Preserve the current Rapier colliders, damage model, independent floorboards and debris pipeline. Connect authored visual pieces to the existing `BuildingSection` groups so damage stages can hide or detach the corresponding visible parts.

Recommendation rank: **visual impact high · technical risk high · effort high** for a full visual replacement. A one-building prototype is the safe first increment.

## Evidence and visual-inspection limit

All ten building OBJ meshes and matching MTLs were enumerated. The OBJ vertex bounds, face counts, object counts, material counts and MTL texture-map directives were checked. I also measured geometry bounds, vertex/face counts, OBJ object counts and material-map directives for all 34 prop OBJ/MTL pairs. The pack's `Preview.jpg` was visually inspected: it is a promotional village sheet showing the general low-poly timber-frame/stone/plaster style, roofs, stalls, paths and landmark silhouettes. It is not a render from loading the supplied FBX/OBJ models. No individual 3D model was opened in Blender or a model viewer, so mesh separation, hidden faces, pivots, collision suitability, UV quality and appearance under the game's lighting remain unverified.

Sources: [asset-models.csv](../asset-models.csv), [village preview](../04-Medieval-Village/Medieval%20Village%20Pack%20-%20Dec%202020/Preview.jpg), [village license](../04-Medieval-Village/Medieval%20Village%20Pack%20-%20Dec%202020/License.txt).

## Ten building models

Bounds are from each OBJ's local vertex positions, in X/Y/Z order; treat them as inspection measurements, not guaranteed game-meter dimensions. Models contain about 2.4k–9.1k vertices. Nine OBJ files have one `o` object; `Mill.obj` has two. This does **not** prove that FBX files are similarly grouped or that any model is split along destructible seams.

| Model | Local bounds (X × Y × Z) | OBJ vertices / faces | MTL materials | Suggested use |
|---|---:|---:|---:|---|
| House_1 | 2.14 × 3.39 × 2.66 | 4,927 / 2,867 | 9 | First cottage replacement prototype |
| House_2 | 2.22 × 3.25 × 3.42 | 6,003 / 3,569 | 9 | Compare silhouette against manor blueprint |
| House_3 | 1.94 × 2.09 × 2.12 | 3,619 / 2,330 | 6 | Candidate for compact cottage |
| House_4 | 1.94 × 1.07 × 2.12 | 2,371 / 1,508 | 5 | Low-profile model; verify actual proportions/view before use |
| Blacksmith | 3.89 × 3.00 × 3.28 | 5,875 / 3,792 | 8 | Strong semantic candidate for existing forge house |
| Inn | 4.03 × 3.49 × 4.02 | 7,594 / 3,865 | 7 | Candidate for existing Tavern Hall |
| Mill | 3.40 × 4.80 × 2.73 | 6,735 / 4,048 | 10 | Landmark; 2 OBJ objects, but no confirmed animation |
| Sawmill | 4.40 × 2.86 × 3.28 | 3,591 / 2,114 | 10 | Distinct worksite; do not assume saw motion is animated |
| Stable | 4.70 × 2.49 × 3.33 | 6,376 / 3,107 | 8 | New placement or blueprint adaptation |
| Bell_Tower | 1.94 × 4.76 × 2.23 | 9,092 / 5,899 | 10 | High-value landmark; requires dedicated fit/collision review |

The ten matching building MTLs contain material color definitions; the checked building MTLs have **zero `map_*` texture directives**. The audited building OBJ conversion inputs therefore need no external bitmap textures. Material/color fidelity and normal handling still need a Three.js preview.

The 34 prop OBJ/MTL pairs were also measured. Every OBJ contains one `o` object and every paired MTL has zero `map_*` texture directives. The measurements below are local X × Y × Z vertex bounds, followed by vertices/faces; they are source-geometry diagnostics, not confirmed in-game meters or proof of centered pivots. Even a single object may contain multiple material groups, but it is not pre-split into damage pieces.

| Prop | Bounds | Vertices / faces | Integration note |
|---|---:|---:|---|
| Bag | 0.15 × 0.06 × 0.11 | 154 / 152 | Small decorative prop |
| Bags | 0.27 × 0.11 × 0.24 | 462 / 456 | Small decorative prop |
| Bag_Open | 0.15 × 0.10 × 0.20 | 152 / 140 | Small decorative prop |
| Barrel | 0.16 × 0.20 × 0.16 | 678 / 610 | Use as visual prop; collider as needed |
| Bell | 0.63 × 0.73 × 0.63 | 405 / 389 | Landmark accent; no audio/animation implied |
| Bench_1 | 0.66 × 0.32 × 0.24 | 208 / 188 | Static furnishing |
| Bench_2 | 0.66 × 0.19 × 0.22 | 160 / 138 | Static furnishing |
| Bonfire | 0.41 × 0.11 × 0.36 | 339 / 277 | Unlit firepit visual |
| Bonfire_Lit | 0.41 × 0.35 × 0.36 | 629 / 557 | Static lit visual; not a particle system |
| Cart | 0.46 × 0.80 × 0.93 | 1,532 / 1,324 | Large prop; inspect placement/collision |
| Cauldron | 0.36 × 0.25 × 0.30 | 653 / 589 | Static furnishing |
| Crate | 0.16 × 0.16 × 0.16 | 622 / 392 | Small prop; geometry is relatively dense |
| Door_Round | 0.50 × 0.72 × 0.30 | 648 / 491 | Does not imply door animation |
| Door_Straight | 0.50 × 0.71 × 0.30 | 636 / 475 | Does not imply door animation |
| Fence | 0.79 × 0.33 × 0.03 | 112 / 104 | Thin visual; do not use as detailed collider |
| Gazebo | 1.04 × 1.35 × 1.26 | 708 / 349 | Larger static structure; deliberate collider if needed |
| Hay | 0.12 × 0.18 × 0.12 | 280 / 232 | Small decorative prop |
| MarketStand_1 | 0.95 × 1.05 × 1.19 | 862 / 774 | Large prop; inspect placement/collision |
| MarketStand_2 | 0.52 × 1.04 × 1.15 | 640 / 566 | Large prop; inspect placement/collision |
| Package_1 | 0.28 × 0.13 × 0.18 | 218 / 186 | Small decorative prop |
| Package_2 | 0.19 × 0.16 × 0.19 | 242 / 200 | Small decorative prop |
| Path_Square | 0.49 × 0.05 × 0.48 | 196 / 120 | Ground dressing; avoid z-fighting |
| Path_Straight | 0.50 × 0.04 × 0.98 | 408 / 253 | Ground dressing; avoid z-fighting |
| Rock_1 | 0.26 × 0.17 × 0.21 | 16 / 14 | Low-poly static dressing |
| Rock_2 | 0.24 × 0.15 × 0.09 | 32 / 28 | Low-poly static dressing |
| Rock_3 | 0.30 × 0.08 × 0.26 | 48 / 42 | Low-poly static dressing |
| Sawmill_saw | 0.71 × 0.54 × 1.70 | 166 / 146 | Separate prop mesh, but no motion/animation confirmed |
| Smoke | 0.44 × 1.07 × 0.27 | 614 / 608 | Static mesh; not a particle effect |
| Stairs | 0.50 × 0.12 × 0.29 | 148 / 106 | Grounded prop; verify bounds before use |
| Well | 0.67 × 1.25 × 1.00 | 1,199 / 899 | Potential replacement for procedural well; align with plaza |
| Window_1 | 0.38 × 0.38 × 0.12 | 76 / 44 | Building detail; attach to visual wall |
| Window_2 | 0.45 × 0.37 × 0.15 | 66 / 41 | Building detail; attach to visual wall |
| Window_3 | 0.45 × 0.56 × 0.15 | 66 / 41 | Building detail; attach to visual wall |
| Window_4 | 0.45 × 0.56 × 0.15 | 82 / 51 | Building detail; attach to visual wall |

These are OBJ/MTL findings only; they do not establish matching FBX/Blend grouping, textures, animation or collision. Suitable low-risk visual candidates include rocks, packages, benches and windows; larger props such as the cart, gazebo, market stands, well and sawmill saw need explicit scale/orientation and gameplay-clearance checks.

## Preserve the existing destruction and physics model

The game currently constructs six named buildings (`Bakery Cottage`, `Blacksmith Forge`, `Alderman Manor`, `Weaver House`, `Tavern Hall`, `Herbalist Hut`) from three procedural styles. `VillageBuildings.ts` keeps a separate `BuildingSection` for each relevant wall/roof/beam/chimney/trim piece and separately tracks individual floorboard health and collider handles. `applyBuildingImpact` progresses through four damage stages; `detachSection` removes the section's collider and passes the section object to `DebrisManager` for Rapier-backed debris. Full collapse also breaks remaining floorboards.

Recommended visual-mesh mapping:

1. Keep `BuildingStructure`, blueprints, damage health/stage logic, section `halfExtents`, material tags, floorboard records and Rapier collider creation unchanged for the first prototype.
2. Load one asset under the existing building group. Scale/rotate/offset it only after matching its measured bounds to the blueprint and colliders.
3. Use a DCC/editor pass to split or organize visual geometry into groups corresponding to existing section keys (for example `wall_front`, `roof_front`, `chimney`). Put each visible piece under the relevant section pivot so the existing stage logic detaches the same appearance the player sees. Preserve transforms/pivots when exporting.
4. Keep floorboards as separate destructible visuals or map each imported board to the existing plank records. A single imported floor surface would remain visible after the procedural boards break.
5. Reuse Rapier's current box colliders for the prototype. Do not generate concave mesh colliders from decorative art or let detailed render geometry silently redefine player movement, ray targeting or building damage.
6. Preserve per-building material instances or create stage-specific variants. Current damage stages tint procedural materials; shared imported materials must not cause another building to change color when one is hit.
7. Test direct Fireball/Lightning/Rune targeting, raycast tags, wall blocking, detached geometry transforms, debris cap, all damage stages and individual floorboard breakage before removing any procedural visual parts.

The imported models appear to be export-friendly visual assets, but most OBJ models are one object with multiple material groups. Material groups are not a safe substitute for logical wall/roof break sections. New landmarks/buildings (Mill, Sawmill, Stable and Bell Tower, for example) need explicit placement, blueprint/build support and separately designed collider sets; they are not drop-in variants of the six current procedural buildings. Preserve current Rapier physics and add colliders deliberately only when those new structures need them.

## GLB conversion inputs

The current scene loads glTF for selected nature assets, but there is no building FBX/OBJ loader path. For a selected building prototype, an offline conversion to GLB is the simplest fit for the current `GLTFLoader` path. Use the exact same-named source pair:

- `Buildings/OBJ/House_1.obj` + `Buildings/OBJ/House_1.mtl`
- `Buildings/OBJ/House_2.obj` + `Buildings/OBJ/House_2.mtl`
- `Buildings/OBJ/House_3.obj` + `Buildings/OBJ/House_3.mtl`
- `Buildings/OBJ/House_4.obj` + `Buildings/OBJ/House_4.mtl`
- `Buildings/OBJ/Blacksmith.obj` + `Buildings/OBJ/Blacksmith.mtl`
- `Buildings/OBJ/Inn.obj` + `Buildings/OBJ/Inn.mtl`
- `Buildings/OBJ/Mill.obj` + `Buildings/OBJ/Mill.mtl`
- `Buildings/OBJ/Sawmill.obj` + `Buildings/OBJ/Sawmill.mtl`
- `Buildings/OBJ/Stable.obj` + `Buildings/OBJ/Stable.mtl`
- `Buildings/OBJ/Bell_Tower.obj` + `Buildings/OBJ/Bell_Tower.mtl`

For these audited OBJ/MTL pairs, there are no external texture-map references, so conversion needs no image sidecars. Keep the `.obj` and `.mtl` together during conversion because the MTL defines the material names/colors. Any future DCC-added textures must be listed/packed explicitly in that export. The pack also supplies same-named FBX and Blender files, but no claim is made here about their embedded texture packaging or separate-object structure.

## Recommendation ranking

| Recommendation | Visual impact | Technical risk | Effort | Rank |
|---|---|---|---|---|
| Prototype one visual-only House_1/House_2 replacement with section-mapped pieces | High | High | High | 1 |
| Map Blacksmith/Inn onto the existing forge/tavern only after verifying silhouette and section seams | High | High | High | 2 |
| Add a landmark (especially Bell Tower) as a separate visual plus designed colliders | High | High | High | 3 |
| Add static props incrementally, reusing existing collider strategy | Medium | Low/medium | Low/medium | 4 |
| Replace the current building group wholesale with one monolithic asset | High initially | Very high | Medium | Avoid: breaks damage visuals/floorboard fidelity |

## Relevant game files

- [VillageWorld.ts](../../Emberfall-WebGame/src/game/VillageWorld.ts): world construction, GLTFLoader usage, async asset readiness and tracked disposal.
- [VillageBuildings.ts](../../Emberfall-WebGame/src/game/VillageBuildings.ts): blueprints, visual sections, floorboards, stage changes and collider ownership.
- [PhysicsWorld.ts](../../Emberfall-WebGame/src/game/PhysicsWorld.ts): Rapier fixed/dynamic bodies and shape colliders.
- [DebrisManager.ts](../../Emberfall-WebGame/src/game/DebrisManager.ts): dynamic debris, cleanup and active body cap.
- [rune-destruction.test.ts](../../Emberfall-WebGame/tests/rune-destruction.test.ts): existing regression coverage for destruction and physics behavior.

The pack's building license identifies the models as CC0 1.0.
