// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Ambient groups share seeded ranges and a clock; close-up encounters are local choreography. Shared animals
// follow authoritative plans incl. urgent changes (faunaUp). See docs/features/wildlife.md for species and tiers.
import * as THREE from 'three';
import { S, bus } from '../core/state.js';
import { validateSpecies, activeAt } from '/shared/species.js';
import { CHUNK_M } from '/shared/terrain.js';
import { MODELS, faunaMaterial, builtStride } from './fauna-models.js';
import { standIns } from './warm.js';
import { swimmerStandIns, loadSkinned, skinnedPack, coatsOf, motion, ACT_CLIPS, ACT_SLOT0 } from './fauna-skinned.js';
import { eagleFlight, followPlan, footing, strideMotion } from './fauna-travel.js';
import { MODE, sense, steer } from './fauna-encounters.js';
import { riverSwim, fishingSites, swimFish, forageSite } from './freshwater.js';
import { FishSchool } from './fish-school.js';
import { coastalGlide } from './coastal-glide.js';
import { wetSkin } from './animal-light.js';
import { swimWild, wildSwimmer, trackWild } from './fish-wild.js';
const inlandFish=new FishSchool();
import { animalGesture } from './fauna-expression.js';
import { waterImpulse } from './water-disturbances.js';
import * as FoxPlay from './fox-play.js';
import { contactBatch } from './fauna-contact.js';
import { GU, uploadUsed } from './scene.js';

const RANGE = { low: 260, medium: 420, high: 600 };   // m around the camera's target
const CAP = { firefly: 420, butterfly: 200, songbird: 220, 'reef-fish': 360 };
const HIPS = { deer: .8, cow: .68, sheep: .42, horse: .98, goat: .42, wolf: .8, tiger: .8, bear: .42, boar: .42, moose: .8, fox: .8 };
const STAND = { seagull: 0.31, bird: 0.19 };   // a landed bird's feet (a gull's legs) or belly below its middle, in its own size
const WADER = [.13, -.09, .095], HOPPER = [.328, -.258, .176], CRAB = [.315, -.495, .984];
const AT_GROUND = [0, 0];
let contacts, lastSense = -Infinity, app = null, species = [], packs = new Map(), groups = new Map(), lastPlan = 0, seed = 'world';
// The modelled species load when they are wanted (2026-11-14, the owner: "make the actual world load faster", and the
// travel lag): before, all 30 (50 MB) loaded before the world opened. Now a species' model is fetched in the background
// the first time a group of it is planned near the camera — or a little beyond, so it is usually ready before it is
// seen — a few at a time, nearest first; its groups are drawn (fading in) once it has arrived. If it can't load, its
// built model stands in, as before.
const spById = new Map(), modelState = new Map(), modelQueue = [];   // species id → 'queued' | 'loading' | 'ready' | 'failed'
let modelsActive = 0;
const MODELS_AT_ONCE = 3, PREFETCH = 1.6;   // (models fetched at once; the planning range's multiple a species is fetched within)
const shared = { herds: new Map(), off: null, seen: 0 };   // herds from the server and its wildlife clock's offset
let level = localStorage.getItem('mvw.wildlife') || 'normal';   // Display → Wildlife: off, fewer, normal
bus.on('display', k => { if (k === 'wildlife') { level = localStorage.getItem('mvw.wildlife') || 'normal'; groups.clear(); } });
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const _forward = new THREE.Vector3(1, 0, 0), _qp = new THREE.Quaternion(), _side = new THREE.Vector3(0, 0, 1);
const SWIMMERS = ['reeffish', 'turtle', 'fish', 'otter', 'alligator', 'beaver', 'dolphin', 'shark', 'whale', 'marlin', 'manta', 'jellyfish'];
/** The clip slot of a modelled animal (render/fauna-skinned.js: 0 rest, 1 walk, 2 run) for a pose's mode: a swimmer's
 *  swim is its walk slot (its swimming clip), a glide too. */
const SKIN_MODE = { 0: 0, 1: 1, 2: 2, 4: 1, 5: 1, 6: 1 };
/** A pose's clip slot for a modelled animal: a bird's own fly, glide and swim clips (render/fauna-skinned.js slots 4,
 *  5, 6; tools/animals/bird_animal.py) where it has them, else SKIN_MODE. */
function slotOf(pk, mode) {
  const c = pk.clips;
  if (mode === MODE.fly && c.fly) return 4;
  if (mode === MODE.glide && (c.glide || c.fly)) return c.glide ? 5 : 4;
  if (mode === MODE.swim && c.swim) return 6;
  return SKIN_MODE[mode ?? 0] ?? 0;
}
const GAITS = [1, 3, 2];
const SLOT_CLIP = ['rest', 'walk', 'run', 'trot', 'fly', 'glide', 'swim'];
/** A modelled animal's fore and hind feet along its length ([front x, hind x, half track], model metres at size 1), from its
 *  manifest's feet; null without them. */
function feetSpan(man) {
  if (man.model === 'rooster') return [.18, .025, .106];
  if (man.model === 'chicken') return [.20, .062, .064];
  const f = man.feet; if (!f?.LF || !f?.LH) return null;
  return [(f.LF[1][0] + f.RF[1][0]) / 2, (f.LH[1][0] + f.RH[1][0]) / 2, Math.max(.04, (f.RF[1][2] + f.RH[1][2] - f.LF[1][2] - f.LH[1][2]) / 4)];
}

/** A clip's own speed (m/s at scale sc): one stride a beat. */
const clipSpeed = (c, sc) => (c?.stride && c.frames ? c.stride * sc * c.fps / c.frames : 0);
/** The gait slot for a modelled animal going at speed (m/s, scale sc): walk (1), trot (3: where it has one) or run (2) —
 *  the clip whose own speed is nearest (in proportion). */
