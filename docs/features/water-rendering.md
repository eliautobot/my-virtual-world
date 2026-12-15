# Water, shorelines and reefs

## What to look for

Watch a river from a bridge. Surface details move downstream, spread around rocks and break into foam
at drops. On a lake, look along a bank as the wind changes, or pass a boat through the wave pattern.
The foam, shore and shallows follow the shape of the water rather than a screen-space border.

The ocean, lakes and rivers use different wave and flow models. The river calculation is depth-averaged:
it captures wet and dry boundaries, shallow channels and downhill flow, not the full volume of a falling
sheet of water. Breaking waves, spray and some ripples are visual approximations. They do not edit the
world or change the fishing economy.

## Visibility and performance

- Inland water samples the opaque scene before the water is drawn. At a sudden change of depth it
  reduces displacement to avoid losing small submerged objects or drawing their outlines twice.
- Lake detail is filtered at distance. Nearby geometry is refined in bounded steps and shorelines share
  their edges. Low and Medium reduce the rendering budget; an effect can differ from High.
- Reflections depend on the visible scene. Expect differences near the screen edge or beyond the camera.
- Watch for fish near unfrozen lakes and slower river reaches. Their movement is described in the
  [wildlife guide](wildlife.md).

## Verifying a change

Compare the same viewpoint, lighting and weather at each quality setting. Walk toward and away from
the shore, then look above and below the surface. Inspect a narrow river, a waterfall and an open lake.
Check close objects for doubled edges, the shoreline for seams and the direction of the current.
A desktop phone viewport checks layout, not the performance or appearance of a physical mobile GPU.

The optional GPU tests use the local test launcher:

```sh
LAKE_WAVE_GPU=1 MVW_INLAND_OPTICS_GPU=1 node --test tests/inland-optics.test.mjs tests/lake-wave-visibility.test.mjs
```

## Beaches and river mouths

Waves now wash up the beach and recede. Dry ground no longer draws ribbons of water where the
surface height crosses a sloped cell. Foam, suspended sand and dark wet sand linger after a wave.
Watch where a river enters the sea: the current spreads out and the surface blends into the ocean.
Rocks throw spray from the upstream edge, followed by smaller bubbles moving downstream.

Use `tools/water-simulation-check.cjs` for wave arrival and run-up, and `tools/water-foam-check.cjs`
for calm water, breaking waves, sediment and drying.
