// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Art Center world module's grounds (shared/artcenter-layout.js; the museum itself is a real building in white stone,
// drawn as buildings are — render/buildings.js style 'museum' — its halls inside as any floor) and the architecture added
// to it (the product owner, 2026-12-03: "more flare ... not one giant square building ... amazing at night too"): the
// glass prism you walk in by, rising over the roofline, its edges lights; the wing of a roof over the forecourt, fixed
// under the roofline; a wave of fins down the west wing; the museum's roofline and corners drawn in light — pale metal by
// day, colours drifting along them after dark (render/mats.js light 11); the banners naming what is on (GET
// /api/art/shows: the shows open in its halls, else the next, else its name; changed as they change); the forecourt's
// paving with lines of light to the way in, the fountain (render/art-fountain.js), the planted beds; the car park and the
// drive; the dark name block by the road. Built in code in the module's own frame (s across, f along: FB's x and z), one
// mesh an Art Center.
import * as THREE from 'three';
import { Plantings } from './urban-plants.js';
import { S, bus } from '../core/state.js';
import { getJSON } from '../core/net.js';
import { FB } from './furniture.js';
import { makeFurnMat } from './mats.js';
import { lettering } from './airport.js';
import { modulesOf } from '/shared/world-modules.js';
import { toWorldAt } from '/shared/airport-layout.js';
import { ARTC_HALL, ARTC_PRISM, prismFrontS, ARTC_CANTILEVER, ARTC_FINS, ARTC_BANNERS, ARTC_FOUNTAIN, ARTC_BEDS, ARTC_PARKING, ARTC_DRIVE, ARTC_ROAD_END, ARTC_BOARD, ARTC_SURFACES } from '/shared/artcenter-layout.js';
import { FLOOR_H } from '/shared/constants.js';
import { arrivalSpec } from '/shared/module-arrival.js';
import { setLampHeads } from './lamp-light.js';
import { fountainStone, fountainWater } from './art-fountain.js';
import { lerp3, pane, solid } from './geom-kit.js';

const SURF = { paving: '#d6d1c6', asphalt: '#4a4f55' };
const BRONZE = '#6f5a3e', STONE = '#e6e1d6', SLAB = '#f3f1ec';
const FAR = 2600;
let app = null, group = null, gmat = null, glassMat = null, dirty = true, shows = [], showsAt = 0, showsBusy = false;
const built = new Map();   // key → { mesh, banners: [Mesh], at, b (its museum's building index) }

export function init(a) {
  app = a;
  group = new THREE.Group(); group.name = 'art-centers'; a.stage.scene.add(group);
  gmat = makeFurnMat({ lit: true }); gmat.polygonOffset = true; gmat.polygonOffsetFactor = -1; gmat.polygonOffsetUnits = -4;
  glassMat = makeFurnMat({ glass: true });
  for (const k of ['wmods', 'terrain', 'roads', 'world']) bus.on(k, () => { dirty = true; });
  bus.on('msg:art', () => { showsAt = 0; });   // (a show opened, closed or changed somewhere: its banners asked again)
  bus.on('hello', () => { showsAt = 0; });
  bus.on('frame', update);
}

