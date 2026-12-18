// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The fishing docks drawn (docs/features/fishing.md §Venues; layouts: shared/dock-layout.js): one mesh per dock, built in
// its own frame (s across: +s up the land, −s out over the water; f along the shore) like the airport's. The land: the
// promenade along the quay, the plaza and lawn round the store, the car park with its bays (long ones for trailers),
// kerbs, lamps, bins, the entrance sign (its benches, picnic tables and trees are the world's own decorations, which
// people sit at: shared/dock-layout.js dockDecor). The quay: a concrete cap on a corrugated steel wall,
// rocks at its foot, a guard rail. The launch ramp: grooved concrete down into the water between retaining walls. The
// pier: plank decking on stringers, pile caps and round piles braced across, rails, lamps, life rings, ladders, the
// T-head with the fuel pump and its kiosk and bollards. The gangway down to the floating dock: composite boards on black
// floats, white fascia, fingers with fenders, cleats, power pedestals and guide piles. The store is a building of the
// world (its own renderer). Lights glow at night (the furniture material's emissive channel). The boats: player/boating.js.
import { modulePaving } from './island-roads.js';
import * as THREE from 'three';
import { storeFront } from './dock-porch.js';
import { Plantings } from './urban-plants.js';
import { S, bus } from '../core/state.js';
import { FB } from './furniture.js';
import { makeFurnMat } from './mats.js';
import { DOCKS, LADDER, rungTop, waterOf, rampOf, toWorldAt, pierLights, headBollards } from '/shared/dock-layout.js';
import { modulesOf, boatSlips } from '/shared/world-modules.js';
import { MarineBatch } from './marine-batch.js';
import { boatGeometry, HULL_FORM } from './boat-models.js';
import { hullAt, waterMarks } from './water-marks.js';
import { boatQuat, BOATS } from '/shared/boat-model.js';
import { heights, waterUnder } from './sea-probe.js';
import { setCalm, CALM_N } from './water.js';
import { setLampHeads } from './lamp-light.js';

const FAR = 3500;   // m: docks farther than this are not drawn
const SURF = { pavers: '#bfae94', gravel: '#a39882' };
let app = null, group = null, gmat = null, meshes = new Map(), dirty = true, slips = [], boats = {};
const away = new Set();
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1);

export function init(a) {
  app = a;
  group = new THREE.Group(); group.name = 'docks'; a.stage.scene.add(group);
  gmat = makeFurnMat({ lit: true }); gmat.polygonOffset = true; gmat.polygonOffsetFactor = -1; gmat.polygonOffsetUnits = -4;
  for (const k of ['wmods', 'terrain', 'world']) bus.on(k, () => { dirty = true; });
  bus.on('ground', () => { drop(); dirty = true; });   // (the ground under a dock reshaped: its rocks on the new ground)
  bus.on('render:prepare', prepare);
  bus.on('frame', update);
  app.marinas = {   // (app.docks is the side panels: ui/docks.js)
    /** The slips and their boats (shared/world-modules.js boatSlips). */
    get slips() { return slips; },
    isAway: id => away.has(id),
    /** A boat taken out of its slip (player/boating.js) or put back. */
    hide(id, on = true) { if (on) away.add(id); else away.delete(id); },
    /** The server's list of boats out of their slips: those slips drawn empty. */
    setAway(ids) { away.clear(); for (const i of ids) away.add(i); },
    /** How a moored boat rides just now: { y, p, r } (checks). */
    rideOf: id => ride.get(id) || null,
  };
}
/**
 * The boats in their slips: near and distant batches by type. The nearest few ride the sea the screen shows (2026-10-15 — the
 * product owner: "the boats need to react properly to waves"): its height at the bow and either side of the stern (the
 * probe the boats out use, render/sea-probe.js), they rise, pitch and roll with it, a little behind (their weight); the
 * rest bob gently. Drawn only.
 */
const ride = new Map();   // a slip → { y, p, r, w (its water: { level, lake }) }
let rideT = null;
function mooredBoats(t) {
  const dt = rideT === null ? 0 : Math.min(0.2, Math.max(0, t - rideT)), c = app.stage.camera.position;
  rideT = t;
  const dist = s => Math.hypot(s.x - c.x, s.z - c.z);
  const near = new Set(slips.filter(s => !away.has(s.id) && dist(s) < 300).sort((a, b) => dist(a) - dist(b)).slice(0, 6).map(s => s.id));
  const k = 1 - Math.exp(-dt * 8);
  for (const s of slips) {
    if (away.has(s.id)) { ride.delete(s.id); continue; }
    const batch = boats[s.kind] ||= new MarineBatch(group, `moored-${s.kind}`, far => boatGeometry(s.kind, far), 94, 10);
    let st = ride.get(s.id);
    if (!st) ride.set(s.id, st = { y: s.y - 0.04, p: 0, r: 0, w: waterUnder(s.x, s.z) });
    const ph = s.x * 0.37 + s.z * 0.21;
    let yT, pT, rT;
    if (near.has(s.id) && st.w) {
      const F = BOATS[s.kind], ch = Math.cos(s.yaw), sh = Math.sin(s.yaw), P = ([px, pz]) => ({ x: s.x + px * ch + pz * sh, z: s.z - px * sh + pz * ch });
      const h = heights(`moor:${s.id}`, [[0, F.L * 0.42], [F.B * 0.4, -F.L * 0.4], [-F.B * 0.4, -F.L * 0.4]].map(P), st.w.level, st.w.lake);
      const aft = (h[1] + h[2]) / 2;   // (port and starboard aft: x is to port)
      yT = (h[0] + aft) / 2 - 0.04; pT = Math.atan((h[0] - aft) / (F.L * 0.82)); rT = -Math.atan((h[2] - h[1]) / (F.B * 0.8));
    } else { yT = s.y - 0.04 + Math.sin(t * 1.1 + ph) * 0.04; pT = Math.sin(t * 0.9 + ph) * 0.012; rT = Math.sin(t * 0.7 + ph * 1.3) * 0.025; }
    st.y += (yT - st.y) * k; st.p += (pT - st.p) * k; st.r += (rT - st.r) * k;
    const q = boatQuat({ heading: s.yaw, pitch: st.p, roll: st.r });
    batch.place(_m.compose(_p.set(s.x, st.y, s.z), _q.set(q.x, q.y, q.z, q.w), _s), c);
    hullAt(`moored-${s.id}`, HULL_FORM[s.kind], { m: _m });   // (the water keeps out of it and laps at it)
  }
  for (const batch of Object.values(boats)) batch.finish();
}

