# The two 4×4s

Look for **Drive Ridgeback** (exposed spare) or **Drive Monarch** (covered spare). Use the usual driving controls. B selects the cockpit. The second screen combines the street map with pitch and roll; beyond the grid it shows a horizon instead. Each model has four independent boarding doors, four seats and a fitted driver camera.

| Vehicle | Length | Wheelbase | Tire diameter | Lowest hull point on level ground | Tuning |
| --- | ---: | ---: | ---: | ---: | --- |
| Ridgeback | 4.78 m | 3.008 m | 890 mm | 328 mm | Softer springs, more travel, stronger low-speed pull and loose-soil grip |
| Monarch | 4.86 m | 2.890 m | 832 mm | 276 mm | Firmer ride, stronger service brakes and a higher road speed |

These are original procedural MVW meshes with a shared construction toolkit. Each has three body materials, instanced wheels and a single 464-triangle distant mesh. The spare is cosmetic, not a fifth suspension ray.

## Authority and limits

- Traffic retains the six network kinds and the same vehicle count. Utility kind 2 uses ID modulo eight: Atlas, Summit, Summit, Atlas, Ridgeback, Monarch, Monarch, Ridgeback. Existing utility IDs at residues 4, 5, 6 and 7 will look different after refresh. No database conversion, new messages, input bits, network tick or new HTTP endpoints. The same selector determines the rolling chassis, render slot, chase camera and traffic length. Resident traffic uses its own slot order.
- Both simulation hosts use the existing rear engine plus an automatic front drive contribution instead of the usual central extra push. At each side a grounded, steered front tire uses available load first. The rear contact on that side can take a limited remainder. This approximates four-wheel drive, not a simulated gearbox or differential. No extra contact queries, mode button or airborne thrust. Brake, handbrake and burnout retain their old behavior.
- Tire drag drops and lateral grip increases only on mud, grass, dirt, sand and snow. Grip stays below dry-road grip. Brush, crops, ice and water keep their penalties. Deep water can still disable the car. The signed inclination is computed from the vehicle orientation, not pre-authored terrain values.
- Refresh clients and restart the world service in a coordinated window. Old hosts can still use Atlas/Summit lane lengths, collision hulls and handling while rendering clients show the new vehicles.

## Verification

Run `node --test tests/offroad.test.mjs tests/vehicle-tuning.test.mjs tests/vehicle-assets.test.mjs tests/car-boarding.test.mjs tests/vehicles-driving.test.mjs`, then `npm test`. For each of `ridgeback` and `monarch`, set `MVW_CITY` and run `node tools/meridian-ui-check.mjs` and `node tools/car-occupants-check.mjs player`. The browser checks use disposable worlds only.

The comparative climb test starts stationary on a 40% (rise/run, not 40-degree) muddy ramp under full throttle for 360 fixed steps at 60 Hz. Compare vertical gain, not distance along the ramp. Flat speed tests use 600 steps from rest. These are controlled physics measurements, not promised speeds on a natural slope.
