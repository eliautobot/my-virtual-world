// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import * as THREE from 'three';
import { CATALOG } from '../shared/catalog.js';
import { app, len, mul, sub } from '../shared/motion-math.js';
import { crowdBind } from '../shared/crowd-bind.js';
import { T } from '../client/js/render/charClips.js';

const { interactionPose, InteractionPoses } = await import('../client/js/render/interaction-pose.js');
const { actionGesture } = await import('../client/js/render/gesture-actions.js');
const { FurnitureMotion, OPERATED } = await import('../client/js/render/furniture-motion.js');
const { interactionGeometry, furnitureGeometry } = await import('../client/js/render/furniture.js');
const { CLIP } = await import('../client/js/render/anim.js');

function station(t, index = 0, yaw = 0) {
  const slot = CATALOG[t].slots[index];
  const e = { t, x: 2, y: 3, z: 4, yaw, nativeKey: t, b: 0, f: 0, id: 13 };
  const c = Math.cos(yaw), i = Math.sin(yaw);
  return { slot, index, e, body: 0, x: e.x + c * slot.x + i * slot.z, z: e.z + c * slot.z - i * slot.x,
    y: e.y + (slot.y || 0), yaw: slot.yaw + yaw, t: 1, w: 1, u: .25, clip: CLIP[slot.anim] };
}

test('gestures are specific to the occupied action; keep existing work, wash, read, play and rest clips', () => {
  for (const t of ['standing_desk', 'desk', 'counter', 'treadmill', 'weights', 'sink', 'kitchen', 'ou_sink',
    'arcade', 'water_cooler', 'phone_booth', 'sofa', 'bed_single', 'bookshelf', 'meeting_table']) {
    for (const i of CATALOG[t].slots.keys()) assert.equal(actionGesture(station(t, i), []), null, t);
  }
  for (const t of ['flight_board', 'baggage_belt', 'shoe_plinth']) {
    const s = station(t), ranges = interactionGeometry(t, [s]).ranges;
    const a = actionGesture(s, ranges), b = actionGesture({ ...s, t: 2.2 }, ranges);
    assert.ok(!a.R && !a.L && !b.R && !b.L && a.scan !== b.scan, t);
  }
  assert.equal(actionGesture(station('reception'), []), null);
  assert.ok(actionGesture(station('reception', 1), []).speech);
});

test('all gesture tracks remain finite through the operating and release cycles', () => {
  const types = new Set();
  let pads = 0;
  for (const t of OPERATED) for (const i of CATALOG[t].slots.keys()) {
    const s = station(t, i);
    if (s.slot.use === 'eat') continue;
    const geo = interactionGeometry(t, [s]);
    const track = actionGesture(s, geo.ranges);
    if (track) {
      types.add(t); pads++;
      for (let f = 0; f <= 84; f++) {
        s.t = f / 12; s.u = (f % 36) / 36; s.w = Math.min(1, s.t * 4, (84 - f) / 4);
        const q = actionGesture(s, geo.ranges);
        for (const v of Object.values(q)) {
          if (Array.isArray(v)) {
            assert.ok(v.slice(0, 3).every(Number.isFinite), t);
            assert.ok(v[4] == null || (v[4] >= 0 && v[4] <= 1.00001), t);
          } else if (typeof v === 'number') assert.ok(Number.isFinite(v), t);
        }
      }
    }
    geo.geo.dispose(); geo.glass?.dispose();
  }
  assert.ok(types.size >= 59 && pads >= 86);
});

