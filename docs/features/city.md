# The city

- **The world**: an island of 100 × 100 ft lots with roads (signals, bridges, lane profiles), parks, plazas, coasts,
  farmland, meadows, rivers, lakes and mountains; wildlife on land and in the water; weather and a day and night on a
  shared clock that administrators may speed up, pause or skip (`world.clock`), or set to keep real time in a time zone
  ([the world clock](world-clock.md)).
- **Residents**: thousands of people generated from the world's seed, each with traits, a home, a job, a schedule and
  needs (hunger, energy, social, fun, hygiene). The simulation plans their days as motion plans the browser plays back:
  work shifts, meals at home or out (cafés, restaurants, venues with menus), errands, leisure, sleep.
- **Getting around**: walking, a player character in first or third person, drivable vehicles with real physics
  (Rapier), traffic, transit and boats; phone and desktop controls.
- **Traffic without gridlock** (2026-12-13; roads have no capacity limits — busy places get real queues that move):
  - **Lanes**: residents drive in the kerbside lane, but on a road with two lanes each way they move to the inside lane
    for a left turn, turn into the inside lane, then move back (`shared/car-route.js LANE_CHANGE`). Right turns and
    straight on stay in the kerbside lane, so a car waiting to turn left doesn't hold up the traffic behind it.
  - **Left turns** go on their green arrow, or on a plain green when the junction is empty and nothing is coming the
    other way within 6 s (`server/sim/city-boxes.js LEFT_GAP`).
  - **Junctions**: a car only enters with room for it beyond (so it never stops across the other street); a car
    standing with its nose just over the stop bar still obeys the light (`HELD_PAST`).
  - **When blocked**: new drives steer round streets where cars are standing; a car held at a junction by other cars
    for a minute takes another way from there; a car held by other cars (not by its light) for two minutes drives
    through them for a moment (`THROUGH`), the lights still ruling it. Two cars stuck nose to nose: one goes on after
    6 s. Tests: `tests/city-traffic-rules.test.mjs`.
- **Watching**: guests may watch if the installation allows; the map, the selection card with live feeds, the activity
  log, search for people and places, a home view per account.
- **A world without a city**: an island may have no built-in city grid - `world.grid` with `nx` and `nz` 0 and
  `world.terrain.cityStreets` null. Everything is then built with the editor's own tools (roads and road grids, lots,
  buildings, terrain strokes); the level plain where a city would stand is open land like any other. Residents with no
  home wait out of town until there are roads to walk, traffic runs on the roads alone, and views start over that
  plain. (`shared/city.js` `hasCity`, `viewRect`; tested in `tests/no-city.test.mjs`.)
