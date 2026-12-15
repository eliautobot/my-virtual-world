# Seven GTs · local, noncommercial edition

## In play

Use **J → Dealership** on foot to browse. At Aurum use the turntable or approach a car
in the outdoor lot. Use **Seats & doors** to inspect the interior, **E** to board a
purchased car, **C** to change view. Each car supports a driver and one front passenger;
rear trim is decorative. Steering, doors, wheel travel, lights and dash readouts are
animated. The F8 has a digital speed display. Switches are modeled, not interactive.
See the [U.S. price book](garage-pricing.md) for year, trim and sources.
The F40 and 930 use different-year U.S. references. Handling, sounds and tuning are simulated.

| Model | Garage key | Slot | Base price (VC) |
| --- | --- | ---: | ---: |
| 1997 Acura NSX | nsx | 26 | 84,000 |
| 2017 Nissan GT-R NISMO · revised console | gtr | 30 | 174,990 |
| 1987 Ferrari F40 | f40 | 34 | 395,000 |
| 2022 Porsche 911 GT3 | gt3 | 38 | 161,100 |
| 2020 Ferrari F8 Tributo | f8 | 42 | 270,530 |
| 1982 Porsche 911 Turbo | p930 | 46 | 53,475 |
| 1993 Mazda RX-7 | rx7 | 50 | 32,500 |

Standard [garage](garage.md) transactions, unlocks and ownership rules apply. No
new endpoint, currency grant, forced purchase, migration or saved slot reassignment.
The two rows carry 10 + 8 models. Stock is transient, up to four full lots. A space
can be empty until clear after sale. Body Shop wings replace removable spoilers;
integral factory tails on the F40, F8 and 930 remain under add-on aero.

## Build and checks

Use the approved Seven-GT directory including the second GT-R console revision.
Run `node tools/vehicles/bake-gt.mjs /path/to/Seven-GT` offline, optionally with
a garage key as the last argument. Keep the studio sources outside the web root.
The packed road meshes, simplified distant shapes and on-demand detailed interiors
share axle and hinge locations. Bump the version of a changed binary in both packer
and loader if replacing deployed assets. Ship shared, browser and server changes
together, restart the game process, and refresh the browser. Existing users may
need to reload to get the new model table.

Run `node --test tests/{seven-gt,garage,showroom,vehicle-assets,vehicle-seats,vehicles-driving}.test.mjs`
and `npm test`. In a disposable world check the lot, each title and refit, drive
with a second player, inspect both views, exit separately and verify restock.

## Precision lighting and body trim

The close exterior is a separate, cacheable file per model, rebuilt by the same
baker. The three original material streams are exchanged in place: no duplicate
trim layer or extra draw call. At less than 14 m it replaces the street shell;
it remains fitted up to 18 m to avoid flicker. Ordinary traffic shares a batch
per model; private builds and stock displays can change independently. The
Body Shop requests it on selection. The regular model stays usable while the
detail loads or if it fails. Reload clients after a change.

The bake preserves the lettering outlines, removes empty texture carriers,
fits crest relief and separates the light sources from pearl, glass and
reflector surfaces. The R35 and F8 use concentric 88-section cartridges fitted
to the existing openings. The lamps, instruments, hinges, tints and Body Shop
spoilers share their mounting data across levels. To verify, run
`node --test tests/gt-optics.test.mjs`, inspect front and rear in Aurum in
both lighting conditions, zoom to the hood and fender shields, try aftermarket
aero and change cars rapidly. Check the seats after returning to stock.

## References

[Vehicle reference record](../../client/assets/vehicles/VEHICLE-REFERENCE-RECORD.txt).
