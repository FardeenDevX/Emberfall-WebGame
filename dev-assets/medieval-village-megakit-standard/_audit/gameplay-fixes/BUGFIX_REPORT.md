# Emberfall — Gameplay Bug Fix & Polish Pass Report

Date: 2026-12-26  
Scope: Three targeted gameplay/rendering fixes on the integrated Mountain Valley Environment and BlockFractureSystem. No building registries, HP values, spell stats, skeleton rigs, or destruction architectures were changed.

---

## BUG 1 — Player Sinks Into Terrain Near Mountains and Trees

### Root Causes
1. **Flat physics ground vs. displaced visual terrain**: `src/game/PhysicsWorld.ts` created only a single flat cuboid ground collider with its top surface at `y = 0`, while `src/game/VillageWorld.ts` displaced the 96x96 visual ground plane using `groundHeightAt(x, z)` up to ~8.3 m outside the 58 m flat plateau.
2. **Tree trunk colliders stuck at flat Y**: Pine and oak static cylinder colliders in `VillageWorld.ts` used fixed centers (`y = 1.6` and `y = 1.5`) instead of `groundHeightAt(tx, tz) + halfHeight`, causing trunk colliders on sloped hills to sit beneath the ground.
3. **Northern village trees touching lake rim**: Two outer-ring northern trees (`i = 70` at `(15.8, -83.8)` and `i = 77` at `(4.0, -85.6)`) sat inside the southern rim of the northern alpine tarn lake (`z >= -84 m` with margin).
4. **Bonus horizon clip catch**: `SandboxEngine.ts` used `camera.far = 280` while `ValleySkyDome` has radius `310`, clipping the sky dome at the far plane.

### Changes Made
- `src/game/PhysicsWorld.ts`:
  - Added `groundColliderHandle` tracking and `setTerrainHeightfield(size, segments, heightFn)`.
  - Verified Rapier3D heightfield column-major orientation (`col -> X`, `row -> Z`) directly against raycast checks so terrain collision agrees with `groundHeightAt(x, z)`.
  - Tuned character controller slope limits (`maxSlopeClimbAngle = 48°`, `minSlopeSlideAngle = 35°`, `enableSnapToGround(0.45)`).
- `src/game/VillageWorld.ts`:
  - Replaced the flat cuboid collider synchronously with `physics.setTerrainHeightfield(WORLD_LAYOUT.groundSize, 96, groundHeightAt)` matching the 96x96 visual mesh vertex-for-vertex.
  - Added `pushClearOfLake(tx, tz)` to nudge northern village trees south of the alpine lake shoreline while keeping the exact 120-tree count.
  - Grounded all 120 pine and oak trunk cylinder colliders at `groundHeightAt(tx, tz) + halfHeight` and tagged them `kind: 'tree'`. Zero leaf, branch, flower, or grass colliders were added.
- `src/game/SandboxEngine.ts`:
  - Raised `PerspectiveCamera` far plane from `280` to `480` so `ValleySkyDome` (`r = 310`) is never clipped.
  - Passed `groundHeightAt` into `DebrisManager`.

---

## BUG 2 — Player Slides When Casting Magic While Walking

### Root Cause
`src/game/WizardModelAdapter.ts` drove the entire Wizard rig with a single full-body `AnimationAction`. Casting or holding Fireball (`Spell1`), Stormcall (`Spell2`), Arcane Rune (`Spell1`), or post-release recoil (`Staff_Attack`) completely replaced `Walk` / `Run_Weapon` with a standing clip, freezing the legs while the player capsule kept translating horizontally.

### Changes Made
- `src/game/WizardModelAdapter.ts`:
  - Partitioned `Wizard.gltf` tracks into two **mathematically disjoint** layers:
    - `createLowerBodyWizardClip`: `Root.scale`, `Body`, `Hips`, `UpperLeg.*`, `LowerLeg.*`, `Foot.*`, `PoleTarget.*`, `Pouch`.
    - `createUpperBodyWizardClip`: `Abdomen`, `Torso`, `Neck`, `Head`, `Face`, `Shoulder.*`, `ShoulderPad.*`, `UpperArm.*`, `LowerArm.*`, `Fist*`, `Thumb*`, `Weapon.R`, `Wizard_Staff`.
  - Exported `resolveWizardLocomotionState` and `resolveWizardUpperBodyState` (preserving `resolveWizardAnimState` for backward compatibility).
  - Updated `WizardModelVisual` to play `lowerActions` continuously for locomotion (`Idle_Weapon` / `Idle_Attacking` / `Walk` / `Run_Weapon`) while `upperActions` plays spell charges, rune drawing, and release recoil (`Staff_Attack`, capped at `0.55 s` for snappy recovery) at full amplitude with zero weight fighting.
  - Full-body actions (`dash` / `Roll` and `hit_react` / `RecieveHit*`) still cleanly own both layers.

---

## BUG 3 — Black Circular Artifact When Using Magic

