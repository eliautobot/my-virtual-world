// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';

const { MotionBlurPass, speedGate, shutterScale, isCut, levelOf, blurShader, RIDE_PROFILES, MOTION_BLUR_QUALITY } = await import('../client/js/render/motion-blur.js');

/** A pass on a fake stage; each step moves the camera (and the ride) and runs the pass's per-frame setup. */
function rig({ quality = 'high', ride = null } = {}) {
  const camera = new T.PerspectiveCamera(62, 16 / 9, 0.5, 5000);
  const stage = { q: { name: quality }, camera, under: null, atmosphere: { u: { tDepth: { value: {} } } } };
  const state = { ride };
  const pass = new MotionBlurPass(stage, { ride: m => { if (!state.ride) return null; if (state.ride.box) m.copy(state.ride.matrix); return state.ride; } });
  pass.setSize(1920, 1080);
  const renderer = { draws: 0, setRenderTarget() {}, render() { this.draws++; } };
  let t = 1000;
  const step = (fn, dt = 1 / 60) => {
    fn?.(camera, state);
    camera.updateMatrixWorld(); camera.updateProjectionMatrix();
    t += dt * 1000; const now = performance.now; performance.now = () => t;
    try { pass.render(renderer, { texture: {} }, { texture: {} }); } finally { performance.now = now; }
  };
  return { pass, camera, state, renderer, step };
}
/** Screen blur (pixels) the shader computes for world point w, from the pass's uniforms (same maths as the GLSL). */
function blurPx(pass, camera, w, { rigid = false, sky = false } = {}) {
  const u = pass.u, rel = new T.Vector3().copy(w).sub(camera.position);
  const ndc = w.clone().project(camera), uv = new T.Vector2(ndc.x * 0.5 + 0.5, ndc.y * 0.5 + 0.5);
  let pc;
  if (sky) pc = new T.Vector4(rel.x, rel.y, rel.z, 0).applyMatrix4(u.prevWorld.value);
  else if (rigid) { const l = new T.Vector4(rel.x, rel.y, rel.z, 1).applyMatrix4(u.rideInv.value); pc = new T.Vector4(l.x, l.y, l.z, 1).applyMatrix4(u.prevRide.value); }
  else pc = new T.Vector4(rel.x - u.delta.value.x, rel.y - u.delta.value.y, rel.z - u.delta.value.z, 1).applyMatrix4(u.prevWorld.value);
  const prev = new T.Vector2(pc.x / pc.w * 0.5 + 0.5, pc.y / pc.w * 0.5 + 0.5);
  const v = uv.sub(prev).multiplyScalar(u.scale.value).multiply(u.res.value);
  return Math.min(v.length(), u.maxPx.value);
}
const car = (speed, x = 0, z = 0, yaw = 0, cabin = false) => ({ kind: 'car', id: 'car:1', cabin, speed, matrix: new T.Matrix4().compose(new T.Vector3(x, 0, z), new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), yaw), new T.Vector3(1, 1, 1)),
  box: { min: new T.Vector3(-1.05, 0.06, -2.4), max: new T.Vector3(1.05, 1.5, 2.4) }, taper: 0, taperZ: 0 });

test('speed gate per vehicle kind: none while parking or taxiing, full at speed', () => {
  assert.equal(speedGate('car', 2), 0); assert.equal(speedGate('car', 30), 1); assert.ok(speedGate('car', 12) > 0.3 && speedGate('car', 12) < 0.7);
  assert.equal(speedGate('boat', 1), 0); assert.equal(speedGate('boat', 12), 1);
  assert.equal(speedGate('air', 10), 0); assert.equal(speedGate('air', 80), 1);
  assert.equal(speedGate('car', -30), 1, 'reverse counts'); assert.equal(speedGate('walk', 30), 0); assert.equal(speedGate('car', NaN), 0);
});

test('exposure is frame-rate independent and cockpit is shorter and more rotation-stable than chase', () => {
  assert.ok(Math.abs(shutterScale(1 / 60, 1 / 60) - 1) < 1e-9);
  assert.ok(Math.abs(shutterScale(1 / 60, 1 / 30) * (1 / 30) - shutterScale(1 / 60, 1 / 120) * (1 / 120)) < 1e-9, 'same exposure seconds at any fps');
  for (const p of [RIDE_PROFILES.car, RIDE_PROFILES.boat, RIDE_PROFILES.air]) { assert.ok(p.cabin.exposure < p.chase.exposure); assert.ok(p.cabin.rot < p.chase.rot); assert.ok(p.cabin.maxH <= p.chase.maxH); }
  assert.equal(levelOf('nonsense'), 'realistic'); assert.equal(levelOf('off'), 'off');
  assert.ok(isCut(60, 0, 20, 1 / 60)); assert.ok(isCut(0, 1, 20, 1 / 60)); assert.ok(!isCut(0.5, 0.01, 30, 1 / 60));
});

