// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { floatingPieces } from './helpers/mesh-pieces.mjs';
import { BOATS } from '../shared/boat-model.js';
const { boatGeometry, boatParts, HULL_FORM } = await import('../client/js/render/boat-models.js');
const { dinghy, launch, ferry, WATERLINES } = await import('../client/js/render/vessels.js');
const models = { coastal: (far) => boatGeometry('coastal', far), skiff: (far) => boatGeometry('skiff', far), dinghy, launch, ferry };
const limits = { coastal: [28000, 3300], skiff: [14000, 1850], dinghy: [7500, 1000], launch: [9000, 1700], ferry: [18000, 2500] };
for (const [type, build] of Object.entries(models)) {
  test(type + ': connected detailed and distant fittings and a consistent waterline', () => {
    const { B, L } = HULL_FORM[type] || WATERLINES[type];
    for (const far of [false, true]) {
      const g = build(far);
      assert.ok(g.index.count / 3 < limits[type][Number(far)]);
      const { position, normal, coat } = g.attributes;
      assert.equal(position.count, coat.count);
      assert.ok([position, normal, coat].every((a) => a.array.every(Number.isFinite)));
      const p = new T.Vector3();
      for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(1 - p.fromBufferAttribute(normal, i).length()) < 0.001);
      assert.ok(g.boundingBox.min.y < 0 && g.boundingBox.max.y > 0);
      assert.ok(Math.abs(g.boundingBox.max.x - B / 2) < 0.04 * B && Math.abs(g.boundingBox.max.z - L / 2) < 0.08 * L);
      assert.deepEqual(floatingPieces(g, 0.015), []);
    }
  });
}
for (const [type, spec] of Object.entries(BOATS)) {
  test(type + ': helm and every fishing spot have solid footing and headroom', () => {
    assert.deepEqual(HULL_FORM[type], { L: spec.L, B: spec.B, ...spec.form });
    const g = boatGeometry(type),
      m = new T.Mesh(g);
    m.material.side = T.DoubleSide;
    for (const [x, y, z] of [spec.helm, ...spec.deck.spots.map((p) => [p.x, p.y, p.z])]) {
      const feet = new T.Vector3(x, y + 0.075, z);
      const floor = new T.Raycaster(feet, new T.Vector3(0, -1, 0), 0, 0.1).intersectObject(m);
      assert.ok(floor.length > 0 && Math.abs(floor[0].point.y - y) < 0.035, 'floor at ' + z);
      for (const dx of [-0.09, 0, 0.09]) {
        const ray = new T.Raycaster(feet.clone().add(new T.Vector3(dx, 0, 0)), new T.Vector3(0, 1, 0), 0, 1.814);
        assert.equal(ray.intersectObject(m).length, 0, 'no gear crossing angler at ' + [x, z]);
      }
    }
  });
  test(type + ': steering rim and spokes are upright and clear of the console at both locks', () => {
    const { body, wheel, wheelAt } = boatParts(type);
    const p = wheel.attributes.position,
      radii = type === 'coastal' ? 0.163 : 0.13;
    const consoleMesh = new T.Mesh(body);
    consoleMesh.material.side = T.DoubleSide;
    for (let i = 0; i < p.count; i++) {
      const v = new T.Vector3().fromBufferAttribute(p, i);
      if (Math.hypot(v.x, v.y) < 0.055) continue;
      assert.ok(Math.abs(v.z) < 0.019, 'flat rim and spokes');
    }
    for (let i = 0; i < 48; i++) {
      const angle = (i * Math.PI) / 24;
      const p = new T.Vector3(...wheelAt).add(new T.Vector3(Math.cos(angle) * radii, Math.sin(angle) * radii, -0.019));
      assert.equal(
        new T.Raycaster(p, new T.Vector3(0, 0, 1), 0, 0.056).intersectObject(consoleMesh).length,
        0,
        'rim has finger clearance'
      );
    }
  });
  test(type + ': the moored model matches the split pilot model and settings', () => {
    const { body, motors, motor, wheel, top, topBox } = boatParts(type);
    assert.equal(motors.length, type === 'coastal' ? 2 : 1);
    assert.equal(!!top, type === 'coastal');
    if (top) assert.ok(topBox.y > spec.floor + 1.95);
    assert.equal(
      body.index.count + wheel.index.count + motors.length * motor.index.count + (top?.index.count || 0),
      boatGeometry(type).index.count
    );
    const mid = new T.Vector3();
    for (const { at } of motors)
      for (const a of [-1, 0, 1]) {
        const matrix = new T.Matrix4().makeRotationY(a * spec.turn.lock * 0.8).setPosition(...at);
        const c = motor.boundingBox.getCenter(mid).applyMatrix4(matrix);
        assert.ok(Math.abs(c.x) < spec.B * 0.5 && c.z < -spec.L * 0.5);
      }
  });
}
