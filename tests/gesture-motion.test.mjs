// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { crowdBind } from '../shared/crowd-bind.js';
import { installMotion } from '../shared/gesture-motion.js';
import { SPEECH, STANDING_SPEECH, SEATED_SPEECH, TALK_CLIPS, SMILE_CLIPS, halfValues, plantClips } from '../shared/crowd-tuning.js';
import { BITE_TIP, BOTH_CENTER, toolTip } from '../shared/eating.js';
import { app, mul, rotv, len, sub, nrm, dot } from '../shared/motion-math.js';
import { A } from '../shared/anims.js';
import { bubbleClip, TRIPO_CLIPS, OLD_TO_TRIPO, TRIPO_DUR, speechTrack, T } from '../client/js/render/charClips.js';
import { SEAT_CLIPS } from '../client/js/render/seat-fix.js';

const asset = file => fs.readFileSync(new URL('../client/assets/' + file, import.meta.url));
const read = file => JSON.parse(asset(file));
const stride = 65 * 12;
function load(file) {
  const man = read(file + '.json'), bin = asset(file + '.bin'), a = man.anim;
  const data = new Uint16Array(bin.buffer.slice(bin.byteOffset + a.data.off, bin.byteOffset + a.data.off + a.data.len));
  const anim = { frames: a.frames, data, bones: man.bones, clips: man.clips, names: man.names, bindPoints: crowdBind(man) };
  plantClips(anim);
  return { man, anim };
}
const find = (a, n) => a.clips.findLast(c => c.name === n);
const matrix = (a, f, j) => {
  const p = f * stride + j * 12;
  return Array.from(a.data.subarray(p, p + 12), x => halfValues()[x]);
};
function worstStep(a, n, j) {
  const c = find(a, n);
  let worst = 0, prev = matrix(a, c.off + c.len - 1, j);
  for (let f = c.off; f < c.off + c.len; f++) {
    const m = matrix(a, f, j);
    const trace = m.reduce((v, x, i) => v + (i % 4 === 3 ? 0 : x * prev[i]), 0);
    worst = Math.max(worst, Math.acos(Math.max(-1, Math.min(1, (trace - 1) / 2))) * 180 / Math.PI);
    prev = m;
  }
  return worst;
}

test('a live chat line animates only a speaker at rest, not a thought or an activity', () => {
  const line = { text: 'Hello!', until: 9 };
  for (const id of [A.wait, A.idle, A.staff]) assert.equal(bubbleClip(id, line, 8), A.talk);
  for (const id of [A.sit, A.sit_relax]) assert.equal(bubbleClip(id, line, 8), A.sit_talk);
  for (const id of [A.walk, A.run, A.phone, A.drink, A.sit_eat, A.sit_type, A.dance, A.jump])
    assert.equal(bubbleClip(id, line, 8), id);
  assert.equal(bubbleClip(A.idle, line, 9), A.idle);
  assert.equal(bubbleClip(A.idle, { ...line, text: '…' }, 8), A.idle);
  assert.equal(OLD_TO_TRIPO.present, OLD_TO_TRIPO.talk);
});

test('speech stays stable within a line, varies across lines and cycles, and fits the three shader masks', () => {
  // chClipIn returns false beyond three mask words. Only unmasked
  // tracks may spill over; the lookup texture indexes all clips.
  for (const name of [...SEAT_CLIPS, ...TALK_CLIPS, ...SMILE_CLIPS])
    assert.ok(T[name] >= 0 && T[name] < 96, name);
  assert.deepEqual(TRIPO_CLIPS.slice(96), ['stride', 'sprint', 'leapL', 'leapR']);
  assert.equal(TRIPO_CLIPS.indexOf('car_drive'), 88);
  for (const [wire, list] of [['talk', STANDING_SPEECH], ['sit_talk', SEATED_SPEECH]]) {
    const states = new Map(), entry = T[OLD_TO_TRIPO[wire]], seq = [];
    for (let i = 0; i < 3; i++) {
      const id = speechTrack(states, 23, entry, .05);
      assert.equal(id, speechTrack(states, 23, entry, .92));
      seq.push(TRIPO_CLIPS[id]);
      if (i === 1) assert.equal(speechTrack(states, 23, T.idle, .1), T.idle);
    }
    assert.deepEqual(new Set(seq), new Set(list));
    for (const name of seq) {
      assert.ok(TALK_CLIPS.includes(name) && name !== 'agree');
      assert.equal(SEAT_CLIPS.includes(name), wire === 'sit_talk');
      assert.equal(TRIPO_DUR[name], TRIPO_DUR[list[0]]);
    }
  }
});

