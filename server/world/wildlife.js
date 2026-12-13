// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Shared wildlife (WP4.17 tier 2, wp4-world-spec.md §6.3): the larger animals — deer, horses, cows, sheep and any
// catalogue species with tier 'shared' — are simulated by the server so everyone sees the same herd in the same place,
// running from the same walker or car. The island is cut into regions; a region wakes when someone is near (a player
// or a browser's camera) and sleeps again when nobody has been near for a while, so empty land costs nothing. A waking
// region gets its herds from its habitats (shared/biome.js), the species' densities and the seed — the same herds
// every time — and the clock (outside a species' hours the herd is bedded down). Each animal follows a small plan: a
// segment from where it is to where it goes (or a rest), re-planned when the segment ends or an encounter changes it.
// Browsers receive the plans of the herds near them (area of interest) and move the animals smoothly between
// updates; heights come from the shared ground on each side.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { observe, pauseActivity } from './wildlife-ecology.js';
import { validateSpecies } from '../../shared/species.js';
import { ECO_MARGIN, habitatAt } from '../../shared/biome.js';
import { buildingPads } from '../../shared/island-build.js';
import { Island } from '../../shared/terrain.js';
import { Foxes, ACTS } from './fox.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export { ACTS as FOX_ACTS } from './fox.js';
export const REGION = 400;          // m: region size
const WAKE = 650;                   // m from a viewer to a region's centre that keeps it awake
const SLEEP_AFTER = 90;             // s without viewers before a region sleeps
const SEND_R = 800;                 // m: herds sent to a browser around its camera
const SAMPLE = 25;                  // m: habitat sampling grid in a region
const MAX_HERDS = 6;                // per species per region
const HAUNT_SLOPE = 0.866;          // (a herd at a haunt keeps to ground no steeper than 30°: a fall's gorge walls are not for standing on)
const HAUNT_CELL = 100;             // m: the grid the haunts' river points are kept in
const TICK = 0.5;                   // s between wildlife ticks (2 Hz)

function hash(str, n = 0) {
  let h = 2166136261 ^ n;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
/** Ground an animal can stand on: no water there, and not under the level of the river beside it (2026-11-12: a bear
 *  by a fall's lip stood in the river — the bank there dips under the water's drawn edge, just outside its width). */
export function dry(I, x, z) {
  const h = I.height(x, z); if (I.waterAt(x, z, h)) return false;
  const rv = I.riverAt(x, z);
  return !(rv && h < rv.level + 0.4);
}
// Sampling, placement and routine walks share the same habitat test. Do the
// cheapest rejections first; avoid recomputing the height when checking water.
function groundSite(I, x, z, margin = 3) {
  if (I.cityDist(x, z) < I.p.plainMargin || I.inTown(x, z)) return null;
  if (I.roads) {
    const nr = I.roads.net.nearest(x, z, 20);
    if (nr && nr.dist < I.roads.half.get(nr.id) + margin) return null;
  }
  const h = I.height(x, z);
  if (h < I.p.seaLevel + 1) return null;
  const rv = I.riverAt(x, z);
  if (rv && h < rv.level + 0.4) return null;
  return habitatAt(I, x, z, h);
}

function suitable(I, x, z, sp, haunt) {
  const site = groundSite(I, x, z);
  if (!site?.habitat || (sp.altitude && (site.h < sp.altitude[0] || site.h > sp.altitude[1]))) return false;
  if (sp.habitats.includes(site.habitat) && sp.habitatWeight?.[site.habitat] !== 0) return true;
  return !!haunt && sp.haunts?.some(h => h.near === haunt && h.on?.includes(site.habitat));
}

// A jittered member at the margin of a pasture, clearing or pond can fall
// outside the herd's habitat. Try the opposite side and successively closer
// offsets before using its anchor. The same applies to animals joining a herd.
function beside(I, sp, x, z, dx, dz, haunt) {
  for (const f of [1, -0.8, 0.45, -0.2]) {
    const px = x + dx * f, pz = z + dz * f;
    if (suitable(I, px, pz, sp, haunt)) return { x: px, z: pz };
  }
  return { x, z };
}

// Check the endpoint first, then the whole path. Hunters are bound by
// the same terrain, slope, roads and habitat as foraging and fleeing herds.
function clearPath(I, p, x, z, sp, haunt) {
  if (!suitable(I, x, z, sp, haunt)) return false;
  const dx = x - p.x, dz = z - p.z, n = Math.ceil(Math.hypot(dx, dz) / 3);
  for (let i = 1; i < n; i++) {
    if (!suitable(I, p.x + dx * i / n, p.z + dz * i / n, sp, haunt)) return false;
  }
  return true;
}

function route(ok, p, dir, length) {
  for (const [scale, turn] of [[1, 0], [0.7, 1.1], [0.7, -1.1], [0.3, 0], [0.1, 1.5], [0.1, -1.5]]) {
    if (length * scale < 0.4) continue;
    const x = p.x + Math.cos(dir + turn) * length * scale, z = p.z + Math.sin(dir + turn) * length * scale;
    if (ok(p, x, z)) return { x, z };
  }
}
function pause(m, p, now, duration, activity, face) {
  if (face && (p.x !== face.x || p.z !== face.z)) m.yaw = Math.atan2(p.z - face.z, face.x - p.x);
  Object.assign(m, { x: p.x, z: p.z, x1: p.x, z1: p.z, t0: now, t1: now + duration, mode: 'rest', activity });
}
function move(m, p, now, to, speed, activity, run = false) {
  const dx = to.x - p.x, dz = to.z - p.z;
  Object.assign(m, { x: p.x, z: p.z, x1: to.x, z1: to.z, t0: now, t1: now + Math.max(0.5, Math.hypot(dx, dz) / speed),
    mode: run ? 'run' : 'walk', yaw: Math.atan2(-dz, dx), activity });
}

/** The species catalogue entries of the shared tier (validated). */
export function sharedSpecies(dir = path.join(ROOT, 'shared/world-config/species')) {
  const idx = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')), out = [];
  for (const id of idx.species) {
    const sp = JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), 'utf8'));
    if (validateSpecies(sp).length || sp.tier !== 'shared') continue;
    out.push(sp);
  }
  return out;
}

