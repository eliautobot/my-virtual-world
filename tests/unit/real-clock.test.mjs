// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Administrator-selected in-world and real-time modes.
// shared/real-clock.js reads a zone's weekday and time; Sim.setMode switches (one world second a real second on real
// time, the zone's weekday and time, never back more than 12 hours; the world's own day length and speed come back);
// on real time there is no pause, speed or skip; Sim.syncReal keeps it to the zone; Sim.realClock restarts on it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { performance } from 'node:perf_hooks';
import { cleanZone, cleanReal, zoneNow, realReading, offsetFor, offsetLabel, BACK_LIMIT_S } from '../../shared/real-clock.js';
import { worldSeconds, hourAt, dayAt, mod } from '../../shared/constants.js';
import { generateWorld } from '../../server/world/generate.js';
import { generatePopulation } from '../../server/sim/population.js';
import { WorldIndex } from '../../server/sim/windex.js';
import { Sim } from '../../server/sim/sim.js';

const DAY = 86400;
// Saturday 12 December 2026, 15:30:00 in New York (EST, UTC−5) = 20:30:00 UTC
const SAT = Date.UTC(2026, 11, 12, 20, 30, 0);

test('zones: known ones in their canonical spelling, anything else refused', () => {
  assert.equal(cleanZone('America/New_York'), 'America/New_York');
  assert.equal(cleanZone('UTC'), 'UTC');
  assert.equal(cleanZone('Mars/Olympus'), '');
  assert.equal(cleanZone('../../etc/passwd'), '');
  assert.equal(cleanZone(42), '');
  assert.deepEqual(cleanReal({ tz: 'Nowhere/Land', offset: 99999 }, 'Europe/Paris'), { tz: 'Europe/Paris', auto: true, offset: 720 });
});

test('a zone\'s weekday and time of day, daylight saving included', () => {
  assert.deepEqual(zoneNow('America/New_York', SAT), { wd: 5, secs: 15.5 * 3600 });
  assert.deepEqual(zoneNow('UTC', SAT), { wd: 5, secs: 20.5 * 3600 });
  assert.deepEqual(zoneNow('Asia/Tokyo', SAT), { wd: 6, secs: 5.5 * 3600 });   // (already Sunday there)
  // 1 July: New York on daylight time (UTC−4)
  assert.equal(zoneNow('America/New_York', Date.UTC(2026, 6, 1, 16, 0, 0)).secs, 12 * 3600);
});

test('the reading: the zone\'s weekday and time, forward, or back by at most 12 hours', () => {
  const real = { tz: 'America/New_York', offset: 0 };
  // day 245 (a Monday in the world: day 0 is a Monday) at 06:14 → the next Saturday, 15:30
  const t = realReading(245 * DAY + 6 * 3600 + 14 * 60, real, SAT);
  assert.equal(mod(Math.floor(t / DAY), 7), 5);
  assert.equal(Math.floor(t / DAY), 250);
  assert.equal(mod(t, DAY), 15.5 * 3600);
  // a Saturday in the world already, at 18:00: back 2.5 hours to 15:30 the same day
  const sat18 = 250 * DAY + 18 * 3600;
  assert.equal(realReading(sat18, real, SAT), 250 * DAY + 15.5 * 3600);
  // never further back than 12 hours: a week on instead
  const t2 = realReading(251 * DAY + 10 * 3600, real, SAT);   // (Sunday 10:00 → Saturday 15:30 is 18.5 h back)
  assert.ok(t2 >= 251 * DAY + 10 * 3600 - BACK_LIMIT_S);
  assert.equal(Math.floor(t2 / DAY), 257);
  // the offset set by hand moves it (here past midnight: Sunday 01:30)
  const t3 = realReading(250 * DAY, { tz: 'America/New_York', offset: 600 }, SAT);
  assert.equal(mod(Math.floor(t3 / DAY), 7), 6);
  assert.equal(mod(t3, DAY), 1.5 * 3600);
});

test('a time set by hand becomes an offset within ±12 hours', () => {
  assert.equal(offsetFor('America/New_York', '17:00', SAT), 90);
  assert.equal(offsetFor('America/New_York', '09:15', SAT), -375);
  assert.equal(offsetFor('America/New_York', '03:00', SAT), 690);   // (11.5 h ahead, not 12.5 h back)
  assert.equal(offsetFor('America/New_York', '25:00', SAT), null);
  assert.equal(offsetFor('America/New_York', 'noon', SAT), null);
  assert.equal(offsetLabel(90), '+1 h 30 min');
  assert.equal(offsetLabel(-45), '−45 min');
  assert.equal(offsetLabel(0), '');
});

function city() {
  const world = generateWorld({ seed: 'real-clock', population: 120 });
  const people = generatePopulation(world, new WorldIndex(world), { population: 120, roster: [] });
  const sim = new Sim(world, people, { budgetMs: 1e9 });
  sim.clock = { ...sim.clock, dayBase: 245 * DAY + 6 * 3600 + 14 * 60, rate: 4 };
  sim.start();
  return sim;
}

