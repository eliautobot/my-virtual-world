// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Only the few objects in a hit are animated. Street props stay in the
// original instance batches. No city rebuilds, rigid-body piles or ragdolls.
import * as T from 'three';
import { BrokenStreet } from './broken-street.js';
import { hitStrength, fromHitRow, isWalker, isProp, breakable, matchFallen } from '/shared/vehicle-impacts.js';
import { vehicleRig } from '/shared/vehicle-specs.js';
import { playImpact } from '../audio/vehicle-impacts.js';
import { dentFrame, DENT_SECONDS } from './vehicle-damage.js';

const clamp = (t) => Math.max(0, Math.min(1, t));
const smooth = (x) => {
  const k = clamp(x);
  return k * k * (3 - 2 * k);
};
const clock = () => performance.now() * 0.001;
const v = new T.Vector3(),
  axis = new T.Vector3(),
  q = new T.Quaternion(),
  rot = new T.Quaternion(),
  scale = new T.Vector3(),
  m = new T.Matrix4(),
  tint = new T.Color();
const MAX_FLECKS = 96;

function streetSpot(city, h) {
  const tree = h.kind === 'tree',
    place = tree ? city.street.trees[h.target] : city.street.items[h.target];
  if (!place || (!tree && place.kind !== h.kind)) return;
  const x = tree ? place[0] : place.x,
    z = tree ? place[1] : place.z;
  if (Math.hypot(h.x - x, h.z - z) > 0.7) return;
  const sources = tree
    ? city.treeMeshes
    : [h.kind === 'pole' ? city.lampMesh : h.kind === 'bin' ? city.binMesh : city.hydrantMesh];
  return { x, z, sources };
}
// A shadow split moves an instance to another buffer only when the camera
// leaves its margin. Re-bind then, not by scanning all the streets each frame.
function bind(s, city) {
  for (const source of s.sources) {
    if (!source) continue;
    const split = city.shadowSplits?.find((p) => p.far === source);
    for (const im of split ? [split.near, source] : [source]) {
      const a = im.instanceMatrix.array;
      for (let i = 0; i < im.count; i++) {
        if (Math.abs(a[16 * i + 12] - s.x) > 0.025 || Math.abs(a[16 * i + 14] - s.z) > 0.025) continue;
        s.im = im;
        s.i = i;
        s.split = split || im.userData.plantSplit;
        s.at = s.split?.at;
        s.base = new T.Matrix4();
        im.getMatrixAt(i, s.base);
        return true;
      }
    }
  }
  return false;
}
function write(s, mat) {
  s.im.setMatrixAt(s.i, mat);
  const a = s.im.instanceMatrix;
  if (a.updateRanges.length < 32) a.addUpdateRange(s.i * 16, 16);
  else {
    a.clearUpdateRanges();
    a.addUpdateRange(0, a.array.length);
  }
  a.needsUpdate = true;
}
function restore(s) {
  if (s.im && s.split?.at === s.at) write(s, s.base);
}
function animate(s, t, city) {
  if (!s.im || s.split?.at !== s.at) {
    if (!bind(s, city)) return false;
  }
  const { kind, nx, nz, power } = s;
  const tree = kind === 'tree',
    can = kind === 'bin',
    bent = kind === 'pole' && power > 0.36;
  const life = tree ? 2.8 : can ? 7 : bent ? 12 : 1.9;
  if (t >= life) {
    restore(s);
    return false;
  }
  s.base.decompose(v, q, scale);
  const fall = smooth(t / (0.57 - 0.23 * power)),
    recover = 1 - smooth((t - life + 0.88) / 0.88);
  let angle = 0;
  if (tree) angle = power * 0.235 * Math.sin(8.8 * t) * Math.exp(-1.78 * t);
  else if (can) {
    const travel = (0.46 + 2.45 * power) * (1 - Math.exp(-4.3 * t)) * recover;
    const hop = t < 0.55 ? Math.sin(t * 5.71) : 0.34 * Math.max(0, Math.sin((t - 0.55) * 10.4)) * (t < 0.85 ? 1 : 0);
    v.x += nx * travel;
    v.z += nz * travel;
    v.y += Math.max(0, hop) * power * 0.55 + 0.25 * fall * recover;
    angle = fall * recover * (1.57 + 0.45 * Math.exp(-5 * Math.max(0, t - 0.4)) * Math.sin(16 * t));
  } else if (bent) {
    angle = (0.26 + 1.18 * power) * fall * recover + 0.14 * power * Math.sin(16 * t) * Math.exp(-2.3 * t);
  } else angle = power * (kind === 'pole' ? 0.55 : 0.36) * Math.sin(13 * t) * Math.exp(-2.6 * t);
  axis.set(nz, 0, -nx);
  q.premultiply(rot.setFromAxisAngle(axis, angle));
  write(s, m.compose(v, q, scale));
  return true;
}

