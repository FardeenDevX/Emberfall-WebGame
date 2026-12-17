# Emberfall Game Integration Plan

## Executive recommendation

Integrate the library in small, reversible visual/audio increments. Preserve the existing player-control contract, Rapier physics, destructible building model, functional Grimoire and audio synthesis. The library is not a drop-in replacement for these systems.

Recommended order:

1. Reuse the Classic Dark Fantasy UI already present; make a focused Main Menu/pause-surface polish pass.
2. Prototype one visual-only village building (House_1 or House_2), mapping its visible pieces to existing damage sections before migrating more buildings.
3. Add a few low-risk static props.
4. Prototype `Wizard.gltf` behind the current `PlayableWizardRig` contract and retain the current first-person wand.
5. Add optional audio only after auditioning, measuring and comparing against existing synthesized effects.

This is a plan based on the inspected code and asset metadata. No game code was changed, no assets were copied and no dependencies were installed during this audit.

## Existing game architecture

### Rendering and asset loading

- The game uses Three.js `^0.187.0`. `src/game/VillageWorld.ts` already imports `GLTFLoader` from `three/addons/loaders/GLTFLoader.js`.
- The current GLTF path loads selected tree and bush models asynchronously with `loadAsync()` and `Promise.allSettled()`. Load failures are surfaced as errors. `VillageWorldHandles.ready` is awaited from `SandboxEngine.initWorld()` before the wizard and game start are finalized.
- `VillageWorld.ts` has a `track()` disposable registry for world-created textures, geometries and materials. Loaded tree/bush scenes use a separate traversal-based disposer; a disposed-state check cleans models that finish loading after the world is disposed.
- Models are loaded from `/assets/...`, corresponding to the game's `public/assets/` tree. Existing assets are not hot-reloaded into the codebase through a generic model registry.
- The game also prepares environment lighting in `SandboxEngine.ts` and owns renderer/scene shutdown there. Asset additions should avoid duplicate copies of source-matched UI/audio assets.

### Wizard, animation and player physics

- `src/game/Wizard.ts` exports `PlayableWizardRig` and `createPlayableWizard()`. The current player visual is built procedurally. Its update/state methods control movement, airborne state, upper-body aim, spell charging/rune drawing, lightning, dash and cast recoil. There is no `AnimationMixer` in the current wizard implementation.
- `SandboxEngine.ts` creates the wizard in `initWorld()` after physics, audio assets and `world.ready` complete. Its game loop drives the rig through `setMovementState`, aim/state setters and `update()`.
- `getStaffTipWorldPosition()` is a gameplay integration point: targeting and spell origin must continue to follow the visible staff tip. The existing first-person hand/wand view model is also part of the current UX.
- Rapier remains a separate player/world physics system through `src/game/PhysicsWorld.ts` and `@dimforge/rapier3d-compat` `^0.21.0`. Replacing the render model must not replace the player collider, movement or camera behavior.

### Buildings, destruction and debris

- `src/game/VillageBuildings.ts` creates six named buildings from procedural blueprints and styles. `BuildingStructure` owns group/health/damage-stage state, section records, floorboards, colliders and shared material references.
- Individual sections are organized by logical keys and have their own collision handles. Four damage stages detach selected sections; detached visual pieces are passed into `src/game/DebrisManager.ts`, which owns Rapier-backed debris and cleanup.
- Floorboards have independent visuals, health/broken state and collider handles. Full collapse breaks the remaining boards. Replacing the building with one monolithic mesh would leave floorboards and damaged sections visually inconsistent.
- `src/game/PhysicsWorld.ts` owns Rapier bodies/colliders. The asset meshes should stay render-only for initial integration; preserve the current simple colliders and targeting tags.
- `tests/rune-destruction.test.ts` exercises destruction behavior and should remain a regression check when visual integration is introduced.

### UI and Grimoire

- The game already includes Classic Dark Fantasy UI images and the Cinzel/Crimson Text fonts. Several assets hash-match the library, so copying them again is unnecessary.
- `src/components/MainMenu.tsx`, `GameHUD.tsx`, `SettingsModal.tsx` and `src/index.css` are the likely surfaces for gradual visual polish. `src/App.tsx` coordinates the current menu and modal visibility.
- The Grimoire is a functional component tree under `src/components/grimoire/`. Keep its book navigation, spell information and behavior unchanged during a skin-only pass.
- No standalone `PauseMenu.tsx` was found in the inspected project. A dedicated pause menu would be a separate feature, not just an asset replacement.

### Audio

- `src/game/ImpactAudio.ts` is the current audio manager. It loads a curated set of local OGG assets asynchronously, decodes them via `decodeAudioData`, provides playback methods and handles disposal.
- It already manages UI and footstep one-shots, material impacts, Grimoire interaction sounds, a synthesized wind-like ambient bed, and synthesized spell/collapse sounds. The library's 19 existing imported Kenney files were SHA-256 verified against their library originals.
- Avoid duplicating those files or stacking new samples over synthesized effects until listening tests establish a clear improvement. The provided audio CSV does not include duration, sample rate, loudness or loop metadata.

