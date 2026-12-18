// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { WheelBlur, arcExposure } from '../client/js/render/wheel-blur.js';
const { MotionBlurPass, RIDE_PROFILES } = await import('../client/js/render/motion-blur.js');

const shutter = RIDE_PROFILES.car.chase.exposure;
const r = .36;
const near = (n, target) => assert.ok(Math.abs(n - target) < .0001, n + ' vs ' + target);

function setup(quality = 'high') {
  const cam = new T.PerspectiveCamera(60, 1.6, .025, 2000);
  cam.position.set(4, 1, 0);
  cam.lookAt(0, r, 0);
  cam.updateMatrixWorld();
  const im = new T.InstancedMesh(new T.BoxGeometry(.25, 2*r, 2*r), new T.MeshBasicMaterial(), 4);
  for (let i = 0; i < 4; i++) {
    const side = i % 2 ? -1 : 1;
    im.setMatrixAt(i, new T.Matrix4().makeRotationZ(side < 0 ? Math.PI : 0).setPosition(.85*side, r, i < 2 ? 1.2 : -1.2));
  }
  const rec = {};
  const b = new WheelBlur({ res: { value: new T.Vector2(960, 600) } }, quality);
  const tick = (spin, dt = 1/60, gain = 1, source = rec) => {
    b.track(source, im, 0, r, spin);
    return b.select(cam, dt, shutter, gain);
  };
  return { cam, im, b, tick };
}

test('wheel arc follows the car shutter, rejects idle jitter and bounds extreme exposures', () => {
  near(arcExposure(60, r, shutter, 1), 60*shutter);
  near(arcExposure(-60, r, shutter, .55), -60*shutter*.55);
  near(arcExposure(60, r, shutter, 0), 0);
  for (const omega of [0, .1, 4, 401, NaN, Infinity]) assert.equal(arcExposure(omega, r, shutter, 1), 0);
  assert.ok(arcExposure(15, r, shutter, 1) < 15*shutter);
  assert.ok(arcExposure(250, r, shutter, 1) <= 1.65);
});

for (const fps of [30, 60, 120]) test('constant exposure at ' + fps + ' Hz, including reverse and unwrapped full turns', () => {
  const { tick, b } = setup();
  assert.equal(tick(0), 0);
  for (const [spin, rate] of [[60, 60], [0, -60], [240, 240]]) {
    assert.equal(tick(spin/fps, 1/fps), 4);
    for (const wheel of b.visible) near(wheel.center.w, arcExposure(rate, r, shutter, 1));
  }
  assert.equal(tick(240/fps, 1/fps), 0);
});

test('burnout: rear only, with different rates on each axle end; all motion ends on braking', () => {
  const { tick, b } = setup();
  const angles = [0, 0, .8, 1].map(spin => ({spin}));
  tick(0);
  assert.equal(tick(angles), 2);
  assert.deepEqual(b.visible.map(e => e.index).sort(), [2,3]);
  for (const w of b.visible) near(w.center.w, angles[w.index].spin * 60 * shutter);
  assert.equal(tick(angles), 0);
});

test('steering moves the projected axle, not the centre, and cannot create spin', () => {
  const { tick, b, im } = setup();
  tick(0); tick(1);
  const front = () => b.visible.find(e => e.index === 0);
  const { axis, center } = front();
  const old = axis.clone(), hub = center.clone();
  const m = new T.Matrix4();
  im.getMatrixAt(0, m); im.setMatrixAt(0, m.multiply(new T.Matrix4().makeRotationY(.5)));
  assert.equal(tick(1), 0);
  assert.equal(tick(2), 4);
  assert.ok(old.sub(front().axis).length() > .4);
  near(hub.sub(front().center).length(), 0);
});

test('slot reuse, a missing frame, bad deltas, Off and re-entry cannot smear a new occupant', () => {
  const { tick, b, cam, im } = setup();
  tick(0); assert.equal(tick(1), 4);
  assert.equal(tick(2, 1/60, 1, {}), 0);
  assert.equal(tick(3), 0);
  assert.equal(b.select(cam, 1/60, shutter, 1), 0);
  assert.equal(tick(4), 0);
  for (const dt of [0, .5, NaN]) assert.equal(tick(5, dt), 0);
  assert.equal(tick(6, 1/60, 0), 0);
  assert.equal(tick(7), 0);
  im.visible = false;
  assert.equal(tick(8), 0);
  im.visible = true;
  assert.equal(tick(9), 0);
  assert.equal(tick(10), 4);
  assert.equal(b.used, 0);
  assert.equal(b.items[0].mesh, null);
});

