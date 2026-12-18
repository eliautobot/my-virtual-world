// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Common footing and water queries for controlled, scheduled and interpolated bodies.
import * as THREE from 'three';
import { surfaceDraft } from '../player/swim-motion.js';
import { rockTop } from './water-scene-obstacles.js';

const ray = new THREE.Ray(), a = new THREE.Vector3(), b = a.clone(), c = a.clone(), hit = a.clone();
function crown(o, x, z) {
  const { min, max } = o.bounds;
  if (x < min.x || x > max.x || z < min.z || z > max.z) return -Infinity;
  if (!o.geo) return rockTop(o, x, z);
  // Narrow phase only in a stone's footprint. An ellipsoid alone cuts the
  // shoulders off the slab shapes and leaves feet floating over worn faces.
  ray.origin.set(x, max.y + 1, z);
  ray.direction.set(0, -1, 0);
  ray.applyMatrix4(o.inverse ??= o.m.clone().invert());
  const pos = o.geo.attributes.position, idx = o.geo.index?.array;
  let top = -Infinity;
  for (let i = 0, n = idx?.length ?? pos.count; i < n; i += 3) {
    a.fromBufferAttribute(pos, idx ? idx[i] : i);
    b.fromBufferAttribute(pos, idx ? idx[i + 1] : i + 1);
    c.fromBufferAttribute(pos, idx ? idx[i + 2] : i + 2);
    if (ray.intersectTriangle(a, b, c, false, hit)) top = Math.max(top, hit.applyMatrix4(o.m).y);
  }
  return top;
}

function floorIn(index, x, z, pad, bank) {
  if (!index) return -Infinity;
  let top = -Infinity;
  for (let j = Math.floor((z - pad) / 4); j <= Math.floor((z + pad) / 4); j++) {
    for (let i = Math.floor((x - pad) / 4); i <= Math.floor((x + pad) / 4); i++) {
      const rows = index.bins.get(i + ':' + j);
      if (!rows) continue;
      for (const o of rows) {
        if (bank && !/^scatter-(waterStone|waterSlab|rock|boulder)$/.test(o.source) && o.source !== 'baked-rock') continue;
        const { min, max } = o.bounds;
        if (max.y <= top || x + pad < min.x || x - pad > max.x || z + pad < min.z || z - pad > max.z) continue;
        const dx = o.x - x, dz = o.z - z, k = pad / Math.max(pad, Math.hypot(dx, dz), .001);
        top = Math.max(top, crown(o, x, z), crown(o, x + dx * k, z + dz * k));
      }
    }
  }
  return top;
}

export function rockFloor(terrain, x, z) {
  const r = terrain?.rivers;
  return Math.max(floorIn(r?.interactions?.userData.footing, x, z, .19, false),
    floorIn(r?.fluid?.sceneSnapshot, x, z, .19, true));
}

// Under a bridge use the bed, not the road. Water depth over a submerged
// stone decides whether to tread, wade, stand or come out completely.
export function bodyWater(terrain, x, y, z, top = rockFloor(terrain, x, z)) {
  const g = terrain?.ground;
  if (!g) return null;
  const under = g.under?.(x, z, y), w = under ? under.water : g.water(x, z);
  if (!w || top >= w.level) return null;
  const bed = Math.max(top, under ? under.h : g.height(x, z));
  return bed < w.level ? { ...w, bed, top } : null;
}

// The rendered ribbon can sit a little above the terrain's water query.
// Use its actual reference plane for buoyancy and visible air pockets.
export function waterPlane(terrain, x, z, w) {
  const ch = w.kind === 'river' && terrain.rivers?.flowIndex?.sample(x, z, 0, true);
  return ch && Math.abs(ch.level - w.level) < .32 ? ch.level : w.level;
}

