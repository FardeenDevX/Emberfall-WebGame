# EMBERFALL V2 — Phase 4 Implementation Report
**Lighting, Atmosphere & Final Performance Optimization**

Generated: 2026-12-23
Target hardware: AMD Ryzen 7 7435HS, 16 GB RAM, NVIDIA RTX 2050 4 GB
Archive: `Emberfall-Phase4-Lighting-Overhaul.zip`

---

## 1. Included Modified Files

Only the four files modified or added by Phase 4 are included (all Phases 1–3 files remain untouched in the repository):

1. `src/game/VillageAssets.ts` — added optional `castShadow = !isSoftwareGl` parameter to `createInstancedPropMeshes` (`inst.castShadow = castShadow && !isSoftwareGl;`).
2. `src/game/SandboxEngine.ts` — adjusted `renderer.toneMappingExposure` (`0.96 -> 1.04`) and `scene.environmentIntensity` (`0.28 -> 0.3`), and added `this.renderer.shadowMap.needsUpdate = true` when re-enabling shadows on quality switch.
3. `src/game/VillageWorld.ts` — refined golden-hour three-point lighting, fog color/density, shadow bias/normalBias, existing lantern/bonfire warmth, selective shadow casting on small clutter, and `setQuality('low' | 'medium' | 'high', softGl)` scaling.
4. `tests/lighting-atmosphere.test.ts` — new unit tests covering light counts, `FogExp2` density range, quality-tier switching, and selective `castShadow` overrides.

*(Additional files inside this archive: `PHASE4_IMPLEMENTATION_REPORT.md` and `SHA256SUMS.txt`.)*

---

## 2. Lighting & Atmosphere Changes

- **HemisphereLight (`hemiLight`)**: sky `0x7e94c8 -> 0x8ca6d6`, ground `0x352216 -> 0x463222`, intensity `0.56 -> 0.68`.
- **Directional sun (`sunLight`)**: color `0xffad5e -> 0xffb46a`, intensity `1.88 -> 2.02`, position `(-48, 28, -36)`, frustum `±62 m`, `near = 2`, `far = 150`.
- **Twilight rim (`twilightRim`)**: color `0x737de6 -> 0x7c8ee8`, intensity `0.36 -> 0.44`, position `(24, 14, 28) -> (28, 16, 30)`.
- **Existing PointLights (constant count: 5 total)**:
  - 3 lanterns: `0xffad52`, intensity `2.25`, range `13`, decay `1.75`, flicker base `2.22`.
  - Tavern bonfire: `0xff8c36`, intensity `2.55`, range `12`, decay `1.65`, flicker base `2.48`.
  - Plaza bonfire: `0xff943d`, intensity `2.05`, range `10.5`, decay `1.75`, flicker base `1.98`.
  - `lanternGlowMat.emissiveIntensity` base `1.32 + Math.sin(elapsed * 3.1) * 0.14`.
- **Fog**: `FogExp2(0x5d3b2e, 0.0044)` on `medium`/`high` (`0.0048` on `low`), replacing `FogExp2(0x4a2d26, 0.0056)`.
- **Color management / exposure**: `THREE.ACESFilmicToneMapping`, `THREE.SRGBColorSpace`, `toneMappingExposure = 1.04`, `scene.environmentIntensity = 0.3`.
- **Post-processing**: None added (single-pass forward rendering retained for RTX 2050 4 GB frame-time headroom and HUD clarity).

---

## 3. Shadow & Quality-Tier Optimization

- `sunLight.shadow.bias = -0.00035` (was `-0.0005`), `normalBias = 0.03` (was `0.025`).
- `setQuality('low' | 'medium' | 'high', softGl)`:
  - `low`: shadows disabled, `motes.visible = false`, chimney wisps skipped, `fog.density = 0.0048`.
  - `medium`: shadows enabled (`1024x1024`), `motes.visible = true`, chimney wisps enabled, `fog.density = 0.0044`.
  - `high`: shadows enabled (`2048x2048`), `motes.visible = true`, chimney wisps enabled, `fog.density = 0.0044`.
- Disabled `castShadow` (kept `receiveShadow = !isSoftwareGl`) on 15 small low-profile instanced clutter types: `Bag`, `Bags`, `Hay`, `Package_1`, `Package_2`, `Bucket_Wooden_1`, `Bucket_Metal`, `FarmCrate_Apple`, `FarmCrate_Carrot`, `Potion_1`, `Potion_2`, `Potion_4`, `Book_Stack_1`, `BookGroup_Medium_1`, `BookGroup_Medium_2`.

---

## 4. Verification Status

### Verified
- `compile_applet`: succeeded.
- `lint_applet` (`tsc --noEmit`): 0 errors.
- `bun run test`: 65/65 passed, 0 failed, 0 skipped (33.3s).
- `GITHUB_PAGES=true bun run build`: succeeded in 2.49s (`dist/index.html` 1.24 kB, `dist/assets/index-CJ-RE4c2.js` 5,920.59 kB, 1717 modules).
- Dev server HTTP check on port 3000: HTTP 200 on `/`, `VillageWorld.ts`, and `SandboxEngine.ts`.
- Light count invariant: 0 lights added or removed (1 `HemisphereLight`, 2 `DirectionalLight`s, 3 lantern `PointLight`s + 2 bonfire `PointLight`s = 5 `PointLight`s total).
- Texture/memory impact: 0 new textures allocated in Phase 4.

### Not Available / Untested in This Container
- `git diff --check`: skipped (no `.git` directory exists in this workspace).
- Live WebGL screenshots: unavailable (`NO_BROWSER_BIN` and `NO_GPU_DRI`).
- Measured live GPU FPS / frame-time benchmarks: unavailable (no GPU DRI device).
- Wizard visual inspection: code untouched; automated tests pass; live visual check pending on RTX 2050 hardware.

### Preserved Systems
- Phases 1–3 (Nature, Architecture & Props, Terrain/Roads/Landscaping) remain untouched and passing.
- `WizardModelAdapter.ts`, `WizardViewmodel.ts`, `PhysicsWorld.ts`, spell systems, and building destruction modules remain untouched.
