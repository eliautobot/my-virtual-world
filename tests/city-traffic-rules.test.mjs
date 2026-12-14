// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The city's junction rules without gridlock (2026-12-13; the product owner: "I prefer the blocked vehicle rerouting, or if
// blocked for too long they just go past each other (through) ... should leave roadways without any capacity limits";
// "cars turn left from the far outside lane, that's incorrect they should turn left from the inside lane").
// - a left turn is made from the inside lane into the inside lane of a road with two lanes each way, a right turn and
//   straight on from the kerbside lane;
// - a left turn goes on its arrow, or on a plain green with the junction empty and nothing coming the other way;
// - a car standing with its nose just over a stop bar is still held by that bar's light;
// - a car held at a junction can take another way from there (not that turn), and new drives go round standing cars.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateWorld } from '../server/world/generate.js';
import { worldRoads, cityRoadSet } from '../shared/city-roads.js';
import { roadRoute, routePath, driveTimetable, LANE_CHANGE, DRIVE } from '../shared/car-route.js';
import { makeGrid } from '../shared/city.js';
import { pointAt, tangentAt } from '../shared/roads.js';
import { sigLight, sigOffset, HELD_PAST, SIG_CYCLE } from '../shared/constants.js';
import { gate, LEFT_GAP, headCode } from '../server/sim/city-boxes.js';

const world = generateWorld({ seed: 'city-traffic-rules', population: 0 }), g = makeGrid(world.grid);
const net = worldRoads(world), set = cityRoadSet(world.grid, world.roads || []), plans = set ? set.plans : new Map();
/** Signed distance of a point from the nearest road's centre line, + to the right of the way it goes; that road's lanes. */
function lateral(x, z, dx, dz) {
  const n = net.nearest(x, z, 30); if (!n) return null;
  const G = net.geometry(n.id), p = pointAt(G, n.s, {}), t = tangentAt(G, n.s, false), sgn = t.dx * dx + t.dz * dz >= 0 ? 1 : -1;
  return { off: -(x - p.x) * t.dz * sgn + (z - p.z) * t.dx * sgn, lanes: net.profiles[net.get(n.id).profile].lanes.length };
}
const routes = (() => {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, out = [];
  for (let k = 0; k < 4000 && out.length < 120; k++) {
    const pick = () => [g.minX + 25 + rnd() * (g.maxX - g.minX - 50), g.minZ + 25 + rnd() * (g.maxZ - g.minZ - 50)];
    const [ax, az] = pick(), [bx, bz] = pick(); if (Math.hypot(ax - bx, az - bz) < 250) continue;
    const legs = roadRoute(net, ax, az, bx, bz, { grid: g }), R = legs && routePath(net, legs, { plans, grid: g });
    if (R?.stops.length) out.push(R);
  }
  return out;
})();
const atS = (R, s) => { let k = 1; while (k < R.S.length - 1 && R.S[k] < s) k++; return k; };
/** The way the path heads at arc length s: { dx, dz }. */
function headAt(R, s) { const k = atS(R, s), dx = R.pts[2 * k] - R.pts[2 * k - 2], dz = R.pts[2 * k + 1] - R.pts[2 * k - 1], L = Math.hypot(dx, dz) || 1; return { dx: dx / L, dz: dz / L }; }
function laneAt(R, s) {
  const k = atS(R, s), dx = R.pts[2 * k] - R.pts[2 * k - 2], dz = R.pts[2 * k + 1] - R.pts[2 * k - 1], L = Math.hypot(dx, dz) || 1;
  return lateral(R.pts[2 * k - 2], R.pts[2 * k - 1], dx / L, dz / L);
}

test('a left turn from the inside lane, into the inside lane; right turns, straight on and U-turns from the kerbside lane', () => {
  assert.ok(routes.length >= 60, `routes across the city: ${routes.length}`);
  const at = { left: [], right: [], straight: [], uturn: [] }, out = [];
  for (const R of routes) for (const st of R.stops) {
    const h0 = headAt(R, st.s - 1), h1 = headAt(R, st.s + 30), turn = st.turn === 'left' && h0.dx * h1.dx + h0.dz * h1.dz < -0.7 ? 'uturn' : st.turn;
    const q = laneAt(R, st.s - 1); if (q && q.lanes > 1) at[turn].push(q.off);
    if (turn === 'left') { const e = laneAt(R, st.s + 22); if (e && e.lanes > 1) out.push(e.off); }
  }
  assert.equal(at.uturn.filter(v => v < 3.5).length, 0, 'a U-turn swings wide, from the kerbside lane');
  const inside = a => a.filter(v => v < 3.5).length;
  assert.ok(at.left.length > 30 && inside(at.left) >= at.left.length * 0.95, `left turns from the inside lane: ${inside(at.left)} of ${at.left.length}`);
  assert.ok(at.right.length > 30 && inside(at.right) === 0, `right turns from the kerbside lane: ${at.right.length - inside(at.right)} of ${at.right.length}`);
  assert.ok(inside(at.straight) <= at.straight.length * 0.02, 'straight on in the kerbside lane');
  assert.ok(out.length > 30 && inside(out) >= out.length * 0.6, `just out of a left turn, the inside lane: ${inside(out)} of ${out.length}`);
  assert.deepEqual(Object.keys(LANE_CHANGE).sort(), ['after', 'before', 'over']);
});

