# Road wheel motion blur

On graphics paths with the world motion-blur pass, **Motion blur (vehicles)** also controls rotating wheels. Realistic uses the car shutter, Subtle uses 55% of the sweep and Off disables it. Sim camera motion remains a separate control. No new saved settings, vehicle fields, purchase rules or network data.

## Render path

- Traffic and resident draw loops submit each near wheel assembly by stable car record, instancing offset and unwrapped spin (radians). Never differentiate an already wrapped orientation or use vehicle speed: a locked wheel and a burnout are different. Service cars use their named wheel nodes.
- The pass derives angular velocity over successive draws. A stopped, stale, skipped, teleported or invalid sample receives no exposure. Exposure fades in from walking pace, is capped at 1.65 radians, and is projected around the drawn axle and hub, including steering and suspension. Small distant wheels and subpixel sweeps are skipped. The pass selects up to 6 / 8 / 12 wheels on Low / Medium / High.
- A reusable RG8 target stores the hub and layer (gap, rolling face or visible casting) in red. Green stores the footprint of a separate stationary casting, even where a spoke covers it. The angular exposure averages the foreground spokes over the fixed casting and never sweeps paint around the disc. Embedded factory brakes use an opening proxy bounded by scene depth instead. No wheels are composited over foreground surfaces. An angular gather uses taps with the same ID; other pixels retain the existing camera pass. This is screen-space integration, not extra simulation ticks or geometry copies. At silhouettes or behind occluders, samples outside the visible aperture are unavailable.
- A passing car or rear burnout can trigger the wheel gather without triggering scenery streaks. When neither is needed the pass draws nothing. Disposable proxy meshes borrow, never dispose, vehicle geometry.

## Check

Run `node --test tests/{motion-blur,wheel-blur,wheel-mounts}.test.mjs` then `npm test`. In a local test world, orbit a car broadside on High and Low. Verify crisp parked spokes; accelerate, steer and brake. Compare both sides and a fitted rim, checking calipers, fenders and road edges. Repeat in reverse and try Subtle / Off. At rest, spin only the driven axle and check the other pair stays clear. Inspect a passing vehicle from a stationary camera. `app.motionBlur.stats.wheels` reports selected wheels before depth rejection, not visible-pixel count.