export class Wildlife {
  /** @param world the live world (terrain, roads) @param {{ species?: object[], seed?: string, clock: () => object }} o */
  constructor(world, { species = sharedSpecies(), seed = 'world', clock }) {
    this.world = world; this.species = species; this.seed = seed; this.clock = clock;
    this.regions = new Map();   // key → { key, cx, cz, herds, seen }
    this.t = 0; this.acc = 0; this.version = 0;
    this.stats = { regions: 0, herds: 0, animals: 0, tickMs: 0 };
    this.foxes = new Foxes();   // the playful ones (behaviour 'play': server/world/fox.js)
    this.people = [];
    this.changed = new Set();
  }
  island() {
    const W = this.world, T = W.terrain, old = this._island;
    if (!T) return null;
    if (old?.of === T && old.roads === W.roads && old.version === W.version) return old.I;
    const pads = buildingPads(W), key = JSON.stringify(pads);
    if (old?.of === T && old.roads === W.roads && old.key === key) { old.version = W.version; return old.I; }
    const I = new Island(T, { roads: W.roads || null, pads });
    // Town grids, new buildings, stations and module grounds are not habitat.
    I.inTown = (x, z) => !!I.pads && I.nearPad(x, z, 2);
    if (old) {
      const { edits: prev = [], ...origin } = old.of, { edits: next = [], ...current } = T;
      if (old.key !== key || old.roads !== W.roads || JSON.stringify(origin) !== JSON.stringify(current)) {
        this.regions.clear(); this.foxes.dirty.clear(); this.changed.clear(); this.version++;
      } else this.refreshEdits(prev, next);
    }
    this._island = { of: T, roads: W.roads, I, key, version: W.version };
    return I;
  }
  /** Replay only affected regions on the next wake. A pond also changes the
   *  range of species tied to water. A displaced herd can be outside its home
   *  region; include the extent of its current routes, not just endpoints. */
  refreshEdits(before, after) {
    const a = new Map(before.map(e => [e.id, e])), b = new Map(after.map(e => [e.id, e]));
    const changed = e => a.get(e.id) !== b.get(e.id) && JSON.stringify(a.get(e.id)) !== JSON.stringify(b.get(e.id));
    const reach = this.species.reduce((r, s) => Math.max(r, s.nearWater || 0, ...(s.haunts || []).map(h => h.within)), ECO_MARGIN);
    for (const e of [...before, ...after]) {
      if (!changed(e)) continue;
      const radius = e.r * 1.3 + (e.kind === 'pond' ? reach : ECO_MARGIN);
      const affected = (x, z, pad = 0) => Math.abs(x - e.x) <= radius + pad && Math.abs(z - e.z) <= radius + pad;
      const crossed = m => m.mode === 'orbit' ? affected(m.x, m.z) :
        Math.min(m.x, m.x1) <= e.x + radius && Math.max(m.x, m.x1) >= e.x - radius &&
        Math.min(m.z, m.z1) <= e.z + radius && Math.max(m.z, m.z1) >= e.z - radius;
      for (const [k, R] of this.regions) {
        if (!affected(R.cx, R.cz, REGION / 2) && !R.herds.some(H => affected(H.ax, H.az) || H.members.some(crossed))) continue;
        this.regions.delete(k);
        for (const H of R.herds) { this.foxes.dirty.delete(H); this.changed.delete(H); }
        this.version++;
      }
    }
  }
  /** The places animals keep near (species haunts), found from the island's own waterfalls, rivers and lakes, so they
   *  follow the land when it changes (a river traced anew, a pond dug): falls (each drop's lip and the pool at its foot:
   *  where the bears fish), river (its course), lake (lakes, tarns and ponds), water (any of them). near(kind, x, z, r):
   *  the nearest one whose edge is within r m of (x, z) — { x, z, r (its own radius), d (m from its edge) } — or null. */
  haunts(I) {
    if (this._haunts?.of === I) return this._haunts;
    const grid = new Map(), round = { falls: [], lake: [] }, cell = (x, z) => `${Math.floor(x / HAUNT_CELL)},${Math.floor(z / HAUNT_CELL)}`;
    for (const R of I.rivers || []) {
      for (const q of R.pts) { const k = cell(q.x, q.z); (grid.get(k) || grid.set(k, []).get(k)).push({ x: q.x, z: q.z, r: q.w / 2 }); }
      for (const d of R.drops || []) round.falls.push({ x: d.x, z: d.z, r: d.w / 2 });
    }
    for (const L of I.lakes || []) (L.pool ? round.falls : round.lake).push({ x: L.x, z: L.z, r: L.r });
    const best = (list, x, z, r, b) => { for (const f of list) { const d = Math.hypot(f.x - x, f.z - z) - f.r; if (d <= r && (!b || d < b.d)) b = { x: f.x, z: f.z, r: f.r, d }; } return b; };
    const river = (x, z, r) => {
      let b = null; const n = Math.ceil((r + 12) / HAUNT_CELL), ci = Math.floor(x / HAUNT_CELL), cj = Math.floor(z / HAUNT_CELL);
      for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) { const L = grid.get(`${i},${j}`); if (L) b = best(L, x, z, r, b); }
      return b;
    };
    const near = (kind, x, z, r) => kind === 'river' ? river(x, z, r) : kind === 'falls' || kind === 'lake' ? best(round[kind], x, z, r, null)
      : [river(x, z, r), best(round.falls, x, z, r, null), best(round.lake, x, z, r, null)].reduce((b, f) => f && (!b || f.d < b.d) ? f : b, null);
    return (this._haunts = { of: I, near, count: { falls: round.falls.length, lake: round.lake.length, river: [...grid.values()].reduce((s, L) => s + L.length, 0) } });
  }
  /** Advance by dt seconds. viewers: [{ x, z }] (players and browsers' cameras); threats: [{ x, z, r }] (people on foot,
   *  moving cars) that startle herds within their species' flee distance (+ r); people: [{ id, x, z, name, agent? }] the
   *  players and the AI agents' bodies on foot (the foxes come to them). */
  tick(dt, viewers, threats, hour, people = []) {
    const I = this.island(); if (!I || !this.species.length) return;
    this.t += dt; this.acc += dt;
    if (this.acc < TICK) return;
    this.acc = 0;
    const t0 = performance.now(), now = this.t;
    // wake the regions near someone, put to sleep the ones nobody has been near for a while
    for (const v of viewers) {
      const r = Math.ceil(WAKE / REGION);
      const ci = Math.floor(v.x / REGION), cj = Math.floor(v.z / REGION);
      for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
        const cx = (i + 0.5) * REGION, cz = (j + 0.5) * REGION;
        if (Math.hypot(cx - v.x, cz - v.z) > WAKE) continue;
        const key = `${i},${j}`;
        let R = this.regions.get(key);
        if (!R) { R = this.wake(I, i, j, now); this.regions.set(key, R); this.version++; }
        R.seen = now;
      }
    }
    for (const [k, R] of this.regions) if (now - R.seen > SLEEP_AFTER) {
      this.regions.delete(k); this.version++;
      for (const H of R.herds) { this.foxes.dirty.delete(H); this.changed.delete(H); }
    }
    const herds = [...this.regions.values()].flatMap(R => R.herds);
    const groups = observe(herds, m => this.at(m, now), now, hour, threats);
    let animals = 0;
    this.people = this.foxes.people(people, now); this.hour = hour;
    const fctx = this.foxCtx(I, threats);
    for (const H of herds) {
      animals += H.members.length;
      // (one that goes with another's group keeps to its place: the rooster stays by his hens when they move on or run)
      if (H.with) { const O = groups.get(H.with)?.H; if (O) { H.ax = O.ax; H.az = O.az; } }
      if (H.sp.behaviour === 'play') this.foxes.step(H, now, fctx);
      else this.step(I, H, now, threats, hour, groups.get(H.id));
    }
    this.stats = { regions: this.regions.size, herds: herds.length, animals, tickMs: Math.round((performance.now() - t0) * 1000) / 1000 };
  }
  /** What a fox's mind needs of the world (server/world/fox.js): where it may stand, where the town is, the threats and
   *  the people, the hour. */
  foxCtx(I, threats = []) {
    const town = (x, z) => I.cityDist(x, z) < I.p.plainMargin || I.inTown(x, z);
    return { dry: (x, z) => dry(I, x, z), town, threats, people: this.people, hour: this.hour ?? 12 };
  }
  /** A player's or an agent's act on a fox (the 'fox' message, or an agent's through server/interactions/sources/
   *  animals.js: pet, treat, fetch, chase, bye): herd id, member k, where they stand (p { id, x, z, agent? }), o { x, z }
   *  where a stick lands. -> { ok, why?, trust? } */
  interact(herdId, k, p, act, o = {}) {
    const I = this.island(); if (!I) return { ok: false, why: 'no land' };
    const R = this.regions.get(String(herdId).split(':')[0]), H = R?.herds.find(h => h.id === herdId);
    if (!H || H.sp.behaviour !== 'play' || !Number.isInteger(k)) return { ok: false, why: 'no such fox' };
    // (the fox knows where they are now, as the tick does)
    if (!this.people.some(q => q.id === p.id)) this.people = [...this.people, { id: p.id, x: p.x, z: p.z, vx: 0, vz: 0, v: 0, name: p.name, agent: !!p.agent }];
    const r = this.foxes.interact(H, k, p, act, o, this.t, this.foxCtx(I));
    if (r.ok) this.version++;
    return r;
  }
  /** Whether a playful animal may go to (x, z) — dry land outside town (where a stick may be thrown). */
  landable(x, z) {
    const I = this.island(); if (!I) return false;
    const c = this.foxCtx(I); return c.dry(x, z) && !c.town(x, z);
  }
  /** The playful animals (behaviour 'play': the foxes) within r m of (x, z), nearest first, for someone pid (their
   *  trust, whether it is busy with them): [{ id (herd), k, sp, x, z, d, act, carry, trust, withThem, asleep }]. */
  playfulNear(x, z, r = 25, pid = null) {
    const out = [], now = this.t, ci = Math.floor(x / REGION), cj = Math.floor(z / REGION);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const R = this.regions.get(`${i},${j}`); if (!R) continue;
      for (const H of R.herds) {
        if (H.sp.behaviour !== 'play' || Math.hypot(H.ax - x, H.az - z) > r + 250) continue;
        H.members.forEach((m, k) => {
          const p = this.at(m, now), d = Math.hypot(p.x - x, p.z - z); if (d > r) return;
          const b = m.b, fid = `${H.id}:${k}`;
          const withThem = pid != null && !!(b && (b.fetch?.pid === pid || m.to?.pid === pid || b.trail?.pid === pid || b.plan?.some(s => s.pid === pid || s.face === pid)));
          out.push({ id: H.id, k, sp: H.sp, x: p.x, z: p.z, d, act: m.act || '', carry: !!m.carry, asleep: m.act === 'sleep' || m.act === 'liedown',
            trust: pid != null ? this.foxes.trustOf(pid, fid, now) : 0, withThem });
        });
      }
    }
    return out.sort((p, q) => p.d - q.d);
  }
  /** Fox groups and sudden changes of plan (alarms, hunts) since last asked, for the pages near them at once (not with the next 2 s round):
   *  [{ x, z, herd }] in view()'s form. */
  takeChanged() {
    const D = this.foxes.dirty; if (!D.size && !this.changed.size) return [];
    const out = [...D, ...this.changed].map(H => ({ x: H.ax, z: H.az, herd: this.herdView(H) }));
    D.clear(); this.changed.clear();
    return out;
  }
  /** A herd as the pages get it: { id, s (species), m: [[x, z, x1, z1, t0, t1, mode, yaw, col, activity?], …] }; a fox's members
   *  also [.., act (ACTS index + 1, 0 none), arg (an orbit's turn rate), carry (1: the stick in its mouth)] with mode 3 an
   *  orbit, and its group's stick k: [state (1 flying, 2 on the ground, 3 carried), x0, z0, x, z, t0, t1, carrier]. */
  herdView(H) {
    const r2 = v => Math.round(v * 100) / 100, fox = H.sp.behaviour === 'play';
    const out = { id: H.id, s: H.sp.id, m: H.members.map(m => {
      const a = [r2(m.x), r2(m.z), r2(m.x1), r2(m.z1), r2(m.t0), r2(m.t1), m.mode === 'walk' ? 1 : m.mode === 'run' ? 2 : m.mode === 'orbit' ? 3 : 0, r2(m.yaw), m.col];
      if (fox) a.push(m.act ? ACTS.indexOf(m.act) + 1 : 0, Math.round((m.arg || 0) * 1000) / 1000, m.carry ? 1 : 0);
      else if (m.activity) a.push(m.activity);
      return a;
    }) };
    const S = H.fox?.stick;
    if (fox && S) out.k = [S.state === 'flying' ? 1 : S.state === 'ground' ? 2 : 3, r2(S.x0), r2(S.z0), r2(S.x), r2(S.z), r2(S.t0), r2(S.t1), S.by];
    return out;
  }
  /** A region's herds, from its habitats, the species' densities and the seed (the same every time it wakes). */
  wake(I, i, j, now) {
    const key = `${i},${j}`, R = { key, cx: (i + 0.5) * REGION, cz: (j + 0.5) * REGION, herds: [], seen: now };
    const pts = new Map(), n = REGION / SAMPLE, HN = this.haunts(I);
    R.land = {};   // (sample points of each kind of ground: the census, checks/live-census.mjs)
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const x = i * REGION + (a + 0.5) * SAMPLE, z = j * REGION + (b + 0.5) * SAMPLE;
      const site = groundSite(I, x, z, 4);
      if (!site) continue;
      const { habitat: k, h, ny } = site;
      if (!k) { const kind = site.water ? 'water' : site.biome.ice ? 'ice' : site.biome.kind; R.land[kind] = (R.land[kind] || 0) + 1; continue; }
      (pts.get(k) || pts.set(k, []).get(k)).push({ x, z, h, ny });
      R.land[k] = (R.land[k] || 0) + 1;
    }
    const cellKm2 = (SAMPLE * SAMPLE) / 1e6;
    for (const sp of this.species) {
      if (sp.joins && !(sp.perKm2 > 0)) continue;   // (it only goes with another species' groups: below)
      // Each sample point of ground gets the species' density there (groups per km²): its perKm2 on its habitats, times
      // its liking for that kind of ground (habitatWeight: sheep keep to the farms' pastures, few out on the open
      // meadows), plus the density of each of its haunts that point is near (bears where the rivers fall, fishing). The
      // region's groups are as many as those densities add up to, each at a point drawn by its density.
      const hw = sp.habitatWeight || {}, haunts = sp.haunts || [], cand = [];
      let sum = 0;
      for (const [k, list] of pts) {
        const home = sp.habitats.includes(k), hs = haunts.filter(hn => home || hn.on?.includes(k));
        if (!home && !hs.length) continue;
        for (const p of list) {
          // (a species with an altitude keeps to the parts of its habitats that high: white tigers near the snowy peaks)
          if (sp.altitude && (p.h < sp.altitude[0] || p.h > sp.altitude[1])) continue;
          // (a species near water keeps to ground within that distance of a lake or river: moose)
          if (sp.nearWater && !HN.near('water', p.x, p.z, sp.nearWater)) continue;
          let d = home ? sp.perKm2 * (hw[k] ?? 1) : 0, at = null;
          if (p.ny >= HAUNT_SLOPE) for (const hn of hs) { const f = HN.near(hn.near, p.x, p.z, hn.within); if (f) { d += hn.perKm2; at ||= { kind: hn.near, f }; } }   // (the first of its haunts it is at, in the order given, is the one it keeps to)
          if (d > 0) { sum += d; cand.push({ p, c: sum, at }); }
        }
      }
      if (!cand.length) continue;
      const exp = sum * cellKm2, hk = `${this.seed}:${key}:${sp.id}`;
      const count = Math.min(MAX_HERDS, Math.floor(exp) + (hash(hk, 1) < exp % 1 ? 1 : 0));
      for (let h = 0; h < count; h++) {
        const u = hash(hk, 10 + h) * sum; let lo = 0, hi = cand.length - 1;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (cand[mid].c > u) hi = mid; else lo = mid + 1; }
        const { p: a, at } = cand[lo], hid = `${key}:${sp.id}:${h}`;
        const size = sp.group[0] + Math.floor(hash(hk, 20 + h) * (sp.group[1] - sp.group[0] + 1));
        const members = Array.from({ length: size }, (_, m) => {
          const { x, z } = beside(I, sp, a.x, a.z, (hash(hid, 100 + m) - 0.5) * 16, (hash(hid, 200 + m) - 0.5) * 16, at?.kind);
          return { x, z, x1: x, z1: z, t0: now, t1: now + hash(hid, 300 + m) * 8, mode: 'rest', yaw: hash(hid, 400 + m) * 6.283, col: Math.floor(hash(hid, 500 + m) * sp.colors.length) };
        });
        // (at a haunt: the place it keeps to — its walks lead to the water's edge there, and its wanderings stay by it)
        const spot = at ? { kind: at.kind, x: at.f.x, z: at.f.z, r: at.f.r, within: haunts.find(hn => hn.near === at.kind).within } : null;
        R.herds.push({ id: hid, sp, ax: a.x, az: a.z, habitats: new Set(sp.habitats), members, fled: -1e9, rnd: hash(hid, 7), spot });
      }
    }
    // a species that goes along with another's groups (a rooster with the hens, an elder stag leading a herd of deer):
    // one of it beside a joinChance of them (those within its altitude, if it has one)
    for (const sp of this.species) {
      if (!sp.joins) continue;
      for (const H of R.herds.filter(h => h.sp.id === sp.joins && !h.with)) {
        const hid = `${H.id}:${sp.id}`; if (hash(hid, 1) >= sp.joinChance) continue;
        if (sp.altitude) { const h = I.height(H.ax, H.az); if (h < sp.altitude[0] || h > sp.altitude[1]) continue; }
        const size = sp.group[0] + Math.floor(hash(hid, 20) * (sp.group[1] - sp.group[0] + 1));
        const members = Array.from({ length: size }, (_, m) => {
          const { x, z } = beside(I, sp, H.ax, H.az, (hash(hid, 100 + m) - 0.5) * 10, (hash(hid, 200 + m) - 0.5) * 10, H.spot?.kind);
          return { x, z, x1: x, z1: z, t0: now, t1: now + hash(hid, 300 + m) * 8, mode: 'rest', yaw: hash(hid, 400 + m) * 6.283, col: Math.floor(hash(hid, 500 + m) * sp.colors.length) };
        });
        R.herds.push({ id: hid, sp, ax: H.ax, az: H.az, habitats: new Set(sp.habitats), members, fled: -1e9, rnd: hash(hid, 7), with: H.id });
      }
    }
    return R;
  }
  /** Where a member is now (on its segment; a fox may be going round a circle). */
  at(m, now) { if (m.mode === 'orbit') return Foxes.at(m, now); const u = m.t1 > m.t0 ? Math.min(1, Math.max(0, (now - m.t0) / (m.t1 - m.t0))) : 1; return { x: m.x + (m.x1 - m.x) * u, z: m.z + (m.z1 - m.z) * u }; }
  /** Sudden changes start at the *interpolated* position, not the previous
   *  endpoint. Send a delta at once: a 2 s wait during a sprint is >20 m. */
  step(I, H, now, threats, hour, g = observe([H], m => this.at(m, now), now, hour, threats).get(H.id)) {
    const { sp } = H, cmd = g.family.command || g.command, source = cmd?.source;
    const ok = (p, x, z) => {
      const S = H.spot;
      if (S && Math.hypot(S.x - x, S.z - z) - S.r > S.within + 10) return false;
      if (sp.nearWater && !this.haunts(I).near('water', x, z, sp.nearWater)) return false;
      return clearPath(I, p, x, z, sp, S?.kind);
    };
    let changed = false;
    const change = () => { if (!changed) { this.changed.add(H); this.version++; changed = true; } };
    if (cmd?.action === 'flee' && sp.run && now - H.fled >= (cmd.priority === 6 ? 8 : 5)) {
      // Fan out rather than stacking members on a single point. Each can
      // independently turn around a pond, narrow pasture or cliff.
      H.fled = now;
      const dir = Math.atan2(g.family.lead.z - source.z, g.family.lead.x - source.x);
      const escape = Math.min(sp.run * 9, sp.flee * 2.5 + 15);
      let lead;
      for (const p of g.members) {
        const m = H.members[p.k], r = hash(H.id, p.k + 50);
        const a = lead ? Math.atan2(lead.z - p.z, lead.x - p.x) : dir;
        const length = lead ? Math.hypot(lead.x - p.x, lead.z - p.z) : escape;
        const to = route(ok, p, a + (r - 0.5) * 0.26, length * (0.9 + 0.1 * r));
        if (!to) { pause(m, p, now, 3, 'alert', source); continue; }
        move(m, p, now, to, sp.run * (0.9 + 0.2 * r), 'flee', true);
        if (!lead && !H.with && !g.hunter) { H.ax = to.x; H.az = to.z; }
        lead ||= to;
      }
      change();
      return;
    }
    for (const p of g.members) {
      const k = p.k, m = H.members[k], r = hash(H.id, Math.floor(now * 10) + k * 977);
      const busy = now < m.t1;
      if (busy && m.activity === 'flee') continue;
      if (cmd && cmd.action !== 'flee') {
        const { action } = cmd;
        if (busy && m.reacting === action) continue;
        if (action === 'chase' || action === 'stalk') {
          const chase = action === 'chase', speed = chase ? sp.run : sp.speed * (g.hunter.family === 'wolf' ? 2.3 : 1.7);
          // One quarry for the pack. The lead closes directly; others aim
          // left and right of its course, narrowing as they close.
          const lead = chase ? 1.3 : 0;
          const dx = source.x + source.vx * lead - p.x, dz = source.z + source.vz * lead - p.z, d = Math.hypot(dx, dz);
          const side = k ? (k % 2 ? 1 : -1) * Math.min(d * 0.3, (chase ? 3 : 6) + 1.5 * k) : 0;
          const run = Math.min(d - 1.8, speed * (chase ? 1.5 : 4));
          const to = run > 0.5 && route(ok, p, Math.atan2(dz, dx) + Math.atan2(side, d), run);
          if (to) move(m, p, now, to, speed, action, chase);
          else pause(m, p, now, 2, action, source);
        } else if (action === 'patrol') {
          const to = route(ok, p, Math.atan2(p.z - source.z, p.x - source.x), 20);
          if (to) move(m, p, now, to, sp.speed * 1.5, action);
          else pause(m, p, now, 5, 'guard', source);
        } else {
          const call = action === 'alert' && (sp.id === 'rooster' || sp.id === 'elder-deer');
          pause(m, p, now, 4 + r * 5, call ? 'call' : action, source);
        }
        m.reacting = action;
        change();
        continue;
      }
      // Don't finish a long incidental walk before settling for the
      // night, nor sleep through dawn or a threat.
      const called = sp.id === 'chicken' && now < H.gatherUntil && m.answered !== H.gatherUntil;
      if (busy && (g.active ? !m.bedded && !called : m.bedded || m.reacting)) continue;
      if (called) m.answered = H.gatherUntil;
      m.reacting = false;
      m.bedded = !g.active;
      if (!g.active) { pause(m, p, now, 45 + r * 50, 'sleep'); continue; }
      if (m.activity === 'flee') { pause(m, p, now, 4 + r * 6, 'recover'); continue; }
      const bird = sp.id === 'chicken' || sp.id === 'rooster';
      const leader = H.with ? g.family.lead : g.company || g.companion?.lead || g.lead;
      const gap = Math.hypot(leader.x - p.x, leader.z - p.z);
      const regroup = gap > (bird ? 5 : g.company ? 17 : 21);
      // A call gathers the hens; a distant sentry or lead animal draws
      // followers back. Never make a large herd march in lock-step.
      if (sp.speed && (regroup || (called && gap > 2))) {
        const to = route(ok, p, Math.atan2(leader.z - p.z, leader.x - p.x),
          Math.min(sp.speed * 14, gap - (bird ? 1.6 : 4)));
        if (to) { move(m, p, now, to, sp.speed * 1.35, 'follow'); if (called) change(); continue; }
      }
      if (m.mode !== 'rest' || r < (g.hunter ? 0.29 : 0.45)) {
        const action = pauseActivity(H, p, hour, hash(H.id, now * 23 + k * 557), now);
        const look = action === 'fish' ? H.spot : action === 'guard' ? leader : null;
        pause(m, p, now, action === 'sleep' ? 18 + r * 26 : action === 'call' ? 3.5 : 4 + r * (bird ? 5 : 11), action, look);
        continue;
      }
      const S = H.spot, edge = S && hash(H.id, now * 19 + k * 41) < 0.6;
      let to;
      if (edge) {
        const dx = S.x - p.x, dz = S.z - p.z, d = Math.hypot(dx, dz) - S.r;
        // The waterline isn't a perfect circle. Work back up the bank
        // before turning aside, so a bear can reach the actual shore.
        const a = Math.atan2(dz, dx);
        for (const back of [2, 5, 8]) {
          const len = d - back;
          if (len < 2 || len > 36) break;
          const x = p.x + Math.cos(a) * len, z = p.z + Math.sin(a) * len;
          if (ok(p, x, z)) { to = { x, z }; break; }
        }
        if (!to && d > 4) to = route(ok, p, a, Math.min(36, d - 2));
      }
      if (!to && g.hunter) {
        // A slowly turning circuit around a persistent home range, with
        // packmates aiming at slightly different points along it.
        const a = H.rnd * 6.283 + now / 43 + k * 0.11;
        const x = H.ax + Math.cos(a) * 52, z = H.az + Math.sin(a) * 52;
        to = route(ok, p, Math.atan2(z - p.z, x - p.x), Math.min(26, Math.hypot(x - p.x, z - p.z)));
      }
      for (let tries = 0; tries < 3 && !to; tries++) {
        const width = bird ? 7 : sp.id === 'sheep' || sp.id === 'cow' ? 16 : 32;
        const x = H.ax + (hash(H.id, now * 13 + k * 31 + tries) - 0.5) * width;
        const z = H.az + (hash(H.id, now * 17 + k * 37 + tries) - 0.5) * width;
        if (ok(p, x, z)) to = { x, z };
      }
      if (to && sp.speed > 0) move(m, p, now, to, sp.speed * (0.8 + 0.4 * r), g.hunter ? 'patrol' : 'walk');
      else pause(m, p, now, 6, 'rest');
    }
    // Change feeding patch once per interval, not every tick for a whole
    // lucky 30 s window. Hunters and joined animals keep their own ranges.
    if (!H.nextPatch) H.nextPatch = now + 40 + hash(H.id, 447) * 40;
    if (g.active && !cmd && !g.hunter && !H.with && now >= H.nextPatch) {
      const step = Math.min(16, sp.speed * 15);
      const a = hash(H.id, now * 3) * 6.283, p = { x: H.ax, z: H.az };
      H.nextPatch = now + 40 + hash(H.id, now * 5) * 40;
      if (now - H.fled < 18) return;
      const x = p.x + Math.cos(a) * step, z = p.z + Math.sin(a) * step;
      if (ok(p, x, z)) { H.ax = x; H.az = z; }
    }
  }
  /** The herds within SEND_R of (x, z), for one browser: { wt (s, wildlife clock), herds: [{ id, s (species), m: [[x, z, x1, z1, t0, t1, mode, yaw, col, activity?], …] }] }. */
  view(x, z) {
    const herds = [], r = Math.ceil(SEND_R / REGION), ci = Math.floor(x / REGION), cj = Math.floor(z / REGION);
    for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
      const R = this.regions.get(`${i},${j}`); if (!R) continue;
      for (const H of R.herds) {
        if (Math.hypot(H.ax - x, H.az - z) > SEND_R) continue;
        herds.push(this.herdView(H));
      }
    }
    return { wt: Math.round(this.t * 100) / 100, herds };
  }
}
