// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { bodyGap } from '../player/swim-dynamics.js';
import { habitat } from '../render/sea-provinces.js';
import { jetHeight, surge } from '../render/vent-flow.js';
import { foodWeb } from '../render/whale-routes.js';

const { min, max, abs, hypot } = Math;
function fade(lo, hi, value) {
  const k = min(1, max(0, (value - lo) / (hi - lo)));
  return k * k * (3 - 2 * k);
}

// Query the navigable section, not the patch containing the point. A ledge,
// solid flank, open skylight or swim over the crown is not a room.
export function chamber(app, point) {
  const atlas = app.terrain?.oceanAtlas ?? app.oceanLife?.atlas;
  const { x, y, z } = point;
  const cut = atlas?.section?.(x, z, 0);
  if (!cut?.site?.cave || !(y < cut.ceiling)) return null;
  const ground = app.terrain?.ground ?? atlas.ground;
  if (ground?.height && y < ground.height(x, z)) return null;
  const s = cut.site;
  // Width is a half-span. Use a stable hall size throughout each branching
  // system so the reflection time doesn't warble as the listener swims.
  return { id: s.id, size: 2 * s.width };
}

function ambient(mix, name, gain, tone, rate = 1) {
  if (gain > .009) mix.bed('hab:' + name, name, null, { gain, tone, rate });
}

function freshwater(terrain, mix, water, depth, t) {
  const r = terrain?.rivers, { x, z } = mix.listener;
  const ch = r?.flowIndex?.sample?.(x, z, t);
  const sameLevel = ch?.current && abs(ch.level - water.level) < .6;
  let speed;
  if (sameLevel) {
    speed = hypot(ch.current.x, ch.current.z);
  } else {
    const state = r?.fluid?.sample(x, z, water.level);
    const k = state?.weight || 0, drift = (.65 + 9 * (water.slope || 0)) * (1 - k);
    speed = hypot((state?.u || 0) * k + (water.flow?.x || 0) * drift,
      (state?.v || 0) * k + (water.flow?.z || 0) * drift);
  }
  const rush = fade(.33, 2.6, speed);
  const tone = 1200 + 5400 * (1 - fade(0, 12, depth));
  ambient(mix, water.kind, water.kind === 'lake' ? .17 : .17 + .08 * rush, tone);
  // Channel x,z are texture coordinates. The actual fast thread is at
  // centreX,centreZ, just under the ribbon, not at the swimmer's head.
  if (rush > .05) {
    const pos = sameLevel && Number.isFinite(ch.centreX + ch.centreZ) ?
      { x: ch.centreX, y: ch.level - .22, z: ch.centreZ } : null;
    const key = pos ? 'hab:channel:' + ch.riverId : 'hab:current';
    mix.bed(key, 'current', pos, { gain: .23 * rush, tone, rate: .88 + .23 * rush, ref: 4, max: 24 });
  }
}

function ocean(mix, app, depth, room) {
  const { x, z } = mix.listener;
  const wind = app.weather?.now?.wind?.speed || 0;
  const lower = fade(10, 40, depth), dark = fade(75, 165, depth);
  const open = room ? .29 : 1;
  ambient(mix, 'sunlit', open * (.19 + .09 * fade(3, 15, wind)) * Math.sqrt(1 - lower), 7400 - lower * 5400);
  ambient(mix, 'deep', open * .17 * Math.sqrt(lower - dark), 3100 - dark * 1700);
  ambient(mix, 'midnight', open * .135 * Math.sqrt(dark), 1150);
  if (room) {
    ambient(mix, 'cave', .18, 2400, 1.07 - .19 * fade(6, 20, room.size));
    return;
  }
  // The coastal solver measures reversing surf. Beyond it, the same
  // broad shear bands feed the shoals and the slope colonies.
  const q = depth < 10 && app.terrain?.sea?.coast?.flowAt?.(x, z);
  const seed = app.terrain?.oceanAtlas?.seed ?? app.oceanLife?.atlas?.seed;
  const shear = seed == null ? 0 : abs(foodWeb(x, z, seed).shear);
  const surf = q ? fade(.24, 1.85, hypot(q.x, q.z)) * (1 - fade(2, 10, depth)) : 0;
  const rush = max(surf, .63 * fade(.68, 1, shear) * fade(3, 16, depth));
  ambient(mix, 'current', .19 * rush, 3300, .91 + .15 * rush);
}

