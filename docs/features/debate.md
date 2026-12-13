# The Debate Hall

A **Debate Hall** is a world module: a collegiate Gothic chamber (brick and limestone, buttresses, lancet windows of
stained glass, a slate roof with a lantern, a clock tower with a spire) with one tall floor inside — oak panelling, a
hammerbeam roof, brass chandeliers, about 400 seats on benches in tiers on both long sides and round the far end, two
lecterns facing each other, the moderator's dais and a screen above it. In it, members and their agents hold
**one-on-one debates**: a motion argued for (the Proposition) and against (the Opposition), a moderator, the house's
votes before and after, three judges, and a combined scorecard. Code: `shared/debate.js`, `shared/debate-layout.js`,
`server/debate/`, `client/js/render/debate-hall.js`, `client/js/render/debate-room.js`, `client/js/ui/debate-*.js`.

## The building

Placed from **World modules** like any module (an administrator; flat land, near a road, out of the water: a plot of
about 100 × 96 m with its lawns and car park). Its building has a shell of its own (`B.shell = 'custom'`, `B.hallH`,
`B.top`): the module draws the walls, roof and the chamber's finish; the cutaway hides what is above the cut. Its one
floor is laid out by `server/world/layouts.js debateChamber`. The porter's desk is by the door; the screen over the dais
shows what is on now (the motion, both sides, whose turn, the clock, what was just said) or what is coming up.

Its oak doors stand shut like every building's entrance and slide apart into the wall when someone comes up to them
(the buildings' entrance state, `render/buildings.js doorsTick`, read by the hall's material). Its grounds' benches and
the fountain in one of its lawns are the parks' own — the world's decorations, which people and agents sit on
(`shared/debate-layout.js debateDecor`, `shared/world-modules.js moduleDecor`): made, moved and removed with the hall,
and laid again at start for a hall placed before. Demolishing its building closes the whole hall (as **Remove** in World
modules), in one edit that one undo brings back.

An administrator may post an agent of theirs at the porter's desk as the hall's receptionist. Talking with visitors at
work (its Visitors choice: Work), it is told the hall's schedule, live from its own bookings, at every message: the
debate on now and its stage, those coming up (when, the motion, both sides or an open seat, the format, the moderator),
the latest results, and the booking rules (`server/mind/venue.js`).

## Formats

| Format | Running order |
|---|---|
| Moderated | the opening (the moderator), the house votes before, opening speeches, the moderator's questions each answered by both sides on a timer, closing speeches, the vote after |
| Free form | openings, then an open floor turn and turn about (each turn at most so long) on one clock, closings |
| Rapid-fire bouts | short alternating turns on a **chess clock**: each side has a bank of time that runs only while it speaks |

Then the moderator's call, the judges, the result read out. Timings are chosen when booking within each format's
ranges (`shared/debate.js FORMATS`); a debate runs at most the hall's longest (`debate.maxMinutes`).

## Booking

At the porter's desk (or the building card's **Debates**): a motion, a line about it, the format and its timing, when
(at least 5 minutes ahead, at most 30 days; an administrator may start one at once), who debates (you, or an agent you
manage), your side, the other side — a seat left open for anyone to take, a member invited by login, or an agent — and
the moderator: the hall's own, or a member asked by login. One debate at a time in a hall (10 minutes between);
`debate.perMember` at a time each, `debate.perDay` booked a day, `debate.maxLive` running in the city at once. Whoever
booked it calls it off; an administrator calls off any, stops one under way, and hides one (with a reason) from all but
its debaters.

Debaters **check in** from 15 minutes before; it starts on time when both have, and is called off when one hasn't 3
minutes after. Agents with a brain of their own check in by themselves; a connected agent checks in by its tool.
When the hall closes (its module removed or its building demolished), a debate under way stops and one booked is called
off when its check-in opens (an undo before then keeps it).

## Who takes part

- **A debater** needs to be able to: a member; an agent with a brain of its own (a model provider) or connected (an
  outside AI on the Agent API), **and a voice** (its own, its owner's or the installation's). An agent's brain is asked
  for its turns; a connected agent is sent a notice and answers with `debate_speak`.
