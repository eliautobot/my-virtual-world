// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import * as THREE from 'three';
import { sense, steer, turn } from '../client/js/render/fauna-encounters.js';

const origin = { x: 0, y: 1, z: 0 };
const read = id => JSON.parse(readFileSync(new URL('../shared/world-config/species/' + id + '.json', import.meta.url)));
const pond = { lake: { x: 0, z: 0, y: 1, r: 32 } };
function actor(id, x, y = 1, a = origin) {
  const m = { x, y, z: 0, px: x, py: y, pz: 0, yaw: 0, seen: 0, surface: a.lake?.y, r: [.36, .35, .5, .8] };
  return { sp: read(id), a, members: [m], shown: 0 };
}
function step(g, dt = .05, now = .05, water = () => false) {
  const m = g.members[0];
  steer(g, m, dt, now, () => -5, water, 0);
  assert.ok(Number.isFinite(m.x + m.y + m.z + m.yaw));
  return m;
}

test('local hunt and counter-move; quarry lost once, not re-selected every frame', () => {
  const duck = actor('duck', 1, 1, pond), alligator = actor('alligator', -7, 1, pond);
  const g = [duck, alligator];
  assert.equal(sense(g, [], null, origin, 0), 2);
  const prey = step(duck), hunter = step(alligator);
  assert.equal(prey.action, 'flee'); assert.equal(hunter.action, 'stalk');
  assert.ok(prey.x > 1 && hunter.x > -7 && hunter.x < -6.95);
  hunter.seen = prey.seen = 3.5;
  sense(g, [], null, origin, 3.5); step(alligator, .05, 3.55);
  assert.equal(hunter.action, 'chase');
  duck.leaving = 3.6;
  sense(g, [], null, origin, 3.75);
  assert.equal(hunter.mind.target, 0); assert.ok(hunter.mind.cool > 10);
  duck.leaving = null;
  sense(g, [], null, origin, 4); assert.equal(hunter.mind.target, 0);
});

test('a bank, not distance alone, splits two ponds; swans display before retreating', () => {
  const bird = actor('swan', 0, 1, pond), fish = actor('fish', 1, 1, pond);
  const other = actor('otter', 3, 1, { lake: { x: 4, z: 0, r: 1, y: 1 } });
  sense([bird, fish, other], [], { x: -5, z: 0 }, origin, 0);
  assert.ok(!other.members[0].mind.target);
  assert.equal(step(bird).action, 'alert');
  sense([bird], [], { x: -1, z: 0 }, origin, .25);
  assert.equal(step(bird, .05, .3).action, 'flee');
  const edge = actor('duck', 31.99, 1, pond);
  sense([edge], [], { x: 28, z: 0 }, origin, 0);
  assert.ok(step(edge).x <= 32);
});

test('food webs cross cell edges but ignore unrelated species, high flyers and stale or distant threats', () => {
  for (const [hunter, prey, action] of [
    ['hawk', 'rabbit', 'swoop'], ['owl', 'songbird', 'swoop'], ['eagle', 'fish', 'swoop'],
    ['gull', 'crab', 'swoop'], ['dolphin', 'reef-fish', 'chase'], ['marlin', 'reef-fish', 'chase'],
    ['shark', 'reef-fish', 'chase'], ['otter', 'fish', 'chase'],
  ]) {
    const aerial = action === 'swoop', a = hunter === 'otter' ? pond : origin;
    const h = actor(hunter, -2, aerial ? 22 : -1, a), p = actor(prey, 1, aerial ? 1 : -1, a);
    sense([h, p], [], null, origin, 0);
    assert.equal(step(h).action, action, hunter);
    if (aerial) assert.ok(!p.members[0].mind.until, 'no alarm at cruising altitude');
    else assert.equal(step(p).action, 'flee', prey);
  }
  const turtle = actor('sea-turtle', 0, -2), manta = actor('manta', 1, -2);
  sense([turtle, manta], [], null, origin, 0);
  assert.ok(!turtle.members[0].mind.until);
  assert.equal(sense([turtle, manta], [], null, { x: 500, z: 0 }, 0), 0);
  assert.equal(sense([turtle, manta], [], null, origin, 4), 0);
});