for (const sex of ['female', 'male']) test(sex + ': grip, roll continuity, paired hands, speech seams and preserved source poses', () => {
  const { man, anim } = load('crowd/' + sex), J = anim.bindPoints;
  const initial = anim.data, base = anim.frames, grips = man.grips;
  assert.equal(installMotion(anim, man, null), false);
  assert.equal(installMotion(anim, man, grips, {}, sex[0]), true);
  assert.equal(installMotion(anim, man, grips, {}, sex[0]), false);
  assert.equal(anim.data.length % (man.anim.w * 4), 0);
  assert.ok(anim.frames > base && anim.frames * stride <= anim.data.length);
  for (const name of ['idle', 'run', 'car_drive', 'agree']) {
    const c = find(anim, name), slice = a => a.subarray(c.off * stride, (c.off + c.len) * stride);
    assert.deepEqual(slice(anim.data), slice(initial));
  }
  // Walking only changes the leg that is rolling off its toes.
  const walk = find(anim, 'walk');
  for (let i = 0; i < walk.len; i++) {
    const f = (walk.off + i) * stride;
    const same = (j, end) => assert.deepEqual(anim.data.subarray(f + 12 * j, f + 12 * end),
      initial.subarray(f + 12 * j, f + 12 * end));
    same(0, 1);
    same(11, 65);
    for (const j of [1, 6]) {
      const step = (i + (j === 1 ? 0 : 14)) % 28;
      if (step >= 6 && step <= 21) same(j, j + 5);
    }
  }
  const hand = (f, left = false) => mul(matrix(anim, f, left ? 17 : 44), left ? grips.L : grips.R);
  const e = man.parts.head[0].eyes[0];
  const lip = [0, e[1] - (sex === 'male' ? .076 : .071), e[2] + .037];
  for (const [name, phase, tip] of [['eat_hand', .42, BITE_TIP], ['eat_lap', .42, BITE_TIP], ['eat_stand', .42, BITE_TIP],
    ['eat_spoon', .27, toolTip()], ['eat_spoon', .71, toolTip()], ['eat_knife', .5, toolTip(true)],
    ['hold_drink', .3, [.049, -.026, .043]], ['hold_sit_drink', .62, [.049, -.026, .043]]]) {
    const c = find(anim, name), f = c.off + Math.round(phase * c.len);
    const delta = sub(app(hand(f, name === 'eat_knife'), tip), app(matrix(anim, f, 39), lip));
    assert.ok(len(delta) < .016 && delta[2] > 0, name + ': ' + delta);
  }
  for (const n of ['eat_hands', 'eat_stand_hands']) {
    const c = find(anim, n);
    for (let f = c.off; f < c.off + c.len; f++) {
      assert.ok(len(sub(app(hand(f), BOTH_CENTER), app(hand(f, true), BOTH_CENTER))) < .005, n);
    }
  }
  for (const n of ['eat_hand', 'eat_stand', 'eat_lap', 'eat_spoon', 'hold_phone', 'hold_walk_phone', 'hold_sit_phone',
    'hold_drink', 'hold_sit_drink', 'call_stand', 'act_shake', ...SPEECH]) {
    const c = find(anim, n);
    for (let f = c.off; f < c.off + c.len; f++) {
      const arm = matrix(anim, f, 43), wrist = app(matrix(anim, f, 44), J[44]);
      assert.ok(len(sub(app(arm, J[44]), wrist)) < .004, n + ' detached');
      const axis = nrm(sub(wrist, app(arm, J[43])));
      assert.ok(dot(axis, rotv(hand(f), [0, 1, 0])) > .72, n + ' wrist bent back');
    }
    assert.ok(worstStep(anim, n, 43) < 50, n + ' roll');
  }
  for (const [name, j] of [['swim', 16], ['swim_under', 16], ['fish_net', 16], ['act_pingpong', 43], ['act_dj', 17]]) {
    assert.ok(worstStep(anim, name, j) < 65, name);
  }
  for (const names of [STANDING_SPEECH, SEATED_SPEECH]) {
    const sample = f => anim.data.subarray(f * stride, (f + 1) * stride);
    const start = sample(find(anim, names[0]).off);
    const poses = names.map(n => {
      const c = find(anim, n);
      assert.deepEqual(sample(c.off), start);
      assert.deepEqual(sample(c.off + c.len - 1), start);
      return sample(c.off + Math.round(.32 * c.len));
    });
    for (const [i, pose] of poses.entries()) {
      assert.notDeepEqual(pose, poses[(i + 1) % 3]);
      assert.deepEqual(pose.subarray(0, 11 * 12), start.subarray(0, 11 * 12));
    }
  }
});

test('broad shoulders: the phone lift cannot flip the elbow across the pole', () => {
  const { man, anim } = load('chars/m16'), extra = read('chars/extra-clips.json');
  assert.equal(installMotion(anim, man, extra.grips.m16, {}, 'm'), true);
  for (const j of [42, 43, 44]) assert.ok(worstStep(anim, 'call_stand', j) < 55);
});

