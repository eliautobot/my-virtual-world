// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eagleFlight, followPlan, footing, strideMotion } from '../client/js/render/fauna-travel.js';
import { outgoingWeight } from '../client/js/render/fauna-motion.js';
import { steer } from '../client/js/render/fauna-encounters.js';
import { fitStride, groundRig, tuck } from '../client/js/render/fauna-stride.js';
import { expressionMask } from '../client/js/render/fauna-expression.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url));
const json = path => JSON.parse(read(path));
const sp = id => json('shared/world-config/species/' + id + '.json');
const close = (actual, expected, tolerance = 1e-6) => assert.ok(Math.abs(actual - expected) < tolerance, actual + ' != ' + expected);

test('phase integrates displayed travel including pauses, irregular frame times and a changing pace', () => {
  const st = {}, c = { stride: .84 };
  let time = 3600, phase;
  for (const [dt, metres] of [[0, 0], [.016, .019], [.046, .166], [.03, 0], [.05, .008], [.08, .55]]) {
    time += dt;
    strideMotion(st, 1, c, metres, dt ? metres / dt : 1, time, .16, .2);
    const next = (st.off + time * st.rate + 1) % 1;
    if (phase != null) close((next - phase + 1.00000001) % 1, metres / c.stride);
    phase = next;
  }
  strideMotion(st, 2, c, .1, 4.2, time, .16, .2);
  close(outgoingWeight(st.prev, time + .1), 0);
  const w = outgoingWeight(st.prev, time + .03);
  strideMotion(st, 1, c, .01, .91, time + .03, .16, .2);
  close(outgoingWeight(st.prev, time + .03), 1 - w);
});

test('a late plan pivots first, then catches up at bounded speed; an actual teleport is not a stride', () => {
  const p = {}, dt = 1 / 60;
  followPlan(p, 0, 1, Math.PI, 0, dt, 0);
  let steps = 0;
  for (let i = 1; i <= 360; i++) {
    const t = i * dt, x = Math.min(4, t + 1.2);
    followPlan(p, x, 1, Math.PI, x < 4 ? 1 : 0, dt, t);
    if (p.travel) {
      close(Math.sin(p.yaw), 0); close(Math.cos(p.yaw), 1);
      assert.ok(p.travel <= 1.35 * dt + 1e-7);
      steps++;
    }
    if (i < 20) close(p.x, 0);
  }
  assert.ok(steps > 100);
  close(p.x, 4); close(p.travel, 0);
  followPlan(p, 1000, 2000, .5, 1.2, dt, 8);
  close(p.x, 1000); close(p.travel, 0);
  followPlan(p, 1000.16, 2000, .41, 8, dt, 8 + dt, true);
  close(p.x, 1000.16); close(p.yaw, .41);
});

test('feet span recovers an offset origin and follows the slope along and across travel', () => {
  const height = (x, z) => 5 + .23 * x - .15 * z;
  for (const scale of [.34, 1, 1.3]) for (const yaw of [0, 1.1, 2.5, Math.PI]) {
    const st = {}, c = Math.cos(yaw), s = Math.sin(yaw);
    close(footing(st, 7, 8, yaw, scale, [.91, -.15, .34], height, .02), height(7, 8));
    close(Math.tan(st.pitch), c * .23 + s * .15);
    close(Math.tan(st.bank), c * .15 - s * .23);
  }
});

