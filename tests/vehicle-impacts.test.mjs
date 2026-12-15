// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Use the central crossing of a wide, flat road: a zero-block island has no ground plane.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { LocalVehicleSim, LOCAL_STEP } from '../shared/vehicle-local.js';
import { VehicleDynamics } from '../shared/driving-classic/vehicle-dynamics.mjs';
import { streetItems } from '../shared/street-items.js';
import { hitRow, fromHitRow, hitStrength } from '../shared/vehicle-impacts.js';
import { ImpactRelay } from '../server/world/vehicle-impacts.js';
import { BodyDamage, dentFrame } from '../client/js/render/vehicle-damage.js';
import { impactSound, sourcePoint, playImpact } from '../client/js/audio/vehicle-impacts.js';

await R.init();
const rig = JSON.parse(readFileSync(new URL('../shared/vehicle-rigs.json', import.meta.url))).rigs[0];
const rotation = { x: 0, y: 0, z: 0, w: 1 };
function drive(kind, speed = 14) {
  const x = Math.sign(speed) * 9;
  const world = {
    grid: { nx: 2, nz: 2, bw: 50, bd: 50, road: 3700 },
    buildings: kind === 'wall' ? [{ x, z: 0, w: 2, d: 8, type: 'office' }] : [],
    trees: kind === 'tree' ? [[x, 0]] : [],
  };
  const sim = new LocalVehicleSim({ RAPIER: R, VehicleDynamics, world, rig, id: 900 });
  const events = [];
  try {
    sim.place({ x: 0, z: 0, y: 0, yaw: 0, v: speed, vx: speed, rotation });
    if (['person', 'player', 'car'].includes(kind)) {
      const car = kind === 'car';
      sim.setObstacles([
        {
          key: (car ? 'c' : kind === 'person' ? 'a' : 'p') + '12',
          kind: car ? 'car' : 'person',
          x,
          z: 0,
          y: car ? 0.9 : 0,
          hl: 2,
          hh: 0.7,
          hw: 0.9,
        },
      ]);
    }
    if (['bin', 'pole', 'hydrant'].includes(kind)) sim.statics.street.index.put({ kind, id: 4, x, z: 0, r: 0.15, top: 1 });
    sim.onImpact = (h) => events.push(h);
    for (let i = 0; i < 65; i++) sim.advance(LOCAL_STEP, kind === 'brake' ? { brake: 1, handbrake: true } : {});
    return { events, s: sim.cur };
  } finally {
    sim.dispose();
  }
}
test('only chassis contact counts, not braking or wheels riding the floor', () => {
  const { s, events } = drive('brake', 8);
  assert.ok(s.v < 4);
  assert.deepEqual(events, []);
});
for (const kind of ['tree', 'car', 'wall'])
  test('solid ' + kind + ' returns an actual point and a single high-energy impulse', () => {
    const { events, s } = drive(kind);
    assert.equal(events.length, 1);
    const h = events[0];
    assert.equal(h.kind, kind);
    assert.ok(h.nx > 0.97 && h.speed > 9 && h.x > 6.4 && h.x < 9.1);
    assert.ok(s.v < 2);
    if (kind === 'car') assert.equal(h.target, 12);
  });
test('reverse contact is heard and dents the back', () => {
  const h = drive('tree', -12).events[0];
  assert.ok(h.nx < -0.99);
  assert.equal(dentFrame({ x: -6, yaw: 0, z: 0 }, rig, h).z, -rig.halfLength);
});
for (const kind of ['bin', 'pole', 'hydrant', 'person', 'player'])
  test(kind + ' yields without repeated impulses, teleports or a full stop', () => {
    const { events, s } = drive(kind);
    assert.equal(events.length, 1);
    assert.equal(events[0].kind, kind);
    assert.equal(events[0].target, ['person', 'player'].includes(kind) ? 12 : 4);
    assert.ok(s.x > 11 && s.v > 8 && s.v < 13.8);
  });
