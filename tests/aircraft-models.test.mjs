// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The airport's aircraft models hold together (2026-10-14, the product owner with screenshots: "there are shapes that are not
// connected / floating" — a tail wheel's leg and a tow hook under the tail, windows standing off the cabin, the jet's
// pylons between its body and engines, the helicopter's steps). Each model is built here with the real builders and
// cut into its pieces (triangles sharing corners); a piece is attached to another where one of its corners lies on the
// other's surface (within 2 cm) or one of its edges passes through the other — and every model must be one piece. Also:
// finite positions and normals, the rotors' blades round their hubs, triangle budgets.
import './helpers/client-paths.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';

const { MODELS, flyingParts } = await import('../client/js/render/aircraft-models.js');
const { bannerPlane, PROP_ROTOR } = await import('../client/js/render/promo-models.js');

import { floatingPieces } from './helpers/mesh-pieces.mjs';
export { floatingPieces };
/** A flying aircraft whole: its body and each rotor's blades on their hub. */
function assembled(type) {
  const P = flyingParts(type), geos = [P.body, ...P.rotors.map(r => r.geo.clone().translate(r.at[0], r.at[1], r.at[2]))];
  return merge(geos);
}
function merge(geos) {
  const pos = [], idx = []; let base = 0;
  for (const g of geos) {
    const p = g.attributes.position.array; for (let i = 0; i < p.length; i++) pos.push(p[i]);
    const I = g.index ? g.index.array : [...Array(p.length / 3).keys()]; for (const i of I) idx.push(i + base);
    base += p.length / 3;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
const finite = g => [...g.attributes.position.array, ...g.attributes.normal.array].every(Number.isFinite);
const tris = g => (g.index ? g.index.count : g.attributes.position.count) / 3;

test('every aircraft is one piece: nothing floats (standing, and flying with its rotors on their hubs)', () => {
  const cases = { 'propeller plane (standing)': MODELS.prop(), 'jet (standing)': MODELS.jet(), 'helicopter (standing)': MODELS.heli(), 'banner plane': bannerPlane(),
    'propeller plane (distant)': MODELS.prop({ far:true }), 'jet (distant)': MODELS.jet({ far:true }), 'helicopter (distant)': MODELS.heli({ far:true }),
    'propeller plane (flying)': assembled('prop'), 'jet (flying)': assembled('jet'), 'helicopter (flying)': assembled('heli') };
  const bad = [];
  for (const [name, g] of Object.entries(cases)) { const f = floatingPieces(g); if (f.length) bad.push(`${name}: ${f.length} floating — ${f.map(p => `${p.tris} tris at ${p.centre.join(',')} (${p.size.join('×')} m)`).join('; ')}`); }
  assert.deepEqual(bad, [], `\n${bad.join('\n')}`);
});

test('the models are sound and within their budgets; the rotors turn round their hubs', () => {
  for (const [type, make] of Object.entries(MODELS)) {
    const g = make(); assert.ok(finite(g), `${type}: finite positions and normals`);
    assert.ok(tris(g) < 16000, `${type}: ${tris(g)} triangles`);
    const P = flyingParts(type); assert.ok(finite(P.body));
    for (const r of P.rotors) {
      r.geo.computeBoundingBox(); const b = r.geo.boundingBox, c = b.getCenter(new THREE.Vector3());
      assert.ok(c.length() < 0.05 * r.R, `${type} ${r.axis}-rotor: centred on its hub (${c.toArray().map(v => v.toFixed(3))})`);
      const ext = b.getSize(new THREE.Vector3()), along = { x: ext.x, y: ext.y, z: ext.z }[r.axis];
      assert.ok(along < 0.25 * r.R + 0.2, `${type} ${r.axis}-rotor: flat across its axis (${along.toFixed(2)} m along it)`);
    }
  }
  assert.ok(Math.abs(PROP_ROTOR.R - 1) < 0.2);
});