// ------------------------------------------------------------------ the grounds and the built things on them
function grounds(m, plants) {
  const f = new FB(), G = -0.05, P0 = G - 0.02, P1 = G + 0.015, M1 = G + 0.03;
  f.push(m.x, m.y, m.z, m.rot);
  for (const [s0, f0, s1, f1, kind] of ARTC_SURFACES) if (SURF[kind]) { f.col(SURF[kind]); f.box(s0, P0, f0, s1, P1, f1, 'b'); }
  // the forecourt's pavers: a light grid of joints
  f.col('#c4beb1');
  for (let s = ARTC_HALL.s1 + 2; s < ARTC_PARKING.s0; s += 2) f.box(s - 0.02, P1, ARTC_PARKING.f0, s + 0.02, M1 - 0.008, ARTC_PARKING.f1, 'b');
  // the car park's bays and the drive's dashes
  const park = ARTC_PARKING; f.col('#eceae4');
  // (the near row: none across the walkway from the aisle to the way in — shared/module-arrival.js — its zebra instead)
  const ways = arrivalSpec('artcenter').walkways, inWay = (s0, fz) => ways.some(([a, b, c, d]) => s0 >= a - 0.01 && s0 < c && fz > b + 0.01 && fz < d - 0.01);
  for (const [s0, s1] of park.rows) for (let fz = park.f0; fz <= park.f1 + 0.01; fz += park.bay) {
    if (s0 >= park.aisle[1] && fz > ARTC_DRIVE.f0 - 0.01 && fz < ARTC_DRIVE.f1 + 0.01) continue;
    if (inWay(s0, fz)) continue;
    f.box(s0 + 0.3, P1, fz - 0.06, s1 - 0.3, M1, fz + 0.06, 'b');
  }
  for (const [a, b, c, d] of ways) for (let s = a + 0.3; s < c - 0.35; s += 0.9) f.box(s, P1, b + 0.3, s + 0.45, M1, d - 0.3, 'b');
  for (let sz = park.aisle[1] + 1; sz < ARTC_ROAD_END.s - 1; sz += 4) f.box(sz, P1, ARTC_ROAD_END.f - 0.07, sz + 2, M1, ARTC_ROAD_END.f + 0.07, 'b');
  f.col('#b9b4a8'); f.box(park.s0 - 0.25, P1, park.f0, park.s0, P1 + 0.12, park.f1, 'b');   // the kerb
  // light lines set in the paving, leading from the drive to the way in (lit after dark)
  const PR = ARTC_PRISM, front0 = prismFrontS(0);
  f.col('#fff1d6', 0, 2);
  for (const fz of [-PR.gap - 0.5, PR.gap + 0.5]) f.box(front0 + 0.8, P1, fz - 0.04, ARTC_PARKING.s0 - 0.8, M1 + 0.004, fz + 0.04, 'b');
  // the fountain (its water: a mesh of its own — render/art-fountain.js)
  f.push(ARTC_FOUNTAIN.s, G, ARTC_FOUNTAIN.f); fountainStone(f); f.pop();
  // the planted beds: a low stone kerb, soil, trees
  for (const [k, B] of ARTC_BEDS.entries()) {
    f.col(STONE); f.box(B.s0 - 0.3, G, B.f0 - 0.3, B.s1 + 0.3, G + 0.45, B.f1 + 0.3, 'b');
    f.col('#4d5b36'); f.box(B.s0, G + 0.3, B.f0, B.s1, G + 0.5, B.f1, 'b');
    const n = Math.max(1, Math.round((B.f1 - B.f0) / 3.5));
    for (let i = 0; i < n; i++) {
      const z = B.f0 + (B.f1 - B.f0) * (i + 0.5) / n;
      plants.add('tree', (B.s0 + B.s1) / 2, G + 0.5, z, k * 7 + i, '#5d8a45', .8);
    }
  }
  prism(f, G);
  wing(f);
  fins(f);
  edges(f);
  // the name block by the drive, facing the road: a dark slab on a line of light (its letters: extras), a red blade at its end
  const NB = ARTC_BOARD, n0 = NB.f - NB.w / 2, n1 = NB.f + NB.w / 2;
  f.col('#fff1d6', 0, 2); f.box(NB.s - NB.d / 2 + 0.06, G, n0 + 0.06, NB.s + NB.d / 2 - 0.06, G + 0.1, n1 - 0.06);
  f.col('#24272c'); f.box(NB.s - NB.d / 2, G + 0.1, n0, NB.s + NB.d / 2, G + NB.h, n1);
  f.col(BRONZE); f.box(NB.s - NB.d / 2 - 0.01, G + NB.h, n0 - 0.01, NB.s + NB.d / 2 + 0.01, G + NB.h + 0.06, n1 + 0.01);
  f.col('#7a2e2a'); f.box(NB.s - 0.14, G, n0 - 0.75, NB.s + 0.14, G + NB.h + 1.3, n0 - 0.12);
  f.col('#cfd6dc', 0, 11); f.box(NB.s + 0.14, G + 0.1, n0 - 0.47, NB.s + 0.17, G + NB.h + 1.2, n0 - 0.4);
  // lamp posts along the drive
  for (const [s, fz] of driveLamps()) {
    f.col('#2b2d31'); f.box(s - 0.08, G, fz - 0.08, s + 0.08, G + 4.2, fz + 0.08);
    f.col('#fff1d0', 0, 1.2); f.box(s - 0.2, G + 4.2, fz - 0.2, s + 0.2, G + 4.35, fz + 0.2);
  }
  f.pop();
  return f.build();
}

