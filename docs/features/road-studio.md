# Road construction and traffic

Open **Edit world → Roads** with world-edit permission on an island. The original city streets have protected geometry. You can inspect their sidewalks and control their junctions. To add a road, start at a street end on the edge or work outside the grid. Use **Grid** for a flat, zoned block layout. Use **Draw** for individual roads.

## Protected streets and entrances

On a matching four-lane grid, **Edit** → select an original street. Blue marks the street; teal marks doors, gates and the walking line to the sidewalk. Choose a cross street in the inspector or select a junction in **Traffic**. The geometry is derived from the existing grid, not copied into the list of movable roads. You cannot drag, widen, move or delete a protected street. Addresses, parcels, building entrances, street widths and the back of the sidewalk do not move.

- Traffic lights can favour **streets**, **avenues** or **left turns**. They reallocate vehicle time within the existing cycle; the last 20 seconds remain pedestrian-only. On the original grid signed approaches are phased stops: stop at the bar and wait for permission. They never replace the pedestrian cycle with an uncontrolled intersection.
- The original straight lanes stay connected. The server rejects stale layouts and restrictions that isolate a block. Reset a custom rule before changing its junction's connections. Corners with only two approaches have no traffic editor. Changing a signal split can move queues to the other street; test with local demand.
- In **World modules**, **Road link → Auto** looks for a nearby road or an open city end. **City edge · sidewalks** requests a two-way road with sidewalks to an open, non-corner edge junction. Keep the module on clear land outside the grid, leave room for a level approach and check the named junction in the preview. Turn the gate towards the city for a shorter link. No cutting through lots, branching in mid-block or building on top of a street. The server has the final say on property boundaries and geometry. Placement and the new link are one undo step. Use the access-road action on a placed module to lay its approach again.
- A narrower or unknown grid is **not** automatically widened. The controls require a compatible server and street section.

## Draw

1. Choose the road type. The little cross-section shows lanes in travel order relative to your drawing. A one-way street has two lanes; a ramp has one. **Reverse** swaps start and end for traffic without redrawing. Highways have four or six lanes, a painted median and paved shoulders. Leave speed blank to use the type's default or enter 10–80 mph for simulated drivers.
2. Choose **Straight** and pick two ends, **Smooth** and click the bends and ends, or **Freehand** and drag across the map. On touch screens use **Show map** to fold the dock away. For straight and smooth roads, Shift temporarily switches angle snapping. Gold points indicate a snap to a road or an end.
3. Adjust the bend radius in feet or leave it automatic. A freehand stroke becomes at most 64 editable points. Use **Close loop** with three or more distinct points for a ring. **Undo point** backs up one click; **Clear** clears a freehand sketch.
4. Check the preview and length, give the road a name, then press **Build**. Crossings at ground level connect automatically. A failed validation leaves the sketch available for changes.

**Flyover** is available on open highways and ramps outside flat grids. The ends connect at grade. Cross the lower road well away from the ends, at 30° or more, with room on both sides for the climb. The server fits the height to the terrain and lower road at build time. There is no turn, signal or stop between levels. Stacked flyovers and self-crossings are not supported.

## Modify

Choose **Edit** and select a road. Drag an existing handle to move it, or drag a white midpoint to insert a bend. These drags save immediately. Select a bend to set an exact radius or remove it. Change the name, road type, speed, direction or crossing mode and press **Save**. **Remove road** asks for confirmation. Existing lot frontage, protected areas, buildings and other layout rules still apply.

## Control traffic

Choose **Traffic** and select a marked junction. Gold marks a customized junction. Choose **Automatic**, **Traffic lights**, **All-way stop**, or **Stop on side roads** (the main pair is inferred from alignment, lanes and speed). Use the north-up diagram or the **From** menu to select an incoming lane. Lane numbers begin at the driver's left. Toggle exit arrows in the diagram or list; teal shows the chosen exits, gold the incoming lane. An edited lane requires at least one non-U-turn exit. Press **Apply traffic**. To revert, use **Reset lane** or **Reset all**, then apply.

Junction controls apply to the simulated traffic network and new route plans, not to a player's steering. Existing traffic can remain on matching pavement. Changing the junction position, width or direction clears incompatible lane connections; review them after rebuilding. World undo/redo includes the traffic rules. If the app reports an older server, refresh after the updated server starts to use the new road types and traffic controls.

## Before a rollout

No replat, widening, regeneration or lot migration is part of this feature. Use a fresh, verified backup and a separate, offline staging copy of the same city. Do not let residents or background work change the compared property records. Compare closed, consistent checkpoints using `node tools/wp4/check-city-footprint.mjs before.db after.db` from the candidate tree. The checker only reads the checkpoints. It expects the complete property schema and one compatible grid. It rejects an uncheckpointed WAL, changed title/lot/commerce rows, changed building/floor or layout data, mismatched block-relative parcel offsets, missing entrances or changed pedestrian access. A traffic-only rehearsal may change the world version and city controls. Test new construction separately; it intentionally adds records and would fail a no-change comparison.

Also compare old and new builds' derived entrance locations, rendered sidewalk heights and routes. Check both sides of a module link and both directions on foot. Check a refused placement, permissions, undo, redo and a server reload. Any drift blocks rollout. Keep the previous source and checkpoint together; revert in staging and investigate rather than altering properties to make the check pass.