## Proposed integration by upgrade

### 1. Wizard model

**Candidate:** `03-RPG-Characters/RPG Characters - Nov 2020/glTF/Wizard.gltf`.

The model has one 32-joint skin, six meshes, two materials, two PNG images embedded in buffer views, an embedded geometry buffer and 15 named clips including `Idle`, `Walk`, `Run`, `Spell1`, `Spell2` and `Staff_Attack`. No external sidecar files are required; GLB conversion is optional and not required for the existing loader.

| File/surface | Prospective change |
|---|---|
| `public/assets/characters/wizard/Wizard.gltf` (new asset path) | Copy the approved source glTF only after implementation approval. Keep it self-contained; retain source license information in the asset inventory. |
| `src/game/Wizard.ts` | Implement a model-backed `PlayableWizardRig` adapter or delegate to a new `WizardModelAdapter.ts`. Keep the existing interface and `getStaffTipWorldPosition()`. Add clip selection/crossfades plus aim/dash/recoil overlays; stop and uncache mixer actions and dispose unique model resources. |
| `src/game/SandboxEngine.ts` | Await model readiness before exposing a playable world; preserve state-driving calls, camera, Rapier capsule and existing first-person wand. Handle load failure explicitly rather than silently presenting a broken/empty character. |
| Focused wizard tests (new or existing test file) | Cover adapter state changes and disposal/resource lifecycle where testable without a browser renderer. |

**Risk controls:** First validate in third person with a temporary side-by-side prototype. Check local-Y up, forward direction, root/pivot, measured height against the current capsule, animation root motion, staff orientation/tip, retargeting/overlay behavior and material response. Avoid showing both the glTF staff and the current first-person wand. Do not remove the procedural rig until cast, movement, dash and first-/third-person behavior have been verified.

**Rank:** visual impact **high** · technical risk **medium** · effort **medium/high**.

### 2. Village building visuals and props

The existing Three.js loader path is suitable for converted GLB models, but the inspected building art is supplied as OBJ/MTL. For each prototype, convert the matching OBJ+MTL pair offline to GLB. The ten audited building MTLs and 34 prop MTLs contain no `map_*` texture directives, so these OBJ/MTL sources have no external bitmap sidecars. Keep the matching MTL available during conversion because it supplies material names/colors. Any textures introduced in a later DCC edit must be explicitly packed/listed.

| File/surface | Prospective change |
|---|---|
| `public/assets/environment/buildings/<name>.glb` (new asset path) | Add only approved, converted building models. For House_1, source exactly `04-Medieval-Village/Medieval Village Pack - Dec 2020/Buildings/OBJ/House_1.obj` plus same-folder `House_1.mtl`. Repeat with same-named OBJ/MTL for House_2–House_4, Blacksmith, Inn, Mill, Sawmill, Stable and Bell_Tower. |
| DCC source/export (outside runtime) | Split/organize visual geometry into stable groups matching existing section keys (walls, roofs, beams, chimney, trim); establish pivots and export. OBJ `o`/material groups alone do not provide safe destruction seams. Mill's two OBJ objects do not prove that the other building formats are similarly segmented. |
| `src/game/VillageBuildings.ts` | For a prototype, attach imported visuals to the existing building group/section pivots and map each visual section to the current logical damage section. Keep blueprint health/stages, section colliders, surface tags and per-board floorboard state. Do not substitute render mesh collision. |
| `src/game/VillageWorld.ts` | Add an async GLTF loading path for approved static building/prop art, integrate load completion with `ready`, and use explicit error handling plus a disposed-during-load guard. Track/dispose loaded geometries, materials and textures once; account for shared resources/clones. Add static props here when they do not belong to destructible buildings. |
| `src/game/PhysicsWorld.ts`, `src/game/DebrisManager.ts` | No change is recommended for the visual-only prototype. Only change physics/debris behavior under a separate, explicit requirement for new collisions or gameplay structures. |
| `tests/rune-destruction.test.ts` | Retain and extend only where visual section mapping changes destruction behavior; confirm all existing destruction/collider/floorboard semantics remain. |

**Props:** Start with static, small dressing (rocks, packages, benches) or a window visual attached to an existing wall. Consider `Well.obj` for a visual comparison with the procedural village well. Large structures/props (gazebo, cart, market stands) require scale/orientation, clearance, navigation and collider review. `Bonfire_Lit`, `Smoke` and `Sawmill_saw` are static mesh names, not proof of dynamic fire/smoke/animation.

**Risk controls:** Prototype one house. Verify dimensions, pivot, orientation, section correspondence and shadow/material quality in the game. Check target tags/raycasting, wall blocking, all four damage stages, visible detached debris, full collapse, individually broken floorboards and resource disposal before replacing more procedural visuals. Landmark buildings require placement and deliberate collision/blueprint design.

