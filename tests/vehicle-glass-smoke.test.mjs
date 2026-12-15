// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';

const { CoachFinish } = await import('../client/js/render/car-mesh.js');
globalThis.window ??= { devicePixelRatio: 1, addEventListener() {} };
const { TyreSmoke, SMOKE_QUALITY, SMOKE_SLIP, smokeAmount, puffAt, puffAtlas } = await import('../client/js/render/tyre-smoke.js');

const phong = () => ({ uniforms: {}, vertexShader: T.ShaderLib.phong.vertexShader, fragmentShader: T.ShaderLib.phong.fragmentShader });

test('cabin glass: every model\'s glass gets the inner face after its own code; paint is untouched', () => {
  const glass = new CoachFinish({ transparent: true }), sh = phong();
  glass.onBeforeCompile(sh);
  const f = sh.fragmentShader, inside = f.indexOf('if (!gl_FrontFacing && gl_FragColor.a < .1)');
  assert.ok(inside > 0, 'inner face block');
  assert.ok(f.indexOf('#include <opaque_fragment>') < inside && inside < f.indexOf('#include <tonemapping_fragment>'), 'after the glass alpha is final, before tone mapping');
  assert.match(f, /varying vec3 vGlassP;/); assert.match(sh.vertexShader, /vGlassP = transformed;/);
  for (const k of ['gFres', 'gDash', 'gBand', 'gGlare', 'gTint']) assert.ok(f.includes(k), k);
  // a subclass that rewrites the glass's back-face alpha after the base (as the Z32 and GT glass do) still ends up before it
  class Optic extends CoachFinish { onBeforeCompile(s) { super.onBeforeCompile(s); s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a = gl_FrontFacing ? .2 : .026;\n#include <opaque_fragment>'); } }
  const z = phong(); new Optic({ transparent: true }).onBeforeCompile(z);
  assert.ok(z.fragmentShader.indexOf('.026') < z.fragmentShader.indexOf('if (!gl_FrontFacing && gl_FragColor.a < .1)'));
  const paint = phong(); new CoachFinish({}).onBeforeCompile(paint);
  assert.ok(!paint.fragmentShader.includes('gl_FragColor.a < .1') && !paint.vertexShader.includes('vGlassP'));
  assert.notEqual(new CoachFinish({ transparent: true }).customProgramCacheKey(), 'coach-glass-3', 'new program, not a stale cached one');
});

test('smoke: a gripping tyre makes none, a spinning one the most', () => {
  assert.equal(smokeAmount(0), 0); assert.equal(smokeAmount(SMOKE_SLIP), 0); assert.equal(smokeAmount(1), 1);
  assert.ok(smokeAmount(0.6) > 0 && smokeAmount(0.6) < smokeAmount(0.8));
});

test('smoke physics: slows in the air, drifts downwind, rises warm, never runs away', () => {
  const p0 = { x: 0, y: 0, z: 0 }, v0 = { x: -4, y: 0.8, z: 0 }, w = { x: 0, y: 0, z: 3 };
  const a = puffAt(p0, v0, w, 0.5), b = puffAt(p0, v0, w, 5);
  assert.ok(b.x < 0 && b.x > -3, `thrown back then stopped by drag (${b.x.toFixed(2)})`);
  assert.ok(b.z > 10, `carried by the wind (${b.z.toFixed(1)})`); assert.ok(b.y > a.y && b.y < 4, `rises (${b.y.toFixed(2)})`);
  const calm = puffAt(p0, v0, { x: 0, y: 0, z: 0 }, 8);
  assert.ok(Math.abs(calm.z) < 1e-9 && calm.y < 6);
});

test('smoke: emission follows time, not frame rate, and stops with grip or without ground contact', () => {
  const count = fps => { const s = new TyreSmoke(new T.Scene(), { q: { name: 'high' } }); let t = 10;
    for (let i = 0; i <= fps; i++, t += 1 / fps) s.wheels(1, [{ contact: true, slip: 1, point: { x: 0, y: 0, z: 0 } }], t, 0);
    return s.stats.emitted; };
  const a = count(30), b = count(60), c = count(144);
  assert.ok(Math.abs(a - SMOKE_QUALITY.high.rate) <= 2 && Math.abs(b - a) <= 2 && Math.abs(c - a) <= 2, `${a} ${b} ${c}`);
  const s = new TyreSmoke(new T.Scene(), { q: { name: 'low' } });
  for (let i = 0, t = 0; i < 120; i++, t += 1 / 60) s.wheels(2, [{ contact: false, slip: 1, point: { x: 0, y: 0, z: 0 } }, { contact: true, slip: 0.3, point: { x: 1, y: 0, z: 0 } }, { contact: true, slip: 1, point: null }], t, 0);
  assert.equal(s.stats.emitted, 0);
  assert.equal(s.N, SMOKE_QUALITY.low.pool);
});

test('smoke: only new puffs are uploaded (wrapping ring gives two ranges); idle frames upload nothing; hidden when gone', () => {
  const s = new TyreSmoke(new T.Scene(), { q: { name: 'low' } }), N = s.N;
  s.next = N - 3; for (let i = 0; i < 5; i++) s.emit(0, 0, 0, 0, 0, 0, 1, 1);
  s.update(1, 1 / 60);
  assert.deepEqual(s.aT.updateRanges, [{ start: (N - 3) * 4, count: 12 }, { start: 0, count: 8 }]);
  assert.ok(s.mesh.visible);
  const v = s.aT.version; s.update(1.1, 1 / 60); assert.equal(s.aT.version, v, 'no upload without new puffs');
  s.update(1 + 60, 1 / 60); assert.equal(s.mesh.visible, false, 'nothing drawn once every puff is gone');
});

test('smoke puff atlas: four soft billows with relief, transparent at the borders', () => {
  const t = puffAtlas(32), d = t.image.data, S = 64;
  assert.equal(t.image.width, S);
  const at = (x, y) => d[(y * S + x) * 4];
  for (const [ox, oy] of [[0, 0], [32, 0], [0, 32], [32, 32]]) { assert.ok(at(ox + 16, oy + 16) > 60, 'dense middle'); assert.equal(at(ox, oy), 0, 'clear corner'); }
});