test('the shader caps taps per quality and compiles to a bounded loop', () => {
  for (const [q, { samples }] of Object.entries(MOTION_BLUR_QUALITY)) { const s = blurShader(samples); assert.match(s, new RegExp(`i<${samples};`)); assert.match(s, /if\(len<\.6\)/); assert.ok(samples <= 14, q); }
});

test('walking: the pass draws nothing and swaps nothing', () => {
  const R = rig();
  for (let i = 0; i < 30; i++) R.step(c => c.position.x += 0.05);
  assert.equal(R.renderer.draws, 0); assert.equal(R.pass.needsSwap, false); assert.equal(R.pass.stats.active, 0);
});

test('driving: blur follows real proximity — near roadside objects streak, distant ones barely, the road ahead stays sharp', () => {
  const v = 30, R = rig({ ride: car(v) });
  const drive = (c, s) => { s.ride.matrix.elements[14] += v / 60; c.position.set(0, 1.6, s.ride.matrix.elements[14] - 6); c.lookAt(0, 1.2, s.ride.matrix.elements[14] + 20); };
  R.step(drive); for (let i = 0; i < 40; i++) R.step(drive);
  assert.ok(R.pass.needsSwap && R.renderer.draws > 0, 'active at speed');
  const z = R.state.ride.matrix.elements[14];
  const near = blurPx(R.pass, R.camera, new T.Vector3(4, 0.5, z + 2)), mid = blurPx(R.pass, R.camera, new T.Vector3(25, 3, z + 40)), far = blurPx(R.pass, R.camera, new T.Vector3(150, 20, z + 400));
  const ahead = blurPx(R.pass, R.camera, new T.Vector3(0, 1.2, z + 200));
  assert.ok(near > 15, `near kerb streaks (${near.toFixed(1)} px)`); assert.ok(near > mid * 3 && mid > far * 3, `${near.toFixed(1)} > ${mid.toFixed(1)} > ${far.toFixed(2)}`);
  assert.ok(ahead < 1, `focus of expansion sharp (${ahead.toFixed(2)} px)`);
  assert.ok(near <= 0.045 * 1080 + 1e-6, 'capped streak');
});

test('the ridden vehicle stays sharp while the world blurs (rigid reprojection), also while turning', () => {
  const v = 30, R = rig({ ride: car(v) }); let yaw = 0, x = 0, z = 0;
  const drive = (c, s) => { yaw += 0.4 / 60; x += Math.sin(yaw) * v / 60; z += Math.cos(yaw) * v / 60; s.ride = car(v, x, z, yaw);
    const back = new T.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)); c.position.set(x + back.x * 6, 2.2, z + back.z * 6); c.lookAt(x + Math.sin(yaw) * 10, 1, z + Math.cos(yaw) * 10); };
  R.step(drive); for (let i = 0; i < 30; i++) R.step(drive);
  const roof = new T.Vector3(0, 1.4, 0.5).applyMatrix4(R.state.ride.matrix), bumper = new T.Vector3(0.8, 0.5, -2.2).applyMatrix4(R.state.ride.matrix);
  assert.ok(blurPx(R.pass, R.camera, roof, { rigid: true }) < 0.6, 'roof crisp'); assert.ok(blurPx(R.pass, R.camera, bumper, { rigid: true }) < 0.6, 'bumper crisp');
  const wall = new T.Vector3(5, 1, 2).applyMatrix4(R.state.ride.matrix);
  assert.ok(blurPx(R.pass, R.camera, wall) > 8, 'world beside the car blurs');
});

test('cockpit: less blur than chase at the same speed and distance; head turns are stabilised', () => {
  const run = cabin => { const R = rig({ ride: car(30, 0, 0, 0, cabin) });
    const drive = (c, s) => { s.ride = car(30, 0, s.ride.matrix.elements[14] + 0.5, 0, cabin); const z = s.ride.matrix.elements[14]; c.position.set(0.35, 1.15, z + 0.2); c.lookAt(0.35, 1.1, z + 20); };
    R.step(drive); for (let i = 0; i < 40; i++) R.step(drive); return blurPx(R.pass, R.camera, new T.Vector3(4, 1, R.state.ride.matrix.elements[14] + 4)); };
  const chase = run(false), cockpit = run(true);
  assert.ok(cockpit < chase && cockpit > 0.4 * chase, `cockpit ${cockpit.toFixed(1)} vs chase ${chase.toFixed(1)}`);
});