### Root Causes
1. **Indexed-palette premultiplied PNGs (`public/assets/vfx/kenney-particles/*.png`)**: All 10 Kenney PNGs use 8-bit indexed palettes (`colorType = 3`) with dark premultiplied-like RGB (`avgRGB ≈ [115..141]`) and `tRNS` alpha tables containing dark semi-transparent fringes.
2. **Dark full-quad texture mapped onto hollow `RingGeometry`**: `DebrisManager.attachParticleTextures()` assigned `circle_05.png` onto hollow `RingGeometry` materials (`fireRingMat`, `dustRingMat` with `NormalBlending`, `shockwaveRingMat`, and `aetherRingMat`), producing clipped dark/black circular halos on Fireball, Arcane Rune, debris impacts, and Aetherstep.
3. **Harsh scorch decal & 3D smoke seam darkening**: `scorchMat` used a dark high-contrast disc (`rgba(18, 12, 9, 0.78)` at `opacity: 0.9`, later replaced by dark `scorch_02.png` at `opacity: 0.85`). `smokeMat` and `heavyDustMat` mapped dark 2D sprite textures (`smoke_04.png`, `dirt_02.png`) onto 3D `DodecahedronGeometry` puffs under `NormalBlending`, causing quadratic darkening.
4. **Hardcoded flat `y = 0.04..0.07` VFX grounding**: Ground rings, ground fires, and bouncing particles ignored `groundHeightAt(x, z)` on sloped terrain outside the plateau.

### Changes Made
- `src/game/ParticleTextureLibrary.ts`:
  - Added browser-safe `normalizeKenneyStraightAlpha()` converting Kenney indexed-palette textures to straight-alpha white RGB so transparent edges never darken into black fringes.
- `src/game/DebrisManager.ts`:
  - Softened `createScorchTexture()` into a feathered warm charcoal-ash soot decal (`opacity: 0.56`, `depthWrite: false`, `polygonOffset: true`) with subtle ember core glow, and stopped overwriting it with high-contrast dark `scorch_02.png`.
  - Added procedural straight-alpha `createSoftGlowTexture()` for `groundFireGlowMat` (`PlaneGeometry`).
  - Removed `t.circle` assignment from hollow `RingGeometry` materials (`fireRingMat`, `dustRingMat`, `shockwaveRingMat`, `aetherRingMat`) and removed 2D sprite mappings from 3D `DodecahedronGeometry` smoke/dust materials.
  - Wired optional `groundHeightFn` (supplied by `SandboxEngine.ts`) across ground shockwave rings, ground fire pockets, debris landing dust rings, ember puffs, and particle ground bounces.
  - Explicitly set `castShadow = false` and `receiveShadow = false` on all scorch decals, rings, particles, and ground fire meshes.
- `src/game/Effects.ts` & `src/game/ArcaneRuneSystem.ts`:
  - Explicitly set `castShadow = false` and `receiveShadow = false` on Stormcall burst rings, lightning tubes, and Arcane Rune fill/outline/halo/shockwave meshes.

---

## Regression Tests & Verification

- Added `tests/gameplay-bugfixes.test.ts` (4 tests):
  1. Rapier heightfield vs. `groundHeightAt` across plateau, roads, slopes, hills; player capsule climbs outer hill without sinking; `camera.far > 310`.
  2. All 120 village tree trunk colliders grounded above `groundHeightAt(x, z)` and clear of the alpine lake shoreline.
  3. Real `Wizard.gltf` clip splitting is mathematically disjoint and complete across `Spell1`, `Spell2`, `Staff_Attack`, `Walk`, and `Run_Weapon`; live locomotion preserved during casting and recoil.
  4. Fireball/Arcane Rune/Aetherstep/Stormcall VFX rings never use `circle_05.png`, scorch decals keep subtle feathered soot (`opacity <= 0.65`, `depthWrite: false`), 3D smoke never maps dark 2D sprites, shadow flags are `false`, and sloped ground rings stay above terrain.
- Updated `tests/rune-destruction.test.ts` scorch opacity expectation from `0.9` to `0.56` to match the softened ash soot fix.

### Verification Results
- `tsc --noEmit` (`lint_applet`): **0 errors**
- Production build (`compile_applet`): **Succeeded**
- Full test suite (`npm run test`): **83 / 83 passed (`0 failed`)**
- Asset check (`npx tsx scripts/check-assets.ts --check-dist`): run immediately alongside this report.

---

## Performance Impact & Environment Limitations

- Heightfield collision replaces 1 cuboid with a static 96×96 Rapier heightfield built once at load time (zero per-frame allocation, zero extra dynamic bodies).
- Split-rig animation uses the same `AnimationMixer` and same bone count with disjoint track lists (negligible CPU overhead).
- Removing `circle_05.png` and `smoke_04.png` texture fetches from hollow rings and 3D smoke reduces texture sampling cost slightly.
- Headless verification environment has no physical GPU or browser viewport; visual inspection and measured frame times on target hardware (**Ryzen 7 7435HS, 16 GB RAM, RTX 2050 4 GB**) were not captured here.
