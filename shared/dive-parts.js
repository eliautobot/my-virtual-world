// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Large dead swimmers yield saleable parts, not a second whole fish or a fishing-trip reward.
import { DIVE_SPECIES } from './dive-catch.js';

export const HARVEST_MS = 1150; // time at the body, after the server issues a ticket
export const HARVEST_REACH = 2; // chest to the point of contact, not the animal's centre

// Pod sizes mirror whale-routes.js. Calves are 67% of the leader's length;
// the large baleen whales travel alone. No pod member is a regular line catch.
const pods = [
  ['bottlenose', 'Bottlenose dolphin', 3.7], ['spinner', 'Spinner dolphin', 2.35],
  ['orca', 'Orca', 8.8], ['bluewhale', 'Blue whale', 39], ['humpback', 'Humpback whale', 23],
].map(([id, name, max]) => Object.freeze({
  id, name, min: max > 12 ? max : .67 * max, max, water: 'sea', minDepth: 0,
}));
// wildlife.js also draws independent coastal populations at ±15% of
// their configured size. Neither the little reef crab nor jelly variant
// ever exceeds the harvest threshold.
const coastal = [
  ['whale', 'Coastal humpback', 11], ['dolphin', 'Coastal dolphin', 2.4], ['sea-turtle', 'Sea turtle', 1.1],
].map(([id, name, size]) => Object.freeze({
  id, name, min: .85 * size, max: 1.15 * size, water: 'sea', minDepth: 0,
}));
export const HARVEST_SPECIES = Object.freeze([...DIVE_SPECIES.filter(s => s.max > 1.25), ...pods, ...coastal]);

// Each count is a sample, not the entire animal. Keep yields fixed per
// species so reported length never buys extra inventory.
const shark = { meat: 3, fin: 1, tooth: 3 }, marlin = { fillet: 3, bill: 1, fin: 1 };
const squid = { mantle: 2, tentacle: 2, ink: 1, beak: 1 };
const dolphin = { meat: 2, tooth: 2, blubber: 1 }, whale = { meat: 6, baleen: 2, blubber: 4 };
const yields = {
  pike: { fillet: 2, tooth: 2 }, hunter: { fillet: 2, scale: 3 },
  shark, blacktip: shark, bullshark: shark, hammerhead: shark,
  marlin, bluemarlin: marlin, ghostmarlin: marlin, yellowfin: { fillet: 4, fin: 2 },
  ray: { meat: 2, wing: 2, barb: 1 }, manta: { meat: 3, wing: 2, filter: 2 },
  streamer: { fillet: 2, crest: 1 }, oarfish: { fillet: 3, crest: 1 },
  coelacanth: { fillet: 2, fin: 2, scale: 3 }, sunfish: { meat: 2, fin: 2 },
  chimaera: { meat: 2, spine: 1, plate: 2 }, siphon: { gel: 3, float: 1 },
  angler: { meat: 3, tooth: 3, lure: 1 }, moray: { fillet: 4, fang: 2 },
  crab: { meat: 3, claw: 2, shell: 1 }, octopus: { tentacle: 8, eye: 2, flesh: 3, ink: 1, beak: 1 },
  'giant-squid': squid, abyssalsquid: squid,
  bottlenose: dolphin, spinner: dolphin, orca: { meat: 4, tooth: 2, blubber: 2 },
  bluewhale: whale, humpback: whale, whale, dolphin, 'sea-turtle': { shell: 1, meat: 2 },
};
const labels = { ink: 'ink sac', filter: 'filter plate', plate: 'tooth plate', gel: 'jelly', float: 'gas float' };
const recipes = new Map();
for (const s of HARVEST_SPECIES) {
  const parts = Object.entries(yields[s.id]).map(([part, count]) => Object.freeze({
    id: `part:${s.id}_${part}`, name: `${s.name} ${labels[part] || part}`, count,
  }));
  recipes.set(s.id, { species: s, parts: Object.freeze(parts) });
}

export function partsFor(id, metres) {
  const recipe = recipes.get(id);
  if (!recipe || !Number.isFinite(metres) || metres <= 1.25) return [];
  const { min, max } = recipe.species;
  // The same centimetre rounding allowance as other dive claims.
  return metres < min - .005 || metres > max + .005 ? [] : recipe.parts;
}