// a small, steady dice for the planks' and rocks' variety (the same every build)
const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
/** A colour a little lighter or darker (k: −1 … 1). */
function shade(hex, k) {
  const c = new THREE.Color(hex), t = k > 0 ? new THREE.Color('#ffffff') : new THREE.Color('#000000');
  return `#${c.lerp(t, Math.abs(k)).getHexString()}`;
}

// One shared, mipmapped board sheet, independent of the dock's rotation. Narrow expansion
// joints, grain and fasteners live on the face so they soften instead of flashing in the distance.
// The blank bottom strip is the neutral texel for untextured fittings.
function plankMap() {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 1024, 512);
  for (let row = 0; row < 9; row++) {
    const timber = row < 6;
    g.save(); g.translate(0, row * 52);
    g.fillStyle = timber ? '#dedede' : '#e4e4e4'; g.fillRect(0, 0, 1024, 52);
    for (let pass = 0; pass < 4; pass++) {
      g.strokeStyle = pass % 2 ? '#fff6' : '#22170722';
      g.lineWidth = pass < 2 ? .75 : 1.85;
      g.beginPath();
      for (let i = pass; i < 104; i += 4) {
        const x = hash(row, i) * 1280 - 256, y = 3 + hash(i, row + 2) * 46;
        g.moveTo(x, y);
        g.quadraticCurveTo(x + 100, y + (timber ? hash(row, i + 5) * 6 - 3 : 0), x + 38 + hash(i, row + 7) * 400, y);
      }
      g.stroke();
    }
    if (timber) {
      for (let i = 0; i < 2; i++) {
        const x = 70 + 880 * hash(row, i * 3), y = 12 + hash(row, i + 20) * 28;
        g.fillStyle = '#462b1538'; g.strokeStyle = '#51382548'; g.lineWidth = 1;
        for (const k of [1, 2.3, 3.2]) {
          g.beginPath(); g.ellipse(x, y, 8 * k, 2.5 * k, 0, 0, Math.PI * 2);
          if (k === 1) g.fill(); else g.stroke();
        }
      }
    } else {
      g.fillStyle = '#51565c44';
      for (let i = 5; i < 50; i += 5) g.fillRect(0, i, 1024, 1.4);
    }
    for (const x of [52, 512, 972]) for (const y of [12, 40]) {
      g.fillStyle = '#414141'; g.beginPath(); g.arc(x, y, 2.7, 0, 2 * Math.PI); g.fill();
      g.fillStyle = '#aaaaaa'; g.fillRect(x - 1.4, y - 1, 2.5, 1.6);
    }
    g.fillStyle = '#34302d'; g.fillRect(0, 0, 1024, 2.4); g.fillRect(0, 0, 2, 52);
    g.fillStyle = '#fff'; g.fillRect(0, 2.4, 1024, 1.5);
    g.restore();
  }
  const tex = new THREE.CanvasTexture(cv); tex.anisotropy = 4;
  return tex;
}

/** One dock's geometry, in its frame, heights from its land level (m.y): the water at Wr. groundAt(s, f): the ground's
 *  height there (the terrain's, under the pads), from the land level. */
function dockGeometry(m, groundAt, plants, words) {
  const K = DOCKS[m.kind], f = new FB(), Wr = waterOf(m) - m.y, G = -0.05, P0 = G - 0.02, P1 = G + 0.015, M1 = G + 0.03;
  const yOf = v => (typeof v === 'number' ? Wr + v : (v?.l || 0) + G);
  gmat.map ||= plankMap();
  f.ext.uv = [0, 0];
  f.push(m.x, m.y, m.z, m.rot);
  land(f, K, G, P0, P1, M1, plants, words);
  quay(f, m, K, G, Wr, groundAt);
  ramp(f, m, K, G, Wr, groundAt);
  for (const d of K.decks) deck(f, d, yOf(d.y0), yOf(d.y1), Wr, K);
  for (const w of K.walls) if (w[4] > 0.98 && w[4] < 1.2) rail(f, w, yOf(w[5]));   // (the rails: 1.05 m)
  fixtures(f, m, K, G, Wr, yOf);
  f.pop();
  const geo = f.build().geo;
  geo.userData.waterSolids = waterRocks;
  return geo;
}