for (const file of ['crowd/female', 'crowd/male', 'chars/f01', 'chars/m16']) test(file + ': three distinct planted running cycles', () => {
  const { man, anim } = load(file);
  const grips = man.grips || read('chars/extra-clips.json').grips[man.kind];
  assert.ok(installMotion(anim, man, grips));
  const cycles = ['jog', 'run', 'sprint'].map(name => find(anim, OLD_TO_TRIPO[name]));
  assert.equal(new Set(cycles.map(c => c.off)).size, 3);
  for (const c of cycles) {
    assert.ok(c.len > 0 && c.off + c.len <= anim.frames);
    for (const j of [0, 1, 2, 3, 13, 15, 16, 39, 42, 43]) assert.ok(worstStep(anim, c.name, j) < 28, c.name + ' joint ' + j);
  }
  // Even without exported joints, the end of each finger should fold
  // back towards the wrist, not remain aligned with an open hand.
  for (const h of [17, 44]) {
    const wrist = matrix(anim, cycles[0].off, h);
    for (const d of [4, 8, 12, 16]) {
      const tip = matrix(anim, cycles[0].off, h + d);
      const trace = tip.reduce((sum, v, i) => sum + (i % 4 === 3 ? 0 : v * wrist[i]), 0);
      assert.ok(trace < 1, 'finger folded past 90 degrees: ' + (h + d));
    }
  }
  if (!anim.bindPoints) return;
  const J = anim.bindPoints;
  // Compare the actual hip-to-neck line, not a rotation relative to
  // standing: some idle poses lean back enough to cancel a nominal jog.
  const incline = c => {
    let total = 0;
    for (let f = c.off; f < c.off + c.len; f++) {
      const point = j => app(matrix(anim, f, j), J[j]);
      const [l, r, n] = [1, 6, 38].map(point);
      total += Math.atan2(n[2] - (l[2] + r[2]) / 2, n[1] - (l[1] + r[1]) / 2);
    }
    return total * 180 / Math.PI / c.len;
  };
  const base = incline(find(anim, 'run')), [jog, run, sprint] = cycles.map(incline);
  assert.ok(jog > 9 && jog + 6 < run && run + 5 < sprint && sprint < 38);
  assert.ok(Math.abs(run - base) < 5, 'retain the original run posture');
  // Bound peak-to-peak travel over the whole jog, not just one pose.
  const range = fn => {
    const c = cycles[0], values = Array.from({ length: c.len }, (_, i) =>
      fn(j => app(matrix(anim, c.off + i, j), J[j])));
    return Math.max(...values) - Math.min(...values);
  };
  assert.ok(range(at => (at(15)[0] + at(42)[0]) / 2) < .05, 'steady shoulders');
  for (const j of [17, 44]) {
    assert.ok(range(at => at(j)[0]) < .07, 'hands stay in their lane');
    assert.ok(range(at => at(j)[2]) < .23, 'short jogging swing');
    // On both hands the fingertips fold back past the knuckles throughout the jog.
    for (let f = cycles[0].off; f < cycles[0].off + cycles[0].len; f++) {
      const point = i => app(matrix(anim, f, i), J[i]), wrist = point(j);
      for (const k of [j + 1, j + 5, j + 9, j + 13]) {
        assert.ok(len(sub(point(k + 3), wrist)) < len(sub(point(k), wrist)), 'curled finger ' + k);
        assert.ok(len(sub(point(k), app(matrix(anim, f, j), J[k]))) < .004, 'attached knuckle ' + k);
      }
    }
  }
  let previous;
  for (const c of cycles) {
    const point = (i, j) => app(matrix(anim, c.off + i, j), J[j]);
    let knee = -Infinity, heel = -Infinity, pump = -Infinity;
    for (let i = 0; i < c.len; i++) {
      const leg = sub(point(i, 2), point(i, 1));
      knee = Math.max(knee, Math.atan2(leg[2], -leg[1]));
      heel = Math.max(heel, point(i, 3)[1]);
      pump = Math.max(pump, sub(point(i, 17), point(i, 15))[1]);
      for (const j of [2, 3, 7, 8, 16, 17, 43, 44])
        assert.ok(len(sub(point(i, j), app(matrix(anim, c.off + i, j - 1), J[j]))) < .004);
    }
    for (const [phase, j] of [[.125, 8], [.375, 3], [.625, 8], [.875, 3]]) {
      const f = phase * c.len;
      assert.ok(point(f, j)[1] < .14);
      assert.ok(Math.abs(point(f, j)[2] - point(f + 1, j)[2] - c.stride / c.len) < .017);
    }
    if (previous) {
      assert.ok(knee > previous.knee + .18 && heel > previous.heel + .08);
      assert.ok(pump > previous.pump + .04 && c.stride > previous.stride);
    }
    previous = { knee, heel, pump, stride: c.stride };
  }
});
