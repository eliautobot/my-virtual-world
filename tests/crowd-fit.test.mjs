// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { makeSkeleton } from '../client/dev/crowd-studio-skeleton.js';
import { T } from '../client/js/render/charClips.js';
import { seatFix } from '../client/js/render/seat-fix.js';
import { poseCrowd } from '../client/js/render/crowd-pose.js';
import { crowdBind } from '../shared/crowd-bind.js';
import { crowdFitPlan, fitCrowdBuffer } from '../shared/crowd-fit.js';
import { sleeveFit, sleeveStyle } from '../shared/sleeve-fit.js';
import { crowdSplit } from '../shared/crowd-split.js';
import { applyRig, normalizeTuning, plantClips, withClipFix } from '../shared/crowd-tuning.js';

const asset = file => fs.readFileSync(new URL('../client/assets/crowd/' + file, import.meta.url));
const read = file => JSON.parse(asset(file));
const fromHalf = THREE.DataUtils.fromHalfFloat;
const transform = (data, f, j, p) => {
  const o = 12 * (65 * f + j), v = i => fromHalf(data[o + i]);
  const row = i => v(i) * p[0] + v(i + 1) * p[1] + v(i + 2) * p[2] + v(i + 3);
  return new THREE.Vector3(row(0), row(4), row(8));
};