// Follow local hydraulic drawdown and swell without letting a coarse edge
// sample move a body to the next waterfall terrace.
export function floatLevel(terrain, x, z, w) {
  if (w.kind === 'sea') return w.surface ?? w.level;
  const plane = waterPlane(terrain, x, z, w);
  const q = terrain.rivers?.fluid?.sample?.(x, z, plane);
  const lift = q?.weight ? q.height * q.weight : 0;
  return plane + Math.max(-.3, Math.min(.3, lift || 0));
}

// The swim clips are built about the hips and scaled with the character.
export function swimScale(look) {
  return (Array.isArray(look) ? look[12] : look?.height) ?? 1;
}
export function swimDraft(look, prone) {
  return surfaceDraft(swimScale(look), prone);
}

// The crawl extends the face well ahead of the hips. Give the body time
// to turn upright before the foot collider reaches a rock, not after.
export function braceAtRock(terrain, x, z, yaw, level) {
  const dx = Math.sin(yaw), dz = Math.cos(yaw);
  return rockFloor(terrain, x + dx, z + dz) > level - .38 ||
    rockFloor(terrain, x + dx * .52, z + dz * .52) > level - .38;
}

export function canStep(top, feet, step, wet, swimming, diving, into) {
  if (top <= feet) return true;
  if (diving) return false;
  if (top <= feet + step && !swimming) return true;
  // Brushing a cliff or floating into a boulder is not a climb. Deliberately
  // moving into a reachable shoulder lets a swimmer pull up like at a dock.
  return !!wet && into && top <= wet.level + .8;
}

// FlowIndex already blends the live finite-volume solution into the river
// field (including the split around stones). Lakes use the solver and the
// wind-driven skin drift, not an artificial downstream direction.
export function drift(terrain, x, z, w, time, swimming = true, diving = false) {
  if (!w) return { x: 0, z: 0 };
  if (w.kind === 'sea') {
    const coast = terrain.sea?.coast, q = coast?.flowAt?.(x,z);
    const depth = Math.max(0,(w.surface ?? w.level) - w.bed);
    if (depth < .06) return { x:0, z:0 };
    const wind = terrain.sea?.u?.uWind?.value;
    // The staggered surf faces reverse with backwash. Offshore, blend to
    // wind-driven skin drift rather than a permanent pull toward the beach.
    const skin = Math.min(.022,depth*.003);
    const u = (q?.x || 0) + (wind?.x || 0)*skin, v = (q?.z || 0) + (wind?.z || 0)*skin;
    const speed = Math.hypot(u,v), drag = swimming ? (diving ? .28 : 1) : .32*Math.min(1,depth);
    const k = drag * Math.tanh(speed*.78) / Math.max(.001,speed);
    return { x:u*k, z:v*k };
  }
  const r = terrain?.rivers, ch = r?.flowIndex?.sample(x, z, time);
  let u = 0, v = 0;
  if (ch && Math.abs(ch.level - w.level) < .6) {
    u = ch.current.x; v = ch.current.z;
  } else {
    const state = r?.fluid?.sample(x, z, w.level);
    const speed = w.flow ? .65 + 9 * (w.slope || 0) : 0, k = state?.weight || 0;
    u = (state?.u || 0) * k + (w.flow?.x || 0) * speed * (1 - k);
    v = (state?.v || 0) * k + (w.flow?.z || 0) * speed * (1 - k);
    const wind = r?.waveField?.weather?.wind;
    if (w.kind === 'lake' && wind?.speed > 0 && Number.isFinite(wind.dir)) {
      const slip = Math.min(.24, .018 * wind.speed) * (diving ? .12 : 1);
      u += Math.cos(wind.dir) * slip; v += Math.sin(wind.dir) * slip;
    }
  }
  // Retain upstream control even in a fast chute. Feet on the bed resist drift.
  const speed = Math.hypot(u, v);
  if (!(speed > .001)) return { x: 0, z: 0 };
  const drag = swimming ? (diving ? .75 : 1) : .26 * Math.min(1, w.level - w.bed);
  const k = drag * 1.08 * Math.tanh(.85 * speed) / speed;
  return { x: u * k, z: v * k };
}