const layers = ['caldera', 'smoker', 'lava', 'spring', 'kelp', 'reef'];
const reach = { spring: 15, kelp: 13, reef: 19, caldera: 62, smoker: 32, lava: 18 };
const coral = new Set(['coral', 'shelf', 'brain', 'lace', 'pipe', 'primnoa', 'velvet']);

// Only scan the main colonies once per streamed patch, independent of
// frustum culling and mesh LOD. Do not retain unloaded patches.
function colonies(patch) {
  const list = [];
  for (const [i, q] of patch.plants.entries()) {
    if (q.detail) continue;
    if (q.name === 'kelp' || q.name === 'veil') list.push({ i, q, name: 'kelp' });
    else if (coral.has(q.name)) list.push({ i, q, name: 'reef' });
  }
  return list;
}

function sources(life, ear, cache, last, cold) {
  const near = {};
  // One representative per layer. Hysteresis keeps the image from jumping
  // between neighbouring stems or chimneys as the listener bobs.
  function offer(name, q, y, key, i = 0) {
    const d2 = (ear.x - q.x) ** 2 + (ear.y - y) ** 2 + (ear.z - q.z) ** 2;
    if (!(d2 < reach[name] ** 2)) return;
    const score = d2 * (last[name]?.q === q ? .66 : 1);
    if (!near[name] || score < near[name].score) near[name] = { q, y, score, key, i };
  }
  for (const [key, patch] of life.patches) {
    const { site, plants, mouths, seeps } = patch;
    const horizontal = (site.x - ear.x) ** 2 + (site.z - ear.z) ** 2;
    if (cold && !site.chamber && !site.cave && horizontal > 14 ** 2 && horizontal < 40 ** 2 &&
        habitat(site.x, site.z, site.depth) === 'Cold basin') {
      const d2 = horizontal + (site.y - ear.y) ** 2;
      if (d2 < (near.ice?.score ?? 54 ** 2)) near.ice = { q: site, score: d2 };
    }
    const v = site.vent;
    if (v && v.rise > .95) offer('spring', v, v.y + .85, key);
    if (mouths) for (const [i, q] of mouths.entries()) {
      if (jetHeight(q) > 0) offer(q.volcano ? 'caldera' : 'smoker', q, q.y + q.sy, key, i);
    }
    if (horizontal > (site.mega ? 60 : 34) ** 2) continue;
    if (seeps) for (const [i, q] of seeps.entries()) {
      if (q.heat > .32) offer('lava', q, q.y, key, i);
    }
    if (!plants?.length) continue;
    let list = cache.get(patch);
    if (!list) cache.set(patch, list = colonies(patch));
    for (const { i, name, q } of list) {
      // A Titan kelp canopy can reach 27 m above its holdfast.
      const h = name === 'kelp' ? min(.9 * q.sy, max(.2 * q.sy, ear.y - q.y)) : .5 * q.sy;
      offer(name, q, q.y + h, key, i);
    }
  }
  return near;
}

function point(q, y = q.y) {
  return { x: q.x, y, z: q.z };
}

export class HabitatSound {
  constructor() {
    this.reset();
  }

  reset() {
    this.cache = new WeakMap();
    this.last = {};
    this.cool = {};
    this.cold = false;
    this.contact = null;
    this.time = null;
  }

