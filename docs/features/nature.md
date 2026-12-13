# The living landscape

## Working with the land

On an island, open **Edit world → Terrain** as an administrator. Choose a brush and point at the land.
The two rings show the outside and the start of the soft edge. The readout describes the **current**
site, not a guarantee of what will grow at every point inside the brush. The usual protections for roads,
the city, buildings and held lots still apply. Press **Esc** to put the brush down or **Ctrl+Z** to undo.

- **Plant woodland** changes suitable soil into woodland. The ground darkens, the understory changes,
  and cultivated rows give way to trees. The species mix changes with elevation.
- **Clear trees** opens meadow or reveals the underlying field. Clearing does not sterilize the soil:
  grass, flowers and grazing animals can return.
- **Pond** creates a basin and a wet margin. Gentle banks retain moisture beyond the waterline.
  Reeds and lily pads favour shallow water. Raising a bank can take the ground out of reach of the water.
- **Raise, Lower and Flatten** affect drainage, steepness, the exposed stone and the snow cover.
  A woodland stroke cannot force trees onto a cliff or onto the ice.
- **Reclaim land** offers a height above sea level. Shallow rims remain sandy; higher interiors can
  support vegetation where the other conditions allow it.

Shared animals choose suitable ground for their herd and check their route when grazing or fleeing.
Edits refresh affected home ranges, including animals that have wandered from them. Tiny strokes need
not spawn a herd: regional sampling, species density and activity schedules still matter. Route sampling
is not continuous collision detection. Residents can turn toward scenery on a leisure walk and avoid
unstable outdoor meeting sites. Commutes, access permissions and the path network are unchanged.

## Rendering and simulation

The island and its ordered strokes remain the source of truth. No saved vegetation layer, growth timer,
or world conversion is needed. Shared biome queries combine the final surface, local rainfall pattern,
water proximity, drainage, shade, elevation and brush cover. Frost and terrain shading use the same
regional snowline. The shader adds finer local variation; it does not change walkable height. Frozen
lakes have optical depth, snow and pressure cracks but stay solid. Sculpting updates riverbed depth
and the fit of stepped cascades, not the course of a river or the location of its falls.

Terrain workers send the ground first, then its plants and structures. Initial requests run behind
the loading screen without a second render or an extra wait. Background water-depth maps yield
between batches, so even one worker can serve the camera before finishing the whole island.
Low uses short-range branches, six-triangle distant crowns and ground patterns for fields. Medium and High add individual stalks, grasses, stones,
flowers and full tree models near the viewer. Their detail depends on size and distance; a viewer on
a summit still gets close detail. Falls use simpler distant meshes and stop submitting distant mist
and drops. Materials use shared noise and baked textures where available, with a procedural fallback.

Medium and High use branching silhouettes up close, simpler branches at middle distance and
view-aligned crowns beyond them. Leaves and needles share an atlas with coverage-preserving
mipmaps. The cutouts are generated locally, not fetched assets. Forest cover controls ferns,
while dry banks and rural shoulders admit small plants where full-sized crops would be blocked.
The worker sends plant roots, not one mesh per plant. Short moves refresh the grass and crop
tiers more often than the forest; terrain edits invalidate both. An overfull close tree pool
falls back to a cheaper tier. Low still skips hero geometry and grass.

## Streaming continuity

- Terrain selection is reused while the camera stays within a few metres. Predictions use spare
  cache space, not the visible set's allowance. Protect active fades, the coarse island cover, and
  work awaiting detail. On zoom-out a complete group of four children waits for the parent.
- Dithering is for pixels, not ownership. The outermost ground stays solid under its hole mask.
  Each plant belongs to the finest shown tile **with scatter** at its location. The occupancy
  mask covers up to 4×4 base cells (level 2); extend it if the worker ever emits coarser scatter.
- Forest thinning follows the worker's seeded tree levels. Roots fade at staggered distances before
  the corresponding tile can retire; the CPU keeps a small reserve for camera reversals. Entry and
  exit distances for close models differ. A change of detail is still a discrete mesh switch.
- Scatter arrays are immutable after delivery. The client keeps surviving instance slots, fills gaps
  and compacts the tail in each band. Only changed spans are marked for upload. A replacement worker
  result must supply fresh arrays, not edit a previously published result in place.

## Verification

Run `node --test tests/terrain-streaming.test.mjs tests/terrain-worker.test.mjs tests/nature-*.test.mjs tests/branch-canopy.test.mjs tests/field-close.test.mjs tests/fall-render.test.mjs tests/terrain-tools.test.mjs tests/farmland.test.mjs tests/wildlife-shared.test.mjs`.
In a **disposable** world, plant across a field boundary, add a pond, clear the bank, then undo in reverse.
Check nearby and distant views for overlapping crops and trees, animals in the pond, or stale tiles.
Check a frozen lake, waterfall and high mountain on all three quality settings. Compare the same
camera, time of day, viewport and quality when profiling. Geometry counts are not frame rates.
