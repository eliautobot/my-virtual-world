# Underglow on receiving surfaces

In Play, **J → Body Shop → Finish → Underglow**. Use Rear or Side, then Day / night; Factory removes the lights. Drive-in drafts use the same lights as a saved build. This is client rendering only. The eight colour IDs, ownership, price, sound, handling, save format and network messages have not changed.

## Lighting

- The car carries one small mesh of four downward-facing LED diffusers. Positions follow the individual front and rear mounts, sills, tyre radius, track and wheelbase. The old transparent rectangle and luminous side boxes are gone.
- The light reaches **rendered world surfaces**, not a height guessed from the chassis, an old tyre contact, or a second plane. Road and marking meshes, module paving, service floors, city blocks and island terrain use their existing world positions and albedo. The lights are added before exposure and bloom. The angled plane in the Body Shop preview uses the same function with an independent, one-car light list.
- The shader transforms each nearby receiving point into the actual pitched/banked car frame. Finite line sources taper before the wheel arches. Illumination is weaker by day; distance to the underside independently attenuates each part of the footprint. A hop leaves a dimmer pool on the road. At about 0.82 m of vertical separation from the chassis datum a level car contributes nothing to that surface. Only the recessed emitters leave the road with the car.
- Analytic diffuse lighting, not ray tracing: opaque depth and the receiving surface determine what is visible. No full-scene secondary bounce or per-wheel shadow maps. Unrelated furniture, glass, air and water are not projections. One bounded list reused each frame, driver first then nearest cars (up to eight, fading over 22–36 m); no extra per-car scene lights, render passes or textures. The shader path is identical across graphics tiers.

## Checks

Run `node --test tests/{underglow,garage,vehicle-light,vehicle-effects,drive-in,motor-paving,terrain-streaming,furniture-shader-cache}.test.mjs` and `npm test`. Inspect a low coupe and pickup at night, switch off, reset and check the daylight preview. For jumping, compare the illuminated pavement against the tyre shadows at rest, +0.24 m, +1.02 m, and landing. At a slope, pitch the chassis with the road and check that the illuminated surface tilts with it. Compare two nearby colours and check that changing the draft or leaving the view cannot leave a stale patch.