// ------------------------------------------------------------------ the land
function land(f, K, G, P0, P1, M1, plants, words) {
  const L = K.plan;
  // Keep the tile courses and gravel. The street shader supplies the promenade joints.
  for (const [s0, f0, s1, f1, kind] of L.surfaces) if (SURF[kind])
    f.col(SURF[kind]).box(s0, P0, f0, s1, P1, f1, 'b');
  f.col('#a8987f'); for (const [s0, f0, s1, f1, kind] of L.surfaces) if (kind === 'pavers') for (let x = s0 + 1.2; x < s1; x += 1.2) f.box(x - 0.02, P1, f0, x + 0.02, P1 + 0.004, f1, 'b');
  // parking bays: their lines and the line at their back (rows back to back share it) — no wheel stops (2026-10-15, the
  // product owner: two bars side by side read as long double bays)
  for (const [s0, s1, f0, f1, w, open] of L.bays) {
    f.col('#eeeeea');
    const back = open < 0 ? s1 : s0;
    for (let z = f0; z <= f1 + 1e-6; z += w) f.box(Math.min(s0, s1), P1, z - 0.06, Math.max(s0, s1), M1, z + 0.06, 'b');
    f.box(back - 0.06, P1, f0, back + 0.06, M1, f1, 'b');
  }
  // the planted islands between the rows: kerbs round them, a hedge
  for (const [s0, f0, s1, f1] of L.islands) {
    f.col('#c9c5bc'); f.box(s0, G, f0, s1, G + 0.15, f0 + 0.2); f.box(s0, G, f1 - 0.2, s1, G + 0.15, f1); f.box(s0, G, f0, s0 + 0.2, G + 0.15, f1); f.box(s1 - 0.2, G, f0, s1, G + 0.15, f1);
    plants.hedge(s0 + 0.6, f0 + 0.8, s1 - 0.6, f1 - 0.8, G, .75, '#4f7a3c');
  }
  // kerbs along the drive where the lawn and the plaza meet it
  f.col('#c9c5bc'); f.box(L.lawn[2] - 0.18, G, L.lawn[1], L.lawn[2], G + 0.14, L.lawn[3]); f.box(L.lawn[0], G, L.lawn[1], L.lawn[2], G + 0.14, L.lawn[1] + 0.18);
  for (const [s, z] of L.lamps) lampPost(f, s, z, G, 6.5);
  // (its trees, benches and picnic tables are the world's own decorations, made with the dock: shared/dock-layout.js
  // dockDecor — people sit on them; render/decor.js draws them)
  // bins by the benches, a bike rack by the store, the entrance sign's stone base (its lettering: dockSigns)
  for (const [s, z] of L.benches) { f.col('#3d4a3f'); f.cyl(s + 0.4, z + 1.4, 0.28, G, G + 0.85, 10); f.col('#2c3530'); f.cyl(s + 0.4, z + 1.4, 0.3, G + 0.85, G + 0.92, 10); }
  const E = K.roadEnd;
  f.col('#8d8579'); f.box(E.s - 4.6, G, E.f - 9.6, E.s - 3.6, G + 1.6, E.f - 4.6);
  // its board both ways, the dock's name on each (dockSigns): to the road, arriving, and to the car park, leaving
  f.col('#2b3f55'); f.box(E.s - 4.68, G + 0.55, E.f - 9.4, E.s - 4.6, G + 1.45, E.f - 4.8); f.box(E.s - 3.6, G + 0.55, E.f - 9.4, E.s - 3.52, G + 1.45, E.f - 4.8);
  storeFront(f, K, G, words);
  if (L.weigh) weighStation(f, L.weigh[0], L.weigh[1], G);
}
/** The weigh-in station: a gallows of timber with a hanging scale and a records board beside it. */
function weighStation(f, s, z, G) {
  f.col('#6b5440'); for (const d of [-1.3, 1.3]) f.box(s - 0.1, G, z + d - 0.1, s + 0.1, G + 3.2, z + d + 0.1);
  f.box(s - 0.12, G + 3.0, z - 1.5, s + 0.12, G + 3.25, z + 1.5);
  f.col('#c9ced3'); f.rod([s, G + 3.0, z], [s, G + 2.5, z], 0.015, 4); f.box(s - 0.14, G + 2.2, z - 0.14, s + 0.14, G + 2.5, z + 0.14);
  f.col('#e8e2d0'); f.cyl(s - 0.15, z, 0.12, G + 2.27, G + 2.43, 10); f.col('#c9ced3'); f.rod([s, G + 2.2, z], [s, G + 1.95, z], 0.012, 4);
  f.col('#3a2f26'); f.box(s - 0.06, G, z + 2.2, s + 0.06, G + 2.2, z + 2.32); f.box(s - 0.06, G, z + 3.9, s + 0.06, G + 2.2, z + 4.02);
  f.col('#24405e'); f.box(s - 0.08, G + 1.0, z + 2.1, s + 0.04, G + 2.3, z + 4.1);
  f.col('#eee9dc'); for (let k = 0; k < 4; k++) f.box(s - 0.1, G + 1.15 + k * 0.25, z + 2.3, s - 0.08, G + 1.27 + k * 0.25, z + 3.9);
}
/** A harbour lamp: a tapered post on a base, a curved arm, a lantern hood with its glass glowing at night. */
function lampPost(f, s, z, y, h) {
  f.col('#2f3a44'); f.cyl(s, z, 0.2, y, y + 0.35, 10, 0.16); f.cyl(s, z, 0.085, y + 0.35, y + h, 8, 0.06);
  f.cyl(s, z, 0.1, y + h * 0.55, y + h * 0.58, 8);
  const ax = s + 0.62, top = y + h + 0.12;
  f.rod([s, y + h - 0.05, z], [s + 0.32, top, z], 0.04, 5); f.rod([s + 0.32, top, z], [ax, top - 0.06, z], 0.04, 5);
  f.lathe(ax, z, [[0.02, top + 0.02], [0.12, top - 0.04], [0.3, top - 0.22], [0.32, top - 0.26]], 12);
  f.col('#fff1c8', 0, 2); f.lathe(ax, z, [[0.24, top - 0.26], [0.18, top - 0.42], [0.0, top - 0.44]], 10);
}
// ------------------------------------------------------------------ the quay: its wall, cap, rocks at its foot
let waterRocks=[];
let rocks = 0;   // (how many rocks the last dock built has at its quay: lab checks)
function quay(f, m, K, G, Wr, groundAt) {
  const L = K.land, R = K.ramp, foot = Wr - 2.2, gap = [R.f0 - 0.6, R.f1 + 0.6];
  rocks = 0; waterRocks=[];
  const spans = [[L.f0, gap[0]], [gap[1], L.f1]];
  for (const [a, b] of spans) {
    f.col('#6d7278'); f.box(-0.55, foot, a, -0.35, G - 0.2, b);                       // the steel sheet piles
    f.col('#7d8389'); for (let z = a + 0.15; z < b - 0.3; z += 0.6) f.box(-0.7, foot, z, -0.55, G - 0.2, z + 0.3, 'tb');   // their corrugations
    f.col('#c3beb4'); f.box(-0.75, G - 0.25, a, 0.6, G + 0.08, b);                    // the concrete cap
    f.col('#3a3f45'); for (let z = a + 4; z < b - 1; z += 9) { f.cyl(-0.3, z, 0.17, G + 0.08, G + 0.42, 8); f.cyl(-0.3, z, 0.24, G + 0.4, G + 0.48, 8); }   // mooring bollards
    f.col('#2b3036'); for (let z = a + 2; z < b - 1; z += 4.5) f.box(-0.8, Wr - 0.3, z - 0.18, -0.72, Wr + 0.9, z + 0.18);   // rubbing strips (black)
    // rocks along the foot of the wall, on the ground there (not under the pier, the gangway or the courtesy dock where
    // they leave the quay)
    for (let z = a + 0.6; z < b - 0.4; z += 0.85) {
      if (K.decks.some(d => d.s1 >= -4 && d.s0 <= 0 && z > d.f0 - 1.2 && z < d.f1 + 1.2)) continue;
      const k = hash(z, a), s = -1.2 - k * 2.2, g = groundAt(s, z);
      if (g > G - 0.3) continue;
      const r = 0.25 + 0.35 * hash(z, 7); rocks++;
      const rx=r*(.8+.4*hash(z,9)),rz=r*(.8+.4*hash(z,11)),cs=Math.cos(m.rot),sn=Math.sin(m.rot);
      waterRocks.push({centre:[m.x+cs*s+sn*z,m.y+g+r*.3,m.z-sn*s+cs*z],radius:[rx,r*.65,rz],yaw:m.rot});
      f.col(shade('#7d7a74', (hash(z, 3) - 0.5) * 0.35)); f.sph(s, g + r * 0.3, z, rx, r * 0.65, rz, 5, 3);
    }
  }
}

