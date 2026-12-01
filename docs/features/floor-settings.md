# Floor Settings, the Office Configurator and the Apartment Unit Configurator

One panel for one floor of a building: its name, its theme, its flats, its layout, and the floor itself. It is the same
panel wherever it is opened. The product owner (2026-11-30) asked for it: "we need all 3 'edit' locations ... to
contain the same settings and controls ... or maybe we should unify them into 1 ... it's a bit of a mess right now".

## Where it opens

**⚙ Floor settings** opens it on:

- **the floor control** inside a building you may furnish (the ⚙ under the floor number; tap it again to close);
- **the Furnish panel's** floor bar, where furnishing is now done by hand only;
- **the building editor's** floor list (tap a floor);
- **Home Base**: each floor's **⚙ Settings**. Home Base gives way to the panel, and **↶ Back** returns to it;
- **the building card**: **⚙ Floor settings**, and **⚙ Flats layout** next to the flats of the floor being looked into;
- **a flat's window**: **⚙ Lay out this floor's flats**. Splitting or removing one flat by hand is gone; the
  configurator does that work.

The panel stands at the right of the screen (a sheet at the bottom of a phone, which **▾** shrinks to its head). The
camera keeps the floor in the part of the screen the panel leaves and looks inside that floor. The **▲ / ▼** and the
floor list at its top switch floors, and the floor control's own buttons move it along with them. Esc closes it.

## Its tabs

- **Name & theme**: the floor's own name (shown on the floor buttons; agents understand it: "go to the IT floor"), its
  **Floor Theme** ([floor themes](floor-themes.md), Residential included) and, on a shop floor, what the shop sells.
- **Floor plan**: what the floor is planned as. **💼 Office** is the Office Configurator and **🛏️ Homes (flats)** is the
  Apartment Unit Configurator (both below). A floor with flats opens on Homes, any other floor on Office. A floor above
  the street opens on this tab.
- **Furniture**: 🎲 Regenerate, ↺ Reset to auto and 🧹 Clear floor (a floor changed by hand asks twice); 💾 Save this
  layout and 📂 Use a saved layout; 🛋️ Furnish this floor by hand. Where floors share a layout, a tick lays them out
  together.
- **Floor**: ＋ Add a floor above / below this one (the floors above move up, with everything on them) and 🗑 Take
  this floor out (tap twice; not the street floor). See [building](building.md).

The panel shows what the signed-in person may do. Naming a floor needs furnishing rights. Themes, flats, layouts and
floors need building rights; without them the panel says why.

## The Apartment Unit Configurator

"Say I want 6 flats, and see like a colored layout of the floor plan ... preview ... before applying"; "# of flats self
adjust based on the available space and minimum flat unit size"; "hallways to have size settings so that there's a
minimum size ... changing the hallway size can also affect the layout"; "the preview drawn in the actual floor that's
activated/in view, that way each floor could have its own individual layout"; then "this floor plan can easily fit way
more if divided and adding more halls ... either side is empty ... at least 3 distinct floor layout options ...
configurations that can maximize space" (the product owner, 2026-11-30).

- **Layout**: each layout that fits the floor is shown as a small picture of that floor laid out that way, with the
  most flats it takes. The one that takes the most is marked **most flats**, and a floor without flats starts on it.
  - **Center hallway**: two rows of flats off one long hallway down the middle. In an apartment building, the
    elevator stands at the hallway's end. Where the elevator is by the back wall (an office tower's, a shop's), a lobby
    runs from it to the hallway, and the back row takes the room on either side of the lobby.
  - **Spine**: a hallway from an elevator by the back wall straight to the front wall, with a column of flats on each
    side whose windows are on the side walls. The flats beside the elevator's lobby open onto it.
  - **Side hallway**: one row of flats off a hallway along the elevator's wall (good on a shallow floor).
  - On the product owner's 27.6 × 21.9 m floor, a center hallway takes 9 flats, a spine 8 and a side hallway 5.
    Nothing of the floor is left over: what isn't a flat is hallway.