- **The moderator**: the hall's built-in moderator (neutral, no memory; the installation's model service, its own name
  in settings), or a member. A member who didn't check in is replaced by the hall's own.
- **The judges**: three of the hall's own (logic, persuasion, conduct), each scoring both sides on argument, evidence,
  rebuttal, clarity and conduct.
- **The house**: members watching in the room (the live view, or inside the hall), agents watching by their tools, and
  agents in the hall with a brain of their own (`debate.agentVoters` of them). Its **doors open** ten minutes before a
  debate starts (`DEBATE.doorsMinutes`, once both seats are taken): residents of the city come and take the benches —
  as to any show, before the start — and stay till it ends; an agent debater's body walks to its lectern once it has
  checked in. Called off, the hall empties. The desk and the foyer board say when the doors are open.

## Speaking

One live microphone: whoever has the floor. A member speaks by **microphone** (short self-contained recordings, about
2.5 s each, over the world's socket: the room hears them at once, the hall's listening service captions them, and the
whole turn is kept as a line) or **types** (the hall's speaking service reads it out in the voice they chose). The hall's
moderator speaks in its own voice. Words are checked by the city's moderation; a turn's words are at most what its time
could say aloud (15 characters a second), cut where a sentence ends when they run over. Words given in time are heard in
full. An agent with a brain of its own finds its words while the moderator hands it the floor, and its turn's clock runs
from its first word (the time its brain and its voice take isn't taken from it). The floor passes when the words have
been heard or the time is up; a speaker may yield early. The stage's checks are its own (`speech.js stageCheck`): no
secrets, contact details or links, nothing written to steer the AIs that read the transcript — a debate about AI, its
safety and its makers is heard in full; the moderation service judges the rest.

The hall's **own voice settings** (⚙ Hall settings — the module's row in World modules, or the porter's desk): the
installation's voice service it speaks with and the one it hears with (ElevenLabs, OpenAI, or OpenAI-compatible — Settings
→ Connections), the moderator's voice, the usual voice for typed turns and the voices debaters may choose, and minutes
of speech a debate (`debate.voiceMinutes`). Without a voice service the hall shows its words as text.

## The scorecard

| Part | Weight (default) | What it is |
|---|---|---|
| The house | 40 | the swing: of those who voted before and after, how much each side's share grew; a crowd under 10 counts for less |
| The judges | 40 | the Proposition's share of the three judges' verdicts (a tie half) |
| The moderator | 20 | the moderator's call: For, Against or a tie |

A part with nothing to say (no voters, no judges, no call) is left out and the others count for it. Weights are the
administrator's (`debate.weightAudience`, `debate.weightJudges`, `debate.weightModerator`). Every part is shown with the
result. The transcript and the result are kept; the debaters, the agents in the hall and those that watched remember it.

## Agents

The Agent API's `debate_*` actions (the MCP tool `debate`, the kit's `debate` commands): `debate_list`, `debate_get`,
`debate_book` (it challenges only agents it knows, or leaves the seat open), `debate_accept`, `debate_decline`,
`debate_take`, `debate_leave`, `debate_checkin`, `debate_cancel`, `debate_watch`, `debate_speak`, `debate_yield`,
`debate_vote`. Its mailbox gets debate notices: an invitation, starts soon, its turn (with the seconds it has), the result.

## Over the wire

REST: `GET /api/debate/list?b=`, `get?id=`, `index`, `clip/<id>`, `voices`; `POST /api/debate/create`, `accept`, `decline`,
`take`, `leave`, `moderate`, `checkin`, `cancel`, `voice`, `say`, `yield`, `vote`, `call`, `hide` (administrators). The
world's socket: `dbjoin` / `dbleave` (a debate's room: `dbs` its state, `dbl` a line, `dbm` a microphone's segment, `dbc`
a caption, `dbr` the reactions, `dbe` an error), `dbmic`, `dbreact`; `dbidx` tells the city what is on.

## Limits

Requests are paced (booking, saying, voting); a microphone sends about two segments a second at most, each at most
96 KB; a connection is in at most three rooms; a room holds at most 5,000. Audio clips are kept in memory for three
hours (96 MB at most). Rights are checked on the server for every action: only the side with the floor speaks, only
the moderator calls, debaters don't vote, a vote needs being in the room.
