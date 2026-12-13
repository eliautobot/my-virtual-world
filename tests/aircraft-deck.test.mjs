// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { AIRCRAFT, SEATS } from '../shared/aircraft-specs.js';
import { floatingPieces } from './helpers/mesh-pieces.mjs';
import { fromAngles } from '../shared/flight-model.js';

const { MODELS, PARKED, flyingParts, setUndercarriage, gearOffset } = await import('../client/js/render/aircraft-models.js');
const { decks, pilotEye, cabin, placePilot } = await import('../client/js/render/flight-deck.js');

const { profiles, sectionAt } = await import('../client/js/render/airframe.js');
const { cockpitMaterial, leather, cloth, aluminium, rubber, quilt, walnut, mesh } =
  await import('../client/js/render/cockpit-material.js');

test('the pilot material owns a mipmapped tile, not the airfield or a world-space projection', () => {
  const outer = new T.MeshStandardMaterial();
  const mat = cockpitMaterial(outer),
    shader = { uniforms: {}, vertexShader: T.ShaderLib.standard.vertexShader, fragmentShader: T.ShaderLib.standard.fragmentShader };
  mat.onBeforeCompile(shader);
  const tile = shader.uniforms.uCabin.value;
  assert.notEqual(mat.customProgramCacheKey(), outer.customProgramCacheKey());
  assert.equal(tile.image.data.length, 256 * 256 * 4);
  assert.equal(tile.wrapS, T.RepeatWrapping);
  assert.equal(tile.wrapT, T.RepeatWrapping);
  assert.equal(tile.generateMipmaps, true);
  for (let c = 0; c < 4; c++) {
    const levels = new Set();
    for (let i = c; i < tile.image.data.length; i += 4) levels.add(tile.image.data[i]);
    assert.ok(levels.size > 75, 'real tonal variation on each material channel');
  }
  let released = 0;
  tile.addEventListener('dispose', () => released++);
  outer.addEventListener('dispose', () => assert.fail('outer shell still in use'));
  mat.dispose();
  assert.equal(released, 1);
});

for (const [type, make] of Object.entries(MODELS)) {
  test(type + ': all cockpit fittings lie inside the curved hull and connect to the liner', () => {
    const g = cabin(type),
      at = sectionAt(profiles[type]);
    assert.ok(g.index.count / 3 < 38000, 'budget for one local interior only');
    const { position: p, uv, normal } = g.attributes,
      finishes = new Set();
    for (let i = 0; i < p.count; i++) {
      if (uv.getX(i) >= 0) continue;
      finishes.add(-uv.getX(i));
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      const [, w, b, t, n] = at(z);
      const fraction = (Math.abs(x / w) ** n + Math.abs((2 * y - b - t) / (t - b)) ** n) ** (1 / n);
      assert.ok(fraction < 0.995, 'interior outside skin at ' + [x, y, z]);
    }
    assert.ok(normal.array.every(Number.isFinite));
    const required = [leather, cloth, aluminium, rubber, ...(type === 'jet' ? [quilt, walnut] : type === 'heli' ? [mesh] : [])];
    for (const id of required) assert.ok(finishes.has(id));
    assert.deepEqual(floatingPieces(g, 0.014), []);
  });

  test(type + ': same silhouette and runway contact at both distances', () => {
    const spec = AIRCRAFT[type],
      { pitch, lift } = PARKED[type];
    const sizes = [false, true].map((far) => {
      const g = make({ far });
      assert.ok(g.index.count / 3 < (far ? 3000 : 16000));
      const { position, normal, uv } = g.attributes;
      assert.equal(uv.count, position.count);
      assert.ok(uv.array.every(Number.isFinite));
      const v = new T.Vector3();
      for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(v.fromBufferAttribute(normal, i).length() - 1) < 0.001);
      g.rotateX(-pitch).translate(0, lift, 0);
      g.computeBoundingBox();
      const b = g.boundingBox,
        span = b.getSize(new T.Vector3());
      assert.ok(Math.abs(b.min.y) < 0.008, 'touches ground at rest');
      assert.ok(Math.abs(span.x - spec.span) < 0.06 * spec.span && Math.abs(span.z - spec.length) < 0.06 * spec.length);
      return span;
    });
    assert.ok(sizes[0].distanceTo(sizes[1]) < 0.04);
    assert.ok(Math.abs(gearOffset(type, pitch, 0)) < 0.001);
    assert.equal(gearOffset(type, 0.2, 1), 0);
  });

  test(type + ': pilot follows the bank and sees the main gauges on desktop and phone', () => {
    const local = pilotEye(type),
      seat = SEATS[type][0],
      D = decks[type];
    assert.equal(local.x, seat.x);
    assert.equal(local.z, seat.z);
    assert.ok(local.y > seat.y + 0.45 && local.y < seat.y + 0.7);
    const view = { local, eye: new T.Vector3(), quaternion: new T.Quaternion() };
    const aircraft = new T.Object3D();
    aircraft.position.set(227, 119.4, -45);
    aircraft.quaternion.copy(fromAngles(0.34, 0.14, -0.713));
    const inside = new T.Mesh(cabin(type));
    inside.material.side = T.DoubleSide;
    // Centre and usable half-width of the pilot's primary display, in metres.
    const [x, w] = { prop: [0, 0.334], jet: [0.382, 0.19], heli: [-0.239, 0.245] }[type];
    for (const aspect of [16 / 9, 390 / 844]) {
      placePilot(view, type, aircraft, 0, 0, aspect);
      assert.ok(aircraft.worldToLocal(view.eye.clone()).distanceTo(local) < 1e-6);
      const right = new T.Vector3(1, 0, 0).applyQuaternion(view.quaternion);
      assert.ok(right.distanceTo(new T.Vector3(-1, 0, 0).applyQuaternion(aircraft.quaternion)) < 1e-6);
      const camera = new T.PerspectiveCamera(view.fov, aspect, 0.035, 1000);
      camera.position.copy(view.eye);
      camera.quaternion.copy(view.quaternion);
      camera.updateMatrixWorld();
      for (const a of [-1, 0, 1])
        for (const b of [-0.49, 0, 0.49]) {
          const target = new T.Vector3(x + a * w, D.y + b * D.h, D.z - 0.002);
          const ray = new T.Raycaster(local, target.clone().sub(local).normalize(), 0, target.distanceTo(local));
          assert.equal(ray.intersectObject(inside).length, 0, 'no yoke or glare shield in the way');
          const ndc = aircraft.localToWorld(target).project(camera);
          assert.ok(Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1 && Math.abs(ndc.z) < 1, 'gauge inside view');
          if (aspect < 1) assert.ok(ndc.y > -0.49, 'gauge above the thumb controls');
        }
    }
  });
}