test('street positions are cached by world, indexed and not duplicated', () => {
  const w = { grid: { nx: 4, nz: 4, bw: 70, bd: 70, road: 14 }, trees: [], buildings: [] },
    a = streetItems(w);
  assert.equal(a, streetItems(w));
  assert.ok(a.items.length > 20);
  for (const o of a.items) {
    const hits = [];
    a.index.near(o.x, o.z, 0.5, (p) => {
      if (p.id === o.id) hits.push(p);
    });
    assert.deepEqual(hits, [o]);
    assert.equal(a.items[o.id], o);
  }
});
const h = { id: 42, kind: 'car', target: 7, x: 2, y: 0.5, z: 0, nx: 1, nz: 0, speed: 12, scrape: false };
test('impact codec validates bounded optional rows', () => {
  const a = hitRow(h);
  assert.deepEqual(fromHitRow(42, a), h);
  for (const [i, n] of [
    [0, 99],
    [1, -1],
    [3, 1.1],
    [6, Infinity],
    [6, 800],
    [7, 3],
  ]) {
    const bad = [...a];
    bad[i] = n;
    assert.equal(fromHitRow(42, bad), null);
  }
  assert.equal(fromHitRow(42, {}), null);
});
test('front, rear and both sides remain directional in a chase view; bystanders use world position', () => {
  const c = { x: 3, z: -2, yaw: 0 },
    ear = { x: -4, y: 3, z: 2 };
  for (const [x, z] of [
    [2, 0],
    [-2, 0],
    [0, -1],
    [0, 1],
  ]) {
    const point = { ...h, x: c.x + x, z: c.z + z, nx: Math.sign(x), nz: Math.sign(z) },
      at = sourcePoint(ear, c, point);
    assert.equal(at.x - ear.x, x);
    assert.equal(at.z - ear.z, z);
    assert.equal(sourcePoint(ear, null, point).x, point.x);
    const d = dentFrame(c, rig, point);
    if (z) assert.equal(d.x, -z * rig.halfWidth);
    else assert.equal(d.z, Math.sign(x) * rig.halfLength);
  }
  const other = dentFrame({ x: 4, z: 0, yaw: Math.PI / 2 }, rig, h, true);
  assert.equal(other.x, rig.halfWidth);
});
test('light taps, crashes, scrapes and softer materials use distinct spatial samples', () => {
  const calls = [];
  const app = {
    sfx: { ready: true, listener: { x: 0, y: 2, z: 0 }, play: (name, o) => calls.push({ name, ...o }) },
    driving: { id: 42, driving: { x: 0, z: 0 } },
  };
  for (const speed of [1, 5, 15]) playImpact(app, { ...h, speed });
  assert.deepEqual(
    calls.map((c) => c.name),
    ['impact-tap', 'crash-light', 'crash-heavy']
  );
  assert.ok(calls.every((c) => c.spatialHit) && calls[0].gain < calls[1].gain && calls[1].gain < calls[2].gain);
  assert.equal(impactSound({ ...h, scrape: true }), 'impact-scrape');
  assert.equal(impactSound({ ...h, kind: 'person' }), 'impact-soft');
  assert.equal(hitStrength(200), 1);
});
test('damage follows a batch reorder, expires, and does not grow the shader buffers', () => {
  const d = new BodyDamage(),
    mark = { x: 1, y: 0.5, z: 0, nx: 1, nz: 0, power: 0.8, end: 91 };
  d.write(5, Array(10).fill(mark), 3);
  assert.equal(d.count.value, 4);
  d.begin();
  d.write(0, [mark], 8);
  assert.equal(d.count.value, 1);
  assert.equal(d.dents.value[3], 0);
  d.begin();
  d.write(1, [mark], 92);
  assert.equal(d.count.value, 0);
});
function relay() {
  const sends = [],
    a = { x: 0, y: 0, z: 0, yaw: 0, id: 42, vx: 12, vz: 0, inputAt: 1000, owner: {} },
    b = { id: 7, mode: 2, x: 4, y: 0, z: 0, yaw: 0 };
  const m = {
    at: 1100,
    all: new Map([
      [42, a],
      [7, b],
    ]),
    body: () => null,
    rig: () => ({ halfLength: 2, height: 1.5, halfWidth: 1 }),
    players: { groundY: () => 0, send: (ws, o) => sends.push({ ws, o }) },
    physics: {
      intersectionWithShape: () => null,
      intersectionsWithShape: (_p, _q, _s, visit) => visit({ hitKind: 'car', hitId: 7 }),
    },
  };
  return { r: new ImpactRelay(m, R), m, a, b, sends };
}
test('a measured loss moves a parked car without a hint, then friction stops it', () => {
  const { a, r, b } = relay();
  r.accept(a, { ...a, rotation, vx: 0 }, undefined, 1100);
  assert.equal(r.moving.size, 1);
  r.advance(1);
  assert.equal(r.moving.size, 0);
  assert.ok(b.x > 5 && b.x < 5.7);
  const x = b.x;
  r.advance(0.2);
  assert.equal(b.x, x);
});
test('a wheel stop anchors unsold dealer stock but not its new owner', () => {
  const { a, r, b } = relay();
  b.stockKey = 'dealer:apex';
  r.accept(a, { ...a, rotation, vx: 0 }, undefined, 1100);
  assert.equal(r.moving.size, 0);
  delete b.stockKey;
  b.personal = 14;
  r.accept(a, { ...a, rotation, vx: 0 }, undefined, 1150);
  assert.equal(r.moving.size, 1);
});
test('moving cars respect obstructions, ownership, ground changes and the mover cap', () => {
  for (const why of ['solid', 'occupied', 'slope', 'cap']) {
    const { a, b, m, r } = relay();
    if (why === 'solid') m.physics.intersectionWithShape = () => ({});
    if (why === 'slope') m.players.groundY = () => 0.5;
    if (why === 'occupied') b.driver = 9;
    if (why === 'cap') for (let i = 0; i < 8; i++) r.moving.set(i + 90, { b: { id: i + 90 } });
    r.push(a, a, b, 14, 0, 0, 0, 1100);
    assert.ok(!r.moving.has(7) || r.moving.size === 1);
    r.advance(0.5);
    assert.equal(b.x, 4);
  }
});
test('hints cannot nominate a shove or fake a distant collision, and only nearby observers hear a hit once', () => {
  const { a, b, r, sends } = relay(),
    view = { x: 0, z: 0 },
    ws = {};
  r.accept(a, a, [hitRow({ ...h, x: 100 })], 1100);
  assert.equal(r.sequence, 0);
  r.accept(a, a, [hitRow(h), hitRow(h)], 1300);
  assert.equal(r.sequence, 1);
  assert.equal(r.moving.size, 0);
  assert.equal(b.x, 4);
  for (const w of [a.owner, ws, ws]) r.stream(w, view, 1350);
  r.stream({}, { x: 110, z: 0 }, 1350);
  r.stream({}, view, 1800);
  assert.equal(sends.length, 1);
  assert.equal(sends[0].ws, ws);
  assert.deepEqual(sends[0].o, { t: 'vimpact', rows: [[42, ...hitRow(h)]] });
});
test('idle frames cost no packets, busy scenes have bounded output and expiry', () => {
  const { r, m, sends } = relay();
  r.stream({}, { x: 0, z: 0 }, 1000);
  assert.equal(sends.length, 0);
  for (let i = 0; i < 120; i++) r.publish({ ...h, id: 100 + i }, 1100, null);
  assert.equal(r.events.length, 64);
  r.stream({}, { x: 0, z: 0 }, 1150);
  assert.equal(sends[0].o.rows.length, 8);
  m.at = 1700;
  r.advance(0.016);
  assert.equal(r.events.length, 0);
});

