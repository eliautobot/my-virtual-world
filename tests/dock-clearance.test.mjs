// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { DOCKS, toFrame } from '../shared/dock-layout.js';
import { boatSlips, moduleDecks, moduleBoxes } from '../shared/world-modules.js';
import { BOATS, newBoat, stepBoat, dockContacts } from '../shared/boat-model.js';
import { Harbour } from '../server/world/boats.js';
import { dockRoute, dockPoints } from '../server/sim/dock-walk.js';
const { boatGeometry, boatParts } = await import('../client/js/render/boat-models.js');

// Measure both actual rendered meshes, not just L/2: the motor and gearcase are behind the transom.
function extents(type) {
  let aft = 0, beam = 0, bow = 0;
  const v = new Vector3();
  for (const far of [false, true]) {
    const p = boatGeometry(type, far).attributes.position;
    for (const roll of [-.12, 0, .12]) for (const pitch of [-.12, 0, .12]) {
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const y = v.x * Math.sin(roll) + v.y * Math.cos(roll);
        const z = v.z * Math.cos(pitch) - y * Math.sin(pitch);
        beam = Math.max(beam, Math.abs(v.x * Math.cos(roll) - v.y * Math.sin(roll)));
        aft = Math.max(aft, -z); bow = Math.max(bow, z);
      }
    }
  }
  return { aft, beam, bow };
}

for (const [kind, K] of Object.entries(DOCKS)) {
  const type = K.boat, S = BOATS[type], m = { id: 'test', kind, x: 240, z: -53, y: 2, wy: 0, rot: .67 };
  const world = { worldModules: [m] }, slips = boatSlips(world);
  const walk = K.decks.find(d => d.kind === 'float'), fingers = K.decks.filter(d => d.kind === 'finger');
  test(kind + ': rocking boats clear the fascia and finger fittings; still boardable from the crew route', () => {
    const { aft, beam, bow } = extents(type);
    const players = { byId: new Map(), canPlay: () => true };
    const harbour = new Harbour({ world: () => world, players, waterAt: () => ({ level: 0 }) });
    for (const [i, slip] of slips.entries()) {
      const { s, f } = toFrame(m, slip.x, slip.z), id = i + 1;
      assert.ok(walk.s0 - .06 - (s + aft) > .15, 'clear water between motor and fascia');
      assert.ok(s - bow > fingers[i].s0, 'bow inside the slip');
      assert.ok(f - beam > fingers[i].f1 + .1, 'clear of fenders');
      assert.ok(f + beam < fingers[i + 1].f0 - .23, 'clear of the guide pile and cap');
      const end = dockPoints(m, dockRoute(kind, f)).at(-1);
      assert.ok(Math.hypot(end.x - slip.deck.x, end.z - slip.deck.z) < .01);
      players.byId.set(id, { ...end, id, ctx: -1, ver: 0 });
      harbour.board({ pid: id, readyState: 1, send() {} }, { id: slip.id });
      const b = harbour.boatOf(id);
      assert.equal(b?.id, slip.id);
      assert.ok(harbour.stepOff(b, b.pose), 'a finger reachable alongside');
    }
  });

  test(kind + ': outboard sweep stays inside its contact envelope; reversing stops before the float, then pulls away', () => {
    const { motor, motors } = boatParts(type), p = motor.attributes.position, axis = new Vector3(0, 1, 0), v = new Vector3();
    for (const mount of motors) for (const turn of [-1, -.5, 0, .5, 1]) {
      const offset = new Vector3(...mount.at);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyAxisAngle(axis, turn * S.turn.lock * .8).add(offset);
        assert.ok(-v.z < S.stern.aft && Math.abs(v.x) < S.stern.half);
      }
    }
    const rects = [...moduleDecks(world).filter(d => d.kind !== 'gang'), ...moduleBoxes(world)].map(r =>
      ({ ...r, hw: r.hw + .05, hd: r.hd + .05, c: Math.cos(r.rot), n: Math.sin(r.rot) }));
    const env = { water: pts => pts.map(() => m.wy), rects };
    const slip = slips[2], boat = newBoat(type, slip.x, slip.y, slip.z, slip.yaw);
    assert.equal(dockContacts(boat, rects).length, 0);
    const start = toFrame(m, boat.x, boat.z).s;
    for (let i = 0; i < 180; i++) {
      stepBoat(boat, { leverTo: -1 }, env, 1 / 60);
      assert.ok(toFrame(m, boat.x, boat.z).s + S.stern.aft < walk.s0, 'motor cannot cross into the float');
    }
    assert.ok(toFrame(m, boat.x, boat.z).s > start + .1, 'not immobilized');
    for (let i = 0; i < 360; i++) stepBoat(boat, { leverTo: 1 }, env, 1 / 60);
    assert.ok(toFrame(m, boat.x, boat.z).s + S.stern.aft < fingers[2].s0, 'clears the slip');
  });
}