test('two people, one register: the customer starts the sale, neither loses a pose, no stale targets after cleanup', () => {
  const staff = station('checkout'), customer = station('checkout', 1), { e } = staff;
  const mat = new THREE.MeshBasicMaterial(), group = new THREE.Group();
  const g = furnitureGeometry(e.t);
  e.ims = [g.geo, g.glass].filter(Boolean).map(geo => [new THREE.InstancedMesh(geo, mat, 1), 0]);
  const foc = { entries: [e] }, poses = new InteractionPoses();
  const fm = new FurnitureMotion({ group, glassMat: mat, foc, park: { entries: [] } });
  const scene = { stage: { camera: { position: e } }, agents: { chars: { gestures: poses } },
    remote: { drawn: [staff, customer].map((s, app) => ({ pid: app + 1, useClip: s.clip, ctx: 0, extra: { ...s, app } })) } };
  fm.update(scene, 0); fm.update(scene, 1.4);
  assert.equal(poses.targets.size, 2);
  assert.equal(poses.targets.get(0).s.slot.use, 'staff');
  assert.equal(poses.targets.get(1).s.slot.use, 'buy');
  assert.ok(fm.active.get(e).ranges.some(r => r.name === 'receipt'));
  scene.remote.drawn.pop();
  fm.update(scene, 1.5);
  assert.ok(poses.targets.has(0) && !poses.targets.has(1));
  fm.clear(foc);
  assert.equal(poses.targets.size, 0);
});

const asset = file => new URL('../client/assets/crowd/' + file, import.meta.url);
const noBodies = !['male', 'female'].every(name => fs.existsSync(asset(name + '.bin')));
function model(name) {
  const man = JSON.parse(fs.readFileSync(asset(name + '.json')));
  const buf = fs.readFileSync(asset(name + '.bin'));
  const data = new Uint16Array(buf.buffer, buf.byteOffset + man.anim.data.off, man.anim.frames * 65 * 12);
  const len = [], off = [];
  for (const c of man.clips) { len[T[c.name]] = c.len; off[T[c.name]] = c.off; }
  return { man, len, off, anim: { bindPoints: crowdBind(man) }, grips: man.grips, tex: { image: { data } } };
}
function solve(d, s, H = 1) {
  const q = actionGesture(s, []);
  return interactionPose(d, s, q, H, 1, s.x, s.y, s.z, s.yaw, T.wait_02, .25);
}

test('actual right fingertip visits the rotated keypad, both shoes stay planted through a squat and the real can rises', { skip: noBodies }, () => {
  for (const name of ['male', 'female']) for (const H of [.94, 1, 1.06]) {
    const d = model(name), s = station('vending', 0, 1.21);
    s.t = .34;
    const { p, x, z, yaw } = solve(d, s, H), hand = p.at(48);
    const dx = x - s.e.x + H * (hand[0] * Math.cos(yaw) + hand[2] * Math.sin(yaw));
    const dz = z - s.e.z + H * (hand[2] * Math.cos(yaw) - hand[0] * Math.sin(yaw));
    const c = Math.cos(s.e.yaw), i = Math.sin(s.e.yaw);
    assert.ok(len(sub([dx * c - dz * i, hand[1] * H, dx * i + dz * c], [.291, 1.223, .41])) < .034);
    assert.ok(!s.can);
    s.t = 1.52;
    const low = solve(d, s, H).p;
    assert.ok(low.at(39)[1] + .51 < p.at(39)[1]);
    for (const j of [3, 8]) assert.ok(len(sub(low.at(j), p.at(j))) < .036);
    for (const j of [1, 2, 6, 7]) {
      const span = pose => len(sub(pose.at(j + 1), pose.at(j)));
      assert.ok(Math.abs(span(low) - span(p)) < .004, "a leg must bend, not shrink");
      assert.ok(len(sub(app(low.M[j], low.J[j + 1]), low.at(j + 1))) < .004, "continuous joints");
    }
    const y = s.can[1];
    s.t = 2.68;
    solve(d, s, H);
    assert.ok(s.can[1] > y + .53 && s.can[3] === 1);
  }
});

test('keep the grip on the moving fridge handle, not a fixed position from the opening frame', { skip: noBodies }, () => {
  const d = model('male'), s = station('fridge');
  for (let f = 0; f <= 10; ++f) {
    s.w = f / 10; s.t = .29 + .5 * s.w;
    const { p, x, z } = solve(d, s);
    const grip = app(mul(p.M[44], d.grips.R), [0, .018, .011]);
    const err = len(sub([x - s.e.x - grip[0], grip[1], z - s.e.z - grip[2]], actionGesture(s, []).R));
    assert.ok(err < .025, 'miss: ' + err);
  }
});