// ------------------------------------------------------------------ the launch ramp
function ramp(f, m, K, G, Wr, groundAt) {
  const R = rampOf(m), top = R.top, yAt = s => (s - top) * R.slope + G + 0.03;
  const quad = (s0, z0, s1, z1, dy = 0, n = [0, 1, 0]) => f.quad([[s0, yAt(s0) + dy, z0], [s1, yAt(s1) + dy, z0], [s1, yAt(s1) + dy, z1], [s0, yAt(s0) + dy, z1]], n);
  f.col('#a9a49b'); quad(R.s0, R.f0, R.s1, R.f1);
  // grooves across it, for grip (the slab's V-grooves read as darker lines)
  f.col('#8e8981'); for (let s = R.s0 + 0.2; s < R.s1 - 0.2; s += 0.32) quad(s, R.f0 + 0.3, s + 0.07, R.f1 - 0.3, 0.006);
  // the lanes: a dashed white line between them on the dry part; side curbs out over the beach and the water
  if (R.lanes > 1) { f.col('#eeeeea'); const mid = (R.f0 + R.f1) / 2; for (let s = 1; s < top - 1; s += 3) quad(s, mid - 0.08, s + 1.6, mid + 0.08, 0.012); }
  f.col('#bdb8ae');
  for (const z of [R.f0, R.f1 - 0.3]) for (let s = R.s0; s < Math.min(0, R.s1); s += 2) { const s1 = Math.min(0, s + 2); f.quad([[s, yAt(s) + 0.25, z], [s1, yAt(s1) + 0.25, z], [s1, yAt(s1) + 0.25, z + 0.3], [s, yAt(s) + 0.25, z + 0.3]], [0, 1, 0]); f.quad([[s, yAt(s) - 0.3, z], [s1, yAt(s1) - 0.3, z], [s1, yAt(s1) + 0.25, z], [s, yAt(s) + 0.25, z]], [0, 0, -1]); f.quad([[s, yAt(s) - 0.3, z + 0.3], [s1, yAt(s1) - 0.3, z + 0.3], [s1, yAt(s1) + 0.25, z + 0.3], [s, yAt(s) + 0.25, z + 0.3]], [0, 0, 1]); }
  // retaining walls where it is cut below the land: from the quay to its top
  f.col('#c3beb4');
  for (const [z0, z1] of [[R.f0 - 0.6, R.f0], [R.f1, R.f1 + 0.6]]) for (let s = 0; s < top; s += 1) {
    const a = yAt(s) - 0.4, b = yAt(Math.min(top, s + 1)) - 0.4;
    f.quad([[s, G + 0.15, z0], [s + 1, G + 0.15, z0], [s + 1, G + 0.15, z1], [s, G + 0.15, z1]], [0, 1, 0]);
    f.quad([[s, a, z0], [s + 1, b, z0], [s + 1, G + 0.15, z0], [s, G + 0.15, z0]], [0, 0, -1]);
    f.quad([[s, a, z1], [s + 1, b, z1], [s + 1, G + 0.15, z1], [s, G + 0.15, z1]], [0, 0, 1]);
  }
  // the sign at its top
  const sz = R.f0 - 2.2; f.col('#3a3f45'); for (const d of [-0.8, 0.8]) f.cyl(top + 1.2, sz + d, 0.05, G, G + 2.4, 6);
  f.col('#1f5fa8'); f.box(top + 1.15, G + 1.5, sz - 1.05, top + 1.22, G + 2.5, sz + 1.05);   // (its words face the car park: dockSigns)
  void groundAt;
}

