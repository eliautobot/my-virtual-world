# The world clock: In-world time and Real time

Only an administrator chooses the mode: **Settings → 🕒 World clock** (capability `world.clock`). It applies to the
whole world and to everyone in it.

## The two modes

- **In-world time** (the default, as before): the world's own clock. A day lasts 90 real minutes at 1×, so one real
  hour is 16 world hours. The top bar has pause, the speed button (1×, 4×, 16×, 60×) and **Skip to…**.
- **Real time**: an hour in the world is an hour for you. The world reads a real place's time and weekday, and its day
  and night, residents' shifts, meals, radio hours and opening hours follow that clock. Pause, speed and Skip to… are
  off; the top bar shows a **🕒 Real time** badge that opens the settings.

## Real time: the time zone and the time

- **Time zone**: *Detect from this device* (the administrator's browser, when they save) or any zone from the list (the
  IANA names the browser knows, e.g. `America/New_York`). Daylight saving follows the zone.
- **Clock**: *The zone's own time*, or *Set the time by hand*. A time set by hand is kept as an offset from the zone's
  own time, at most 12 hours either way, and runs at real speed.
- The settings show the world's time now and what it will read after saving.

## What switching does

- **Into real time**: the clock moves to the zone's weekday and time. It goes forward, or back by at most 12 hours,
  never further; further back, it goes forward to that weekday the next week instead. The world's day count keeps going
  (day 245 may become day 250, never day 200). Everyone re-plans their day.
- **Back to In-world time**: the world's own day length and the speed it ran at before come back, starting from the time
  it reads now. A world that was paused comes back running. Everyone re-plans their day.
- **While on real time**, the server checks the zone's clock every 30 seconds: a small drift or a daylight-saving hour
  is set right in place; a bigger change (the computer slept, its clock was set) re-plans everyone.
- **Restarts**: a world saved on real time starts on real time at the zone's time now (it catches up on the time the
  server was off). A world on In-world time starts where it stopped, as before.

## Notes

- Jobs that players work pay by real time at the world's usual pace in both modes (`server/economy/jobs.js`), so the
  mode doesn't change what an hour of work earns.
- On real time an eight-hour shift takes eight real hours, and the night is as long as a real night.
- The zone is part of the clock everyone receives (it shows in the clock's tooltip).

## Where it lives

- `shared/real-clock.js`: zones, the zone's weekday and time, the reading the clock should show, offsets. Pure; the
  server and the browser share it.
- `server/sim/sim.js`: `setMode`, `syncReal`, `Sim.realClock` (start-up); `setRate` and `skipTo` refuse on real time.
- `server/routes.js`: `POST /api/clock { mode: 'world'|'real', tz, auto, offset (minutes) | time ('HH:MM') }`; a pause,
  speed or skip on real time answers 409 `real_time`.
- `server/index.mjs`: saved in the world's `meta` (`clockMode`, `realClock`, `worldClock`), kept every 30 seconds.
- `client/js/ui/clock-settings.js`: the settings tab; `client/js/ui/ui.js`: the top bar.
- Tests: `tests/unit/real-clock.test.mjs`, `tests/world-clock-http.test.mjs`.