/** A city junction's light for axis 0 at time t: the first moment ≥ t0 it shows `light`. */
function when(ix, light, t0 = 1000) { for (let t = t0; t < t0 + SIG_CYCLE; t += 0.25) if (sigLight(ix, t, 0) === light) return t + 0.1; throw new Error('no such light'); }
function leftAt(ix, now, { occupied = 0, oncoming = null } = {}) {
  const boxes = new Map(); if (occupied) boxes.set(ix, occupied);
  boxes.eta = new Map(); if (oncoming !== null) boxes.eta.set(ix * 4 + (headCode(0, 1) ^ 1), oncoming);
  const stop = { s: 100, kind: 'signal', turn: 'left', city: { ix, axis: 0 } };
  const c = { s: 100 - 2.3 - DRIVE.stopShort - 0.5, len: 4.6, v: 0, fx: 0, fz: 1, approach: { stop, ix, axis: 0 } };
  const traffic = { cityBlocks: boxes, city: { stop: 12, offsets: [1.8, 5.2] }, g };
  return gate(traffic, c, { route: { stops: [stop], plans: new Map() } }, { room: Infinity, v: 0 }, now);
}
test('a left turn goes on its arrow, or on a plain green with nothing coming the other way', () => {
  const ix = 5, green = when(ix, 2), arrow = when(ix, 3), red = when(ix, 0);
  assert.equal(leftAt(ix, green).room, Infinity, 'plain green, junction empty, nothing coming: goes');
  assert.equal(leftAt(ix, green, { oncoming: LEFT_GAP - 2 }).by, 'light', 'a car coming the other way: waits');
  assert.equal(leftAt(ix, green, { oncoming: LEFT_GAP + 3 }).room, Infinity, 'one far off: goes');
  assert.equal(leftAt(ix, green, { occupied: 1 }).by, 'light', 'the junction not empty: waits');
  assert.equal(leftAt(ix, arrow, { oncoming: 1 }).room, Infinity, 'its arrow: goes (the other way is red)');
  assert.equal(leftAt(ix, red).by, 'light', 'red: waits');
  assert.equal(headCode(1, 0) ^ 1, headCode(-1, 0)); assert.equal(headCode(0, -1) ^ 1, headCode(0, 1));
  void sigOffset;
});

test('a car standing with its nose just over a stop bar is still held by its light', () => {
  const ix = 7, stopS = 60, carLen = 4.6;
  const path = { S: [0, 200], vmax: [12, 12], len: 200, stops: [{ s: stopS, kind: 'signal', city: { ix, axis: 0 }, turn: 'straight' }] };
  const red = when(ix, 0), green = when(ix, 2, red);
  const resume = { s: stopS - carLen / 2 + 0.9, v: 0 };   // (its nose 0.9 m over the bar, standing)
  const T = driveTimetable(path, red, { carLen, resume });
  const firstMove = T.ts[T.ks.findIndex(k => k > resume.s + 0.2)];
  assert.ok(firstMove >= green - 0.6, `moves off on green (${(firstMove - red).toFixed(1)} s after red began; green ${(green - red).toFixed(1)} s)`);
  const T2 = driveTimetable(path, red, { carLen, resume: { s: stopS - carLen / 2 + HELD_PAST + 1, v: 0 } });
  assert.ok(T2.ts[T2.ks.findIndex(k => k > stopS + HELD_PAST)] < green, 'well past it: on its way');
});

test('a car held at a junction can take another way (not that turn); new drives go round standing cars', () => {
  const R = routes.find(r => r.stops.some(st => st.key && st.turn !== 'straight'));
  assert.ok(R, 'a route with a turn');
  let tried = 0, rerouted = 0;
  for (const r of routes.slice(0, 40)) {
    const st = r.stops.find(x => x.turn !== 'straight'); if (!st) continue;
    const k = atS(r, st.s - 3), x = r.pts[2 * k], z = r.pts[2 * k + 1], n = r.pts.length;
    const legs = roadRoute(net, x, z, r.pts[n - 2], r.pts[n - 1], { grid: g, fixedPickup: true, avoid: { key: st.key, turn: st.turn } });
    const R2 = legs && routePath(net, legs, { plans, grid: g, kerbA: false });
    tried++;
    if (!R2) continue;
    const first = R2.stops.find(y => y.key === st.key);
    if (first && first.turn !== st.turn) rerouted++;
    else if (!first) rerouted++;
  }
  assert.ok(tried >= 10 && rerouted >= tried * 0.8, `another way from where it stands: ${rerouted} of ${tried}`);
  // a stretch with standing cars costs more: the route between two points changes when the way it took is slowed
  const r0 = routes[0], n0 = r0.pts.length, a = [r0.pts[0], r0.pts[1]], b = [r0.pts[n0 - 2], r0.pts[n0 - 1]];
  const base = roadRoute(net, a[0], a[1], b[0], b[1], { grid: g }), used = new Set(base.map(e => e.id + ':' + e.s0.toFixed(0)));
  const slowed = roadRoute(net, a[0], a[1], b[0], b[1], { grid: g, slow: e => (used.has(e.id + ':' + e.s0.toFixed(0)) ? 600 : 0) });
  assert.ok(slowed && slowed.some(e => !used.has(e.id + ':' + e.s0.toFixed(0))), 'goes round the slowed stretches');
});
