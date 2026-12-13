// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { VEHICLE_KINDS } from '../shared/vehicle-specs.js';
import { extraModels } from '../client/js/render/car-variants.js';
import { createVehicleAsset } from '../client/js/render/vehicle-assets.js';
import { accessPath, accessPose, ACCESS_SECONDS } from '../client/js/render/car-boarding.js';
import { cabinFit, cabinPose, writeCabin } from '../client/js/render/cabin-pose.js';
import { T } from '../client/js/render/charClips.js';
import { app, mul, inv } from '../shared/motion-math.js';
import { crowdBind } from '../shared/crowd-bind.js';

const cars = [...VEHICLE_KINDS, ...extraModels].filter(k => k.seats === 4 || k.seats === 2 || k.seats === 5).map(createVehicleAsset);
const file = name => new URL('../client/assets/' + name, import.meta.url);
const json = name => JSON.parse(fs.readFileSync(file(name + '.json')));
const present = name => fs.existsSync(file(name));

// Load the original animation rows, including the separately baked car clips.
// Asset-free distributions still exercise the palette and fallback tests.
function model(name, venue, grips) {
  const man = json(name), { frames, data } = man.anim;
  const bin = fs.readFileSync(file(name + '.bin'));
  const extra = venue ? fs.readFileSync(file(name + '.venue.bin')) : null;
  const words = frames * 65 * 12, rows = new Uint16Array(words + (extra?.byteLength || 0) / 2);
  rows.set(new Uint16Array(bin.buffer, bin.byteOffset + data.off, words));
  if (extra) rows.set(new Uint16Array(extra.buffer, extra.byteOffset, extra.byteLength / 2), words);
  const off = [], len = [];
  for (const c of man.clips) { off[T[c.name]] = c.off; len[T[c.name]] = c.len; }
  for (const c of venue?.clips || []) { off[T[c.name]] = frames + c.off; len[T[c.name]] = c.len; }
  return { man, grips: grips || man.grips, anim: { bindPoints: crowdBind(man) }, tex: { image: { data: rows } }, off, len };
}

test('whole-body scale and actual palm contact on each wheel at lock, centre and opposite lock', {
  skip: !present('chars/venue-clips.json') || !present('chars/m01.venue.bin'),
}, () => {
  const venue = json('chars/venue-clips'), { grips } = json('chars/extra-clips');
  for (const [id, measures] of Object.entries(venue.seated)) {
    const d = model('chars/' + id, venue, grips[id]);
    for (const car of cars) for (const [H, B] of [[1, 1], [.85, .85], [1.12, 1.2], [1.12, .85], [.85, 1.2]]) {
      const seat = car.seats[0], w = seat.wheel;
      const fit = cabinFit(seat, true, { model: d, m: measures.car_drive, H, B });
      assert.ok(fit && fit.k <= 1 && fit.y + (fit.m.top - fit.settle) * fit.sy < seat.lining);
      let steady;
      for (const turn of [-1.05, -.9, 0, .9, 1.05]) {
        const p = cabinPose(seat, fit, 0, turn);
        // Measure the posed rig, not the requested recline. A straight
        // road and both extremes of lock must share the same relaxed torso.
        const hip = p.at(1), neck = p.at(38), head = p.at(39);
        const pitch = Math.atan2((neck[2] - hip[2]) * fit.sz, (neck[1] - hip[1]) * fit.sy);
        assert.ok(pitch < .055 && pitch > -.16, id + ': torso pitch ' + pitch);
        const crown = fit.y + (head[1] + fit.m.top - fit.r.head[1]) * fit.sy;
        assert.ok(crown < seat.lining - .016, id + ': headroom');
        if (steady) assert.ok(neck.every((v, i) => Math.abs(v - steady[i]) < 1e-6), id + ': shifting with steering');
        steady = neck;
        for (const s of [1, -1]) {
          const hand = mul(p.M[s === 1 ? 17 : 44], d.grips[s === 1 ? 'L' : 'R']);
          const [x, y, z] = app(hand, [0, .023, .018]);
          const a = .36 + s * turn, r = w.r === .172 ? .168 : w.r - .014;
          const error = Math.hypot(fit.x + x * fit.sz - w.x - s * r * Math.cos(a),
            fit.y + y * fit.sy - w.y - r * Math.sin(a), fit.z + z * fit.sz - w.z);
          assert.ok(error < .02, id + ': grip missed by ' + error);
        }
      }
      if (!car.seats[2]) continue;
      const rear = car.seats[2], back = cabinFit(rear, false, { model: d, m: measures.car_ride, H, B });
      const passenger = cabinPose(rear, back, .5, 0);
      for (const j of [2, 7]) assert.ok(passenger.at(j)[2] * back.sz + back.z <= rear.kneeStop);
    }
  }
});