class Flecks {
  constructor(stage) {
    this.stage = stage;
    this.live = [];
  }
  add(h, power) {
    if (power < 0.19 || isWalker(h.kind)) return;
    if (!this.mesh) {
      this.mesh = new T.InstancedMesh(new T.OctahedronGeometry(1, 0), new T.MeshBasicMaterial(), MAX_FLECKS);
      this.mesh.frustumCulled = false;
      this.mesh.visible = false;
      this.mesh.name = 'impact-flecks';
      this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      this.stage.scene.add(this.mesh);
    }
    const leaves = h.kind === 'tree',
      can = h.kind === 'bin';
    const n = Math.ceil((this.stage.q?.name === 'low' ? 13 : 26) * power);
    for (let i = 0; i < n; i++) {
      if (this.live.length >= MAX_FLECKS) this.live.shift();
      const slide = (Math.random() - 0.5) * (2 + power * 6),
        back = (0.18 + Math.random() * 2) * power;
      const leaf = leaves && i % 4 !== 0;
      const ember = !leaves && !can && (h.scrape || power > 0.55) && i % 3 !== 1;
      this.live.push({
        t: clock(),
        x: h.x + (leaf ? Math.random() * 1.6 - 0.8 : 0),
        y: h.y + (leaf ? 2 + Math.random() * 2.4 : 0),
        z: h.z + (leaf ? Math.random() * 1.6 - 0.8 : 0),
        vx: -h.nx * back - h.nz * slide,
        vy: 0.35 + Math.random() * 3.4 * power,
        vz: -h.nz * back + h.nx * slide,
        life: leaf ? 1.7 : ember ? 0.34 : 0.65,
        leaf,
        ember,
        col: leaf
          ? i % 2
            ? 0x7a9c37
            : 0xb4b950
          : leaves
            ? 0x8c6136
            : ember
              ? 0xffbb52
              : can
                ? 0x366245
                : i % 2
                  ? 0x484d54
                  : 0xa5a9b4,
      });
    }
  }
  update(now) {
    if (!this.mesh || !this.live.length) return;
    const mesh = this.mesh;
    let count = 0;
    for (const p of this.live) {
      const t = now - p.t;
      if (t > p.life) continue;
      const s = 1 - t / p.life;
      const y = p.y + p.vy * t * (p.leaf ? 0.32 : 1) - (p.leaf ? 1.64 : 4.9) * t * t;
      if (y < p.y - (p.leaf ? 3.3 : 0.55)) continue;
      v.set(p.x + p.vx * t * (p.leaf ? 0.5 : 1), y, p.z + p.vz * t * (p.leaf ? 0.5 : 1));
      axis.set(p.vx, p.vy - 9.8 * t, p.vz).normalize();
      q.setFromUnitVectors(up, axis);
      if (!p.ember) q.multiply(rot.setFromAxisAngle(up, t * 18));
      scale
        .set(p.ember ? 0.008 : p.leaf ? 0.043 : 0.028, p.ember ? 0.12 : p.leaf ? 0.08 : 0.041, p.ember ? 0.008 : 0.01)
        .multiplyScalar(Math.sqrt(s));
      mesh.setMatrixAt(count, m.compose(v, q, scale));
      mesh.setColorAt(count, tint.set(p.col).multiplyScalar(p.ember ? 2 : 1));
      this.live[count++] = p;
    }
    this.live.length = mesh.count = count;
    mesh.visible = count > 0;
    if (count) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  }
}
const up = new T.Vector3(0, 1, 0);