import { matchFallen, breakable, streetCode } from '../shared/vehicle-impacts.js';
function curb(tree = true) {
  const { a, b, m, r, sends } = relay();
  m.all.delete(b.id);
  const changes = [];
  m.street = {
    fallen: new Set(),
    trees: [
      [2, 0, 2, 0.91],
      [2, 0, 3, 1.13],
    ],
    items: [
      { x: 2, z: 0, kind: 'pole' },
      { x: 4, z: 1, kind: 'bin' },
    ],
    colliders: [{ setEnabled: (value) => changes.push(value) }],
  };
  m.players.byId = new Map();
  const hit = { ...h, kind: tree ? 'tree' : 'pole', target: 0 };
  const row = hitRow(hit);
  const end = { ...a, vx: tree ? 0 : 10.8, rotation };
  return { a, b, m, r, sends, changes, hit, row, end };
}
test('small tree collider switches in both directions without rebuilding the world', () => {
  const w = {
    grid: { nx: 2, nz: 2, bw: 50, bd: 50, road: 3700 },
    buildings: [],
    trees: [
      [9, 0, 2, 0.88],
      [9, 4, 1, 1.1],
    ],
  };
  const sim = new LocalVehicleSim({ RAPIER: R, VehicleDynamics, world: w, rig, id: 900 });
  try {
    const st = sim.statics.street,
      n = sim.statics.bodies.length;
    matchFallen(st, new Set([-1, -2]));
    assert.equal(st.colliders[0].isEnabled(), false);
    assert.equal(st.colliders[1].isEnabled(), true);
    sim.place({ x: 0, z: 0, y: 0, yaw: 0, v: 14, vx: 14, rotation });
    let hits = 0;
    sim.onImpact = () => hits++;
    for (let i = 0; i < 60; i++) sim.advance(LOCAL_STEP, {});
    assert.equal(hits, 0);
    assert.ok(sim.cur.x > 11);
    matchFallen(st, new Set());
    assert.equal(st.colliders[0].isEnabled(), true);
    assert.equal(sim.statics.bodies.length, n);
  } finally {
    sim.dispose();
  }
});
test('mature trees, slow touches, glancing contacts and fake high speed rows cannot break anything', () => {
  const { r, m, a, row, hit } = curb();
  assert.equal(breakable(m.street, -2), null);
  assert.equal(breakable(m.street, 2), null);
  assert.equal(streetCode('wall', 1), 0);
  r.accept({ ...a, vx: 1 }, { ...a, vx: 0 }, [row], 1100);
  r.accept({ ...a, vx: 0, vz: 15 }, { ...a, vx: 0, vz: 15 }, [row], 1100);
  r.accept({ ...a }, { ...a, vx: 11.7 }, [row], 1100);
  r.accept({ ...a }, { ...a, vx: 0 }, [hitRow({ ...hit, scrape: true })], 1100);
  r.accept({ ...a }, { ...a, vx: 0 }, [hitRow({ ...hit, target: 1 })], 1100);
  assert.equal(r.down.size, 0);
});
for (const tree of [true, false])
  test(
    (tree ? 'tree' : 'lamp') +
      ' damage is shared once, late joiners see it, blocked respawns wait, and leaving the area clears state',
    () => {
      const { r, m, a, row, changes, sends, end } = curb(tree);
      const key = tree ? -1 : 1,
        life = tree ? 90000 : 60000;
      r.accept(a, end, [row], 1100);
      assert.ok(m.street.fallen.has(key));
      const ws = {},
        view = { x: 0, z: 0 };
      r.syncStreet(ws, view, 1110);
      r.syncStreet(ws, view, 1130);
      assert.equal(sends.length, 1);
      assert.deepEqual(sends[0].o, { t: 'vstreet', rows: [[key, 0, 10]] });
      r.syncStreet({}, view, 21000);
      assert.deepEqual(sends[1].o.rows, [[key, 0, 12000]]);
      r.syncStreet(ws, { x: 300, z: 0 }, 21000);
      assert.deepEqual(sends[2].o.rows, []);
      r.syncStreet(ws, view, 21900);
      assert.equal(sends[3].o.rows.length, 1);
      r.recover(life + 1099);
      assert.equal(r.down.size, 1);
      r.recover(life + 1100);
      assert.equal(r.down.size, 1);
      a.x = -20;
      m.players.byId.set(1, { x: 2, z: 0, ctx: -1 });
      r.recover(life + 3100);
      assert.equal(r.down.size, 1);
      m.players.byId.clear();
      r.recover(life + 5100);
      assert.equal(r.down.size, 0);
      assert.equal(m.street.fallen.size, 0);
      assert.deepEqual(changes, tree ? [false, true] : []);
      r.syncStreet(ws, view, life + 5300);
      assert.deepEqual(sends.at(-1).o.rows, []);
    }
  );
test('server contacts work without a pose hint and repeated hits do not reset the timer', () => {
  const { r, a, m, hit } = curb(true);
  a.driver = 7;
  r.record(hit);
  m.at += 2500;
  r.record(hit);
  assert.equal(r.down.size, 1);
  assert.equal(r.down.get(-1).until, 91100);
  assert.equal(impactSound({ ...hit, fracture: true }), 'impact-snap');
  assert.equal(impactSound({ ...hit, kind: 'pole', fracture: true }), 'impact-fall');
});
