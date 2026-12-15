// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Street LOD only. Use the layout the client already has, never request models, images, people or upper levels.
// A room is one mesh with inward walls, the real floor plan and a capped static furniture batch.
// Draw clear glazing last in the same index stream. No extra lights, offscreen scenes, depth passes or shadow draws.
import * as THREE from 'three';
import { floorAt } from '/shared/constants.js';
import { bRot, toLocal } from '/shared/geom.js';
import { CATALOG, FINISHES } from '/shared/catalog.js';
import { FB, FURN_DEF, streetGeometry, lin } from './furniture.js';

const CACHE = 4,
  LIMIT = 12500;
// Stocked shelving and chair sets cost thousands of triangles in the detailed room. Keep their
// recognizable silhouettes at their actual positions, rather than spending the room budget on one shelf.
const models = new Map();
function streetModel(type) {
  const compact = ['cafe_table', 'cafe_table4', 'bar_counter', 'shop_shelf', 'bookshelf', 'weights', 'plant_tall'];
  if (models.has(type)) return models.get(type);
  if (!compact.includes(type)) {
    const geo = streetGeometry(type);
    models.set(type, geo);
    return geo;
  }
  const f = new FB();
  if (type.startsWith('cafe_table')) {
    f.col('#99603d').cyl(0, 0, 0.4, 0.69, 0.77, 10);
    f.col('#332f2d').box(-0.045, 0, -0.045, 0.045, 0.69, 0.045, 'tb');
    for (let i = 0; i < (type === 'cafe_table' ? 2 : 4); i++) {
      f.push(0, 0, 0, [0, Math.PI, Math.PI / 2, -Math.PI / 2][i]);
      f.tint('#e7d7bf').box(-0.19, 0.41, 0.41, 0.19, 0.47, 0.8);
      f.box(-0.19, 0.47, 0.76, 0.19, 0.89, 0.82, 'b');
      f.col('#433731');
      for (const x of [-0.15, 0.15]) f.box(x - 0.022, 0, 0.49, x + 0.022, 0.41, 0.79, 'tb');
      f.pop();
    }
  } else if (type === 'plant_tall') {
    f.col('#7d6550').cyl(0, 0, 0.21, 0, 0.45, 7, 0.27);
    f.col('#514a32').cyl(0, 0, 0.044, 0.42, 1.55, 4);
    for (let i = 0; i < 3; i++)
      f.col(i === 2 ? '#679548' : '#397346').sph(0.1 * Math.cos(i * 2), 1 + i * 0.31, 0.09 * Math.sin(i * 2), 0.29, 0.33, 0.29, 6, 3);
  } else if (type === 'bar_counter') {
    f.tint().box(-1.5, 0, -0.3, 1.5, 1, 0.28, 'b');
    f.col('#54392a').box(-1.5, 1, -0.32, 1.5, 1.1, 0.36);
    for (const a of [-1, 0, 1]) {
      f.col('#242526').box(a - 0.035, 0, 0.56, a + 0.035, 0.7, 0.64, 'bt');
      f.col('#966939').cyl(a, 0.6, 0.185, 0.7, 0.8, 7);
    }
  } else {
    const [a, z, b, d] = CATALOG[type].rect,
      H = CATALOG[type].h;
    f.tint().box(a, 0, z, b, H, d * 0.35, 'b');
    for (let j = 0; j < 4; j++) {
      const y = (j * H) / 4;
      f.col('#483a30').box(a, y, z, b, y + 0.055, d, 'k');
      for (let k = 0; k < 6; k++) {
        const l = a + 0.03 + ((b - a) * k) / 6;
        f.col(['#bc8639', '#896d63', '#727e7d', '#d5b884', '#874135'][(k + 3 * j) % 5]).box(
          l,
          y + 0.055,
          d * 0.35,
          l + (b - a) / 6 - 0.055,
          y + H * (0.16 + (k % 3) * 0.025),
          d - 0.03,
          'kb',
        );
      }
    }
  }
  const geo = f.build().geo;
  models.set(type, geo);
  return geo;
}
const idle = (fn) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 120 }) : setTimeout(fn, 16));
export function* roomGeometry(B, L) {
  const f = new FB(),
    x = B.w / 2 - 0.025,
    z = B.d / 2 - 0.025,
    h = 3.28;
  const rect = (x0, z0, x1, z1, y, normal = 1) =>
    f.quad(
      [
        [x0, y, z0],
        [x1, y, z0],
        [x1, y, z1],
        [x0, y, z1],
      ],
      [0, normal, 0],
    );
  f.col('#b0987d');
  rect(-x, -z, x, z, 0.014);
  for (const [j, a] of (L.zones || []).slice(0, 32).entries()) {
    f.col(FINISHES[a[4]]?.color || '#aa9887');
    rect(a[0], a[1], a[2], a[3], 0.016 + j * 0.0004);
  }
  f.col('#eadbc4');
  rect(-x, -z, x, z, h, -1);
  // This one-sided inner lining is seen only on the far side of the room through an opening.
  for (let i = 0; i < 4; i++) {
    const w = i % 2 ? z : x,
      d = i % 2 ? x : z;
    f.push(0, 0, 0, (i * Math.PI) / 2);
    f.col(i % 2 ? '#cfbca5' : '#e7dac6').quad(
      [
        [-w, 0, d],
        [w, 0, d],
        [w, h, d],
        [-w, h, d],
      ],
      [0, 0, -1],
    );
    f.pop();
  }
  f.col('#938877');
  for (let i = 1 - x; i < x; i += 1.2) rect(i, -z, i + 0.013, z, 0.029);
  for (let j = 1 - z; j < z; j += 1.2) rect(-x, j, x, j + 0.013, 0.029);
  const lamps = f.o.P.length / 3;
  f.col('#fff0c6');
  for (let u = -x + 2; u < x; u += 4) for (let v = -z + 2; v < z; v += 4) rect(u - 0.68, v - 0.14, u + 0.68, v + 0.14, h - 0.025, -1);
  const litEnd = f.o.P.length / 3;
  for (const [a, b, c, d, kind] of (L.walls || []).slice(0, 160)) {
    const w = Math.hypot(c - a, d - b);
    if (w > 0.01)
      f.col(kind === 1 ? '#7c9aa1' : '#dac9b4').boxC((a + c) / 2, h / 2, (b + d) / 2, w / 2, h / 2, 0.045, Math.atan2(b - d, c - a), 'tb');
  }
  // Use small copies of the same local models, with the same rotation and tint as the full interior.
  // Never hold a server asset. Bound pathological hand-edited rooms and substitute silhouettes at the limit.
  const list = [];
  let tris = f.o.I.length / 3;
  for (const it of (L.items || []).slice(0, 128)) {
    const def = CATALOG[it.t];
    if (!def?.rect || def.goods) continue;
    const [x0, z0, x1, z1] = def.rect;
    if (!def.fixed && !def.lift) {
      f.push(it.x, 0, it.z, it.r || 0);
      f.col('#766452');
      rect(x0 * 0.84, z0 * 0.82, x1 * 0.84, z1 * 0.82, 0.031);
      f.pop();
    }
    const g = !def.fixed && FURN_DEF[it.t] && tris < LIMIT ? streetModel(it.t) : null;
    const n = g?.index.count / 3;
    if (g && n + tris <= LIMIT) {
      list.push([g, it]);
      tris += n;
    } else {
      f.push(it.x, 0, it.z, it.r || 0);
      const top = def.fixed ? 3.24 : Math.min(h, def.h || 0.75);
      f.col(it.c || '#98836a').box(x0, 0.025, z0, x1, top, z1, 'b');
      if (def.fixed) f.col('#525864').box(-0.67, 0, z1, 0.67, 2.22, z1 + 0.06, 'k');
      f.pop();
    }
    yield;
  }
  // Static room first, glass last. Hardware is on the facade. The actual leaves disappear into their pockets.
  const solid = f.o.P.length / 3;
  for (let i = 0; i < 4; i++) {
    const w = i % 2 ? z : x,
      d = i % 2 ? x : z;
    f.push(0, 0, 0, (i * Math.PI) / 2);
    const pane = (l, r) =>
      f.quad(
        [
          [l, 0, d],
          [r, 0, d],
          [r, h, d],
          [l, h, d],
        ],
        [0, 0, 1],
      );
    if (!i && B.door) {
      pane(-w, B.door.x - B.door.w / 2);
      pane(B.door.x + B.door.w / 2, w);
    } else pane(-w, w);
    f.pop();
  }
  const slider = f.o.P.length / 3;
  if (B.door)
    for (const s of [-1, 1]) {
      const a = B.door.x,
        b = a + (s * B.door.w) / 2;
      f.quad(
        [
          [a, 0.02, z],
          [b, 0.02, z],
          [b, 2.45, z],
          [a, 2.45, z],
        ],
        [0, 0, 1],
      );
    }
  const shell = f.build().geo;
  const pieces = [...list, [shell, null]],
    count = pieces.reduce((t, [g]) => t + g.attributes.position.count, 0);
  const pos = new Float32Array(count * 3),
    rgba = new Uint8Array(count * 4);
  const Index = count > 65535 ? Uint32Array : Uint16Array;
  const index = new Index(pieces.reduce((t, [g]) => t + g.index.count, 0));
  let at = 0,
    io = 0;
  for (const [g, it] of pieces) {
    const p = g.attributes.position.array,
      n = g.attributes.normal.array,
      c = g.attributes.aC.array;
    const yaw = it?.r || 0,
      cs = Math.cos(yaw),
      sn = Math.sin(yaw),
      tx = it?.x || 0,
      tz = it?.z || 0;
    const tint = lin(it?.c || '#c6a88e');
    for (let i = 0; i < p.length / 3; i++) {
      const u = i * 3,
        r = i * 4,
        k = (at + i) * 3,
        m = (at + i) * 4;
      pos[k] = tx + p[u] * cs + p[u + 2] * sn;
      pos[k + 1] = p[u + 1];
      pos[k + 2] = tz + p[u + 2] * cs - p[u] * sn;
      if (!it && i >= solid) {
        rgba.set([90, 146, 184, i >= slider ? 36 : p[u + 1] > 2 ? 57 : 14], m);
        continue;
      }
      const lamp = !it && i >= lamps && i < litEnd;
      const shade = lamp
        ? 1.45
        : (0.51 + 0.19 * n[u + 1] + 0.1 * n[u] + 0.055 * n[u + 2]) *
          (0.6 + 0.4 * Math.min(1, p[u + 1] * 1.42)) *
          (0.78 + (0.26 * (pos[k + 2] + z)) / (2 * z));
      for (let j = 0; j < 3; j++) rgba[m + j] = Math.min(255, Math.round(255 * c[r + j] * shade * (c[r + 3] & 1 ? tint[j] : 1)));
      rgba[m + 3] = 255;
      if (i % 1024 === 1023) yield;
    }
    const ix = g.index.array;
    for (let j = 0; j < ix.length; j++) index[io++] = ix[j] + at;
    at += p.length / 3;
    yield;
  }
  shell.dispose();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(rgba, 4, true));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.6, 0), Math.hypot(x, z, h));
  return geo;
}