test('sky moves only with rotation; teleports and view switches are cuts', () => {
  const R = rig({ ride: car(30) });
  const drive = (c, s) => { s.ride.matrix.elements[14] += 0.5; const z = s.ride.matrix.elements[14]; c.position.set(0, 2, z - 6); c.lookAt(0, 1, z + 20); };
  R.step(drive); for (let i = 0; i < 30; i++) R.step(drive);
  assert.ok(blurPx(R.pass, R.camera, R.camera.position.clone().add(new T.Vector3(0, 0.3, 1).normalize().multiplyScalar(1e5)), { sky: true }) < 0.05);
  const before = R.pass.stats.cuts;
  R.step(c => c.position.x += 500); assert.equal(R.pass.needsSwap, false); assert.equal(R.pass.stats.cuts, before + 1);
  R.step((c, s) => { s.ride = { ...s.ride, cabin: true }; }); assert.equal(R.pass.needsSwap, false);
});

test('boats and aircraft: water and ground blur by proximity; Off and underwater disable', () => {
  const boat = speed => ({ kind: 'boat', id: 'boat:1', cabin: false, speed, box: null });
  const R = rig({ ride: boat(12) }); let z = 0;
  const sail = c => { z += 0.2; c.position.set(0, 3, z - 9); c.lookAt(0, 0, z + 20); };
  R.step(sail); for (let i = 0; i < 40; i++) R.step(sail);
  const wake = blurPx(R.pass, R.camera, new T.Vector3(3, 0, z - 2)), sea = blurPx(R.pass, R.camera, new T.Vector3(40, 0, z + 120));
  assert.ok(wake > 6 && wake > sea * 5, `near water ${wake.toFixed(1)} vs far ${sea.toFixed(2)}`);
  const A = rig({ ride: { kind: 'air', id: 'air:1', cabin: false, speed: 70, box: null } }); let az = 0;
  const fly = c => { az += 70 / 60; c.position.set(0, 60, az - 14); c.lookAt(0, 58, az + 50); };
  A.step(fly); for (let i = 0; i < 40; i++) A.step(fly);
  const low = blurPx(A.pass, A.camera, new T.Vector3(20, 40, az + 30)), ground = blurPx(A.pass, A.camera, new T.Vector3(0, 0, az + 900));
  assert.ok(low > ground * 4, `close terrain ${low.toFixed(1)} vs distant ${ground.toFixed(2)}`);
  A.pass.setLevel('off'); for (let i = 0; i < 40; i++) A.step(fly); assert.equal(A.pass.needsSwap, false);
  R.pass.stage.under = { kind: 'sea', depth: 1 }; for (let i = 0; i < 40; i++) R.step(sail); assert.equal(R.pass.needsSwap, false);
});

test('Sim camera: slow orbits stay crisp, quick flicks and fast zooms blur; its own switch, independent of vehicles', () => {
  const cam = () => ({ kind: 'cam', id: 'cam', cabin: false, speed: 0, dist: 40, box: null });
  const orbit = (R, rate, n = 40) => { let a = 0; for (let i = 0; i < n; i++) R.step(c => { a += rate / 60; c.position.set(Math.sin(a) * 40, 25, Math.cos(a) * 40); c.lookAt(0, 0, 0); }); };
  const slow = rig({ ride: cam() }); orbit(slow, 0.3);
  assert.equal(slow.pass.needsSwap, false, 'slow orbit: no blur'); assert.equal(slow.renderer.draws, 0);
  const fast = rig({ ride: cam() }); orbit(fast, 4);
  assert.ok(fast.pass.needsSwap && fast.pass.stats.scale > 0.5, `quick flick blurs (${fast.pass.stats.scale.toFixed(2)})`);
  const edge = blurPx(fast.pass, fast.camera, new T.Vector3(30, 0, -30)), target = blurPx(fast.pass, fast.camera, new T.Vector3(0, 0, 0));
  assert.ok(edge > 3, `the view sweeps (${edge.toFixed(1)} px)`); assert.ok(target <= edge + 1e-9);
  // vehicles Off doesn't switch the Sim camera off, and the Sim switch alone does
  fast.pass.setLevel('off'); orbit(fast, 4, 10); assert.ok(fast.pass.needsSwap);
  fast.pass.setSim(false); orbit(fast, 4, 2); assert.equal(fast.pass.needsSwap, false);
  // a fast zoom: radial, the middle of the view stays sharp
  const z = rig({ ride: cam() }); let d = 120;
  for (let i = 0; i < 30; i++) z.step(c => { d *= 0.93; c.position.set(0, d * 0.6, d); c.lookAt(0, 0, 0); });
  assert.ok(z.pass.needsSwap, 'fast zoom blurs');
  assert.ok(blurPx(z.pass, z.camera, new T.Vector3(0, 0, 0)) < 0.6, 'zoom target sharp');
  // a jump across the city in one frame is a cut, not a smear
  const j = rig({ ride: cam() }); orbit(j, 4); const cuts = j.pass.stats.cuts; j.step(c => c.position.x += 400); assert.equal(j.pass.stats.cuts, cuts + 1);
});
