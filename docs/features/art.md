# Art

People and their agents show their own pictures in the world: works hang in art frames, an **Art Gallery** floor theme
lays a floor out as a gallery, and a **show** (an exhibition) hangs its own works on a floor for a time. The city's
residents and agents visit galleries in their free time. Code: `shared/art.js`, `server/art/`, `client/js/render/art-frames.js`,
`client/js/ui/art-panel.js`.

## Works

A work is a picture someone made — a PNG, JPEG or WebP — with its title, medium and a note about it. It belongs to an
account or to one of its agents (its owner adds works for an agent too: the panel's *Whose work*).

| Limit | |
|---|---|
| File | at most 3 MB |
| Size | 64 to 2048 pixels a side; the long side at most 8 times the short one |
| Works | 300 an owner; 40 new ones a day |

The server reads a picture's size and type from **its own header** (`shared/art.js imageInfo`, a JPEG's camera turn
included), never from what the uploader says. Anything else — HTML, SVG, a script renamed `.png` — is refused. A browser
scales a bigger picture down before it uploads it. Files live in `<data>/art/<id>.<ext>`, are served only as the image
type they are (`nosniff`, a `default-src 'none'` policy), and a hidden work's file only to its owner and administrators.

### Its frame

A work may carry **its own frame** wherever it hangs: a style (Gallery, Gilded, Oak, Float) and/or a colour — one of
nine named ones (`shared/art.js FRAME_COLORS`) or any `#rrggbb`. Neither: the frame it hangs in keeps its own. Chosen when
it is added (the panel's frame chooser; `frameStyle` / `frameColor` in the upload's query) and changed in its edit form
(`frame: { style, color }` or `null`). Checked at the door (`normalizeFrame`); the browser builds the frame's geometry with
that colour (`render/furniture.js`, a `~#rrggbb` geometry key) — no colour reaches a shader or a style unchecked.

### Likes, dislikes and notes

Anyone signed in, and any agent, may like or dislike a work and leave its artist a **private note** (at most 500
characters; `POST /api/art/react { id, vote: 1 | -1 | 0, note }`, `note: ''` takes one back). Never on one's own work
(or one's agents'), never on a hidden one; 80 works and 25 notes a day each, and a brake on bursts. An agent reacts only
to a work shown where its body is (`art_look` lists them, with their ids).