test('switching to real time and back: day length, speed and time carry over; no pause, speed or skip meanwhile', () => {
  const sim = city(), events = [];
  sim.events.add(ev => events.push(ev));
  const info = sim.setMode({ mode: 'real', real: { tz: 'America/New_York', auto: true, offset: 0 } }, SAT);
  assert.equal(info.mode, 'real');
  assert.equal(sim.clock.dayScale, 1);
  assert.equal(sim.clock.rate, 1);
  assert.deepEqual(sim.clock.world, { dayScale: 16, rate: 4 });
  const t = sim.now();
  assert.equal(dayAt(sim.clock, t), 250);
  assert.ok(Math.abs(hourAt(sim.clock, t) - 15.5) < 0.01);
  assert.equal(events.at(-1).t, 'clock');
  assert.equal(events.at(-1).clock.mode, 'real');
  assert.equal(events.at(-1).clock.real.tz, 'America/New_York');
  // no pause, speed or skip on real time
  assert.equal(sim.setRate(0), false);
  assert.equal(sim.skipTo(9), false);
  assert.equal(sim.clock.rate, 1);
  // a zone changed while on it: the new zone's time
  sim.setMode({ mode: 'real', real: { tz: 'UTC', auto: false, offset: 0 } }, SAT);
  assert.ok(Math.abs(hourAt(sim.clock, sim.now()) - 20.5) < 0.01);
  assert.deepEqual(sim.clock.world, { dayScale: 16, rate: 4 }, 'the world\'s own day length and speed stay kept');
  // back to the world's own time: its day length and speed, from the time it reads now
  const before = worldSeconds(sim.clock, sim.now()), t0 = performance.now();
  sim.setMode({ mode: 'world' }, SAT);
  const ran = (performance.now() - t0) / 1000;   // (re-planning takes a moment, the world running at 4 × 16 meanwhile)
  assert.equal(sim.clock.mode, 'world');
  assert.equal(sim.clock.dayScale, 16);
  assert.equal(sim.clock.rate, 4);
  assert.equal(sim.clock.world, undefined);
  assert.equal(sim.clock.real.tz, 'UTC', 'the zone is remembered for next time');
  assert.ok(Math.abs(worldSeconds(sim.clock, sim.now()) - before) < 2 + ran * 64 + 1);
  assert.equal(sim.setRate(16), true);
  assert.equal(sim.clock.rate, 16);
});

test('a paused world comes back from real time running', () => {
  const sim = city();
  sim.setRate(0);
  sim.setMode({ mode: 'real', real: { tz: 'UTC' } }, SAT);
  sim.setMode({ mode: 'world' }, SAT);
  assert.equal(sim.clock.rate, 1);
});

test('real time keeps to the zone: drift set right quietly, a daylight-saving hour too; nothing on the world\'s own time', () => {
  const sim = city();
  assert.equal(sim.syncReal(SAT), 0, 'the world\'s own time is left alone');
  sim.setMode({ mode: 'real', real: { tz: 'America/New_York' } }, SAT);
  assert.equal(sim.syncReal(SAT), 0);
  // the same moment read 40 s later: the world is 40 s behind (as if its timer had lagged)
  const d = sim.syncReal(SAT + 40000);
  assert.ok(Math.abs(d - 40) < 1, `moved ${d}`);
  assert.ok(Math.abs(hourAt(sim.clock, sim.now()) - (15.5 + 40 / 3600)) < 0.01);
  // daylight saving ends (1 November 2026, 2:00 → 1:00): the clock goes back the hour with the zone
  const sim2 = city(), before = Date.UTC(2026, 10, 1, 5, 59, 0), after = Date.UTC(2026, 10, 1, 6, 1, 0);
  sim2.setMode({ mode: 'real', real: { tz: 'America/New_York' } }, before);
  assert.ok(Math.abs(hourAt(sim2.clock, sim2.now()) - (1 + 59 / 60)) < 0.01);
  const back = sim2.syncReal(after);
  assert.ok(Math.abs(back - (-3600 + 120)) < 2, `moved ${back}`);
});

test('a world saved on real time starts on it, at the zone\'s time now', () => {
  const saved = { ...Sim.defaultClock(), dayBase: 245 * DAY + 6 * 3600, mode: 'real', world: { dayScale: 16, rate: 2 } };
  const c = Sim.realClock(saved, { tz: 'America/New_York', auto: false, offset: 30 }, SAT);
  assert.equal(c.mode, 'real');
  assert.equal(c.dayScale, 1);
  assert.equal(c.rate, 1);
  assert.deepEqual(c.world, { dayScale: 16, rate: 2 });
  assert.deepEqual(c.real, { tz: 'America/New_York', auto: false, offset: 30 });
  const ws = worldSeconds(c, c.simBase);
  assert.equal(mod(Math.floor(ws / DAY), 7), 5);
  assert.ok(Math.abs(mod(ws, DAY) - 16 * 3600) < 2);
});
