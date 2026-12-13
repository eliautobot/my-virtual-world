// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Temporary breakaway parts. Only affected kinds allocate a batch. The original
// city instances are hidden, never removed or copied into individual meshes.
import * as T from 'three';
import { FB } from './furniture.js';
const p = new T.Vector3(),
  q = new T.Quaternion(),
  s = new T.Vector3(),
  rot = new T.Quaternion(),
  axis = new T.Vector3(),
  m = new T.Matrix4(),
  white = new T.Color(0xffffff),
  color = new T.Color();
const max = 32;
function foot(tree) {
  const f = new FB();
  if (tree) {
    f.col('#33363a');
    f.box(-0.62, 0, -0.62, 0.62, 0.014, 0.62);
    f.col('#4a3a2a');
    f.box(-0.48, 0, -0.48, 0.48, 0.02, 0.48);
    f.col('#65442b');
    f.cyl(0, 0, 0.21, 0, 0.31, 9, 0.155);
    f.col('#d7ae73');
    f.cyl(0, 0, 0.145, 0.31, 0.33, 9, 0.14);
    for (let i = 0; i < 10; i++) {
      const x = 0.12 * Math.cos(i * 0.628),
        z = 0.12 * Math.sin(i * 0.628);
      f.col(i % 2 ? '#b27b45' : '#e3bd83');
      f.rod([x, 0.29, z], [x * 1.43, 0.365 + 0.11 * Math.sin(i * 4) ** 2, z * 1.43], 0.026, 4);
    }
  } else {
    f.col('#383d41');
    f.box(-0.17, 0, -0.17, 0.17, 0.04, 0.17);
    f.cyl(0, 0, 0.13, 0.04, 0.29, 8, 0.098);
    f.col('#868b90');
    f.cyl(0, 0, 0.099, 0.29, 0.308, 8, 0.091);
    for (const x of [-0.126, 0.126]) for (const z of [-0.126, 0.126]) f.cyl(x, z, 0.027, 0.04, 0.08, 6);
    f.col('#191d21');
    f.cyl(0, 0, 0.073, 0.308, 0.31, 8);
    f.rod([0.04, 0.31, 0], [0.135, 0.47, 0], 0.012, 4);
    f.col('#b36c31');
    f.rod([-0.03, 0.31, 0], [-0.09, 0.395, 0], 0.012, 4);
  }
  return f.build().geo;
}
function sever(geo, tree) {
  // Keep the original crown or mast above the cut, not the square planting
  // bed / lamp socket, and extinguish the fallen bulb without a city re-bake.
  const copy = geo.clone(),
    a = copy.attributes.position,
    c = copy.attributes.aC;
  for (let i = 0; i < a.count; i++) {
    const y = a.getY(i);
    if (y < 0.03) a.setXYZ(i, 0, 0, 0);
    else a.setY(i, Math.max(0, y - 0.32));
    if (!tree && c.getW(i) > 1) c.setXYZW(i, 0.14, 0.15, 0.18, 0);
  }
  return copy;
}
const ease = (x) => x * x * (3 - 2 * x);
export class BrokenStreet {
  constructor(stage, footMaterial) {
    this.footMaterial = footMaterial;
    this.scene = stage.scene;
    this.batches = new Map();
    this.dirty = false;
  }
  clear() {
    for (const batch of this.batches.values()) {
      batch.removeFromParent();
      batch.geometry.dispose();
      batch.dispose();
    }
    this.batches.clear();
    this.dirty = false;
  }
  add(key, source, geo, mat, tint) {
    let b = this.batches.get(key);
    if (!b) {
      b = new T.InstancedMesh(geo(), source.material, max);
      b.count = 0;
      b.name = 'street-break:' + key;
      b.frustumCulled = false;
      b.receiveShadow = true;
      b.instanceMatrix.setUsage(T.DynamicDrawUsage);
      this.scene.add(b);
      this.batches.set(key, b);
    }
    b.setMatrixAt(b.count, mat);
    b.setColorAt(b.count++, tint);
  }
  update(list, now) {
    if (!this.dirty && !(now >= this.next)) return;
    this.next = Infinity;
    this.dirty = false;
    for (const b of this.batches.values()) b.count = 0;
    for (const state of list.values()) {
      if (!state.broken || !state.im) continue;
      const { base, im, i, nx, nz, kind } = state,
        tree = kind === 'tree',
        t = Math.max(0, now - state.time);
      this.add(kind, tree ? { material: this.footMaterial } : im, () => foot(tree), base, white);
      // Keep the snapped base for the full cooldown. Clear the fallen crown
      // and mast after a few seconds so neither obstructs a playable road.
      if (t >= 9) continue;
      if (t < 1.35 || t >= 8) this.dirty = true;
      else this.next = Math.min(this.next, state.time + 8);
      const clear = ease(Math.max(0, t - 8));
      base.decompose(p, q, s);
      const f = ease(Math.min(1, t / (tree ? 0.79 : 0.62))),
        dt = Math.max(0, t - (tree ? 0.79 : 0.62));
      const angle = (tree ? 1.325 : 1.563) * f - Math.abs(Math.sin(13 * dt)) * Math.exp(-5.6 * dt) * 0.23;
      const move = f * (tree ? 0.58 : 0.48);
      p.x += nx * move;
      p.z += nz * move;
      p.y += s.y * (0.32 - f * (tree ? 0.098 : 0.222));
      if (!tree) q.setFromAxisAngle(axis.set(0, 1, 0), Math.atan2(-nx, -nz)); // arm up when the head hits the ground
      q.premultiply(rot.setFromAxisAngle(axis.set(nz, 0, -nx), angle));
      s.multiplyScalar(1 - clear);
      im.getColorAt(i, color);
      this.add('top-' + im.geometry.id, im, () => sever(im.geometry, tree), m.compose(p, q, s), color);
    }
    for (const batch of this.batches.values()) {
      batch.visible = batch.count > 0;
      if (batch.visible) {
        batch.instanceMatrix.needsUpdate = true;
        batch.instanceColor.needsUpdate = true;
      }
    }
  }
}