  step(app, mix, dt, t) {
    const ear = mix.listener, { terrain, oceanLife: life } = app;
    if (ear.space !== 'water') {
      if (this.time != null) this.reset();
      return;
    }
    const g = terrain?.ground;
    const water = g?.under?.(ear.x, ear.z, ear.y)?.water ?? g?.water?.(ear.x, ear.z)
      ?? app.player?.wet ?? app.stage?.under;
    if (!water) {
      if (this.time != null) this.reset();
      return;
    }
    const level = water.surface ?? water.level;
    const depth = max(0, Number.isFinite(level) ? level - ear.y :
      water.depth ?? app.stage?.under?.depth ?? (terrain?.params?.seaLevel ?? 0) - ear.y);
    if (water.kind !== 'sea') {
      if (this.time != null) this.reset();
      if (water.kind === 'lake' || water.kind === 'river') freshwater(terrain, mix, water, depth, t);
      return;
    }
    const room = chamber(app, ear);
    ocean(mix, app, depth, room);
    if (!life?.patches) return;

    // Match the renderer clock even with a paused/accelerated world clock.
    const now = life.flowTime ?? t;
    const continuous = this.time != null && now > this.time && now - this.time < dt + .25;
    const cold = !room && depth > 290 && habitat(ear.x, ear.z, depth) === 'Cold basin';
    const entering = continuous && cold && !this.cold;
    const near = sources(life, ear, this.cache, this.last, entering);
    const shot = (name, pos, gap, gain, ref, max, rate = 1) => {
      if (this.cool[name] > now || this.cool.any > now) return;
      mix.shot(name, pos, { gain, ref, max, rate });
      this.cool[name] = now + gap;
      this.cool.any = now + 1.6;
    };
    // Two depth layers + current (or chamber), plus at most three points.
    let budget = 3;
    for (const name of layers) {
      const source = near[name];
      if (!source) continue;
      if (budget === 0) break;
      budget--;
      const { q, y, key, i } = source, pos = point(q, y);
      const same = continuous && this.last[name]?.q === q;
      const bed = (gain, ref, rate = 1) => mix.bed('hab:' + name + ':' + key + ':' + i,
        name, pos, { gain, ref, max: reach[name], rate });
      if (name === 'caldera' || name === 'smoker') {
        const crown = name === 'caldera', pulse = surge(q, 0, now);
        bed(crown ? .27 + .13 * pulse : .17 + .12 * pulse, crown ? 14 : 6, .92 + .12 * pulse);
        if (same && pulse >= .88 && surge(q, 0, this.time) < .88) {
          if (crown) shot('erupt', pos, 13, .54, 17, 62, .94);
          else shot('fissure', pos, 7, .34, 7, 32, 1.06 - .015 * q.sy);
        }
      } else if (name === 'lava') {
        bed(.11 + .11 * q.heat, 4, .88 + .17 * q.heat);
        // First bubble of the hot seep breaks through the crust. Mirror
        // OceanBubbles.boil's i=0 phase wrap, not a free-running crack loop.
        const speed = .22 + .14 * q.heat + .18 * (1 + Math.sin(13.61 * q.phase));
        if (same && q.heat > .65 && Math.floor(now * speed + q.phase) > Math.floor(this.time * speed + q.phase))
          shot('crack', pos, 8, .26, 5, 18, 1.12 - .18 * q.heat);
      } else if (name === 'spring') bed(.32, 3.7);
      else if (name === 'kelp') bed(.145, 4);
      else bed(.18, 5);
    }

    // A pressure groan from a distant cold basin wall only on entry.
    if (near.ice) shot('ice', point(near.ice.q), 55, .23, 17, 54);
    // Only a real brush with cave scree, using the swimmer collision hull.
    const p = app.player, solids = life.atlas?.solids;
    const hit = {};
    if (room && p?.diving && solids?.count) {
      const look = p.look?.app, height = (Array.isArray(look) ? look[12] : look?.height) ?? 1;
      const body = point(p, p.y + .98 * height);
      const gap = bodyGap(solids, body, p.yaw, p.swimTilt, height, true, hit);
      if (continuous && gap < .026 && hit.object?.name === 'stone' && hit.object !== this.contact &&
          hypot(p.speed, p.subSpeed) > .35) shot('stone', point(hit.object), 5, .25, 3, 12);
    }
    this.contact = hit.object;
    this.last = near;
    this.cold = cold;
    this.time = now;
  }
}
