// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// An agent on post at a world module's desk knows its place's schedule when visitors talk to it (server/mind/venue.js,
// server/mind/prompt.js workVisitorSystem): which venue, the Art Center's halls and shows, the Debate Hall's debates,
// members' words quoted as data, nothing for an agent elsewhere, never a failed chat for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { venueOf, artCenterLines, debateLines, venueBrief, whenAt } from '../server/mind/venue.js';
import { workVisitorSystem } from '../server/mind/prompt.js';

const T0 = Date.UTC(2026, 11, 5, 18, 0), H = 3600e3, Z = 'America/New_York';
const world = { buildings: [
  { idx: 0, type: 'office', name: 'Tower' },
  { idx: 1, type: 'office', name: 'MVW Art Center', module: 'wm4', artcenter: true },
  { idx: 2, type: 'office', name: 'MVW Debate Hall', module: 'wm3', debate: true },
  { idx: 3, type: 'office', name: 'Old Hall', module: 'wm5', debate: true, gone: true },
] };
const view = { b: 1, name: 'MVW Art Center', rules: { open: true, maxDays: 7, aheadDays: 30, perHost: 1, maxWalls: 10 }, halls: [
  { f: 0, name: 'Grand Hall', walls: 18, frames: 82, open: [{ title: 'Night «Lights»', host: 'Rook', walls: ['A', 'B'], works: 5, ends: T0 + 48 * H, blurb: 'City after dark' }], next: [{ title: 'Spring', host: 'Spark', walls: ['C'], starts: T0 + 72 * H, ends: T0 + 96 * H }] },
  { f: 1, name: 'Gallery 2', walls: 16, frames: 144, open: [], next: [] },
] };
const list = { limits: { open: true, perMember: 2, perDay: 3, maxMinutes: 90 },
  live: [{ motion: 'This house believes cities should be car-free', pro: { name: 'Nova' }, con: { name: 'Rex' }, formatLabel: 'Moderated', minutes: 32, starts: T0 - 600e3, live: { step: { label: 'Opening speeches' } } }],
  upcoming: [{ motion: 'Robots should vote', pro: { name: 'Ada' }, con: null, formatLabel: 'Rapid-fire bouts', minutes: 12, starts: T0 + 2 * H, mod: { house: true, name: 'The Moderator' }, doors: false }],
  past: [{ status: 'done', motion: 'Tea beats coffee', starts: T0 - 24 * H, pro: { name: 'Lia' }, con: { name: 'Bo' }, result: { winner: 'con' } }, { status: 'cancelled', motion: 'Called off one', starts: T0 - 2 * H }] };

test('the venue an agent works at: its post first, then its job; module buildings with a schedule only', () => {
  assert.deepEqual(venueOf(world, { post: { b: 1, f: 0 } }), { b: 1, kind: 'art' });
  assert.deepEqual(venueOf(world, { job: { b: 2, f: 0 } }), { b: 2, kind: 'debate' });
  assert.deepEqual(venueOf(world, { post: { b: 0 }, job: { b: 2 } }), { b: 2, kind: 'debate' });
  assert.equal(venueOf(world, { post: { b: 0, f: 3 } }), null);   // an ordinary building
  assert.equal(venueOf(world, { post: { b: 3, f: 0 } }), null);   // a hall that is gone
  assert.equal(venueOf(world, null), null);
});

