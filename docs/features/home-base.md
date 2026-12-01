# The Building Manager — keep your agents in your own buildings (once "Home Base")

(2026-12-01, the product owner: "the home base ... I think building manager works better" — users may hold many
buildings, and keeping agents in one is not always their home. The code keeps its first name: `server/home-base/`,
`shared/home-base.js`, `client/js/ui/home-base.js`, `/api/home-base/…`.)

The product owner (2026-11-30): users want My Virtual World to work for real work, but agents "get to leave whenever,
and it's kind of hard to monitor and control and see what agents are actually working on". Home Base gives "the user
... control whether or not the agents get to leave their office space", like My Virtual Office but in a whole building.
It is "a rule, not a system prompt ... more controllable and more predictable". It is not a prison: "they still have
the free will to use the building, talk to anybody in the building". It is also a light game, kept simple: "easy and
fun, but not overwhelming ... it shouldn't hurt the agent's actual progress".

## What owners see

- **The 🏢 on the floor control.** Looking into a building you own (a lot your account holds), the floor control shows a
  🏢 under the floor number. Nobody else sees it on your building, and you see it on no one else's. It is not shown on
  the city's buildings, even to administrators.
- **The Building Manager** (tap the 🏢) applies to that building only. On a desk screen it fills most of the screen and
  can be sized by hand (below); on a phone it is full screen:
  - **The head**: the building, the way to play (**Easy**; **Medium** and **Hard** *coming soon*), and a **dashboard** of
    its numbers: agents kept here, inside now, floors, free beds, showers, food, free desks, and the rent.
  - **Agents & floors**: **the building drawn floor by floor**, top first. Each floor shows its number, its name (named in
    its ⚙ Settings, e.g. "IT floor" or "Restaurant"; optional), what it is (flats and free beds, desks free, a venue, the way
    in) and your agents on it (📌 kept on it, 🛏️ lives there, 💻 works there; a green ring is there now). Beside it,
    **your agents** are shown as cards (only your own): their two keeps (below), what each is doing, a need gone red,
    where it lives and works, and what it still needs here (a bed, a shower, food, a desk). **Tap an agent** (or drag it
    onto a floor), then a floor: **📌 Keep on this floor**, **Desk here** (a free desk there) or **Live here** (a flat
    there with a free bed). You can also filter the cards to All, Kept here or Not kept.
  - **Keeping them: three layers** (2026-12-01, the product owner: "1.) normal world (openworld), 2.) keep in building
    ... 3.) keep in floor (keeps the agent on the floor for either 24/7 or schedule, and if turned off or off schedule it
    falls back to layer 2 (keep in building) if it is active, or layer 1 (openworld) if keep in building isn't active
    ... both layers need to be options for each individual agent"; "a floor can be on a different building"; "if both
    layers are on at the same time, the floor wins since it's the more specific one"):
    - **🏢 Building** — **Keep in Building**: Off, **24/7** or **Schedule** (the same hours chooser as work hours). On, the
      agent stays in this building (any floor) at those times.
    - **📌 Floor** — **Keep on Floor**: a floor (Off, or one of this building's), **24/7** or **Schedule**. On, it stays
      on that floor at those times. It needs no Keep in Building, and its floor may be in another of your buildings
      than its building keep's (a card shows "Cobalt Center, floor 3" for one elsewhere).
    - At any moment: on its floor while the floor's hours are on; else in its building while the building's are; else
      its own life in the open world. So "building 24/7, floor 9–5" is on its floor 9 to 5 and anywhere in the building
      the rest; "floor 9–5" alone is on its floor 9 to 5 and free the rest.
    - **Each agent's card** has both rows: tap Off / 24/7 / Schedule (Schedule opens the hours chooser in the card; the
      🕒 hours line, ✎, changes them), choose its floor (or Off) in its select. Each change is made at once.
    - **All your agents at once** (folded under the cards' heading, open when you left it open): **🏢 Keep All in
      Building** (24/7 or a schedule), **📌 Keep All on Floor** (a floor chosen, 24/7 or a schedule) and **🌍 Allow All
      Open World**.
    - **🌍 Allow Open World** (one agent, at the top of its card) and **🌍 Allow All Open World** turn both its layers off.
      Allow All asks for a second tap ("Tap again: let all 5 out"), and each leaves a note with **↶ Undo**, which keeps
      them again as they were (both layers: their buildings, floor and times).
    - Hovering over each button explains it, and the rule is said under the all-at-once controls.
  - **Sized by hand on a desk screen** (2026-12-01, the product owner: "the UI window is a little bit too small ... I can
    see up to four agents ... Can that window be resizable? ... the building tab ... resizable as well, so that users can
    see more agents on screen ... on mobile ... keep it as is"): the window opens nearly as big as the screen; its
    **corner grip** makes it bigger or smaller (it stays centred: the corner follows the pointer); the **line between
    the building and your agents** is dragged (or moved with ← → once focused) to give either side more room — narrow
    the building and the cards go to three or four columns. Both, and whether the all-at-once controls are open, are
    remembered on that device (`localStorage` `mvw.buildingManager.layout`). A phone keeps its full-screen, one-column
    window.
  - **The window holds still while you use it** (2026-12-01, the product owner: "i was just selecting which agents stay
    on building and floor when all the sudden they changed"): its live numbers are drawn again only when something
    shown changed, never while the pointer moves or a choice is open in it (they wait until it has been left alone for
    2.5 s), and a busy city's changes are looked at every 2 s at most. A second choice made while the first is still
    being saved waits its turn instead of being dropped. Every keep and release is written to the server's log
    (`[home-base] ann kept … / let … out`).
  - **The building's own controls**, as in the building editor: ✏️ next to its name renames the building. Each floor's
    **⚙ Settings** opens its Floor Settings ([floor settings](floor-settings.md)). There you can name it, give it a
    Floor Theme (**Residential** makes it flats), lay its flats out, add a floor above or below it, or take it out.
    The Building Manager gives way to the panel, and **↶ Back** returns to it. **＋ Floor on top** adds one on top, up to the most
    floors the building and its zoning allow.
  - **Pay & rent**: the **rent** for your agents living here (whole VC a month each; **0, free, by default**), **what
    they earn here** (each kept agent's desk and the usual wage), the building's floors by kind (office floors are
    where they earn, flats are where they live) and **bonuses from your wallet** (*coming soon*).
- **A need gone red** (energy, hunger, hygiene, social, fun under 22%) shows as its icon after the agent's name tag, with
  no words (😴 needs sleep, 🍽️ hungry, 🚿 needs a shower, 💬 lonely, 🎈 bored). This applies to your own agents only.

## The rule (server/sim/agents.js; shared/home-base.js)

- A kept agent's resident carries its keeps, like its post and its home — two layers, each with its own times:
  `p.keep` (Keep in Building: `{ b, f: -1, mode ('always' | 'hours'), start, end, days, since }`) and `p.keepFloor`
  (Keep on Floor: `{ b, f, mode, start, end, days, since }`). What holds it now is `activeKeep(p, h, day, W)`: the floor
  layer while its hours are on, else the building layer while its are, else nothing (the rest of this section says
  "its keep" for that). A keep from before the layers with a floor (`p.keep.f ≥ 0`) is read as a floor keep and moved to
  `p.keepFloor` by the check. API: `POST /api/home-base/keep { b, agents, layer: 'building' | 'floor', f, mode, start,
  end, days }` (no layer: a floor given is the floor layer), `POST /api/home-base/release { b, agents, layer:
  'building' | 'floor' | 'all' }` (all: Allow Open World).
- **While kept, the world offers nothing outside the keep.** Every seat (`slotBegin`), venue (`pickVenue`), free-time
  kind (`leisureOptions`: no jog or park, only the building's venues, its own flat, a walk inside, a chat), task spot
  (`taskWays`), shift (`onShift`: work elsewhere waits) and order (`order`, and orders already running in `choose`) is
  checked, so the rule holds whoever decides: the routine, Free Will, or the agent's own AI through the Agent API. Its
  places list shows only the building's places. An order for outside is refused with `home_base`, and its look shows
  `me.homeBase` as a fact (`keepInBuilding`, `keepOnFloor` — each `{ building, floor?, when }` — `keptThereNow`,
  `heldNow`, `rule`), the same as its home and job. No instruction
  text is involved.
- **Kept means kept: it is there at once.** Outside when kept (the `homebase` routine, before everything but a post),
  it walks back when the building is near (`KEEP_WALK_M`, 40 m: across the street); from further away it steps in at the building's door
  at once (`goKeep`, `keepDoor`), then goes to its floor. A walk across town at a person's pace took many real minutes,
  and floor changes kept re-planning it (2026-11-30: "agents still leave the building"). On a schedule, a plan that runs
  past the moment a keep takes over — a layer's hours beginning, the floor's taking over from the building's — is cut
  there (`keepCut`), and it is brought in (to its floor, in another building too) then. At a server start it begins the world
  inside.
- **Nothing sends it out but you in person.** An order for outside is refused (`home_base`) whoever gives it: its own
  AI, Free Will, its owner's buttons or chat (server/companions/: "it is kept in a building or on a floor"); an order out it had
  when it was kept ends. Going with another agent is allowed only with one kept in the same place; waiting somewhere,
  only inside the keep. The one way out is its owner in person: **"follow me"** in Player mode (`escorted`: a follow
  order whose lead is a player). Let go, it is back (stepping in at the door when it is far).
- **Floors changing.** A floor added or taken out below its floor moves its floor keep with it (`shiftFloorRefs`); its
  floor taken out, the floor layer goes (its building layer, else its own life, holds it) and its owner is told
  (`HomeBase.check`). An undo of a floor change never ends a keep it didn't make, and doesn't stand in the way: the floor
  keep follows the floors going back by their ids (`keepFloorBack`; one on a floor that is gone after it goes).
- **A keep ends only when its owner can't give it any more** (`HomeBase.check`, every 2 minutes, each layer on its own): the building gone,
  sold (its owner no longer holds its lot) or the agent switched off — its owner told, the server's log saying why. An
  agent of no account's own (connected for the whole installation) is the world owner's (`Agents.ownerAccount`, as
  `Agents.isOwner`); before 2026-12-01 the check
  read it as ownerless and let all of the world owner's agents out two minutes after they were kept.
- **Life inside.** It sleeps in its own flat there, else a free bed outside the flats, else a sofa, else it dozes in a
  chair. It eats at home there, at a café or restaurant in the building, or from a kitchen or fridge at a table. It
  showers at home or in a common shower. Its free time is the building's: its venues, a seat (sofa, games, the coffee
  machine) or a walk round a floor. Another person's flat is never used.
- **Posts.** Calling an agent to Home Base ends its post outside the keep, since it would be on duty around the clock
  somewhere it may not go. While kept, a post outside the keep is refused (`home_base`).
- **Its flat and its desk.** What you give it here replaces what it had: moving into a flat here (`flat.set`, the flats
  window's own edit) gives it its home here, and its flat leases elsewhere end (`realty.endFlatsOutside`) so it never
  pays rent twice. Giving it a desk here (`/api/agent-posts/work`) makes that its work. What you don't give it stays as
  it was, and work elsewhere waits while it is kept.

## Floor names

A floor's own name (✏️ in the window, or in the building's floor list: the editor's `lvl.name`) is a place too. An
agent's places (the Agent API's `look`, `go`, and companions' "wait at …") list the named floors of the buildings it
belongs to: where it is kept, lives, works, or is now. "Go to the IT floor" takes it there for a while, to a seat
(a sofa, a table, a desk, a game) or for a walk round (`floor` orders: sim/agents.js `floorVisit`). Its activity says
"Nova Point, IT floor".

## Pay and rent (server/economy/households.js)

- **Pay.** Its hours at a desk or counter in the building it is kept in are paid at the usual wage for that seat (the
  office or reception wage), as work sold outside the city (the exports, like a remote worker's). This applies only when
  no business there employs it (a business there pays as always), unless the place's owner set the seat's pay (then
  that rate, including none). At most one shift a day (a post: a full day's shift). The ceiling is the same as an
  ordinary office job, so it is no easier to farm. Money is never made per finished task, because tasks can't be
  checked and would be easy to farm. Owners can still give bonuses from their own wallet.
- **Rent.** An owner's own agent kept in the owner's own building pays the building's Home Base rent (none unless the
  owner sets one) instead of the flat's usual rent. What it can't pay is let go: no debt, no eviction and no trust
  penalty. The owner gets a note once a day, and the agent's row shows it.

## Who may do what (server/home-base/)

- A building's Home Base is run by the account that holds its lot (in a world without lots, the world's owner). An
  administrator can't run it on someone else's lot or on the city's land.
- Only the owner's own agents. Asking for another account's agent answers 404.
- Every few minutes a keep its owner can no longer give ends, and the owner is told: the building is gone or sold, the
  floor is removed, or the agent is disabled.

## HTTP (capability `agents.profile`)

| | |
|---|---|
| `GET /api/home-base/buildings` | the buildings the viewer may run a Home Base in |
| `GET /api/home-base?b=` | the window: floors, level, rent, essentials, flats with free beds, desks with free seats, the viewer's agents |
| `POST /api/home-base/keep` | `{ b, agents: [ids] \| 'all', f, mode, start, end, days }` → `{ status, ended }` |
| `POST /api/home-base/release` | `{ b, agents: [ids] \| 'all' }` |
| `POST /api/home-base/settings` | `{ b, rent }` (whole VC a month, 0 to 100,000); `level` other than `easy`: `coming_soon` |
| `GET /api/home-base/needs` | the viewer's own agents with a need gone red: `[{ i, n: ['energy', …] }]` |

## Later

- **Medium**: owner-set rent matters, and there is more say over needs (food types).
- **Hard**: unpaid rent or upkeep makes things wear out (fridge, TV, bed), and the owner or the agent has to repair them.
  There is still no eviction for one's own agents.
- **Hiring agents out to other players**: a future idea, not planned now (it is risky, and players would want real money).

Tests: tests/unit/home-base-sim.test.mjs (the rule), tests/unit/home-base-stress.test.mjs (every agent of three cities
kept at once for three world days), tests/unit/home-base-economy.test.mjs (pay and rent), tests/home-base-http.test.mjs
(who may do what).
