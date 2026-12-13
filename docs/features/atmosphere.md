# Procedural volumetric atmosphere

## Behavior

The main view now integrates **three-dimensional density**, not just clouds painted onto a sky dome or a permanent mist strip at the snowline.

- Daytime cumulus: seeded 3D noise, eroded edges, rounded density gradients, sun/ambient illumination and approximate self-attenuation. Wind advects the field; it also evolves vertically.
- Storms: higher coverage and extinction, substantially deeper cloud layers, lower bases, darker interiors and lightning illumination. Existing weather transitions still drive the change.
- Mountain fog: condensation altitude and layer depth follow temperature, relative humidity, weather and the day/night cycle. Actual terrain elevation conditions the density; no named peak or fixed snowline is an effect zone.
- Morning mist: calm, humid pre-dawn/morning conditions encourage shallow mist. Actual forest cover, soil moisture and terrain shelter strengthen it; sunshine and wind mixing suppress it. A fog weather spell can legitimately persist beyond morning.
- Edited terrain and forest planting/clearing update the environmental cache. These are derived height/biome facts, not saved mist locations. Clear weather is allowed to remain mostly clear.

The existing shared weather timeline, administrator weather controls, clock and multiplayer protocol are unchanged. No live weather override or saved-world data was changed for verification.

## Rules and implementation

`shared/atmosphere.js` exports `atmosphereState({hour,weather,seaLevel})`. It infers humidity from a simple daily heating/cooling and moisture model, uses a bounded Magnus dew point and approximate lifting-condensation height, and produces cloud/mist parameters. Finite optional weather humidity/temperature can override the inferred values. Hours wrap continuously, and all absolute layer altitudes follow sea level.

There are **no region IDs, special coordinates, forest-name lists or manually positioned cloud objects**. Noise is seeded from the world; climatic controls are shared, while render-time wind advection is a local visual simulation rather than replicated cloud voxels. This is a rule-based atmospheric approximation, not a meteorological fluid model.

`client/js/render/atmosphere.js` implements two bounded fullscreen operations:

1. Integrate cloud and near-ground/mountain fog along view rays at reduced resolution, stopping at the existing scene depth. Approximate lighting uses a short sun-density sample; empty layers and negligible densities skip work.
2. Depth-aware upsampling composites the resulting premultiplied radiance/opacity over the linear scene. Opaque foregrounds occlude the volumes. No extra terrain/character geometry depth pass is needed.

All graphics tiers use a linear offscreen scene/depth target followed by the existing output transform. Medium/High retain scene MSAA and High retains bloom where supported; fullscreen postprocessing uses color-only, non-MSAA targets. Effect shaders are queued early, then targets are warmed under the loading screen without drawing the entire world twice. Changing automatic resolution resizes the scene and volume targets together. The old fixed-altitude material mist is removed, ordinary aerial haze remains, and the old sky cloud shader is skipped in the main view.

### Quality and resource budgets

| Tier | Resolution scale / maximum volume size | Maximum cloud steps | Maximum fog steps | Sun-density attenuation |
| --- | --- | --- | --- | --- |
| Low | 0.30 / 480 × 320 | 14 | 8 | height approximation |
| Medium | 0.40 / 640 × 420 | 22 | 12 | one sample |
| High | 0.50 / 880 × 560 | 32 | 18 | one sample |

Early exits reduce those upper bounds; the volume resolution is bounded in both dimensions. Source density is a locally generated **64³ R8 texture (256 KiB)**, not a downloaded asset. A two-layer **128² RGBA16F environment atlas (256 KiB)** stores height, forest cover, moisture and slope. Near/far footprints follow the camera (about 3.1 km / 16.4 km); these are caches, not effect boundaries. The fog integration range stays inside their useful coverage.

The terrain worker supplies 97² and 128² grids, in short time slices, with at most one outstanding atmosphere request. Rebuilds occur after movement or terrain edits, not every frame. Results from stale terrain epochs are rejected; prior valid data remains while replacements arrive. Startup data fades in. Failures have a timeout and bounded retry delay. Observed worker elapsed times were roughly 0.13–0.53 seconds in the island fixture; sampling is off the main thread and does not block the loading screen.