// ------------------------------------------------------------------ piers, gangways and floating docks
function deck(f, d, y0, y1, Wr, K) {
  const { s0, f0, s1, f1, kind } = d, fixed = kind === 'pier' || kind === 'head' || kind === 'courtesy', gang = kind === 'gang';
  const yAt = u => y0 + (y1 - y0) * u;   // u: 0 … 1 along the deck's slope (a gangway's)
  const bottom = Wr - (K.basin.depth + 1.6);
  if (gang) {
    // Single sloped slab and its raised anti-slip ribs. Through plates tie the
    // handrails into the box stringers; amber nosings mark the two changes of grade.
    const band = (a, b, inset, lift) => {
      const A = f0 + (f1 - f0) * a, B = f0 + (f1 - f0) * b, l = s0 + inset, r = s1 - inset;
      f.quad([[l, yAt(a) + lift, A], [r, yAt(a) + lift, A], [r, yAt(b) + lift, B], [l, yAt(b) + lift, B]], [0, 1, (y0 - y1) / (f1 - f0)]);
    };
    f.col('#77838b'); band(0, 1, 0, 0);
    const steps = Math.ceil((f1 - f0) / .25);
    for (let k = 0; k <= steps; k++) {
      const edge = !k || k === steps, w = (edge ? .14 : .018) / (f1 - f0);
      f.col(edge ? '#ffb92d' : '#3f4e58'); band(Math.max(0, k / steps - w), Math.min(1, k / steps + w), .09, .005);
    }
    for (const x of [s0 + .05, s1 - .05]) {
      f.col('#354754').rod([x, y0, f0], [x, y1, f1], .09, 6);
      f.col('#d4d9d7').rod([x, y0 + 1, f0], [x, y1 + 1, f1], .04);
      f.rod([x, y0 + .5, f0], [x, y1 + .5, f1], .026);
      const at = (k, h) => [x, yAt(k / 6) + h, f0 + (f1 - f0) * k / 6];
      for (let k = 0; k <= 6; k++) {
        f.col('#a3acb1').rod(at(k, 0), at(k, 1), .029);
        if (k < 6) f.col('#667580').rod(at(k, k % 2 ? .5 : .06), at(k + 1, k % 2 ? .06 : .5), .021, 4);
        if (k % 3 === 0) {
          f.col('#17344a').rod(at(k, .78), at(k, .97), .043);
          f.col('#fff3c4', 0, 2).rod(at(k, .82), at(k, .9), .045);
        }
      }
    }
    f.col('#3a3f45').box(s0, y1 - .12, f1, s1, y1 - .01, f1 + .25);
    return;
  }

  // A solid deck with boards on top. The slope and ends follow the walk surface exactly.
  const longS = s1 - s0 >= f1 - f0, len = longS ? s1 - s0 : f1 - f0, wid = longS ? f1 - f0 : s1 - s0;
  const yS = s => yAt((s - s0) / (s1 - s0));
  const P = (u, v, y) => (longS ? [s0 + u, y, f0 + v] : [s0 + v, y, f0 + u]);
  const C = (u, v, dy = 0) => P(u, v, yAt(u / len) + dy);
  const count = Math.round(len / (fixed ? .19 : .157)), brown = fixed || K.water === 'lake';
  const tint = fixed ? '#a38363' : brown ? '#93836d' : '#829097';
  const normal = longS ? [(y0 - y1) / len, 1, 0] : [0, 1, (y0 - y1) / len];
  const segments = Math.max(1, Math.round(wid / 4));
  for (let k = 0; k < count; k++) {
    const a = len * k / count, b = len * (k + 1) / count;
    const row = Math.floor(hash(k + f0, s0 + 40) * (brown ? 6 : 3)) + (brown ? 0 : 6);
    f.col(shade(tint, (hash(a + s0, f0 + b) - .5) * (brown ? .19 : .115)));
    for (let j = 0; j < segments; j++) {
      const point = (u, v) => {
        f.ext.uv = [k % 2 ? v : 1 - v, 1 - (row + u) * 52 / 512];
        return f.vert(...C(u ? b : a, wid * (j + v) / segments), ...normal);
      };
      const l = point(0, 0), r = point(0, 1), p = point(1, 1), q = point(1, 0);
      f.tri(l, r, p); f.tri(l, p, q);
    }
  }
  f.ext.uv = [0, 0];
  f.col(fixed ? '#5c4735' : '#414c52');
  const edge = (a, b, out) => f.quad([C(...a), C(...b), C(...b, -.085), C(...a, -.085)], out);
  for (const sign of [-1, 1]) {
    const v = sign > 0 ? wid : 0, u = sign > 0 ? len : 0;
    edge([0, v], [len, v], longS ? [0, 0, sign] : [sign, 0, 0]);
    edge([u, 0], [u, wid], longS ? [sign, 0, 0] : [0, 0, sign]);
  }
  f.quad([C(0, 0, -.085), C(len, 0, -.085), C(len, wid, -.085), C(0, wid, -.085)], [0, -1, 0]);
  if (fixed) {
    if (kind === 'pier' && s1 === 0 && K.water === 'sea') {
      rail(f, [s0, f0 - .12, s1, f0, 1.05], y0, y1);
      rail(f, [s0, f1, s1, f1 + .12, 1.05], y0, y1);
    }
    // stringers under the boards (a level deck's), pile caps across it every 3.5 m on round piles, braced in pairs
    if (y0 === y1) { f.col('#5f4a36'); for (const v of [0.25, wid / 2, wid - 0.25]) { const A = P(0, v - 0.06, y0 - 0.3), B = P(len, v + 0.06, y0 - 0.05); f.box(A[0], A[1], A[2], B[0], B[1], B[2], 't'); } }
    const n = Math.max(1, Math.round(len / 3.5)), across = wid > 6 ? [0.15, wid / 2, wid - 0.15] : [0.15, wid - 0.15];
    for (let k = 0; k <= n; k++) {
      const u = len * k / n, y = longS ? yS(s0 + u) : y0;
      f.col('#4d3c2c'); { const A = P(u - 0.15, -0.1, y - 0.6), B = P(u + 0.15, wid + 0.1, y - 0.3); f.box(A[0], A[1], A[2], B[0], B[1], B[2]); }
      for (const v of across) { const [x, , z] = P(u, v, 0); f.col('#5a4734'); f.cyl(x, z, 0.17, bottom, y + 0.12, 8); f.col('#6e6a62'); f.cyl(x, z, 0.19, Wr - 0.5, Wr + 0.15, 8); }   // (a band of weed and barnacles at the waterline)
      if (k < n && Wr < y - 1.2) {
        const u2 = len * (k + 1) / n; f.col('#4d3c2c');
        for (const v of [0.15, wid - 0.15]) { f.rod(P(u, v, y - 0.6), P(u2, v, Wr + 0.1), 0.06, 5); f.rod(P(u2, v, y - 0.6), P(u, v, Wr + 0.1), 0.06, 5); }
      }
    }
  } else {
    // Segmented black rub rails under a chalk-white edge. Recessed markers
    // face the water without intruding into the slips or the swimmers' path.
    f.col('#e2ded1');
    for (const z of [f0, f1]) f.box(s0, y0 - .32, z - .06, s1, y0 - .012, z + .06);
    for (const x of [s0, s1]) f.box(x - .06, y0 - .32, f0, x + .06, y0 - .012, f1);
    f.col('#1d252b').box(s0 + .08, Wr - .3, f0 + .08, s1 - .08, y0 - .31, f1 - .08);
    for (const side of [-1, 1]) {
      const v = side === 1 ? wid : 0;
      for (let a = .04; a < len - .1; a += 2.1) {
        const b = Math.min(a + 2, len - .04);
        const box = (a, b, lo, hi, depth) => f.box(...P(a, v, y0 + lo), ...P(b, v + side * depth, y0 + hi));
        f.col('#25323b'); box(a, b, -.255, -.059, .095);
        f.col('#75838b'); box(a, b, -.101, -.086, .098);
        f.col('#e4c784'); box(a + .04, a + .092, -.232, -.126, .10);
      }
    }
    if (kind === 'finger') {
      for (const z of [f0 + .12, f1 - .12]) {
        for (const s of [s0 + .7, (s0 + s1) / 2 + .32, s1 - .92]) {
          f.push(s, y0, z, Math.PI / 2); cleat(f, 0, 0, 0); f.pop();
        }
      }
      shorePower(f, s1, y0, f0);
      // Keep the guide out of the hull envelope; rubber sleeve at the waterline,
      // steel floating collar and banded white cap above it.
      for (const [x, z, r, height] of [[(s0 + s1) / 2 - .1, f0 - .04, .16, 2.4], [s0 + .2, (f0 + f1) / 2, .2, 2.2]]) {
        const h = y0 + height;
        f.col('#525960').cyl(x, z, r, Wr - K.basin.depth - 1, h, 8, r, false);
        f.col('#232d32').cyl(x, z, r + .016, Wr - .22, y0, 8, r + .016, false);
        f.col('#a0a5a2').cyl(x, z, r + .03, y0, y0 + .13, 8);
        f.col('#f2b84b').cyl(x, z, r + .004, h - .28, h - .18, 8, r + .004, false);
        f.col('#e7e2d8').cyl(x, z, r + .03, h, h + .10, 8, .04);
      }
    } else {
      for (const x of [s0, s1]) {
        f.col('#554e40').box(x - .045, y0 - .04, f0, x + .045, y0 + .009, f1);
        for (let z = f0 + 1; z < f1 - .4; z += 3.8) {
          f.col('#ffa73f', 0, 2).box(x - .036, y0 + .009, z, x + .036, y0 + .017, z + .21);
        }
      }
      for (let z = f0 + 2; z < f1 - 1; z += 6) cleat(f, s0 + .15, y0, z);
    }
  }
}
/** The berth number lives on the dark face; housing and sockets stay out of the walking lane. */
function shorePower(f, end, y, start) {
  f.push(end - .35, y, start + .035);
  const shell = (lo, hi, depth = .115, w = .15) => f.box(-w, lo, -depth, w, hi, depth, 'b');
  f.col('#343f43'); shell(0, .105);
  f.col('#e3e2d7'); shell(.105, .68, .10, .135);
  f.col('#f4b844'); shell(.68, .697);
  f.col('#173852'); shell(.697, .92);
  f.col('#fff2ca', 0, 2); shell(.92, 1.004, .10, .135);
  f.col('#1b3545'); shell(1.004, 1.05);
  for (const h of [.3, .5]) {
    f.col('#253341').rod([.125, h, 0], [.148, h, 0], .07, 8);
    f.col(h > .4 ? '#296387' : '#e79038').rod([.148, h, 0], [.15, h, 0], .054, 8);
  }
  f.pop();
}
function cleat(f, s, y, z) {
  f.col('#444e53').box(s - .054, y, z - .12, s + .054, y + .022, z + .12, 'b');
  f.col('#b2b7b9');
  for (const b of [-1, 1]) f.box(s - .022, y + .022, z + .06 * b - .024, s + .022, y + .086, z + .06 * b + .024, 'tb');
  f.rod([s, y + .089, z - .18], [s, y + .089, z + .18], .028);
}
/** Galvanised stanchions on steel edge channels, with a continuous timber handhold. */
function rail(f, [s0, f0, s1, f1, h], y0, y1 = y0) {
  const alongS = s1 - s0 > f1 - f0, len = alongS ? s1 - s0 : f1 - f0, c = alongS ? (f0 + f1) / 2 : (s0 + s1) / 2, n = Math.max(1, Math.round(len / 2));
  const P = (u, dy) => {
    const y = y0 + (y1 - y0) * u + dy;
    return alongS ? [s0 + len * u, y, c] : [c, y, f0 + len * u];
  };
  for (let k = 0; k <= n; k++) {
    const [x, y, z] = P(k / n, 0);
    f.col('#a4acac').cyl(x, z, .038, y, y + h, 6, .038, false);
    f.col('#38444b').box(x - .073, y - .05, z - .073, x + .073, y + .105, z + .073, 'b');
  }
  f.col('#47545b').rod(P(0, -.032), P(1, -.032), .095, 5);
  f.col('#866045').rod(P(0, h - .06), P(1, h - .06), .067);
  f.col('#a9b3b6').rod(P(0, h * .53), P(1, h * .53), .025, 5);
  f.col('#737c81').rod(P(0, h * .27), P(1, h * .27), .012, 4);
}