function gaitFor(pk, speed, sc) {
  let best = 1, bd = Infinity;
  for (const slot of GAITS) {
    const v = clipSpeed(pk.clips[SLOT_CLIP[slot]], sc); if (!(v > 0)) continue;
    const dd = Math.abs(Math.log(Math.max(0.05, speed) / v)); if (dd < bd) { bd = dd; best = slot; }
  }
  return best;
}
const sstep = (a, b, v) => { const u = Math.min(1, Math.max(0, (v - a) / (b - a))); return u * u * (3 - 2 * u); };
function hash(str, n = 0) {
  let h = 2166136261 ^ n;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

export async function init(a) {
  app = a;
  app.inlandFish=inlandFish;
  if (app.terrain) bus.on('render:prepare', out => {
    const sea = { value: app.terrain.params.seaLevel };
    for (const mat of swimmerStandIns()) {
      standIns(wetSkin(mat, sea), { instanced: true, cast: false }, out);
    }
  });
  const built = new THREE.Group();
  contacts = contactBatch(built);
  seed = S.world?.worldId || 'world';
  const all = [];
  try {
    // (the catalogue's files fetched side by side: one after another, 42 of them, took seconds over a distant network)
    const idx = await (await fetch('/shared/world-config/species/index.json')).json();
    const list = await Promise.all(idx.species.map(id => fetch(`/shared/world-config/species/${id}.json`).then(r => r.json())));
    list.forEach((sp, k) => {
      const why = validateSpecies(sp);
      if (why.length) { console.warn(`[wildlife] ${idx.species[k]}: ${why.join('; ')}`); return; }
      all.push(sp); spById.set(sp.id, sp);
      if (sp.tier === 'ambient') species.push(sp);
    });
  } catch (e) { console.warn('[wildlife] the species catalogue could not load:', e.message); return; }
  // the built models now; a modelled species' (render/fauna-skinned.js) when it is first wanted: ensureModel
  for (const sp of all) if (!sp.asset) addBuilt(sp, built);
  app.stage.scene.add(built);
  // This runs during the loading fade. Warm just the new draws, using the same
  // linear target as the world. Compiling the city for the canvas here built
  // another set of shaders and blocked input on the following frame.
  app.stage.compileForDrawing?.(app.stage.camera, built).catch(() => {});
  app.wildlife = {
    get count() { let n = 0; for (const P of packs.values()) n += P.skinned ? P.skinned.count : P.mesh.count; return n; }, groups, species, shared, plan: () => plan(performance.now()),
    /** The modelled species' models: { id: 'queued' | 'loading' | 'ready' | 'failed' } (absent: not wanted yet). */
    get models() { return Object.fromEntries(modelState); },
  };
  bus.on('frame', update);
  for (const ev of ['terrain', 'roads', 'world', 'ground']) bus.on(ev, () => { GQ.clear(); seaCells.clear(); for (const g of groups.values()) { g.wade = g.loopR = null; for (const m of g.members) { m.route = null; m.ridge = null; } } });   // (the ground changed: reshaped, roads, building pads)
  const take = (m, all) => {
    const now = performance.now() / 1000;
    // Filter sub-tick network jitter; a full clock change (pause, reload) must still take effect now.
    const offset = m.wt - now;
    shared.off = shared.off == null || Math.abs(offset - shared.off) > .3 ? offset : shared.off + .18 * (offset - shared.off); shared.seen = now;
    const keep = new Set();
    for (const h of m.herds || []) {
      const sp = spById.get(h.s); if (!sp) continue;
      keep.add(h.id); ensureModel(sp, 2);
      const was = shared.herds.get(h.id);
      shared.herds.set(h.id, { id: h.id, sp, m: h.m, k: h.k || null, shown: was?.shown, r: h.m.map((_, i) => hash(h.id, i)), st: was?.st || [], pos: was?.pos || [] });
    }
    if (all) for (const id of [...shared.herds.keys()]) if (!keep.has(id)) shared.herds.delete(id);
  };
  bus.on('msg:fauna', m => take(m, true));
  // A sudden change of plan (fox play, chase or alarm): only the groups in the message.
  bus.on('msg:faunaUp', m => take(m, false));
  FoxPlay.init(app, shared);
}

// Only marine swimmers use ocean optics. Preserve freshwater rendering
// and avoid applying the generic underwater filter a second time.
function swimmerMaterial(sp, mat) {
  if (!SWIMMERS.includes(sp.model)) return mat;
  const T = app.terrain;
  if (sp.habitats?.some(h => h === 'sea' || h === 'reef')) return wetSkin(mat, { value: T?.params?.seaLevel ?? 0 });
  return T?.uw ? T.uw(mat) : mat;
}

/** A species drawn from its built model (render/fauna-models.js): one instanced draw. */
function addBuilt(sp, parent = app.stage.scene) {
  const cap = CAP[sp.id] || 160, geo = MODELS[sp.model](sp.id);
  geo.setAttribute('aAnim', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
  const mesh = new THREE.InstancedMesh(geo, swimmerMaterial(sp, faunaMaterial(sp.model)), cap);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
  mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = sp.model === 'deer'; mesh.userData.smallCaster = true; mesh.name = `wildlife-${sp.id}`;
  mesh.matrixAutoUpdate = false;   // (it never moves: its animals are placed by their instance matrices)
  parent.add(mesh);
  const pk = { sp, mesh, cap, anim: geo.attributes.aAnim, colors: sp.colors.map(c => new THREE.Color(c)) };
  packs.set(sp.id, pk);
  return pk;
}
/** A modelled species from its loaded asset: its draws, ready before it is first seen (the shader — one for every
 *  modelled species — and the textures sent to the GPU now, not in the frame it appears). */
function addSkinned(sp, A) {
  const cap = CAP[sp.id] || 160;
  const pk = { sp, cap, n: 0, skinned: skinnedPack(A, cap, app.stage.scene, `wildlife-${sp.id}`, coatsOf(sp, A)), clips: A.man.clips, span: feetSpan(A.man) };
  swimmerMaterial(sp, pk.skinned.meshes[0].material); // all LODs share this material
  const r = app.stage.renderer;
  try { for (const t of [A.color, A.mask, A.bones]) r.initTexture?.(t); } catch { /* sent with its first draw instead */ }
  app.stage.compileForDrawing?.(app.stage.camera, pk.skinned.meshes[0]).catch(() => {});
  packs.set(sp.id, pk);
  return pk;
}
/** Ask for a modelled species' model (priority: 2 its animals are here, 1 they are planned near, 0 a little beyond). */
function ensureModel(sp, pri) {
  if (!sp?.asset || packs.has(sp.id) || level === 'off') return;
  const st = modelState.get(sp.id);
  if (st === 'queued') { const q = modelQueue.find(x => x.sp === sp); if (q && pri > q.pri) q.pri = pri; return; }
  if (st) return;   // (loading, or failed: its built model stands in)
  modelState.set(sp.id, 'queued'); modelQueue.push({ sp, pri });
  pumpModels();
}
// Stage the large, private animal maps with the same bounded row copies
// as character maps. Never partially publish a model or mutate a fishing
// game's shared texture. One band across all species per animation frame.
const bands = [];
function nextBand() {
  const job = bands.shift();
  job();
  if (bands.length) requestAnimationFrame(nextBand);
}
async function stageMaps(asset) {
  const chars = app.agents?.chars;
  if (!chars?.mapBands || typeof requestAnimationFrame !== 'function') return;
  for (const t of [asset.color, asset.mask]) {
    const copy = chars.mapBands(t, false);
    if (!copy) continue;
    await new Promise(resolve => {
      const step = () => {
        try {
          if (!copy()) { bands.push(step); return; }
        } catch { t.needsUpdate = true; } // initTexture will retry the original
        resolve();
      };
      if (!bands.length) requestAnimationFrame(nextBand);
      bands.push(step);
    });
  }
}
function pumpModels() {
  while (modelsActive < MODELS_AT_ONCE && modelQueue.length) {
    modelQueue.sort((a, b) => b.pri - a.pri);
    const { sp } = modelQueue.shift();
    modelState.set(sp.id, 'loading'); modelsActive++;
    // Share the fishing game's asset promise, textures and animation data.
    const asset = sp.fish ? import('./fish-models.js').then(m => m.fishAsset(sp.fish)) : loadSkinned(sp.asset);
    asset.then(async A => {
      if (A && !sp.fish) await stageMaps(A);
      if (A) { addSkinned(sp, A); modelState.set(sp.id, 'ready'); } else { if (!sp.fish) addBuilt(sp); modelState.set(sp.id, 'failed'); }
    }).catch(() => { if (!sp.fish && !packs.has(sp.id)) addBuilt(sp); modelState.set(sp.id, 'failed'); })
      .finally(() => { modelsActive--; pumpModels(); });
  }
}

// ------------------------------------------------------------------ where groups live
/** The groups that belong around the camera now: from loaded tiles' habitats and nearby lakes. */
function plan(now) {
  const T = app.terrain; if (!T) return;
  const ct = app.cam.target, R = RANGE[app.stage.q.name] || 420, R2 = R * PREFETCH, hour = S.hour, kind = app.weather?.now?.kind || 'clear';
  const want = new Map();
  // near: within the planning range (its groups are wanted now); else within PREFETCH of it, where only its model is
  // asked for (a group there would be wanted soon)
  const consider = (key, sp, anchors, areaKm2, near = true) => {
    // (a species of deep water keeps to anchors with that much sea over them: whales, marlin)
    if (sp.depth) { const sea = T.params?.seaLevel ?? 0; anchors = anchors.filter(a => sea - a.y >= sp.depth[0] && sea - a.y <= sp.depth[1]); }
    // (a species of the heights keeps to anchors that high above the sea: eagles over the mountains; one of the
    // lowlands below its top: parrots in the warm forests near the coast)
    if (sp.altitude) { const sea = T.params?.seaLevel ?? 0; anchors = anchors.filter(a => a.y - sea >= sp.altitude[0] && a.y - sea <= sp.altitude[1]); }
    if (!anchors.length) return;
    const exp = sp.perKm2 * areaKm2, n = Math.floor(exp) + (hash(key, 1) < exp % 1 ? 1 : 0);
    if (n > 0) ensureModel(sp, near ? 1 : 0);
    if (!near) return;
    for (let k = 0; k < Math.min(n, level === 'fewer' ? 1 : 3); k++) {
      const a = anchors[Math.floor(hash(key, 10 + k) * anchors.length)];
      want.set(`${key}:${k}`, { sp, a, key: `${key}:${k}` });
    }
  };
  for (const t of T.tiles.values()) {
    if (!t.hab || t.stale || t.level !== 0 || !T.shown.has(t.key)) continue;
    const cx = t.x0 + t.S / 2, cz = t.z0 + t.S / 2, dt = Math.hypot(cx - ct.x, cz - ct.z);
    if (dt > R2) continue;
    for (const sp of species) {
      if (!activeAt(sp, hour) || !sp.weather.includes(kind) || sp.habitats.includes('lake') || sp.habitats.includes('river')) continue;
      const pts = []; let frac = 0;
      for (const h of sp.habitats) { const L = t.hab[h]; if (!L) continue; frac += L.length / 3; for (let i = 0; i < L.length; i += 3) pts.push({ x: L[i], y: L[i + 1], z: L[i + 2] }); }
      consider(`${seed}:${t.key}:${sp.id}`, sp, pts, (t.S * t.S / 1e6) * Math.min(1, frac / 24), dt <= R);
    }
  }
  // the open sea (2026-11-12, the owner: "I can't spot the sharks"): the terrain hides its tiles of deep water (the sea
  // is drawn over them), so they had no habitats and the sea's animals lived only along the coast; here the sea round
  // the camera cell by cell (the level-0 tiles' grid, so a group keeps its key once its tile has habitats), its anchors
  // where the water is 7-60 m deep, as the tiles' own 'sea' (render/terrain.worker.js)
  const seaSp = species.filter(sp => sp.habitats.includes('sea') && activeAt(sp, hour) && sp.weather.includes(kind));
  if (seaSp.length) {
    const C = CHUNK_M, n = Math.ceil(R / C), ci = Math.floor(ct.x / C), cj = Math.floor(ct.z / C);
    for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) {
      if (Math.hypot((i + 0.5) * C - ct.x, (j + 0.5) * C - ct.z) > R) continue;
      const tk = `0:${i}:${j}`, t = T.tiles.get(tk);
      if (t?.hab && T.shown.has(tk)) continue;   // (its tile has its habitats: above)
      const pts = seaCell(i, j); if (!pts.length) continue;
      for (const sp of seaSp) consider(`${seed}:${tk}:${sp.id}`, sp, pts, (C * C / 1e6) * pts.length / 25);
    }
  }
  for (const L of T.lakes || []) {
    if (L.userData.frozen || L.userData.lake?.pool) continue;   // (a frozen tarn, a waterfall's churning pool: no ducks)
    const r = L.userData.r || L.geometry.parameters?.radius || 60, lx = L.position.x, lz = L.position.z;
    const dl = Math.hypot(lx - ct.x, lz - ct.z);
    if (dl > R2 + r) continue;
    for (const sp of species) {
      if (!sp.habitats.includes('lake') || !activeAt(sp, hour) || !sp.weather.includes(kind)) continue;
      const anchors = []; for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; anchors.push({ x: lx + Math.cos(a) * r * 0.62, y: L.position.y, z: lz + Math.sin(a) * r * 0.62, lake: { x: lx, z: lz, r: r * 0.8, y: L.position.y } }); }
      consider(`${seed}:lake${Math.round(lx)},${Math.round(lz)}:${sp.id}`, sp, anchors, Math.PI * r * r / 1e6, dl <= R + r);
    }
  }
  // rivers (otters, beavers): their slow, wide stretches (every RIVER_STRETCH m of course, no rapids or falls), each a
  // place a group swims up and down
  const I = T.ground?.island, rsp = species.filter(sp => sp.habitats.includes('river') && activeAt(sp, hour) && sp.weather.includes(kind));
  if (I?.rivers && rsp.length) for (const Rv of I.rivers) for (const st of riverStretches(Rv)) {
    const ds = Math.hypot(st.x - ct.x, st.z - ct.z);
    if (ds > R2 + RIVER_STRETCH) continue;
    for (const sp of rsp) consider(`${seed}:${Rv.id}:${st.j}:${sp.id}`, sp, [st], RIVER_STRETCH * st.w / 1e6, ds <= R + RIVER_STRETCH);
  }
  for (const site of fishingSites(I, app.stage.camera.position, app.stage.q.name, level, seed, hash)) {
    ensureModel(site.sp, 2);
    want.set(site.key, site);
    const food=forageSite(site,hash);
    if(food){ensureModel(food.sp,2);want.set(food.key,food);}
  }
  // keep the groups still wanted, start new ones, let the others fade out
  for (const [k, g] of groups) if (!want.has(k)) g.leaving ??= now - 1500 * (1 - (g.fade ?? 1));
  for (const [k, w] of want) {
    const g = groups.get(k);
    // The same species can keep its tile key after a pond or woodland stroke, but not
    // necessarily its old anchor. Reset only displaced groups, not the entire population.
    if (g && g.sp.id === w.sp.id && g.a.x === w.a.x && g.a.y === w.a.y && g.a.z === w.a.z) {
      if (g.leaving != null && g.shown != null) g.shown = now - Math.max(0, g.fade || 0) * 1500;
      g.leaving = null; g.a = w.a; continue;
    }
    const sp = w.sp, n = sp.group[0] + Math.floor(hash(k, 3) * (sp.group[1] - sp.group[0] + 1));
    groups.set(k, { sp, a: w.a, key: k, born: now, shown: null, leaving: null, sk: !!packs.get(sp.id)?.skinned, members: Array.from({ length: n }, (_, i) => ({ r: [hash(k, 100 + i), hash(k, 200 + i), hash(k, 300 + i), hash(k, 400 + i)], col: Math.floor(hash(k, 500 + i) * sp.colors.length), x: w.a.x, y: w.a.y, z: w.a.z, yaw: 0 })) });
  }
}

