// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { ShaderLib, Vector3 } from 'three';

const hooks = registerHooks({
  resolve(spec, ctx, next) {
    return next(spec.startsWith('/shared/') ? new URL('..' + spec, import.meta.url).href : spec, ctx);
  },
});
globalThis.window = { devicePixelRatio: 1 };
const { MODELS, FOLD, builtStride, faunaMaterial } = await import('../client/js/render/fauna-models.js');
hooks.deregister();
delete globalThis.window;

const read = id => JSON.parse(readFileSync(new URL('../shared/world-config/species/' + id + '.json', import.meta.url)));
const built = read('index').species.map(read).filter(sp => !sp.asset);
const geometry = Object.fromEntries(built.map(({ model, id }) => [id, MODELS[model](id)]));
const point = (attr, i) => new Vector3().fromBufferAttribute(attr, i);
const low = positions => Math.min(...positions.map(p => p.y));
const near = (a,b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b);

function part(id, tag) {
  const { position, aPart } = geometry[id].attributes;
  const out = [];
  for (let i = 0; i < position.count; i++) if (aPart.getX(i) === tag) out.push(point(position,i));
  assert.ok(out.length, id + ' missing part ' + tag);
  return out;
}

test('each built animal is a single indexed mesh with complete, consistently wound rigid parts', () => {
  assert.ok(built.length >= 12);
  for (const [id, geo] of Object.entries(geometry)) {
    const { position, normal, aPart, aTone } = geo.attributes;
    assert.equal(geo.groups.length, 0, id);
    assert.ok(geo.index.count / 3 <= 1600, id);
    for (const attr of [position, normal, aPart, aTone]) {
      assert.equal(attr.count, position.count, id);
      assert.ok(attr.array.every(Number.isFinite), id);
    }
    for (let i = 0; i < geo.index.count; i += 3) {
      const [a,b,c] = geo.index.array.subarray(i,i+3);
      assert.equal(aPart.getX(a), aPart.getX(b), id);
      assert.equal(aPart.getX(b), aPart.getX(c), id);
      const origin = point(position,a);
      const face = point(position,b).sub(origin).cross(point(position,c).sub(origin));
      assert.ok(face.dot(point(normal,a).add(point(normal,b)).add(point(normal,c))) > 0, id);
    }
  }
});

test('all birds, insects and fish have paired, mirrored wings or fins with a shared hinge axis', () => {
  for (const id of ['songbird', 'crow', 'owl', 'gull', 'gull-beach', 'butterfly', 'firefly', 'fish', 'reef-fish']) {
    const left = part(id,1), right = part(id,2);
    assert.equal(left.length, right.length, id);
    left.forEach((p,i) => {
      near(p.x,right[i].x); near(p.y,right[i].y); near(p.z,-right[i].z);
      assert.ok(p.z >= 0, id);
    });
  }
});

test('perched feet touch the stand plane and the bill can peck without piercing the ground', () => {
  for (const { model, id } of built.filter(sp => FOLD[sp.model])) {
    const gull = model === 'seagull', stand = gull ? .31 : .19;
    near(low(part(id,9)), -stand);
    const crow = id === 'crow', pitch = crow ? .54 : FOLD[model][3];
    const head = part(id, crow ? 7.25 : 7);
    const clearance = Math.min(...head.map(({ x,y }) =>
      stand + (gull ? 0 : .054) + .1 + (y - .1) * Math.cos(pitch) - (x - .3) * Math.sin(pitch)));
    assert.ok(clearance >= 0 && clearance < .03, id + ' ' + clearance);
  }
});

test('all four stance groups have distinct joints, exactly grounded soles and bounded local strides', () => {
  for (const id of ['rabbit','crab']) {
    for (let tag = 3; tag <= 6; tag++) {
      assert.ok(low(part(id,tag)) > 0);
      assert.ok(low(part(id,tag + .25)) > 0);
      near(low(part(id,tag + .5)), 0);
    }
    const sp = read(id);
    const step = builtStride(id, sp.speed / sp.size);
    const run = builtStride(id, (sp.run || 3) / sp.size);
    assert.ok(step > 0 && run > step);
    assert.ok(builtStride(id, 1e4) <= (id === 'rabbit' ? 5.6 : 1.35));
  }
  assert.equal(builtStride('songbird',5), 0);
});

test('a beaver paddle has thickness and an upper surface, and the tail forks stay rooted in the fish', () => {
  const paddle = part('beaver',8);
  assert.ok(low(paddle) < 0 && Math.max(...paddle.map(p => p.y)) > .03);
  for (const id of ['fish','reef-fish','beaver']) {
    const body = part(id,0), tail = part(id,8);
    assert.ok(Math.max(...tail.map(p => p.x)) > Math.min(...body.map(p => p.x)), id);
    assert.ok(Math.max(...tail.map(p => p.x)) < 0, id);
  }
});

test('pose lighting is transformed before Three converts normals; the unlit signal also gets a position', () => {
  for (const model of new Set(built.map(sp => sp.model))) {
    const mat = faunaMaterial(model);
    const sh = { ...(mat.isMeshBasicMaterial ? ShaderLib.basic : ShaderLib.standard), uniforms: {} };
    mat.onBeforeCompile(sh);
    assert.ok(sh.uniforms.uTime && !sh.vertexShader.includes('#include <begin_vertex>'), model);
    if (mat.isMeshStandardMaterial) {
      const pose = sh.vertexShader.indexOf('animate(position, objectNormal)');
      assert.ok(pose > 0 && pose < sh.vertexShader.indexOf('#include <defaultnormal_vertex>'), model);
    } else assert.match(sh.vertexShader, /transformed = animate\(position,/);
    mat.dispose();
  }
});
