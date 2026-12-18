// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Dock appraisal. Each number is a species budget in VC, not a price per
// part. Rarity sets the bracket; shoal density, escape speed, defensive
// attacks, endurance and the difficulty of reaching a den set the spread.
// Never scale dive payouts by the length or weapon reported by a client.
const brackets = {
  common: {
    dart: .35, bluegill: .4, fish: .45, blue: .5, sun: .55, 'reef-fish': .6,
    perch: .65, scout: .8, grunt: .85, yellowtail: 1.35, batfish: 1.45,
    triggerfish: 1.65, largemouth: 1.8, rainbow: 2,
  },
  uncommon: {
    smallmouth: 2.4, brook: 2.6, pompano: 2.8, leaffish: 3, mutton: 3.4, hogfish: 3.6,
    redgrouper: 4, squidreef: 4.25, hunter: 4.5, hatchet: 4.75, squid: 5, lionfish: 5.5,
    cuttle: 6, pike: 6.5, 'sea-turtle': 8, dolphin: 10, spinner: 12, blacktip: 18,
  },
  rare: {
    comb: 7, nautilus: 8, viperfish: 9, isopod: 10, dragonfish: 12, grenadier: 13,
    scotoplanes: 14, chimneyshrimp: 15, ray: 16, gulper: 18, bottlenose: 19,
    chimaera: 20, sunfish: 22, manta: 24, shark: 28, marlin: 30, streamer: 34,
    yellowfin: 38, bullshark: 52,
  },
  epic: {
    yeti: 22, dumbo: 26, coelacanth: 32, siphon: 40, oarfish: 60, bluemarlin: 76,
    hammerhead: 88, angler: 100, crab: 120, moray: 142, octopus: 165, orca: 220,
  },
  legendary: {
    ghostmarlin: 185, abyssalsquid: 225, 'giant-squid': 280, whale: 350,
    humpback: 540, bluewhale: 800,
  },
};
const rates = new Map();
for (const [rarity, group] of Object.entries(brackets)) {
  for (const [id, vc] of Object.entries(group)) rates.set(id, Object.freeze({ rarity, value: Math.round(vc * 100) }));
}
export function diveRate(id) {
  const rate = rates.get(id);
  if (!rate) throw new Error('Missing dock appraisal: ' + id);
  return rate;
}

// A successful dissection is worth 25% more than landing the same species
// intact. Apportion across the complete yield, including duplicate pieces.
const weights = {
  meat: 10, flesh: 10, fillet: 14, blubber: 12, tooth: 7, scale: 4, fin: 22,
  bill: 35, wing: 18, barb: 27, filter: 12, crest: 36, spine: 28, plate: 15,
  gel: 10, float: 30, lure: 45, fang: 28, claw: 25, shell: 30, mantle: 18,
  tentacle: 12, eye: 22, ink: 26, beak: 40, baleen: 27,
};
export function partRates(id, parts) {
  const { rarity, value } = diveRate(id);
  const weight = p => weights[p.id.split('_').at(-1)];
  const units = parts.reduce((sum, p) => sum + p.count * weight(p), 0);
  if (!units) throw new Error('Unknown harvest part for ' + id);
  return parts.map(p => ({
    id: p.id, name: p.name, rarity, value: Math.round(value * 1.25 * weight(p) / units),
  }));
}

// Same eight directions and ranges for dive locations and rod grounds.
// Return the first ring touching land; 999 means beyond the last probe.
export function shoreRange(x, z, wet) {
  for (const r of [15, 35, 70, 120]) {
    for (let a = 0; a < 8; a++) {
      const t = a * Math.PI / 4;
      if (!wet(x + Math.cos(t) * r, z + Math.sin(t) * r)) return r;
    }
  }
  return 999;
}

// Persist bands only, never exact coordinates. Base catches can join
// older untagged inventory. A zone can never supply its own price.
export function catchZone(depth, shore) {
  const d = depth >= 220 ? 220 : depth >= 120 ? 120 : depth >= 50 ? 50 : depth >= 15 ? 15 : 0;
  const off = shore > 120 ? 120 : shore > 35 ? 35 : 0;
  return d || off ? { depth: d, offshore: off } : null;
}
export function canonicalZone(zone) {
  if (!zone || ![0, 15, 50, 120, 220].includes(zone.depth) || ![0, 35, 120].includes(zone.offshore)) return null;
  return zone.depth || zone.offshore ? { depth: zone.depth, offshore: zone.offshore } : null;
}
export function premium(zone) {
  return ({ 15: 10, 50: 25, 120: 40, 220: 55 }[zone?.depth] || 0)
    + ({ 35: 10, 120: 20 }[zone?.offshore] || 0);
}
export const adjustedValue = (cents, zone) => Math.round(cents * (100 + premium(zone)) / 100);
export function zoneLabel(zone) {
  const pct = premium(zone);
  if (!pct) return '';
  return [zone.depth && zone.depth + ' m+ deep', zone.offshore && zone.offshore + ' m+ offshore', '+' + pct + '%'].filter(Boolean).join(' · ');
}

// A stack that exceeds the rolling allowance can sell in instalments.
// Used by both the counter preview and the actual debit.
export function saleQty(qty, unit, left) {
  return unit > 0 ? Math.min(qty, Math.floor(left / unit)) : 0;
}
