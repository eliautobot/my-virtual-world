# Road models: Cybertruck and 1992 300ZX Twin Turbo

Both are ordinary player-driven vehicles. Use E beside a stopped vehicle. C, B,
the scroll wheel and pinch switch road views. Shift brakes; stop to exit with E.
There is no autonomous destination selector in the pickup. Riding in an
occupied vehicle uses the existing passenger flow. No new API, command, asset
host, provider, or save migration is required.

- SUV kind 2, IDs congruent to 10 or 11 modulo 16: Cybertruck. 5.6829 m
  overall, 3.635 m wheelbase, 1.8522 m open bed, dual axle traction. Two front
  seats and three rear; the centre seat shares the right rear door. The bed is
  an exterior feature, not another passenger or inventory slot. Electric
  vehicles use tyre and road audio, not the petrol starter and gearbox.
- Sedan kind 0, ID congruent to 3 modulo 5: two-seat TT. Both rows of the
  former 2+2 are replaced by the short-wheelbase model, not a rescaled shell.
  4.310 m long, 2.450 m wheelbase, 1.495/1.535 m front/rear tracks. One
  passenger seat. Old identifiers still resolve; seats are allocated afresh.
- Shared seat limits include the driver for ordinary vehicles. The two taxi
  services have no driver seat, and retain their own capacities. Their mesh
  slots follow the 13 ordinary slots; service IDs on the wire are unchanged.

TT geometry and texture source: the mirror-fit revision of the short-wheelbase
1992 Z32 review package, which retains the corrected projector and fog lamps. To rebuild, run
`node tools/vehicles/bake-z32.mjs <review.glb>` with Python 3/Pillow and the
project dependencies installed. A SHA-256 check rejects earlier revisions.
Only compressed indexed streams and an embedded texture ship to browsers.
The door mirror shell, gasket, frame and silver face share edge loops. Keep
the Mirror_* surfaces at authored resolution to avoid tearing these joins.
The mirror finish uses the existing sky and road bands; it does not render
a second view of the street.
Cybertruck panels are authored in metres using the production owner's manual
for dimensions; no manufacturer mesh or online model is fetched. The steel
hood return has two non-collinear faces on each side at both distances. The
pointed front quarter window stays fixed when the doors and mirrors move.

## Rendering

Close cars keep the body and wheels as shadow casters. The detail batch receives
world shade without projecting narrow moving shadows back onto the car.
Double-sided surfaces offset shadow lookup toward the sun, not through the
metal. No extra light, draw pass or shadow texture. The existing vehicle
record keeps its last distance choice within 2 m either side of the cutover;
riders always get the detailed model. The Monarch spare trim is offset from
the formerly coincident disc.

## Verification

Run `node --test tests/{vehicle*,car-*,offroad,cabin-pose,robotaxi}.test.mjs`
in Bash, then `npm test`. In an isolated world, load parked IDs 8714 (kind 2)
and 8703 (kind 0), fill the seats, check each camera, accelerate and brake.
Check both sparse traffic settings, doors, lamps, and that rear and side views
stay stable past the 32 and 54 metre boundaries. For shadow comparisons keep
the camera fixed relative to the translating body with constant sun and wheels.

The browser needs a refresh; the authoritative chassis, traffic lengths and
seat limits need a coordinated backend restart. Do not interrupt live players.