test('shared fox triggers a freeze then a bounded sprint; a camera alone is not a threat', () => {
  const rabbit = actor('rabbit', 0), m = rabbit.members[0];
  const fox = { sp: read('fox'), pos: [{ x: -7, z: 0, y: 1, seen: 0 }] };
  sense([rabbit], [], null, origin, 0); assert.ok(!m.mind.until);
  sense([rabbit], [fox], null, origin, 0);
  assert.equal(step(rabbit).action, 'alert'); assert.equal(m.x, 0);
  assert.equal(step(rabbit, .05, .45).action, 'flee');
  assert.ok(m.x > .3 && m.x < .4);
  const x = m.x; step(rabbit, .05, .5, () => true);
  assert.equal(m.x, x);
  assert.ok(Math.abs(turn(Math.PI - .01, -Math.PI + .01, .5) - Math.PI) < 1e-7);
});

test('real frame path: continuous around the former loop of the world clock, even with fallback models', async t => {
  const hooks = registerHooks({ resolve(spec, ctx, next) {
    return next(spec.startsWith('/shared/') ? new URL('..' + spec, import.meta.url).href : spec, ctx);
  } });
  t.after(() => hooks.deregister());
  let level = 'normal', seconds = 1799999999;
  const species = ['duck', 'swan', 'fish'];
  Object.assign(globalThis, { window: { devicePixelRatio: 1 }, localStorage: { getItem: key => key === 'mvw.wildlife' ? level : null },
    matchMedia: () => ({ matches: false }), screen: { width: 1440, height: 1080 } });
  const { init } = await import('../client/js/render/wildlife.js');
  const { bus, S } = await import('../client/js/core/state.js');
  t.mock.method(globalThis, 'fetch', async url => ({ json: async () => {
    const id = url.split('/').pop().split('.')[0];
    if (id === 'index') return { species };
    const sp = read(id); delete sp.asset; return sp;
  } }));
  const lake = { position: origin, userData: { r: 180 } };
  const app = { cam: { target: origin }, stage: { q: { name: 'medium' }, scene: new THREE.Scene(), camera: { position: origin }, renderer: {} },
    net: { realNow: () => seconds }, terrain: { tiles: new Map(), lakes: [lake], params: { seaLevel: 0 }, pointHeight: () => -3 } };
  S.world = { worldId: 'pond' }; S.hour = 18;
  const warm = [];
  app.stage.renderer.compileAsync = () => assert.fail('must not compile the world for the canvas again');
  app.stage.compileForDrawing = async (camera, group) => { warm.push({ camera, group }); };
  await init(app);
  assert.equal(warm.length, 1);
  assert.equal(warm[0].camera, app.stage.camera);
  const built = warm[0].group;
  assert.equal(built.parent, app.stage.scene);
  assert.ok(built.children.some(m => m.name.startsWith('wildlife-')));
  assert.notEqual(built, app.stage.scene);
  const seen = new Map(), actions = new Set();
  for (let frame = 0; frame < 840; frame++) {
    seconds += 1 / 30; bus.emit('frame', 1 / 30, 5000 + frame * 1000 / 30);
    for (const g of app.wildlife.groups.values()) for (const m of g.members) {
      assert.ok(!m.hide);
      assert.ok(Math.hypot(m.x, m.z) <= g.a.lake.r + .001);
      if (seen.has(m)) {
        const [x, y, z] = seen.get(m);
        assert.ok(Math.hypot(m.x - x, m.z - z, m.y - y) < .26, g.sp.id + ' should never teleport');
      }
      seen.set(m, [m.x, m.y, m.z]); actions.add(m.action);
    }
  }
  assert.deepEqual(new Set([...app.wildlife.groups.values()].map(g => g.sp.id)), new Set(species));
  for (const act of ['dabble', 'feed', 'swim', 'leap']) assert.ok(actions.has(act), act);
  lake.userData.frozen = true; bus.emit('frame', .05, 34000); bus.emit('frame', .05, 36000);
  assert.equal(app.wildlife.groups.size, 0, 'ice clears the lake');
  level = 'off'; bus.emit('display', 'wildlife'); bus.emit('frame', .05, 37000);
  assert.equal(app.wildlife.count, 0);
});