// ------------------------------------------------------------------ the museum's architecture
/** The glass prism (shared/artcenter-layout.js ARTC_PRISM): square in plan; its roof four facets meeting along a crest
 *  that climbs from its front to far over the museum's roofline; its front leaning out, the way in open at its middle.
 *  Its sides braced in diamonds; its edges and crest are lights (pale metal by day, colours drifting after dark); a warm
 *  glow inside it after dark (a second skin lit only then: render/mats.js light 7). */
function prism(f, G) {
  const P = ARTC_PRISM, s0 = P.s0, fs = prismFrontS, at = (s, y, fz) => [s, G + y, fz];
  const fr = (fz, y) => at(fs(y), y, fz);
  const A = at(s0, P.back[0], P.f0), B = at(s0, P.back[1], P.f1), D = fr(P.f0, P.front[0]), C = fr(P.f1, P.front[1]);
  const R1 = at(s0, P.ridge.back[1], P.ridge.back[0]), R2 = fr(P.ridge.front[0], P.ridge.front[1]);
  const BW = at(s0, 0, P.f0), BE = at(s0, 0, P.f1), FW = fr(P.f0, 0), FE = fr(P.f1, 0);
  const rf = P.ridge.front[0], yTop = fz => fz <= rf ? P.front[0] + (P.ridge.front[1] - P.front[0]) * (fz - P.f0) / (rf - P.f0) : P.ridge.front[1] + (P.front[1] - P.ridge.front[1]) * (fz - rf) / (P.f1 - rf);
  const roofY = ARTC_HALL.h + 0.95;   // (the museum's parapet: its glass back rises from there)
  const faces = [
    [BW, FW, D, A], [BE, FE, C, B],                                                   // its sides
    [A, R1, R2], [A, R2, D], [R1, B, C], [R1, C, R2],                                 // its roof: four facets
    [at(s0 + 0.01, roofY, P.f0), at(s0 + 0.01, roofY, P.f1), [B[0] + 0.01, B[1], B[2]], [R1[0] + 0.01, R1[1], R1[2]], [A[0] + 0.01, A[1], A[2]]],   // over the roofline
    [FW, fr(-P.gap, 0), fr(-P.gap, yTop(-P.gap)), D], [fr(P.gap, 0), FE, C, fr(P.gap, yTop(P.gap))],          // its front either side of the way in
    [fr(-P.gap, P.door), fr(P.gap, P.door), fr(P.gap, yTop(P.gap)), R2, fr(-P.gap, yTop(-P.gap))],             // over it
  ];
  // (its glass plain — not a lantern's, lit after dark: a dozen faces of it stacked in any view glared white — and a skin
  // inside it the warm light of the lobby within after dark, an amber its layers add up to without washing out)
  f.glass('#cfe3e9'); for (const q of faces) pane(f, q);
  f.glass('#d9955a', 7); for (const q of faces) pane(f, q);
  // mullions: graphite; the sides braced in diamonds, a transom at the first floor's height
  f.col('#2c2f33');
  const bl = (Q, u, v) => lerp3(lerp3(Q[0], Q[1], u), lerp3(Q[3], Q[2], u), v);
  for (const Q of [[BW, FW, D, A], [BE, FE, C, B]]) {
    const n = 4;
    for (let i = 0; i < n; i++) { f.rod(bl(Q, i / n, 0), bl(Q, (i + 1) / n, 1), 0.04, 4); f.rod(bl(Q, (i + 1) / n, 0), bl(Q, i / n, 1), 0.04, 4); }
    for (let i = 1; i < n; i++) f.rod(bl(Q, i / n, 0), bl(Q, i / n, 1), 0.03, 4);
  }
  f.rod(at(s0, FLOOR_H, P.f0), fr(P.f0, FLOOR_H), 0.04, 4); f.rod(at(s0, FLOOR_H, P.f1), fr(P.f1, FLOOR_H), 0.04, 4);
  for (const fz of [-6.6, -4.2, 4.2, 6.6]) f.rod(fr(fz, 0), fr(fz, yTop(fz)), 0.035, 4);
  for (const fz of [-P.gap, P.gap]) f.rod(fr(fz, 0), fr(fz, yTop(fz)), 0.05, 4);
  f.rod(fr(-P.gap, P.door), fr(P.gap, P.door), 0.06, 4);
  f.rod(fr(P.f0, FLOOR_H), fr(-P.gap, FLOOR_H), 0.04, 4); f.rod(fr(P.gap, FLOOR_H), fr(P.f1, FLOOR_H), 0.04, 4);
  f.rod(A, R2, 0.045, 4); f.rod(R1, C, 0.045, 4);   // the roof's folds
  f.col('#3a3e43'); f.box(fs(0) - 0.12, G, -P.gap, fs(0) + 0.12, G + 0.03, P.gap);   // the threshold
  // its edges and its crest: lights
  f.col('#cfd6dc', 0, 11);
  for (const [a, b] of [[A, R1], [R1, B], [B, C], [C, R2], [R2, D], [D, A], [R1, R2], [FW, D], [FE, C], [BW, A], [BE, B]]) f.rod(a, b, 0.07, 6);
}
/** The wing of a roof over the forecourt's east side (ARTC_CANTILEVER): fixed to the museum's face under its roofline,
 *  tapering and rising to its tip; lights along its free edges, light lines under it. */