/** A cell of the open sea (CHUNK_M square at i, j): its points (of a jittered 5 x 5 grid) with 7-60 m of water over them,
 *  { x, y (the floor), z } — worked out once (until the ground changes). */
const seaCells = new Map();
function seaCell(i, j) {
  const k = `${i}:${j}`; let out = seaCells.get(k); if (out) return out;
  const C = CHUNK_M, sea = app.terrain?.params.seaLevel ?? 0; out = [];
  for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) {
    const x = (i + (a + 0.2 + 0.6 * hash(k, a * 5 + b)) / 5) * C, z = (j + (b + 0.2 + 0.6 * hash(k, 50 + a * 5 + b)) / 5) * C, y = ground(x, z), dep = sea - y;
    if (dep > 7 && dep < 60) out.push({ x, y, z });
  }
  if (seaCells.size > 6000) seaCells.delete(seaCells.keys().next().value);
  seaCells.set(k, out);
  return out;
}

const RIVER_STRETCH = 120;   // m of a river's course: one place for a group of its swimmers
const stretchCache = new WeakMap();
/** A river's slow, wide stretches: [{ j, x, y, z (middle), w (width), s0, s1, pts (its course points, with s) }]. */
function riverStretches(Rv) {
  let out = stretchCache.get(Rv); if (out) return out;
  out = []; const P = Rv.pts, by = new Map();
  for (const q of P) { const j = Math.floor(q.s / RIVER_STRETCH); (by.get(j) || by.set(j, []).get(j)).push(q); }
  for (const [j, Q] of by) {
    if (Q.length < 2) continue;
    const a = Q[0], b = Q.at(-1), len = b.s - a.s; if (len < RIVER_STRETCH * 0.6) continue;
    let steep = false; for (let k = 1; k < Q.length; k++) if ((Q[k - 1].y - Q[k].y) / Math.max(1, Q[k].s - Q[k - 1].s) > 0.025) steep = true;
    const w = Math.min(...Q.map(q => q.w)); if (steep || w < 5) continue;
    const m = Q[Math.floor(Q.length / 2)];
    out.push({ j, x: m.x, y: m.y, z: m.z, w, s0: a.s + 6, s1: b.s - 6, pts: Q, river: true, riverId: Rv.id });
  }
  stretchCache.set(Rv, out);
  return out;
}
// ------------------------------------------------------------------ the shallows (wading birds)
/** Water 10-45 cm deep at (x, z) (the sea over its floor). */
function wadeable(x, z) {
  const sea = app.terrain?.params.seaLevel ?? 0, d = sea - ground(x, z);
  return d > 0.1 && d < 0.45 && !(app.terrain?.ground?.island?.inTown?.(x, z));
}
/** The middle of the shallows nearest a point on a beach: rings out from it to 120 m, the first wadeable spot with
 *  wadeable water round it (so the flock has room); null if none. */
function shallowsNear(x, z, key) {
  for (let r = 4; r <= 120; r += 4) for (let k = 0; k < 16; k++) {
    const a = (k + hash(key, 3)) / 16 * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    if (!wadeable(px, pz)) continue;
    let ok = 0; for (let j = 0; j < 6; j++) if (wadeable(px + Math.cos(j * 1.047) * 5, pz + Math.sin(j * 1.047) * 5)) ok++;
    if (ok >= 3) return { x: px, z: pz };
  }
  return null;
}

// ------------------------------------------------------------------ how they move
// The ground under the animals: worked out at the point (a road's drawn top there, else the island's height) and kept on
// a 25 cm grid. heightAt fills a 122 m chunk of 2601 heights round any point it hasn't seen — flying over the island,
// the animals coming into view built a dozen chunks a second: frames of 100-300 ms on a phone (2026-10-14).
// Keep a FIFO cursor: restarting iteration on every miss scans the
// deleted prefix of a full Map again for each new hoof or wing sample.
const GQ = new Map(), GQ_MAX = 8000, groundKeys = new Float64Array(GQ_MAX);
let oldest = 0;
let gqAt = 0;
function ground(x, z) {
  const T = app.terrain; if (!T) return 0;
  const k = Math.round(x * 4) * 4194304 + Math.round(z * 4);
  let y = GQ.get(k);
  if (y === undefined) {
    x = Math.round(x * 4) / 4; z = Math.round(z * 4) / 4;
    y = T.ground?.island.roads?.top(x, z) ?? T.pointHeight(x, z);
    if (!GQ.size) oldest = 0;
    if (GQ.size === GQ_MAX) GQ.delete(groundKeys[oldest]);
    groundKeys[oldest] = k;
    oldest = (oldest + 1) % GQ_MAX;
    GQ.set(k, y);
  }
  return y;
}
// Use the same four cached corners across neighbours; snapping to a single cached sample made a
// slow walker climb stairs and caused a visible jolt each time the cache was evicted.
function surface(x, z) {
  const a = Math.floor(x * 4) / 4, b = Math.floor(z * 4) / 4, u = (x - a) * 4, v = (z - b) * 4;
  return (ground(a, b) * (1 - u) + ground(a + .25, b) * u) * (1 - v) +
    (ground(a, b + .25) * (1 - u) + ground(a + .25, b + .25) * u) * v;
}
const wet = (x, z) => app.terrain.isWater(x, z);
const TAU = Math.PI * 2;
// One smooth bout with room either side for a neutral pose; the repeat doesn't kink.
function bout(t, period, phase, width) {
  const f = (t / period + phase) % 1;
  return f >= width ? 0 : Math.sin(Math.PI * f / width) ** 2;
}

