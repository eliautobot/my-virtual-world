# Road powertrains

In Play, **J → Body Shop → Tuning → Rev test** (Motor test on the Cybertruck).
Compare Factory with Touring, Sport and Race by using the same test before buying.
The dealer previews stock; the Body Shop and parts counter play the selected draft.
The short audition includes idle, a loaded run through a change and a lift.
Drive with W or the analog control; release it to hear the overrun. W + Shift from
a stop holds the brakes for the existing burnout control. S still brakes, then
reverses. The audio follows Settings → Sound → Vehicles.

## Control path

- `client/js/player/powertrain.js` holds game-calibrated speeds (m/s at full-load shift),
  redlines, rotational response, load and a timed lift / ratio transition / catch.
  The figures fit this world's attainable road speeds, not a real dyno or manufacturer
  performance claim. Lighter pedal shortens gears; sustained load holds them. Passing
  kickdown is conditional on rev headroom; downshifts blip. A rolling handoff or
  teleport selects a suitable gear without playing every missed change.
- `player/vehicles.js` ticks the driver's automatic once per driving frame, not
  per sound callback. Both local physics and fallback vinput receive the same bounded,
  reduced positive pedal during take-up and shifts. Brake, handbrake, reverse and
  EV controls pass through. No extra engine impulse, altered boost, new key,
  server API, save field, purchase or change to the pinned dynamics. A selected
  close or sequential box narrows the early ratios and shortens interruption.
  Existing garage tuning supplies the available power range and final drive.
- VehicleClient.drive is also the tachometer source with sound off. For inspection,
  `window.__mvw.vehicleSound.mine` reports revs in rpm, rpm normalized to the
  stock gauge scale, load, gear, model, electric and remaining shift seconds.
  Existing speed calculations in both units are unchanged. As the wire does not
  carry the driver's pedal, other listeners estimate load from smoothed acceleration.
  Their upshift reference is full load; a light-pedal shift may differ. Service
  cabs, Robovans and the electric pickup have no combustion or stepped changes.

## Mix

- `audio/garage-sound.js` combines a cached two-revolution pressure spectrum with
  bank differences, collector filtering, induction, combustion jitter, turbo
  spool / lift or belt drive and the existing ElevenLabs loaded and coasting
  sweep recordings, diesel and linkage takes. These are designed sounds, not
  isolated recordings of each real vehicle. No new API, remote generation or
  copied game audio. Reference techniques:
  [Forza audio team](https://forza.net/news/in-the-garage-audio-discord-ama)
  and [vehicle engine design interview](https://designingsound.org/2014/08/11/vehicle-engine-design-project-cars-forza-motorsport-5-and-rev/).
- Exhaust varies resonance, bandwidth, rasp, level and overrun. Intake increases
  induction detail, engine and map change response/limit, induction changes spool,
  whine and release. Battery, inverter and motor change separate electric orders.
  `audio/vehicle-sound.js` keeps up to six nearby engines in addition to the occupied
  car, with reduced detail for traffic. Spatial attenuation and indoor filtering
  apply; the same vehicle mixer controls every layer. Engine sweeps opt in to
  faster grain gain response so the recording does not mask the torque gap.
- `audio/engine.js` unlocks on user gestures before modal handlers stop propagation.
  Preview dismissal stops its sources. No automatic playback on page load.

## Verification

`node --test tests/road-powertrain.test.mjs tests/vehicle-tuning.test.mjs tests/vehicles-client-physics.test.mjs tests/garage.test.mjs tests/z32-cockpit.test.mjs tests/sound-defaults.test.mjs`

Run a stock/tuned comparison on a straight empty test road; listen from both seats,
repeat with server physics, and check the muted tachometer. On a factory 300ZX at
wide-open throttle expect changes near 35/55/71/85 mph, not 15/27/40/56.
