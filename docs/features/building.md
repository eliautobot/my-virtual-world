# Building and property

- **Lots and titles**: every lot has a holder (the city, an account) and a title history; holders merge and split
  lots, name them, set who may enter, and delegate build or furnish rights to other accounts.
- **New lots** (administrators, Edit world → Lots): tap the ground beside a road beyond the city and the lots appear
  there, fronting it - a row centred on the tap (or carrying on a row already there), how many or all along the road,
  one side or both, a size (standard 100 × 100 ft, narrow, deep, large or custom) and a zoning - previewed exactly as
  they will be made, then put up for sale at the day's market value or a price (online), for Virtual Coin (with the
  economy), or kept by the city. On a phone the drawer gets out of the way and a bar over the world makes them. A road
  that lots front can't be removed or moved away from them (retire the lots first).
- **Building**: on a lot one may build on, place buildings, change floors, walls, doors and rooms within the zoning's
  envelope; furnish from a catalog of hundreds of pieces; save and share floor layouts; undo and redo one's own edits.
  Every building connects to its street: the way from its door to the sidewalk (in the city) or the road (beyond it)
  may not run through the building, another building, or someone else's lot - a building turned away from its road is
  refused, in the preview and on the server.
- **Floors**: a building's floor list in its editor shows each floor with its name and what it is. Tapping one opens
  its **Floor Settings** ([floor settings](floor-settings.md)): its name, theme, flats and layout. There, **＋** adds a
  floor right above or below it (the floors above move up and are numbered again) and **🗑** (tap twice) takes any
  floor out except the street floor, which has the way in (the floors above move down). Everything on the floors that move goes with them:
  their layouts and names, homes, jobs, posts and Home Base floors, flats' records and plans, what positions pay, and
  the venues' businesses with their money and settings. A floor taken out takes what was on it: its people look for a
  home or work again. You can undo it. It is only allowed on buildings you may build on, never past the zoning's
  floors, and not while a flat or venue there is sold or let for Virtual Coin (`bld.floorAdd` / `bld.floorDel`).
- **Office floors**: Floor Settings → Floor plan → Office plans a floor as an office from ten layouts (open plan,
  cubicles, private offices, an executive suite, hybrid, agile teams, a startup loft, a wellness office, a conference
  center, co-working) and eight zones sized Off/S/M/L (work area, private offices, meeting rooms, a conference room, a
  break room, recreation, a gym, phone booths), with the hallway and the rooms' depth. Sizes are shares of the floor, so
  a resize gets more or fewer desks and rooms. See [floor settings](floor-settings.md).
- **Flats**: in an apartment building, and on any floor laid out **Residential** (Floor Themes) in any other building.
  The building's owner lays a floor's flats out in Floor Settings → Flats (the Apartment Unit Configurator): a layout
  (a center hallway, a spine or a side hallway), how many flats (each at least 5 × 6.5 m, with a bed, a bathroom and a
  kitchen) and how wide the hallway is.
  The plan is previewed on the floor first. The owner sells, rents or lends flats; buyers and tenants furnish their
  own; doors lock for everyone but the owner, tenants and invited visitors.
- **Signs and marketing**: building signs, rooftop billboards, signs inside, and (online) paid advertising on shared
  billboards and promotional aircraft, reviewed before they show.
- **Administrators** run the public land: roads, terrain, coasts, islands, stations, ferries, residents, zoning, lot
  transfers and holds. Every edit is checked against the lot's rights; an edit without rights of its own is the
  administrators' alone.

## Exterior

In **Edit building → Exterior**, choose a style and a roof independently. Terracotta uses the brick window bays,
Cedar fins the modern bays, and Art Deco the classical ones. Choosing a palette sets all five colours in one undoable
edit. Use the individual colour controls afterwards to fine-tune them. Exterior changes do not refurnish rooms.
Solar array, Glass lantern and Mansard are roof profiles, not additional usable floors. Roof features fit around the
lift and sign supports; small or crowded roofs may omit details.

In **Rooftop billboards**, choose Floodlit print, Lightbox or Digital LED for each board. These displays use the
owner's static image or text; Digital LED simulates a diode panel, not a video player. Display type has no effect
on moderation or who can edit a sign. The default for existing signs is Floodlit print.

### Doors and street views

The street entrance of an ordinary building, including an apartment lobby, is a pair of handle-free sliding glass
doors. The opening is shared between the street and the full room, including when the entrance is held open. Doors
belonging to individual flats and interior rooms retain their normal behavior and access rules.

At pavement height, approach within 28 metres to see a simplified version of a ground floor through its windows and
entrance. It follows the existing plan, orientation, walls and furnishings. This is a static view, not a second live
simulation: it omits residents, moving parts and custom model downloads. Use **Look inside** or enter for the full
room. Floors containing private flats and buildings with custom shells do not use this preview.

Entering a vehicle hides these previews and stops building new ones, even while stopped in traffic.
They resume when you get out. This only affects your view, not other players walking past the building.

The viewer builds these views on demand after startup, one at a time, in idle slices. Each uses one combined mesh,
without its own lights or shadows. At most two are drawn (one on Low or under resolution pressure); four are cached.
Distant buildings use the normal window shader. A room is not exposed until the matching geometry is ready.

### Architectural variation

The building's seed, style, floor count and bay spacing jointly define the facade. Glass uses four flat walls
with square corners and bands at different heights. Brick and stone street fronts use straight lintels and
projecting sills sized to each rectangular opening, even on projecting bays. Modern buildings alternate
projecting wings and terraces. There are no pointed or stepped roof ornaments.
Changing the size reflows the details without changing the usable floor space.

### Rooftops

- **Garden** fits a shaded lounge, groups of sun loungers, communal tables, trees and planted borders. Residential
  service roofs use the space left after equipment for outdoor seating. Larger decks can fit more groups; on narrow
  decks, rows can turn or lose pairs of chairs. The furniture stays human-sized. These are exterior details, not
  additional rooms or a new way to enter a building.
- **Machinery** keeps service units together. Some buildings also have solar racks, chosen by a stable building seed.
  Select **Solar array** to request panels directly. A helipad, an empty roof or a custom hall never gets automatic
  panels. A glass lantern has a flat, framed top.
- Resizing the building or moving a billboard replans the deck. Sign frames, braces and feet get first claim on
  space, followed by the stair or lift housing and its landing. Equipment banks, seating and planting fit around
  these clearances and the inside roof edge. Crowded roofs may omit optional features.
  The paving turns with the building. Canopies have ends and undersides, and tiled eaves return to the deck.