test('both modular bodies: opposing doors, both rows, independent steps, tuck and smooth wrist release', {
  skip: !present('crowd/male.bin') || !present('crowd/female.bin'),
}, () => {
  for (const sex of ['male', 'female']) {
    const d = model('crowd/' + sex);
    for (const car of cars) for (const seat of car.seats) {
      const m = d.man.seated[seat.wheel ? 'car_drive' : 'car_ride'];
      const fit = cabinFit(seat, !!seat.wheel, { model: d, m, H: 1, B: 1 });
      assert.ok(fit.k >= .9 && fit.k <= 1);
      if (seat.wheel && seat.lining - seat.top > .87) assert.equal(fit.k, 1);
      if (seat.wheel) {
        const driver = cabinPose(seat, fit, 0, 0);
        assert.ok(driver.at(38)[2] < driver.at(1)[2], sex + ': neck behind hips');
      } else assert.equal(fit.recline, 0);
      const point = { x: -seat.side * 1.6, y: 0, z: 0 };
      const route = accessPath(seat, point, seat.carHalfLength || 2.4, car.motion.hinges);
      assert.ok(route.duration < 5);
      const inner = seat.side > 0 ? 8 : 3, outer = 11 - inner;
      let last, lead = false, trail = false;
      for (let i = 0; i <= 120; i++) {
        const q = accessPose(route, route.approach + ACCESS_SECONDS * i / 120, seat, fit);
        const p = cabinPose(seat, fit, .5, 0, q);
        if (p.at(inner)[1] - p.at(outer)[1] > .1 && q.open > .99) lead = true;
        if (lead && p.at(outer)[1] - p.at(inner)[1] > .045 && q.open > .99) trail = true;
        if (i === 60) assert.ok(q.tuck > .95);
        if (last) for (const j of [17, 44]) {
          const R = mul(p.M[j], inv(last.M[j]));
          assert.ok(R[0] + R[5] + R[10] > 2, 'abrupt wrist flip at sample ' + i);
        }
        last = p;
      }
      assert.ok(lead && trail, 'both feet must clear the sill in sequence');
      const seated = cabinPose(seat, fit, .5, 0);
      assert.deepEqual(last.M, seated.M);
    }
  }
});

test('pose rows survive growth, reuse after reset, and leave unrigged characters on the normal path', () => {
  assert.equal(cabinFit(cars[0].seats[0], true, { m: {} }), null);
  const rows = { count: 0, uniform: { value: null } };
  for (let i = 0; i < 10; i++) {
    const M = Array.from({ length: 65 }, () => Array(12).fill(i + 1));
    assert.equal(writeCabin(rows, { M }), -1 - i);
  }
  const tex = rows.uniform.value;
  for (let i = 0; i < 10; i++) assert.equal(tex.image.data[i * 65 * 12 + 779], i + 1);
  rows.count = 0;
  writeCabin(rows, { M: Array(65).fill(Array(12).fill(25)) });
  assert.equal(tex, rows.uniform.value);
  assert.equal(tex.image.data[0], 25);
  tex.dispose();
});