const catalog = sp('index').species.map(sp).filter(s => s.tier === 'shared' || s.id === 'flamingo');
for (const id of ['tiger', 'white-tiger']) test(id + ': chin, cheeks and nose move as one skull at every LOD', () => {
  const path = 'client' + sp(id).asset, man = json(path), head = man.bones.indexOf('head');
  const file = read(path.replace(/\.json$/, '.bin')), buf = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  fitStride(man, buf);
  // Reference patches from the original sculpt, not the bone labels: most of the chin
  // used to be labelled neck2/neck3. Include the separate additive glance in the check.
  const patches = [
    [.685, .77, .22, .092], [.616, .78, .272, .04], [.762, .906, .28, .055],
    [.507, .84, .348, .035], [.699, .847, .013, .05], [.705, .944, .17, .06],
  ];
  for (const l of man.lods) {
    const p = new Float32Array(buf, l.pos, l.verts * 3);
    const s = new Uint8Array(buf, l.skin, l.verts * 4), w = new Uint8Array(buf, l.weight, l.verts * 4);
    const mask = expressionMask(man, { attributes: { aSkin: { array: s }, aWeight: { array: w } } });
    for (const [x, y, z, r] of patches) {
      let found = 0;
      for (let v = 0; v < l.verts; v++) {
        if (Math.hypot(p[v * 3] - x, p[v * 3 + 1] - y, p[v * 3 + 2] - z) >= r) continue;
        found++;
        for (let k = v * 4; k < v * 4 + 4; k++) if (w[k]) assert.equal(s[k], head, 'skull binding at vertex ' + v);
        assert.equal(mask[v * 4], 255, 'glance at vertex ' + v);
      }
      assert.ok(found, 'missing facial patch');
    }
    assert.ok(mask.some((n, k) => k % 4 === 0 && n > 0 && n < 255), 'neck still bends');
  }
});

for (const animal of catalog) test(animal.id + ': actual sole contacts keep pace, and bindings stay valid at every LOD', () => {
  const path = 'client' + animal.asset, man = json(path), { anim, clips, lods, bones } = man;
  assert.equal(groundRig(man), true);
  const file = read(path.replace(/\.json$/, '.bin')), buf = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  fitStride(man, buf);
  const rows = new Float32Array(buf, anim.offset, anim.bones * anim.frames * 12);
  assert.ok(rows.every(Number.isFinite));
  for (const lod of lods) {
    const skin = new Uint8Array(buf, lod.skin, lod.verts * 4), weights = new Uint8Array(buf, lod.weight, lod.verts * 4);
    assert.ok(skin.every(i => i < bones.length));
    for (let k = 0; k < weights.length; k += 4) assert.equal(weights[k] + weights[k + 1] + weights[k + 2] + weights[k + 3], 255);
  }
  // Measure the moving patch, not the label on the clip. Average bind vertices around each sole
  // actually assigned to this foot. Compare horizontal displacement on successive planted keys.
  const lod = lods[0], pos = new Float32Array(buf, lod.pos, lod.verts * 3);
  const skin = new Uint8Array(buf, lod.skin, lod.verts * 4), weights = new Uint8Array(buf, lod.weight, lod.verts * 4);
  const feet = bones.map((b, i) => /^(toes|fhoof|hhoof)\./.test(b) ? i : -1).filter(i => i >= 0);
  assert.equal(feet.length, man.feet ? 4 : 2);
  for (const bone of feet) {
    const sole = [];
    for (let v = 0; v < lod.verts; v++) {
      if (pos[3 * v + 1] > man.height * .025) continue;
      for (let j = 4 * v; j < 4 * v + 4; j++) if (skin[j] === bone && weights[j] === 255) sole.push(3 * v);
    }
    assert.ok(sole.length, bones[bone]);
    for (const clip of [clips.walk, clips.run, clips.trot].filter(Boolean)) {
      const x = [], y = [];
      for (let i = 0; i < clip.frames; i++) {
        const k = ((clip.start + i) * bones.length + bone) * 12;
        const at = (v, a) => pos[v] * rows[a] + pos[v + 1] * rows[a + 1] + pos[v + 2] * rows[a + 2] + rows[a + 3];
        x.push(sole.reduce((n, v) => n + at(v, k), 0) / sole.length);
        y.push(Math.min(...sole.map(v => at(v, k + 4))));
      }
      const floor = Math.min(...y), errors = [];
      assert.ok(floor > -.0001 && floor < .014 * man.height, 'foot reaches floor: ' + floor);
      for (let i = 0; i < clip.frames; i++) {
        const j = (i + 1) % clip.frames;
        if (Math.max(y[i], y[j]) < floor + .004 * man.height) errors.push(Math.abs(1 + (x[j] - x[i]) * clip.frames / clip.stride));
      }
      errors.sort((a, b) => a - b);
      assert.ok(errors.length >= 2 && errors[Math.floor(errors.length / 2)] < .1, bones[bone] + ' at ' + clip.start + ' slip ' + errors);
    }
  }
});

