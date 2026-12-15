// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { customCar } from '../client/js/render/garage-car.js';
import { inventory, glows, stock } from '../shared/garage.js';
import { lightField, receiveGlow, roadGlow } from '../client/js/render/underglow.js';

for (const s of inventory) {
  test(s.model + ': only recessed emitters travel with the car; factory off', () => {
    const b = stock(s), plain = customCar(s, b);
    assert.equal(plain.underglow, undefined);
    assert.equal(plain.body.getObjectByName('LED ground wash'), undefined);
    plain.dispose();
    const car = customCar(s, { ...b, glow: 2, sill: 3, tail: 3, nose: 3 });
    const lamp = car.underglow, a = car.asset;
    assert.ok(lamp.color.equals(new T.Color(glows[1])));
    assert.ok(lamp.start > a.wheels[2].centre[2] + a.wheel.radius);
    assert.ok(lamp.end < a.wheels[0].centre[2] - a.wheel.radius);
    assert.ok(lamp.start < 0 && lamp.end > 0 && lamp.side < car.dim.W / 2);
    const bar = car.body.getObjectByName('LED ground wash');
    assert.equal(bar.userData.role, 'underbody emitters');
    assert.equal(bar.material.transparent, false);
    assert.equal(bar.material.side, T.FrontSide);
    const g = bar.geometry;
    g.computeVertexNormals();
    g.computeBoundingBox();
    assert.ok(g.boundingBox.min.y > .08 && g.boundingBox.max.y < .35);
    assert.ok(g.boundingBox.min.z > -car.dim.L/2 && g.boundingBox.max.z < car.dim.L/2);
    for (let j=0; j<g.attributes.normal.count; j++) assert.ok(g.attributes.normal.getY(j) < -.99);
    let disposed = false;
    g.addEventListener('dispose', () => { disposed = true; });
    car.dispose();
    assert.ok(disposed);
  });
}

test('Road light list is bounded, reused every frame; no spill between camera and booth', () => {
  const road = lightField(2), booth = lightField(1), pose = new T.Matrix4();
  const s = inventory[3], car = customCar(s, { ...stock(s), glow: 5 });
  const { uLEDCount: count, uLEDTint: tint } = road.uniforms;
  road.offer(undefined, pose);
  road.offer(car.underglow, pose, 40**2);
  road.offer(car.underglow, pose.makeRotationZ(Math.PI));
  assert.equal(count.value, 0);
  pose.identity();
  road.offer(car.underglow, pose, 5**2);
  road.offer(car.underglow, pose, 29**2);
  road.offer(car.underglow, pose, 30**2);
  assert.equal(count.value, 2);
  assert.equal(tint.value[3], 1);
  assert.ok(tint.value[7] > 0 && tint.value[7] < 1);
  assert.equal(booth.uniforms.uLEDCount.value, 0);
  booth.offer(car.underglow, pose);
  road.clear(.72);
  assert.equal(road.uniforms.uUnderNight.value, .72);
  assert.equal(count.value, 0);
  assert.equal(booth.uniforms.uLEDCount.value, 1);
  car.dispose();
});

test('The sampled pose includes pitch, bank, yaw and translation and full vertical separation', () => {
  const field = lightField(1), s=inventory[2], car=customCar(s,{ ...stock(s), glow: 4 });
  const { uLEDOrigin: origin, uLEDRight: right, uLEDFwd: front } = field.uniforms;
  for (const rise of [0,.13,.45,1.4,0]) {
    const pose = new T.Matrix4().makeRotationFromEuler(new T.Euler(.14,1.35,-.08,'YXZ')).setPosition(117,2.5+rise,322);
    field.clear();
    field.offer(car.underglow,pose);
    const x=new T.Vector3().fromArray(right.value), z=new T.Vector3().fromArray(front.value);
    const up=new T.Vector3().crossVectors(z,x);
    const roadPoint=new T.Vector3(.81,-rise,-.6).applyMatrix4(pose);
    const local=roadPoint.sub(new T.Vector3().fromArray(origin.value));
    assert.ok(Math.abs(-local.dot(up)-rise)<1e-5);
    assert.ok(Math.abs(local.dot(x)-.81)<1e-5);
    assert.ok(Math.abs(local.dot(z)+.6)<1e-5);
  }
  car.dispose();
});

test('Receiver chains material edits, uses actual world position and has a distinct program cache key', () => {
  const mat = new T.MeshStandardMaterial();
  mat.onBeforeCompile = shader => { shader.uniforms.existing = { value: 1 }; };
  mat.customProgramCacheKey = () => 'wet';
  const shader = { uniforms: {}, fragmentShader: T.ShaderLib.standard.fragmentShader };
  receiveGlow(mat,'vGPos').onBeforeCompile(shader);
  assert.equal(mat.customProgramCacheKey(), 'wet|led-vGPos');
  assert.equal(shader.uniforms.existing.value, 1);
  assert.equal(shader.uniforms.uLEDCount,roadGlow.uniforms.uLEDCount);
  assert.ok(shader.fragmentShader.includes('underLight(vGPos, diffuseColor.rgb, uUnderNight)'));
  assert.equal(shader.fragmentShader.split('#include <opaque_fragment>').length, 2);
  mat.dispose();
});
