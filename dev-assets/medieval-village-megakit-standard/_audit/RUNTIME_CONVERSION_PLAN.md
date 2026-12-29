# Runtime Conversion Plan — No Runtime Changes Made

## Phase 0 — Verify audit output
- Resolve every missing dependency and review all warning entries in `MEDIEVAL_MEGAKIT_INVENTORY.md`.
- Confirm the visual catalogue loads representative models from each category.
- Check all 176 models for orientation, scale, pivots, texture quality, transparency and seams.

## Phase 1 — Choose a non-destructible prototype
- Select one small static building or exterior annex that does not replace a destructible building.
- Build it in an isolated test scene using exact module dimensions and shared materials.
- Verify lighting, shadows, draw calls, texture memory and frame time on the local RTX 2050.

## Phase 2 — Integrate through existing asset helpers
- Follow the existing `assetUrl()` / Vite BASE_URL conventions.
- Reuse the existing GLTF loading, caching, resource tracking and disposal helpers in VillageAssets.ts.
- Avoid introducing a second asset cache or competing loader lifecycle.
- Group compatible repeated structural pieces for instancing only when transforms, geometry and material are compatible.

## Phase 3 — Add static collision
- Use simple box/capsule colliders for building shells and solid entrances.
- Avoid colliders on decorative trim, vines, shutters, roof ornament and small clutter unless gameplay requires them.
- Keep collision proxies separate from render meshes.

## Phase 4 — Destructible migration (separate project)
- Do not replace any of the six current destructible structures during the static prototype.
- Before any migration, document the current building registry, health, destruction stages, structural detach points, material handling, colliders, Rapier debris and cleanup lifecycle.
- Create an isolated proof of concept and add tests for each destruction stage before considering a live building migration.

## Phase 5 — Acceptance checks
- Lint, tests and production build pass.
- Existing six-building destruction tests remain unchanged and pass.
- No memory leak after loading/unloading the catalogue or prototype.
- Verify browser rendering and performance on the user local RTX 2050; cloud/headless results are not a substitute.
