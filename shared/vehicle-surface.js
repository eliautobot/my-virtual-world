// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One contact sampler for the server, the driving browser, and observers.
// Resistance in s^-1 at low speed, quadratic term per metre, retained side grip.
// Deep water is already handled by applyWater; wading only adds tire churn here.
import { biome } from './biome.js';
import { CROP, hashf } from './farms.js';
import { blockAt, lotRect } from './city.js';
import { groundAt } from './world-modules.js';

function surface(kind, roll, drag, grip) {
  return Object.freeze({ kind, roll, drag, grip });
}
const asphalt = surface('road', 0, 0, 1);
const grass = surface('grass', 0.16, 0.009, 0.81);
const dirt = surface('dirt', 0.12, 0.006, 0.84);
const sand = surface('sand', 0.31, 0.015, 0.68);
const mud = surface('mud', 0.42, 0.021, 0.62);
const brush = surface('brush', 0.82, 0.032, 0.7);
const crop = surface('crop', 0.36, 0.018, 0.73);
const snow = surface('snow', 0.24, 0.012, 0.54);
const ice = surface('ice', 0.03, 0.001, 0.26);
const wet = surface('water', 0.14, 0.004, 0.69);

// Same global jitter lattice, eligibility and radius as the terrain worker.
// Only the rare *potential* shrub sites get an expensive biome query.
// Do not base physics on which plants happen to be drawn on this device.
const CELL = 6.1;
function shrub(I, i, j) {
  const r = hashf(i, j, 1301);
  if (r >= 0.75 || r < 0.035 || (r >= 0.08 && r < 0.248)) return null;
  const x = (i + hashf(i, j, 1303)) * CELL,
    jitter = hashf(i, j, 1307),
    z = (j + jitter) * CELL;
  if (I.cityDist(x, z) < 22 || (I.pads && I.nearPad(x, z, 2))) return null;
  const nr = I.roads?.net?.nearest(x, z, 12);
  if (nr && nr.dist < I.roads.half.get(nr.id) + 2.5) return null;
  const h = I.height(x, z);
  if (h < I.p.seaLevel + 1.2) return null;
  const ny = 1 / Math.hypot(I.height(x + 1, z) - h, 1, I.height(x, z + 1) - h);
  if (ny < 0.8) return null;
  const b = biome(I, x, z, h, ny);
  if (b.cover === 'clear' || b.ice) return null;
  let scale;
  if (b.kind === 'forest' || b.kind === 'conifer') {
    if (r < 0.62 * (0.4 + 0.6 * (b.density ?? 1))) return null;
    scale = 0.6 + jitter * 0.7;
  } else if (b.kind === 'meadow' && r < 0.08) scale = 0.55 + jitter * 0.6;
  else return null;
  return { x, z, radius: 0.24 + scale * 0.94 };
}