function wing(f) {
  const C = ARTC_CANTILEVER, R = C.root, T = C.tip;
  const b = [[R.s, R.y0, R.f0], [R.s, R.y0, R.f1], [T.s, T.y0, T.f1], [T.s, T.y0, T.f0]], t = [[R.s, R.y1, R.f0], [R.s, R.y1, R.f1], [T.s, T.y1, T.f1], [T.s, T.y1, T.f0]];
  f.col(SLAB); solid(f, b.map(p => [p[0] + 0.02, p[1], p[2]]), t.map(p => [p[0] + 0.02, p[1], p[2]]));
  f.col('#cfd6dc', 0, 11);
  for (const [p, q] of [[b[3], b[2]], [b[0], b[3]], [b[1], b[2]]]) f.rod([p[0], p[1] + 0.02, p[2]], [q[0], q[1] + 0.02, q[2]], 0.05, 6);
  f.col('#fff1d6', 0, 2);   // under it: lines of light along it
  for (const sx of [-3, 0, 3]) {
    const u = (sx - R.s) / (T.s - R.s), y = R.y0 + (T.y0 - R.y0) * u, f0 = R.f0 + (T.f0 - R.f0) * u, f1 = R.f1 + (T.f1 - R.f1) * u;
    f.box(sx - 0.05, y - 0.04, f0 + 0.6, sx + 0.05, y - 0.005, f1 - 0.6);
  }
}
/** The fins down the front's west wing (ARTC_FINS): each turned a little more towards the middle of the run, then less;
 *  standing off the museum's face on brackets, over its roofline; a light down each one's outer edge. */
