// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { createVehicleAsset } from '../client/js/render/vehicle-assets.js';
import { carModelIndex, extraModels } from '../client/js/render/car-variants.js';
import { requestDoor } from '../client/js/render/car-boarding.js';
import { BodyDamage } from '../client/js/render/vehicle-damage.js';
import { makeVehicleLampMaterial } from '../client/js/render/vehicle-effects.js';
import { roadShadows, distantBody } from '../client/js/render/vehicle-light.js';
import { VEHICLE_KINDS, CYBERTRUCK, CYBER_CHASSIS } from '../shared/vehicle-specs.js';
import { SERVICE_BASE, SERVICES } from '../shared/robotaxi.js';
import { roadHandling } from '../shared/vehicle-tuning.js';

test('road shadow filter chains with lamps, impact and moving parts, not with the depth pass', () => {
  for (const k of [...VEHICLE_KINDS, ...extraModels]) {
    const a = createVehicleAsset(k);
    const draw = a.parts.map((p) => {
      const mat = p.lit ? makeVehicleLampMaterial(p.material, { value: 1 }) : p.material.clone();
      const mesh = new T.InstancedMesh(p.geometry, mat, 1);
      (a.motion || a.plugs).bind(mesh);
      if (!mat.transparent) new BodyDamage().bind(mat);
      const key = mat.customProgramCacheKey();
      roadShadows(mesh, true, p.lit);
      assert.notEqual(mat.customProgramCacheKey(), key);
      const shader = { uniforms: {}, ...T.ShaderLib[mat.isMeshPhongMaterial ? 'phong' : 'lambert'] };
      shader.uniforms = {};
      mat.onBeforeCompile(shader);
      assert.match(shader.vertexShader, /vDirectionalShadowCoord\[0\].*length\(roadDepth\)/);
      assert.match(shader.vertexShader, /attribute vec4 iOpen/);
      if (p.lit) assert.ok(shader.uniforms.uVehicleNight);
      assert.ok(mesh.receiveShadow);
      assert.ok(mesh.customDepthMaterial);
      return mesh.castShadow;
    });
    assert.deepEqual(draw, [true, false, false]);
  }
});

test('distance choice sticks through the boundary, never uses distant geometry for a rider', () => {
  for (const cut of [32, 54]) {
    const car = {},
      other = {};
    assert.equal(distantBody(car, (cut - 1) ** 2, cut), false);
    assert.equal(distantBody(other, (cut + 1) ** 2, cut), true);
    for (let i = 0; i < 22; i++) {
      const d2 = (cut + Math.sin(i)) ** 2;
      assert.equal(distantBody(car, d2, cut), false);
      assert.equal(distantBody(other, d2, cut), true);
    }
    assert.equal(distantBody(car, (cut + 3) ** 2, cut), true);
    assert.equal(distantBody(other, (cut - 3) ** 2, cut), false);
    assert.equal(distantBody(car, 10000, cut, true), false);
  }
});

test('Cybertruck: AWD, fixed steel, correct contact points, four doors and five usable seats', () => {
  const a = createVehicleAsset(CYBERTRUCK);
  assert.equal(a.cockpit.panels[0].type, 'cybertruck');
  assert.ok(roadHandling({ kind: 'cybertruck', type: 'suv' }, 906).transfer);
  assert.deepEqual(
    a.wheels.map((w) => w.centre),
    CYBER_CHASSIS.axles.flatMap((z) => [-0.886, 0.886].map((x) => [x, 0.44, z]))
  );
  assert.equal(a.seats.length, 5);
  assert.equal(a.seats[3].x, 0);
  const doors = [0, 0, 0, 0];
  for (const i of [0, 1, 2, 3, 4]) requestDoor(doors, a.seats[i], i, i === 4 ? 0.2 : 1);
  assert.deepEqual(doors, [1, 1, 1, 1]);
  assert.equal(carModelIndex({ k: 2, id: 906 }), 12);
  for (const [i, taxi] of SERVICES.entries())
    assert.equal(carModelIndex({ k: 4, id: SERVICE_BASE + i }), VEHICLE_KINDS.length + extraModels.length + i);
});