**Rank:** building visual replacement **high impact · high risk · high effort**; a static-prop pass **medium impact · low/medium risk · low/medium effort**.

### 3. UI skin

Keep Classic Dark Fantasy as the single primary visual system. The asset library's Classic images already overlap with game assets; reuse in place.

| File/surface | Prospective change |
|---|---|
| `src/components/MainMenu.tsx`, `src/index.css` | Highest-value first polish: apply existing Classic title frame, button states, ribbons and 9-slice margins without changing loading/Enter behavior or responsive layout. |
| `src/components/GameHUD.tsx` | Refine panel hierarchy and focus/disabled states using existing Classic files; retain gameplay values and spell/cooldown behavior. |
| `src/components/SettingsModal.tsx` | Apply Classic panels, controls, slider states and responsive spacing while preserving current settings. |
| `src/components/grimoire/*` | At a later stage, add a visual skin only. Preserve current Grimoire functionality and component behavior. |
| `src/App.tsx` plus a new `src/components/PauseMenu.tsx` (if approved) | A dedicated pause menu requires menu state, accessibility/focus and resume behavior; it is not currently a standalone screen. |
| `public/assets/ui/` | Avoid duplicate copies where hash matches already exist. Add only a missing, approved source asset. |

Use the Classic pack's 9-slice metadata rather than stretching ornamental corners. Preserve text scaling, narrow viewports, keyboard focus and disabled states. Do not mix Runehold's flatter panel/button system into the Classic screens.

**Rank:** Main Menu polish **high impact · low/medium risk · medium effort**; HUD/Settings skin **medium/high impact · low/medium risk · medium effort**; new pause menu **medium impact · medium risk · medium effort**.

### 4. Audio curation

No imported asset is recommended before auditioning. Existing UI/audio files are already present, and dedicated recorded music, ambience, fire, lightning and magic samples were not identified by name in the supplied CSV.

| File/surface | Prospective change |
|---|---|
| `src/game/ImpactAudio.ts` | Only if listening confirms an improvement: add an explicitly named asset constant, include it in the preload list, decode through the current manager and expose a narrowly scoped playback method with level/attenuation controls. Avoid duplicating current Kenney samples and avoid masking synthesized spell sounds. |
| `public/assets/audio/kenney/...` (new files only if approved) | Copy only selected library sounds that are not already among the 19 SHA-256 matches; preserve pack/license metadata. |
| `src/game/SandboxEngine.ts` / UI call site | Only if a new sound belongs to a gameplay event that is not already dispatched. Reuse the manager rather than creating a second audio path. |

Before integration, audition shortlisted wood/plank impacts, then check duration, looping, peak/loudness and playback-rate suitability; perform an in-game mix check. Keep continuous ambience and one-shot SFX separated. No audio dependency is needed.

**Rank:** optional impact layer **low/medium impact · low risk · low effort**; sourcing music or bespoke magic **medium/high impact · medium risk · medium effort** including license/source review.

## Cross-cutting implementation and validation gates

1. **Approve one slice:** choose a single model/UI/audio change; do not bulk-import the library.
2. **Prepare assets:** preserve licenses, use the named source files, convert building OBJ/MTL offline if needed, and document file size/texture inputs.
3. **Implement behind current seams:** retain `PlayableWizardRig`, `VillageWorldHandles.ready`, building section/floorboard structures, Rapier, UI behavior and `ImpactAudioManager`.
4. **Validate in layers:** run focused tests and `npm run build`; check loader failures, loading/disposal races and console errors; visually inspect the changed model/UI in the browser. For buildings, exercise targeting and all destruction stages; for the wizard, test casts, locomotion, dash and view modes; for audio, listen and mix-check.
5. **Expand only after the prototype passes:** verify performance and asset ownership before migrating additional models.

## Overall priority and tradeoffs

| Upgrade | Visual/gameplay impact | Technical risk | Effort | Priority |
|---|---|---|---|---|
| Classic UI polish, reusing current assets | High visual | Low/medium | Low/medium | 1 |
| One visual-only building prototype | High visual | High (destruction mapping) | High | 2 |
| Static props | Medium visual | Low/medium | Low/medium | 3 |
| Wizard glTF adapter | High visual | Medium | Medium/high | 4 |
| Optional audio curation | Low/medium immediate | Low after audition | Low | 5 |
| New music or bespoke magic audio | Medium/high atmosphere | Medium (source/license/mix) | Medium | Separate selection |

## Confirmed limitations

- Character and village promotional preview sheets and supplied UI previews were inspected; no character/building was rendered directly from its 3D source model.
- OBJ/MTL geometry and texture-map references were inspected for the ten building models and 34 prop OBJ/MTL pairs. FBX/Blend geometry hierarchy, UV quality and texture packaging were not validated.
- Audio file names and CSV metadata were reviewed, but clips were not auditioned and codec/duration/loudness metadata was not measured.
- The upgrade file lists above are prospective integration touch points. They were not changed during this audit.
