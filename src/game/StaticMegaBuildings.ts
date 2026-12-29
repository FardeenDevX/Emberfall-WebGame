// Auto-generated from dev-assets/medieval-village-megakit-standard/_audit/merchant-prototype/index.html
// Preserves exact approved Merchant Guild House modular geometry (29 GLTFs, 145 pieces).
import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { PhysicsWorld } from './PhysicsWorld';
import {
  createMegaKitResourceCache,
  loadMedievalAssetBatch,
  medievalMegaKitUrl,
  mergeStaticBuildingByMaterial,
  type MegaKitPlacementSpec,
  type TrackDisposableFn,
} from './VillageAssets';
import { STATIC_MEGA_BUILDINGS, type StaticMegaBuildingSpec } from './VillageLayout';

export const MERCHANT_HOUSE_FILES: Readonly<Record<string, string>> = {
  "floorBrick": "Floor_Brick.gltf",
  "floorWood": "Floor_WoodDark.gltf",
  "wallBrick": "Wall_UnevenBrick_Straight.gltf",
  "wallBrickDoor": "Wall_UnevenBrick_Door_Flat.gltf",
  "wallBrickWin": "Wall_UnevenBrick_Window_Wide_Flat.gltf",
  "wallPlaster": "Wall_Plaster_Straight.gltf",
  "wallPlasterDoor": "Wall_Plaster_Door_Flat.gltf",
  "wallPlasterWin": "Wall_Plaster_Window_Wide_Flat.gltf",
  "cornerBrick": "Corner_ExteriorWide_Brick.gltf",
  "cornerWood": "Corner_Exterior_Wood.gltf",
  "doorFrameBrick": "DoorFrame_Flat_Brick.gltf",
  "doorFrameWood": "DoorFrame_Flat_WoodDark.gltf",
  "door": "Door_1_Flat.gltf",
  "window": "Window_Wide_Flat1.gltf",
  "shutters": "WindowShutters_Wide_Flat_Closed.gltf",
  "balconyStraight": "Balcony_Cross_Straight.gltf",
  "balconyCorner": "Balcony_Cross_Corner.gltf",
  "stair": "Stair_Interior_Rails.gltf",
  "roofMain": "Roof_RoundTiles_8x8.gltf",
  "dormer": "Roof_Dormer_RoundTile.gltf",
  "gable": "Roof_Front_Brick4.gltf",
  "supports": "Roof_FrontSupports.gltf",
  "awningL": "Roof_Wooden_2x1_L.gltf",
  "awningC": "Roof_Wooden_2x1_Center.gltf",
  "awningR": "Roof_Wooden_2x1_R.gltf",
  "chimney": "Prop_Chimney.gltf",
  "chimney2": "Prop_Chimney2.gltf",
  "vine1": "Prop_Vine1.gltf",
  "vine2": "Prop_Vine2.gltf"
};

