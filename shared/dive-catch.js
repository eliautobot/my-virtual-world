// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Only local, animated swimmers. These are collectibles, never a fishing trip's
// priced catch. Bounds are the *rendered* spans in metres, not market lengths.
import { speciesOf } from './fish-species.js';

const list = [];
function add(id, name, min, max, water = 'sea', minDepth = 0) {
  // A ray can be shorter than the other large animals but always puts up a fight.
  const heavy = min > 1.85 || id === 'ray';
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
for (const [id, name, size] of [
  ['blue', 'Sapphire damsel', .39], ['sun', 'Sundrop butterfly', .39], ['dart', 'Jade sprat', .31],
  ['scout', 'Peach wrasse', .53], ['hunter', 'Copper jack', 1.18], ['ray', 'Starry eagle ray', 1.92],
  ['squid', 'Prism squid', .84], ['streamer', 'Ribbon giant', 5.9],
]) add(id, name, size * .78, size * 1.22);

// world-config/species: wildlife.js varies each size by up to fifteen percent.
for (const [id, name, size] of [
  ['fish', 'Jumping fish', .28], ['reef-fish', 'Reef fish', .32], ['marlin', 'Marlin', 3],
  ['manta', 'Manta ray', 4], ['shark', 'Shark', 3],
]) add(id, name, size * .85, size * 1.15, id === 'fish' ? 'lake' : 'sea');

// Giants in and above the vaults. Minimum diver depth allows for the reach
// of the line and the animal's span; the crown squid patrols above the roof.
for (const [id, name, size, depth] of [
  ['angler', 'Lantern maw anglerfish', 6.1, 30], ['moray', 'Honeycomb moray', 16, 30],
  ['octopus', 'Veil octopus', 15, 6], ['crab', 'Furnace crab', 12, 6], ['giant-squid', 'Crown squid', 24, 0],
]) add(id, name, size, size, 'sea', depth);

export const DIVE_SPECIES = Object.freeze(list);