There are two reduced-resolution RGBA volume outputs (radiance/opacity and encoded distance), plus scene depth textures. **Low/Medium now also have offscreen scene targets**: this has real memory/bandwidth cost, not a zero-cost effect. No new sampler is added to water/terrain/character materials; water remains within the checked 16-sampler spectral / 10-sampler analytic budgets.

Without float/half-float color-target support, the volume and scene targets use RGBA8. Bloom and filtered HDR environment reflections are omitted in that capability fallback, rather than allocating unsupported targets. The main volumetric field remains active. This branch was forced on the host GPU for testing; that is not a substitute for a genuinely limited phone GPU.

## Loading and rendering optimization

- **Denser ordinary clouds:** fair-weather extinction is multiplied by 1.28, easing to 1.05 in a full storm. Coverage rules, layer shapes, noise resolution, raymarch budgets and all graphics-tier resolutions remain unchanged. This strengthens existing clouds rather than turning every sky overcast.
- **AA only where useful:** Medium/High capture geometry into one multisampled scene/depth target, then composite the atmosphere directly into the color-only postprocessing buffers. This replaces two multisampled color/depth buffers, without adding a copy pass. Low retains its original two-buffer graph. At 4× MSAA with RGBA16F plus 32-bit depth, estimated storage for these scene/post targets drops from 120 to 76 bytes/pixel (about 37%; not measured total GPU memory).
- **Earlier shader preparation:** `compilePostProcessing` queues effects against a tiny linear target while the rest of startup runs. Its stand-ins match fullscreen geometry exactly, including the absence of normals, to avoid compiling unused variants. Scratch resources are released and the prior render target restored; live effect materials stay alive.
- **No duplicate world warm-up:** `warmPasses` primes only effect targets. The first full world frame still renders before the loading cover ends. Environmental-cache work starts after that frame, yields to terrain streaming for up to 1.5 seconds, and remains bounded/time-sliced in the terrain worker.
- **Less empty work:** cloud erosion is skipped for empty samples; sun-density attenuation is skipped at full night; a fully ready near terrain cache bypasses the redundant far-cache lookup. Blending at cache boundaries remains intact.

### Reproduce

Use your installation URL; fixtures do not sign in or write the world:

```sh
node --test tests/atmosphere*.test.mjs tests/weather.test.mjs
node tools/atmosphere-check.cjs http://127.0.0.1:8570 /tmp/mvw-atmosphere
node tools/atmosphere-check.cjs http://127.0.0.1:8570 /tmp/mvw-atmosphere-mobile --mobile
node tools/atmosphere-check.cjs http://127.0.0.1:8570 --mobile --byte-targets
node tools/water-shore-detail-check.cjs http://127.0.0.1:8570 --mobile
```

Refresh the world to load the changed modules, then observe it at different world hours and weather conditions. Forest mist is conditional on moisture and calmness; it is intentionally not always visible. Terrain planting/clearing changes its source facts automatically.

## Limits

- Reduced-resolution, single-scattering approximation; short cloud self-attenuation, not full multiple scattering or volumetric weather CFD.
- Opaque scene-depth clipping, not separate fog integration for every transparent layer.
- Sky/environment reflections and the underwater above-surface preview retain a cheaper cloud approximation. The main view is volumetric; precise volume reflections and moving cloud-shadow maps on the ground are not included.
- Environmental sampling is a coarse, bounded cache rather than per-tree simulation. Initial/teleported terrain may need a short cache warm-up.

## Files

- `shared/atmosphere.js`, `shared/atmosphere-terrain.js`
- `client/js/render/atmosphere.js`
- Integration: `client/js/render/scene.js`, `warm.js`, `weather.js`, `terrain.js`, `terrain.worker.js` in that directory; startup in `client/js/main.js`
- `tests/atmosphere.test.mjs`, `tests/atmosphere-render.test.mjs`
- `tools/atmosphere-check.cjs`
- This document

No service restart, network/access/configuration change, saved-world replacement, commit or push was performed.