test('waterfowl tuck both fans along their own flank without changing flight or the swim loop length', () => {
  for (const id of ['duck', 'swan']) {
    const path = 'client' + sp(id).asset, man = json(path), { anim, clips, bones } = man;
    const bytes = read(path.replace(/\.json$/, '.bin'));
    const data = new Float32Array(bytes.buffer, bytes.byteOffset + anim.offset, anim.bones * anim.frames * 12);
    const start = clips.fly.start * anim.bones * 12, end = start + clips.fly.frames * anim.bones * 12;
    const flight = data.slice(start, end), swim = { ...clips.swim };
    tuck(man, data, [clips.swim, clips.rest]);
    assert.deepEqual(data.subarray(start, end), flight);
    assert.deepEqual(clips.swim, swim);
    for (let i = clips.swim.start; i < clips.swim.start + swim.frames; i++) {
      for (const side of ['L', 'R']) {
        const at = bone => (i * anim.bones + bones.indexOf(bone + '.' + side)) * 12;
        const a = at('wrist'), b = at('shoulder');
        assert.deepEqual(data.subarray(a, a + 12), data.subarray(b, b + 12));
        assert.ok(Math.abs(data[a + 2]) > .17, 'primaries swept back');
      }
    }
  }
});

test('waterfowl turn along the bank instead of reversing or staying frozen in an alarm', () => {
  for (const id of ['duck', 'swan']) {
    const g = { sp: sp(id), a: { lake: { x: 0, z: 0, y: 1, r: 12 } } };
    const m = { px: 11.98, py: 1, pz: 0, seen: 0, heading: 0, r: [.5, .5, .5, .5],
      mind: { startle: 0, until: 4, fx: 1, fz: 0, near: false } };
    let travelled = 0;
    for (let i = 1; i < 90; i++) {
      const now = i / 30, x = m.px, z = m.pz;
      m.mind.at = now;
      m.x = 4; m.z = 3; m.y = m.surface = 1;
      steer(g, m, 1 / 30, now, () => -4, () => true, 0);
      assert.ok(Math.hypot(m.x, m.z) <= 12.00001);
      if (id === 'swan' && now < 1.2) close(m.travel, 0);
      if (m.travel > .001) {
        const along = (m.x - x) * Math.cos(m.yaw) - (m.z - z) * Math.sin(m.yaw);
        assert.ok(along > .8 * m.travel, 'no backwards stroke');
        travelled += m.travel;
      }
    }
    assert.ok(travelled > 1, id);
  }
});

test('eagle circles clear a cliff without inheriting its steps, and resample after a terrain edit', () => {
  const { height, speed } = json('shared/world-config/species/eagle.json');
  for (const fps of [24, 60]) for (const radius of [90, 117.49, 160]) {
    let probes = 0;
    const m = { r: [0, 0, 0, .62] }, anchor = { x: 2, z: 5 };
    const cliff = (x, z) => { probes++; return x > 0 && z > 0 ? 510 : 125; };
    let last, pitch;
    for (let i = 0; i <= Math.ceil(2 * Math.PI * radius / speed * fps); i++) {
      const t = i / fps + 1780000000;
      eagleFlight(m, anchor, radius, height, speed, t, cliff, -2);
      assert.ok(m.y >= 510 + height[0] && m.y <= 510 + height[1]);
      if (i) {
        const climb = (m.y - last) * fps;
        assert.ok(Math.abs(climb) < 2.5);
        assert.ok(Math.abs(m.pitch - pitch) < .012 / fps);
        assert.ok(Math.abs(speed * Math.tan(m.pitch) - climb) < .004);
      }
      last = m.y; pitch = m.pitch;
    }
    assert.equal(probes, 32);
    m.ridge = null;
    eagleFlight(m, anchor, radius, height, speed, 30, () => 20, 0);
    assert.ok(m.y <= 20 + height[1]);
  }
});
