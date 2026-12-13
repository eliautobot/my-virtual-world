# Cars: shared rides, doors and cockpit views

In Play mode outdoors, approach a stopped car. **E / Interact** offers **Drive** for an empty driver seat and **Ride in** for another player's car. Only the driver's connection simulates or controls the car. Exit separately with **E / Exit** when stopped. If the driver ends the ride, everyone gets out.

All nine designs support **B / View** from the assigned seat. Press it again to return to chase or press **C** to reset. Look around with the mouse or touch. Gauges show km/h, drive/reverse and heading. In the city the navigation displays plot the current pose against the city's real street grid; they revert to a compass off-grid. This is not route guidance. One local 768×512 atlas covers up to three instrument surfaces in one draw, refreshed only when readings change and at most eight times per second. No remote cars have live canvases.

## Road handling

The same controls now drive nine different setups. The Apex GT has the fastest steering and shortest braking distance;
the Veloce has the highest straight-line speed. The Pico has a quick steering rack, the Regent steers more progressively,
and the Atlas, Summit, Courier and City Transit build speed and turn in more gradually. Steering eases off at high speed.
Traffic route speeds, seat assignments and saved cars are unchanged.

On a level, unobstructed road with the 60 Hz solver, full throttle for 24 s and a separate stop from 100 km/h:

| Model | Speed after 24 s | 0–100 km/h | Braking to 0.1 m/s |
| --- | ---: | ---: | ---: |
| Meridian GT | 120 km/h | 4.27 s | 37.0 m |
| Apex GT | 173 km/h | 2.97 s | 31.4 m |
| Veloce | 185 km/h | 2.80 s | 32.0 m |

Both simulation hosts use `shared/vehicle-tuning.js`; the server resolves the speed envelope from its own model ID,
not a client option. Its `vphysics` client grant includes `roadSetup: 1`. Until the server restarts, updated browsers
on an older host use a lower top speed for the two coupes to stay inside its sedan limits. Reload clients after updating.
The parked wheel layout sets the target **loaded** spring length (6 cm), with extra rest length for each axle's load.
Suspension still compresses under braking, cornering and bumps; no render offset is applied. Sleeping wheel impulses
are cleared so observers do not extrapolate a parked vehicle upward.

## Designs and references

Production cars are visual references. Eight vehicles are fully procedural; the Veloce combines a licensed concept shell with new procedural parts. No production-car models, images, badges or logos ship.