export class RoadSurfaces {
  constructor(world, grid, island = null) {
    this.world = world;
    this.grid = grid;
    this.island = island;
    this.shrubs = new Map();
    this.parks = new Set((world.buildings || []).filter((b) => !b.gone && b.type === 'park').map((b) => b.block));
  }
  inBrush(x, z) {
    for (let i = Math.floor((x - 1.6) / CELL); i <= Math.floor((x + 1.6) / CELL); i++)
      for (let j = Math.floor((z - 1.6) / CELL); j <= Math.floor((z + 1.6) / CELL); j++) {
        const key = i * 65536 + j;
        let b = this.shrubs.get(key);
        if (b === undefined) {
          if (this.shrubs.size >= 512) this.shrubs.clear();
          b = shrub(this.island, i, j);
          this.shrubs.set(key, b);
        }
        if (b && (b.x - x) ** 2 + (b.z - z) ** 2 <= b.radius * b.radius) return true;
      }
    return false;
  }
  at(x, y, z, ny = 1) {
    const g = this.grid,
      I = this.island;
    if (x >= g.minX && x <= g.maxX && z >= g.minZ && z <= g.maxZ) {
      if (this.parks.size) {
        const b = blockAt(g, x, z);
        if (b && this.parks.has(b.bi)) {
          const l = lotRect(g, b.i, b.j);
          if (x > l.x0 && x < l.x1 && z > l.z0 && z < l.z1) return grass;
        }
      }
      return asphalt;
    }
    if (!I) return asphalt;
    // A road or pier may stand directly over a river. Check its *deck*
    // before the water, and use the actual tire plane, not the car centre.
    const top = I.roads?.top(x, z, y);
    if (top != null && Math.abs(top - y) < 0.65) return asphalt;
    const mod = groundAt(this.world, x, z, y);
    if (mod === 'wood') return asphalt;
    const water = I.waterAt(x, z, y);
    if (water && water.level - y > 0.012) return { ...wet, level: water.level, depth: water.level - y };
    if (mod) return mod === 'sand' ? sand : mod === 'gravel' || mod === 'dirt' ? dirt : asphalt;
    if (I.underAt?.(x, z)) return grass;
    const b = biome(I, x, z, y, ny);
    if (b.ice) return ice;
    if (b.kind === 'snow') return snow;
    if (b.kind === 'beach') return sand;
    if (b.kind === 'shore' || b.wet > 0.77) return mud;
    if (b.kind === 'rock') return dirt;
    if (b.farm) {
      const near = I.roads?.net?.nearest(x, z, 16);
      if ((near && near.dist < I.roads.half.get(near.id) + 3) || (I.pads && I.nearPad(x, z, 3))) return grass;
      if (b.kind === 'hedge') return brush;
      if (b.crop === CROP.plough) return dirt;
      if (b.crop !== undefined) return crop;
      return grass;
    }
    if (this.inBrush(x, z)) return brush;
    return b.kind === 'forest' || b.kind === 'conifer' ? dirt : grass;
  }
  // Reuse the last reading within 12 cm, never after losing contact.
  read(cache, i, p, n) {
    if (!p || !n || n.y < 0.55) {
      cache[i] = null;
      return null;
    }
    const last = cache[i];
    if (last && last.sampler === this && (p.x - last.x) ** 2 + (p.z - last.z) ** 2 < 0.0144 && Math.abs(p.y - last.y) < 0.012)
      return last.value;
    const value = this.at(p.x, p.y, p.z, n.y);
    cache[i] = { x: p.x, y: p.y, z: p.z, sampler: this, value };
    return value;
  }
}

// Take only horizontal energy out of the body. Weight each contact by a
// quarter so straddling a verge, jumps and driving in reverse work naturally.
export function wheelResistance(v, surfaces, dt) {
  const c = v.controller,
    cache = (v.contacts ??= []);
  const vel = v.body.linvel(),
    speed = Math.hypot(vel.x, vel.z);
  let loss = 0;
  for (let i = 0; i < 4; i++) {
    if (!c.wheelIsInContact(i)) {
      cache[i] = null;
      continue;
    }
    const s = surfaces.read(cache, i, c.wheelContactPoint(i), c.wheelContactNormal(i));
    if (!s) continue;
    let resistance = s.roll + s.drag * Math.min(40, speed);
    const transfer = v.handling?.transfer;
    if (transfer) {
      // Only change loose ground. Brush still catches, crops still flatten,
      // and neither vehicle bypasses ice, wading or deep-water limits.
      const loose = s.kind === 'mud' || s.kind === 'sand' || s.kind === 'grass' || s.kind === 'dirt' || s.kind === 'snow';
      if (loose) resistance *= transfer.loose;
      cache[i].grip = loose ? s.grip + (1 - s.grip) * transfer.bite : s.grip;
    }
    if (v.handling?.trail && ['mud','sand','grass','dirt','snow'].includes(s.kind)) {
      const grip=transfer?cache[i].grip:s.grip;
      cache[i].grip=grip+(1-grip)*.21;
      resistance*=.83;
    }
    loss += resistance;
  }
  if (loss && speed > 0.015) {
    const impulse = -v.mass * Math.min(0.18, loss * dt * 0.25);
    v.body.applyImpulse({ x: vel.x * impulse, y: 0, z: vel.z * impulse }, true);
  }
}
