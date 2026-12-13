# Flying at an airport

In Play mode walk up to a free stand and use **E** (or the interaction prompt). The prompt identifies both the class and the model. Start in chase view, press **B** to sit at the controls, or tap **View** on touch screens. Press **B** or tap **Chase** to return. Look around with the normal camera control; the pilot looks ahead again after a short pause. Land and stop before using **E** or **Exit**.

| Model | Layout | Operation |
|---|---|---|
| MX-12 propeller plane | 2 seats in tandem, high wing | R or Shift adds power. A/D steers, then rolls in flight. Pull up with S at about 51 kt. |
| MX-620 small jet | 6 seats, pilot on the left | Same controls. Allow a longer takeoff run; pull up at about 101 kt. The wheels fold up automatically between 7 and 29 m above ground and extend on descent. |
| MX-4 helicopter | 4 seats, pilot on the right | Wait for the rotor. R or Shift lifts, F or Space descends, W/S pitches, A/D turns and Z/C moves sideways. |

For fixed wings use W for nose down, F for less power, Z/C for rudder and Space for wheel brakes. The panel shows speed in knots, altitude above ground in feet, vertical speed in feet per minute, heading, attitude and power (rotor speed for the helicopter). Stall warnings still appear in pilot view.

## Implementation

- The [airport](play-modules.md) keeps three parked batches. The camera selects detailed geometry within 164 m of a stand of that type, switching back beyond 198 m. The apron, controls, physical dimensions, boarding, seat assignments and gameplay rules are unchanged. The advertising tow plane remains separate.
- `render/airframe.js` builds the shared curved shell and wing sections. `render/aircraft-models.js` adds type-specific geometry. `render/aircraft-paint.js` draws both sides of all three aircraft on one shared texture. The outside shows reflective glazing, not avatars. The same openings on the inside let the pilot see out. The jet windscreen and adjacent quarter panes use a continuous distance field in hull coordinates for their radiused edges, seal and trim, rather than a magnified alpha cutout. The close and distant exterior budgets remain 16,000 and 3,000 triangles.
- On first cockpit use, `render/cabin-trim.js` and `render/flight-controls.js` build one fitted interior. `render/cockpit-material.js` packs hide, fabric, brushed aluminium and wood into one 256 × 256 mipmapped texture. The grain follows the aircraft, not the world. The cockpit material and tile are released on exit; stands, chase-only pilots and remote players never allocate these textures. `render/flight-instruments.js` caches the static etched plate underneath the live data.
- Only the local pilot builds a cabin and display, on first use. `player/flight.js` updates the display from the existing flight instruments at the HUD cadence. `render/flight-deck.js` mounts the eye to seat zero and follows the drawn orientation, including bank. The view and display are released on exit. Crew seating still uses `shared/aircraft-specs.js`.
- Landing gear animation is visual, not another flight control. Each observer derives the jet's pose from its height; jets share geometry but have independent instance weights. No new network messages, settings, saved data or server changes.

## Verification

Run from the repository root:

```sh
node --test tests/aircraft-{models,deck}.test.mjs tests/flight-model.test.mjs tests/unit/flight-crew.test.mjs
node tools/aircraft-ui-check.mjs
MVW_TOUCH=1 node tools/aircraft-ui-check.mjs
```

The browser check uses a disposable island and two signed-in clients. It verifies each stand, boarding, observer visibility, live instrument refresh, pilot position, camera toggling and leaving directly from pilot view. To check a flight manually, taxi to the runway, take off in pilot view, bank and switch to chase view. Check the wheels from a second client; descend over level terrain to see them extend. Use the helicopter to check hovering and the side windows.