for (const sex of ['female', 'male']) {
  const man = read(sex + '.json'), bind = crowdBind(man);
  const anim = () => {
    const a = man.anim.data, buf = asset(sex + '.bin');
    return { data: new Uint16Array(buf.buffer, buf.byteOffset + a.off, a.len / 2), bones: man.bones,
      bindPoints: bind, clips: man.clips, frames: man.anim.frames, names: man.names };
  };
  test(sex + ': guide, handle and IK use the rendered cycle, frame blend, true root and seat transform', () => {
    const A = anim(), state = {}, scale = [0.9, 1.17], seat = seatFix(man);
    assert.equal(bind.length, 65);
    assert.ok(Math.abs(bind[0][1] + 0.058 - man.land.waist) < 0.000051);
    assert.equal(crowdBind({ ...man, crowd: false }), null);
    assert.equal(crowdBind({ ...man, land: {} }), null);
    assert.deepEqual(crowdBind({ ...man, land: {}, bindPoints: bind }), bind);
    assert.equal(crowdBind({ ...man, bindPoints: bind.map(() => [0, 0, 0]) }), null);
    assert.equal(crowdFitPlan({ ...man, names: man.names.toReversed(), bindPoints: bind }, 'whole'), null);
    const d = { anim: A, man, off: [], len: [] };
    for (const c of man.clips) { d.off[T[c.name]] = c.off; d.len[T[c.name]] = -c.len; }
    const C = { kinds: [{ d }], kindOf: [0], bodyScale: () => scale };
    const sk = makeSkeleton({ C, getState: () => state });
    sk.group.visible = true;
    for (const name of ['walk', 'run', 'sit_idle', 'hold_walk']) {
      const c = man.clips.findLast(x => x.name === name);
      for (const f of [0, c.len - 1, c.len]) {
        const mix = f === c.len ? 0 : 0.5;
        Object.assign(state, { clip: name, phase: (f + mix) / c.len });
        sk.update();
        for (const j of [0, 1, 2, 3, 13, 17, 44]) {
          const n = man.names[j].replace('mixamorig:', ''), handle = sk.frameOf(n), ik = sk.poseOf([n]);
          const sample = k => transform(A.data, c.off + k % c.len, j, bind[j]);
          const p = sample(f).lerp(sample(f + 1), mix);
          assert.ok(p.distanceTo(ik.pos[n]) < 1e-5);
          assert.ok(1 - Math.abs(ik.quat[n].dot(handle.quat)) < 1e-7);
          const [h, b] = scale;
          if (name === 'sit_idle') { p.y += seat[0] + seat[2] * (1 / h - 1); p.z += seat[1]; }
          p.multiply(new THREE.Vector3(h * b, h, h * b));
          assert.ok(p.distanceTo(handle.pos) < 1e-5, name + ' ' + n);
        }
      }
    }
    sk.reset(); assert.equal(sk.frameOf('Hips'), null);
  });

  test(sex + ': posture is reproducible, keeps foot contacts and preserves seated hand targets', () => {
    const A = anim(), tuning = normalizeTuning(read('tuning.json')), key = sex[0];
    const initial = JSON.stringify(tuning);
    plantClips(A);
    const src = A.data.slice(), old = { ...A, data: src.slice() };
    applyRig(old, tuning.rig[key], withClipFix(key, tuning.clips[key]));
    poseCrowd(A, key, tuning);
    const once = A.data.slice();
    A.data.set(src); poseCrowd(A, key, tuning);
    assert.ok(Buffer.from(once.buffer).equals(Buffer.from(A.data.buffer, A.data.byteOffset, A.data.byteLength)));
    assert.equal(JSON.stringify(tuning), initial);
    let delta = 0;
    for (const c of man.clips) {
      const seated = ['sit_idle', 'sit_work', 'sit_talk', 'car_drive', 'car_ride'].includes(c.name);
      for (let f = c.off; f < c.off + c.len; f += 3) {
        for (const j of [0, 3, 8, ...(seated ? [17, 44] : [])]) {
          const at = arr => transform(arr, f, j, bind[j]);
          delta = Math.max(delta, at(A.data).distanceTo(at(old.data)));
        }
        if (seated) for (const j of [14, 15, 16, 41, 42, 43]) {
          const end = b => transform(A.data, f, b, bind[j + 1]);
          assert.ok(end(j).distanceTo(end(j + 1)) < 0.005, c.name + ': continuous chain');
        }
      }
    }
    assert.ok(delta < 1e-6, 'no movement of contact targets');
    const w = man.clips.findLast(x => x.name === 'walk');
    assert.ok(transform(A.data, w.off, 38, bind[38]).distanceTo(transform(old.data, w.off, 38, bind[38])) > 0.001);
  });

  test(sex + ': fit both jacket sleeves around the arm without changing the body, skinning or cuffs', () => {
    // The studio writes the fit into its exports. Only the original packs need it again on load.
    const raw = asset(man.close.file);
    const load = plan => fitCrowdBuffer(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), plan);
    const plan = crowdFitPlan(man, 'close');
    const exported = crowdFitPlan({ ...man, made: { ...man.made, sleeveFit: 1 } }, 'close');
    assert.ok(exported.parts.every(p => !p.sleeve));
    assert.ok(crowdFitPlan(man, 'far').parts.every(p => !p.sleeve));
    if (man.made?.sleeveFit) return;
    const before = load(exported), after = load(plan);
    const same = (off, len) => Buffer.from(before, off, len).equals(Buffer.from(after, off, len));
    for (const part of plan.parts) {
      assert.ok(same(part.w, 4 * part.count) && same(part.j, 4 * part.count));
      assert.ok(same(part.idx, part.triangles * (part.wide ? 12 : 6)));
      if (part.cat !== 'top') assert.ok(same(part.pos, 12 * part.count));
    }
    const jacket = man.parts.top.find(t => /track jacket|varsity jacket/i.test(t.name)).close;
    const skin = man.parts.body[0].close;
    // Measure lateral span perpendicular to the bone's projected centre line, not the
    // sleeve's distance from the origin. A translated or shortened sleeve must not pass.
    function span(buf, L, arm, t) {
      const p = new Float32Array(buf, L.pos.off, 3 * L.verts);
      const j = new Uint8Array(buf, L.j.off, 4 * L.verts), w = new Uint8Array(buf, L.w.off, j.length);
      const b = arm + Math.floor(t), a = bind[b], e = bind[b + 1];
      let min = Infinity, max = -Infinity;
      for (let i = 0; i < L.verts; ++i) {
        const u = (p[3 * i + 1] - a[1]) / (e[1] - a[1]);
        if (Math.abs(u - t % 1) > 0.065) continue;
        let weight = 0;
        for (let k = 4 * i; k < 4 * i + 4; k++) if (j[k] >= arm && j[k] <= arm + 2) weight += w[k];
        if (weight < 122) continue;
        const x = (p[3 * i] - a[0] - u * (e[0] - a[0])) * (arm === 15 ? 1 : -1);
        min = Math.min(min, x); max = Math.max(max, x);
      }
      assert.ok(max > min);
      return { max, width: max - min };
    }
    for (const arm of [15, 42]) {
      for (const t of [0, 0.55, 1.4]) {
        const dim = t === 0 ? 'max' : 'width';
        const old = span(before, jacket, arm, t)[dim], now = span(after, jacket, arm, t)[dim];
        const bare = span(after, skin, arm, t)[dim];
        assert.ok(now > bare && now < old - (t > 1 ? 0.015 : 0.003), 'shoulder / biceps / forearm clearance');
      }
      span(after, jacket, arm, 1.9); // still reaches the wrist
    }
  });

  test(sex + ': float and byte weights agree; preserve gathered sleeves and leave the collar alone', () => {
    const a = bind[15], e = bind[16];
    const point = e.map((v, k) => a[k] + 0.7 * (v - a[k]));
    point[0] += 0.09;
    const sample = (name, unit, src = point) => {
      const p = src.slice();
      sleeveFit(bind, sex === 'female', unit)(p, 0, [15, 14, 0, 0], [unit * 0.6, unit * 0.4, 0, 0], 0, sleeveStyle(name));
      return p;
    };
    const regular = sample('Blouse', 1), puff = sample('Puff-sleeve blouse', 255);
    assert.deepEqual(regular, sample('Blouse', 255));
    assert.ok(regular[0] < puff[0] && puff[0] < point[0]);
    assert.deepEqual(sample('Armour', 1), point);
    assert.deepEqual(sample('Blouse', 1, bind[38]), bind[38]);
  });

  test(sex + ': walking ribs, seated hip folds and the base of the neck stretch less, without shrinking the body', () => {
    // Compare local edge lengths under identical animation matrices. This catches a cleared
    // mask, tightened shirt or corrected debug overlay hiding an unchanged skinning defect.
    const A = anim(), plan = crowdFitPlan(man, 'close'), part = plan.parts.find(p => p.cat === 'body');
    plantClips(A); poseCrowd(A, sex[0], normalizeTuning(read('tuning.json')));
    const raw = asset(man.close.file), before = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    const after = fitCrowdBuffer(before.slice(0), plan);
    const Index = part.wide ? Uint32Array : Uint16Array, ix = new Index(before, part.idx, part.triangles * 3);
    const xyz = new Float32Array(before, part.pos, part.count * 3);
    const rest = Array.from({ length: part.count }, (_, i) => new THREE.Vector3().fromArray(xyz, 3 * i));
    for (const [clip, center, halfWidth, limit] of [
      ['walk', bind[13][1], 0.1, 0.75], ['sit_idle', bind[1][1], 0.17, 0.97],
      ['cheer', bind[38][1], 0.063, 0.55], ['sit_work', bind[38][1], 0.063, 0.55],
    ]) {
      const edges = [], c = man.clips.findLast(x => x.name === clip);
      for (let i = 0; i < ix.length; i++) {
        const a = ix[i], b = ix[i % 3 === 2 ? i - 2 : i + 1], p = rest[a], q = rest[b], len = p.distanceTo(q);
        if (a < b && len >= 0.004 && len < 0.085 && Math.abs((p.y + q.y) / 2 - center) < 0.075 &&
            Math.abs((p.x + q.x) / 2) <= halfWidth) edges.push([a, b, len]);
      }
      assert.ok(edges.length > (center === bind[38][1] ? 20 : 100), clip + ': samples ' + edges.length);
      function strain(buf) {
        const joints = new Uint8Array(buf, part.j), weights = new Uint8Array(buf, part.w), values = [];
        for (let n = 0; n < 8; n++) {
          const frame = c.off + Math.floor(n * c.len / 8), posed = [];
          function position(i) {
            if (posed[i]) return posed[i];
            const p = rest[i].toArray(), q = new THREE.Vector3();
            for (let k = i * 4; k < i * 4 + 4; k++)
              if (weights[k]) q.addScaledVector(transform(A.data, frame, joints[k], p), weights[k] / 255);
            return (posed[i] = q);
          }
          for (const [a, b, len] of edges) values.push(Math.abs(position(a).distanceTo(position(b)) / len - 1));
        }
        return values.sort((a, b) => a - b)[Math.floor(0.95 * values.length)];
      }
      const initial = strain(before), fitted = strain(after);
      assert.ok(fitted < initial * limit, clip + ': local distortion ' + initial + ' → ' + fitted);
    }
  });

  test(sex + ': all heads match the neck seam and new coverage stays inside the upper sleeve', () => {
    // The shirt, body and head are loaded independently. Every common seam vertex
    // must move identically with every pose, including the level swaps at distance.
    const mid = bind[38][0], half = (bind[15][0] - bind[42][0]) / 2;
    for (const section of ['whole', 'close']) {
      const bytes = asset(section === 'close' ? man.close.file : sex + '.bin');
      const buf = fitCrowdBuffer(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), crowdFitPlan(man, section));
      const levels = part => section === 'close' ? [part.close] : part.lods;
      function seam(level) {
        const p = new Float32Array(buf, level.pos.off, level.verts * 3);
        const j = new Uint8Array(buf, level.j.off, level.verts * 4), w = new Uint8Array(buf, level.w.off, level.verts * 4);
        const map = new Map();
        for (let v = 0, o = 0; v < p.length; v += 3, o += 4) {
          if (Math.abs(p[v + 1] - bind[38][1]) > 0.065 || Math.abs(p[v] - mid) > half) continue;
          const influences = [];
          for (let k = o; k < o + 4; k++) if (w[k]) influences.push(j[k] + ':' + w[k]);
          map.set(p.subarray(v, v + 3).join(), influences.sort().join());
        }
        return map;
      }
      for (const [index, body] of levels(man.parts.body[0]).entries()) {
        const ring = seam(body);
        for (const head of man.parts.head) {
          let matches = 0;
          for (const [pos, joints] of seam(levels(head)[index])) if (ring.has(pos)) {
            assert.equal(joints, ring.get(pos), head.name + ' seam at ' + pos);
            matches++;
          }
          assert.ok(matches > 10, 'missing neck seam: ' + head.name);
        }
        const p = new Float32Array(buf, body.pos.off, body.verts * 3);
        const old = new Float32Array(bytes.buffer, bytes.byteOffset + body.cov.off, body.verts * 2);
        const cov = new Float32Array(buf, body.cov.off, body.verts * 2);
        for (let i = 0; i < body.verts; i++) {
          const y = p[3 * i + 1];
          if (Math.abs(p[3 * i] - mid) < half * 0.65 || y < bind[15][1] - 0.13 || y > bind[38][1] + 0.043)
            assert.equal(cov[2 * i], old[2 * i], 'coverage outside upper sleeve');
        }
      }
    }
  });

  test(sex + ': whole and split loads give identical fits; all levels stay finite and normalized', () => {
    const full = asset(sex + '.bin'), split = crowdSplit(man);
    const raw = full.buffer.slice(full.byteOffset, full.byteOffset + full.byteLength);
    const slices = ['near', 'far'].map(section => {
      const { list, size } = split[section], buf = new Uint8Array(size);
      for (const e of list) buf.set(full.subarray(e.src, e.src + e.len), e.off);
      fitCrowdBuffer(buf.buffer, crowdFitPlan(man, section));
      return { list, buf: Buffer.from(buf.buffer) };
    });
    for (const section of ['whole', 'close']) {
      if (section === 'close' && !man.close) continue;
      const bytes = section === 'whole' ? full : asset(man.close.file);
      const plan = crowdFitPlan(man, section);
      const out = fitCrowdBuffer(section === 'whole' ? raw : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), plan);
      let moved = 0, weighted = 0, errors = 0;
      for (const part of plan.parts) {
        const p = new Float32Array(out, part.pos, 3 * part.count), n = new Float32Array(out, part.nrm, p.length);
        const old = new Float32Array(bytes.buffer, bytes.byteOffset + part.pos, p.length);
        const j = new Uint8Array(out, part.j, part.count * 4), w = new Uint8Array(out, part.w, j.length);
        for (let v = 0, k = 0; k < j.length; v += 3, k += 4) {
          if (w[k] + w[k + 1] + w[k + 2] + w[k + 3] !== 255 || w[k + 1] === 1 || w[k + 2] === 1 || w[k + 3] === 1 ||
              Math.max(j[k], j[k + 1], j[k + 2], j[k + 3]) >= 65) errors++;
          if (!(Math.abs(p[v]) + Math.abs(p[v + 1]) + Math.abs(p[v + 2]) < 5) ||
              !(Math.abs(n[v] ** 2 + n[v + 1] ** 2 + n[v + 2] ** 2 - 1) < 0.02)) errors++;
          if (part.cat === 'body') {
            if (old[v] !== p[v] || old[v + 1] !== p[v + 1] || old[v + 2] !== p[v + 2]) errors++;
            if (w[k] !== bytes[part.w + k]) weighted++;
          }
          if (part.cat === 'bottom' && Math.abs(p[v + 2] - old[v + 2]) > 0.003) moved++;
        }
        if (part.deep != null) {
          const deep = new Float32Array(out, part.deep, 3 * part.count), cov = new Float32Array(out, part.cov, 2 * part.count);
          for (let i = 0; i < part.count; i++) if (deep[3 * i] & ~cov[2 * i]) errors++;
        }
      }
      assert.equal(errors, 0, section);
      assert.ok(moved > 0 && weighted > 0);
    }
    const result = Buffer.from(raw);
    for (const { list, buf } of slices) for (const e of list)
      assert.ok(result.subarray(e.src, e.src + e.len).equals(buf.subarray(e.off, e.off + e.len)), 'split mismatch: ' + e.src);
  });
}
