# Modular Architecture Blueprint — Preliminary Candidates

The following are **candidate kits**, selected by actual filenames discovered in the pack. Filename matching does not prove that dimensions, connectors, materials, or roof pitch align. Use the local catalogue to validate each piece before implementation.

### 1. Small timber-and-plaster cottage
**Purpose:** A compact residential house using a wood floor, plaster wall modules and a tiled roof.

Candidate components selected by filename/category matching (not yet confirmed as physically compatible):

| Role | Candidate filename | Measured X × Y × Z |
| --- | --- | --- |
| Floor | Floor_WoodDark.gltf | `2 × 0.02 × 2` |
| Straight wall | Wall_Plaster_Straight.gltf | `2 × 3.125 × 0.406` |
| Exterior corner | Corner_Exterior_Wood.gltf | `0.21 × 3 × 0.24` |
| Roof | Roof_2x4_RoundTile.gltf | `3.293 × 2.666 × 4.232` |
| Door | Door_1_Flat.gltf | `1.118 × 2.1 × 0.121` |
| Doorframe | DoorFrame_Flat_WoodDark.gltf | `1.574 × 2.312 × 0.388` |
| Window | Window_Thin_Flat1.gltf | `0.788 × 1.558 × 0.436` |

**Assembly guidance:** establish a consistent module grid from measured dimensions; place straight walls between corner modules; align door/window openings to wall variants; select roof pieces only after checking eaves, ridge, and pitch in the visual catalogue. Do not assume modules snap together at their origins.

**Collision guidance:** use simple static box or capsule proxies for intact buildings; avoid one collider per decorative piece. For any building that becomes destructible, preserve per-part identity, mass, material, detach points, and debris lifecycle in a separate validated migration design.

**Validation status:** preliminary filename-based candidate set; dimensions are measured from GLTF accessor bounds when available. Confirm orientation, seams, scale, and material appearance in the catalogue before implementation.

### 2. Brick workshop / blacksmith annex
**Purpose:** A sturdy work building with brick walls, broad entrance and a durable roof.

Candidate components selected by filename/category matching (not yet confirmed as physically compatible):

| Role | Candidate filename | Measured X × Y × Z |
| --- | --- | --- |
| Floor | Floor_Brick.gltf | `2 × 0.02 × 2` |
| Straight wall | Wall_UnevenBrick_Straight.gltf | `2 × 3.123 × 0.406` |
| Exterior corner | Corner_Exterior_Brick.gltf | `0.531 × 3.016 × 0.576` |
| Roof | Roof_2x4_RoundTile.gltf | `3.293 × 2.666 × 4.232` |
| Door | Door_1_Flat.gltf | `1.118 × 2.1 × 0.121` |
| Doorframe | DoorFrame_Flat_Brick.gltf | `1.575 × 2.376 × 0.494` |
| Window | Window_Thin_Flat1.gltf | `0.788 × 1.558 × 0.436` |

**Assembly guidance:** establish a consistent module grid from measured dimensions; place straight walls between corner modules; align door/window openings to wall variants; select roof pieces only after checking eaves, ridge, and pitch in the visual catalogue. Do not assume modules snap together at their origins.

**Collision guidance:** use simple static box or capsule proxies for intact buildings; avoid one collider per decorative piece. For any building that becomes destructible, preserve per-part identity, mass, material, detach points, and debris lifecycle in a separate validated migration design.

**Validation status:** preliminary filename-based candidate set; dimensions are measured from GLTF accessor bounds when available. Confirm orientation, seams, scale, and material appearance in the catalogue before implementation.

### 3. Two-storey merchant house with balcony
**Purpose:** A taller commercial building that can use an upper floor, balcony modules and roof-front pieces.

Candidate components selected by filename/category matching (not yet confirmed as physically compatible):

| Role | Candidate filename | Measured X × Y × Z |
| --- | --- | --- |
| Floor | Floor_Brick.gltf | `2 × 0.02 × 2` |
| Straight wall | Wall_Plaster_Straight.gltf | `2 × 3.125 × 0.406` |
| Exterior corner | Corner_Exterior_Wood.gltf | `0.21 × 3 × 0.24` |
| Roof | Roof_Wooden_2x1.gltf | `2.258 × 1.248 × 1.56` |
| Door | Door_1_Flat.gltf | `1.118 × 2.1 × 0.121` |
| Doorframe | DoorFrame_Flat_Brick.gltf | `1.575 × 2.376 × 0.494` |
| Window | Window_Thin_Flat1.gltf | `0.788 × 1.558 × 0.436` |

**Assembly guidance:** establish a consistent module grid from measured dimensions; place straight walls between corner modules; align door/window openings to wall variants; select roof pieces only after checking eaves, ridge, and pitch in the visual catalogue. Do not assume modules snap together at their origins.

**Collision guidance:** use simple static box or capsule proxies for intact buildings; avoid one collider per decorative piece. For any building that becomes destructible, preserve per-part identity, mass, material, detach points, and debris lifecycle in a separate validated migration design.

**Validation status:** preliminary filename-based candidate set; dimensions are measured from GLTF accessor bounds when available. Confirm orientation, seams, scale, and material appearance in the catalogue before implementation.

## Required validation before implementation

1. Open every selected part in the catalogue and verify Y-up orientation, pivot location, visible front/back, and real scale.
2. Compare edge lengths and vertical levels numerically; do not scale individual modules independently just to hide mismatched seams.
3. Assemble a test building in an isolated scene before placing it in VillageWorld.
4. Confirm materials/textures and draw calls in the browser on the local RTX 2050.
5. Only then design static colliders and a separate destructible-building conversion plan.