// A resting animal chooses a new feeding spot just once per leg. Keep a dry / wadeable route, not
// a per-frame snap back to the group centre whenever the direct line would run across the bank.
function forage(g, m, i, t, c) {
  const r = m.r, wade = g.sp.behaviour === 'wade', crab = g.sp.id === 'crab';
  const per = wade ? 16 + r[1] * 8 : crab ? 4 + r[1] * 3 : 9 + r[1] * 7;
  const u = t / per + r[0], k = Math.floor(u);
  if (m.route?.k !== k) {
    const radius = wade ? 7 : crab ? 5 : 9;
    const valid = wade ? wadeable : (x, z) => !wet(x, z);
    let p = m.route?.k === k - 1 ? m.route.q : c;
    if (!valid(p.x, p.z)) p = c;
    const spot = n => ({ x: c.x + radius * (hash(g.key, i * 373 + n) * 2 - 1),
      z: c.z + radius * (hash(g.key, 1729 + i * 373 + n) * 2 - 1) });
    if (p === c) for (let j = 0; j < 8; j++) {
      const test = spot(k * 17 - 1 - j);
      if (valid(test.x, test.z)) { p = test; break; }
    }
    let q = p;
    for (let j = 0; j < 8; j++) {
      const dest = spot(k * 17 + j);
      const step = Math.max(1, Math.hypot(dest.x - p.x, dest.z - p.z) / (wade ? 2.7 : crab ? 2.1 : 4.5));
      const x = p.x + (dest.x - p.x) / step, z = p.z + (dest.z - p.z) / step;
      if (valid(x, z) && valid((x + p.x) / 2, (z + p.z) / 2) &&
          valid(.75 * x + .25 * p.x, .75 * z + .25 * p.z) && valid(.25 * x + .75 * p.x, .25 * z + .75 * p.z)) { q = { x, z }; break; }
    }
    const speed = g.sp.speed * (.88 + r[2] * .28);
    m.route = { k, p, q, duration: Math.hypot(q.x - p.x, q.z - p.z) / speed };
  }
  const { p, q, duration } = m.route, ramp = Math.min(.14, duration / 3);
  const time = (u - k) * per - .35; // turn first, then ease into and out of each leg
  const left = duration + ramp - time;
  const f = !duration || left <= 0 ? 1 : time < 0 ? 0 : time < ramp ? time ** 2 / (2 * ramp * duration) :
    left < ramp ? 1 - left ** 2 / (2 * ramp * duration) : (time - ramp / 2) / duration;
  const walking = f > 0 && f < 1, feeding = bout(t, 6 + r[2] * 3, r[3], .66);
  m.x = p.x + (q.x - p.x) * f; m.z = p.z + (q.z - p.z) * f; m.y = ground(m.x, m.z);
  m.yaw = Math.atan2(p.z - q.z, q.x - p.x) + (crab ? Math.PI / 2 : 0);
  m.mode = walking ? (wade ? MODE.walk : crab ? MODE.run : MODE.hop) : MODE.rest;
  m.rate = walking ? (crab ? 3.5 : wade ? 1 : 2 + r[1]) : .8;
  m.action = walking ? (crab ? 'scuttle' : wade ? 'wade' : 'hop') : feeding > .14 ? (wade ? 'feed' : crab ? 'sift' : 'graze') : 'alert';
  // Once planted, only the head and ears scan. Do not rotate the feet around the body.
}

// A floating body stays at the waterline. Only the feeding end of a duck tips under; a swimming
// mammal can dip and dive without rolling onto its side. There is no clip/visibility reset at the end of a stroke.
function paddle(g, m, t) {
  const id = g.sp.id, r = m.r, w = t * (1.8 + r[2]) + r[1] * TAU;
  const feed = bout(t, 12 + r[2] * 10, r[0], .22), groom = bout(t, 22 + 9 * r[0], r[3], .18);
  m.surface = m.y; m.mode = MODE.swim; m.rate = 1; m.action = 'swim';
  m.roll = Math.sin(w) * .038; m.pitch = Math.cos(w * .71) * .026;
  m.y += .012 * Math.sin(w * 1.4);
  m.vigor = .9 + .14 * Math.sin(w * .35);
  if (id === 'duck' || id === 'swan') {
    const dabble = id === 'duck';
    m.pitch -= feed * (dabble ? .66 : .16);
    m.y -= feed * (dabble ? .025 : .045);
    m.roll += groom * .115 * Math.sin(w * 1.25);
    m.vigor *= 1 - feed * .43;
    if (feed > .03) m.action = dabble ? 'dabble' : 'feed';
    else if (groom > .05) m.action = 'groom';
    else if (!dabble && g.members.length > 1) m.action = 'follow';
  } else {
    const period = id === 'alligator' ? 26 : id === 'beaver' ? 21 : 14;
    const f = (t / (period + r[1] * 7) + r[0]) % 1;
    const sink = f < .32 ? Math.sin(f / .32 * Math.PI) ** 2 : 0;
    m.y -= sink * (id === 'alligator' ? .29 : id === 'beaver' ? .56 : .79);
    if (f < .32 && id !== 'alligator') m.pitch -= Math.sin(f / .32 * TAU) * .31;
    if (sink > .08) m.action = 'dive';
    else if (id === 'alligator') { m.action = 'patrol'; m.roll *= .2; m.pitch *= .25; }
  }
}

function deepLoop(g, radius, minDepth, margin = 0) {
  if (g.loopR != null) return g.loopR;
  const sea = app.terrain?.params.seaLevel ?? 0;
  for (const f of [1, .72, .5, .32, .2, .12]) {
    let safe = true;
    for (let j = 0; j < 20; j++) {
      const phase = j * TAU / 20;
      const x = g.a.x + Math.cos(phase) * (radius * f + margin);
      const z = g.a.z + Math.sin(phase) * (radius * f * .75 + margin);
      if (sea - ground(x, z) < minDepth) { safe = false; break; }
    }
    if (safe) return g.loopR = radius * f;
  }
  return g.loopR = radius * .12;
}

