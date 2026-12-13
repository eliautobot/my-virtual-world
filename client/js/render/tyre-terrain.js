// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Read the presented contacts, not the camera or a client's key presses.
// This also covers remote drivers, seat changes and server physics.
import { S } from '../core/state.js';
import { RoadSurfaces } from '/shared/vehicle-surface.js';
import { axle, connected } from '/shared/vehicle-furrows.js';
import { vehicleRig } from '/shared/vehicle-specs.js';
import { TireWear } from './tyre-wear.js';
import { Debris } from './tyre-debris.js';

const dustChance = { mud: 0.03, grass: 0.32, crop: 0.48, brush: 0.28, ice: 0 };
export class TireTerrain {
  constructor(app) {
    this.app = app;
    this.wear = new TireWear(app.stage.q?.name);
    this.debris = new Debris(app.stage);
    this.cars = new Map();
  }
  reset() {
    this.cars.clear();
    this.wear.clear();
    this.surfaces = null;
  }
  tick(now) {
    this.debris.update(now);
    this.wear.update(this.app.cam?.target || this.app.stage.camera.position, now);
    for (const [id, c] of this.cars) if (now - c.t > 0.45) this.cars.delete(id);
  }
  wheels(id, wheels, now) {
    const D = this.app.driving,
      c = D.byId.get(id)?.draw;
    if (!c || !S.grid || !S.world) return null;
    const speed = Math.abs(c.v || 0);
    if (speed < 0.1 && !wheels.some((w) => w?.slip > 0.16)) return this.cars.get(id)?.kinds;
    const I = this.app.terrain?.ground?.island || null;
    if (!this.surfaces || this.surfaces.world !== S.world || this.surfaces.island !== I) {
      this.surfaces = new RoadSurfaces(S.world, S.grid, I);
    }
    let car = this.cars.get(id);
    if (!car || now - car.t > 0.45) {
      car = { t: now, contacts: [], tires: [0, 1, 2, 3].map(() => ({ acc: 0, ring: 0 })), kinds: [] };
      this.cars.set(id, car);
    }
    const dt = Math.min(0.09, Math.max(0, now - car.t));
    car.t = now;
    const pos = this.app.stage.camera.position;
    const near = id === D.id || Math.hypot(c.x - pos.x, c.z - pos.z) < 80;
    const dir = c.v < 0 ? -1 : 1,
      fx = dir * Math.cos(c.yaw),
      fz = -dir * Math.sin(c.yaw);
    for (let i = 0; i < 4; i++) {
      const w = wheels[i],
        p = w?.contact && w.point,
        s = this.surfaces.read(car.contacts, i, p, w?.normal);
      const tire = car.tires[i],
        entry = tire.kind !== s?.kind;
      tire.kind = car.kinds[i] = s?.kind;
      if (!s || s.kind === 'road') {
        tire.last = null;
        tire.acc = 0;
        continue;
      }
      // Don't connect across a teleport, a landing or a change of surface.
      const solid = s.kind !== 'water' && s.kind !== 'ice';
      if (!solid || entry || speed < 0.24) tire.last = null;
      if (solid && speed >= 0.24 && s.kind !== 'crop') {
        const a = tire.last;
        if (!a || Math.hypot(a.x - p.x, a.z - p.z) > 0.32) {
          if (connected(a, p, now)) this.wear.add(a.x, a.z, p.x, p.z, 0, now);
          tire.last = { x: p.x, z: p.z, t: now };
        }
      }
      if (!near) continue;
      const k = Math.min(1, speed / 17 + (w.slip || 0) * 0.66);
      if (k < 0.035) continue;
      const side = (i % 2 ? -1 : 1) * dir;
      const water = s.kind === 'water';
      tire.acc = Math.min(4, tire.acc + dt * (water ? 46 : 34) * Math.sqrt(k));
      if (entry) tire.acc = Math.max(tire.acc, 1);
      let first = entry;
      while (tire.acc >= 1) {
        tire.acc--;
        if (water) {
          this.debris.splash(p, s, fx, fz, side, k, first, tire.ring < now);
          if (first || tire.ring < now) tire.ring = now + 0.14;
        } else {
          this.debris.spit(p, fx, fz, side, k, s.kind, now, false);
          const dry = dustChance[s.kind] ?? 0.83;
          if (Math.random() < dry) this.debris.spit(p, fx, fz, side, k, s.kind, now, true);
        }
        first = false;
      }
    }
    const rig = vehicleRig(D.rigs, c),
      i = dir === 1 ? 0 : 2;
    if (rig && speed >= 0.24 && car.kinds[i] && car.kinds[i + 1] && (car.kinds[i] === 'crop' || car.kinds[i + 1] === 'crop')) {
      const a = axle(c, rig),
        b = car.last;
      if (!connected(b, a, now) || Math.hypot(b.x - a.x, b.z - a.z) > 0.25) {
        if (connected(b, a, now)) this.wear.add(b.x, b.z, a.x, a.z, a.half, now);
        car.last = { ...a, t: now };
      }
    } else car.last = null;
    return car.kinds;
  }
}