test('the jet folds just the undercarriage; jets sharing a batch can land independently', () => {
  const body = flyingParts('jet').body;
  const fleet = new T.InstancedMesh(body, new T.MeshBasicMaterial(), 2);
  const jet = new T.Mesh(body),
    v = new T.Vector3(),
    start = body.attributes.position;
  for (let h = 0; h < 35; h += 0.5) {
    const w = jet.morphTargetInfluences;
    setUndercarriage(w, h);
    assert.ok(w.every((x) => x >= 0 && x <= 1) && w[0] + w[1] <= 1.000001);
    if (h <= 7) assert.deepEqual(w, [0, 0]);
    if (h >= 29) assert.deepEqual(w, [0, 1]);
  }
  fleet.setMorphAt(1, jet);
  setUndercarriage(jet.morphTargetInfluences, 0);
  fleet.setMorphAt(0, jet);
  for (const i of [1, 0]) {
    fleet.getMorphAt(i, jet);
    let bottom = Infinity;
    for (let j = 0; j < start.count; j++) {
      jet.getVertexPosition(j, v);
      if (start.getY(j) > -0.45) assert.ok(v.equals(new T.Vector3().fromBufferAttribute(start, j)));
      bottom = Math.min(bottom, v.y);
    }
    if (i) assert.ok(bottom > -1.1, 'no wheels hanging below belly fairing');
    else assert.ok(Math.abs(bottom + AIRCRAFT.jet.gearH) < 0.001, 'gear back down');
  }
});

test('jet: the inner and outer windscreen follow identical, finely sampled contours', () => {
  const stations = (g, sign) => {
    const { position: p, uv } = g.attributes;
    const points = [];
    for (let i = 0; i < p.count; i++) {
      if (uv.getX(i) > 0 && uv.getY(i) * sign > 0 && p.getZ(i) > 2.839 && p.getZ(i) < 4.661 && p.getY(i) > 0) {
        points.push([p.getX(i), p.getY(i), p.getZ(i), uv.getX(i), Math.abs(uv.getY(i))]);
      }
    }
    return points;
  };
  const outline = stations(MODELS.jet({ far: false }), 1);
  assert.deepEqual(stations(cabin('jet'), -1), outline);
  const zs = [...new Set(outline.map((v) => v[2]))].sort((a, b) => a - b);
  assert.ok(zs.length >= 17);
  for (let i = 1; i < zs.length; i++) assert.ok(zs[i] - zs[i - 1] < 0.116);
});
