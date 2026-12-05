// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Lamps that light the ground after dark besides the roads' own (2026-12-04, the product owner: a hall's lamp posts "at
// night ... don't light up. They should light up, shouldn't they?"): each source — a world module's renderer — gives the
// heads of its lamp posts ({ x, z, r? (m: its pool's radius), k? (its brightness at the head, 0–1) }), and they are merged
// into the island's light map with the roads' lamps (render/island-roads.js bakeLamps): the map every lit surface reads
// at night (render/mats.js lampLight) — the ground, the walls, the furniture — as it reads the street lamps'.
const sources = new Map();
let rebake = null, pending = false;
/** Source `key`'s lamp heads now (none: it has none). The light map is baked again once, after the current task. */
export function setLampHeads(key, heads) {
  const next = (heads || []).map(h => ({ x: Math.round(h.x * 10) / 10, z: Math.round(h.z * 10) / 10, ...(h.r ? { r: h.r } : {}), ...(h.k ? { k: h.k } : {}) }));
  const prev = sources.get(key);
  if (JSON.stringify(prev || []) === JSON.stringify(next)) return;
  if (next.length) sources.set(key, next); else sources.delete(key);
  if (rebake && !pending) { pending = true; queueMicrotask(() => { pending = false; rebake?.(); }); }
}
/** Every source's lamp heads. */
export const extraLampHeads = () => [...sources.values()].flat();
/** The light map's baker (render/island-roads.js): called again whenever a source's heads change. */
export function onLampHeadsChanged(fn) { rebake = fn; }
/** That baker gone (its layer disposed): no longer called — unless another took its place already. */
export function offLampHeadsChanged(fn) { if (rebake === fn) rebake = null; }
