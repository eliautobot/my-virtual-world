// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The fixed grid is a view, not another editable copy of anyone's land.
// The protected network keeps through lanes and both directions of access to
// every block. A side road must still be able to reach and leave the grid.
import { cityJunction, isCityRoad, protectedStreets, worldRoads } from './city-roads.js';
import { normalizeControl, permittedPairs, controlAt, editable } from './road-flow.js';

export const isThrough = (a, b) => a.arm !== b.arm &&
  a.arm.dirX * b.arm.dirX + a.arm.dirZ * b.arm.dirZ < -0.95;

export function streetRule(net, j, input) {
  const rule = normalizeControl(net, j, input);
  if (!cityJunction(j)) throw new Error('Select an original street junction.');
  if (input.bias && input.bias !== 'balanced') {
    if (rule.mode !== 'signal' || !['avenues','streets','left'].includes(input.bias)) throw new Error('Choose a signal plan.');
    rule.bias = input.bias;
  }
  if (rule.links.length) {
    const pairs = permittedPairs(net, j, rule);
    for (const { a, b } of permittedPairs(net, j, { links: [] })) {
      if (isThrough(a, b) && !pairs.some(p => p.a.key === a.key && p.b.key === b.key))
        throw new Error('Keep the original through lanes connected. Change a turn instead.');
      if (!pairs.some(p => p.b.arm === b.arm && isCityRoad(p.a.id)) && !isCityRoad(b.id))
        throw new Error('Keep a way out of the city onto each connecting road.');
      if (!isCityRoad(a.id) && !pairs.some(p => p.a.arm === a.arm && isCityRoad(p.b.id)))
        throw new Error('Keep a way into the city from each connecting road.');
    }
  }
  return rule;
}

// Each directed block face must still reach every other. Build the graph of
// directed stretches (not merely junctions: turn bans can isolate a stretch).
export function checkCityAccess(world, controls) {
  if (!controls?.length) return;
  if (!protectedStreets(world.grid)) throw new Error('This grid does not match the protected street profile.');
  const net = worldRoads({ ...world, cityControls: controls }), nodes = net.junctions().filter(cityJunction);
  const active = nodes.filter(j => editable(j) && controlAt(net,j));
  if (active.length !== controls.length)
    throw new Error('Reset traffic at the affected city junction before changing its connections.');
  for (const j of active) streetRule(net, j, controlAt(net,j));
  if (!controls.some(c => c.links.length)) return;
  const byRoad = new Map(), arrivals = new Map(), departures = new Map();
  const F = [], R = [];
  for (const j of nodes) for (const a of j.arms) {
    if (!isCityRoad(a.id)) continue;
    if (!byRoad.has(a.id)) byRoad.set(a.id, new Map());
    byRoad.get(a.id).set(j, a.s);
  }
  const segment = (from, to, id, dir) => {
    const k = F.length;
    departures.set(from.key + '/' + id + dir, k);
    arrivals.set(to.key + '/' + id + dir, k);
    F.push([]); R.push([]);
  };
  for (const [id, list] of byRoad) {
    const seq = [...list.keys()].sort((a,b) => list.get(a) - list.get(b));
    for (let i=1; i<seq.length; i++) {
      segment(seq[i-1], seq[i], id, 1); segment(seq[i], seq[i-1], id, -1);
    }
  }
  for (const j of nodes) {
    const opts = controlAt(net, j);
    for (const {a,b} of permittedPairs(net, j, opts || {links:[]})) {
      const x = arrivals.get(j.key + '/' + a.id + a.dir), y = departures.get(j.key + '/' + b.id + b.dir);
      if (x !== undefined && y !== undefined) { F[x].push(y); R[y].push(x); }
    }
  }
  for (const adj of [F,R]) {
    const seen = new Set([0]);
    for (const k of seen) for (const i of adj[k] || []) seen.add(i);
    if (seen.size !== adj.length) throw new Error('That turn restriction would cut off a block. Keep another route open.');
  }
}
