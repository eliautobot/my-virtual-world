// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Only local, animated swimmers. Dock sales are separate from fishing-trip
// scores. Bounds are the *rendered* spans in metres, not market lengths.
import { speciesOf } from './fish-species.js';

// The line can connect to an animal that cannot be lifted. Keep that
// distinction identical for the HUD, simulated divers and inventory.
export const TIDE_LIMIT = 2.5;
export const overLimit = (id, span) => span > TIDE_LIMIT || id === 'sunfish';
export const fightsLine = (id, span) => span > 1.85 || id === 'ray' || overLimit(id, span);

const list = [];
function add(id, name, min, max, water = 'sea', minDepth = 0) {
  // A ray can be shorter than the other large animals but always puts up a fight.
  const heavy = fightsLine(id, min);
  list.push(Object.freeze({ id, name, min, max, water, heavy, minDepth }));
}

// freshwater.js: these are specific to either a lake or a river run.
for (const id of ['perch', 'bluegill', 'largemouth', 'pike', 'rainbow', 'brook', 'smallmouth']) {
  const { name, len } = speciesOf(id);
  add(id, name, len[0] / 100, len[1] / 100, ['rainbow', 'brook', 'smallmouth'].includes(id) ? 'river' : 'lake');
}

// abyss-ecology.js: migrants and the small, nettable shoals.
for (const id of ['yellowtail', 'triggerfish', 'hogfish', 'redgrouper', 'mutton', 'grunt', 'pompano', 'squidreef']) {
  add(id, speciesOf(id).name, .37, id === 'yellowtail' || id === 'squidreef' ? 1.09 : .79);
}
for (const [id, min, max] of [
  ['blacktip', 2.42, 2.42], ['bluemarlin', 3.1, 5.1], ['yellowfin', 3.1, 5.1],
  ['hammerhead', 4.8, 7.4], ['bullshark', 4.8, 7.4], ['ghostmarlin', 5.5, 7.4], ['abyssalsquid', 6.9, 9.9],
]) add(id, speciesOf(id).name, min, max);

// ocean-residents.js: the little reef crab and jelly are not catches.
// Den bait includes a larger, 41 cm variant of the jade sprat.
for (const [id, name, size] of [
  ['blue', 'Sapphire damsel', .39], ['sun', 'Sundrop butterfly', .39], ['dart', 'Jade sprat', .31],
  ['scout', 'Peach wrasse', .53], ['hunter', 'Copper jack', 1.18], ['ray', 'Starry eagle ray', 1.92],
  ['squid', 'Prism squid', .84], ['streamer', 'Ribbon giant', 5.9],
]) add(id, name, size * .78, id === 'dart' ? .41 : size * 1.22);

// world-config/species: wildlife.js varies each size by up to fifteen percent.
for (const [id, name, size] of [
  ['fish', 'Jumping fish', .28], ['reef-fish', 'Reef fish', .32], ['marlin', 'Marlin', 3],
  ['manta', 'Manta ray', 4], ['shark', 'Shark', 3],
]) add(id, name, size * .85, size * 1.15, id === 'fish' ? 'lake' : 'sea');

// Slope fauna: the renderer varies each base span from 79 to 113%.
// Some species also have a second size in the cave galleries.
for (const [id, name, size, depth = 0, largest = size] of [
  ['leaffish', 'Leafy seadragon', 0.36],
  ['batfish', 'Longfin batfish', 0.42],
  ['cuttle', 'Broadclub cuttlefish', 0.53],
  ['nautilus', 'Chambered nautilus', 0.28, 40, 0.29],
  ['gulper', 'Pelican eel', 0.99, 176],
  ['hatchet', 'Silver hatchetfish', 0.158, 17],
  ['dragonfish', 'Black dragonfish', 0.39, 55, 0.42],
  ['coelacanth', 'West Indian Ocean coelacanth', 1.72, 55, 1.78],
  ['yeti', 'Yeti crab', 0.39, 250],
  ['grenadier', 'Rattail grenadier', 1.02, 155, 1.07],
  ['scotoplanes', 'Sea pig', 0.216, 220],
  ['chimneyshrimp', 'Vent shrimp', 0.17, 250, 0.185],
  ['comb', 'Bloody-belly comb jelly', 0.44, 42],
  ['siphon', 'Bathyphysa siphonophore', 5.25, 105],
  ['viperfish', 'Sloane’s viperfish', 0.58, 25],
  ['lionfish', 'Red lionfish', 0.46],
  ['oarfish', 'Giant oarfish', 8.55, 20],
  ['sunfish', 'Ocean sunfish', 2.46],
  ['dumbo', 'Dumbo octopus', 0.68, 130],
  ['isopod', 'Giant isopod', 0.64, 90],
  ['chimaera', 'Jade-eye chimaera', 1.73, 69],
]) add(id, name, .79 * size, 1.13 * largest, 'sea', depth);

// Giants in and above the vaults. Minimum diver depth allows for the reach
// of the line and the animal's span; the crown squid patrols above the roof.
for (const [id, name, size, depth] of [
  ['angler', 'Lantern maw anglerfish', 6.1, 30], ['moray', 'Honeycomb moray', 16, 30],
  ['octopus', 'Veil octopus', 15, 6], ['crab', 'Furnace crab', 12, 6], ['giant-squid', 'Crown squid', 24, 0],
]) add(id, name, size, size, 'sea', depth);

export const DIVE_SPECIES = Object.freeze(list);

// An inert catch can be lifted whole without the live hand-grab restrictions.
// Larger animals have a separate parts harvest and must never pay out both.
export const WHOLE_LIMIT = 1.25;
export const PICKUP_REACH = 1.65;
export const PICKUP_MS = 720;
const byId = new Map(list.map(s => [s.id, s]));
export function canRecover(id, span) {
  const s = byId.get(id);
  return !!s && Number.isFinite(span) && span <= WHOLE_LIMIT &&
    span >= s.min - .005 && span <= s.max + .005;
}

// One hand can hold a small fish, not every small animal. Don't offer
// bare-hand grabs for stinging invertebrates, lionfish or giant variants.
const handFish = new Set([
  'blue','sun','dart','scout','fish','reef-fish','leaffish','batfish','hatchet','dragonfish','viperfish',
  'yellowtail','hogfish','redgrouper','mutton','grunt','pompano',
  'perch','bluegill','largemouth','rainbow','brook','smallmouth',
]);
export const HAND_REACH = 1.25; // metres from the swimmer's chest
export const canHandCatch = (id, span) => handFish.has(id) && span > 0 && span <= .5;