test('small, offscreen and behind-camera wheels have no mask cost', () => {
  const { tick, im } = setup();
  tick(0);
  im.matrixWorld.makeTranslation(-300, 0, 0);
  assert.equal(tick(1), 0);
  im.matrixWorld.makeTranslation(0, 0, 30);
  assert.equal(tick(2), 0);
  im.matrixWorld.makeTranslation(10, 0, 0);
  assert.equal(tick(3), 0);
});

test('busy streets prioritise large visible faces under each quality cap', () => {
  for (const [q, cap] of [['low',6], ['medium',8], ['high',12]]) {
    const { b, im, cam } = setup(q);
    const list = Array.from({length: 9}, () => ({}));
    const run = spin => {
      for (const car of list) b.track(car, im, 0, r, spin);
      return b.select(cam, 1/60, shutter, 1);
    };
    assert.equal(run(0), 0);
    assert.equal(run(1), cap);
    assert.equal(new Set(b.visible).size, cap);
    assert.ok(b.visible.every(e => e.index % 2 === 0));
  }
});

test('service wheels use the animated child nodes, without requiring an instancing slot', () => {
  const { b, cam, im } = setup();
  const group = new T.Group();
  const wheel = new T.Mesh(im.geometry, im.material);
  wheel.name = 'Wheel_Front_R';
  group.add(wheel);
  group.updateMatrixWorld();
  const run = spin => {
    b.track(group, group, 0, r, spin);
    return b.select(cam, 1/60, shutter, 1);
  };
  assert.equal(run(0), 0);
  assert.equal(run(1), 1);
  assert.equal(b.visible[0].index, 1);
});

test('stationary observer: mask only when needed, protects jaws and releases borrowed meshes', () => {
  const { cam, im } = setup();
  const stage = { camera: cam, q: {name:'high'}, atmosphere: { u: { tDepth: {value:{}} } } };
  const pass = new MotionBlurPass(stage);
  pass.setSize(960, 600);
  let draws = 0, masks = 0, clear = .5, stamp = 100;
  const renderer = {
    autoClear: true, getClearColor(c) { return c.set(0x223344); },
    getClearAlpha() { return clear; }, setClearColor(_, a) { clear = a; },
    setRenderTarget() {}, clear() {},
    render(g) {
      draws++;
      if (!g.isGroup) return;
      masks++;
      assert.equal(pass.wheels.target.texture.format, T.RGFormat);
      for (const m of g.children.filter(m => m.visible && m.renderOrder === 1)) {
        assert.equal(m.material.blendEquation, T.MaxEquation);
        assert.ok(m.material.uniforms.brakeId.value > 0);
      }
      const shown = g.children.filter(m => m.visible);
      assert.equal(shown.filter(m => m.renderOrder === 1 && m.material.uniforms.id.value === 0).length, 4);
      assert.equal(shown.filter(m => m.renderOrder === 0 && m.geometry === im.geometry).length, 4);
      assert.equal(shown.filter(m => m.renderOrder === -1).length, 2);
    }
  };
  const record = {};
  const run = spin => {
    pass.wheels.track(record, im, 0, r, spin, im);
    const old = performance.now;
    stamp += 1000/60;
    performance.now = () => stamp;
    try { pass.render(renderer, {texture:{}}, {texture:{}}); } finally { performance.now = old; }
    return pass.stats.wheels;
  };
  assert.equal(run(0), 0);
  assert.equal(run(1), 0);
  assert.equal(draws, 0);
  assert.equal(run(2), 4);
  assert.equal(masks, 1);
  assert.equal(pass.stats.scale, 0);
  assert.ok(pass.needsSwap && renderer.autoClear && clear === .5);
  assert.ok(pass.wheels.group.children.every(m => !m.visible && m.geometry !== im.geometry));
  pass.setLevel('subtle');
  assert.equal(run(3), 4);
  near(pass.u.hub.value[0].w, 60*shutter*.55);
  cam.position.x += 5;
  assert.equal(run(4), 0);
  cam.position.x -= 5;
  assert.equal(run(5), 0);
  assert.equal(run(6), 0);
  assert.equal(run(7), 4);
  stage.under = true;
  assert.equal(run(8), 0);
  stage.under = false;
  pass.setLevel('off');
  assert.equal(run(9), 0);
  assert.equal(pass.needsSwap, false);
  assert.equal(masks, 3);
  pass.dispose();
});
