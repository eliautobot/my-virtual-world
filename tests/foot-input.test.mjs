// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { BUTTON, FootPad, footIntent, remoteSprint, nextPace, nextControl, stick } from '../client/js/player/foot-input.js';
import { RUN_SPEED } from '../shared/playernav.js';
import { createVitals, canSprint, advanceVitals, SPRINT_SPEED } from '../shared/vitals.js';

test('WASD cycles paces, sprint overrides them; no sprint at rest or while wading', () => {
  let pace = 'run';
  for (const [name, speed] of [['run', RUN_SPEED], ['walk', 1.55], ['jog', 3.25]]) {
    assert.deepEqual(footIntent(1, false, pace, false, true, false), { pace: name, speed });
    assert.equal(footIntent(1, false, pace, true, true, false).speed, SPRINT_SPEED);
    assert.equal(footIntent(1, false, pace, true, false, false).speed, RUN_SPEED);
    assert.deepEqual(footIntent(0, false, pace, true, true, false), { pace: 'idle', speed: 0 });
    assert.equal(footIntent(1, false, pace, true, true, true).speed, speed * .6);
    pace = nextPace(pace);
  }
  assert.equal(pace, 'run');
});

test('held sprint falls back to normal running on exhaustion; recovers without stutter', () => {
  const v = createVitals();
  const frame = () => {
    const input = footIntent(1, false, 'run', true, canSprint(v), false);
    advanceVitals(v, .1, input.pace === 'sprint');
    return input.pace;
  };
  for (let i = 0; i < 80; i++) assert.equal(frame(), 'sprint');
  assert.equal(v.stamina, 0);
  for (let i = 0; i < 32; i++) assert.equal(frame(), 'run');
  assert.equal(frame(), 'run');
  assert.equal(frame(), 'sprint');
});

test('sticks filter noise, clamp diagonals, retain fine walk and select jog/run/sprint', () => {
  for (const axes of [[-.05, .08], [0, 0], [NaN, 1], [1, undefined]]) assert.deepEqual(stick(...axes), { x: 0, y: 0 });
  const { x, y } = stick(1, -1);
  assert.equal(x, -y);
  assert.ok(Math.abs(Math.hypot(x, y) - 1) < 1e-6);
  const pace = (raw, sprint = false) => footIntent(stick(raw, 0).x, true, 'walk', sprint, true, false).pace;
  assert.equal(pace(.31, true), 'walk');
  assert.equal(pace(.68), 'jog');
  assert.equal(pace(.95), 'run');
  assert.equal(pace(1, true), 'sprint');
});

test('standard pad edges fire once; old controllers, disconnect and unavailable APIs cannot leave movement latched', () => {
  const pad = new FootPad();
  const a = { index: 1, connected: true, mapping: 'standard', axes: [0, -.9, .8, 0], buttons: [] };
  a.buttons[0] = a.buttons[10] = { pressed: true };
  const host = { getGamepads: () => [null, { ...a, index: 2, mapping: '' }, a] };
  const first = pad.read(host);
  assert.ok(first.sprint && first.lookX > .5 && first.y < -.7);
  assert.equal(first.pressed, BUTTON.jump | BUTTON.sprint);
  assert.equal(pad.read(host).pressed, 0);
  a.connected = false;
  for (const source of [host, {}, { getGamepads() { throw Error('Unavailable'); } }]) {
    const s = pad.read(source);
    assert.ok(!s.active && !s.pressed && !s.sprint && !s.y && !s.lookX);
  }
  a.connected = true;
  assert.ok(pad.read(host).pressed & BUTTON.jump);
});

test('directional inventory navigation respects row and column; bumpers wrap', () => {
  const grid = [{ x: 10, y: 10 }, { x: 55, y: 10 }, { x: 10, y: 55 }, { x: 55, y: 55 }];
  assert.equal(nextControl([], -1, BUTTON.next), -1);
  assert.equal(nextControl(grid, -1, BUTTON.down), 0);
  assert.equal(nextControl(grid, 0, BUTTON.right), 1);
  assert.equal(nextControl(grid, 1, BUTTON.down), 3);
  assert.equal(nextControl(grid, 3, BUTTON.left), 2);
  assert.equal(nextControl(grid, 2, BUTTON.up), 0);
  assert.equal(nextControl(grid, 0, BUTTON.left), 0);
  assert.equal(nextControl(grid, 0, BUTTON.prev), 3);
  assert.equal(nextControl(grid, 3, BUTTON.next), 0);
});

test('remote running uses sample speed, never a warp or a frame-rate spike', () => {
  const a = { x: 1, z: 2, ctx: -1, t: 20 };
  const sample = (speed, ms = 100, ctx = -1) => ({ ...a, x: 1 + speed * ms / 1000, t: a.t + ms, ctx });
  for (const ms of [50, 100, 500]) {
    assert.equal(remoteSprint(a, sample(SPRINT_SPEED, ms), false), true);
    assert.equal(remoteSprint(a, sample(RUN_SPEED, ms), true), false);
  }
  assert.equal(remoteSprint(a, sample(6), false), false);
  assert.equal(remoteSprint(a, sample(6), true), true);
  for (const b of [a, sample(40), sample(SPRINT_SPEED, 100, 12), sample(SPRINT_SPEED, 1300)])
    assert.equal(remoteSprint(a, b, true), false);
});