/** One member's pose at time t (s on the shared clock): sets m.x, m.y, m.z, m.yaw, m.mode, m.rate. */
function pose(g, m, i, t, dt, now) {
  const sp = g.sp, a = g.a, r = m.r, H = sp.height || AT_GROUND;
  switch (sp.behaviour) {
    case 'flock': {
      // A complete flight path returns to its own landing spot at zero height and velocity.
      const per = 69 + hash(g.key, 7) * 34, f = (t / per + hash(g.key, 8) + r[2] * .023) % 1;
      const u = Math.min(1, f / .74), air = sstep(0, .12, Math.min(u, 1 - u));
      const ang = u * TAU, R = per * sp.speed * .063;
      const x = a.x + (r[1] - .5) * 10, z = a.z + (r[3] - .5) * 10;
      const wave = Math.sin(t * 1.3 + r[0] * TAU);
      m.x = x + (Math.sin(ang * 2) * R + wave * 1.2) * air;
      m.z = z + (Math.sin(ang * 3) * R * .61 + Math.cos(t * 1.1 + r[2] * TAU)) * air;
      const foot = (g.sk ? 0 : (STAND[sp.model] ?? .02) * sp.size * (.85 + .3 * r[3]));
      m.y = surface(m.x, m.z) + foot + air * (H[0] + (H[1] - H[0]) * (.5 + .5 * Math.sin(t * .3 + r[0])));
      m.yaw = air > 0 ? Math.atan2(-.915 * Math.cos(ang * 3), Math.cos(ang * 2)) : r[0] * TAU;
      m.mode = air < .002 ? MODE.rest : air > .95 && Math.sin(t * .7 + r[1] * TAU) > (sp.id === 'gull-beach' ? -.1 : .65) ? MODE.glide : MODE.fly;
      m.roll = air * Math.sin(ang * 3 + r[1]) * .31;
      m.rate = sp.id === 'songbird' ? 6 + r[2] * 2 : 2.6 + r[2];
      m.action = m.mode ? (m.mode === MODE.glide ? 'glide' : 'flap') :
        bout(t, 4 + r[0] * 3, r[1], .6) > .22 ? (sp.id === 'parrot' ? 'groom' : 'peck') : 'alert';
      return;
    }
    case 'circle': case 'soar': {
      m.action = sp.id === 'owl' ? 'quarter' : sp.id === 'gull' ? 'circle' : 'soar';
      const R = sp.id === 'owl' ? 24 + r[0] * 21 : sp.id === 'gull' ? 30 + r[0] * 40 : 90 + r[0] * 70, w = sp.speed / R * (r[1] > 0.5 ? 1 : -1), ang = t * w + r[2] * 6.28;
      m.x = a.x + Math.cos(ang) * R; m.z = a.z + Math.sin(ang) * R;
      if (sp.id === 'eagle') eagleFlight(m, a, R, H, sp.speed, t, ground, app.terrain?.params.seaLevel ?? 0);
      else m.y = Math.max(ground(m.x, m.z), app.terrain?.params.seaLevel ?? 0) + H[0] + (H[1] - H[0]) * (0.5 + 0.5 * Math.sin(t * 0.13 + r[3] * 6));
      m.yaw = Math.atan2(-(Math.cos(ang) * w), -Math.sin(ang) * w);
      m.mode = Math.sin(t * 0.4 + r[0] * 9) > (sp.behaviour === 'soar' ? 0.85 : 0.5) ? MODE.fly : MODE.glide; m.rate = sp.behaviour === 'soar' ? 1.4 : 2.2;
      m.roll = (w > 0 ? 1 : -1) * Math.min(0.45, Math.atan(sp.speed * Math.abs(w) / 9.8) + 0.12);   // (banked into the turn)
      return;
    }
    case 'freshwater': {
      swimFish(g, m, i, t, dt, now, app.terrain, hash);
      m.mode = MODE.swim;
      return;
    }
    case 'swim': {
      if (a.river) {
        const action = riverSwim(g, m, i, t, dt, now, hash);
        paddle(g, m, t);
        if (action) { m.action = action; m.vigor = 1.65; }
        return;
      }
      // round the lake; the circle widens and narrows slowly — never faster than a part of the swim itself (on a big
      // lake it outran it, and they slid sideways: 2026-10-03) — facing the way they really move
      // (at their own speed along the circle: 2026-10-03 "lake animals need to move a bit faster" — they went at a
      // third of it)
      const L = a.lake, w = sp.speed / Math.max(4, L.r * .55);
      const spacing = (sp.id === 'swan' ? 2.1 : 1.12) / Math.max(2, L.r * .42);
      const ang = t * w + hash(g.key, 5) * TAU - i * spacing + .26 * spacing * Math.sin(.23 * t + r[2] * TAU);
      const wr = Math.min(0.02, 0.15 * sp.speed / (0.35 * Math.max(10, L.r))), pr = t * wr + hash(g.key, 6) * 6;
      const rr = L.r * (.55 + .26 * Math.sin(pr)) + (r[0] - .5) * Math.min(3, L.r * .31), vr = L.r * .26 * Math.cos(pr) * wr;
      m.x = L.x + Math.cos(ang) * rr; m.z = L.z + Math.sin(ang) * rr; m.y = L.y;
      const vx = vr * Math.cos(ang) - rr * w * Math.sin(ang), vz = vr * Math.sin(ang) + rr * w * Math.cos(ang);
      m.yaw = Math.atan2(-vz, vx); paddle(g, m, t); return;
    }
    case 'flutter': {
      const sip = bout(t, 11 + r[0] * 5, r[3], .33);
      m.action = sip > .63 ? 'nectar' : 'flutter';
      m.x = a.x + Math.sin(t * 0.31 + r[0] * 20) * 6 + Math.sin(t * 1.3 + r[1] * 9) * 1.5;
      m.z = a.z + Math.cos(t * 0.27 + r[2] * 20) * 6 + Math.sin(t * 1.1 + r[3] * 9) * 1.5;
      m.y = ground(m.x, m.z) + H[0] + (H[1] - H[0]) * (0.5 + 0.5 * Math.sin(t * 0.9 + r[0] * 7));
      m.y += (ground(m.x, m.z) + .25 - m.y) * sip;
      m.yaw = t * .8 + r[1] * TAU; m.mode = MODE.fly; m.rate = (7 + r[2] * 3) * (1 - .9 * sip);
      m.roll = .32 * Math.sin(t * 3 + r[0]) * (1 - sip); return;
    }
    case 'glow': {
      m.x = a.x + Math.sin(t * 0.11 + r[0] * 20) * 9; m.z = a.z + Math.cos(t * 0.09 + r[1] * 20) * 9;
      m.y = ground(m.x, m.z) + H[0] + (H[1] - H[0]) * (0.5 + 0.5 * Math.sin(t * 0.3 + r[2] * 7)); m.yaw = 0; m.mode = MODE.glow;
      const answer = bout(t, 6 + hash(g.key, 11) * 3, hash(g.key, 8) + .08 * r[0], .36);
      m.action = answer > .4 ? 'signal' : 'drift'; m.rate = .8 + r[3]; m.signal = answer; return;
    }
    case 'graze': case 'scuttle': return forage(g, m, i, t, a);
    case 'school': {
      m.action = 'school';
      m.roll = .15 * Math.sin(t * 1.25 + r[1] * TAU);
      // a school weaving over its patch of reef, between the sea floor and the surface (2026-10-03: marine life)
      const sea = app.terrain?.params.seaLevel ?? 0, w = sp.speed / 9, R = 7 + hash(g.key, 9) * 9, ang = t * w + hash(g.key, 5) * 6.28;
      const cx = a.x + Math.cos(ang) * R, cz = a.z + Math.sin(ang * 1.3) * R * 0.7;
      m.x = cx + Math.sin(t * 0.7 + r[0] * 6.28) * 1.1 + (r[1] - 0.5) * 2.6; m.z = cz + Math.cos(t * 0.6 + r[2] * 6.28) * 1.1 + (r[3] - 0.5) * 2.6;
      const floor = ground(m.x, m.z), top = sea - 0.3;
      if (top - floor < 0.5) { m.hide = true; return; }   // too shallow just there
      m.y = floor + 0.25 + (top - floor - 0.25) * (0.25 + 0.45 * r[2]) + Math.sin(t * 0.9 + r[0] * 9) * 0.12;
      const vx = -Math.sin(ang) * w * R, vz = Math.cos(ang * 1.3) * 1.3 * w * R * 0.7;
      m.yaw = Math.atan2(-vz, vx) + Math.sin(t * 1.3 + r[1] * 6) * 0.15; m.mode = MODE.swim; m.rate = 2.5 + r[1]; return;
    }
    case 'cruise': {
      // a slow glide on a wide loop near the sea floor, the front flippers stroking
      const sea = app.terrain?.params.seaLevel ?? 0, R = 14 + r[0] * 12, w = sp.speed / R * (r[1] > 0.5 ? 1 : -1), ang = t * w + r[2] * 6.28;
      m.x = a.x + Math.cos(ang) * R; m.z = a.z + Math.sin(ang) * R * 0.8;
      const floor = ground(m.x, m.z), top = sea - 0.4;
      if (top - floor < 0.6) { m.hide = true; return; }
      const low = floor + 0.35 + (top - floor - 0.35) * (0.2 + 0.25 * (0.5 + 0.5 * Math.sin(t * 0.05 + r[3] * 6)));
      // (a turtle comes up to breathe every minute or so: rising, a few breaths with its shell awash, then down again —
      // 2026-11-12, the owner: sea turtles were hard to see, gliding near the floor)
      const per = sp.breathe ? 45 + r[3] * 30 : 0, u = per ? ((t + r[0] * per) % per) / per : 1;
      const up = u < 0.06 ? sstep(0, 0.06, u) : u < 0.16 ? 1 : u < 0.24 ? 1 - sstep(0.16, 0.24, u) : 0;
      m.y = low + (sea - 0.12 * sp.size - low) * up;
      const bite = (1 - up) * bout(t, 16 + r[0] * 6, r[1], .35);
      m.y += (floor + .34 - m.y) * bite;
      m.action = up > .5 ? 'breathe' : bite > .35 ? 'forage' : 'cruise'; m.vigor = 1 - bite * .47;
      m.pitch = u < 0.06 ? 0.35 * Math.sin(u / 0.06 * Math.PI) : u >= 0.16 && u < 0.24 ? -0.3 * Math.sin((u - 0.16) / 0.08 * Math.PI) : 0;
      m.yaw = Math.atan2(-(Math.cos(ang) * 0.8 * w), -Math.sin(ang) * w); m.pitch -= .19 * bite; m.mode = MODE.glide; m.rate = up > 0.9 ? 0.8 : 1.6; return;   // (glide: the flippers stroke gently)
    }
    case 'pod': {
      // dolphins (2026-10-04): a pod on a long loop offshore, one behind and beside another, each breaking the
      // surface in a low arc every few seconds and, now and then, leaping clear; never over water shallower than 4 m
      const sea = app.terrain?.params.seaLevel ?? 0, R = deepLoop(g, 70 + hash(g.key, 9) * 60, 4, 3.6), w = sp.speed / R * (hash(g.key, 8) > 0.5 ? 1 : -1);
      const a2 = t * w + hash(g.key, 5) * 6.28 - i * 3.4 * (0.6 + r[0] * 0.6) / R * Math.sign(w), off = (r[1] - 0.5) * 7;
      const cx = a.x + Math.cos(a2) * (R + off), cz = a.z + Math.sin(a2) * (R + off) * 0.75;
      if (sea - ground(cx, cz) < 4) { m.hide = true; return; }
      const per = 5 + r[2] * 3, ph = (t + r[3] * per) / per, u = ph % 1, leap = hash(g.key, Math.floor(ph) * 7 + i) < 0.18;
      const arc = u < .3 ? u / .3 : (u - .3) / .7;
      const amp = u < .3 ? leap ? 2.3 : .76 : -1.38;
      m.x = cx; m.z = cz; m.y = sea - .58 + Math.sin(Math.PI * arc) ** 2 * amp;
      m.pitch = Math.sin(TAU * arc) * (u < .3 ? leap ? .96 : .43 : -.27);
      m.roll = (leap && u < .3 ? .51 : .12) * Math.sin(Math.PI * arc) ** 2;
      m.action = u < .3 ? leap ? 'breach' : 'breathe' : 'pod';
      m.yaw = Math.atan2(-(Math.cos(a2) * w * (R + off) * 0.75), -Math.sin(a2) * w * (R + off)); m.mode = MODE.swim; m.rate = 1.2 + r[0] * 0.4; return;
    }
    case 'patrol': {
      // sharks (2026-11-12, the product owner: "sharks in open sea"): one alone on a wide, slow loop offshore, a few metres down,
      // now and then rising till its fin cuts the surface; never over water shallower than its depth and 2 m
      // (its loop drawn in to stay over water deep enough all the way round — a reef shark's near the shore — instead of
      // vanishing wherever it crossed the shallows: 2026-11-12, the owner: "I can't spot the sharks")
      const sea = app.terrain?.params.seaLevel ?? 0, [d0, d1] = sp.swimDepth || [0.45, 3.25];
      const R = g.loopR ??= (() => {
        const R0 = 45 + hash(g.key, 9) * 50, deepAll = R => { for (let k = 0; k < 12; k++) { const q = k / 12 * 6.283; if (sea - ground(a.x + Math.cos(q) * R, a.z + Math.sin(q) * R * 0.7) < d1 + 2) return false; } return true; };
        for (const f of [1, 0.7, 0.5, 0.35, 0.25]) if (deepAll(R0 * f)) return R0 * f;
        return R0 * 0.25;
      })();
      const w = sp.speed / R * (hash(g.key, 8) > 0.5 ? 1 : -1);
      const ang = t * w + hash(g.key, 5) * 6.28 - i * .22, cx = a.x + Math.cos(ang) * R, cz = a.z + Math.sin(ang) * R * 0.7;
      const depth = d0 + (d1 - d0) * (0.5 + 0.5 * Math.sin(t * 0.045 + r[2] * 6.28)) ** 2;   // (a shark at 0.45 m: its fin is out)
      if (sea - ground(cx, cz) < depth + 2) { m.hide = true; return; }
      m.x = cx; m.z = cz; m.y = sea - depth;
      m.yaw = Math.atan2(-(Math.cos(ang) * w * R * 0.7), -Math.sin(ang) * w * R); m.mode = MODE.swim; m.rate = 0.6;
      m.action = 'patrol'; m.roll = Math.sin(t * .41 + r[2] * 7) * .12;
      if (sp.id === 'manta') {
        const filter = bout(t, 24 + r[0] * 6, r[1], .47);
        m.roll += .58 * filter; m.pitch += .19 * filter; m.vigor = 1 - .33 * filter;
        if (filter > .3) m.action = 'filter';
      }
      if (sp.leaps) {
        // now and then (a few seconds in a minute or so) it rises and leaps clear in an arc, nose up then down
        const per = 50 + r[3] * 40, u = ((t + r[1] * per) % per) / per, L = 0.07;
        if (u < L) { const v = u / L; m.action = 'breach'; m.y += Math.sin(v * Math.PI) ** 2 * (depth + 1.25 + r[0]); m.pitch = Math.sin(v * TAU) * .9; }
      }
      return;
    }
    case 'roam': {
      // whales (2026-11-12): a long slow loop over deep water; up at the surface for a few breaths (its back awash), then
      // down again for most of a minute, nose down going and up coming back
      const sea = app.terrain?.params.seaLevel ?? 0, R = deepLoop(g, 120 + hash(g.key, 9) * 120, .1 * sp.size + 6, 7), w = sp.speed / R * (hash(g.key, 8) > 0.5 ? 1 : -1);
      const ang = t * w + hash(g.key, 5) * 6.28 - i * 0.04, cx = a.x + Math.cos(ang) * R + (r[0] - 0.5) * 12, cz = a.z + Math.sin(ang) * R * 0.75 + (r[1] - 0.5) * 12;
      const deep = Math.min(9, sea - ground(cx, cz) - 0.1 * sp.size - 4); if (deep < 2) { m.hide = true; return; }
      const per = 45 + r[2] * 20, u = ((t + r[3] * per) % per) / per;
      const sink = u < 0.18 ? 0 : u < 0.3 ? (1 - Math.cos((u - 0.18) / 0.12 * Math.PI)) / 2 : u < 0.85 ? 1 : (1 + Math.cos((u - 0.85) / 0.15 * Math.PI)) / 2;
      const dsink = u < 0.18 || (u >= 0.3 && u < 0.85) ? 0 : u < 0.3 ? 1 : -1;
      // (at the surface its back just awash: its middle a tenth of its length down)
      m.action = u < .18 ? 'breathe' : u < .30 ? 'sound' : u < .85 ? 'roam' : 'rise';
      m.x = cx; m.z = cz; m.y = sea - .1 * sp.size - sink * deep + (1 - sink) * .08 * Math.sin(t * 1.3);
      m.roll = .13 * Math.sin(t * .31 + r[0] * 5); m.vigor = .83 + .35 * Math.abs(dsink);
      m.pitch = -0.28 * dsink * Math.sin(Math.PI * (u < 0.3 ? (u - 0.18) / 0.12 : (u - 0.85) / 0.15));
      m.yaw = Math.atan2(-(Math.cos(ang) * w * R * 0.75), -Math.sin(ang) * w * R); m.mode = MODE.swim; m.rate = 0.3; return;
    }
    case 'drift': {
      // jellyfish (2026-11-12): a bloom drifting slowly about its patch of sea near the surface, each one bobbing as it
      // pulses
      const sea = app.terrain?.params.seaLevel ?? 0;
      m.x = a.x + (r[0] - 0.5) * 18 + Math.sin(t * 0.03 + r[1] * 6.28) * 6; m.z = a.z + (r[1] - 0.5) * 18 + Math.cos(t * 0.027 + r[2] * 6.28) * 6;
      if (sea - ground(m.x, m.z) < 2) { m.hide = true; return; }
      m.y = sea - 0.5 - r[2] * 2.5 + 0.18 * Math.sin(t * 0.9 + r[3] * 6.28);
      const pulse = bout(t, 3.2 + 1.1 * r[0], r[1], .49);
      m.action = pulse > .2 ? 'pulse' : 'drift'; m.y += pulse * .14;
      m.roll = Math.sin(.57 * t + r[1] * TAU) * .16; m.vigor = .71 + r[2] * .32 + .41 * pulse;
      m.yaw = r[3] * 6.28 + t * 0.02; m.mode = MODE.swim; m.rate = 0.5; return;
    }
    case 'wade': {
      // flamingos (2026-11-12): a flock wading in the shallows off a beach — the strip of sea 10-45 cm deep — each one
      // walking slowly from spot to spot and feeding, head down, in between; never out of its depth or up on the sand
      if (!g.wade) g.wade = shallowsNear(a.x, a.z, g.key) || { none: true };
      if (g.wade.none) { m.hide = true; return; }
      return forage(g, m, i, t, g.wade);
    }
    case 'jump': {
      // A fish stays in the lake between rises, so an otter can see and pursue it.
      const L = a.lake, R = L.r * (.41 + .33 * r[1]), ang = t * sp.speed / R + TAU * r[0];
      const f = (t / (8 + 7 * r[1]) + r[2]) % 1, jump = f < .115 ? f / .115 : 0;
      m.surface = L.y; m.x = L.x + Math.cos(ang) * R; m.z = L.z + Math.sin(ang) * R;
      m.y = L.y - .43 + .1 * Math.cos(t + r[1]) + Math.sin(Math.PI * jump) ** 2 * 1.33;
      m.yaw = Math.atan2(-Math.cos(ang), -Math.sin(ang)); m.pitch = 1.01 * Math.sin(jump * TAU);
      m.mode = MODE.swim; m.rate = 1.7; m.action = jump ? 'leap' : 'swim'; return;
    }
  }
}