// ------------------------------------------------------------------ fittings: lamps on the pier, life rings, ladders, fuel, cleaning
function fixtures(f, m, K, G, Wr, yOf) {
  const sea = K.water === 'sea', head = K.decks.find(d => d.kind === 'head');
  const pier = K.decks.find(d => d.kind === 'pier' && d.y0 === d.y1);
  const Y = Wr + pier.y0;
  // lamps along the pier's outer side, life rings on posts
  for (const [s, z] of pierLights(K)) lampPost(f, s, z, Y, sea ? 4.2 : 3.4);
  const ring = (s, z) => {
    f.col('#3a3f45'); f.cyl(s, z, 0.05, Y, Y + 1.5, 6);
    f.col('#ff6a1a'); for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, b = (k + 1) / 12 * Math.PI * 2; f.rod([s, Y + 1.1 + Math.sin(a) * 0.32, z + 0.08 + Math.cos(a) * 0.32], [s, Y + 1.1 + Math.sin(b) * 0.32, z + 0.08 + Math.cos(b) * 0.32], 0.07, 5); }
    f.col('#f4f4f0'); for (const a of [0.3, 1.9, 3.4, 5]) f.rod([s, Y + 1.1 + Math.sin(a) * 0.32, z + 0.08 + Math.cos(a) * 0.32], [s, Y + 1.1 + Math.sin(a + 0.25) * 0.32, z + 0.08 + Math.cos(a + 0.25) * 0.32], 0.075, 5);
  };
  ring((pier.s0 + pier.s1) / 2, pier.f0 + 0.2);
  if (head) {
    ring(head.s0 + .3, head.f0 + .2);
    for (const z of headBollards(K, head)) {
      f.col('#22262a').cyl(head.s0 + .35, z, .14, Y, Y + .45, 8);
      f.cyl(head.s0 + .35, z, .2, Y + .42, Y + .5, 8);
    }
  }
  // Safety ladders: rounded return grips and high-visibility top rung as seen
  // from the water, clear of bollards, with a matching strip on the deck lip.
  for (const [s, z] of K.ladders) {
    const outF = Math.abs(z - pier.f0) < .3 ? -1 : Math.abs(z - pier.f1) < .3 ? 1 : 0;
    const edge = outF ? (outF < 0 ? pier.f0 : pier.f1) : head.s0;
    const at = (side, y, a) => outF ? [s + side, y, edge + outF * a] : [edge - a, y, z + side];
    for (const side of [-LADDER.half, LADDER.half]) {
      f.col('#93a0a8').rod(at(side, Wr - LADDER.bottom, .2), at(side, Y + .22, .2), .032);
      f.col('#ef791c').rod(at(side, Y + .22, .2), at(side, Y + .69, .2), .037);
      f.rod(at(side, Y + .69, -.24), at(side, Y, -.24), .037);
      const grip = a => at(side, Y + .69 + .22 * Math.sin(a), .22 * Math.cos(a) - .02);
      for (let k = 0; k < 6; k++) f.rod(grip(k * Math.PI / 6), grip((k + 1) * Math.PI / 6), .037);
    }
    for (let i = 0; Y + rungTop(i) > Wr - LADDER.bottom; i++) {
      const y = Y + rungTop(i);
      f.col(i ? '#afb8bd' : '#ffc74e').box(...at(-LADDER.half, y - .028, LADDER.out - .05),
        ...at(LADDER.half, y, LADDER.out + .05));
    }
    f.col('#fec543').box(...at(-.5, Y, -.1), ...at(.5, Y + .009, 0), 'b');
  }
  // the fuel pump and its kiosk on the T-head (the marina's)
  const kiosk = K.walls.find(w => w[4] > 2);
  if (kiosk) {
    const [s0, f0, s1, f1, h] = kiosk, y = yOf(kiosk[5]);
    f.col('#f2f0ea'); f.box(s0, y, f0, s1, y + h - 0.2, f1);
    f.col('#2b5a8a'); f.box(s0 - 0.3, y + h - 0.2, f0 - 0.3, s1 + 0.3, y + h + 0.05, f1 + 0.3);
    f.col('#1b2a36'); f.box(s1, y + 1.0, f0 + 0.6, s1 + 0.02, y + 2.0, f1 - 0.6);
    f.col('#ffe9b0', 0, 2); f.box(s1 + 0.01, y + 1.1, f0 + 0.7, s1 + 0.025, y + 1.9, f1 - 0.7);
    const ps = (s0 + s1) / 2, pz = f0 - 1.5;   // (the pump on the head's deck beside the kiosk, toward its open end: shared/dock-layout.js walls)
    f.col('#c8312a'); f.box(ps - 0.35, y, pz - 0.3, ps + 0.35, y + 1.55, pz + 0.3);
    f.col('#f4f4f0'); f.box(ps - 0.36, y + 1.0, pz - 0.31, ps + 0.36, y + 1.4, pz + 0.31);
    f.col('#1b1d20'); f.box(ps - 0.37, y + 1.12, pz - 0.2, ps - 0.36, y + 1.32, pz + 0.2);
    f.col('#232629'); f.rod([ps - 0.35, y + 1.2, pz + 0.3], [ps - 0.9, y + 0.6, pz + 0.7], 0.03, 5); f.rod([ps - 0.9, y + 0.6, pz + 0.7], [ps - 0.5, y + 0.15, pz + 0.9], 0.03, 5);
  }
  // the fish-cleaning station: a stainless bench with sinks under a small roof, a hose reel
  const bench = K.walls.find(w => w[4] < 1);
  if (bench) {
    const [s0, f0, s1, f1] = bench, y = yOf(bench[5]);
    f.col('#c9ced3'); f.box(s0, y + 0.85, f0, s1, y + 0.95, f1);
    f.col('#8e959c'); for (const [x, z] of [[s0 + 0.1, f0 + 0.1], [s1 - 0.1, f0 + 0.1], [s0 + 0.1, f1 - 0.1], [s1 - 0.1, f1 - 0.1]]) f.box(x - 0.04, y, z - 0.04, x + 0.04, y + 0.85, z + 0.04);
    f.col('#6f767d'); for (let z = f0 + 1; z < f1 - 0.8; z += 2.2) f.box(s0 + 0.3, y + 0.8, z, s1 - 0.3, y + 0.951, z + 1.4);
    f.col('#3a3f45'); for (const [x, z] of [[s0 - 0.2, f0 - 0.2], [s1 + 0.2, f0 - 0.2], [s0 - 0.2, f1 + 0.2], [s1 + 0.2, f1 + 0.2]]) f.cyl(x, z, 0.06, y, y + 3.3, 6);
    f.col('#2b5a8a'); f.box(s0 - 0.5, y + 3.3, f0 - 0.5, s1 + 0.5, y + 3.42, f1 + 0.5);
    f.col('#2f855a'); f.cyl(s1 + 0.25, (f0 + f1) / 2, 0.22, y + 0.6, y + 0.75, 10);
  }
}