| Name | Body and design reference | Cockpit |
| --- | --- | --- |
| Meridian GT | Four-door sport sedan, [3 Series](https://www.bmw.co.uk/en/all-models/3-series/saloon/bmw-3-series-saloon.html) and [C-Class](https://en.wikipedia.org/wiki/Mercedes-Benz_C-Class_(W206)) proportions | Paired landscape displays, three-spoke wheel, two-tone seats, low console |
| Pico | Short hatchback with contrast roof, round headlamps and a roof spoiler | Blue upholstery, amber trim, round map display |
| Atlas | Four-door SUV, [Range Rover Sport](https://en.wikipedia.org/wiki/Range_Rover_Sport) and [X5](https://en.wikipedia.org/wiki/BMW_X5_(G05)) proportions | Hooded cluster, central map, stone upholstery, dark wood, raised seating |
| Courier | Medium-roof panel van with a short nose, ribbed steel roof, pressed sides and twin rear doors | Two cloth seats, raised wheel, storage shelves, digital cluster and a landscape map |
| Summit | Full-size crew cab, [Maverick](https://en.wikipedia.org/wiki/Ford_Maverick_(2022)) grille motif with wide arches, all-terrain tyres and a separate six-foot box | Raised seats, amber speed scale, portrait map and passenger grab rail |
| Regent | Long-cabin yellow taxi with a separate trunk, checker stripe and illuminated roof sign | Driver cluster, central map, heading display and rear grab handles |
| City Transit | Two-entry city bus with wraparound glazing, teal and ivory livery and illuminated destination boards | Raised driving position, street map, central aisle, stop buttons and grab rails |
| Apex GT | Two-door 2+2, [911 GT3](https://www.porsche.com/usa/models/911/911-gt3-models/911-gt3/) proportions, wide quarters and a fixed rear wing | Low buckets, round wheel with paddles, central speed dial and landscape street map |
| Veloce | Low two-door 2+2, [458 Italia](https://www.ferrari.com/en-EN/auto/458-italia) stance, raised shoulders and a short cut-off tail | Flat-bottom wheel, paddles, central speed dial, portrait navigation and passenger strip |

## Pico, Regent and City Transit

- Pico (3.89 m body, 2.495 m wheelbase) and Regent (4.59 m, 2.775 m wheelbase) have four seats
  and four independent side doors. The Pico hatch and Regent trunk are fixed. The checker stripe
  and door medallions move with the taxi doors. The taxi display is a heading indicator, not a fare meter.
- City Transit fits the existing physical bus rig: 8.55 m of bodywork, not the longer traffic lane
  reservation. Fourteen places include the driver. The aisle is low between the axles; steps and
  raised seating clear the wheels. **B / View** places a rider at the server-assigned seat.
- At a parked or player-stopped bus, approach either curbside entry to see its two leaves slide
  apart. Changes of driver or passenger count also trigger the front or middle door respectively.
  Doors close in motion. Use **E / Interact** as before: seating is direct, not a walk through the aisle.
  The “06 Central” signs and fare reader are visual details, not a scheduled service or ticket system.

## Apex GT: two-door sports coupe

- Replaces the Strada S in the first sports slot. The sedan wire kind, vehicle IDs, controls and four
  places stay the same. The two passengers on each side share a long frameless door. Use **B / View**
  from any seat. The driver sees actual speed, forward/reverse, heading and a map, not simulated revs.
- `apex.js` builds an original 4.492 × 1.816 × 1.308 m body with a 2.449 m wheelbase. Stations follow
  the centreline (+Z forward); the glazing and metal share their edge samples. The headlight pods
  follow the fenders. A continuous light strip sits above a rear diffuser with twin 115.5 mm outlets.
  The inverted wing stays visible in both versions. The air intakes, wing and exhaust are visual only.
- `apex-cabin.js` supplies the four fitted seat anchors, steering pivot, door hinges and the driver's
  eye (1.059 m). `cockpit-display.js` draws on the existing shared instrument atlas. No extra material,
  texture downloads, car-specific lights or per-frame mesh generation. The cached detailed car has
  25,766 triangles with its wheels; the distant one has 528, down from 25,892 and 604 respectively.
- For a shared drive use `MVW_COUPE=1 node tools/meridian-ui-check.mjs`. For all four seats use
  `MVW_COUPE=1 MVW_CHECK_QUALITY=medium node tools/car-occupants-check.mjs`. Both use disposable cities.

## Courier: two-seat cargo van

- This replaces the existing van, not a new traffic slot. Use **E / Interact** at the cab to drive or
  take the passenger seat. **B / View** switches to that seat's first-person view. Both front doors
  carry the glass, mirror and lining as they swing. The triangular panes ahead of the hinges stay fixed.
- Stop, exit and walk up to the back of the parked van to open the split doors. Walk beside the panel
  immediately behind the passenger door to slide it back. Step away to close. The animations use nearby
  on-foot player positions, so observers can see them without a new network message. They do not trigger
  for a vehicle stopped at a light. These are visual openings, not a walk-in space, storage or extra seats.
- `client/js/render/courier.js` builds a 5.384 × 1.998 × 2.248 m body with a 2.78 m load floor,
  wheel housings, tie-downs, grab rails and a partition. `courier-cabin.js` sets the driver's eye at 1.513 m
  above the road. Speed, gear and heading sit ahead of the wheel, with navigation in the centre.
- The 3.29 m wheelbase, 1.661 m track and 722 mm tyres match `VAN_CHASSIS` in `shared/vehicle-specs.js`.
  The network kind, outer dimensions, seat count and controls are unchanged. Restart the app for
  the server wheel positions and collision hull, and refresh clients for the model.
- The cached model uses 26,184 triangles and 26,896 vertices including all wheels. The near model has
  four instanced batches plus lighting. The 528-triangle distant model has one. No external models,
  textures or separate per-vehicle lights are needed.

## Summit: four-door pickup

- In Play mode look for the open box and **Drive Summit**. It keeps the four-seat SUV network kind and handling, with a separate footprint.
  When an SUV ID modulo four is 1 or 2, every observer uses Summit; 0 and 3 keep Atlas. This leaves both
  trucks and SUVs available when light traffic hides odd IDs. The selection does not depend on driver or paint.
  The five existing resident slots keep their assignments, except that the same utility split applies by resident ID.
- `client/js/render/summit.js` draws a 5.694 × 2.086 × 1.895 m crew cab. The lined bed is now 1.842 m
  inside the gate (+730 mm). Moulded tubs straddle the axle and floor ribs resume on both sides of each tub.
  The receiver, tie-downs and bed are visual features, not towing, hauling or extra seats. The tailgate is fixed.
- `shared/vehicle-specs.js` resolves the truck by kind and ID. Actual wheel centres are 3.624 m apart on a
  1.76 m track. The 920 mm tyres add 71 mm of height; the suspension adds 61 mm. The wheel mesh remains
  hub-local. The rigid offset into the frame is baked once into the body, glass, lamps and far model.
- `summit-cabin.js` applies the same offset to the four seats, foot limits, steering hub, displays, door pivots
  and driver eye. The driver looks over the taller hood. The fixed steps sit below four moving door panels.
  Both resident and shared boarding paths account for the longer bumpers and wider arches.
- `vehicleRig` selects the larger collider, hull and wheel layout on both the server and the driving client.
  Network traffic reserves 5.70 m and the chase camera frames that length. Save IDs, player controls, seat
  counts and wire layout are unchanged. Restart the app for server physics; reload connected clients.
- 26,792 triangles and 27,713 vertices in four near batches including the wheels. The 552-triangle far model
  keeps a recessed bed. The cabin and body are built once per asset cache, with no external model or textures.

## Atlas: four-door SUV

- `client/js/render/atlas.js` replaces the generic SUV. The body measures 4.794 × 1.948 × 1.743 m with a 2.883 m
  wheelbase. The physical envelope remains 4.80 × 1.95 × 1.78 m. The long roof, rails, short spoiler, rear wiper,
  separate tail-lamp segments and recessed plate follow the hatch profile. The hatch is fixed, not a fifth entry.
  Each side door takes its skin, glass and trim with it. The posts and back quarter windows stay with the roof.
- `atlas-cabin.js` locates the raised seats, lined footwells, steering wheel and boarding constraints together.
  The driver's eye is 1.357 m above the road. The speed, gear and heading are visible through the wheel; the
  centre screen shows the local map or compass. The console dial, climate controls and mirrors are visual details.
- `coachwork.js` shares the surface and material helpers with the Meridian, not the profiles or seats. The hatch
  glass has its own shallow curve so that the tighter roof turn does not distort reflections. The indexed meshes
  use 25,964 triangles and 25,394 vertices nearby including the four wheel instances, and 572 triangles at distance.
  No new image files, remote models, per-car lights or per-frame mesh generation are required.

## Meridian GT: four-door sedan

- `client/js/render/meridian.js` draws an original 4.496 × 1.820 × 1.401 m body on a 2.725 m wheelbase. It replaces the old
  sedan only. The hood, passenger compartment and trunk are distinct; both rear doors wrap round the wheel openings.
  Shared station curves define the panels and glazing. Their slopes determine reflection normals at the moving edges.
  Each door carries its window, inner card, latch and exterior handle. The centre posts and rear quarter panes stay fixed.
- `meridian-cabin.js` builds the four places, their boarding constraints, steering hub, dashboard and display surfaces
  together. `cockpit-display.js` draws the speed, gear and heading through the wheel, and a map or compass beside it.
  The vehicle still has four seats, not a fifth place in the console or bench centre. No change to the saved vehicle or controls.
- The model is built once per geometry cache. Including the four wheel instances it uses 25,094 triangles and
  24,109 vertices nearby. The distant version uses 576 triangles. No new textures, vehicle-specific network data or
  lights are downloaded. The sedan and Veloce use the same `CoachFinish` paint and glass materials.

## Veloce: shell and cockpit

The Veloce is an original, unbranded design built around **adapted geometry**, not a production-car model or a reskin
of the previous procedural car. The source is [Car Concept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept)
by Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
See [Third-party notices](../../THIRD-PARTY-NOTICES.md#creative-assets) for attribution, modifications and the license.

- The baked shell is a half mesh. One-time decoding reflects the second side, reversing triangle winding and changing door IDs. Its
  proportions, arches and rear panel follow a new metre-space cage. The closed model measures 4.50 × 1.79 × 1.26 m;
  the axles are 2.658 m apart. Its physical/network envelope remains the existing sedan's, including four places.
- The windshield, roof, backlight, pillars, side glazing and seals are new lofted sections, not simplifications of the
  donor glazing. They sample shared curves, with normals differentiated on the smooth surfaces before quantization.
  The doors carry their glass; the rear quarter panes stay fixed. Over the wheel arches and door seams, a second
  set of shared sections shapes the paint and guides the highlights without welding the moving panels together.
- `client/js/render/veloce.js` builds a new curved trailing lip and recessed lamp panel, four ring lamps, rear valance, diffuser,
  outlets, front intake and headlight assemblies, vents, split-spoke wheels, column, seats, console and dashboard. There is
  no steering wheel or seat at the centre. The three display bezels register with `cockpit-display.js`. Only the driver
  has steering authority. The mirrors, paddle switches and passenger-side trim are visual details, not additional controls or cameras.
- `car-models.js` selects this design instead of the generic profile generator. Both paths use `car-mesh.js` to write indexed
  buffers. The Veloce costs 26,518 triangles (22,957 submitted vertices) in four near draws, or 464 triangles in one far draw,
  before light effects. The new JavaScript shell is 83,866 bytes (52,959 with gzip on Node 24); no GLB, decoder dependency,
  external request, additional light or per-frame mesh construction. The analytic lacquer and windscreen shader uses existing
  lighting, not an extra reflection pass.

### Optional offline bake

The committed module is the delivery format; **no Python or download is required to play or run tests**.
To reproduce it from the repository root, download the upstream
[CarConcept.glb](https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CarConcept/glTF-Binary/CarConcept.glb)
outside the checkout. The bake refuses an unrecognized SHA-256 before reading any mesh or image: it intentionally depends
on this file's node IDs, texture layout and accessor types. Tested with Python 3.14 and the following authoring-only versions:

```sh
python3 -m venv /tmp/veloce-build
/tmp/veloce-build/bin/python -m pip install numpy==2.5.5 scipy==1.18.1 pillow==13.0.0 meshoptimizer==0.2.30a0
/tmp/veloce-build/bin/python tools/vehicles/bake-veloce.py /tmp/CarConcept.glb /tmp/veloce-shell.js
cmp /tmp/veloce-shell.js client/js/render/veloce-shell.js
```

Inspect the centre seam, sides, lamp locations, open doors, both rows and default road and instrument sight lines after
changing the deformation or simplification budget. Repeat the checks below with `MVW_COUPE=2`.

## Rendering and scope

- `car-variants.js` selects the sedan rendering slot by vehicle ID modulo five: 1 → Apex GT, 2 → Veloce, otherwise Meridian GT. SUVs use the Summit/Atlas split above. This gives every observer the same model through boarding and ownership changes. Residents draw from a separate six-design pool. Summit and Courier have dedicated physics rigs. No route, save or binary frame changes.
- Four-door bodies have independent hinges. Both seats on each side of the sports cars use one long door: rear passengers approach the aft end of that opening, and the largest requested opening on that side wins. The window, handle, outer panel and interior trim move together. Steering follows the wheels. `car-motion.js` shares indexed vertex buffers and applies transforms in visible and shadow passes.
- Each near model is cached once and uses four instanced batches including rolling wheels, plus a shared night effect. Close geometry is capped by tests at 27,500 triangles and 28,000 vertices including four wheels. Beyond 54 m (32 m for simplified network traffic) one opaque instance (440 triangles for City Transit, 464 for Veloce, 472 for Pico, 484 for Regent, 528 for Apex GT and Courier, 552 for Summit, 572 for Atlas, 576 for Meridian GT) replaces these batches. The local car retains full detail. Body reflections use the existing lighting uniforms, not extra render targets.
- `car-occupants.js` and `car-boarding.js` present confirmed occupancy changes, including companions and the existing resident boarding/parking waits. Walking, reaching and seated clips blend along a door path. This is presentation, not new collision bodies or reservations on the server: motion is shortened when a vehicle departs, and the door sweep is not collision-tested against scenery. A resumed moving car shows seated occupants, not a replay of their arrival.
- The close projector uses a small generated optical profile and the actual car transform. One shadow-free spotlight follows the local car or the closest rendered car within 32 metres. Other near cars have lens emission, depth-tested glow and soft road spill. Far cars keep lens emission. No per-car light objects or reflection passes.

## Verification

- `node --test tests/vehicle-tuning.test.mjs tests/vehicles-client-physics.test.mjs` — parked, awake and sleeping heights, cornering, braking, acceleration, host limits and handover.

- `node --test tests/{courier,transit-doors,car-boarding,vehicle-assets,vehicle-effects,vehicle-seats,vehicles-driving,vehicles-client-physics,unit/car-seats}.test.mjs` — door paths and independent transforms, ray checks at both rows, hood-to-windshield profiles and lamp corner heights, 25 mm surface sweeps for glass and rear shoulder continuity, footwells and steering reach, cameras, lighting, budgets and driving.
- `MVW_CITY=bus node tools/meridian-ui-check.mjs` — checks both curbside entrances on both clients, closure in motion and the assigned passenger view. Use `MVW_CITY=pico` or `MVW_CITY=regent` to test the two cars.
- `MVW_VAN=1 node tools/meridian-ui-check.mjs` — also checks that both clients see the parked Courier’s side and rear cargo doors open and close.
- `node tools/meridian-ui-check.mjs` — two accounts in a disposable city at night. Checks the actual instanced door attributes, driver and rider cameras, steering authority, riding and independent exits. Set `MVW_PICKUP=1` for Summit, `MVW_SUV=1` for Atlas, `MVW_COUPE=1` for Apex GT or `MVW_COUPE=2` for Veloce.
- `MVW_CHECK_QUALITY=medium node tools/car-occupants-check.mjs` — disposable island, player and three companions, observer and an independent resident driver. Set `MVW_PICKUP=1` for Summit, `MVW_SUV=1` for Atlas, `MVW_SEDAN=1` for a four-door Meridian or `MVW_COUPE=1` or `2` for a sports car. The player check waits for both clients to report a stop before exiting. Uses the repository's standard licensed test-server and browser setup.