export class VehicleImpacts {
  constructor(app) {
    this.app = app;
    this.flecks = new Flecks(app.stage);
    this.street = new Map();
    this.down = new Map();
    this.fallen = new BrokenStreet(app.stage, app.city.furnMat);
    this.cars = new Map();
    this.people = new Map();
    this.marks = new Map();
    this.recent = new Map();
    this.total = 0;
  }
  clear() {
    for (const s of this.street.values()) restore(s);
    for (const set of [this.street, this.cars, this.people, this.marks, this.recent]) set.clear();
    this.down.clear();
    this.fallen.clear();
    this.flecks.live.length = 0;
    if (this.flecks.mesh) this.flecks.mesh.visible = false;
  }
  // A snapshot changes both the chassis collision mask and the matching
  // static instance. This also runs before taking over a preloaded simulator.
  syncSim(sim) {
    if (sim && !sim.statics.legacy) matchFallen(sim.statics.street, this.down);
  }
  streetState(rows) {
    const now = clock(),
      city = this.app.city;
    this.down = new Map(rows.slice(0, 32).map((row) => [row[0], row]));
    this.syncSim(this.app.driving.sim);
    for (const [id, s] of this.street)
      if (s.broken && !this.down.has(s.broken)) {
        restore(s);
        this.street.delete(id);
        this.fallen.dirty = true;
      }
    if (!city?.street) return;
    for (const [code, angle, age] of this.down.values()) {
      const spot = breakable(city.street, code);
      if (!spot) continue;
      const kind = code < 0 ? 'tree' : 'pole',
        target = Math.abs(code) - 1,
        id = kind + ':' + target;
      const prior = this.street.get(id);
      if (prior?.broken) continue;
      const source = streetSpot(city, { kind, target, x: spot.x, z: spot.z });
      if (!source) continue;
      const s = prior || { ...source, kind };
      Object.assign(s, {
        time: now - age * 0.001,
        nx: Math.cos(angle * 0.001),
        nz: Math.sin(angle * 0.001),
        power: 1,
        broken: code,
      });
      this.street.set(id, s);
      this.fallen.dirty = true;
      if (age < 350 && prior)
        playImpact(this.app, {
          ...this.last,
          kind,
          target,
          x: spot.x,
          y: 0.6,
          z: spot.z,
          speed: 14,
          fracture: true,
          scrape: false,
          id: prior.carId,
        });
    }
  }
  receive(packet) {
    for (const [id, ...row] of packet.rows) {
      const h = fromHitRow(id, row);
      if (h) this.hit(h);
    }
  }
  hit(h, pose) {
    const now = clock(),
      app = this.app,
      D = app.driving;
    const c = pose || D.byId.get(h.id)?.latest;
    if (!c) return;
    const walker = isWalker(h.kind),
      power = hitStrength(h.speed);
    const key =
      h.kind === 'car' ? [Math.min(h.id, h.target), Math.max(h.id, h.target)].join(':') : h.id + ':' + h.kind + ':' + h.target;
    if (now - (this.recent.get(key) ?? -2) < 0.28) return;
    this.recent.set(key, now);
    this.total++;
    this.last = { ...h, power, time: now, audio: playImpact(app, h) };
    if (Math.hypot(h.x - app.stage.camera.position.x, h.z - app.stage.camera.position.z) > 78 && D.id !== h.id) return;
    this.flecks.add(h, power);
    const react = (id, car, other) => {
      if (!car) return;
      const r = vehicleRig(D.rigs, car);
      if (!r) return;
      const dir = other ? 1 : -1;
      if (this.cars.size < 24)
        this.cars.set(id, { time: now, power: power * (walker ? 0.17 : 1), nx: h.nx * dir, nz: h.nz * dir, other });
      if (walker || h.speed < 1.55 || (!this.marks.has(id) && this.marks.size >= 32)) return;
      const p = dentFrame(car, r, h, other),
        list = this.marks.get(id) || [];
      const i = list.findIndex((d) => Math.hypot(d.x - p.x, d.z - p.z) < 0.75);
      const old = i >= 0 ? list.splice(i, 1)[0] : null;
      const strength = power * (h.kind === 'bin' ? 0.44 : 1);
      list.unshift({
        ...p,
        power: Math.min(1, old ? Math.max(old.power, strength) + 0.09 : strength),
        end: now + DENT_SECONDS,
        scrape: h.scrape,
      });
      list.length = Math.min(2, list.length);
      this.marks.set(id, list);
    };
    react(h.id, { ...c, id: h.id, k: D.byId.get(h.id)?.latest.k ?? c.k }, false);
    if (h.kind === 'car') react(h.target, D.byId.get(h.target)?.latest, true);
    if (walker && this.people.size < 20) {
      const i =
        h.kind === 'person'
          ? h.target
          : app.remote?.me?.pid === h.target
            ? app.player?.extra?.app
            : app.remote?.byPid?.get(h.target)?.extra?.app;
      if (i == null) return;
      // Brief step to the nearer side. Do not relocate the actual player,
      // interrupt their controls, rewrite an agent plan or touch seat ownership.
      const side = (h.x - c.x) * -h.nz + (h.z - c.z) * h.nx >= 0 ? 1 : -1;
      const dx = h.nx * 0.46 - h.nz * side,
        dz = h.nz * 0.46 + h.nx * side;
      const yaw = Math.atan2(dx, dz);
      this.people.set(i, { time: now, dx, dz, yaw, power, x: 0, z: 0, phase: 0, weight: 0 });
    }
    if ((isProp(h.kind) || h.kind === 'tree') && app.city?.street) {
      const id = h.kind + ':' + h.target;
      if (this.street.has(id) || this.street.size >= 24 + this.down.size) return;
      const spot = streetSpot(app.city, h);
      if (spot) this.street.set(id, { ...spot, carId: h.id, kind: h.kind, time: now, nx: h.nx, nz: h.nz, power });
    }
  }
  update() {
    const now = clock();
    if (this.app.agents) this.app.agents.hitSteps = this.people;
    for (const [id, p] of this.people) {
      const t = now - p.time;
      if (t > 1.65) {
        this.people.delete(id);
        continue;
      }
      const out = smooth(t / 0.31),
        back = smooth((t - 0.69) / 0.96);
      const travel = (0.55 + 1.13 * p.power) * (out - back);
      p.x = p.dx * travel;
      p.z = p.dz * travel;
      p.phase = (((0.55 + 1.13 * p.power) * (out + back)) / 2.8) % 1;
      p.weight = smooth(t / 0.09) * (1 - smooth((t - 1.32) / 0.33));
      p.face = p.yaw + Math.PI * smooth((t - 0.46) / 0.36);
    }
    for (const [id, s] of this.street) {
      if (s.broken) {
        if (!s.hidden || s.split?.at !== s.at) {
          if ((!s.im || s.split?.at !== s.at) && !bind(s, this.app.city)) continue;
          write(s, m.makeScale(0, 0, 0).setPosition(s.x, -25, s.z));
          s.hidden = true;
          this.fallen.dirty = true;
        }
      } else if (!animate(s, now - s.time, this.app.city)) this.street.delete(id);
    }
    this.fallen.update(this.street, now);
    for (const [id, c] of this.cars) {
      const t = now - c.time;
      if (t > 1.17) {
        this.cars.delete(id);
        continue;
      }
      c.kick = Math.sin(14 * t) * Math.exp(-4.6 * t) * c.power;
      c.shift = c.other ? Math.sin(t * 3.6) * Math.exp(-3.1 * t) * c.power : 0;
    }
    for (const [id, list] of this.marks) if (list[0].end <= now) this.marks.delete(id);
    for (const [id, t] of this.recent) if (now - t > 1.5) this.recent.delete(id);
    this.flecks.update(now);
  }
  // Body and occupants share this short suspension deflection. Wheels
  // still use their actual contact planes. Never feed it into driving.
  rock(id, out) {
    const c = this.cars.get(id);
    if (!c?.kick) return;
    axis.set(c.nz, 0, -c.nx);
    q.setFromAxisAngle(axis, c.kick * 0.079);
    m.makeRotationFromQuaternion(q);
    const e = out.elements,
      x = e[12],
      y = e[13],
      z = e[14];
    out.premultiply(m);
    out.setPosition(x + c.nx * c.shift * 0.54, y, z + c.nz * c.shift * 0.54);
  }
}
