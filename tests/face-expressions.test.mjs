// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { EXPRESSIONS, decideExpression, faceStyle, lineExpression, isExpression } from '../shared/expressions.js';
import { visibleFace } from '../shared/expression-sight.js';
import { A } from '../shared/anims.js';
import { FaceSignals } from '../server/sim/face-signals.js';
import { Moments } from '../server/free-will/moments.js';
const { FACE_LIMIT, FaceDirector, facePalette, previewExpression } = await import('../client/js/render/face-director.js');

const viewer = { x: 0, y: .1, z: 0, ctx: -1, yaw: 0 };
const other = { ...viewer, z: 2, yaw: Math.PI };
const actor = (v) => ({ plan: { base: 0, sx: v.x, sy: v.y, sz: v.z, segs: [{ ...v, dur: 300, flags: 0, anim: 0 }] } });
const choice = (name, confidence = .8) => [{ name: 'expression', choice: name, type: 'choice', confidence }];
function simulation() {
  const events = [];
  let ms = 0;
  const sim = { now: () => 1, world: {}, people: [{ vip: true }, {}], agents: [actor(viewer), actor(other)], emit: m => events.push(m) };
  sim.faces = new FaceSignals(sim, () => ms);
  function speak() { sim.faces.speech({ i: 1, text: 'What a relief! Personal information.', until: 8 }); }
  return { sim, signals: sim.faces, events, speak, advance: t => { ms += t; } };
}

test('emotion cues, independent personalities and coherent speech fallback', () => {
  assert.equal(lineExpression('I am not happy'), 'sad');
  assert.equal(lineExpression('are you OK?'), 'concerned');
  assert.equal(lineExpression('😁'), 'happy');
  assert.equal(lineExpression('…'), 'thoughtful');
  assert.equal(lineExpression('this is a statement'), 'attentive');
  assert.equal(lineExpression(''), null);
  assert.equal(isExpression('constructor'), false);
  const responses = new Set();
  for (let i = 0; i < 40; i++) {
    const opts = { style: faceStyle(i), contact: .91, agent: true };
    assert.equal(decideExpression({ ...opts, seen: 'sad' }).name, 'concerned');
    assert.equal(decideExpression({ ...opts, seen: 'sad', speech: 'curious', signal: 'neutral' }).source, 'choice');
    responses.add(decideExpression({ ...opts, seen: 'amused' }).name);
  }
  assert.ok(responses.has('happy') && responses.has('amused'));
});

test('face perception requires proximity, a shared space and both faces turned towards one another', () => {
  assert.ok(visibleFace({}, viewer, other) > .5);
  for (const patch of [{ yaw: 0 }, { ctx: 0 }, { y: 2 }, { z: 6 }, { z: -2 }])
    assert.equal(visibleFace({}, viewer, { ...other, ...patch }), 0);
  const a = { ...viewer, ctx: 0 }, b = { ...other, ctx: 0 };
  const world = { buildings: [{ x: 0, z: 0, lv: [0] }], levels: [{ walls: [] }] };
  assert.ok(visibleFace(world, a, b) > 0);
  world.levels[0].walls.push([-1, 1, 1, 1]);
  assert.equal(visibleFace(world, a, b), 0);
  world.levels[0] = { units: [{ x0: -2, x1: 2, z0: -1, z1: 1 }] };
  assert.equal(visibleFace(world, a, b), 0);
});

test('model only sees a displayed cue and can choose a different public expression', () => {
  const { signals, events, speak, advance } = simulation();
  assert.equal(signals.ask(0, []), null);
  speak();
  const qs = [], ticket = signals.ask(0, qs);
  assert.equal(qs.length, 1);
  assert.match(qs[0].instructions, /relieved smile/);
  assert.ok(!JSON.stringify(qs).includes('Personal information'));
  assert.equal(signals.apply(ticket, choice('curious')), true);
  assert.deepEqual(events, [{ t: 'expression', i: 0, name: 'curious' }]);
  assert.equal(signals.observe(1, 0), 'curious');
  assert.equal(signals.apply(ticket, choice('amused')), false);
  advance(3700);
  assert.equal(signals.observe(1, 0), null);
});

test('hidden, distant, expired, untrusted, superseded or uncertain choices are not shown', () => {
  for (const mode of ['turn', 'leave', 'timeout', 'unknown', 'weak', 'refusal', 'auto', 'superseded', 'hidden']) {
    const { sim, signals, events, speak, advance } = simulation();
    speak();
    const ticket = signals.ask(0, []);
    if (mode === 'turn') sim.agents[0].plan.segs[0].yaw = Math.PI;
    if (mode === 'leave') sim.agents[1] = actor({ ...other, z: 8 });
    if (mode === 'timeout') advance(5001);
    if (mode === 'superseded') signals.ask(0, []);
    if (mode === 'hidden') sim.agents[1].plan.segs[0].flags = 1;
    const answers = mode === 'refusal' ? [] : choice(mode === 'unknown' ? '__proto__' : mode === 'auto' ? 'auto' : 'sad', mode === 'weak' ? .2 : .9);
    assert.equal(signals.apply(ticket, answers), false, mode);
    assert.equal(events.length, 0);
  }
});