export class StreetRooms {
  constructor(owner, riding = () => false) {
    this.owner = owner;
    this.riding = riding;
    this.cache = new Map();
    this.ids = owner.uni.uStreet.value;
    this.mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: true });
    this.failed = new WeakSet();
    this.frame = 0;
    this.wanted = [];
    this.stats = { built: 0, maxSlice: 0 };
  }
  drop(id) {
    const a = this.cache.get(id);
    if (a) {
      this.owner.group.remove(a.mesh);
      a.mesh.geometry.dispose();
      this.cache.delete(id);
    }
    if (this.job?.id === id) this.job = null;
    if (this.ids.x === id) this.ids.x = -1;
    if (this.ids.y === id) this.ids.y = -1;
    this.frame = 0;
  }
  clear() {
    for (const id of this.cache.keys()) this.drop(id);
    this.job = null;
    this.wanted = [];
  }
  // Keep the small cache for stepping back out, but close the window cutouts
  // and invalidate the queued generator before it can build another mesh.
  suspend() {
    this.frame = 0;
    if (!this.job && !this.wanted.length) return;
    this.job = null;
    this.wanted.length = 0;
    this.ids.set(-1, -1);
    for (const { mesh } of this.cache.values()) mesh.visible = false;
  }
  queue() {
    if (this.job) return;
    const id = this.wanted.find((i) => !this.cache.has(i));
    if (id === undefined) return;
    const B = this.owner.world.buildings[id],
      L = this.owner.world.levels[B.lv[0]];
    const job = (this.job = { id }),
      gen = roomGeometry(B, L);
    const step = () => {
      if (this.job !== job) return;
      // Boarding can be confirmed between a frame and its idle callback.
      if (this.riding()) return this.suspend();
      const start = performance.now();
      let result;
      try {
        do {
          result = gen.next();
        } while (!result.done && performance.now() - start < 0.85);
      } catch (error) {
        this.failed.add(L);
        this.job = null;
        this.frame = 0;
        console.warn('Ground-floor preview unavailable', error);
        return;
      }
      this.stats.maxSlice = Math.max(this.stats.maxSlice, performance.now() - start);
      if (!result.done) {
        idle(step);
        return;
      }
      this.job = null;
      if (!this.wanted.includes(id) || B !== this.owner.world.buildings[id] || L !== this.owner.world.levels[B.lv[0]]) {
        result.value.dispose();
        return;
      }
      const mesh = new THREE.Mesh(result.value, this.mat);
      mesh.position.set(B.x, floorAt(B, 0), B.z);
      mesh.rotation.y = bRot(B);
      mesh.visible = false;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.owner.group.add(mesh);
      this.cache.set(id, { mesh, L, B, t: -1 });
      this.stats.built++;
      if (this.cache.size > CACHE) this.drop(this.cache.keys().next().value);
      this.frame = 0;
    };
    idle(step);
  }
  tick(app) {
    if (this.riding()) return this.suspend();
    const { camera, q } = app.stage,
      p = camera.position,
      world = this.owner.world;
    const focus = app.S.focus.b >= 0;
    const night = app.stage.state?.night || 0;
    this.mat.color.setRGB(1 - 0.08 * night, 1 - 0.16 * night, 1 - 0.28 * night);
    if (focus && !this.wanted.length) return;
    if (this.frame++ % 6 === 0 || focus) {
      const found = [],
        v = camera.matrixWorld.elements,
        l = {};
      if (!focus)
        for (let id = 0; id < world.buildings.length; id++) {
          const B = world.buildings[id];
          if (!B || B.gone || B.type === 'park' || B.shell === 'custom' || !B.lv?.length) continue;
          if (Math.abs(p.y - floorAt(B, 0) - 1.5) > 11 || Math.abs(p.x - B.x) > B.w + B.d + 32 || Math.abs(p.z - B.z) > B.d + B.w + 32) continue;
          toLocal(B, p.x, p.z, l);
          const dx = Math.abs(l.x) - B.w / 2,
            dz = Math.abs(l.z) - B.d / 2;
          if (Math.max(dx, dz) < Math.max(0.12, camera.near * 1.8)) continue;
          const ds = Math.max(0, dx) ** 2 + Math.max(0, dz) ** 2;
          if (ds > 28 * 28) continue;
          const look = v[8] * (p.x - B.x) + v[10] * (p.z - B.z);
          if (look < -0.5 * Math.max(B.w, B.d)) continue;
          const L = world.levels[B.lv[0]];
          if (!L || L.units?.length || this.failed.has(L)) continue; // no preview of private flats
          found.push([id, ds + (look < 0 ? 150 : 0) - (this.wanted.includes(id) ? 30 : 0)]);
        }
      this.wanted = found
        .sort((a, b) => a[1] - b[1])
        .slice(0, q?.name === 'low' || app.autoRes?.scale < 0.9 ? 1 : 2)
        .map((x) => x[0]);
      if (this.job && !this.wanted.includes(this.job.id)) this.job = null;
      this.ids.set(-1, -1);
      for (const a of this.cache.values()) a.mesh.visible = false;
      for (const [i, id] of this.wanted.entries()) {
        const a = this.cache.get(id);
        if (!a) continue;
        if (a.B !== world.buildings[id] || a.L !== world.levels[a.B.lv[0]]) {
          this.drop(id);
          continue;
        }
        this.cache.delete(id);
        this.cache.set(id, a);
        a.mesh.visible = true;
        this.ids.setComponent(i, id);
      }
      this.queue();
    }
    for (const [id, a] of this.cache) {
      if (!a.mesh.visible || !a.B.door) continue;
      const t = this.owner.doorT[id] || 0;
      if (a.t === t) continue;
      a.t = t;
      const attr = a.mesh.geometry.attributes.position,
        start = attr.count - 8;
      for (let i = 0; i < 8; i++) attr.setX(start + i, a.B.door.x + (i < 4 ? -1 : 1) * a.B.door.w * 0.5 * (i % 4 === 1 || i % 4 === 2 ? 1 : t));
      attr.clearUpdateRanges();
      attr.addUpdateRange(start * 3, 24);
      attr.needsUpdate = true;
    }
  }
}