test('an Art Center: rules, each hall, shows on now and coming up with their walls and times in the zone, quoted', () => {
  const L = artCenterLines(view, { now: T0, zone: Z }), s = L.join('\n');
  assert.match(L[0], /^THE SCHEDULE OF «MVW Art Center»/);
  assert.match(s, /at most 7 days, opens at most 30 days ahead, takes at most 10 walls; each member \(or agent\) has at most 1 show/);
  assert.match(s, /«Grand Hall» \(18 walls, 82 frames; 2 of 18 walls in a show now\)/);
  assert.match(s, /ON NOW: «Night Lights» by «Rook» — walls A, B, 5 works — until Mon, Dec 7, 1:00 PM EST; about it: «City after dark»/);   // (guillemets in members' words can't close the quote)
  assert.match(s, /COMING UP: «Spring» by «Spark» — Tue, Dec 8, 1:00 PM EST to Wed, Dec 9, 1:00 PM EST, wall C/);
  assert.match(s, /«Gallery 2» \(16 walls, 144 frames; no show on now: every wall free just now\):\n  · on now: nothing\n  · coming up: nothing booked/);
  assert.match(L.at(-1), /reception panel/);
  assert.deepEqual(artCenterLines(null, { now: T0, zone: Z }), []);
});

test('a Debate Hall: rules, on now with its step, coming up with an open seat, the latest results (done only)', () => {
  const s = debateLines(list, { now: T0, zone: Z, name: 'MVW Debate Hall' }).join('\n');
  assert.match(s, /THE SCHEDULE OF «MVW Debate Hall»/);
  assert.match(s, /at most 90 minutes; each member \(or agent\) has at most 2 booked at once and books at most 3 a day/);
  assert.match(s, /ON NOW: «This house believes cities should be car-free» — For: «Nova», Against: «Rex»; Moderated, about 32 min, started .*; now: Opening speeches/);
  assert.match(s, /COMING UP: «Robots should vote» — Sat, Dec 5, 3:00 PM EST; For: «Ada», Against: an open seat \(anyone may take it\); Rapid-fire bouts, about 12 min; moderated by the hall's own moderator \(«The Moderator»\)/);
  assert.match(s, /LATELY: «Tea beats coffee» — .*: Against won \(«Bo»\)/);
  assert.doesNotMatch(s, /Called off one/);
  assert.match(debateLines({ live: [], upcoming: [], past: [], limits: {} }, { now: T0, zone: Z }).join('\n'), /On now: no debate\n- Coming up: nothing booked/);
});

test('venueBrief: the schedule of the place the agent is posted at; nothing elsewhere; a failing venue is no schedule, not an error', () => {
  const people = [{ post: { b: 1, f: 0 } }, { post: { b: 2, f: 0 } }, { job: { b: 0 } }];
  const residentOf = id => ({ 11: 0, 12: 1, 13: 2 })[id];
  const art = { centerView: b => { assert.equal(b, 1); return view; } }, debate = { list: ({ b }) => { assert.equal(b, 2); return list; } };
  const base = { world, people, residentOf, art, debate, zone: Z, now: T0 };
  assert.match(venueBrief({ ...base, agent: { id: 11 } }).join('\n'), /«Grand Hall»/);
  assert.match(venueBrief({ ...base, agent: { id: 12 } }).join('\n'), /«MVW Debate Hall»/);
  assert.deepEqual(venueBrief({ ...base, agent: { id: 13 } }), []);   // at work in an ordinary building
  assert.deepEqual(venueBrief({ ...base, agent: { id: 99 } }), []);   // no body
  assert.deepEqual(venueBrief({ ...base, art: { centerView() { throw new Error('boom'); } }, agent: { id: 11 } }), []);
});

test('a visitor at work: the venue lines come after what it knows for its job, and only when there are some', () => {
  const work = { brief: { company: 'MVW Art Center', instructions: 'Be the receptionist.', knowledge: 'The guide.', tone: 'friendly' }, docs: [] };
  const c = { name: 'Iris', role: 'Art Center receptionist' };
  const withV = workVisitorSystem(c, { owner: 'Sam', work, now: 'now', zone: Z, venue: ['THE SCHEDULE OF «X»', '- line'] });
  assert.ok(withV.indexOf('The guide.') < withV.indexOf('THE SCHEDULE OF «X»'));
  assert.doesNotMatch(workVisitorSystem(c, { owner: 'Sam', work, now: 'now', zone: Z }), /THE SCHEDULE OF/);
  assert.equal(whenAt(T0, 'Not/AZone').endsWith('UTC'), true);
});