test('a companion can choose an expression on the existing moment request without speaking or taking an action', async () => {
  const { sim, events, speak } = simulation();
  speak();
  const c = { i: 0, owner: 1, outing: 42 };
  let calls = 0;
  const m = Object.assign(Object.create(Moments.prototype), {
    sensesOf: () => ({ look: () => ({ text: 'Here', data: {} }) }), simOf: () => sim, stats: { asked: 0 },
    ownerName: () => 'Host', optionsFor: () => [{ id: 'stay', kind: 'stay' }], selfText: () => 'Curious',
    enabled: () => true, companionOf: () => c, freeWill: { decideNow: async (_, req) => {
      calls++;
      assert.deepEqual(req.questions.map(q => q.name), ['do', 'speak', 'expression']);
      return { answers: choice('happy') };
    } },
  });
  await m.decide({ name: 'Listener', id: 2 }, c, { kind: 'owner_said', text: 'Hi' });
  assert.equal(calls, 1);
  assert.equal(events[0].name, 'happy');
});

test('layered face motion reacts after a beat, cannot spread by echo and settles smoothly', () => {
  const d = new FaceDirector(), tex = facePalette();
  let previous = 0, maxJump = 0;
  const line = { text: 'I feel sad.', until: 2 };
  for (let i = 0; i < 300; i++) {
    const t = i / 60;
    d.begin(t, t, tex);
    d.track(0, false, 0, 0, 0, 0, -1, 'idle', line);
    d.track(1, true, 0, 0, 2, Math.PI, -1, 'idle');
    d.track(2, true, .3, 0, -1, 0, -1, 'idle');
    d.end();
    const v = d.actors.get(1);
    if (i === 5) assert.equal(v.name, 'neutral');
    if (i === 65) {
      assert.equal(v.name, 'concerned');
      assert.equal(d.actors.get(0).name, 'sad');
      assert.ok(v.value[3] < -.22 && v.value[1] > .48);
      assert.equal(d.actors.get(2).source, 'rest');
      assert.ok(d.actors.get(0).value[11] > .9 && v.value[11] === 0);
    }
    maxJump = Math.max(maxJump, Math.abs(previous - v.value[3]));
    previous = v.value[3];
  }
  assert.ok(maxJump < .1 && Math.abs(previous) < .001);
  assert.equal(d.actors.get(1).name, 'neutral');
  tex.dispose();
});

test('bounded palette, independent rows and studio controls on both talking and silent expressions', () => {
  const d = new FaceDirector(), tex = facePalette(), a = tex.image.data;
  for (const name of Object.keys(EXPRESSIONS)) {
    assert.equal(previewExpression(tex, { expression: name, talk: 1 }), 1);
    assert.equal(a[23], 1);
    assert.equal(previewExpression(tex, { expression: name }), 1);
    assert.equal(a[23], 0);
  }
  assert.equal(previewExpression(tex, { expression: 'bad' }), 0);
  d.begin(0, 0, tex);
  for (let i = 0; i < FACE_LIMIT + 8; i++) {
    const row = d.track(i, true, 0, 0, 0, 0, -1, 'idle', null, { name: i === 0 ? 'happy' : 'sad', until: 4 });
    assert.equal(row, i < FACE_LIMIT ? i + 2 : 0);
  }
  d.end();
  assert.ok(a[27] > 0 && a[39] < 0 && a.every(Number.isFinite));
  assert.equal(a.length, (FACE_LIMIT + 2) * 12);
  for (let j = 1; j < 40; j++) { d.begin(1 + j / 30, j, tex); d.end(); }
  assert.equal(d.actors.size, 0);
  tex.dispose();
});


test('a silent wave is perceptible in companion decisions but stale or sleeping displays are not', () => {
  const { sim, signals, events } = simulation();
  const other = sim.agents[1].plan.segs[0];
  other.anim = A.wave;
  const around = [{ expression: signals.observe(0, 1) }];
  assert.equal(around[0].expression, 'happy');
  const qs = [], ticket = signals.ask(0, qs, false, around);
  assert.match(qs[0].instructions, /warm smile/);
  other.anim = A.lie;
  assert.equal(signals.observe(0, 1), null);
  assert.equal(signals.apply(ticket, choice('amused')), false);
  assert.equal(events.length, 0);
});

test('framing a close-up does not silence the other face or consume a rendered slot', () => {
  const d = new FaceDirector(), tex = facePalette(), line = { text: 'I feel sad.', until: 3 };
  for (let f = 0; f < 60; f++) {
    d.begin(f / 60, f / 60, tex);
    assert.equal(d.track(0, false, 0, 0, 0, 0, -1, 'idle', line, null, true), 0);
    assert.equal(d.track(1, true, 0, 0, 2, Math.PI, -1, 'idle'), 2);
    d.end();
  }
  assert.equal(d.visible.length, 1);
  assert.equal(d.actors.get(1).name, 'concerned');
  tex.dispose();
});