function update(dt, now) {
  if (!species.length || !app.terrain) return;
  contacts.begin();
  if (level === 'off') { for (const pk of packs.values()) if (pk.skinned) { pk.skinned.begin(); pk.skinned.end(); } else { pk.mesh.count = 0; pk.mesh.visible = false; } return; }
  if (now - lastPlan > 500) { lastPlan = now; plan(now); }
  if (now - gqAt > 5000) { gqAt = now; GQ.clear(); }   // (and now and then anyway: a regrade lands a moment after its event)
  // Path maths stays in double precision; a 100,000 s modulo used to teleport every group at once.
  const seconds = now / 1000, t = app.net?.realNow ? app.net.realNow() : seconds, cam = app.stage.camera.position;
  const P = app.player?.active && app.player.ctx === -1 ? app.player : null;
  dt = Math.max(0, Math.min(.15, dt));
  const sea = app.terrain.params?.seaLevel ?? 0;
  if (seconds - lastSense >= .25) {
    lastSense = seconds;
    sense(groups, shared.herds, P, cam, seconds);
  }
  inlandFish.sense(seconds,null,app.stage.q.name==='low');
  const swimmer=P?.swim && P.wet?{x:P.x,y:P.y+.98,z:P.z,speed:P.speed}:null;
  let wakes = 0;
  for (const pk of packs.values()) { pk.n = 0; pk.skinned?.begin(); }
  for (const [k, g] of groups) {
    const pk = packs.get(g.sp.id);
    if (!pk) { if (g.leaving != null && now - g.leaving > 1500) groups.delete(k); continue; }   // (its model hasn't arrived: not drawn yet)
    // (fading in from when it is first drawn: a group whose model arrived later doesn't pop in)
    if (g.shown == null) { g.shown = now; g.sk = !!pk.skinned; }
    const fade = g.fade = g.leaving != null ? 1 - (now - g.leaving) / 1500 : Math.min(1, (now - g.shown) / 1500);
    if (g.leaving != null && fade <= 0) { groups.delete(k); continue; }
    // life under the sea is seen only close by: far-off schools and turtles aren't moved or drawn
    // (turtles that come up to breathe are seen further: at the surface)
    if ((g.sp.behaviour === 'school' || g.sp.behaviour === 'cruise') && Math.hypot(g.a.x - cam.x, g.a.z - cam.z) > (g.sp.breathe ? 320 : 170) + cam.y * 0.3) continue;
    g.members.forEach((m, i) => {
      m.hide = false; m.pitch = 0; m.roll = 0; m.vigor = 1;
      const dead=m.nav?.battle?.dead,override=dead || m.nav?.battle?.pose;
      const held=m.nav?.independent && m.nav.tide && m.nav.tide.state!=='tow';
      if(seconds<m.nav?.until){m.hide=true;m.seen=-Infinity;return;}
      if(!override && !held)pose(g, m, i, t, dt, seconds);
      if (m.hide || pk.n >= pk.cap) { m.seen = -Infinity; return; }
      const school=g.sp.fish?inlandFish:app.oceanLife?.school;
      const nearby=override || held || school && wildSwimmer(g.sp) && (g.sp.fish ||
        app.terrain.oceanAtlas && Math.hypot(cam.x-m.x,cam.z-m.z)<95);
      if(nearby){
        if(!swimWild(app,g,m,school,dt,seconds,swimmer)){
          m.hide=true;m.seen=-Infinity;return;
        }
      }else if(!g.sp.fish){
        steer(g,m,dt,seconds,ground,wet,sea);
        if(Math.abs(cam.x-m.x)<86 && Math.abs(cam.z-m.z)<86)
          coastalGlide(m,g.sp,app.terrain.oceanAtlas,sea,seconds,dt);
      }
      const d = Math.hypot(m.x - cam.x, m.y - cam.y, m.z - cam.z); if (d > 700) return;
      const size = m.length ?? g.sp.size * (.85 + .3 * m.r[3]), sc = size * fade * (nearby?m.nav.fade:1);
      if (sc <= .0001) return;
      const id = g.sp.id, feet = id === 'rabbit' || id === 'crab', wade = id === 'flamingo';
      if (!override && !held && (feet || wade)) {
        const span = wade ? WADER : id === 'rabbit' ? HOPPER : CRAB;
        const stance = m.stance ||= {};
        m.y = d < 85 ? footing(stance, m.x, m.z, m.yaw, sc, span, surface, dt) : surface(m.x, m.z);
        m.pitch = d < 85 ? stance.pitch : 0; m.roll = d < 85 ? stance.bank : 0;
        if (m.travel) m.travel /= Math.cos(id === 'crab' ? m.roll : m.pitch);
        if (wade) { m.mode = m.travel ? MODE.walk : MODE.rest; if (m.travel) m.action = 'wade'; }
      }
      const animal=nearby?m.nav:school && d<95 && trackWild(g.sp,m,size,school,dt,seconds);
      // A few small stern ripples share the existing local water simulation. Keep room for hulls and splashes.
      if (!dead && d < 21 && wakes < 3 && seconds >= (m.wake ?? 0) &&
          (m.surface != null || ['pod', 'roam', 'patrol'].includes(g.sp.behaviour))) {
        const level = m.surface ?? sea;
        const splash = g.sp.id === 'fish' || m.action === 'breach';
        if (Math.abs(m.y - level) < (splash ? .21 : Math.max(.09, .14 * size))) {
          const back = splash ? 0 : .34 * size;
          waterImpulse(m.x - back * Math.cos(m.yaw), level, m.z + back * Math.sin(m.yaw),
            { radius: Math.min(1.5, .51 + size * .14), velocity: splash ? .17 : .041 * Math.min(3, size) });
          m.wake = seconds + (splash ? .24 : .51 + .35 * m.r[0]); wakes++;
        }
      }
      _q.setFromAxisAngle(_up, m.yaw);
      if (m.pitch) _q.multiply(_qp.setFromAxisAngle(_side, m.pitch));
      if (m.roll) _q.multiply(_qp.setFromAxisAngle(_forward, m.roll));
      _m.compose(_p.set(m.x, m.y, m.z), _q, _s.set(sc, sc, sc));
      if (feet && !override && !held) contacts.put(_m, null, d, fade);
      if (pk.skinned) {
        const burst = m.action === 'chase' || m.action === 'flee';
        const sm = !wade && burst && pk.clips.run ? 2 : slotOf(pk, m.mode);
        const clip = pk.clips[SLOT_CLIP[sm]], uT = GU.uTime.value, st = m.st ||= {};
        if (dead) {
          // A zero mode plays the default breathing/rest loop even at zero rate.
          motion(st,st.mode || 6,0,uT,m.r[0]);
          st.prev=null;
        } else if (wade) {
          const distance = m.travel / sc;
          strideMotion(st, sm, clip, distance, dt ? distance / dt : 0, uT, m.r[0], pk.skinned.restRate);
        } else {
          // Wingbeats and drifting bells keep their own rhythm. Swimming is not a foot lock:
          // blend actual stroke demand with the natural beat to allow coasting between strokes.
          const beat = (clip?.hz || (clip && clip.fps / clip.frames) || m.rate || 1) * (.9 + .2 * m.r[2]);
          const demand = clip?.stride && id !== 'jellyfish' ? m.pace / (size * clip.stride) : beat;
          const target = sm ? Math.min(8, Math.min(beat * (burst ? 3 : 2), .35 * beat + .65 * demand) * Math.sqrt(m.vigor)) : pk.skinned.restRate;
          m.beat = m.slot !== sm ? target : m.beat + (target - m.beat) * (1 - Math.exp(-dt * 9));
          m.slot = sm;
          motion(st, sm, m.beat, uT, m.r[0], sm === 4 || sm === 5 ? .28 : .2);
        }
        if(g.sp.fish||id==='shark')st.fish=m.nav;
        const gesture = dead?null:animalGesture(st, g.sp.id, m.action, sm, GU.uTime.value, m.r[0], d);
        if (pk.skinned.put(_m, m.col, st.off, st.rate, st.mode, d, st.prev, true, gesture, st)) {
          if(animal)animal.drawn=seconds;
          pk.n++;
        }
        return;
      }
      if(animal)animal.drawn=seconds;
      pk.mesh.setMatrixAt(pk.n, _m);
      pk.mesh.instanceColor.setXYZ(pk.n, pk.colors[m.col].r, pk.colors[m.col].g, pk.colors[m.col].b);
      // Built models use several different harmonics, so integrate the phase instead of wrapping a rate change.
      let phase = m.phase ?? m.r[0] * (feet ? 1 : TAU);
      if (!dead && feet) {
        const stride = m.travel && dt ? builtStride(id, m.travel / (dt * sc)) : 0;
        m.stride = (m.stride ?? 0) + (stride - (m.stride ?? 0)) * (1 - Math.exp(-dt * 20));
        if (stride) phase = (phase + m.travel / (stride * sc)) % 1;
      } else if(!dead) {
        const paddle = id === 'beaver' || id === 'fish' || id === 'reef-fish';
        const demand = paddle ? Math.min(1.7, .46 + .54 * m.pace / g.sp.speed) : 1;
        phase += dt * m.rate * (paddle ? Math.sqrt(m.vigor) : m.vigor) * demand;
      }
      m.phase = phase;
      const posture = id === 'firefly' ? m.signal : feet ?
        (m.action === 'alert' ? -1 : m.mode ? 0 : 1) : m.action === 'peck' ? 1 : 0;
      m.pose = dead ? 0 : (m.pose ?? 0) + (posture - (m.pose ?? 0)) * (1 - Math.exp(-dt * 8));
      // Within a bird's wing, blend flap → glide → fold. Keep the peck control in w.
      let target = m.mode === MODE.rest ? 1 : m.mode === MODE.glide ? .5 : 0;
      if (g.sp.behaviour === 'flock' && target < .5) {
        const clearance = (m.y - surface(m.x, m.z)) / sc - STAND[g.sp.model];
        target = .5 * (1 - sstep(.24, .95, clearance));
      }
      m.wing = (m.wing ?? target) + (target - (m.wing ?? target)) * (1 - Math.exp(-dt * 13));
      pk.anim.setXYZW(pk.n, phase, m.stride || 0, STAND[g.sp.model] ? 3 + m.wing : m.mode, m.pose);
      pk.n++;
    });
  }
  // the shared tier: each animal along its plan from the server ([x, z, x1, z1, t0, t1, mode, yaw, col, activity?])
  if (shared.off !== null) {
    const wt = now / 1000 + shared.off;
    for (const h of shared.herds.values()) {
      const pk = packs.get(h.sp.id); if (!pk) continue;   // (its model hasn't arrived: not drawn yet)
      h.shown ??= now;
      const fade = Math.min(1, (now - h.shown) / 1500);
      const fox = h.sp.behaviour === 'play';
      h.m.forEach((a, i) => {
        if (pk.n >= pk.cap || (level === 'fewer' && i % 2 && !fox)) return;
        const u = a[5] > a[4] ? Math.min(1, Math.max(0, (wt - a[4]) / (a[5] - a[4]))) : 1;
        let moving = a[6] && u < 1, x = a[0] + (a[2] - a[0]) * u, z = a[1] + (a[3] - a[1]) * u, yaw = a[7], speed = 0;
        if (a[6] === 3) {
          // a fox going round a circle (zoomies, chasing its brush): (a[0], a[1]) its middle, a[2] its radius, a[3] the
          // angle it started at, a[10] its turn rate
          const ang = a[3] + a[10] * (Math.min(wt, a[5]) - a[4]);
          x = a[0] + Math.cos(ang) * a[2]; z = a[1] + Math.sin(ang) * a[2];
          yaw = Math.atan2(-(a[2] * a[10] * Math.cos(ang)), -a[2] * a[10] * Math.sin(ang)); speed = Math.abs(a[2] * a[10]);
        }
        const d = Math.hypot(x - cam.x, z - cam.z);
        if (d > 700) return;
        const size = h.sp.size * (.85 + .3 * h.r[i]), sc = size * fade;
        if (sc <= .0001) return;
        const state = h.st[i] ||= {}, p = h.pos[i] ||= {};
        if (a[6] !== 3 && moving) speed = Math.hypot(a[2] - a[0], a[3] - a[1]) / (a[5] - a[4]);
        if (!moving) speed = 0;
        // A clock correction can put the target a few frames behind the displayed animal.
        // Never reverse in the middle of the same segment. Hold this step, then resume it.
        const same = p.segment === a[4] && seconds - p.seen < .25;
        if (same && moving && a[6] !== 3 && ((x - p.x) * (a[2] - a[0]) + (z - p.z) * (a[3] - a[1])) < 0) {
          x = p.x; z = p.z;
        }
        p.segment = a[4];
        followPlan(p, x, z, yaw, speed, dt, seconds, fox && (!!a[9] || a[6] === 3));
        x = p.x; z = p.z; yaw = p.yaw; moving = p.velocity > 0 || (same && moving && state.mode > 0 && state.mode < 4);
        p.sc = sc; p.act = a[9] || 0;
        _q.setFromAxisAngle(_up, yaw);
        const near = pk.span && d < 150;
        const gy = near ? footing(state, x, z, yaw, sc, pk.span, surface, dt) : d < 150 ? surface(x, z) : ground(x, z);
        if (near) {
          _q.multiply(_qp.setFromAxisAngle(_side, state.pitch));
          _q.multiply(_qp.setFromAxisAngle(_forward, state.bank));
        }
        p.y = gy;
        // Use neck/ear posture for stalking, not a squash of the entire skeleton.
        const stalk = h.sp.model === 'tiger' && (a[9] === 'guard' || a[9] === 'stalk');
        _m.compose(_p.set(x, gy, z), _q, _s.set(sc, sc, sc));
        contacts.put(_m, pk.span, d, fade);
        if (pk.skinned) {
          const act = fox && a[9] ? ACT_CLIPS[a[9] - 1] : null, ac = act && pk.clips[act];
          if (ac) {
            // a fox's act (render/fauna-skinned.js slots 7..): its clip from the start of the act, so a pounce lands
            // when the server's segment ends; cross-faded from what it was doing
            const st = h.st[i], slot = ACT_SLOT0 + a[9] - 1, rate = ac.fps / ac.frames, uT = GU.uTime.value;
            if (!st.init || st.mode !== slot || st.actT0 !== a[4]) {
              if (st.init) st.prev = [st.off, st.rate, st.mode, uT, .12];
              Object.assign(st, { init: true, mode: slot, rate, off: (wt - a[4] - uT) * rate, actT0: a[4] });
            }
            if (st.prev && uT - st.prev[3] > 1) st.prev = null;
            if (pk.skinned.put(_m, a[8], st.off, st.rate, st.mode, d, st.prev, true, null, st)) pk.n++;
            return;
          }
          const local = sc * (near ? Math.cos(state.pitch) : 1);
          const mode = moving ? gaitFor(pk, speed || p.pace || p.velocity, size) : 0;
          const st = strideMotion(state, mode, pk.clips[SLOT_CLIP[mode]], p.travel / local,
            p.velocity / local, GU.uTime.value, h.r[i], pk.skinned.restRate);
          st.actT0 = null;
          const activity = stalk ? 'stalk' : a[9];
          const gesture = animalGesture(st, h.sp.id, activity, mode, GU.uTime.value, h.r[i], d);
          if (pk.skinned.put(_m, a[8], st.off, st.rate, st.mode, d, st.prev, true, gesture, st)) pk.n++;
          return;
        }
        pk.mesh.setMatrixAt(pk.n, _m);
        const c = pk.colors[a[8] % pk.colors.length]; pk.mesh.instanceColor.setXYZ(pk.n, c.r, c.g, c.b);
        // Missing baked asset: retain the same distance clock on its procedural stand-in.
        const mode = !moving ? MODE.rest : a[6] === 2 ? MODE.run : MODE.walk;
        const hip = HIPS[h.sp.model] || .68;
        state.phase ??= h.r[i];
        state.phase += moving ? p.travel / (sc * hip * (mode === MODE.run ? 4.6 : 2.05)) : dt * .65;
        pk.anim.setXYZW(pk.n, state.phase, 0, mode, hip);
        pk.n++;
      });
    }
  }
  contacts.end();
  for (const pk of packs.values()) {
    if (pk.skinned) { pk.skinned.end(); continue; }
    pk.mesh.count = pk.n; pk.mesh.visible = pk.n > 0;   // (an empty draw left out of the frame: render/fauna-skinned.js end)
    if (pk.n) { uploadUsed(pk.mesh.instanceMatrix, pk.n); uploadUsed(pk.mesh.instanceColor, pk.n); uploadUsed(pk.anim, pk.n); }
  }
}