function fins(f) {
  const Fn = ARTC_FINS, h = Fn.y1 - Fn.y0, sc = ARTC_HALL.s1 + Fn.off;
  for (let k = 0; k < Fn.n; k++) {
    const u = k / (Fn.n - 1), fz = Fn.f0 + (Fn.f1 - Fn.f0) * u, turn = Fn.turn * Math.sin(Math.PI * u) * (0.6 + 0.4 * u);
    f.push(sc, Fn.y0, fz, turn);
    f.col(SLAB); f.box(-Fn.depth / 2, 0, -Fn.t / 2, Fn.depth / 2, h, Fn.t / 2);
    f.col('#cfd6dc', 0, 11); f.box(Fn.depth / 2, 0.1, -0.035, Fn.depth / 2 + 0.03, h - 0.1, 0.035);
    f.pop();
    f.col('#5a5d62');   // its brackets back to the wall
    for (const y of [Fn.y0 + 1.2, Fn.y0 + h - 2.2]) f.box(ARTC_HALL.s1, y, fz - 0.03, sc - 0.3, y + 0.08, fz + 0.03);
  }
}
/** The museum's edges drawn in light: its roofline all round and its corners (the prism and the fins have their own). */
function edges(f) {
  const H = ARTC_HALL, y1 = H.h + 0.95, s0 = H.s0, s1 = H.s1, f0 = H.f0, f1 = H.f1, e = 0.05, P = ARTC_PRISM;
  f.col('#cfd6dc', 0, 11);
  f.box(s1, y1 - 0.07, f0, s1 + e, y1, P.f0 - 0.2); f.box(s1, y1 - 0.07, P.f1 + 0.2, s1 + e, y1, f1);   // the front
  f.box(s0 - e, y1 - 0.07, f0, s0, y1, f1);                                                          // the back
  f.box(s0, y1 - 0.07, f0 - e, s1, y1, f0); f.box(s0, y1 - 0.07, f1, s1, y1, f1 + e);                // the ends
  for (const [s, fz] of [[s0, f0], [s0, f1], [s1, f0], [s1, f1]]) f.box(s - 0.04, 0.15, fz - 0.04, s + 0.04, y1, fz + 0.04);   // the corners
}

// ------------------------------------------------------------------ banners: what is on
function bannerTexture(lines, k) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 1024;
  const g = c.getContext('2d'), col = ['#7a2e2a', '#24384a', '#2f4a3a'][k % 3];
  g.fillStyle = col; g.fillRect(0, 0, 256, 1024);
  g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(20, 40, 216, 3); g.fillRect(20, 981, 216, 3);
  g.save(); g.translate(128, 512); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.textBaseline = 'middle';
  const fit = (t, px, max) => { let s = String(t || ''); g.font = `700 ${px}px system-ui, sans-serif`; while (s.length > 2 && g.measureText(s).width > max) s = s.slice(0, -2) + '…'; return s; };
  g.fillStyle = '#ffffff';
  g.font = '600 34px system-ui, sans-serif'; g.fillText(fit(lines[0], 34, 880), 0, -62);
  g.fillText(fit(lines[1], 92, 900), 0, 10);
  g.font = '500 30px system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillText(fit(lines[2], 30, 880), 0, 80);
  g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
/** The banners' words for an Art Center whose museum is building b: its shows open now (else the next), else its name. */
function bannerLines(m, b, k) {
  const at = shows.filter(s => s.b === b), now = at.filter(s => s.status === 'open'), next = at.filter(s => s.status === 'upcoming');
  const pick = now.length ? now[k % now.length] : next[k % Math.max(1, next.length)];
  if (!pick) return ['WELCOME TO', String(m.name || 'Art Center').toUpperCase(), 'ART CENTER'];
  const d = new Date(pick.status === 'open' ? pick.ends : pick.starts).toLocaleDateString([], { month: 'short', day: 'numeric' });
  return [pick.status === 'open' ? 'NOW SHOWING' : 'COMING SOON', pick.title, `${pick.host} · ${pick.status === 'open' ? 'until' : 'from'} ${d}`];
}
function paintBanners(bt, m) {
  bt.banners.forEach((mesh, k) => {
    const lines = bannerLines(m, bt.b, k), key = lines.join('|');
    if (mesh.userData.key === key) return;
    mesh.userData.key = key;
    mesh.material.map?.dispose(); mesh.material.map = bannerTexture(lines, k); mesh.material.needsUpdate = true;
  });
}
function extras(m, mesh) {
  const put = (o, s, fz, y, face) => { const p = toWorldAt(m, s, fz); o.position.set(p.x, m.y + y, p.z); o.rotation.y = m.rot + face * Math.PI / 2; mesh.add(o); return o; };
  // its name; under it what it is, unless its name says so
  const name = String(m.name || 'Art Center').toUpperCase(), said = /\bART\s+CENT(ER|RE)\b/.test(name);
  put(lettering(name, ARTC_BOARD.w - 1, 0.55), ARTC_BOARD.s + ARTC_BOARD.d / 2 + 0.02, ARTC_BOARD.f, said ? 0.85 : 0.95, 1);
  if (!said) put(lettering('ART CENTER', ARTC_BOARD.w - 3, 0.3), ARTC_BOARD.s + ARTC_BOARD.d / 2 + 0.02, ARTC_BOARD.f, 0.45, 1);
  return ARTC_BANNERS.map(Bn => {
    const h = Bn.y1 - Bn.y0, bm = new THREE.Mesh(new THREE.PlaneGeometry(Bn.w, h), new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }));
    return put(bm, ARTC_HALL.s1 + 0.35, Bn.f, Bn.y0 + h / 2, 1);
  });
}