test('one palette row per drawn operator; no pose on a mismatched pad, released clip or missing rig', { skip: noBodies }, () => {
  const g = new InteractionPoses(), s = station('ou_prep'), d = model('female');
  const chars = { kinds: [{ d }], bodyScale: () => [1, 1], cabinRows: { count: 0, uniform: { value: null } } };
  const use = (clip, z = s.z, weight = 0) => g.apply(chars, 0, 0, s.x, s.y, z, s.yaw, clip, s.clip, weight, 0, T.wait_02, .3);
  g.begin(); g.bind(s, interactionGeometry(s.e.t, [s]).ranges);
  assert.ok(!use(s.clip, s.z + 2) && !use(CLIP.walk));
  assert.equal(chars.cabinRows.count, 0);
  const hit = use(s.clip);
  assert.ok(hit.active && hit.stationTools && hit.row === -1);
  const texture = chars.cabinRows.uniform.value;
  g.targets.clear(); g.begin();
  const fade = use(CLIP.walk, s.z, .57);
  assert.ok(!fade.active && !fade.stationTools && fade.row === -2);
  g.begin(); assert.ok(!use(CLIP.walk)); g.begin();
  assert.equal(g.last.size, 0);
  assert.equal(chars.cabinRows.uniform.value, texture);
  assert.equal(solve({}, station('vending')), null);
});

test('whiteboard: raise and lower the board-side arm without crossing the torso', { skip: noBodies }, () => {
  for (const name of ['male', 'female']) {
    const d = model(name);
    for (const H of [.94, 1, 1.06]) {
      const s = station('whiteboard', 0, 1.21), prev = [];
      // The idle and the diagram loop at different rates. Include the
      // return to the audience, the seam and the next reach.
      for (let f = 0; f <= 420; f++) {
        s.t = f / 30;
        const { p, yaw } = solve(d, s, H);
        const c = Math.cos(yaw - s.e.yaw), i = Math.sin(yaw - s.e.yaw);
        const waist = p.at(11)[0];
        for (const elbow of [16, 43]) {
          const sign = elbow === 16 ? 1 : -1;
          // Both ends of the forearm and each fingertip must stay on
          // their own side. A correct fingertip alone can hide a buried elbow.
          for (const offset of [0, 1, 5, 9, 13, 17, 21]) {
            const j = elbow + offset, [x, y, z] = p.at(j);
            const margin = offset < 2 ? .14 : .20; // wider at the hips
            assert.ok(sign * (x - waist) > margin, name + ' lost clearance: joint ' + j + ' at ' + s.t);
            const pos = [s.slot.x + H * (x * c + z * i), y * H, s.slot.z + H * (z * c - x * i)];
            if (prev[j]) assert.ok(len(sub(pos, prev[j])) < .12, 'jump during turn or blend');
            prev[j] = pos;
          }
        }
        if (s.t % 7 >= 1.2 && s.t % 7 <= 5) {
          const target = actionGesture(s, []).R;
          assert.ok(len(sub(prev[48], target)) < .045, 'right index should indicate the diagram');
        }
      }
    }
  }
});

test('presenter settles onto the mark before reaching, even across the yaw seam', { skip: noBodies }, () => {
  const d = model('female'), s = station('whiteboard', 0, 2.69);
  const x = s.x - .11, z = s.z + .06, yaw = s.yaw + .45 - 2 * Math.PI;
  for (const t of [0, .43, 1.2, 3.5, 5, 6.5]) {
    s.t = t;
    const pose = interactionPose(d, s, actionGesture(s, []), 1, 1, x, s.y, z, yaw, T.wait_02, .25);
    assert.ok(Math.abs(pose.yaw - yaw) < 2.3, 'use the short turn');
    if (t >= 1 && t <= 5) {
      assert.ok(Math.hypot(pose.x - s.x, pose.z - s.z) < .001);
      assert.ok(len(sub(pose.p.at(48), solve(d, s).p.at(48))) < .001);
    } else if (!t || t > 6) {
      assert.deepEqual([pose.x, pose.z, pose.yaw], [x, z, yaw]);
    }
  }
});
