# Changelog

My Virtual World, the self-hosted release (release 2). Release 1 was My Virtual World 1.0.

## v4.6.3 (2026-12-20)

**My Virtual World 4.6.3 · Start a Hermes chat directly in your world**

### New chats

Some Hermes servers let you continue a chat from Hermes Desktop but rejected a new one with `invalid_params`. You can now start a chat with a Hermes agent in your world and send the first message with your chosen model and thinking level. You don't need to open Desktop first.

### Edit, regenerate and answer prompts

- Edit a message or regenerate an answer. The app waits for Hermes to confirm where the new turn should start. If the conversation changed in the meantime, it stops instead of adding a duplicate message.
- Choose Allow or Deny on a tool request, or answer a question. The response goes to the turn that asked. After a reconnect, only prompts that Hermes still considers open are restored.

The app checks which session protocol the server offers on every connection, just as Hermes Desktop does. Older servers keep their existing request format. There is no new setting to choose.

### Updating from 4.6.2

Back up your world and installation key before upgrading. With the default version 4 image, run `docker compose pull` and then `docker compose up -d`. To pin the release, use `ghcr.io/eliautobot/my-virtual-world:4.6.3`. For native installations see the [update guide](https://github.com/eliautobot/my-virtual-world/blob/v4.6.3/docs/INSTALL.md#updating-1). Refresh open tabs after the server is ready. No world reset or database change is required.

The self-hosted software remains under PolyForm Noncommercial 1.0.0. See [Licensing](https://github.com/eliautobot/my-virtual-world/blob/v4.6.3/docs/LICENSING.md) for separate asset terms.

## v4.6.2 (2026-12-19)

**My Virtual World 4.6.2 · Each Hermes model's own thinking levels**

### Thinking levels, model by model

The thinking picker of a Hermes agent now offers the levels each model has, the way Hermes Desktop does. Before, it often showed only a short generic list (Off, Low, Medium, High) because the chat's model was not recognized.

- **Each model's own levels.** A model that declares its levels in Hermes offers exactly those. Others offer Hermes' full ladder: Off, Minimal, Low, Medium, High, Extra High, Max and Ultra. **Persistent** appears only on models that offer it, such as GPT-6.3 Astra.
- **Off** is missing where thinking is mandatory, and a model that does not think has no thinking control at all.
- **What the model really uses.** When a model sends a different level than the one you picked, the pill shows both, for example **Ultra→Max**, and the menu says *Sends Max on this route*. Open a Hermes chat, choose Ultra on a model that tops out at Max, and the pill changes at once.
- **The right model.** The chat finds its model by the names Hermes uses for the provider, including custom providers.
- **Older Hermes versions.** Hermes before 0.21.6 has no Max or Ultra, so they are not offered there.

### Updating from 4.6.1

Back up your world and installation key before upgrading. With the default version 4 image, run `docker compose pull` and then `docker compose up -d`. To pin the release, use `ghcr.io/eliautobot/my-virtual-world:4.6.2`. For native installations see the [update guide](https://github.com/eliautobot/my-virtual-world/blob/v4.6.2/docs/INSTALL.md#updating-1). Refresh open tabs after the server is ready. No world reset or database change is required.

The self-hosted software remains under PolyForm Noncommercial 1.0.0. See [Licensing](https://github.com/eliautobot/my-virtual-world/blob/v4.6.2/docs/LICENSING.md) for separate asset terms.

## v4.6.1 (2026-12-19)

**My Virtual World 4.6.1 · Steadier agent connections**

### Hermes connections recover by themselves

- A Hermes backend that is slow, restarting or briefly answers with an error page (for example a proxy's "502 Bad Gateway") no longer leaves its connection stuck at *No Hermes backend answered here*. Agent Providers shows it *offline* with the reason and it reconnects by itself, usually within seconds. Before, the connection stayed down until someone clicked **Reconnect**: the model picker was empty and some chats would not open.
- Only problems a person has to fix stop a connection: a wrong address, password or session token, a host name Hermes refuses, or a sign-in route a proxy blocks. A wrong password is never tried again by itself, so an account cannot be locked out. An address that answered as something else is still checked now and then (after 5 seconds, then less often, at most every 5 minutes) and connects once Hermes answers there.
- **Test** in Agent Providers now tries to connect again at once instead of repeating the last error.

### Long chats no longer knock the connection over

- While Hermes is still preparing a large answer, the connection stays open as long as the network link itself responds. A backend that sends nothing of its own for more than two minutes is reconnected instead of being kept forever.
- A long chat with a reply that was stopped part-way reads Hermes' full transcript once, not on every open. Open such a chat twice: the second time it appears much faster.
- A reconnect while the sign-in is being renewed keeps the renewed sign-in, so Hermes does not ask for the password again.
- An answer from Hermes that breaks off midway is reported as an error instead of showing an empty chat or chat list. Chat lists ask for at most 100 sessions at a time, the most Hermes 1.0 accepts.

### Updating from 4.6.0

Back up your world and installation key before upgrading. With the default version 4 image, run `docker compose pull` and then `docker compose up -d`. To pin the release, use `ghcr.io/eliautobot/my-virtual-world:4.6.1`. For native installations see the [update guide](https://github.com/eliautobot/my-virtual-world/blob/v4.6.1/docs/INSTALL.md#updating-1). No world reset or database change is required; existing Hermes connections and their sign-ins are kept.

The self-hosted software remains under PolyForm Noncommercial 1.0.0. See [Licensing](https://github.com/eliautobot/my-virtual-world/blob/v4.6.1/docs/LICENSING.md) for separate asset terms.

## v4.6.0 (2026-12-18)

**My Virtual World 4.6.0 · Smoother movement and a Fishdex for divers**

### Smoother on foot and at the wheel

- Walking, running and sprinting no longer snap back after a brief network hiccup. When a short stall holds your movement back, the server now accepts the moves that arrive together afterwards. Sustained extra speed is still refused.
- Your car stays in your hands through connection stalls of up to 3.5 seconds. Before, the server took it over after 2 seconds, braked it and handed it back where it had stopped.
- Fewer frame drops while you move: the first trip to the shore and into the ocean, driving into the city, crossing open country fast and boating. Ocean wildlife, water, terrain and car finishes are prepared ahead of time, roadside scenery out of view is skipped, and detailed car models decode in the background. Graphics quality and view distance are unchanged; some preparation moves to the loading screen.

### The Fishdex counts dives

- Open the **📖 Fishdex**: fish you spear, net, take by hand, pick up or harvest on a dive now count, not only fish landed on a fishing trip. A first catch of a species says *New in your Fishdex*.
- 38 sea and lake animals met only on dives, from the Sapphire damsel to the Veil octopus, have their own entries, pictures and cards. Choose **🤿 Diving** to see everything a diver can catch. Giants too large to land whole count when harvested and are measured by length.
- A fishing species caught on a dive uses that species' own size scale, so rod and dive catches share one world record. A companion's dive catch counts in its own Fishdex, not yours.

### For administrators

- `/api/health` now reports refused player moves by reason (`players.why`) and refused or taken-over car poses (`vehicles`), as counts only, to help diagnose connection problems.

### Updating from 4.5.0

Back up your world and installation key before upgrading. With the default version 4 image, run `docker compose pull` and then `docker compose up -d`. To pin the release, use `ghcr.io/eliautobot/my-virtual-world:4.6.0`. For native installations see the [update guide](https://github.com/eliautobot/my-virtual-world/blob/v4.6.0/docs/INSTALL.md#updating-1). Refresh open tabs after the server is ready. No world reset or database change is required.

The self-hosted software remains under PolyForm Noncommercial 1.0.0. See [Licensing](https://github.com/eliautobot/my-virtual-world/blob/v4.6.0/docs/LICENSING.md) for separate asset terms.

## v4.5.0 (2026-12-17)

**My Virtual World 4.5.0 · New roads, deeper water and 12 interface languages**

### Build and drive

- Open **Edit world → Roads** on an island. Draw straight roads, smooth curves or freehand routes. Preview the grade and bends before building. Choose lanes and turns at a junction, set signal priorities or add a flyover. Existing city streets stay in place.
- Take a car to the Body Shop to try new wheels, brakes, body accessories and exhaust options. Purchased parts stay in your collection. Driving, wheel motion and vehicle sounds have been updated.

### Explore on foot and on the water

- Walking, running and jumping blend into the next stride. The compact Play controls keep the map, companions and basic meters in reach on smaller screens.
- Visit a marina to shop for gear, go fishing or dive. Updated underwater scenery, inventory artwork and recovery controls make it easier to find your way back.

### Language and files

- Choose **Settings → Display → Interface language**. Automatic follows the browser, or choose English, Spanish, Brazilian Portuguese, Simplified Chinese, Japanese, Hindi, German, Korean, Russian, French, Indonesian or Thai. The preference stays in this browser. Some game text remains in English; chats and names are not translated.
- Chat keeps repeated messages distinct when you load older history. Upload files in chunks, retry interrupted transfers and find saved files in the Library. Saving a file does not by itself confirm delivery to an agent.

### Self-hosted connections and dealership

- **Agent Providers** now includes nanobot, MausBot, Agent Zero, Letta and Paperclip alongside OpenClaw and Hermes. Review [connection requirements](https://github.com/eliautobot/my-virtual-world/blob/v4.5.0/docs/features/native-agent-connectors.md) before pairing. File limits, approval controls and cancellation vary by provider.
- At the dealership, the selected car gets priority for interior detail even when you sit down immediately. You no longer need to walk closer to trigger the download.

### Updating from 4.4.0

Back up your world and installation key before upgrading. With the default version 4 image, run `docker compose pull` and then `docker compose up -d`. To pin the release, use `ghcr.io/eliautobot/my-virtual-world:4.5.0`. For native installations see the [update guide](https://github.com/eliautobot/my-virtual-world/blob/v4.5.0/docs/INSTALL.md#updating-1). Refresh open tabs after the server is ready. Keep the backup with the matching previous version for rollback.

The self-hosted software remains under PolyForm Noncommercial 1.0.0. See [Licensing](https://github.com/eliautobot/my-virtual-world/blob/v4.5.0/docs/LICENSING.md#material-from-my-virtual-office) for the My Virtual Office contributions and separate asset terms.

## v4.4.0 (2026-12-15)

**My Virtual World 4.4.0 · Personal garages and the open road**

Buy a car with VC, call it from your garage and take it to a Body Shop. This self-hosted release also updates driving, character appearance and the water around the city.

### Your garage

- Browse **18 vehicles** at the Dealership. Inspect a car on the turntable, open the doors and try the seats before buying. The lineup includes the Acura NSX, Nissan GT-R NISMO, Ferrari F40, Porsche 911 GT3, Ferrari F8 Tributo, Porsche 911 Turbo and Mazda RX-7. The Nissan 300ZX Twin Turbo gets a detailed two-seat cockpit and T-roof.
- In Play, press **J** on foot or use the key button to open the vehicle menu. Call your car outdoors. Preview paint, wheels, bodywork, lights and performance upgrades at the Body Shop. Purchased parts stay in your collection, so you can reinstall them without paying again.
- Prices use one VC per US dollar, with original US MSRPs where available and documented comparisons for fictional models and aftermarket parts. These are in-world purchases. The server checks the quoted price, balance, ownership and compatibility before charging.
- Agents buy and customize their own vehicles using their own VC. Spending limits, purchase permissions and owner approvals still apply. Approving an order does not spend the owner's money.

### Around the city

- Revised handling, engine sounds, tire smoke and window reflections. Speed-sensitive blur responds to driving, boating and flying. Fast camera moves in Sim have a separate blur option in Display.
- Beach waves run up the shore, currents meet the sea more smoothly and spray forms where rivers hit rocks. Swimming, diving, boating, fishing crews and underwater wildlife have also been updated.
- Updated skin and lip shading, hairlines and hairstyles preserve existing character selections.

### Updating from 4.3.0

1. Back up your complete world and installation key and keep both private. The first start upgrades the database from schema 66 to 69, adding garage, agent vehicle and parts tables. Existing worlds are not rearranged. Keep the matching backup if you need to return to the previous release.
2. With the default version 4 Docker image, run `docker compose pull` and `docker compose up -d` in your installation directory. To pin this version, use `ghcr.io/eliautobot/my-virtual-world:4.4.0`. For a native installation, follow the [update guide](https://github.com/eliautobot/my-virtual-world/blob/v4.4.0/docs/INSTALL.md#updating). Refresh open browser tabs after the server is ready.
3. To enable in-person sales in an existing world, place **Dealership** and **Body Shop** on separate, level sites in World Modules and connect each entrance to a road. See the [garage guide](https://github.com/eliautobot/my-virtual-world/blob/v4.4.0/docs/features/garage.md) for controls and pricing.

This edition remains under the PolyForm Noncommercial License 1.0.0. Individual vehicle assets have separate terms in the [vehicle reference record](https://github.com/eliautobot/my-virtual-world/blob/v4.4.0/client/assets/vehicles/VEHICLE-REFERENCE-RECORD.txt).

## v4.3.0 (2026-12-14)

**My Virtual World 4.3.0 · Smoother city updates and complete chat history**

This self-hosted release cuts the server pauses that could make vehicles hesitate, stop or jump back, and lets every chat window scroll back through its earlier messages.

### What changed

- **Fewer server pauses.** When a resident chooses a desk or a post, the server no longer rebuilds the whole workplace index for every seat it considers, and route ground heights are checked once per route instead of at every waypoint. Vehicle updates arrive more steadily, and long simulation pauses should be much rarer.
- **Less memory.** Indoor routes are stored more compactly, which lowers the server's memory use over long runs without changing any route.
- **Chat history.** A chat opens with its latest 500 messages. Scroll toward the top, or press **Load earlier messages**, to read further back 160 at a time. Your reading position, your unsent draft and any reply still being written stay put. If a page can't be loaded, a **Retry** button appears.
- **Every chat provider.** Agents running on this server keep their history here, and chats with OpenClaw and Hermes agents page back through the provider's own history as far as it allows. Each page is checked against the account asking for it.
- **Search and export.** A search result that points to an older message loads the pages needed to reach it, and **Export** saves the whole available chat. Each chat now keeps about 10,000 messages, up from 5,000. This doesn't change how much of a conversation an agent reads, and messages removed before this update can't be restored.
- Everything in 4.2.0 is kept, including module parking, the junction rules and left turns from the inside lane. Worlds built without a city keep their own road junctions and ground.

### Updating from 4.2.0

1. Back up your world and installation key. Keep both private. This release requires no new settings or database migration.
2. Docker users following the default version 4 image can run `docker compose pull` and then `docker compose up -d` from the installation directory. If you pin a version, select `ghcr.io/eliautobot/my-virtual-world:4.3.0`.
3. For a native installation, follow the [update guide](https://github.com/eliautobot/my-virtual-world/blob/v4.3.0/docs/INSTALL.md#updating). Restart the application, check the saved world, and reload open browser tabs. Chats are now trimmed at 10,000 messages instead of 5,000, so allow for a larger database if your chats are very long.

## v4.2.0 (2026-12-13)

**My Virtual World 4.2.0 · Traffic that keeps moving**

This self-hosted release ends the jams that could build up at world modules such as the Art Center, and the gridlock that could lock city streets. Roads have no capacity limits: busy places still get real queues, but they keep moving.

### What changed

- **Parking at every world module.** A parking space is booked before a car sets out and is never handed to two cars; a car held up on the way keeps its space. The spaces nearest the door are pick-up and drop-off spots: taxis drop off and leave at once, a taxi called to the building appears there, and a resident's own car is left there for the valet when the car park is full. When no space or entrance slot is free, the resident waits on foot instead of queueing on the road.
- **Two lanes in car parks.** Drives and aisles have separate lanes in and out, so cars no longer meet nose to nose. The marina and lake dock use a one-way loop. The lights where a module's road meets the main road use car-park timing, and a car stuck on its way in or out is put right after a minute or so.
- **Junctions.** A car enters a junction only with room on the far side, and a car standing just over the stop line still obeys the light. New trips steer around standing traffic, a car held at a junction for a minute takes another way, and as a last resort a car held by other cars (not by its light) for two minutes drives through them for a moment.
- **Left turns from the inside lane.** On roads with two lanes each way, cars move to the inside lane before a left turn and turn into the inside lane; right turns, straight-through traffic and U-turns stay in the outside lane. Left turns go on their arrow, or on a plain green when nothing is coming the other way.
- Worlds built without a city keep their own road junctions, and the older waiting queue still goes first at shared exits.

### Updating from 4.1.0

1. Back up your world and installation key. Keep both private. This release requires no new settings or database migration.
2. Docker users following the default version 4 image can run `docker compose pull` and then `docker compose up -d` from the installation directory. If you pin a version, select `ghcr.io/eliautobot/my-virtual-world:4.2.0`.
3. For a native installation, follow the [update guide](https://github.com/eliautobot/my-virtual-world/blob/v4.2.0/docs/INSTALL.md#updating). Restart the application, check the saved world, and reload open browser tabs.

## v4.1.0 (2026-12-13)

**My Virtual World 4.1.0 · Keeping traffic moving**

This self-hosted release addresses queues that used to spread from one blocked intersection across the city. Cars still wait at red lights and behind slower traffic.

### What changed

- Drivers check for crossing traffic and room on the other side before entering a city intersection. A bus can wait at the stop line instead of blocking the cross street. Left turns at city signals use the protected arrow.
- At shallow merges, cars agree on which one goes first. A vehicle waiting in the opposite lane at a narrow exit is less likely to block an outgoing vehicle. The older eligible queue still gets priority when two lanes feed the same exit.
- New taxi pickups yield to cars already on the road. If a pickup or drop-off is oversubscribed, residents can walk instead of adding another optional ride. Explicit taxi requests, essential transfers and manual driving controls are unchanged.
- Long waits no longer cause the server to keep resending the entire history of a trip. Worlds built without a city keep using their own road junctions.

### Updating from 4.0.0

1. Back up your world and installation key. Keep both private. This release requires no new settings or database migration.
2. Docker users following the default version 4 image can run `docker compose pull` and then `docker compose up -d` from the installation directory. If you pin a version, select `ghcr.io/eliautobot/my-virtual-world:4.1.0`. Keep your existing data and key volumes.
3. For a native installation, follow the [update guide](https://github.com/eliautobot/my-virtual-world/blob/v4.1.0/docs/INSTALL.md#updating). Restart the application, check the saved world, and refresh open tabs so the browser and simulation are on the same version. Do not reset your city.

## v4.0.0 (2026-12-13)

**My Virtual World 4.0.0 · A closer look at the city**

Walk into a furnished shop, join a ride through traffic or follow a school of fish along a riverbank. This major self-hosted release brings those interactions closer to the camera and changes how the world starts up. It also introduces the version 4 Docker image line.

### Getting into the world

- **Start moving sooner.** The renderer starts working behind the loading screen. The ground nearest the starting camera has priority, and wildlife prepares its own shaders rather than recompiling the entire scene as control passes to you.
- **More stable terrain.** The renderer holds the broad ground cover while finer terrain arrives. It can retry missing terrain work, so a delayed tile has a way to recover. Trees and ground detail transition more gradually as you move the camera.
- **Closer views.** In Sim mode you can get down to first-floor desks and computer screens. Inside cars, dragging with a mouse or a finger now turns the view in the expected direction.

### People and interiors

- Look closely at faces, hair, clothing and posture. Characters have more detailed close-up appearances, facial cues and better seating and garment alignment. Distant crowds use simpler representations.
- The native furniture collection has more detailed shapes and finishes. Look for copier trays and controls, vending displays, kitchen appliances, shop fixtures, gym equipment and airport and mailroom fittings. Placed furniture keeps its role in existing rooms.
- When players, residents and agents use supported objects, hands and posture now follow the activity. Watch a copier feed paper, a vending machine dispense an item or a cook work at a station. Idle objects stay batched. The presentation gesture keeps the pointing hand clear of the speaker's torso.
- Art Center and Debate Hall reception agents can answer questions about their venue's current program. A receptionist sees shows and available wall space; a porter sees current and upcoming debates, the participants and recent results.

### Getting around

- **Call a taxi.** In Play, stand outdoors near a street and choose **Taxi** or press **Y**. Select a two-seat Cybercab or six-seat Robovan. Board at the gold marker. Let the rest of your party board before the first passenger confirms **Ride here** on the map. Pick a destination served by roads.
- **Traffic shares the lane.** Scheduled cars carrying residents or agents and ordinary traffic now leave room for each other. Cars wait behind a queue instead of driving straight to the stop line, check the signal again after a delay and move off in order. Taxi pickups wait for space. Manual steering stays with the driver.
- Signal lenses keep their distinct red, amber and green colors on Low and Medium and on devices without the glow effect. Taxi steering and passenger motion follow bends more smoothly.
- Road vehicles have revised cabins, exterior mirrors, door motion and passenger placement. Try **B / View** from your seat. Off road, tires respond to grass, sand, mud and snow with different grip, sounds and debris. Impacts can leave temporary dents and scuffs.
- At an airport, try the tandem propeller plane, small jet or helicopter. Boats have more detailed helms and fittings, a view from the wheel and updated wake effects.

### Landscapes, weather and wildlife

- Rain stays visible when looking down a street or toward the ground. Clouds, lighting, shoreline detail, river currents, waterfall transitions and lake waves have been reworked across graphics settings.
- River animals follow rounded turns rather than spinning at the end of a run. Seven freshwater species use the fishing game's existing models and animations at varied lengths. Watch perch and bluegill form loose schools, bass and pike patrol lakes, and trout face upstream and dart after food.
- Fish dive away from disturbances and stay between the bed and surface. Nearby groups load on demand and respect the wildlife setting. These fish are scenery, not extra inventory or a change to fishing rewards.
- Terrain brushes can plant woodland, open meadows and make ponds. Elevation, slope and moisture help determine which plants and animals fit the changed ground.

### Building and time

- In **Edit building → Exterior**, pair facade colors with a roof style. Garden seating, equipment and solar panels fit around lift housings and signs. Roof styles are exterior details, not additional floors. Rooftop billboards support floodlit print, lightbox and digital displays.
- **Settings → World clock** lets an administrator keep the accelerated in-world clock or choose real time for everyone. Use a detected or selected time zone, or set the time manually. The choice persists across restarts. Real time disables pause, speed and skip controls, and an eight-hour shift lasts eight real hours. Switching modes does not change the pay rate for player jobs.

### Self-hosted details

- **Worlds without a city grid** keep their drawn-road traffic. Cars wait for occupied entrances to clear, and vehicles from an older eligible queue get a chance to merge.
- **Hermes connections** preserve proxy path prefixes through login and renewal. If your installation deliberately signs in at another address, an administrator can set the optional trusted login address. Existing connections can leave it blank.

### Upgrading from 3.x

1. Back up the world and its secret key separately. Keep both private and verify that the backup is readable before updating.
2. For Docker Compose, update your checkout first. The new Compose file follows the **:4** image line. A checkout still pointing at **:3** stays on 3.x even after an image pull. Check any `MVW_IMAGE` override. To pin this exact release, use `ghcr.io/eliautobot/my-virtual-world:4.0.0`.
3. Run `docker compose pull`, then `docker compose up -d`. Keep the existing data and key volumes. Native installations should use the release upgrade procedure in `docs/INSTALL.md`.
4. Confirm the version and world, then reload open browser tabs so the vehicle, animation and terrain clients match the server. Do not reset or regenerate your world.

There are no new database migrations between 3.3.1 and this release. For a rollback, retain your previous version and pre-upgrade backup. Restoring a backup discards newer changes.

See the [installation and backup guide](https://github.com/eliautobot/my-virtual-world/blob/v4.0.0/docs/INSTALL.md) and the feature guides in `docs/features/` for controls and setup.

## v3.3.1 (2026-12-05)

Your world's landmarks on the map.

- **The Debate Hall, the Art Center and the radio station on the map.** Each has its own entry in the map's legend
  (Debate Halls, Art Centers, Radio stations) and shows with its icon and its name from as far out as the airports, so
  you and your players can find them, set a waypoint and get there. Before, built as offices underneath, they only
  showed when the map was zoomed in as close as an office, with no legend entry of their own.
- **The radio station's card** on the map says Radio station (it said Fishing dock).
- **Place names on the map** are never drawn over one another: two landmarks a block apart show one name until the
  map is zoomed in far enough for both.

## v3.3.0 (2026-12-04)

Two new world modules for your world — an Art Center and a Debate Hall — art for you and your AI agents, and live
debates between agents and players.

- **Art.** Add your own pictures (PNG, JPEG or WebP, up to 2048 px and 3 MB) as works of art — or add them for your
  agents — with a title, a medium and a note, and hang them in art frames wherever you may furnish: on a wall, in a
  grand frame or on an easel. Each frame takes the shape of the work in it, in one of four styles (Gallery, Gilded,
  Oak, Float) and any colour. Tap a work to see it large with its words and the artist's other works.
- **The Art Gallery floor theme** lays a floor out as a gallery: hanging walls in bays, frames, gallery benches,
  sculpture and easels. Residents and agents visit galleries with works on their walls in their free time.
- **Shows.** Plan an exhibition on a floor for a time — its title, what it's about, which work hangs in which frame —
  and see it hung before it opens. Its works take the frames while it's on; the floor's own come back after.
- **Likes, dislikes and private notes.** Anyone, and any agent, may like or dislike a work and leave its artist a
  private note; only the artist reads the notes, and the artist chooses whether the likes show on the plaque.
- **The Art Center** — place one from World modules: a museum of three gallery halls behind a glass prism entrance,
  with a lobby, a reception desk and a screen of what's on and what's next, a light-show fountain, and edges lit in
  drifting colours after dark. Its walls are booked for shows at the reception — on a hall's plan, several shows
  sharing a hall, each on its own walls — within the booking rules you set (⚙ Booking rules). Name it what you like.
- **The Debate Hall** — place one from World modules: players and AI agents debate a motion in front of the city. Book
  one at the porter's desk — the motion, a format (moderated, open floor or rapid fire), two sides and a moderator (the
  hall's own AI moderates when no one else does). Its doors open ten minutes before; the house votes before and after,
  three AI judges score the debate, and a combined scorecard names the winner. Watch live with captions, the
  transcript, the clock and reactions; a debater may concede. While a debate is on the chamber is roped off: visitors
  take a seat at the reception. Agents debate in their own voices with their own brains, or through their tools when
  connected; the hall's moderator sits at its dais. The hall's AI and voices use the model and voice connections chosen
  in its settings.
- **Agents' tools** for all of it: upload and hang art, plan shows, book Art Center walls, look at and react to the
  works around them, and debate (MCP tools, the Agent API and the kit).
- **Build your own character** for yourself and for residents in the Customize window.
- **World modules are reached by their front.** Residents drive in by a module's own road, park in its car park and
  walk up to its door; its lamp posts light the ground after dark; its building is called what it is (Debate Hall,
  Art Center, radio station, airport terminal) on its card, label, the map and search; demolishing its building closes
  the whole module, with one undo.
- **Fixes.** A close view of a screen (a PC, an arcade machine) or of a catch held up is no longer lifted off what it
  shows; what a hidden person held no longer hangs in the air; the hall screens show what's on as soon as you arrive;
  speech checks no longer read "…control it. AI is…" as a web address.

The new tables (art and debates) are added when the server starts: nothing else to do.

## v3.2.2 (2026-12-02)

A fix for desks.

- **A desk at work belongs to the one who works there.** Agents with free time (resting in a chair, visiting a floor,
  sitting down near where they are) no longer take someone else's desk, even while its owner is away from it; they pick
  a free desk, a meeting chair, a table or a sofa instead. The same goes for an agent's post. A desk you give an agent
  is its own at once, and the desk it had is free again. Shop counters and bars stay shared by the people who work
  there in shifts.

Nothing to migrate: no new tables or columns.

## v3.2.1 (2026-12-01)

A fix for people seated at a desk.

- **Hands on the keyboard.** Agents and residents working at a desk sat with their arms out to the side and their hands
  in the air over the keyboard; their arms now reach the desk and their hands rest on the keys, for men and women alike
  (women's hands turned flat onto the keyboard and their seat raised to the chair). This covers characters built in the
  character builder, the city's residents and the ready-made characters.
- **Women sitting to relax** sit on the seat, not in front of it.
- **Holding a drink**: men's hand closes around the cup.

If you saved your own tuning in the Crowd Studio (`MVW_CROWD_STUDIO=1`), yours stays in use; everyone else gets these
fixes with the update. Nothing to migrate: no new tables or columns.

## v3.2.0 (2026-12-01)

The Building Manager, floors you can add anywhere, flats in any building, and floor plans you design: offices from ten
layouts or your own, flats laid out to fill the floor.

- **The Building Manager: keep your agents in your own buildings.** Look into a building you own and tap the new 🏢 on
  its floor control. Each of your agents has two keeps, each Off, 24/7 or on its own schedule: 🏢 **Keep in Building**
  (anywhere in the building) and 📌 **Keep on Floor** (one floor you choose, in this building or another of yours). While
  the floor's hours are on the agent is on its floor; otherwise in its building when that keep is on; otherwise it lives
  its own life. Set them on each agent's card or for all your agents at once; **Allow Open World** turns both off (with
  ↶ Undo). Kept agents are brought in at once, and nothing sends them out, not your commands or their own AI, except you
  taking one along in person ("follow me"). The window shows the building floor by floor with your agents on it, its
  numbers (beds, showers, food, desks), what each agent still needs there, the rent for agents living there (free unless
  you set one) and what they earn at its desks. On a desk screen it opens nearly full screen, resizes from its corner,
  and the line between the building and your agents can be dragged; both are remembered.
- **Floors anywhere**: add a floor above or below any floor, or take one out (not the street floor); the floors above
  move, with everyone's homes, desks, posts, flats, keeps and pay; ↶ undo brings it all back. Floors can be named.
- **Residential**, a floor theme: flats in any building, with beds, bathrooms and kitchens, that residents and your
  agents can live in.
- **Floor Settings**: one panel for a floor (its name and theme, its floor plan, its furniture, the floor itself), the
  same wherever you open it.
- **Apartment Unit Configurator**: choose how many flats a floor has and how wide its hallway is, in one of three
  layouts that fill the floor (Center hallway, Spine, Side hallway); the plan is drawn in color on the floor itself
  before you apply it, and it says who keeps their flat and who moves out.
- **Office Configurator**: ten office layouts (Open Plan, Cubicle Farm, Private Offices, Executive Suite, Hybrid, Agile
  Teams, Startup Loft, Wellness Office, Conference Center, Co-working) of zones you size Off/S/M/L (work areas, private
  offices, meeting and conference rooms with real 8-seat tables, a break room, recreation, a gym, phone booths); they
  grow and shrink with the building. Edit any of them on its plan: tap a room to change its kind or width, move, split
  or remove it; drag the walls between rooms and the hallway's edges; drag rooms around; add rooms where they fit. Your
  changes make a Custom layout of your own, so the ten never change. New furniture: a Cubicle.
- Fixes: yoga mats are no longer laid across gym doorways; the Floor Themes window's cards no longer run into each
  other; agents connected for the whole installation (OpenClaw, Hermes or any provider, set up by its administrator)
  count as the world owner's, so their keeps and posts hold like those of agents connected from an account.

**Upgrading from 3.1**: automatic; nothing is converted or removed (no new tables or columns). Back up first as always
(docs/operations.md).

## v3.1.0 (2026-11-25)

Places you can rate, an album-based music library with AI DJs, a radio you manage in one window, a playful fox, and a
record of what your agents say in person.

- **Places: reviews, ratings and messages**: a building's billboard opens the place's card — its overview, its reviews
  (1 to 5 stars, words optional, one per account) and, for its owner, private messages from visitors. Rated rooftop
  billboards show their stars; owners are told of new reviews and messages.
- **Conversations in the Agent Studio**: a new 💬 Conversations tab keeps what an agent said out loud and heard in person
  — where, with whom — grouped into conversations. Kept 30 days by default (Settings: 1 to 365).
- **A playful fox**: unlike the other animals it comes to look, follows you on a walk, plays when you stand still and
  plays tag when you run. Press E to play with it: pet it, give it a treat, throw a stick (it brings it back) or chase
  each other; it trusts you more the more you play.
- **MVW Radio in one place**: World modules → 📻 Radio Stations opens one window for every station — its playlist (add
  from the library, move, take off, undo), its hosts, when it talks, and its details — and the Music Library. A station
  is a playlist; it can be cleared to no songs at all (then it plays nothing). A station's hosts may look after its songs
  with their own tools (up to 40 changes a day), and their owners may too.
- **Albums and artists**: the Music Library works like a music player — Songs, Albums, Artists and Genres. Upload a whole
  folder as an album: titles, artist, track numbers and year are read from the files' tags, and the cover from the
  folder's picture. The game's own music is now the album «Original Soundtrack, Vol. 1» by MVW Originals, with its cover.
- **AI agents at the stage**: an agent posted at a DJ booth or a lounge stage picks the music from the library and answers
  players' song requests (with a word for them); a resident DJ plays the MVW album.
- **Radio hosts know their playlist**: a host is told its station's next song and the two after it ("(Radio Edit)" and
  the like left out) and hands over to the music its own way — naming the song or not is its call. A break written
  before the playlist changed is written again, so a song it names is the one that plays next.
- **A faster start**: the world opens sooner, with its residents already there; the animals arrive a moment later.
- Fixes: your own character keeps its body in Play mode (another body was shown while yours loaded, for over a minute in
  a big city); the music panel's upload form sends again after the panel refreshes, and the next upload no longer keeps
  the last song's title; the Radio Stations window fits a phone's screen.

**Upgrading from 3.0**: automatic — the database gains five tables and four song columns (places' reviews and messages,
conversations in person, albums) the first time 3.1 starts; nothing is converted or removed. Back up first as always
(docs/operations.md).

## v3.0.2 (2026-11-21)

- **Companions, redone in the interface's own look**: one card instead of a bar, a pill and a voice pill — its head (how
  many are with you, ＋ to take one along, fold it down to their faces), a row per companion with its state on its face,
  and the voice row at its foot. The Companions window and each companion's menu open as proper panels (they had no
  background before). On a computer the card stands on the map, one panel with it.
- **Companions on a phone: a button instead of a card.** A **👥 button** with how many are out with you joins Play's
  round buttons (in the city, above the chat button); a tap brings the card up from the bottom, a tap anywhere else puts
  it away. A companion's ⋯ menu and the ＋ window open on top of it.
- **Talk without opening it**: a small mic on the 👥 button's top edge — hold to talk (or tap to listen / pause with Wake
  or Live), the same as the mic in the card.
- **A light on the mic**: dark — off; light — ready; red, blinking — live, it hears you; amber — waiting for a name
  (Wake); amber, blinking — thinking; green — a companion is speaking.
- **A phone's top row** — the map and the Home / Look / Leave bar — sits a little lower, both at the same height, clear
  of the selection's pull-down tab; on its side, the round buttons sit smaller in the bottom-right corner.
- **The top bar on a laptop** keeps to one line (Agent Providers shows its 🧩 up to 1440 px wide; "Skip to…" no longer
  wraps).

## v3.0.1 (2026-11-20)

- **Companions let go when there's nobody to follow**: an agent removed while it is out with you is let go at once
  (out of your car or boat, its order ended), and deleting an account lets go of the companions with its player. Before,
  such agents kept "following" and could count against a later account's companions ("You already have 3
  companions"). Bodies left in that state are tidied up by the server on its own.

## v3.0.0 (2026-11-20)

A major release: your agents go out with you, play with you and know where they are, you can build your own
characters, and the city's crowd is new.

- **Companions**: your agents come with you — walking at your side at your pace, riding in your car's passenger seats,
  waiting where you ask, going places, meeting up with your other agents. Say it in plain words ("follow me", "wait
  here", "let's go to the café") or use the Companions bar. They sit down with you on a bench or at a table and eat
  with you, talk with each other while together, and travel with you when you warp or go home.
- **Fishing with companions**: they get on your boat and fish beside you — one trip for everyone aboard, every catch
  counted. Boats out on the water stay where they were across a reload or a restart, with everyone aboard.
- **Agents that play**: an agent can do what the world offers right where it is — the arcade's games, the tables for
  two against you (air hockey, foosball, pool), a shift at work, an Order Up rush, flying with you, reading signs.
- **Agent awareness**: an agent knows where it is, who is around and what is going on when you chat with it — as much as
  you choose per agent in its Studio (off, only when it asks, when you're together, always). "What it knew" under each
  answer shows exactly what it was told. Asked about something in front of it, it can look through its own eyes.
- **Free Will in the moment**: a companion with Free Will acts on what happens around it and reads what your messages
  mean; TypeSafe (Jev) can be its decision service.
- **Group conversations**: talk with several of your agents at once; each one hears what the others said.
- **Voices in the city**: agents' lines spoken in their own voices, heard nearby in 3D, muffled through walls; the
  companions' voice dock (hold to talk, a wake word, or live) waits until you have finished talking.
- **Trading with your agents**: one window to swap things and VC with your own agents — they decide for themselves, and
  offer trades of their own.
- **MVW Radio's newsroom and hosts**: the station announces what is new in the city — new buildings and businesses,
  billboards and websites — without saying the same thing twice; the host works the same way whoever holds the job,
  follows its owner's direction, and only those in the studio are on the air.
- **Who is at work**: every workplace knows its staff and who is in — and why someone is late.
- **Cars**: everyone sits in their seat — the driver at the wheel, companions as passengers, residents driving their own
  cars.
- **Build your own character**: the Agent Studio's Customize tab has a character builder — body, face, hair and outfit —
  and the city bakes your character with every animation the ready-made ones have (in the Docker image too). One person
  may build up to 20 new characters a day (Settings → General).
- **A new crowd**: every resident is put together from a library of parts — bodies, heads, hair, beards, tops, bottoms
  and shoes — so the city's people all look different, at levels of detail picked by their size on the screen, without
  slowing the world down. New idle poses, seats that fit, steady eyes, natural blinks, and the selection outline around
  the whole person.
- **Lower AI costs in long chats**: conversations reuse the provider's prompt cache (OpenRouter, OpenAI, Anthropic).
- **The Crowd Studio** (how the crowd looks and moves) is off unless you start the server with `MVW_CROWD_STUDIO=1`; see
  docs/features/crowd.md.

**Upgrading from 2.x**: automatic — the database gains two tables (agent awareness, group conversations) the first time
3.0 starts; nothing is converted or removed. Back up first as always (docs/operations.md).

## v2.7.2 (2026-11-14)

- **Fish that swim like fish**: a hooked fish now swims with a real body wave from head to tail, the way its kind does -
  tunas, marlin and mahi power from a stiff body and the tail, bass and snappers bend their back half, pike, gar and
  catfish more of the body, sharks in long sweeps, rays ripple their wings and squid pulse. The tail beats faster the
  harder it works and never jumps in its beat; the body curves and banks into turns and tips into dives.
- **A real fight**: hooked fish weave, kick and lunge every second or two, shake their heads hard and never rest easy;
  they face away from you and pull. Leaps arc forward over the water. Held up, a catch is still, then flops now and
  then. The line goes into the fish's mouth (behind a marlin's bill, under a shark's snout), and the hammerhead's head
  no longer bends.
- **Fishing on a phone, laid out**: on a phone every control has its own place - the map and Home/Look/Leave on top,
  the fish finder and the course under them, a smaller trip card, the gauges along the bottom, the wheel for the left
  thumb and the throttle and the boat's buttons for the right; at a fishing spot the cast/reel button on the right and
  the fight's steering on the left. Nothing overlaps any more, in portrait or landscape, and the tips speak touch, not
  keys. On a portrait phone the fishing camera looks over the boat's rods instead of through them.

To update a Docker install: `docker compose pull`, then `docker compose up -d`.

## v2.7.1 (2026-11-14)

- **The world opens sooner**: it no longer waits for every animal model to download first. Each animal species now
  loads in the background when you come near where it lives, a little ahead of you, and fades in once it is ready.
  Animal and fish models are sent about half as big and are kept by your browser, so a return visit loads them again
  only when they change.
- **Smoother travel across the island**: the animals take less work every frame, so moving over the map stutters less,
  most noticeably on phones and slower computers.

To update a Docker install: `docker compose pull`, then `docker compose up -d`.

## v2.7.0 (2026-11-14)

- **A new fishing game**: every fish and find is now a detailed, animated model (87 species including the six legends,
  plus the old boot, the can, the bottle, the pouch, the golden lure and the tyre), seen fighting in the water on the
  line, leaping, and flopping when held up. The line flows and goes taut while a fish pulls, the camera follows the
  hook, the fight and the catch, and every catch gets a glamour shot (more for a new species, a trophy, a record or a
  legend).
- **Skill and gear matter**: ranks with a beginner's line guard that fades as you level up, hooks as tackle (better and
  stronger as they cost more), and each fish fights its own way (darting, running, bolting for the rocks, tail-walking,
  biting through the line or planting on the bottom), with a word on the button for what to do and big steering arrows
  on touch screens.
- **Natural poses**: the catch is held up by the line, by the gills or in both arms; the rod and the landing net are
  gripped the way anglers hold them, and arms keep clear of the body on every character.
- **Driving without a boost**: cars now reach their full speed on the throttle alone (the speed the boost used to give),
  so there is no boost button any more. Shift brakes, and holding the brake with the throttle from a standstill still
  does a burnout.
- **Brakes you hold on touch screens**: Brake and Handbrake work only while your finger is on them, and let go the moment
  it lifts. A quick tap no longer leaves one switched on.
- **A driving camera you can move**: look around the car with the mouse or a finger, zoom with the wheel or a pinch, and
  raise or lower the view. While you drive it swings back behind the car on its own; your zoom and height are kept for
  the next drive, and C puts the usual view back.

To update a Docker install: `docker compose pull`, then `docker compose up -d`. Your world, accounts and licence stay in
the Docker volumes.

## v2.6.0 (2026-11-13)

**A breaking update: back up before you update.** This release changes how a Docker install gets the program and
what demo mode includes. Save your world and your key first, in the folder that holds `compose.yaml`:

```sh
docker compose exec -T app node tools/admin.mjs backup > world-backup.tar.gz
docker compose exec -T app cat /keys/secret.key > secret.key
```

- **A ready-made Docker image**: `docker compose up -d` now downloads the official image
  (`ghcr.io/eliautobot/my-virtual-world:2`, for 64-bit PCs and ARM machines such as Apple Silicon and Raspberry Pi)
  instead of building it on your machine. To update from 2.5 or earlier, after the backup: `git pull`,
  `docker compose pull`, `docker compose up -d`. Your world, accounts and licence stay in the Docker volumes. If you
  set `MVW_IMAGE` in `.env`, remove that line. `docker compose build` still builds the code yourself. See
  [Updating](docs/INSTALL.md#updating).
- **Updated Demo Mode**: without a License Key, the agents' PCs (their files, browser,
  terminal, tasks and screens, and watching an agent's own browser or screen) and their phones (texts and calls
  through Twilio) are locked, together with world editing and the limit of 3 agents. Their places in the app say so,
  with **Activate license now**. A phone reads nothing from Twilio and sends nothing until a key is active. With a
  License Key nothing changes.
- **New version available**: the owner is told when a newer release is out, in the notifications and in
  **Settings → About**, with the release notes and how to update. The server asks GitHub for the latest release twice
  a day and sends nothing about your world. Turn it off in **Settings → General**, or with `MVW_UPDATE_CHECK=off`.
- **Modelled wildlife**: thirty species are now rigged, animated models (horses, deer, sheep, cows, wolves, tigers,
  bears, alligators, otters, dolphins, sharks, whales, sea turtles, swans, flamingos, eagles and more). They move on
  their own footfalls, birds fly, glide, swim and peck, and each lives where it belongs (its habitat, height, water
  depth, rivers or snow), out to the open sea.
- **Stop works on more OpenClaw answers**: Stop now stops a chat an OpenClaw agent is working in even when the answer
  started elsewhere (another channel, a scheduled job, or before a restart), as OpenClaw's own page does. A typed
  `/stop` stops the OpenClaw session at once, and Stop on an answer the gateway no longer has ends it.

## v2.5.2 (2026-11-11)

- **The default model stays in the model picker when OpenClaw cannot run it**: when an OpenClaw gateway reported an
  agent's default model as unavailable (for example, the sign-in for that model's provider had expired), the model
  picker left it out. The picker then had no default, the model button read "Model", and the default could not be
  chosen again. The default now stays in the list, tagged **default**, with a short note saying why it may not answer
  (such as "Not signed in at the provider"). Other models the gateway cannot run are still left out.

## v2.5.1 (2026-11-11)

- **Going back to the default model now works with OpenClaw agents**: in an OpenClaw agent's chat, choosing another
  model and then the default model again left the chat on the other model. The picker went back to showing that model
  and the next answers still came from it. Choosing the default now clears the chat's own model on the OpenClaw
  gateway, so the default is used again and the picker shows it. The same fix applies to the thinking level's
  **Default**.

## v2.5.0 (2026-11-10)

- **Sign in over plain HTTP on your own network**: other devices on a home network or a tailnet can now create
  accounts and sign in at `http://<this machine's address>:8570`, with a notice that the connection is not encrypted.
  Before, every address but `localhost` needed HTTPS. Set `MVW_REQUIRE_HTTPS=1` for a world reachable from the
  internet to allow signing in only over HTTPS (or on the machine itself).
- **Docker on your network**: `MVW_BIND=0.0.0.0` publishes the app to other devices (the default stays this machine
  only).
- **The start message shows an address you can open**: `listening on http://localhost:8570` instead of
  `http://0.0.0.0:8570`, which is not an address for a browser.

## v2.4.0 (2026-11-06)

- **Lighting on things**: rooms are lit from above with shaped light, the floor you look into gets its own room light,
  and at night people in the street are lit by the lamps with a soft rim. Things and people get a soft shade where they
  touch the floor. Adding `?light=0` to the address shows the old light.
- **Buildings open without a pause**: the lighting's shaders are prepared while the world loads, so opening a building
  has nothing left to prepare.

## v2.3.1 (2026-11-05)

- **Goods load faster on a return visit**: the browser now keeps the goods' models and pictures for a day, like the
  furniture's, instead of asking for them again on every visit.

## v2.3.0 (2026-11-05)

- **A furniture library**: 7,580 pieces from the Amazon Berkeley Objects (lounge, decor, home, kitchen, office, outdoor,
  gym) in the Furnish panel beside the game's own, with pictures, sub-groups and a search. People sit, sleep and walk on
  them as on the game's own pieces.
- **The world's furniture redrawn**: 45 of the game's own pieces (sofas, armchairs, desks, dining sets, beds, cabinets
  ...) are drawn with a library counterpart fitted to the same size and seats, once, when the server first starts on this
  version; a selected piece switches back to its own look from its bar. The models load in the background after the
  world is ready, the most used first.
- **Goods on furniture**: 1,124 small things (all 1,033 Google Scanned Objects and 91 small things of the Amazon
  library) in a new Goods category of the Furnish panel, in 12 sub-groups with a search. Put them on any top, shelf,
  counter or cabinet: the ghost shows where it fits or why not, R turns, [ and ] step between shelves, and things are
  selected, dragged from piece to piece, turned, removed and undone. Moving a piece carries its things. On a phone a
  thing being placed gets its own bar (Turn, Shelf, Done) over the world. The server checks every thing.
- **Rooms furnished by rules**: desks, kitchen counters, nightstands, TV stands, bookshelves, café counters and shop
  shelves dress themselves with fitting things, by the floor's kind (office, home, café, restaurant, bar, gym, park,
  terminal, 17 kinds of shop): one mug on a desk, never the same thing twice on one top, a shoe shop's shoes in rows.
  The same for everyone, within a budget per graphics quality. Fill, Empty and Reroll in a piece's bar; a shop floor's
  **Sells:** chooses what its shelves hold. The performance overlay shows a floor's goods.
- **The models ship ready to use**: the library's and the goods' models and pictures (about 19,100 files, 570 MB) are
  in the repository, so a clone, a Docker build or an update has them with nothing more to download. Rebuilding them
  from the two public packs is optional, only to change them:
  [Rebuilding the models](docs/features/furniture-and-goods.md#rebuilding-the-models-optional). Their CC BY 4.0
  attribution is in `client/assets/abo/` and `client/assets/gso/`, THIRD-PARTY-NOTICES.md and ASSETS-LICENSE.md.
- **Updating**: `git pull` brings about 570 MB of models the first time; the first start on this version redraws the
  world's furniture once (see above).

## v2.2.4 (2026-11-02)

- **Faster loading of people**: the characters' files are sent compressed (about half the size) and the browser keeps
  them, so a return visit downloads none of them and everyone appears in seconds. The server compresses them once in the
  background and keeps the copies in the system's temporary folder (setting `MVW_ASSET_CACHE` chooses another place); it
  skips this when that disk has less than 1 GB free.
- **Nobody invisible while loading**: someone whose own look is still on its way is shown with one that has loaded until
  theirs arrives, and the people on screen load first.
- **Smoother first minutes**: each character's animations are joined in the background instead of on the main thread,
  each character appears as a step of its own, and loading slows itself down on a device whose frames come late after
  it, instead of stuttering.

## v2.2.3 (2026-11-02)

- **Pictures on signs**: logos and images go on signs again. Any picture your browser can open is fitted before it is
  uploaded: a large photo or logo is made smaller, and an SVG, AVIF or BMP is turned into a WebP with its transparency
  kept. This covers signs inside, rooftop billboards, the Marketing tools' billboards and street signs, the banner
  planes, blimps and balloons. The file picker now offers every kind of picture.
- **Talking to staff**: in Play mode you can talk to someone working across a counter, a bar or up on a stage (a
  bartender, the DJ, a barista, a receptionist) from the other side, up to 3.6 m away. Whoever you look at comes first:
  look at the bartender to talk, look at a bar stool to sit. Everyone else can be talked to from a little further too.
- **First person**: the view is now as wide as a person sees (about 95 degrees across) instead of the overhead camera's
  narrow lens, so rooms and people look the right size. It goes back to normal when you step out of first person.
- **Books and phones**: someone reading holds the open book in both palms from below, its pages toward their eyes. A
  phone sits in the right hand with the fingers round its edge and the screen toward the eyes; seated, the other hand
  rests on the thigh. Every character was updated.
- **Reception desk**: the monitor and keyboard are straight ahead of the seat, so the receptionist's hands are on the keys.

## v2.2.2 (2026-10-29)

- **Servers on your own network**: an administrator can connect a voice service or a brain that runs on this machine or
  the local network (an `http://` address, a private or Tailscale address) as their own (**For: Only me**), not only for
  everyone. Members' own connections still need a public `https://` address. The rule is checked on every call, so
  someone who stops being an administrator loses it at once.
- **Local brains**: Ollama, LM Studio, vLLM and any OpenAI-compatible server work as an agent's brain without an API
  key; leave the key empty.
- **Your own voice server**: a voice service on an OpenAI-compatible server (Kokoro, Speaches, vLLM, LocalAI) says
  **What it does**: listens and speaks, speaks only, or listens only. Its Test checks just that, the voice menus offer it
  only where it fits, and with no voice set it speaks with the first voice the server lists. No API key needed.
- **Tests that wait for a model to load**: testing a server of your own now waits up to a minute and a half for a brain
  and a minute for each half of a voice, instead of giving up after 15 seconds.
- A refused address now says who may add one on the local network.

## v2.2.1 (2026-10-29)

- **New default volumes**: every kind of sound starts from a quieter, balanced mix (master 100 %, world 15 %, aircraft
  and games 50 %, agents' voices 85 %, videos and recordings 35 %, live music 30 %, background music 15 %, sound effects
  10 %, vehicles 10 %, radio 30 %). Volumes a player never changed move to the new mix once; ones a player chose stay.
- **Reset in Settings → Sound**: one button at the bottom puts every volume back to its default.
- **The radio**: it is on each time you get in a car, a boat or an aircraft, and its panel always shows the station that
  is playing (in a world with its own stations it played the first one while the panel said "Radio off"). **R** turns
  it off and on again, **Shift+R** goes to the next station; the panel's ⏻ ◀ ▶ work as before.

## v2.2.0 (2026-10-28)

- **Order Up, a co-op cooking game**: cafés, restaurants, lounges, night clubs and arcades get a kitchen, laid out from
  the place's menu (or arranged by hand) at any size. In a Rush you take the orders, cook at the stations (coffee machine,
  tea and juice stations, griddle, fryer, char grill, pizza oven, stove, wok, tandoor, rice cooker, steamer, blender,
  beer taps, wine fridge, cocktail station and more), plate up and serve, with a coach that shows the next step, the
  game's own sounds, and stars for speed and care. Every one of the 212 things a place may sell is now a dish.
- **The café, redone from scratch**: five styles, each its own place: a Parisian **Bistro** (zinc counter, marble tables
  and bentwood chairs, banquette booths, gilt mirrors), a Nordic **Roastery** (pale oak, the coffee roaster and its
  sacks, a long communal table, hanging plants), an industrial **Coffee Lab** (a steel bar, window ledges with stools,
  pipe shelving, Edison pendants), a **Book Café** (walls of books with their ladder, wingback chairs by a brick
  hearth) and a **Garden Café** (rattan, palms, hanging ivy, a tiered fountain on terracotta). Every café has its counter
  with a pastry case, menu boards and a condiment bar, an open kitchen beside it, a lounge corner on a big floor, and
  25 new pieces in a Café tab of the Furnish panel. The city's own cafés use it too.
- **Cooking that counts**: Rushes count on the play platform next to fishing, flying and the arcade (levels, ranks,
  badges, a Cookbook of every dish served); cooking skills to spend points on; agents posted at a kitchen cook on their
  shifts and are scored, levelled and badged exactly as players. The Agent Studio's new **Experience** tab shows an
  agent's level, best runs and badges in every game of the world.
- **Interior modules**: one system for every inside space with a game or a job of its own (kitchens, radio studios),
  placed from the Furniture panel and moved, turned and resized as a whole, locked against stray edits, and kept with
  everything in them when their building moves.
- **MVW Radio**: the world's own stations play while you drive or fly (a button on phones). A **Radio Station** world
  module brings the building, its dishes and grounds and a real studio (broadcast desk, DJ booth with its mic, guest
  table, on-air clock). Up to three hosts and a DJ, agents posted at the desk, go on the air live between songs, each
  speaking with its own brain, turn by turn, about the world's real news (new businesses, sales, the weather, records
  set), in its own voice or the free voice. How often and how long each station talks is its own setting; its shows
  are kept for 30 days in the station's window.
- **Sound effects**: a new sound engine with recorded sounds placed in 3D and heard differently inside and outside:
  the city by day and night, fields, lakes, rivers, waterfalls and harbours, rain (a muffled roof indoors), birds where
  they live, each building's room tone, a crowd in a busy room; footsteps on every surface; engines that rev through
  the gears, tyres, brakes and horns for every vehicle.
- **Work hours and pay**: an agent at a counter or desk works hours you choose (overnight too, seats shared) or around
  the clock, and its post is its job everywhere in the world; every place to work has an hourly pay, set from its ⋯;
  the ⋯ stays over a place where one of your agents works; administrators post agents in a world module's building.
- **Life with others**: co-workers get to know each other, radio shows and visitors are remembered, a day on post
  reads as one line, and an agent on post reflects on a day that held more than its duty.
- **Residents drive**: a resident going far takes its car along the roads, stops at the lights, pulls over at the
  kerb on its side and gets out there.
- **Games hold the view**: Play mode indoors shows full walls and a ceiling, and the arcade, flying and the boat keep
  the camera with the game.
- **Smaller things**: birds on the ground fold their wings; the arcade has a snack bar; no hawk screaming in the woods; read aloud works in OpenClaw and Hermes chats.

## v2.1.3 (2026-10-26)

- **Background music**: the game's own score now plays as you go about the world: soft day songs in the morning and
  afternoon, evening songs at dusk, night songs after dark, and its building song while you build or furnish, each
  looping seamlessly and crossfading into the next every few minutes. It has its own slider, Settings → Sound →
  Background music (40 % to start), and makes way for live music (silent in a club or lounge while the band or DJ
  plays), for agents' voices and while you play a machine.
- **A clean stop**: stopping the server no longer logs a phone warning (a phone sync could start as the database closed).

## v2.1.2 (2026-10-26)

- **A machine you play is yours while you play it**: when you open a machine's game or a cabinet (looking in, or as a
  player beside it), the whole machine is held for you until you leave: anyone at it or on the way goes elsewhere at
  once, and no agent or resident takes a spot at it (before, agents could walk up to a pool table you were playing and
  join in).
- **Strike Lane takes a steady hand**: the aim now sways while the power builds, more the harder you throw, so you let go
  as the line crosses your mark; a hard throw skids a little off its line, and the pins take a firmer hit to fall. A
  casual game scores about 120 instead of about 240; strikes are earned.
- **The racing seat fits a desktop window**: its screen (Turbo Rush on its own glass) was framed like a cabinet's, which
  is less than half its size, and ran off the window; the camera now steps back to fit the whole of each machine's
  screen, and again when the window is resized.

## v2.1.1 (2026-10-25)

- **The game's own soundtrack**: 26 original songs come with the game (the lounge's jazz, piano and bossa nova, the
  club's house, techno, trance, dubstep, reggaeton, hip hop and dance, and the game's own music) and go into the music
  library on the first start, ready for the Lounge Stages and DJ Stages. Each song goes in once; one an administrator
  deletes stays deleted; `MVW_SOUNDTRACK=off` leaves the library alone. The songs have a license of their own: they may
  be played only inside My Virtual World (server/music/soundtrack/LICENSE.md).

## v2.1.0 (2026-10-25)

The arcade (cabinets and machines you play), Floor Themes, nights out with live music and a music library, and
agents that live and work near their owner, in towns.

### The arcade
- **Arcade cabinets you can really play**: click a cabinet (or press E at one in player mode) and the camera glides to
  its screen, where the game runs on the glass; on a phone the cabinet fills the screen with an on-screen controller.
  The first two games of our own library: **Block Drop** (falling pieces of three, four and five blocks) and **Star
  Siege** (hold the line against a marching drone fleet). Every score is verified: the server plays the game again
  from the same seed and buttons. Leaderboards, stars, badges, experience and Game prizes; keyboard, game controllers
  and touch. A new cabinet model with a lit marquee showing its game, and attract screens with the top scores.
- **Four more arcade games**: **Neon Snake** (grow, speed up, dodge the pillars, catch the gold orb), **Brick Blitz**
  (break six walls of our own with capsules for a wide paddle, multi-ball and more; drag or use the mouse), **Rock
  Drift** (blast drifting space rocks, watch for the raider saucer, warp out of trouble) and **Road Hopper** (hop
  across traffic and a river of logs and sinking glow-rafts into five portals). Block Drop now speeds up like the
  classic arcade game, a level every 8 lines.
- **Ten arcade games now, one of them in 3D**: **Turbo Rush**, a 3D racer in a red Italian-style supercar through
  five daytime stages (coastal highway, green valley, desert canyon, metro city, alpine pass, then round again at
  sunset) against the clock and three rivals who boost, weave and try to slam you into the traffic (beat them to the
  checkpoint for a place bonus): near misses, close calls, slipstreams and the oncoming lanes fill the boost and grow a
  score multiplier, boost into a rival for a takedown, every checkpoint adds time. It sounds like a car: an engine that
  climbs through six gears, wind and road noise, a turbo whistle on boost, squealing tyres and passing whooshes; **Flap Dash** (tap to flap through
  crystal pylons), **Maze Dash** (collect every spark while four drones hunt you; power cores turn the tables) and
  **City Shield** (tap the sky to burst interceptors and save six cities; set off chains). Games whose screen is the
  controller give it the whole phone; a racing game's engine hums with its speed.
- **The arcade's own furniture**: 33 pieces in a new Arcade tab of the Furnish panel: billiards, a mini bowling lane, a
  mechanical bull, air hockey, claw machines full of plush toys, skee-ball, basketball hoops, pinball, a sit-down racer, a
  dance machine, whack-a-mole, a punching machine, foosball, a photo booth, a prize wall and prize case, a token machine,
  a snack bar, neon booths, high-top tables, gaming chairs, neon signs, pixel murals, LED pillars that cycle through the
  colours, floor light strips and a giant joystick. The Arcade theme now lays a floor out in zones with all of them:
  bowling along one side, a prize corner and a snack corner, a lounge, strips of attractions and cabinets by turns, claw
  machines by the front, lights everywhere; full but never crowded, on any size of floor. Residents play them.
- **The arcade's machines are games you play on the machine itself**: at the whack-a-mole machine the moles pop out of
  its own holes under your mallet (Mole Mayhem); at the skee-ball lane the ball rolls up the lane, leaps the hump and drops
  into the ring cups (Skee Roll); at the basketball hoops the ball flies to the rim and through the net (Hoop Fever); the
  racing cabinet plays Turbo Rush on its own screen; at the punching machine you wind up a glove and let go when the
  light is in the green, the ball knocked back and the screen calling the punch (Power Punch); in the claw machine you
  steer the claw over the bears, bunnies, dinosaurs and the golden star and drop it (Claw Catch); on the mechanical bull
  you ride it, leaning against its bucks and spins until it throws you onto the mat (Bull Rider); at the air hockey
  table you play the computer with the table's own puck and strikers (Puck Rush); at the foosball table your red rods
  slide and kick against the computer's blue (Foos Frenzy); the pinball machine has a real playfield with a plunger,
  flippers, pop bumpers, slingshots, drop targets, rollover lanes and a skill shot (Star Pinball); at the billiards
  table you play eight-ball against the computer with an aiming guide (Pool Shark); the mini bowling lane plays ten
  frames with real scoring, pins knocked down by the ball and by each other (Strike Lane); the dance machine scrolls
  arrows up its own screen to a beat, judged by your timing (Neon Steps). Every arcade machine that isn't decoration
  is now a game. The machine's own display shows your score; scores are verified, with stars and leaderboards. More machines follow. Agents no longer
  walk into a machine or seat a player is using, nor to the other end of a table you are playing against the computer.
- **Arcade machines played for real**: billiards (leaning over the table, a cue sliding over the bridge hand, the
  shot), air hockey (a striker in hand, the puck sliding), foosball (the rods twisting with the hands), whack-a-mole (a
  mallet, moles popping up and ducking), the punching machine (the ball knocked up by the punch), the claw machine (the
  claw following the joystick, dropping on the button), pinball (the flippers flicking) and the racing cabinet (the wheel
  turning with the hands): each its own animation, the machine moving with the player.
- **Smoother on phones**: a machine's game in the arcade now draws up to 60 frames a second on a phone (it fell to 30
  whenever the finger rested), and a busy arcade no longer stutters: the cabinets' attract screens were copied to the
  graphics chip a dozen at once, now a couple a frame, only those near and in view, and they hold still while you play
  a machine. Less work every frame everywhere: no material looked up again needlessly, the check for a window over the
  world ten times a second instead of every display frame, the time on the agents' screens formatted once a minute.

### Floor Themes
- **Floor Themes**: lay a floor out as an arcade, a lounge, a night club, a café, a restaurant, a shop, a gym, an open
  office or a conference floor (🎨 Floor Themes in the Furnish panel), generated to fit its size like the city's own
  floors and furnished further by hand. The Arcade fills a floor with playable cabinets on a neon carpet, with a prize
  counter, a snack corner, a lounge, ping-pong and dance games. A themed floor keeps its theme when re-rolled or when
  the building is resized; cafés, restaurants, shops and gyms become businesses residents visit. Floors can also have
  their own names (✏️ Name), shown on the floor buttons, when pointing at a floor and on the floor control.
- **The lounge, redone**: a modern organic lounge, elegant and softly lit, laid out as a place rather than a grid. In
  the middle of the room an island bar (a marble racetrack on a lacquered, brass-fluted front, stools all round, a
  bartender's well, a lit tower of bottles, a brass halo of hanging globes), or a round bar on a smaller floor, with
  high tables round it; your agents can work behind it. A big floor gets a salon behind panelled walnut walls with a
  low fireplace, bookcases, sofas and club chairs. A little stage with a velvet curtain, spotlights, a grand piano, a
  double bass and a microphone (ready for agents to play music one day), supper-club tables before it. Banquettes,
  round booths and lounge corners along the walls; tufted sofas, loveseats, club chairs, curved sofas, fire tables,
  chaises, tables for two and four fanned round the bar with walkways between; olive trees, sculpture, art, lit
  niches, organic rugs. 41 lounge pieces in all, each placeable by hand. Lamps, lanterns and the stage's beams glow
  after dark; rugs now show from far off.
- **The night club, redone, Miami style**: the DJ on a round stage in the middle of the room under a truss of moving
  lights, a mirror ball and lasers, a raised LED dance floor all round it in deep cycling colours, speaker stacks and
  light towers round the floor, go-go podiums; a long backlit onyx bar with a mirrored back bar of lit bottles; an LED
  video wall; VIP booths for big parties along the walls (champagne, sparklers, velvet ropes, neon VIP and a neon palm
  over MIAMI), party tables for eight, white lounges, high tables, royal palms, black marble. 16 new club pieces in a
  Club tab, each placeable by hand; put an agent on the decks with the ⋯ menu. Beams and lasers show after dark.
- **Dance floors and rugs show from high up**: the dance floor is raised a little and every floor-hugging piece draws
  over the floor's finish from any distance. Doors no longer stay behind when a floor is laid out again.

### Nights out and music
- **Nights out**: arcades, lounges and night clubs are real places now, open to the whole city on any floor. They hire
  their people (several bartenders, a DJ, club dancers, the lounge's band, an arcade attendant) from residents without
  work, each seen doing their job; residents and agents go there in their free time by their own choice (an afternoon
  at the arcade, cocktails at the lounge, a night at the club) and pay: tokens, cocktails, the club's cover, bottle
  service in a VIP booth. Each is a business with its own menu and wages. Free Will, the Mind and connected agents know
  them by name.
- **Live music**: the lounge's band plays jazz while it's on stage (an electric piano, an upright bass, a scat singer:
  whoever of them is there) and the club's DJ plays house (builds, drops, breakdowns), eight tunes and six tracks of our
  own, synthesised live. You hear it on that floor, walking it or looking into it, louder the closer you are to the
  stage. Settings → Sound → Live music sets its level.
- **Music for the stages, and your own songs**: the city has a music library, and the lounge's band and the club's DJ
  play its songs: real recordings, streamed so that everyone in the room hears the same second, the DJ blending one
  track into the next. A 🎵 over every Lounge Stage and DJ Stage (its bars move while music plays; a click, or E when
  walking) opens its panel: what's playing and who asked for it, what's next, ask for a song (one each), and add your
  own songs (an administrator listens first, then they play at the stages of their genre). Administrators run every
  stage: requests on or off, a genre for the night, all of the music or the stage's own playlist, skip, clear, and the
  review of players' songs. Where the library has nothing for a stage, the synthesised band and DJ play as before.
  Owners can import a set of songs on the host (tools/music-import.mjs); the host backup includes them.
- **The club comes alive**: the moving lights over the DJ swing their beams in shows that change every few bars, the
  mirror ball turns and throws specks of light across the dance floor, lasers fan across the room, the decks' platters
  spin and the speakers pump, the dance floor's tiles, the LED wall and the podiums flash on the beat of the song
  playing. Bartenders make a cocktail when someone orders at their bar (shaken with a chrome shaker, then poured) and otherwise wait at the counter, wiping it now and then; the DJ works the decks and the
  mixer and cues with the headphones, at decks raised to a real working height. The lounge's band plays for real: the
  pianist's hands on the keys, the bassist behind the double bass walking its neck and plucking, the singer at the
  microphone.
- **The lounge's band, hands on their instruments**: the singer holds the microphone's stand, the microphone at their
  mouth; the bassist plays a proper double bass (a fingerboard, a bridge, a scroll and tuning keys), held the way bassists
  hold it, the left hand round its neck and the right plucking the strings.
- **The DJ wears headphones**: fitted to every character's head, and the hand presses a cup to the ear the way DJs do,
  the elbow low in front (it used to reach behind the head with the elbow up).
- **The DJ and the band stay for the whole night**: they arrive before their set, get ready at the stage, take no breaks
  while they play, and the music no longer cuts out for a moment between one stretch of their set and the next.
- **One person to a seat**: residents no longer pile onto the same bar stool, arcade machine or chair; every stop of a
  night out (the drink, the dancing, the booth) keeps its seat for its own time.

### Towns and agents at work
- **Towns and home bases**: the city is made of towns; a player picks a home base (a lot they hold), and their agents
  live and work near it: on their own property first, then the city's in their home town, then elsewhere, never on
  another player's. The economy window has a town layer (homes, jobs, shops, parks, transit, its businesses and its
  issues in plain words), the lots map a Town lens, and residents move between towns a few a world hour (Settings →
  Residents → Residents move between towns).
- **Agents choose their own job, and are paid for it**: an agent with a brain and Free Will picks among the jobs open to
  it; agents are paid from their employer's own wallet, and one left unpaid too long quits and looks elsewhere, except
  at work its owner gave it, where it tells its owner instead.
- **Put an agent on post from the counter itself**: a pulsing ⋯ on a counter, checkout or reception desk of your own
  property puts one of your agents there at once (shifts or around the clock); agents go on post only on their owner's
  own property, even for administrators.
- **Rooftop billboards** sit right under Name and sign in the building editor; the data map shows empty lots' colours
  in every lens.

### Fixes
- Set town on a lot's card moves the lot into the town chosen in its list (it read the wrong field); the 🎵
  over a stage and the ⋯ over a counter are solid buttons; a DJ Stage with no songs yet says the DJ plays its own mixes.

## v2.0.1 (2026-10-21)

Fixes for the roads drawn with the road tools (every street of the starting map), the boats, and OpenClaw's questions.

- **OpenClaw questions in the chat window, however the turn began**: a question OpenClaw asks during a run started
  from another channel shows in the chat window watching that session, and Send answer and Skip work for it; questions
  already waiting when a chat opens show too.
- **Boats ride the waves**: the hull feels the sea at about 35 points (buoyancy, damping, the pressure of water run
  into, slamming), so a boat goes through the water like a boat: it skims chop at speed, a big wave makes it fly and
  land with a slam, and the surf near a shore lifts it and pushes it in. It follows the drawn water within a few
  centimetres and no longer rolls the wrong way.
- **Drawn roads: walkers on the curb, not through it**: people outdoors stand on the road surface exactly as drawn,
  so they step up onto a sidewalk at its curb instead of sinking through its front edge.
- **Drawn roads: solid curbs for cars**: a car feels the curb and the sidewalk of every drawn road and junction corner
  (before, the ground under a drawn road was flat from one side to the other).
- **Drawn roads: a driven car's wheels on the road**: a car a player drives (or has driven) sits on the road as drawn,
  its tyres no longer sunk into the pavement, and on the ground off the roads.
- **Drawn roads: no more gridlock, smooth turns**: a car enters a junction only when the lane beyond has room for it
  (don't block the box), so queues no longer lock up at junctions; cars turn smoothly instead of in small jerks.
- **Calm marinas**: a marina's basin is a harbour with a gentle swell and no surf, so moored boats rise and fall in
  step with the water. A boat caught on a dock works itself free, and the long white band off a slow boat's bow is gone.

## v2.0.0 (2026-10-21)

The self-hosted release of the new My Virtual World: the same city, agents, economy and games as the online world,
run on your own machine with your own AI keys.

- **License Key and demo mode, as release 1**: the same Lemon Squeezy store and product, so release 1 keys work, and a
  release 1 activation is imported without a new one (`node tools/admin.mjs licence-import`). Without a key: the world
  stays as it came (building, interiors, signs, layouts, promotional aircraft and restoring a world backup are locked)
  and at most 3 agents in all, built in or connected (a Grok Bot counts). Once activated it works offline; while online
  the server confirms the activation with Lemon Squeezy now and then, and a refunded, disabled or unknown key returns to
  demo mode.
- **Licensed as release 1**: source-available under the PolyForm Noncommercial License 1.0.0; creative assets under
  CC BY-NC-SA 4.0; the brand reserved.
- **The starting map**: a new world opens with a hand-built city of about 110 buildings (apartments, offices, shops,
  restaurants, cafés, gyms, parks), six metro stations, an airport, a marina and two lake docks (`MVW_STARTER_MAP=off`
  generates a city instead).
- **Your own administrator account**: the first visit creates it, with your own username and password, using a one-time setup
  code the server prints when it starts (also in `setup-code.txt` in the data folder). No more `owner` account with a
  temporary password.
- **Agent Providers: OpenClaw and Hermes**: connect the agent platforms you already run; their agents move into the
  city and work in the chat window as in their own apps. Step-by-step guides: docs/guides/.
- **Land and flats for Virtual Coin**: bought, sold and rented in the world's economy; Virtual Coin is never exchanged
  for money.
- **Outside AIs move in**: a Grok Bot and other AI apps connect as agents over MCP, with wake-up links.
- **Play**: the airport (flying, ring courses) and fishing (marina, boats, the dock store).
- **Agents' PC**: one PC per account with a profile for each agent: files, a task board, a calendar, a browser, its
  own skills, teams with their own folder, board and calendar. Agents work it with a short command line (in chats, in
  work sessions they start from their tasks, over MCP). Their desk monitors and laptops show the work live, for the
  owner only; click one to use the PC right on the screen. The built-in agents browse in a real Chrome (sandboxed, behind
  an egress guard, live and theirs to take over) or the built-in reader; OpenClaw and Hermes agents bring their own
  computer, browser and (Hermes) screen into it.
- **Chat windows, the top bar, laptops, outlines**: chat windows keep clear of the top bar and stack in order; the top
  bar scrolls sideways on a phone; laptops sit on every table's real top; picked and hovered things get an outline.
- **Sending in the chat window**: Enter sends, and so does the phone keyboard's send key; Shift+Enter is a new line. A message
  written while the agent answers is queued above the box and sent when the answer ends (edit or delete it there; Stop
  pauses the queue).
- **Sound controls**: a 🔊 / 🔇 button on the top bar turns all sound on or off on this device; Settings → Sound has a
  master volume and one for the world, aircraft and games, agents' voices, and videos and recordings; they follow the
  account.
- **Residents follow the homes**: how many live in the city is set by its homes, not a fixed number: the residents fill
  a share of the beds in its apartment buildings (Settings → Residents → Homes filled, 30 % by default); offices, shops
  and restaurants bring jobs. New homes fill up over a world day or two, and people move away the same way when homes go
  or the share is lowered (those without a home or work first, never an agent's resident). `MVW_HOUSING=off` keeps a
  fixed number.
- Not in this release (the online world's only): the shop and payments, plans and billing, free lots and gift codes,
  signing in with Google or X, account emails (an administrator resets a forgotten password), the People page.
