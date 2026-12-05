// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Residential floor theme (shared/floor-themes.js, server/world/layouts.js residentialFloor; 2026-11-30, the product
// owner: "a new floor theme 'Residential' so that it makes the floor into flats/apartments"): in an office tower (its
// elevator by the front wall), a small office, a shop or café building (the elevator in a corner) and an apartment
// building, a floor laid out Residential is flats — each with a bed, a shower and a kitchen, reached from the elevator
// along the corridor, nothing over the elevator — laid out the same again from the same roll; the street floor, a floor
// that has flats and a building too shallow are refused.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateWorld } from '../../server/world/generate.js';
import { freshLevel } from '../../server/world/generate.js';
import { WorldIndex } from '../../server/sim/windex.js';
import { levelConnected, checkItem } from '../../shared/edit.js';
import { themeWhy, FLOOR_THEMES, hasFlats } from '../../shared/floor-themes.js';
import { CATALOG } from '../../shared/catalog.js';
import { bedsOf } from '../../server/sim/housing.js';
import { coreFor } from '../../server/world/layouts.js';

const world = generateWorld({ seed: 'residential-floors', population: 300 });
const pick = (want, extra = () => true) => world.buildings.find(B => B && !B.gone && B.floors >= 3 && want(B) && extra(B));

test('the theme is offered: Residential, flats, homes', () => {
  const t = FLOOR_THEMES.find(x => x.id === 'residential');
  assert.ok(t && t.flats && t.venue === null);
});

for (const [what, want] of [['an office tower', B => B.type === 'office' && B.w >= 16 && B.d >= 12], ['a small office', B => B.type === 'office' && (B.w < 16 || B.d < 12) && B.d >= 12],
  ['an apartment building', B => B.type === 'apartment'], ['a headquarters', B => B.type === 'hq']]) {
  test(`Residential in ${what}: flats with beds, showers and kitchens, reached from the elevator`, t => {
    const B = pick(want);
    if (!B) { t.skip(`no ${what} in this city`); return; }
    const f = 1, L = freshLevel(B, f, 12345, 'residential');
    assert.ok(hasFlats(L), 'it has flats');
    assert.equal(L.theme, 'residential');
    const W = { ...world, levels: [...world.levels, L] }, lv = W.levels.length - 1, B2 = { ...B, lv: B.lv.map((x, k) => (k === f ? lv : x)) };
    W.buildings = world.buildings.map(x => (x === B ? B2 : x));
    const idx = new WorldIndex(W);
    L.units.forEach((U, u) => {
      const ids = idx.unitItems(lv, u), uses = new Set(ids.flatMap(id => idx.slots(lv).get(id).slots.map(s => s.use)));
      assert.ok(uses.has('sleep'), `flat ${u + 1} has a bed`);
      assert.ok(uses.has('shower'), `flat ${u + 1} has a shower`);
      assert.ok(uses.has('fridge') || uses.has('cook'), `flat ${u + 1} has a kitchen`);
    });
    assert.ok(levelConnected(B2, f, L), 'every flat can be reached from the elevator');
    const core = L.items.find(it => CATALOG[it.t]?.fixed && /elevator/.test(it.t));
    assert.ok(core, 'the elevator is there');
    for (const it of L.items) if (it !== core && !CATALOG[it.t]?.fixed) assert.equal(checkItem(B2, f, L, it, it.id)?.startsWith('Overlaps the Elevator') ?? false, false, `${it.t} not over the elevator`);
    if (B.type !== 'apartment') assert.ok(bedsOf(W, idx) > bedsOf(world, new WorldIndex(world)), 'its beds are homes the city fills (server/sim/housing.js)');
    const again = freshLevel(B, f, 12345, 'residential');
    assert.deepEqual(again.units, L.units, 'the same roll, the same flats');
  });
}

test('refused: the street floor, a floor with flats, a building too shallow; other themes on flats are allowed (their people move out)', () => {
  const office = pick(B => B.type === 'office' && B.d >= 12), apt = pick(B => B.type === 'apartment');
  assert.match(themeWhy(office, 0, null, 'residential'), /street floor/);
  assert.equal(themeWhy(office, 1, null, 'residential'), null);
  assert.match(themeWhy(office, 1, { units: [{}] }, 'residential'), /flats already/);
  assert.equal(themeWhy(office, 1, { units: [{}] }, 'cafe'), null, 'a floor of flats may become a café (2026-12-03)');
  assert.equal(themeWhy(apt, 2, world.levels[apt.lv[2]], 'gallery'), null, 'an apartment building\'s floor too, as the Office Configurator allows');
  const shallow = { ...office, d: 10 }; shallow.core = coreFor(shallow);
  assert.match(themeWhy(shallow, 1, null, 'residential'), /shallow/);
  assert.match(themeWhy(apt, 2, world.levels[apt.lv[2]], 'residential'), /flats already/);
});