/** The lamp posts along its drive: [s, f]. */
function driveLamps() { const out = []; for (const fz of [ARTC_DRIVE.f0 - 1.2, ARTC_DRIVE.f1 + 1.2]) for (let s = ARTC_PARKING.s1 + 3; s < ARTC_ROAD_END.s - 2; s += 7) out.push([s, fz]); return out; }
// ------------------------------------------------------------------ built and kept
function build() {
  dirty = false;
  const list = modulesOf(S.world).filter(m => m.kind === 'artcenter' && Number.isFinite(m.y)), keep = new Set();
  for (const m of list) {
    const key = `${m.id}:${m.x}:${m.z}:${m.rot}:${m.y}:${m.name}`; keep.add(key);
    if (built.has(key)) continue;
    const plants = new Plantings(null, m);
    const G = grounds(m, plants), mesh = new THREE.Mesh(G.geo, gmat); mesh.receiveShadow = true; mesh.castShadow = true; mesh.name = `artcenter-${m.id}`;
    if (G.glass) mesh.add(new THREE.Mesh(G.glass, glassMat));
    // the fountain's water (its show: render/art-fountain.js)
    const FW = fountainWater(), w = new THREE.Mesh(FW.geo, FW.mat), c = toWorldAt(m, ARTC_FOUNTAIN.s, ARTC_FOUNTAIN.f);
    w.position.set(c.x, m.y - 0.05, c.z); w.rotation.y = m.rot; w.renderOrder = 2; w.castShadow = false; w.receiveShadow = false; mesh.add(w);
    const bt = { mesh, banners: extras(m, mesh), at: { x: m.x, z: m.z }, b: Number.isInteger(m.terminal) ? m.terminal : -1, m };
    paintBanners(bt, m);
    plants.attach(mesh);
    built.set(key, bt); group.add(mesh);
  }
  for (const [key, b] of built) if (!keep.has(key)) {
    b.mesh.plants.dispose();
    group.remove(b.mesh); b.mesh.geometry.dispose();
    b.mesh.traverse(c => { if (c === b.mesh) return; if (c.geometry !== fountainWater().geo) c.geometry?.dispose(); if (c.material && c.material !== glassMat && c.material !== fountainWater().mat) { c.material.map?.dispose(); c.material.dispose(); } });
    built.delete(key);
  }
  // (its lamps' light on the ground after dark: render/lamp-light.js)
  setLampHeads('artcenter', list.flatMap(m => driveLamps().map(([s, fz]) => ({ ...toWorldAt(m, s, fz), r: 9, k: 0.7 }))));
}
async function loadShows() {
  if (showsBusy) return;
  showsBusy = true; showsAt = performance.now();
  try { shows = (await getJSON('/api/art/shows')).shows || []; for (const bt of built.values()) paintBanners(bt, bt.m); } catch { /* the next try */ } finally { showsBusy = false; }
}
function update() {
  if (dirty) { if (!app.terrain?.ground && modulesOf(S.world).some(m => m.kind === 'artcenter')) return; build(); }
  if (!built.size) return;
  const c = app.stage.camera.position;
  let near = false;
  for (const b of built.values()) {
    b.mesh.visible = Math.hypot(b.at.x - c.x, b.at.z - c.z) < FAR;
    if (b.mesh.visible) b.mesh.plants.update(app.stage);
    near ||= b.mesh.visible;
  }
  if (near && performance.now() - showsAt > (showsAt ? 120000 : 0)) loadShows();   // (what is on: when one is in sight, every 2 minutes, at once after a change)
}