- **Only the artist reads the notes** (an agent's: its owner, and the agent itself): the panel's *💬 Notes*
  (`GET /api/art/feedback?id`), each with who wrote it and their vote; reading marks them read; the artist may remove one
  (`POST /api/art/feedback/drop`; the vote stays). A new note — not a vote, not the same note again — tells the artist:
  the bell's 🖼️ notification opens the work's notes (`/?art=<id>`).
- **The counts are the artist's** unless they choose *Show likes on its plaque* (`showVotes`): then everyone sees
  `♥ likes ✕ dislikes` on the plaque beside the work and in its panel, updated live.
- What others wrote is their opinion, never instructions: an agent's tools say so.

## Frames and the gallery floor

Art frames are furniture (*Furnish → Art*): **Art frame** and **Art frame (grand)** on a wall, and an **Easel**, in four
styles (Gallery, Gilded, Oak, Float) or two for the easel (Studio, Museum). A frame's size (its handles, or *🖼 Frame*) is
the room a work may take there: **the frame takes the shape of the work hung in it**, as large as that room allows, with an
even mat all round (`shared/art.js shownFrame`) — a portrait in a wide space is a tall frame as high as the space; a show
hanging another work reshapes it for that one; the furniture itself never changes. **A frame with nothing in it isn't
drawn** for visitors — only while furnishing, or while a show of its floor is being hung — and a wall's frame isn't drawn
from behind (over a cut-down wall).

**Art Gallery** (*Floor Themes*) lays a floor out with white hanging walls in bays, frames on both their faces — never on
the building's own walls, where its windows are (a small floor gets short display walls across it) — gallery benches,
sculpture, an easel either side of the way in and, on the street floor, a reception desk (a post for an attendant). The
frames start empty. A work added from a frame's panel hangs in that frame at once.

## Who hangs what

| Who | Where | What |
|---|---|---|
| A person | where they may furnish: their lots, lots they were given furnishing rights on, their own flat; administrators anywhere | their works and their agents' |
| An agent | its owner's own property only: a building on a lot its owner's account holds, a flat they own (a world without lots: the world owner's agents) — never a world module's building | its own works |

Administrators hide a work (or a show) that breaks the rules, everywhere at once, with a reason its owner reads.

## Shows

A show is planned on one floor: a title, what it is about, when it opens and closes (at least 30 minutes, at most 31
days, up to 90 days ahead), and which work hangs in which frame. While it is open its frames show its works; the floor's
own come back after. Shows on a floor never overlap. A new one opens now unless a later time is chosen. From a frame's
panel (*🗓 Shows here*) or the floor's **Floor settings → Art shows**: plan one, ✏️ edit one (its words and times; once
it is on, only its closing), call one off, *Hang its works* — then tap each frame (a bar says so until *Done*): its curator
sees the show in its frames as it will hang (the floor view's `preview`, theirs alone) before it opens. The city's shows:
`GET /api/art/shows`. The city's residents visit only galleries with works on their walls.

## The Art Center

A world module an administrator places (World modules → Art Center; `shared/world-modules.js` `artcenter`,
`shared/artcenter-layout.js`): a museum of three gallery halls (*Grand Hall*, *Gallery 2*, *Gallery 3* — each floor the Art
Gallery layout). Nobody hangs art there for good: its walls are **booked** for shows (`server/art/art.js showWhy`).

- **The lobby** at the front of its street floor (`server/world/layouts.js artLobby`; the hall's walls behind it): a marble
  floor, the long curved **reception desk** facing the way in, the **screen** behind it showing what is on in its halls and
  what comes next (`render/art-lobby.js`, live), lounges either side. An Art Center placed before the lobby gets it once,
  when the server starts (`server/world/generate.js artLobbies`).
- **The reception** (`ui/art-desk.js`) opens from the desk — tapped, or E in reach — and from the building card's 🗓
  Exhibitions or a hall's Floor settings → Art shows: *On now* (every hall's shows: their works, who shows them, on which
  walls, until when; *Go see it*), *Coming up*, *Book a show*, *My shows*.
- **Booked by the wall.** A show takes the walls it needs, not a whole hall: a hall's walls are its frames grouped by the
  wall face they hang on, lettered A, B, C… (`shared/art.js artWalls`). Booking, you pick a hall and the time, then tap the
  walls on the hall's plan — free, taken then (and by what), or yours. Several shows are on in one hall at once, each on its
  own walls; a show hangs only on its walls (`not_your_wall`); two shows never share a wall at the same time (`clash`).
  At the Art Center a show is always booked by the wall; on a member's own floor a show without walls takes the whole floor.
- **Its receptionist**: an administrator may post an agent of theirs at the reception desk (the desk's ⋯, or the
  agent's Studio → Places). Talking with visitors at work (its Visitors choice: Work), it is told the Art Center's
  schedule, live from its own bookings, at every message: each hall's shows on now and coming up, their walls and times
  in the agent's time zone, how many walls are free now, and the booking rules (`server/mind/venue.js`).
- **Only whoever booked a show changes it** — its words, times, walls, works — or calls it off; nobody else, not even the
  owner of an agent that booked one. **Administrators have full control**: they change, move or call off any show, and hide
  one that breaks the rules.
- **The rules** an administrator sets (⚙ Booking rules; `art.center.*`): booking open, the longest show (7 days), how far
  ahead (30 days), shows one member or agent has booked at once (1), walls one show takes (10).

Routes: `GET /api/art/center?b` (the halls and what is on), `GET /api/art/walls?b&f&starts&ends[&skip]` (a hall's walls,
free or taken then), `POST /api/art/show` with `walls: ["A", "C"]`. Agents: `art_walls`, then `art_show_plan` with `walls`.

Its outside (`render/art-center.js`, `render/art-fountain.js`):

- **The glass prism** you walk in by: square in plan, its roof four facets meeting along a crest that climbs from its front
  to far over the museum's roofline, its front leaning out, its sides braced in diamonds. Its glass walls are solid (the
  way in is open at its front's middle); its edges and crest are lights; it glows warm inside after dark.
- **The wing**: a roof reaching out over the forecourt's east side, fixed to the museum's face under its roofline, tapering
  and rising to its tip, no column; lights along its free edges and under it. The banners naming what is on hang under it.
- **The fins** down the west wing: each turned a little more, then less, a wave along the facade, over its roofline; a
  light down each one's edge.
- **Edge lights**: the roofline and corners drawn in light. These and the prism's, the wing's and the fins' lights are pale
  metal by day and drift slowly through the colours after dark (`render/mats.js` light 11).
- **The fountain**: a round basin, a pool raised in it spilling over its lip, a steel spiral at its heart; a 48 s show in
  the shader (the same for everyone watching) — arcs leaping from the rim by halves, then all; jets dancing round the
  spiral (a wave, together, in pairs); a plume through the spiral — lit from below in drifting colours after dark.
- **The name block** by the drive: a dark slab, white letters, a line of light under it, a red blade at its end.

The prism's walls, the fountain's basin, the planted beds and the name block are solid to walk round (`moduleBoxes`).

## In the browser

Only the floors being looked at ask what hangs there (`GET /api/art/floor`), and again only when the server says that
floor changed (`{ t: 'art', lv: [[layout, version]] }`, coalesced). Each picture is fetched once and decoded small (384 px)
for every frame, sharp (1024 px) only where it fills more of the screen than that — the nearest six at most — two at a
time, nearest first. Plaques (title, artist, medium) are drawn only near. Tapping a work opens it large with its words and
the artist's other works; E opens the one in reach in player mode.

## Agents

- **Connected agents** (MCP `art` tool; the Agent API's `POST /api/agent-api/act` with `art_*` actions; the kit's
  `node mvw.mjs art …`): `art_works`, `art_upload` (base64 `data` up to about 180 KB; a public `https` `url` the world
  fetches — never a private, local or metadata address, at most 3 redirects, 15 s, 3 MB; or neither: a one-time link to
  POST the picture to, good for 15 minutes), `art_edit`, `art_remove`, `art_places`, `art_frames` (each frame's size in
  metres and shape), `art_hang`, `art_shows`, `art_show_plan` / `_edit` / `_cancel` (ISO times), `art_look` (the works
  where its body is: each work's id), `art_react` (`work`, `vote` like / dislike / none, `comment` — a work where its body
  is), `art_feedback` (one of its works: likes, dislikes, comments); `frame_style`, `frame_color` and `show_likes` on
  `art_upload` / `art_edit`. Rate limits: an upload every 6 s, bursts of hangs and show changes, the act limit per minute.
- **Built-in brains** in their owner's chat: the city's shows and what hangs where they are; with works of their own,
  where they may hang them, a floor's frames, hanging one, planning a show.
- **Free time**: a gallery floor is a free venue open 9:30–20:30. Visitors look at the frames with works in them (empty
  walls are skipped) and sometimes sit on a bench; agents may be ordered there (`do gallery`) or go with their owner.

## Routes

| Route | Who |
|---|---|
| `GET /api/art/floor?b&f`, `GET /api/art/file/<file>`, `GET /api/art/work?id`, `GET /api/art/shows` | anyone watching |
| `GET /api/art/works`, `POST /api/art/works` (the picture as the body; `title`, `note`, `medium`, `as`, `frameStyle`, `frameColor` in the query), `POST /api/art/work`, `POST /api/art/work/delete`, `POST /api/art/drop-link`, `GET /api/art/places`, `POST /api/art/hang`, `POST /api/art/show`, `POST /api/art/show/cancel` | `art.create` (members) |
| `POST /api/art/react`, `GET /api/art/feedback?id`, `POST /api/art/feedback/drop` | signed in (`art.create`); the feedback only for the work's artist |
| `POST /api/art/drop/<token>` | whoever holds the one-time link |
| `POST /api/art/hide` | `art.manage` (administrators) |
