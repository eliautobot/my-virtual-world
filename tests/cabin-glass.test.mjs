// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { VEHICLE_KINDS } from '../shared/vehicle-specs.js';
import { extraModels } from '../client/js/render/car-variants.js';
import { createVehicleAsset } from '../client/js/render/vehicle-assets.js';
import { deckGlass, taxiGlass } from '../client/js/render/cabin-glass.js';
const { frame, shell } = await import('../client/js/render/airframe.js');
const { pilotEye } = await import('../client/js/render/flight-deck.js');
const { helmGlass } = await import('../client/js/render/boat-helm.js');
const { windshield } = await import('../client/js/render/marine-fittings.js');

function compile(material, kind = 'phong') {
  const shader = { ...T.ShaderLib[kind], uniforms: {} };
  material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /float gFres/);
  assert.ok(shader.fragmentShader.indexOf('float gFres') < shader.fragmentShader.indexOf('#include <tonemapping_fragment>'));
  return shader;
}

for (const kind of [...VEHICLE_KINDS, ...extraModels]) {
  test(kind.n + ' · animated windows enclose driver and passenger cameras', () => {
    const a = createVehicleAsset(kind);
    const p = a.parts.find(p => p.material.transparent);
    const mesh = new T.InstancedMesh(p.geometry, p.material.clone(), 1);
    (a.motion || a.plugs).bind(mesh);
    const s = compile(mesh.material);
    const b = s.uniforms.uGlassBox.value;
    const check = ([x, y, z]) => assert.ok(Math.abs(x) < b.x && y < b.y + .03 && y > b.y * .42 && z > b.z && z < b.w);
    check(a.cockpit.eye);
    for (const seat of a.seats.filter(Boolean)) {
      check([seat.x, Math.min(seat.lining - .09, seat.top + .72), seat.back + .125]);
    }
    assert.match(s.vertexShader, /glassMV \*= instanceMatrix/);
    assert.ok(s.vertexShader.indexOf('vGlassP = transformed') > s.vertexShader.indexOf('if(aJoint==5.) transformed'));
    assert.equal(s.fragmentShader.includes('abs(vColor.r-.22)'), !!a.cockpit.gt);
    const ray = new T.Raycaster(new T.Vector3(...a.cockpit.eye), new T.Vector3(.02, .015, 1).normalize());
    const hits = ray.intersectObject(new T.Mesh(p.geometry, p.material));
    assert.ok(hits.some(h => h.face.normal.dot(ray.ray.direction) > 0), 'retains a back face after removing duplicate skins');
    mesh.geometry.dispose();
    mesh.material.dispose();
    mesh.customDepthMaterial.dispose();
    mesh.dispose();
  });
}

for (const van of [false, true]) {
  test((van ? 'Robovan' : 'Cybercab') + ' · mirrored glass accepts both windings', () => {
    const m = new T.MeshStandardMaterial();
    const pivot = van ? [0,0,0] : [-.837, .803, 1.024];
    taxiGlass(m, van, pivot);
    const shader = compile(m, 'standard');
    assert.deepEqual(shader.uniforms.uGlassOrigin.value.toArray(), pivot);
    assert.ok(!shader.fragmentShader.includes('!gl_FrontFacing &&'));
    m.dispose();
  });
}

for (const type of ['prop','jet','heli']) {
  test(type + ' · inner sheet faces the pilot and uses the same UVs as the lining', () => {
    const f = frame();
    shell(f, type, true);
    const g = f.build().geo;
    const mesh = deckGlass(g, s => { s.uniforms.mask = { value: true }; });
    assert.equal(mesh.name, 'pilot-glass');
    assert.equal(mesh.material.depthWrite, false);
    assert.ok(compile(mesh.material).uniforms.mask.value);
    for (const x of [-1, .034, 1]) {
      const r = new T.Raycaster(pilotEye(type),new T.Vector3(x, .03, x === .034 ? 1 : .18).normalize());
      const hits = r.intersectObject(mesh);
      assert.ok(hits.length && hits[0].uv.y < 0 && hits[0].uv.x > 0);
    }
    g.dispose();
    mesh.material.dispose();
  });
}

for (const type of ['coastal','skiff']) {
  test(type + ' · curved windshield shares every rim vertex and is visible only from aft', () => {
    const m = helmGlass(type);
    assert.equal(m.visible, false);
    assert.equal(m.material.side, T.BackSide);
    assert.equal(m.material.depthWrite, false);
    assert.equal(m.geometry.index.count, 60);
    assert.deepEqual([...m.geometry.attributes.position.array], [...new Float32Array(windshield(type).flat(2))]);
    const mid = new T.Vector3().fromArray(windshield(type)[5][0]); mid.y += .06;
    assert.ok(new T.Raycaster(mid.add(new T.Vector3(.012,0,-1)),new T.Vector3(0,0,1)).intersectObject(m).length);
    compile(m.material);
    m.geometry.dispose();
    m.material.dispose();
  });
}
