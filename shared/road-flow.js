// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Common vocabulary for construction, the junction diagram and BOTH traffic planners.
// Lanes run left to right in travel direction. A signed offset is relative to the
// driver, not to the order in which the road was drawn.
export const travelDir = r => r.reverse ? -1 : 1;
export const allows = (r, p, dir) => !p.oneWay || dir === travelDir(r);
export const speedOf = (r, p) => r.speedMph ? r.speedMph * 0.44704 : p.speedLimit;
export function lanesOf(p) {
  if (!p.oneWay) return p.lanes;
  const L = p.lanes[0];
  return p.oneWay === 1 ? [{ offset: 0, width: L.width * 2 }] : [{ ...L, offset: -L.offset }, L];
}
export const laneKey = (id, dir, index) => id + ':' + (dir > 0 ? 'f' : 'b') + index;
export const ownerRoad = j => j.key.split('@')[0].split('+')[0];
export const editable = j => j.arms.length >= 3 && j.arms.length <= 8 &&
  new Set(j.arms.map(a => laneKey(a.id, a.along, 0))).size === j.arms.length;
export const layoutKey = (net, j) => j.arms.map(a => a.id + ':' + a.along + ':' + a.profile + ':' + travelDir(net.get(a.id))).sort().join('|');
export function controlAt(net, j) {
  const rule = net.cityControls?.get(j.key) || net.get(ownerRoad(j))?.controls?.find(c => c.key === j.key);
  // A moved, widened or reversed approach must never inherit another lane's turn.
  return rule && editable(j) && rule.layout === layoutKey(net, j) ? rule : null;
}
export function defaultLink(turn, i, ni, k, nk) {
  if (turn === 'left') return i === 0 && k === 0;
  if (turn === 'right') return i === ni - 1 && k === nk - 1;
  return Math.min(i, nk - 1) === Math.min(k, ni - 1);
}
export function junctionLanes(net, j) {
  const incoming = [], outgoing = [];
  for (const a of j.arms) {
    const p = net.profileOf(a.id), r = net.get(a.id), lanes = lanesOf(p);
    for (const dir of [-a.along, a.along]) {
      if (!allows(r, p, dir)) continue;
      const into = dir !== a.along;
      lanes.forEach((lane, i) => (into ? incoming : outgoing).push({
        key: laneKey(a.id, dir, i), id: a.id, name: r.name || a.id, dir, i, n: lanes.length,
        arm: a, offset: lane.offset / 1e6 * (into ? -1 : 1),
      }));
    }
  }
  return { incoming, outgoing };
}
export function defaultExits(src, outgoing) {
  return outgoing.filter(dst => {
    const a = src.arm, b = dst.arm;
    if (a === b) return false;
    const straight = -a.dirX * b.dirX - a.dirZ * b.dirZ > Math.cos(0.45);
    const turn = straight ? 'straight' : a.dirZ * b.dirX > a.dirX * b.dirZ ? 'right' : 'left';
    return defaultLink(turn, src.i, src.n, dst.i, dst.n);
  }).map(d => d.key);
}
// A lane override replaces (doesn't add to) the automatic arrows for that lane.
export function permittedPairs(net, j, control) {
  const { incoming, outgoing } = junctionLanes(net, j), pairs = [];
  for (const a of incoming) {
    const exits = control.links.find(l => l.from === a.key)?.to || defaultExits(a, outgoing);
    for (const b of outgoing) if (exits.includes(b.key)) pairs.push({ a, b });
  }
  return pairs;
}
export function normalizeControl(net, j, input) {
  if (!j || !editable(j) || input.layout !== layoutKey(net, j)) throw new Error('This junction changed. Select it again.');
  const { mode, links } = input, { incoming, outgoing } = junctionLanes(net, j);
  if (!['auto', 'signal', 'stop', 'priority'].includes(mode)) throw new Error('Choose a traffic control.');
  if (!Array.isArray(links) || links.length > incoming.length) throw new Error('Invalid lane connections.');
  const rows = [];
  for (const l of links) {
    const a = incoming.find(q => q.key === l?.from);
    if (!a || rows.some(r => r.from === a.key) || !Array.isArray(l.to) || !l.to.length || l.to.length > outgoing.length ||
        l.to.some(k => !outgoing.some(b => b.key === k && a.arm !== b.arm))) {
      throw new Error('Every edited lane needs a valid exit on a different approach.');
    }
    rows.push({ from: l.from, to: [...new Set(l.to)] });
  }
  return { key: j.key, layout: input.layout, mode, links: rows };
}