- **Flats**: how many, from the fewest the layout has (one in each row) up to the most that fit (a flat is **5 m wide
  at least**). A layout picked starts at its most.
- **Hallway**: how wide it is, from the narrowest (1.5 m, or past the elevator's doors along a side) to the widest that
  leaves the flats **6.5 m deep** (on a 0.1 m grid). A wider hallway makes the flats shallower.
- A row's flats share its length evenly, and the flats are shared out between the rows so they come out as wide as
  they can (the entrance side's row first). Kinds follow size: a studio, a one-bedroom or a two-bedroom flat. Every
  flat gets a bed, a bathroom and a kitchen; at 5 × 6.5 m they always fit. A flat's door is put where the elevator
  doesn't stand in front of it, and a piece that would block the way in (a dining table in a narrow opening) is left
  out: every flat, and everything in it, is reached from the elevator.
- **The plan**: drawn in the panel (the floor from above, entrance side at the bottom, the lift, the hallway and each
  flat in its colour with its number, kind and size). It is also drawn in the same colours **on the floor itself**,
  over what stands there now, with a tag on each flat. **Show the plan on the floor** turns that off, and **🔍 Look
  at this floor** brings the floor back into view.
- **Before applying**, it says what happens. A floor without flats becomes a Residential floor. It also says who keeps
  their flat (a flat that stays keeps its people, even if its size changes), who moves out because their flat goes
  (they find homes elsewhere), whose flat gets smaller, and which deals end. A flat let or sold for **Virtual Coin**
  stops the floor from changing while that deal runs. Values that don't fit are kept to what fits, with the reason
  shown.
- **Apply** (it stays at the bottom while the plan scrolls) asks for a second tap when someone moves out or a floor
  becomes flats. It is one edit, and ↶ undo brings back the floor, its plan and its people. **Undo choices** returns
  to the floor as it is now.
- The floor keeps its plan: 🎲 Regenerate lays out the same flats again with new finishes, a resize fits them again,
  and floors put in or taken out below carry it along.

**Flats now** lists each flat with its kind, size and beds (free or full), its deal and lock, and who lives there.
**Move in** puts one of your own agents into a flat with a free bed. **Open** is the flat's own window, for its deal,
its lock, its visitors and anyone else as a tenant.

## The Office Configurator

"Floor configurator tools for office floors ... prebuilt auto adjustable floor layouts, i want 10 options, where some
have individual offices, others cubicles, others similar to now where its like open concept workspaces ... make the
layouts configurable and also allow for 'hallway' spaces to be adjustable too"; "the layouts must update if building
foot print changes ... more desks are added for the work zones, or more items are added for recreation zones, or bigger
or more offices are added for office zones"; "different zones ... meetings/conference room ... a break room ... office
spaces ... work zones so maybe cubicles or standing desks ... recreation zones ... maybe also a gym" (the product owner,
2026-11-30).

- **Layout**: ten, each drawn as a small picture of this floor with how many desks and offices it gets:
  - **Open Plan**: desk clusters, meeting rooms and a kitchen along the back, a lounge corner.
  - **Cubicle Farm**: rows of cubicles, meeting rooms, a few offices and a break room.
  - **Private Offices**: a hallway down the middle, offices on both sides.
  - **Executive Suite**: large offices on the windows, a conference room and a break room at the back.
  - **Hybrid**: private offices along the back, open desks in front.
  - **Agile Teams**: standing desks, lots of meeting rooms and phone booths.
  - **Startup Loft**: open desks, a big games area (ping-pong, foosball, arcade) and a kitchen.
  - **Wellness Office**: a work area with a gym, a break room and a lounge.
  - **Conference Center**: meeting rooms and a conference room, a few desks, a waiting lounge.
  - **Co-working**: long bench desks, phone booths, a lounge and a café-style break room.
- **Zones**, each **Off · S · M · L**: work area (desks, cubicles, standing desks or bench desks), private offices
  (small or large), meeting rooms, a conference room, a break room, recreation, a gym, phone booths. A layout sets them;
  any can be changed, added or turned off.
- **Hallway** (1.5 m up to 4 m) and **Rooms** (how deep the rooms along the walls are; in a hallway down the middle,
  the back rooms, the window rooms taking the rest), on a 0.1 m grid.
- How a floor is laid out: rooms along the back wall either side of a lobby before the elevator, a hallway in front
  of them, and the rest of the floor open, its zones side by side (the work area in the middle); or (Private Offices,
  Executive Suite) a hallway down the middle with rooms on both sides. An apartment building's elevator, on its west
  wall, is planned round the same way, turned a quarter.
- **Sizes are shares of the floor.** The rooms take the length of the walls by their shares (as many offices or
  meeting rooms as fit at their usual width; a piece left over is one more of them, or their rooms grow); the open
  zones take the open floor by theirs. So a building made bigger gets more desks, more or bigger offices and more
  games, and a smaller one fewer. A floor keeps its plan: a resize, 🎲 Regenerate or ↶ undo lay it out from it again.
  Every zone that is on keeps a room: a zone of several rooms gives one up first. What doesn't fit is said.
- **The plan**: drawn in the panel (each zone in its colour with its name, the desks drawn, the hallway and the lift)
  and in the same colours on the floor itself, with the zones' names and the work area's desks counted.
- **Applying** asks for a second tap when the floor is laid out anew (it wasn't an office plan, or it was changed by
  hand) or when flats there go (their people move out and find homes elsewhere; a flat let or sold for Virtual Coin
  stops it). It is one edit with one undo. Afterwards it is a floor like any other: furnish it by hand as you like
  (Furniture → ↺ Reset to auto lays the plan out again).
- Rooms have glass fronts with a door on the hallway (a break room and phone booths are open to it). Offices have a
  desk facing the door, a shelf and a seat (large ones a sitting corner); meeting rooms a table with a whiteboard and a
  screen; the conference room two tables end to end where it is wide; the break room a kitchen, a coffee station, a
  fridge, a water cooler, a vending machine and tables; the gym treadmills, weights, mats and lockers; recreation
  ping-pong, foosball, air hockey, arcade cabinets, sofas and bean bags; phone booths in a row. A new piece, the
  **Cubicle** (a workstation inside fabric partitions, with a pin board and a shelf), is in the catalog for the Cubicle
  Farm and for furnishing by hand.
- Every desk, seat and machine is reached from the elevator: the work areas keep 1.2 m ways down their sides and aisles
  between their rows, desks in narrow offices stand to one side, and a trimming or piece in the way is left out.

### A layout of your own: editing the plan

"On the layout plan needs some tools to be able to move rooms around, change room type, and add rooms if layout
actually fits, and resize rooms individually directly on the layout plan so its easy simple and powerful. and if a
layout is modified it quickly creates a custom [layout] so that the default layouts can't be overwritten or modified"
(the product owner, 2026-11-30).

The plan in the panel is the editor. Any of the ten can be edited, and the first change of a room makes the draft a
**✏️ Custom** layout made from it (its card shows first among the layouts, with what it was made from). The ten stay
as they are: pick one of them again to start over, or the Custom card to go back to yours.

- **Tap a room** (or a zone of the open floor) to choose it. It is outlined in gold, and a bar under the plan offers:
  - its **kind**: a private office, meeting room, conference room, break room, games room, gym, phone booths, team room
    (desks) or lounge along the walls; a work area, games area, break area, gym area or lounge on the open floor;
  - its **width**, **− / ＋** 0.2 m at a time, taken from (or given to) the room beside it;
  - **◀ ▶** (**▼ ▲** when the plan is turned) to move it one place along the wall, past the lobby to the other side at
    the end;
  - **✂ Split** into two of the same kind, **🗑** to take it out (the rooms beside it get the room), **✕** (or Esc) to
    let go of it.
- **Drag the white bar on the wall between two rooms** to make one wider and the other narrower.
- **Drag a room** along its wall, to the other side of the lobby, or out to the open floor (a kind the open floor has:
  work, games, break, gym, lounge). While it is dragged, the plan shows where it lands. A drop that can't be is said
  and nothing changes.
- **Drag the white bars on the hallway** for how deep the rooms along the back wall are, and how wide the hallway is
  (the same as the two sliders above the plan).
- **＋ Add a room…** lists every kind along the walls and on the open floor; a kind there's no room for is greyed out
  with its least width. It goes beside the chosen room where it fits there, else where there's most room, and is
  chosen.
- **↶ Undo** under the plan takes back the last change of the draft, one step at a time. **Undo choices** goes back to
  the floor's own plan.
- **Each room keeps its least width** (a meeting room 6.2 m for its 8-seat table, a conference room 7.2 m, a small
  office 3 m, a large one 4 m, phone booths 2.6 m, a break room 5 m, a gym or games room 5.6 m, a team room 4.6 m, a
  lounge 2.6 m; on the open floor a work area 5 m, games 4.6 m, a gym 4.8 m, a break area 4.2 m, a lounge 3 m). A
  change that would take one below it is held there or refused with what to do first ("No room for a meeting room
  (6.2 m wide at least): make a room smaller or take one out first").
- **A resize keeps a layout of your own**: its rooms stay in their order and keep their share of their wall, stretched
  on a bigger building and squeezed on a smaller one. One that no longer fits at its least is left out, said, and comes
  back when the building is big enough again.
- Apply builds it like any layout ("Apply: Custom layout"; the floor is called **Custom Office**), every room
  furnished as its kind is.

## How it works

- `shared/flat-plan.js`: the one plan for the page and the server. `FLAT_LAYOUTS` (center, spine, side). `flatFrame(B)`
  gives the layouts that fit a floor of B (where its elevator stands: `coreWall`), each with its hallway's narrowest,
  usual and widest width and its fewest and most flats, and `best` (the most flats). `planFlats(B, { layout, hall,
  count })` (`rows` 1 or 2, as asked before layouts: side or center) gives the hallways (`halls`), the rows of flats
  (each with the side its hallway is on), the flats' rectangles, kinds and seeds (`group:k`: `0` the entrance side's
  row, `1` the back one, `w` / `e` a spine's columns), and notes saying why a value was cut down. `flatsNow(B, L, f)`
  reads a floor's configuration back. Constants: `FLAT_MIN_W` 5.0 m, `FLAT_MIN_D` 6.5 m, `HALL_MIN` 1.5 m.
- `server/world/edit.js` `lvl.flats { b, f, layout, hall, count }`: refused on a park or world module, on the street
  floor, where Residential is refused, and unless the plan is exactly what fits (the page keeps to what fits). It sets
  `B.flatCfg[f] = { layout, hall, count }` (journaled: `fc`; moved by `bld.floorAdd` / `bld.floorDel`) and drops a plan
  made by hand (`B.flatPlans[f]`), lays the floor out again (an apartment building's own floors as its own kind, others
  as Residential), keeps the floor's name, and moves the flats' records and residents by seed (`followFlats`). Lot
  rights: `build`. It is refused while a flat there is sold or let for Virtual Coin, or the floor's venue is let
  (`server/economy/realty.js`). Flats added or taken away one by one (`flat.add` / `flat.del`) are refused on a floor
  laid out here.
- `server/world/layouts.js` `plannedFlats(L, p)`: a floor laid out here (`B.flatCfg[f].layout`; `apartmentFloor` /
  `residentialFloor` hand it on): the elevator, the hallways, and each row built as a front row is (`apartmentUnit`) on
  a builder of its own and then turned to where it stands (never mirrored); row ends against another row or a hallway
  get their wall, walls two rows share are drawn once; `freeWay` takes out a spare piece that blocks the way in.
  `apartmentUnit` makes sure of a bed, a shower and a toilet, a fridge and a counter in every flat. Floors laid out
  before layouts (`{ rows, hall }`) keep their own way.
- `shared/office-plan.js`: `OFFICE_LAYOUTS` (the ten), `OFFICE_ZONES` (eight, and the lounge), `officeFrame(B)` (the
  elevator's frame and how to turn it back), `officeLimits`, `officeDefaults(B, layout)`, `planOffice(B, cfg)` (→ the
  kept configuration, the hallways, rooms, open areas, the work areas' desks, counts, notes, and a view for the
  preview; each room and zone tagged with its list and place, `seg` and `i`), `officeWhy`. A layout of one's own is
  `{ layout: 'custom', base, hall, depth, style, office, custom: { shape, west, east, front, open } }`: lists of
  `{ k, w }` west to east (the back rooms either side of the lobby, a corridor's rooms on the windows, the open
  floor's zones), fitted to the floor as it is (`fitList`: each at least its `minWidth`, near the widths asked, the
  stretch filled). `toCustom(p)` makes any plan one (laid out the same); `editOffice(B, cfg, op)` is the editor's one
  change (`resize`, `move`, `add`, `kind`, `split`, `remove` → `{ cfg, p, sel }` or `{ why }`); `addable(p)` says what
  fits where.
- `server/world/edit.js` `lvl.office { b, f, layout, hall, depth, sizes, style, office }` (or a layout of one's own:
  `layout: 'custom'`, `base`, `custom`): refused on the street floor, parks and modules, a floor too small, a layout of
  one's own not made from one of the ten, and unless the plan is exactly what fits; `B.officeCfg[f]` (journaled `oc`,
  moved with floors added or taken out, dropped by another theme or by flats); the floor laid out as theme `office`
  from its plan (`server/world/layouts.js` `plannedOffice`: built in the elevator's frame, rooms by `officeRoom`, open
  zones by `officeOpen`, the desks first, `freeWay` with its trimmings first). Lot rights `build`; the Virtual Coin
  guards as for flats.
- `client/js/ui/floor-settings.js` (the panel; the office draft, its undo steps, the plan's pointer),
  `client/js/ui/office-editor.js` (the editing layer: the rooms to tap, the grips, where a dragged room lands, the
  chosen room's bar), `client/js/render/flat-preview.js` (the plan on the floor),
  `client/css/floor-settings.css`. The camera's lens shift (`render/camera.js` `lensYGoal` too, for the phone's sheet)
  keeps the floor in view.
- Tests: `tests/unit/office-plan.test.mjs` (every kind of building — an elevator by the back wall, in a corner, on the
  west wall — every layout as it comes and at its limits: the desks counted, every room's pieces, all reached, inside
  the walls; bigger floors more desks and offices; any layout as one's own the same; each edit kept to what fits or
  refused; a layout of one's own through a resize; random layouts of one's own built and reached),
  `tests/office-config-http.test.mjs` (applying, refusals, undo, re-roll, a smaller building fewer desks, another theme
  or flats dropping the plan, flats made an office; a layout of one's own built, refused unless it fits, stretched by
  a resize).
  `tests/unit/flat-plan.test.mjs` (every kind of building, every layout, count and hallway width: the plan is
  what is built, nothing left over, every flat walked into from the elevator with everything in it reached and
  furnished), `tests/flats-config-http.test.mjs` (applying, refusals, residents, undo, re-roll and floors below, a
  middle hallway and a spine in an office tower, an apartment building's floor, flats one by one refused, `rows` as
  before, Virtual Coin).
