// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Fishdex's species (2026-12-18, the product owner: the fish index "doesn't detect other species that I get during any
// other activity, like diving or just swimming around and grabbing a fish … it needs to detect all fishes captured, or
// mined", not only the fishing game's). Every fishing species (shared/fish-species.js) first, then the animals only met
// on a dive (shared/dive-catch.js DIVE_SPECIES): speared, netted, taken by hand, picked up, or harvested — the giants too
// big to land whole. A dive catch of a fishing species goes in on that species' own scale: the dive models are drawn at
// their rendered span, not a market length (shared/dive-catch.js), so its length is held within the species' range and
// its weight follows (fishing and diving share one record). An animal only met on a dive is measured by its length.
// Shared by the server (counts, records, badges: server/play/angler.js) and the browser (client/js/play/fishdex.js).
import { SPECIES, speciesOf, weightAt } from './fish-species.js';
import { DIVE_SPECIES, overLimit } from './dive-catch.js';

const VAULT = new Set(['angler', 'moray', 'octopus', 'crab', 'giant-squid']);   // the giants in and above the vaults
const rarityOf = d => VAULT.has(d.id) ? 'epic' : d.minDepth >= 100 ? 'rare' : d.heavy || d.minDepth >= 20 ? 'uncommon' : 'common';
/** The animals only caught on a dive: { id, name, water ('sea' | 'lake'), len [cm], dive: true, heavy, minDepth, rarity }.
 *  whole: 'always' | 'some' | 'never' — how often one is small enough to land whole (the rest are harvested). */
export const DIVE_ONLY = Object.freeze(DIVE_SPECIES.filter(d => !speciesOf(d.id)).map(d => Object.freeze({
  id: d.id, name: d.name, water: d.water === 'river' ? 'lake' : d.water, len: [Math.round(d.min * 100), Math.round(d.max * 100)],
  dive: true, heavy: d.heavy, minDepth: d.minDepth, rarity: rarityOf(d), legend: false,
  whole: overLimit(d.id, d.min) ? 'never' : overLimit(d.id, d.max) ? 'some' : 'always',
})));
/** Every species in the Fishdex, the fishing game's first. */
export const DEX_SPECIES = Object.freeze([...SPECIES, ...DIVE_ONLY]);
const BY_ID = new Map(DEX_SPECIES.map(s => [s.id, s]));
export const dexSpeciesOf = id => BY_ID.get(id) || null;
/** The fishing species a diver can catch too (their card says so). */
export const DIVE_TOO = Object.freeze(new Set(DIVE_SPECIES.filter(d => speciesOf(d.id)).map(d => d.id)));
/** A dive catch's Fishdex entry { species, cm, kg } (kg 0: measured by its length), or null for an animal not in it. */
export function diveEntry(id, cm) {
  if (!Number.isFinite(cm) || cm <= 0) return null;
  const s = speciesOf(id);
  if (s) { const L = Math.min(s.len[1], Math.max(s.len[0], cm)); return { species: id, cm: Math.round(L), kg: Math.round(weightAt(s, L) * 1000) / 1000 }; }
  return BY_ID.has(id) ? { species: id, cm: Math.round(cm), kg: 0 } : null;
}