// ------------------------------------------------------------------ names
/**
 * The dock's words — its name on the entrance sign (to the road), the store's on its porch board, BOAT RAMP, WEIGH-IN,
 * FUEL — as one mesh: every line in one canvas, a quad each (one draw call for all of them).
 */
function dockSigns(m, words) {
  const K = DOCKS[m.kind], G = -0.05, E = K.roadEnd, Wr = waterOf(m) - m.y, R = K.ramp, items = [];
  items.push({ text: (m.name || 'Marina').toUpperCase(), w: 4.4, h: 0.42, s: E.s - 3.5, f: E.f - 7.1, y: G + 1.0, face: 1 });
  items.push({ text: (m.name || 'Marina').toUpperCase(), w: 4.4, h: 0.42, s: E.s - 4.7, f: E.f - 7.1, y: G + 1.0, face: -1 });
  items.push(...words);
  items.push({ text: 'BOAT RAMP', w: 1.9, h: 0.34, s: R.top + 1.24, f: R.f0 - 2.2, y: G + 2.05, face: 1 });
  if (K.plan.weigh) items.push({ text: 'WEIGH-IN', w: 1.8, h: 0.26, s: K.plan.weigh[0] - 0.13, f: K.plan.weigh[1], y: G + 3.38, face: -1 });
  const kiosk = K.walls.find(w => w[4] > 2);
  if (kiosk) items.push({ text: 'FUEL', w: 2.2, h: 0.36, s: kiosk[0] - 0.33, f: (kiosk[1] + kiosk[3]) / 2, y: Wr + kiosk[5] + kiosk[4] - 0.05, face: -1 });
  const fingers = K.decks.filter(d => d.kind === 'finger');
  for (const slip of K.slips) {
    // One marker per berth, on the shore-power box beside it. Keep the
    // final box at the end of the dock clear rather than labelling a sixth slip.
    const d = fingers.findLast(d => d.f1 < slip.f);
    if (d) for (const face of [1, 0]) items.push({ text: slip.id.toUpperCase(), w: .216, h: .167,
      s: d.s1 - .35 + (face === 1 ? .153 : 0), f: d.f0 + .035 + (face === 0 ? .118 : 0), y: Wr + d.y0 + .807, face });
  }
  const px = Math.min(72, Math.floor(2048 / items.length)), c = document.createElement('canvas'), g = c.getContext('2d'), font = `700 ${Math.round(px * 0.74)}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
  const fontOf = it => it.title ? `900 ${Math.floor(px * .82)}px Georgia, serif` : font;
  const widths = items.map(it => {
    g.font = fontOf(it);
    return Math.ceil(g.measureText(it.text).width + px * 0.6);
  });
  c.width = Math.min(2048, Math.max(...widths)); c.height = px * items.length;
  g.font = font; g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  items.forEach((it, k) => {
    const x = Math.min(c.width, widths[k]) / 2, y = px * (k + .54);
    g.font = fontOf(it);
    if (it.title) {
      g.fillStyle = '#0c222c';
      g.fillText(it.text, x + 2, y + 3, c.width);
    }
    g.fillStyle = it.color || '#fff';
    g.fillText(it.text, x, y, c.width);
  });
  const pos = [], uv = [], idx = [];
  items.forEach((it, k) => {
    const aspect = Math.min(c.width, widths[k]) / px, ww = Math.min(it.w, it.h * aspect), hh = ww / aspect;
    const p = toWorldAt(m, it.s, it.f), yaw = m.rot + it.face * Math.PI / 2, ax = Math.cos(yaw), az = -Math.sin(yaw), y = m.y + it.y;
    const u1 = Math.min(c.width, widths[k]) / c.width, v0 = 1 - (k + 1) / items.length, v1 = 1 - k / items.length, b = pos.length / 3;
    for (const [sx, sy, u, v] of [[-1, -1, 0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, 0, v1]]) { pos.push(p.x + ax * sx * ww / 2, y + sy * hh / 2, p.z + az * sx * ww / 2); uv.push(u, v); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  mesh.renderOrder = 3; mesh.name = 'dock-signs';
  return mesh;
}

// ------------------------------------------------------------------ building and keeping them
/**
 * A marina's basin is a harbour (2026-10-15 — the product owner: the boats in it "go down when the wave comes up"): the
 * surf rolled through it as the beach it was, out of step with the boats, and drove them on to the quay. Its water —
 * the basin, the slips and the ramp — is sheltered (render/water.js setCalm): no surf, the swell cut down. The nearest
 * few marinas to the camera.
 */
let harbours = [];
function calmNear() {
  const c = app.stage.camera.position;
  setCalm(harbours.map(h => [Math.hypot(h.x - c.x, h.z - c.z), h]).sort((a, b) => a[0] - b[0]).slice(0, CALM_N).map(e => e[1]));
}
function build() {
  dirty = false;
  const list = modulesOf(S.world).filter(m => DOCKS[m.kind] && Number.isFinite(m.y)), keep = new Set();
  harbours = list.filter(m => DOCKS[m.kind].water === 'sea').map(m => { const B = DOCKS[m.kind].basin, R = rampOf(m); return { x: m.x, z: m.z, rot: m.rot, s0: B.s0 + 6, s1: 1, f0: Math.min(B.f0, R.f0), f1: B.f1 + 2 }; });
  calmNear();
  for (const m of list) {
    const key = `${m.id}:${m.kind}:${m.x}:${m.z}:${m.rot}:${m.y}:${m.wy}:${m.name}`; keep.add(key);
    if (meshes.has(key)) continue;
    const T = app.terrain, at = (s, fz) => { const p = toWorldAt(m, s, fz); return (T?.pointHeight(p.x, p.z) ?? m.y) - m.y; };
    const plants = new Plantings(null, m), words = [];
    const mesh = new THREE.Mesh(dockGeometry(m, at, plants, words), gmat); mesh.receiveShadow = true; mesh.castShadow = true; mesh.name = `dock-${m.id}`;
    mesh.add(modulePaving(DOCKS[m.kind].plan.surfaces, m));
    const signs = dockSigns(m, words); signs.matrixAutoUpdate = false;   // (in world coordinates: the dock's mesh is not moved)
    mesh.add(signs);
    mesh.userData.at = { x: m.x, z: m.z }; mesh.userData.rocks = rocks;
    plants.attach(mesh);
    meshes.set(key, mesh); group.add(mesh);
  }
  for (const [key, mesh] of meshes) if (!keep.has(key)) unbuild(key, mesh);
  // Bake the harbour lights with the street lights, including the smaller pools
  // on the gangway approach and the pontoon. No extra per-frame lights.
  setLampHeads('docks', list.flatMap(m => {
    const K = DOCKS[m.kind];
    return [
      ...[-1, 1].map(d => ({ ...toWorldAt(m, K.store.s0 - 1.5, K.door.f + d * 2.5), r: 5.6, k: .9 })),
      ...K.plan.lamps.map(([s, z]) => ({ ...toWorldAt(m, s + .62, z), r: 10, k: .75 })),
      ...pierLights(K).map(([s, z]) => ({ ...toWorldAt(m, s + .62, z), r: 8, k: .66 })),
      ...K.decks.filter(d => d.kind === 'finger').map(d => ({ ...toWorldAt(m, d.s1 - .35, d.f0 + .035), r: 3.4, k: .42 })),
    ];
  }));
}
function unbuild(key, mesh) { mesh.plants.dispose(); group.remove(mesh); mesh.geometry.dispose(); for (const c of mesh.children) { c.geometry.dispose(); c.material.map?.dispose(); c.material.dispose(); } meshes.delete(key); }
/** Every dock built again on the next frame (the ground changed under them). */
function drop() { for (const [key, mesh] of [...meshes]) unbuild(key, mesh); }
let farCheck = 0;
function prepare() {
  if (dirty && S.world && (app.terrain?.ground || !modulesOf(S.world).length)) {
    build(); slips = boatSlips(S.world);
  }
}
function update(dt, now) {
  prepare();
  if (!S.world || dirty) return;
  if (slips.length) { waterMarks(app.stage); mooredBoats((now ?? performance.now()) / 1000); }   // (the water lapping at them: its marks)
  if (performance.now() - farCheck < 500 || !meshes.size) return;
  farCheck = performance.now();
  if (harbours.length > CALM_N) calmNear();
  const c = app.stage.camera.position;
  for (const mesh of meshes.values()) {
    mesh.visible = Math.hypot(mesh.userData.at.x - c.x, mesh.userData.at.z - c.z) < FAR;
    if (mesh.visible) mesh.plants.update(app.stage);
  }
}