export const MERCHANT_HOUSE_PLACEMENTS: ReadonlyArray<MegaKitPlacementSpec> = [
  {
    "id": "GF-01",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      -3,
      0,
      -3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-02",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      -1,
      0,
      -3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-03",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      1,
      0,
      -3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-04",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      3,
      0,
      -3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-05",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      -3,
      0,
      -1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-06",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      -1,
      0,
      -1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-07",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      1,
      0,
      -1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-08",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      3,
      0,
      -1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-09",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      -3,
      0,
      1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-10",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      -1,
      0,
      1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-11",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      1,
      0,
      1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-12",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      3,
      0,
      1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-13",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      -3,
      0,
      3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-14",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      -1,
      0,
      3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-15",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      1,
      0,
      3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-16",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      3,
      0,
      3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-F1",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      -1,
      0,
      5
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-F2",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      1,
      0,
      5
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-F3",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      3,
      0,
      5
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-E1",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      5,
      0,
      5
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-E2",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      5,
      0,
      3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-E3",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      5,
      0,
      1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-E4",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      5,
      0,
      -1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-E5",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      5,
      0,
      -3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-W1",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      -5,
      0,
      -3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-W2",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      -5,
      0,
      -1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-W3",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      -5,
      0,
      1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GF-W4",
    "asset": "floorBrick",
    "layer": "groundFloors",
    "pos": [
      -5,
      0,
      3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1-F1",
    "asset": "wallBrickWin",
    "layer": "lowerWalls",
    "pos": [
      -3,
      0,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1-F2",
    "asset": "wallBrickDoor",
    "layer": "lowerWalls",
    "pos": [
      -1,
      0,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1-F3",
    "asset": "wallBrickWin",
    "layer": "lowerWalls",
    "pos": [
      1,
      0,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1-F4",
    "asset": "wallBrick",
    "layer": "lowerWalls",
    "pos": [
      3,
      0,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1-E1",
    "asset": "wallBrickWin",
    "layer": "lowerWalls",
    "pos": [
      4,
      0,
      3
    ],
    "rotY": 1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1-E2",
    "asset": "wallBrick",
    "layer": "lowerWalls",
    "pos": [
      4,
      0,
      1
    ],
    "rotY": 1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1-E3",
    "asset": "wallBrick",
    "layer": "lowerWalls",
    "pos": [
      4,
      0,
      -1
    ],
    "rotY": 1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1-E4",
    "asset": "wallBrick",
    "layer": "lowerWalls",
    "pos": [
      4,
      0,
      -3
    ],
    "rotY": 1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1-R1",
    "asset": "wallBrick",
    "layer": "lowerWalls",
    "pos": [
      3,
      0,
      -4
    ],
    "rotY": 3.1415927,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1-R2",
    "asset": "wallBrickDoor",
    "layer": "lowerWalls",
    "pos": [
      1,
      0,
      -4
    ],
    "rotY": 3.1415927,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1-R3",
    "asset": "wallBrick",
    "layer": "lowerWalls",
    "pos": [
      -1,
      0,
      -4
    ],
    "rotY": 3.1415927,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1-R4",
    "asset": "wallBrickWin",
    "layer": "lowerWalls",
    "pos": [
      -3,
      0,
      -4
    ],
    "rotY": 3.1415927,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1-W1",
    "asset": "wallBrick",
    "layer": "lowerWalls",
    "pos": [
      -4,
      0,
      -3
    ],
    "rotY": -1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1-W2",
    "asset": "wallBrickWin",
    "layer": "lowerWalls",
    "pos": [
      -4,
      0,
      -1
    ],
    "rotY": -1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1-W3",
    "asset": "wallBrickWin",
    "layer": "lowerWalls",
    "pos": [
      -4,
      0,
      1
    ],
    "rotY": -1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1-W4",
    "asset": "wallBrick",
    "layer": "lowerWalls",
    "pos": [
      -4,
      0,
      3
    ],
    "rotY": -1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "C1-NE",
    "asset": "cornerBrick",
    "layer": "trim",
    "pos": [
      4,
      0,
      -4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "C1-SE",
    "asset": "cornerBrick",
    "layer": "trim",
    "pos": [
      4,
      0,
      4
    ],
    "rotY": -1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "C1-SW",
    "asset": "cornerBrick",
    "layer": "trim",
    "pos": [
      -4,
      0,
      4
    ],
    "rotY": 3.1415927,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "C1-NW",
    "asset": "cornerBrick",
    "layer": "trim",
    "pos": [
      -4,
      0,
      -4
    ],
    "rotY": 1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "DF1-F",
    "asset": "doorFrameBrick",
    "layer": "lowerOpenings",
    "pos": [
      -1,
      0,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "DR1-F",
    "asset": "door",
    "layer": "lowerOpenings",
    "pos": [
      -1.5123,
      0,
      3.94
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "DF1-R",
    "asset": "doorFrameBrick",
    "layer": "lowerOpenings",
    "pos": [
      1,
      0,
      -4
    ],
    "rotY": 3.1415927,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "DR1-R",
    "asset": "door",
    "layer": "lowerOpenings",
    "pos": [
      1.5123,
      0,
      -3.94
    ],
    "rotY": 3.1415927,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "UF-01",
    "asset": "floorWood",
    "layer": "upperStorey",
    "pos": [
      -3,
      3,
      -3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "UF-02",
    "asset": "floorWood",
    "layer": "upperStorey",
    "pos": [
      -1,
      3,
      -3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "UF-03",
    "asset": "floorWood",
    "layer": "upperStorey",
    "pos": [
      1,
      3,
      -3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "UF-04",
    "asset": "floorWood",
    "layer": "upperStorey",
    "pos": [
      3,
      3,
      -3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "UF-05",
    "asset": "floorWood",
    "layer": "upperStorey",
    "pos": [
      -3,
      3,
      -1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "UF-06",
    "asset": "floorWood",
    "layer": "upperStorey",
    "pos": [
      -1,
      3,
      -1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "UF-07",
    "asset": "floorWood",
    "layer": "upperStorey",
    "pos": [
      1,
      3,
      -1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "UF-08",
    "asset": "floorWood",
    "layer": "upperStorey",
    "pos": [
      3,
      3,
      -1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "UF-09",
    "asset": "floorWood",
    "layer": "upperStorey",
    "pos": [
      -3,
      3,
      1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "UF-10",
    "asset": "floorWood",
    "layer": "upperStorey",
    "pos": [
      -1,
      3,
      1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "UF-11",
    "asset": "floorWood",
    "layer": "upperStorey",
    "pos": [
      1,
      3,
      1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "UF-12",
    "asset": "floorWood",
    "layer": "upperStorey",
    "pos": [
      3,
      3,
      1
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "UF-13",
    "asset": "floorWood",
    "layer": "upperStorey",
    "pos": [
      -3,
      3,
      3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "UF-14",
    "asset": "floorWood",
    "layer": "upperStorey",
    "pos": [
      -1,
      3,
      3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "UF-15",
    "asset": "floorWood",
    "layer": "upperStorey",
    "pos": [
      1,
      3,
      3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "UF-16",
    "asset": "floorWood",
    "layer": "upperStorey",
    "pos": [
      3,
      3,
      3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2-F1",
    "asset": "wallPlasterWin",
    "layer": "upperStorey",
    "pos": [
      -3,
      3,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2-F2",
    "asset": "wallPlasterWin",
    "layer": "upperStorey",
    "pos": [
      -1,
      3,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2-F3",
    "asset": "wallPlasterDoor",
    "layer": "upperStorey",
    "pos": [
      1,
      3,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2-F4",
    "asset": "wallPlasterWin",
    "layer": "upperStorey",
    "pos": [
      3,
      3,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2-E1",
    "asset": "wallPlasterWin",
    "layer": "upperStorey",
    "pos": [
      4,
      3,
      3
    ],
    "rotY": 1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2-E2",
    "asset": "wallPlaster",
    "layer": "upperStorey",
    "pos": [
      4,
      3,
      1
    ],
    "rotY": 1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2-E3",
    "asset": "wallPlasterWin",
    "layer": "upperStorey",
    "pos": [
      4,
      3,
      -1
    ],
    "rotY": 1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2-E4",
    "asset": "wallPlaster",
    "layer": "upperStorey",
    "pos": [
      4,
      3,
      -3
    ],
    "rotY": 1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2-R1",
    "asset": "wallPlaster",
    "layer": "upperStorey",
    "pos": [
      3,
      3,
      -4
    ],
    "rotY": 3.1415927,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2-R2",
    "asset": "wallPlasterWin",
    "layer": "upperStorey",
    "pos": [
      1,
      3,
      -4
    ],
    "rotY": 3.1415927,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2-R3",
    "asset": "wallPlaster",
    "layer": "upperStorey",
    "pos": [
      -1,
      3,
      -4
    ],
    "rotY": 3.1415927,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2-R4",
    "asset": "wallPlasterWin",
    "layer": "upperStorey",
    "pos": [
      -3,
      3,
      -4
    ],
    "rotY": 3.1415927,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2-W1",
    "asset": "wallPlaster",
    "layer": "upperStorey",
    "pos": [
      -4,
      3,
      -3
    ],
    "rotY": -1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2-W2",
    "asset": "wallPlasterWin",
    "layer": "upperStorey",
    "pos": [
      -4,
      3,
      -1
    ],
    "rotY": -1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2-W3",
    "asset": "wallPlasterWin",
    "layer": "upperStorey",
    "pos": [
      -4,
      3,
      1
    ],
    "rotY": -1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2-W4",
    "asset": "wallPlaster",
    "layer": "upperStorey",
    "pos": [
      -4,
      3,
      3
    ],
    "rotY": -1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "C2-NE",
    "asset": "cornerWood",
    "layer": "trim",
    "pos": [
      4,
      3,
      -4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "C2-SE",
    "asset": "cornerWood",
    "layer": "trim",
    "pos": [
      4,
      3,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "C2-SW",
    "asset": "cornerWood",
    "layer": "trim",
    "pos": [
      -4,
      3,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "C2-NW",
    "asset": "cornerWood",
    "layer": "trim",
    "pos": [
      -4,
      3,
      -4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "DF2-F",
    "asset": "doorFrameWood",
    "layer": "upperStorey",
    "pos": [
      1,
      3,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "DR2-F",
    "asset": "door",
    "layer": "upperStorey",
    "pos": [
      0.4877,
      3,
      3.94
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "BK-D1",
    "asset": "floorWood",
    "layer": "balcony",
    "pos": [
      -1,
      3,
      5
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "BK-D2",
    "asset": "floorWood",
    "layer": "balcony",
    "pos": [
      1,
      3,
      5
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "BK-D3",
    "asset": "floorWood",
    "layer": "balcony",
    "pos": [
      3,
      3,
      5
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "BK-D4",
    "asset": "floorWood",
    "layer": "balcony",
    "pos": [
      5,
      3,
      5
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "BK-D5",
    "asset": "floorWood",
    "layer": "balcony",
    "pos": [
      5,
      3,
      3
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "BK-P1",
    "asset": "cornerWood",
    "layer": "balcony",
    "pos": [
      -1.89,
      0,
      5.88
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "BK-P2",
    "asset": "cornerWood",
    "layer": "balcony",
    "pos": [
      1.95,
      0,
      5.88
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "BK-P3",
    "asset": "cornerWood",
    "layer": "balcony",
    "pos": [
      5.89,
      0,
      5.88
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "BK-P4",
    "asset": "cornerWood",
    "layer": "balcony",
    "pos": [
      5.89,
      0,
      2.12
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "BL-C1",
    "asset": "balconyCorner",
    "layer": "balcony",
    "pos": [
      -1,
      3,
      5
    ],
    "rotY": 3.1415927,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "BL-S1",
    "asset": "balconyStraight",
    "layer": "balcony",
    "pos": [
      1,
      3,
      5
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "BL-S2",
    "asset": "balconyStraight",
    "layer": "balcony",
    "pos": [
      3,
      3,
      5
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "BL-C2",
    "asset": "balconyCorner",
    "layer": "balcony",
    "pos": [
      5,
      3,
      5
    ],
    "rotY": -1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "BL-S3",
    "asset": "balconyStraight",
    "layer": "balcony",
    "pos": [
      5,
      3,
      3
    ],
    "rotY": 1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "ST-01",
    "asset": "stair",
    "layer": "balcony",
    "pos": [
      5,
      0.06,
      -2.32
    ],
    "rotY": 3.1415927,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "AW-L",
    "asset": "awningL",
    "layer": "awning",
    "pos": [
      -4,
      2.75,
      -2
    ],
    "rotY": -1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "AW-C1",
    "asset": "awningC",
    "layer": "awning",
    "pos": [
      -4,
      2.75,
      0
    ],
    "rotY": -1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "AW-R",
    "asset": "awningR",
    "layer": "awning",
    "pos": [
      -4,
      2.75,
      2
    ],
    "rotY": -1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1N-F1",
    "asset": "window",
    "layer": "windows",
    "pos": [
      -3,
      0,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1N-F3",
    "asset": "window",
    "layer": "windows",
    "pos": [
      1,
      0,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1N-E1",
    "asset": "window",
    "layer": "windows",
    "pos": [
      4,
      0,
      3
    ],
    "rotY": 1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1N-R4",
    "asset": "window",
    "layer": "windows",
    "pos": [
      -3,
      0,
      -4
    ],
    "rotY": 3.1415927,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1N-W2",
    "asset": "window",
    "layer": "windows",
    "pos": [
      -4,
      0,
      -1
    ],
    "rotY": -1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W1N-W3",
    "asset": "window",
    "layer": "windows",
    "pos": [
      -4,
      0,
      1
    ],
    "rotY": -1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2N-F1",
    "asset": "window",
    "layer": "windows",
    "pos": [
      -3,
      3,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2N-F2",
    "asset": "window",
    "layer": "windows",
    "pos": [
      -1,
      3,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2N-F4",
    "asset": "window",
    "layer": "windows",
    "pos": [
      3,
      3,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2N-E1",
    "asset": "window",
    "layer": "windows",
    "pos": [
      4,
      3,
      3
    ],
    "rotY": 1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2N-E3",
    "asset": "window",
    "layer": "windows",
    "pos": [
      4,
      3,
      -1
    ],
    "rotY": 1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2N-R2",
    "asset": "window",
    "layer": "windows",
    "pos": [
      1,
      3,
      -4
    ],
    "rotY": 3.1415927,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2N-R4",
    "asset": "window",
    "layer": "windows",
    "pos": [
      -3,
      3,
      -4
    ],
    "rotY": 3.1415927,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2N-W2",
    "asset": "window",
    "layer": "windows",
    "pos": [
      -4,
      3,
      -1
    ],
    "rotY": -1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "W2N-W3",
    "asset": "window",
    "layer": "windows",
    "pos": [
      -4,
      3,
      1
    ],
    "rotY": -1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "SH-1F3",
    "asset": "shutters",
    "layer": "shutters",
    "pos": [
      1,
      0,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "SH-2F1",
    "asset": "shutters",
    "layer": "shutters",
    "pos": [
      -3,
      3,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "SH-2E3",
    "asset": "shutters",
    "layer": "shutters",
    "pos": [
      4,
      3,
      -1
    ],
    "rotY": 1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "SH-2R4",
    "asset": "shutters",
    "layer": "shutters",
    "pos": [
      -3,
      3,
      -4
    ],
    "rotY": 3.1415927,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "SH-2W3",
    "asset": "shutters",
    "layer": "shutters",
    "pos": [
      -4,
      3,
      1
    ],
    "rotY": -1.5707963,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "RF-MAIN",
    "asset": "roofMain",
    "layer": "roof",
    "pos": [
      0,
      6,
      0
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "GB-F",
    "asset": "gable",
    "layer": "roof",
    "pos": [
      -0.029,
      6,
      4
    ],
    "rotY": 0,
    "scale": [
      1.79,
      1.82,
      1
    ]
  },
  {
    "id": "GB-R",
    "asset": "gable",
    "layer": "roof",
    "pos": [
      0.029,
      6,
      -4
    ],
    "rotY": 3.1415927,
    "scale": [
      1.79,
      1.82,
      1
    ]
  },
  {
    "id": "SP-F",
    "asset": "supports",
    "layer": "trim",
    "pos": [
      0,
      5.98,
      4
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "SP-R",
    "asset": "supports",
    "layer": "trim",
    "pos": [
      0,
      5.98,
      -4
    ],
    "rotY": 3.1415927,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "DM-E",
    "asset": "dormer",
    "layer": "roof",
    "pos": [
      1.7,
      6.8,
      -1.2
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "DM-W",
    "asset": "dormer",
    "layer": "roof",
    "pos": [
      -1.7,
      6.8,
      1.2
    ],
    "rotY": 3.1415927,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "CH-1",
    "asset": "chimney2",
    "layer": "chimney",
    "pos": [
      -2.55,
      0,
      -2.55
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "CH-2",
    "asset": "chimney2",
    "layer": "chimney",
    "pos": [
      -2.55,
      3,
      -2.55
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "CH-3",
    "asset": "chimney2",
    "layer": "chimney",
    "pos": [
      -2.55,
      6,
      -2.55
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "CH-4",
    "asset": "chimney",
    "layer": "chimney",
    "pos": [
      -2.55,
      9,
      -2.55
    ],
    "rotY": 0,
    "scale": [
      1,
      1,
      1
    ]
  },
  {
    "id": "VN-1",
    "asset": "vine1",
    "layer": "trim",
    "pos": [
      2.8,
      2.38,
      4.05
    ],
    "rotY": 0,
    "scale": [
      0.8,
      0.9,
      1
    ]
  },
  {
    "id": "VN-2",
    "asset": "vine2",
    "layer": "trim",
    "pos": [
      -4.05,
      2.15,
      2.65
    ],
    "rotY": -1.5707963,
    "scale": [
      0.72,
      0.8,
      1
    ]
  },
  {
    "id": "VN-3",
    "asset": "vine1",
    "layer": "trim",
    "pos": [
      4.05,
      4.92,
      0.98
    ],
    "rotY": 1.5707963,
    "scale": [
      0.8,
      0.38,
      1
    ]
  },
  {
    "id": "VN-4",
    "asset": "vine2",
    "layer": "trim",
    "pos": [
      4.05,
      4.82,
      -3.15
    ],
    "rotY": 1.5707963,
    "scale": [
      0.75,
      0.72,
      1
    ]
  },
  {
    "id": "VN-5",
    "asset": "vine1",
    "layer": "trim",
    "pos": [
      2.88,
      4.82,
      -4.05
    ],
    "rotY": 3.1415927,
    "scale": [
      0.82,
      0.72,
      1
    ]
  },
  {
    "id": "VN-6",
    "asset": "vine2",
    "layer": "trim",
    "pos": [
      -4.05,
      4.93,
      2.68
    ],
    "rotY": -1.5707963,
    "scale": [
      0.76,
      0.5,
      1
    ]
  }
];

export interface MountedStaticMegaBuildingStats {
  id: string;
  pieces: number;
  drawCalls: number;
  triangles: number;
  materials: number;
  textures: number;
  colliderCount: number;
}

const NO_SHADOW_ASSETS = new Set<string>(['floorBrick']);
const NO_SHADOW_MATERIALS = new Set<string>(['MI_WindowGlass', 'MI_Vine']);

const _tmpPos = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();

function mountBuildingColliders(
  spec: StaticMegaBuildingSpec,
  baseY: number,
  physics: PhysicsWorld
): number[] {
  _tmpEuler.set(0, spec.rotY, 0);
  _tmpQuat.setFromEuler(_tmpEuler);
  const handles: number[] = [];

  for (const col of spec.colliders) {
    _tmpPos.set(col.localPos[0], col.localPos[1], col.localPos[2]).applyQuaternion(_tmpQuat);
    const h = physics.addStaticOrientedBoxCollider(
      spec.x + _tmpPos.x,
      baseY + _tmpPos.y,
      spec.z + _tmpPos.z,
      col.halfExtents[0],
      col.halfExtents[1],
      col.halfExtents[2],
      _tmpQuat.x,
      _tmpQuat.y,
      _tmpQuat.z,
      _tmpQuat.w
    );
    physics.setColliderTag(h, {
      kind: 'building',
      buildingId: spec.id,
      sectionKey: 'static_mega',
    });
    handles.push(h);
  }
  return handles;
}

export async function mountStaticMegaBuildings(params: {
  loader: GLTFLoader;
  parent: THREE.Group;
  physics: PhysicsWorld;
  collidableTargets: THREE.Object3D[];
  groundHeightAt: (x: number, z: number) => number;
  addContactShadow: (x: number, z: number, scale: number) => void;
  isSoftwareGl: boolean;
  maxAniso: number;
  track: TrackDisposableFn;
  isDisposed: () => boolean;
}): Promise<MountedStaticMegaBuildingStats[]> {
  const activeSpecs = STATIC_MEGA_BUILDINGS.filter((s) => s.status === 'active');
  const merchantSpec = activeSpecs.find((s) => s.id === 'static-merchant-01');
  if (!merchantSpec) return [];

  const entries = Object.entries(MERCHANT_HOUSE_FILES).map(
    ([key, filename]) => [key, medievalMegaKitUrl(filename)] as const
  );
  const loaded = await loadMedievalAssetBatch(params.loader, entries, 6);
  if (params.isDisposed()) return [];

  const templates = new Map<string, THREE.Object3D>();
  for (const [key, gltf] of loaded.entries()) {
    templates.set(key, gltf.scene);
  }
  if (templates.size === 0) return [];

  const cache = createMegaKitResourceCache(params.maxAniso);
  const merged = mergeStaticBuildingByMaterial(MERCHANT_HOUSE_PLACEMENTS, templates, cache, {
    name: merchantSpec.id,
    isSoftwareGl: params.isSoftwareGl,
    noShadowAssets: NO_SHADOW_ASSETS,
    noShadowMaterials: NO_SHADOW_MATERIALS,
    track: params.track,
  });

  // Dispose unused template geometries (materials & shared textures are managed by cache/loader)
  const usedGeos = new Set<THREE.BufferGeometry>();
  loaded.forEach((gltf) => {
    gltf.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry) usedGeos.add(obj.geometry);
    });
  });
  usedGeos.forEach((g) => g.dispose());

  const baseY = params.groundHeightAt(merchantSpec.x, merchantSpec.z);
  merged.group.position.set(merchantSpec.x, baseY, merchantSpec.z);
  merged.group.rotation.y = merchantSpec.rotY;
  merged.group.traverse((child) => {
    child.userData.destructible = {
      kind: 'prop',
      propName: merchantSpec.label,
      surfaceMaterial: 'stone',
    };
  });

  params.parent.add(merged.group);
  params.collidableTargets.push(merged.group);
  params.addContactShadow(merchantSpec.x, merchantSpec.z, merchantSpec.shadowScale);
  const colliderHandles = mountBuildingColliders(merchantSpec, baseY, params.physics);

  return [
    {
      id: merchantSpec.id,
      pieces: merged.pieceCount,
      drawCalls: merged.drawCalls,
      triangles: merged.triangleCount,
      materials: cache.getMaterialCount(),
      textures: cache.getTextureCount(),
      colliderCount: colliderHandles.length,
    },
  ];
}
