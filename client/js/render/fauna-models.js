// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Animals for the wildlife (WP4.17, wp4-world-spec.md §6.3; reshaped for the design review 2026-10-03: "animals need to be
// more detailed, they look too blocky ... this is a brand new style"), built from code (nothing to license) as smooth,
// rounded forms — bodies, necks, legs and tails swept along their lines with tapering girths, heads with muzzles, ears
// and horns, markings painted on — and animated in the vertex shader from per-instance state, so each species is one
// instanced draw call. Every vertex carries its part (aPart): 0 body, 1 left wing, 2 right wing, 3–6 legs (front-left,
// front-right, back-left, back-right), 7 head (and neck), 8 tail, 9 tucked feet / ears / moving pincer; and a marking (aTone: rgb, amount — how far the
// instance's colour gives way to it; amount −1 paints patches). Each instance carries aAnim = (phase, rate, mode,
// extra): modes 0 rest, 1 walk, 2 run, 3 fly (built bird: 3.5 glide → 4 folded), 4 glide, 5 swim, 6 hop, 7 glow; extra = posture / light pulse for ambient actors,
// hip height for shared fallback models. Forward is +x, up +y. For the rabbit and crab x is integral
// travel in cycles, y is the current (eased) stride in local units. Their poses never re-time on a speed change.
import * as THREE from 'three';
import { GU } from './scene.js';

const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/**
 * A tube swept along points [[x, y, z, r, ry?], ...] (ry: a vertical radius for an oval section), seg sides, its ends
 * rounded shut. Smooth (indexed) geometry.
 */
function tube(pts, seg = 10, caps = true) {
  const P = pts.map(p => V(p[0], p[1], p[2])), n = P.length, pos = [], idx = [];
  let up = V(0, 1, 0);
  const frames = P.map((p, i) => {
    const t = P[Math.min(n - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize();
    if (Math.abs(t.dot(up)) > 0.9) up = V(1, 0, 0);
    const side = V().crossVectors(t, up).normalize(), u = V().crossVectors(side, t).normalize();
    return { t, side, u };
  });
  for (let i = 0; i < n; i++) {
    const { side, u } = frames[i], r = pts[i][3], ry = pts[i][4] ?? r;
    for (let k = 0; k < seg; k++) { const a = k / seg * TAU, c = Math.cos(a), s = Math.sin(a); pos.push(P[i].x + side.x * c * r + u.x * s * ry, P[i].y + side.y * c * r + u.y * s * ry, P[i].z + side.z * c * r + u.z * s * ry); }
  }
  for (let i = 0; i + 1 < n; i++) for (let k = 0; k < seg; k++) { const a = i * seg + k, b = i * seg + (k + 1) % seg, c = a + seg, d = b + seg; idx.push(a, c, b, b, c, d); }
  if (caps) for (const [i, dir] of [[0, -1], [n - 1, 1]]) {
    const o = pos.length / 3, t = frames[i].t, r = Math.min(pts[i][3], pts[i][4] ?? pts[i][3]) * 0.6;
    pos.push(P[i].x + t.x * dir * r, P[i].y + t.y * dir * r, P[i].z + t.z * dir * r);
    for (let k = 0; k < seg; k++) { const a = i * seg + k, b = i * seg + (k + 1) % seg; if (dir < 0) idx.push(o, a, b); else idx.push(o, b, a); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** An ellipsoid, smooth; optional lumps (wool). */
function blob(x, y, z, rx, ry, rz, w = 12, h = 8, lumps = 0) {
  const g = new THREE.SphereGeometry(1, w, h);
  if (lumps) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i), k = 1 + lumps * Math.sin(vx * 9.1 + vy * 3.3) * Math.sin(vy * 8.7 + vz * 2.9) * Math.sin(vz * 9.7 + vx * 4.1); p.setXYZ(i, vx * k, vy * k, vz * k); } }
  g.scale(rx, ry, rz).translate(x, y, z); g.deleteAttribute('uv'); g.computeVertexNormals();
  return g;
}
/**
 * A flat leaf-like plate (wing, fin, ear, tail fan) from a polygon outline in the x–z plane, lifted to y; both faces.
 * Fanned from its centroid, or from c = [x, z] for an outline that isn't star-shaped about it (a notched fluke).
 */
function plate(outline, y = 0, camber = 0, c = null) {
  const pos = [], idx = [], n = outline.length;
  let cx = 0, cz = 0; for (const [x, z] of outline) { cx += x / n; cz += z / n; }
  if (c) [cx, cz] = c;
  pos.push(cx, y + camber, cz);
  for (const [x, z] of outline) pos.push(x, y, z);
  for (let k = 0; k < n; k++) idx.push(0, 1 + k, 1 + (k + 1) % n);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** Tag a part: its id and marking (rgb, amount; amount −1 = patches). */
function part(g, id, tone = [1, 1, 1, 0]) {
  const n = g.attributes.position.count;
  g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(id), 1));
  const t = new Float32Array(n * 4); for (let i = 0; i < n; i++) t.set(tone, i * 4);
  g.setAttribute('aTone', new THREE.BufferAttribute(t, 4));
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g;
}
function merge(parts) {
  let n = 0, m = 0; for (const g of parts) { n += g.attributes.position.count; m += g.index.count; }
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), prt = new Float32Array(n), tone = new Float32Array(n * 4), idx = new Uint32Array(m);
  let o = 0, q = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3); nrm.set(g.attributes.normal.array, o * 3); prt.set(g.attributes.aPart.array, o); tone.set(g.attributes.aTone.array, o * 4);
    const I = g.index.array; for (let i = 0; i < I.length; i++) idx[q + i] = I[i] + o;
    o += g.attributes.position.count; q += I.length;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('aPart', new THREE.BufferAttribute(prt, 1)); out.setAttribute('aTone', new THREE.BufferAttribute(tone, 4));
  out.setIndex(new THREE.BufferAttribute(n > 65535 ? idx : new Uint16Array(idx), 1));
  out.computeBoundingSphere();
  return out;
}
// markings
const HOOF = [0.13, 0.11, 0.1, 1], NOSE = [0.55, 0.42, 0.4, 0.85], HORN = [0.86, 0.8, 0.68, 1], EYE = [0.05, 0.05, 0.05, 1], DARK = [0.12, 0.1, 0.09, 0.85];
const SHADE = k => [k, k, k, -2];   // the coat a little darker (an underside, an inner ear, a folded wing)
const PATCH = [0.93, 0.91, 0.87, -1];

/** A leg from the hip down: upper and lower leg, the joint, a hoof (or a paw). */
function legPart(id, x, z, hip, r, bend = 0.06, hoof = HOOF, coat = [1, 1, 1, 0]) {
  return [
    part(tube([[x, hip + 0.18, z, r * 1.25], [x + bend * 0.4, hip * 0.62, z, r * 0.9], [x - bend * 0.3, hip * 0.5, z, r * 0.78], [x, hip * 0.16, z, r * 0.62], [x + 0.01, 0.04, z, r * 0.66]], 8), id, coat),
    part(tube([[x + 0.01, 0.07, z, r * 0.68], [x + 0.03, 0.0, z, r * 0.72]], 8), id, hoof),
  ];
}
const eyes = (x, y, z, r) => [part(blob(x, y, z, r, r, r, 6, 4), 7, EYE), part(blob(x, y, -z, r, r, r, 6, 4), 7, EYE)];
/** A fin with some thickness: two plates cambered apart (a lens), for fins seen edge-on (a dolphin nose-on). */
const fin = (outline, y, t, c) => [plate(outline, y, t, c), plate(outline, y, -t, c)];
/** Countershading on a smooth body (a dolphin): by each vertex's normal, the back toward `back`, the belly toward `belly`. */
function countershade(g, back, belly) {
  const N = g.attributes.normal, T = g.attributes.aTone;
  for (let i = 0; i < N.count; i++) {
    const ny = N.getY(i), b = Math.min(1, Math.max(0, (-ny - 0.1) / 0.45)), d = Math.min(1, Math.max(0, (ny - 0.2) / 0.5));
    if (b > 0) T.setXYZW(i, belly[0], belly[1], belly[2], belly[3] * b); else T.setXYZW(i, back[0], back[1], back[2], back[3] * d);
  }
  return g;
}

// Chord strips share a wrist and a continuous skin. Paint the covert panel and primary tips
// on it, rather than overlaying a second, intersecting plate. Sections are [span, leading x,
// trailing x]. The extra stations at the wrist let the hand lag the arm through a wingbeat.
function flightWing(id, side) {
  const crow = id === 'crow', gull = id === 'seagull', owl = id === 'owl';
  const rows = gull ? [[.08,.23,-.29],[.27,.17,-.34],[.49,.1,-.36],[.63,.14,-.27],[.73,.12,-.22],[.9,.035,-.19],[1.12,-.09,-.18],[1.22,-.16,-.18]]
    : owl ? [[.08,.26,-.44],[.26,.25,-.5],[.5,.24,-.53],[.68,.23,-.53],[.86,.18,-.5],[1.05,.1,-.4],[1.15,.0,-.28],[1.2,-.09,-.17]]
    : [[.08,.26,-.35],[.25,.22,-.37],[.44,.18,-.39],[.59,.16,-.38],[.76,.12,-.4],[.9,.06,-.38],[1.04,-.02,-.29],[1.11,-.105,-.15]];
  const pos = [], indices = [], tone = [];
  rows.forEach(([z, lead, trail], i) => {
    const u = i / (rows.length - 1);
    if (crow) { z *= 1.08; lead -= u * u * .08; trail -= u * .095; }
    // All four corners of a panel use the same paint convention. Interpolating from the
    // negative SHADE tag into a positive colour would put false dark seams along the edges.
    const edge = crow ? [.004,.005,.009,.53] : [.064,.027,.013,.54];
    const bar = crow ? [.034,.039,.078,.48] : owl ? [.74,.57,.33,.31] : [.86,.58,.29,.35];
    for (let k = 0; k <= 4; ++k) {
      const t = k / 4, j = pos.length / 3;
      const camber = .1 * (lead - trail) * Math.sin(Math.PI * t);
      pos.push(lead + t * (trail - lead), .08 + camber, side * z);
      const color = gull ? (i >= 6 ? [.033,.034,.044,.98] : [.56,.61,.68,.93])
        : i < 6 && (k === 1 || (k === 2 && i > 0 && i < 5)) ? bar : edge;
      tone.push(...color);
      if (i && k) indices.push(...(side > 0 ? [j-6,j-5,j-1,j-1,j-5,j] : [j-6,j-1,j-5,j-1,j,j-5]));
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(indices); g.computeVertexNormals();
  part(g, side > 0 ? 1 : 2);
  g.attributes.aTone.array.set(tone);
  return g;
}

function pectoral(root) {
  return [1,-1].map((s,i) => part(plate([[.236,root*s],[.134,(root+.125)*s],[.018,(root+.141)*s],[.124,root*s]],-.06,.014),1+i,SHADE(.78)));
}

function birdFeet(gull) {
  const y = gull ? -.296 : -.176, color = gull ? [.85,.75,.6,1] : DARK;
  return [1, -1].flatMap(s => [
    part(tube([[.02,-.065,.075*s,.02],[-.035,y,.082*s,.014]],5), 9, color),
    part(tube([[-.045,y,.082*s,.014],[.055,y,.095*s,.011]],4), 9, color),
  ]);
}

// Landmarks in the plane of travel. Build the rest shape and shader pivots from the same
// measurements. The fractional part tag distinguishes upper, lower (+.25), and foot (+.5).
const FRONT = [[.28,.39],[.17,.205],[.288,.06]];
const HIND = [[-.3,.34],[-.105,.205],[-.385,.077]];
const SIDE = [[.42,.30],[.795,.515],[.984,.016]];
const pivots = chain => chain.map(([x,y]) => `vec2(${x},${y})`).join(', ');

function paw(id, side, rear) {
  const [hip,knee,ankle] = rear ? HIND : FRONT;
  const z = (rear ? .217 : .135) * side;
  return [
    part(tube([ [...hip,z,rear ? .118 : .085], [...knee,z,rear ? .084 : .055] ],7), id),
    part(tube([ [...knee,z,rear ? .087 : .057], [...ankle,z,rear ? .053 : .045] ],7), id + .25),
    part(rear ? blob(-.258,.063,z,.202,.063,.074,8,6) : blob(.328,.044,z,.10,.044,.054,8,6), id + .5),
  ];
}

function crabLeg(side, k) {
  const id = (k % 2 === 0 ? 3 : 5) + (side > 0 ? 0 : 1);
  const x = .18 - k * .14;
  const at = (index, dx) => [x + dx, SIDE[index][1], SIDE[index][0] * side];
  const hip = at(0,0), knee = at(1,.08-k*.08), tip = at(2,.135-k*.13);
  return [
    part(tube([[...hip,.04],[...knee,.034]],5), id, SHADE(.9)),
    part(tube([[...knee,.034],[...tip,.013]],5), id + .25, SHADE(.9)),
    part(blob(...tip,.016,.016,.016,5,3), id + .5, SHADE(.86)),
  ];
}

/** Geometry per model, at unit size (scaled by the species' size per instance). */
export const MODELS = {
  cow: () => merge([
    // a deep barrel of a body, square hips, the belly hanging low; patches on some coats
    part(tube([[-0.86, 1.08, 0, 0.16, 0.2], [-0.74, 1.1, 0, 0.3, 0.34], [-0.45, 1.06, 0, 0.33, 0.4], [-0.05, 1.0, 0, 0.34, 0.42], [0.32, 1.02, 0, 0.32, 0.38], [0.62, 1.08, 0, 0.26, 0.3], [0.76, 1.12, 0, 0.16, 0.2]], 14), 0, PATCH),
    part(blob(-0.45, 0.66, 0, 0.16, 0.1, 0.13, 8, 6), 0, [0.86, 0.66, 0.62, 0.9]),   // udder
    // neck and head: long face sloping down to a broad, pale muzzle; ears out to the sides, short horns
    part(tube([[0.62, 1.14, 0, 0.2, 0.24], [0.88, 1.2, 0, 0.17, 0.2], [1.02, 1.22, 0, 0.15, 0.17]], 12), 7, PATCH),
    part(tube([[0.98, 1.27, 0, 0.13, 0.13], [1.14, 1.16, 0, 0.12, 0.12], [1.3, 1.02, 0, 0.1, 0.09]], 12), 7),
    part(blob(1.33, 1.0, 0, 0.09, 0.08, 0.1, 10, 7), 7, NOSE),
    part(blob(1.02, 1.28, 0.17, 0.05, 0.03, 0.12, 8, 5), 7, SHADE(0.85)), part(blob(1.02, 1.28, -0.17, 0.05, 0.03, 0.12, 8, 5), 7, SHADE(0.85)),
    part(tube([[0.98, 1.36, 0.08, 0.025], [1.0, 1.42, 0.14, 0.02], [1.04, 1.46, 0.15, 0.01]], 6), 7, HORN), part(tube([[0.98, 1.36, -0.08, 0.025], [1.0, 1.42, -0.14, 0.02], [1.04, 1.46, -0.15, 0.01]], 6), 7, HORN),
    ...eyes(1.13, 1.22, 0.1, 0.022),
    // tail: hanging from the tail-head, a dark tuft at its end
    part(tube([[-0.84, 1.2, 0, 0.035], [-0.88, 0.9, 0, 0.025], [-0.86, 0.62, 0, 0.022]], 6), 8),
    part(blob(-0.86, 0.55, 0, 0.04, 0.09, 0.04, 6, 5), 8, DARK),
    ...legPart(3, 0.55, 0.19, 0.68, 0.08), ...legPart(4, 0.55, -0.19, 0.68, 0.08), ...legPart(5, -0.55, 0.19, 0.68, 0.09, -0.08), ...legPart(6, -0.55, -0.19, 0.68, 0.09, -0.08),
  ]),
  horse: () => merge([
    part(tube([[-0.8, 1.32, 0, 0.14, 0.18], [-0.68, 1.36, 0, 0.27, 0.3], [-0.35, 1.3, 0, 0.29, 0.33], [0.1, 1.27, 0, 0.28, 0.33], [0.45, 1.32, 0, 0.27, 0.31], [0.66, 1.42, 0, 0.2, 0.24]], 14), 0),
    // an arched neck rising to a long head, a mane along its crest, small upright ears
    part(tube([[0.55, 1.42, 0, 0.21, 0.26], [0.78, 1.66, 0, 0.16, 0.2], [0.94, 1.9, 0, 0.12, 0.15]], 12), 7),
    part(tube([[0.92, 1.98, 0, 0.11, 0.12], [1.1, 1.86, 0, 0.1, 0.1], [1.3, 1.7, 0, 0.075, 0.08]], 12), 7),
    part(blob(1.32, 1.68, 0, 0.075, 0.07, 0.08, 10, 7), 7, NOSE),
    part(tube([[0.58, 1.58, 0, 0.05, 0.09], [0.78, 1.86, 0, 0.045, 0.08], [0.93, 2.06, 0, 0.035, 0.06]], 8), 7, DARK),
    part(tube([[0.95, 2.05, 0.06, 0.03], [0.93, 2.16, 0.07, 0.01]], 6), 7), part(tube([[0.95, 2.05, -0.06, 0.03], [0.93, 2.16, -0.07, 0.01]], 6), 7),
    ...eyes(1.08, 1.94, 0.09, 0.02),
    part(tube([[-0.8, 1.42, 0, 0.07], [-0.92, 1.25, 0, 0.08], [-0.97, 0.95, 0, 0.06], [-0.95, 0.72, 0, 0.03]], 8), 8, DARK),
    ...legPart(3, 0.5, 0.15, 0.98, 0.07), ...legPart(4, 0.5, -0.15, 0.98, 0.07), ...legPart(5, -0.52, 0.15, 0.98, 0.075, -0.09), ...legPart(6, -0.52, -0.15, 0.98, 0.075, -0.09),
  ]),
  deer: () => merge([
    part(tube([[-0.62, 1.04, 0, 0.12, 0.15], [-0.5, 1.06, 0, 0.21, 0.25], [-0.15, 1.0, 0, 0.23, 0.27], [0.25, 1.02, 0, 0.22, 0.26], [0.5, 1.08, 0, 0.17, 0.2]], 12), 0),
    part(blob(-0.12, 0.84, 0, 0.42, 0.06, 0.16, 10, 6), 0, [0.92, 0.88, 0.8, 0.7]),   // pale belly
    part(tube([[0.45, 1.12, 0, 0.15, 0.18], [0.6, 1.4, 0, 0.11, 0.13], [0.7, 1.62, 0, 0.09, 0.1]], 10), 7),
    part(tube([[0.68, 1.68, 0, 0.09], [0.82, 1.64, 0, 0.075], [0.96, 1.56, 0, 0.05]], 10), 7),
    part(blob(0.98, 1.55, 0, 0.045, 0.04, 0.045, 8, 5), 7, EYE),
    part(blob(0.7, 1.78, 0.1, 0.03, 0.08, 0.05, 8, 5), 7, SHADE(0.85)), part(blob(0.7, 1.78, -0.1, 0.03, 0.08, 0.05, 8, 5), 7, SHADE(0.85)),
    ...eyes(0.84, 1.69, 0.07, 0.018),
    // antlers: two beams with tines
    ...[1, -1].flatMap(s => [
      part(tube([[0.68, 1.8, 0.05 * s, 0.022], [0.66, 1.98, 0.14 * s, 0.018], [0.6, 2.16, 0.2 * s, 0.012]], 6), 7, [0.7, 0.62, 0.5, 1]),
      part(tube([[0.665, 1.95, 0.12 * s, 0.014], [0.76, 2.06, 0.15 * s, 0.008]], 5), 7, [0.7, 0.62, 0.5, 1]),
    ]),
    part(blob(-0.64, 1.1, 0, 0.06, 0.09, 0.07, 8, 6), 8, [0.95, 0.93, 0.9, 1]),
    ...legPart(3, 0.4, 0.12, 0.8, 0.05), ...legPart(4, 0.4, -0.12, 0.8, 0.05), ...legPart(5, -0.42, 0.12, 0.8, 0.055, -0.09), ...legPart(6, -0.42, -0.12, 0.8, 0.055, -0.09),
  ]),
  sheep: () => merge([
    // a fleece of soft lumps, a dark face and legs
    part(blob(0, 0.8, 0, 0.62, 0.44, 0.44, 16, 11, 0.07), 0),
    part(blob(-0.5, 0.82, 0, 0.18, 0.2, 0.2, 10, 7, 0.08), 0),
    part(blob(0.56, 0.98, 0, 0.17, 0.17, 0.17, 10, 7, 0.1), 7),   // wool on the poll
    part(tube([[0.56, 0.92, 0, 0.11, 0.12], [0.7, 0.86, 0, 0.1, 0.11], [0.82, 0.78, 0, 0.07, 0.08]], 10), 7, [0.15, 0.13, 0.12, 0.95]),
    part(blob(0.64, 0.95, 0.13, 0.04, 0.025, 0.09, 8, 5), 7, [0.15, 0.13, 0.12, 0.95]), part(blob(0.64, 0.95, -0.13, 0.04, 0.025, 0.09, 8, 5), 7, [0.15, 0.13, 0.12, 0.95]),
    part(blob(-0.6, 0.78, 0, 0.06, 0.1, 0.06, 6, 5), 8),
    ...legPart(3, 0.3, 0.16, 0.42, 0.045, 0.03, HOOF, [0.15, 0.13, 0.12, 0.95]), ...legPart(4, 0.3, -0.16, 0.42, 0.045, 0.03, HOOF, [0.15, 0.13, 0.12, 0.95]),
    ...legPart(5, -0.3, 0.16, 0.42, 0.05, -0.03, HOOF, [0.15, 0.13, 0.12, 0.95]), ...legPart(6, -0.3, -0.16, 0.42, 0.05, -0.03, HOOF, [0.15, 0.13, 0.12, 0.95]),
  ]),
  rabbit: () => merge([
    part(blob(-0.05, 0.42, 0, 0.5, 0.36, 0.34, 14, 10), 0),
    part(blob(-0.32, 0.36, 0, 0.3, 0.3, 0.32, 12, 8), 0),   // haunches
    part(blob(.299,.565,0,.177,.18,.17,10,6),0),
    part(blob(0.42, 0.72, 0, 0.24, 0.22, 0.2, 12, 9), 7),
    part(blob(0.62, 0.68, 0, 0.08, 0.07, 0.08, 8, 6), 7, [0.85, 0.6, 0.6, 0.6]),
    ...[1,-1].map(s => part(tube([[.38,.87,.083*s,.055,.037],[.32,1.14,.145*s,.076,.047],[.27,1.33,.158*s,.032,.025]],8), 9)),
    ...eyes(0.55, 0.8, 0.12, 0.035),
    part(blob(-0.55, 0.5, 0, 0.13, 0.13, 0.13, 8, 6), 8, [0.97, 0.96, 0.94, 1]),
    ...paw(3,1,false), ...paw(4,-1,false), ...paw(5,1,true), ...paw(6,-1,true),
  ]),
  bird: id => {
    // Owls have a broad, forward-looking facial disc and rounded primaries. A crow has a
    // heavier bill and longer tail than the small garden birds. Same wing and head joints.
    const owl = id === 'owl', crow = id === 'crow', tail = owl ? .72 : crow ? 1.16 : .96;
    const head = owl ? [
      part(blob(.39,.16,0,.27,.29,.29,12,9), 7),
      ...[1,-1].flatMap(d => [
        part(blob(.595,.2,d*.114,.075,.168,.134,9,7), 7, [.81,.66,.46,.88]),
        part(blob(.66,.214,d*.112,.032,.066,.06,8,5), 7, [.95,.47,.03,1]),
        part(blob(.682,.214,d*.112,.024,.047,.042,8,5), 7, EYE),
      ]),
      part(tube([[.62,.14,0,.065],[.718,.096,0,.044],[.707,.036,0,.008]],6), 7, DARK),
    ] : [
      part(blob(.5,.17,0,.19,.18,.18,10,8), 7),
      part(tube([[.64,.16,0,crow ? .08:.048],[crow ? .91:.8,.13,0,.014],[crow ? .96:.82,.104,0,.003]],6),
        7, crow ? [.04,.04,.06,1] : [.9,.59,.12,.93]),
      ...eyes(.6,.22,.12,.03),
    ];
    // A longer bill needs less neck rotation to reach the same patch of ground.
    if (crow) for (const g of head) g.attributes.aPart.array.fill(7.25);
    const body = part(tube([[-.55,.02,0,.06,.05],[-.3,.05,0,.22,.2],[.1,.07,0,.27,.25],[.42,.1,0,.2,.19]],10),0);
    if (id === 'songbird') countershade(body, [.19,.1,.046,.3], [.96,.62,.29,.78]);
    return merge([body, ...head,
      part(plate([[-.4,0],[-tail,.22],[-tail-.05,0],[-tail,-.22]],.04),8,SHADE(.78)),
      flightWing(id, 1), flightWing(id, -1), ...birdFeet(false),
    ]);
  },
  duck: () => merge([
    part(tube([[-0.6, 0.3, 0, 0.1, 0.08], [-0.42, 0.22, 0, 0.3, 0.24], [0, 0.18, 0, 0.36, 0.3], [0.3, 0.22, 0, 0.3, 0.26], [0.45, 0.3, 0, 0.15, 0.15]], 12), 0),
    part(tube([[0.38, 0.32, 0, 0.13], [0.48, 0.56, 0, 0.1], [0.55, 0.78, 0, 0.1]], 10), 7),
    part(blob(0.6, 0.86, 0, 0.17, 0.15, 0.14, 10, 8), 7),
    part(tube([[0.72, 0.84, 0, 0.07, 0.035], [0.9, 0.8, 0, 0.06, 0.025]], 8), 7, [0.95, 0.6, 0.12, 1]),
    ...eyes(0.68, 0.92, 0.1, 0.025),
    part(plate([[-0.5, 0.05], [-0.72, 0.16], [-0.74, -0.16], [-0.5, -0.05]], 0.36), 8, SHADE(0.85)),
    part(blob(-0.08, 0.32, 0.25, 0.32, 0.08, 0.06, 10, 6), 0, SHADE(0.8)), part(blob(-0.08, 0.32, -0.25, 0.32, 0.08, 0.06, 10, 6), 0, SHADE(0.8)),   // folded wings
  ]),
  butterfly: () => merge([
    part(tube([[-.38,0,0,.015],[-.05,0,0,.05],[.28,0,0,.045]],6),0,DARK),
    ...[1,-1].flatMap((d,k) => [
      part(tube([[.25,0,0,.015],[.43,.07,.13*d,.008],[.51,.11,.22*d,.018]],4),0,EYE),
      part(plate([[.12,.02*d],[.42,.5*d],[.46,.79*d],[.37,.92*d],[.18,.95*d],[-.02,.82*d],[-.17,.6*d],[-.08,.03*d]],.01,.036),k+1),
      part(plate([[.04,.04*d],[-.06,.58*d],[-.28,.73*d],[-.47,.68*d],[-.57,.49*d],[-.43,.24*d],[-.15,.025*d]],0,.02),k+1,SHADE(.8)),
    ]),
  ]),
  firefly: () => merge([
    part(blob(-.18,0,0,.32,.22,.2,8,5),0),
    part(blob(.21,0,0,.24,.16,.16,7,4),0,[.26,.12,.045,1]),
    ...[1,-1].map((d,k)=>part(plate([[.1,0],[-.12,.54*d],[-.33,.63*d],[-.46,.41*d],[-.15,.035*d]],.12,.04),k+1,[.47,.62,.51,.56])),
  ]),
  fish: () => merge([
    part(tube([[-0.5, 0, 0, 0.04, 0.06], [-0.3, 0, 0, 0.13, 0.2], [0.1, 0, 0, 0.17, 0.26], [0.42, 0, 0, 0.1, 0.15], [0.55, 0, 0, 0.03, 0.04]], 10), 0),
    part(plate([[-.455,.043],[-.78,.22],[-.69,0],[-.78,-.22],[-.455,-.043]],0,0,[-.564,0]).rotateX(-Math.PI / 2), 8, SHADE(.85)),
    part(plate([[-.19,.15],[.16,.21],[-.115,.36],[-.1,.275]],0).rotateX(-Math.PI / 2), 0, SHADE(.8)),
    ...pectoral(.14),
    ...eyes(0.4, 0.04, 0.08, 0.025),
  ]),
  // a reef fish (2026-10-03: "marine life"): a deep, flat body in bright colours with a pale belly and a dark
  // stripe, tall fins above and below, a forked tail
  reeffish: () => merge([
    part(tube([[-0.42, 0, 0, 0.03, 0.05], [-0.28, 0, 0, 0.09, 0.22], [0.0, 0, 0, 0.12, 0.34], [0.26, 0.01, 0, 0.1, 0.26], [0.44, 0.02, 0, 0.03, 0.06]], 12), 0),
    part(plate([[-.39,.047],[-.68,.24],[-.58,0],[-.68,-.24],[-.39,-.047]],0,0,[-.49,0]).rotateX(-Math.PI / 2), 8, SHADE(.9)),
    part(plate([[-.31,.12],[.18,.22],[0,.48],[-.17,.43],[-.34,.31]],0).rotateX(-Math.PI / 2), 0, SHADE(.85)),
    part(plate([[-.27,-.14],[.05,-.27],[-.2,-.412]],0).rotateX(-Math.PI / 2), 0, SHADE(.85)),
    ...pectoral(.099),
    ...eyes(0.32, 0.06, 0.09, 0.03),
  ]),
  // a sea turtle: a domed, patterned shell, a head on a short neck, four flippers (the front pair stroke: parts 1, 2)
  turtle: () => merge([
    part(blob(0, 0.08, 0, 0.5, 0.17, 0.4, 16, 10, 0.03), 0, [0.36, 0.3, 0.18, -1]),
    part(blob(0, 0.0, 0, 0.47, 0.06, 0.37, 14, 6), 0, [0.86, 0.8, 0.6, 0.8]),   // the pale underside
    part(tube([[0.42, 0.04, 0, 0.08], [0.56, 0.06, 0, 0.09], [0.66, 0.06, 0, 0.07]], 10), 7, [0.55, 0.5, 0.35, 0.5]),
    ...eyes(0.66, 0.1, 0.05, 0.018),
    part(plate([[0.15, 0.3], [0.25, 0.85], [0.0, 0.95], [-0.05, 0.32]], 0.02), 1, [0.55, 0.5, 0.35, 0.5]),
    part(plate([[0.15, -0.3], [0.25, -0.85], [0.0, -0.95], [-0.05, -0.32]], 0.02), 2, [0.55, 0.5, 0.35, 0.5]),
    part(plate([[-0.3, 0.22], [-0.45, 0.48], [-0.55, 0.36], [-0.42, 0.18]], 0.0), 0, [0.55, 0.5, 0.35, 0.5]),
    part(plate([[-0.3, -0.22], [-0.45, -0.48], [-0.55, -0.36], [-0.42, -0.18]], 0.0), 0, [0.55, 0.5, 0.35, 0.5]),
  ]),
  // an otter swimming: a long sleek body low in the water, its head up, whiskered muzzle, small ears, a thick tapering tail
  otter: () => merge([
    part(tube([[-0.5, -0.02, 0, 0.08], [-0.3, 0.0, 0, 0.15, 0.13], [0.0, 0.02, 0, 0.17, 0.15], [0.25, 0.05, 0, 0.14, 0.13], [0.38, 0.1, 0, 0.1]], 12), 0),
    part(tube([[-0.5, -0.02, 0, 0.08], [-0.8, -0.04, 0, 0.05], [-1.0, -0.05, 0, 0.012]], 8), 8),
    part(blob(0.48, 0.17, 0, 0.12, 0.1, 0.1, 12, 8), 7),
    part(blob(0.59, 0.15, 0, 0.06, 0.05, 0.06, 8, 6), 7, [0.85, 0.78, 0.66, 0.6]),   // muzzle
    part(blob(0.645, 0.165, 0, 0.022, 0.018, 0.026, 6, 4), 7, DARK),
    part(blob(0.43, 0.26, 0.07, 0.025, 0.02, 0.015, 6, 4), 7), part(blob(0.43, 0.26, -0.07, 0.025, 0.02, 0.015, 6, 4), 7),
    ...eyes(0.55, 0.2, 0.06, 0.018),
    part(blob(0.15, -0.06, 0, 0.13, 0.06, 0.12, 10, 6), 0, [0.82, 0.74, 0.6, 0.55]),   // pale chest
  ]),
  // an alligator in the water: mostly under it — the ridged back, the snout and the raised eyes and nostrils show
  alligator: () => merge([
    part(tube([[-0.35, -0.05, 0, 0.13, 0.08], [-0.1, -0.03, 0, 0.17, 0.1], [0.15, -0.02, 0, 0.16, 0.09], [0.32, -0.02, 0, 0.11, 0.07]], 12), 0),
    part(tube([[-0.35, -0.05, 0, 0.12, 0.08], [-0.7, -0.06, 0, 0.07, 0.06], [-1.05, -0.07, 0, 0.012, 0.02]], 10), 8),
    part(tube([[0.3, -0.02, 0, 0.1, 0.06], [0.5, -0.02, 0, 0.075, 0.045], [0.7, -0.03, 0, 0.05, 0.03]], 10), 7),
    ...[-0.25, -0.1, 0.05, 0.2, -0.45, -0.6].map(x => part(blob(x, 0.06 - (x < -0.3 ? 0.02 : 0), 0, 0.045, 0.035, 0.03, 6, 4), 0, SHADE(0.8))),   // the back's ridge
    part(blob(0.36, 0.035, 0.05, 0.03, 0.03, 0.03, 8, 6), 7, [0.75, 0.68, 0.25, 1]), part(blob(0.36, 0.035, -0.05, 0.03, 0.03, 0.03, 8, 6), 7, [0.75, 0.68, 0.25, 1]),
    part(blob(0.68, 0.0, 0.015, 0.012, 0.012, 0.012, 6, 4), 7, DARK), part(blob(0.68, 0.0, -0.015, 0.012, 0.012, 0.012, 6, 4), 7, DARK),
    part(blob(0.0, -0.11, 0, 0.18, 0.04, 0.12, 10, 6), 0, [0.78, 0.74, 0.55, 0.6]),
  ]),
  // a beaver swimming (2026-10-03: otters and beavers in the rivers): a broad, rounded body low in the water, a
  // blunt head up with small round ears, and the flat, dark paddle of its tail trailing on the surface behind
  beaver: () => merge([
    part(tube([[-0.42, -0.03, 0, 0.12, 0.1], [-0.25, 0.0, 0, 0.21, 0.17], [0.0, 0.02, 0, 0.23, 0.19], [0.22, 0.04, 0, 0.18, 0.15], [0.34, 0.08, 0, 0.11]], 12), 0),
    part(blob(0.44, 0.13, 0, 0.13, 0.11, 0.115, 12, 8), 7),
    part(blob(0.56, 0.1, 0, 0.065, 0.055, 0.07, 8, 6), 7, [0.42, 0.33, 0.25, 0.5]),   // muzzle
    part(blob(0.615, 0.115, 0, 0.024, 0.018, 0.032, 6, 4), 7, DARK),
    part(blob(0.37, 0.23, 0.085, 0.032, 0.032, 0.02, 6, 4), 7, SHADE(0.8)), part(blob(0.37, 0.23, -0.085, 0.032, 0.032, 0.02, 6, 4), 7, SHADE(0.8)),
    ...eyes(0.51, 0.17, 0.075, 0.016),
    part(tube([[-.84,.012,0,.036,.012],[-.775,.013,0,.1,.018],[-.65,.012,0,.122,.022],[-.51,.006,0,.096,.027],[-.37,-.004,0,.066,.042]],10), 8, [.17,.14,.12,.9]),
    ...[1,-1].map((s,i) => part(tube([[-.54,-.14,.227*s,.055,.018],[-.425,-.14,.20*s,.07,.026],[-.31,-.085,.136*s,.04]],7), 3+i, SHADE(.75))),
  ]),
  // a bottlenose dolphin (2026-10-04: "more sea life like dolphins"; reshaped: it looked stubby nose-on): a slim
  // body about five times as long as it is deep, the beak long and distinct under a rounded forehead (the melon), the
  // tail stock tall and narrow; a curved dorsal fin, flippers angled down and back, notched flukes, every fin with some
  // thickness; dark back, pale belly. Body and flukes are part 8: the back half bends as the flukes beat up and down.
  dolphin: () => {
    const CAPE = [0.3, 0.34, 0.39, 0.65], BELLY = [0.9, 0.9, 0.92, 0.9];
    const body = [[-1.0, 0.0, 0, 0.02, 0.025], [-0.9, 0.01, 0, 0.03, 0.055], [-0.72, 0.02, 0, 0.056, 0.104], [-0.5, 0.03, 0, 0.112, 0.155], [-0.25, 0.035, 0, 0.171, 0.203],
      [0.0, 0.04, 0, 0.203, 0.23], [0.2, 0.045, 0, 0.203, 0.235], [0.42, 0.045, 0, 0.187, 0.214], [0.6, 0.04, 0, 0.152, 0.173], [0.72, 0.03, 0, 0.112, 0.128],
      [0.8, 0.005, 0, 0.075, 0.08], [0.86, -0.01, 0, 0.05, 0.045], [0.95, -0.015, 0, 0.04, 0.034], [1.04, -0.02, 0, 0.028, 0.024], [1.1, -0.025, 0, 0.012, 0.012]];
    const flip = sd => fin([[0.0, 0.0], [0.1, 0.04], [0.07, 0.13], [-0.03, 0.22], [-0.1, 0.255], [-0.11, 0.19], [-0.09, 0.09], [-0.11, 0.0]].map(([x, z]) => [x, z * sd]), 0, 0.022)
      .map(g => part(g.rotateX(0.62 * sd).translate(0.4, -0.08, 0.12 * sd), 0, SHADE(0.8)));
    return merge([
      countershade(part(tube(body, 16), 8), CAPE, BELLY),   // (part 8 all along; only its back half bends)
      // dorsal fin: swept back, the trailing edge hollowed
      ...fin([[0.14, 0], [0.06, 0.1], [-0.04, 0.19], [-0.14, 0.27], [-0.23, 0.31], [-0.2, 0.23], [-0.16, 0.14], [-0.15, 0.06], [-0.2, 0]], 0, 0.02)
        .map(g => part(g.rotateX(-Math.PI / 2).translate(0, 0.22, 0), 0, [0.3, 0.34, 0.39, 0.6])),
      ...flip(1), ...flip(-1),
      // flukes: swept-back lobes with a notch between, fanned from inside the notch
      ...fin([[-0.96, 0.03], [-1.02, 0.14], [-1.1, 0.26], [-1.2, 0.36], [-1.25, 0.35], [-1.23, 0.25], [-1.19, 0.12], [-1.17, 0.0], [-1.19, -0.12], [-1.23, -0.25], [-1.25, -0.35], [-1.2, -0.36], [-1.1, -0.26], [-1.02, -0.14], [-0.96, -0.03]], 0.0, 0.012, [-1.06, 0])
        .map(g => part(g, 8, [0.3, 0.34, 0.39, 0.5])),
      ...eyes(0.62, 0.0, 0.13, 0.021),
      part(blob(0.47, 0.235, 0, 0.012, 0.006, 0.022, 6, 4), 0, DARK),   // blowhole
    ]);
  },
  // a gull (2026-10-04: seagulls): white head and body, grey back and wings with black tips, a yellow bill, pale legs
  seagull: () => merge([
    part(tube([[-0.5, 0.03, 0, 0.06, 0.05], [-0.28, 0.05, 0, 0.18, 0.17], [0.08, 0.07, 0, 0.22, 0.21], [0.36, 0.1, 0, 0.16, 0.16]], 10), 0),
    part(blob(0.46, 0.17, 0, 0.15, 0.14, 0.14, 10, 8), 7),
    part(tube([[0.58, 0.15, 0, 0.04, 0.035], [0.74, 0.12, 0, 0.012, 0.015]], 6, false), 7, [0.95, 0.78, 0.15, 1]),
    ...eyes(0.54, 0.21, 0.09, 0.022),
    part(plate([[-0.42, 0], [-0.78, 0.18], [-0.82, 0.0], [-0.78, -0.18]], 0.05), 8, [0.55, 0.58, 0.62, 0.9]),
    flightWing('seagull', 1), flightWing('seagull', -1), ...birdFeet(true),
  ]),
  // a shore crab (2026-10-04: crabs): a wide flat shell, two claws held up in front (the head part), eight jointed
  // legs splayed out (parts 3–6, alternating legs on each side give four contacts at a time)
  crab: () => merge([
    part(blob(0, 0.32, 0, 0.42, 0.16, 0.55, 14, 8), 0),
    part(blob(0, 0.26, 0, 0.36, 0.08, 0.48, 12, 5), 0, [0.92, 0.86, 0.72, 0.7]),   // pale underside
    ...eyes(0.36, 0.48, 0.12, 0.04),
    ...[1, -1].flatMap(sd => [
      part(tube([[0.3, 0.3, 0.32 * sd, 0.06], [0.52, 0.38, 0.52 * sd, 0.07], [0.7, 0.42, 0.46 * sd, 0.08]], 6), 7),
      part(tube([[.29,.4,.12*sd,.032],[.36,.47,.12*sd,.027]],6), 0),
      part(blob(.79,.44,.42*sd,.125,.108,.094,8,6), 7, SHADE(.85)),
      part(tube([[.83,.45,.45*sd,.075],[.96,.49,.425*sd,.047],[1.043,.45,.39*sd,.014]],7), 7),
      part(tube([[.84,.41,.4*sd,.057],[.939,.37,.376*sd,.037],[1.016,.39,.36*sd,.013]],7), 9),
      ...[0,1,2,3].flatMap(k => crabLeg(sd,k)),
    ]),
  ]),
};

// stand-ins for the modelled-only animals (2026-11-11: goat, wolf, tiger, shark come as Tripo models; if one can't
// load, a near relative's built shape stands in)
MODELS.goat = MODELS.sheep; MODELS.wolf = MODELS.deer; MODELS.tiger = MODELS.deer; MODELS.shark = MODELS.dolphin;
// (2026-11-12: the second set, Tripo models too)
MODELS.whale = MODELS.dolphin; MODELS.marlin = MODELS.dolphin; MODELS.manta = MODELS.turtle; MODELS.jellyfish = MODELS.reeffish;
MODELS.boar = MODELS.sheep; MODELS.bull = MODELS.cow; MODELS.bear = MODELS.sheep; MODELS.moose = MODELS.deer;
MODELS.fox = MODELS.deer;   // (2026-11-24: the fox, a Tripo model too)

/** Travel per cycle, measured on the unscaled model. Longer bounds when startled, shorter planted
 *  steps at grazing speed. The crab advances sideways in +z; all its leg pairs share one stride. */
export function builtStride(id, localSpeed) {
  if (id === 'rabbit') return Math.min(5.6, 1 + .17 * Math.max(0, localSpeed));
  if (id === 'crab') return Math.min(1.35, .72 + .075 * Math.max(0, localSpeed));
  return 0;
}

const ANIM = /* glsl */`
attribute float aPart;
attribute vec4 aTone, aAnim;
uniform float uTime;
varying vec4 vTone;
varying vec3 vObj;
varying float vGlow;

const float TURN = 6.28318530718;
// Rotate both the point and its normal in the joint's plane. Lighting follows the pose.
void hinge(inout vec2 p, inout vec2 n, vec2 joint, float angle) {
  float c = cos(angle), s = sin(angle);
  mat2 r = mat2(c, s, -s, c);
  p = r * (p - joint) + joint;
  n = r * n;
}

#if defined(RABBIT) || defined(CRAB)
// Contact is centred on phase zero. While planted, move the foot EXACTLY opposite the root's
// travel; only recover it during the swing. Ease both ends of the swing around that tangent.
vec2 footfall(float phase, float lengthPerCycle, float halfStance) {
  float f = fract(phase + halfStance);
  float swing = clamp((f - 2. * halfStance) / (1. - 2. * halfStance), 0., 1.);
  float edge = min(.10, .14 / max(lengthPerCycle, 1.));
  float slide = halfStance - f;
  float reach = halfStance * (2. * smoothstep(0.,1.,swing) - 1.);
  float x = mix(slide, reach, smoothstep(0., edge, swing));
  x = mix(x, 1. + slide, smoothstep(1. - edge, 1., swing));
  return vec2(lengthPerCycle * x, smoothstep(0.,1.,4. * swing * (1. - swing)));
}

// A two-link solve between the body and the toe. Rotate each segment rigidly rather than
// stretching a mesh as the knee comes up. The paw or claw keeps its sole flat.
void stepLeg(inout vec2 p, inout vec2 n, vec2 hip, vec2 knee, vec2 foot, vec2 bob, vec2 travel, float bend) {
  float segment = fract(aPart);
  if (segment == .5) { p += travel; return; }
  vec2 upper = knee - hip, lower = foot - knee;
  vec2 d = foot + travel - hip - bob;
  float dd = max(.00001, dot(d,d));
  float along = .5 * (1. + (dot(upper,upper) - dot(lower,lower)) / dd);
  float height = sqrt(max(0., dot(upper,upper) / dd - along * along));
  vec2 elbow = along * d + bend * height * vec2(-d.y,d.x);
  vec2 from = segment == 0. ? upper : lower;
  vec2 to = segment == 0. ? elbow : d - elbow;
  vec2 pivot = segment == 0. ? hip : foot;
  float c = dot(from,to), s = from.x * to.y - from.y * to.x;
  mat2 r = mat2(c,s,-s,c) * inversesqrt(max(1.e-8, c*c+s*s));
  p = r * (p - pivot) + pivot + (segment == 0. ? bob : travel);
  n = r * n;
}
#endif

vec3 animate(vec3 p, inout vec3 n) {
  float mode = aAnim.z;
  vTone = aTone; vObj = p; vGlow = 0.;
#if defined(RABBIT) || defined(CRAB)
  // The phase is integrated distance, not a clock. At rest, keep the feet down and let the
  // animal sniff, listen or sift independently of where in its last step it stopped.
  float t = fract(aAnim.x), stride = aAnim.y;
  float moving = smoothstep(0., .7, stride);
  float idle = uTime + .52 * (1. - moving) * sin(TURN * t);
  float feed = max(aAnim.w,0.), watch = max(-aAnim.w,0.);
  bool leg = aPart >= 3. && aPart < 7.;
#ifdef RABBIT
  // Forefeet catch the landing, the haunches gather, then both hind paws launch the next bound.
  float run = smoothstep(1.5, 5., stride);
  float h = min(.14, .18 / max(stride,1.));
  float lag = mix(.21, .095, run);
  float takeoff = lag + 2. * h;
  float air = clamp((fract(t + h) - takeoff) / (1. - takeoff), 0., 1.);
  float jump = moving * sin(3.14159265 * air);
  if (leg) {
    bool rear = aPart >= 5.;
    vec2 stepXY = footfall(rear ? t - lag : t, stride, h);
    stepXY.y *= moving;
    if (rear) {
      stepXY.x -= jump * (.14 + .22 * run);
      stepXY.y *= .096;
      stepLeg(p.xy,n.xy,${pivots(HIND)},vec2(0.),stepXY,1.);
    } else {
      stepXY.y *= .078;
      stepLeg(p.xy,n.xy,${pivots(FRONT)},vec2(0.),stepXY,-1.);
    }
  } else if (aPart == 7. || aPart == 9.) {
    if (aPart == 9.) {
      // Separate ear pivots, not a displacement based on each vertex's z.
      float side = sign(p.z);
      hinge(p.yz, n.yz, vec2(.87, .083 * side), side * (.09 * watch + .065 * sin(4.1 * idle + side)));
      hinge(p.xy, n.xy, vec2(.38, .87), .82 * feed + jump * (.26 + .27 * run));
    }
    hinge(p.xy, n.xy, vec2(.21,.48), .22 * watch - feed * (1.08 + .062 * sin(idle * 9.)));
    p.xy += vec2(.05,-.11) * feed;
  }
  hinge(p.xy, n.xy, vec2(0., .42), .105 * moving * sin(TURN * air));
  p.y += jump * (.23 + .22 * run);
#else
  // A crab faces across its path: legs push along +z, never fore and aft.
  float bob = .014 * moving * sin(TURN * t * 2.);
  if (leg) {
    float group = floor(aPart);
    vec2 stepZY = footfall(t + (group == 3. || group == 6. ? 0. : .5), stride, .25);
    float side = sign(p.z);
    p.z *= side; n.z *= side;
    stepZY *= vec2(side,.115 * moving);
    stepLeg(p.zy,n.zy,${pivots(SIDE)},vec2(0.,bob),stepZY,1.);
    p.z *= side; n.z *= side;
  } else {
    if (aPart == 9. || (aPart == 7. && abs(p.z) > .19)) {
      float rake = .5 + .5 * sin(7. * idle + sign(p.z));
      if (aPart == 9.) hinge(p.xy, n.xy, vec2(.83,.42), .16 * feed * rake - .25 * watch);
      hinge(p.xy, n.xy, vec2(.30,.30), .59 * watch - feed * (.21 + .344 * rake));
    }
    p.y += bob;
  }
#endif
#else
  float t = uTime * aAnim.y + aAnim.x;
#ifdef FOLD
  // Arm and hand have separate hinges. Folding follows an arc, never a linear morph through
  // a flattened/inverted wing. Work in the same outward-facing coordinates on either side.
  float flap = 1. - smoothstep(3., 3.5, mode);
  float tuck = mode < .5 ? 1. : smoothstep(3.5, 4., mode);
  if (mode < .5) flap = 0.;
  float beat = t * TURN;
  if (aPart == 1. || aPart == 2.) {
    float side = aPart == 1. ? 1. : -1.;
    p.z *= side; n.z *= side;
    p -= vec3(-.04,.08,.08);
    float span = p.z;
    vec3 shrink = mix(vec3(1.), vec3(.5,1.,.79), tuck);
    p *= shrink; n /= shrink;
    if (p.z > .51) hinge(p.yz, n.yz, vec2(0., .51), -.32 * flap * cos(beat));
    hinge(p.yz, n.yz, vec2(0.), mix(-.102 + .042 * sin(t * 1.3), .77 * sin(beat), flap) * (1. - tuck));
    hinge(p.xy, n.xy, vec2(0.), -1.26 * tuck);
    hinge(p.xz, n.xz, vec2(0.), 1.73 * tuck);
    hinge(p.xy, n.xy, vec2(0.), .12 * tuck);
    p += mix(vec3(-.04,.08,.08), FOLD.xyz, tuck);
    p.z += .059 * tuck * smoothstep(0.,.18,span) * (1. - .6 * smoothstep(.28,.78,span));
    p.z *= side; n.z *= side;
  } else if (aPart == 9.) {
    hinge(p.xy, n.xy, vec2(.02,-.065), -1.77 * (1. - tuck));
  } else if (aPart == 7. || aPart == 7.25) {
    float peck = max(aAnim.w,0.) * tuck * (.5 + .5 * sin(t * 4.));
    hinge(p.xy, n.xy, vec2(.30,.10), -(aPart == 7.25 ? .54 : FOLD.w) * peck);
  } else if (aPart == 8.) {
    hinge(p.xy, n.xy, vec2(-.4,.04), .088 * flap * sin(beat - .7) - .08 * tuck);
  }
  if (aPart != 9.) p.y += PERCH * tuck;
  p.y += .041 * flap * sin(beat - .35);
#elif defined(INSECT)
  if (aPart == 1. || aPart == 2.) {
    float side = aPart == 1. ? 1. : -1.;
    if (mode > 6.5) hinge(p.yz, n.yz, vec2(.12,0.), side * (.06 + .74 * sin(28. * t)));
    else hinge(p.yz, n.yz, vec2(.01,.024 * side), side * (mode > 2.5 ? -.32 + .98 * sin(t * TURN) : -1.26));
  }
  if (mode > 6.5) vGlow = .38 * pow(.5 + .5 * sin(t * 2.4), 3.) + .62 * aAnim.w;
  else if (mode > 2.5) p.y += .035 * sin(t * TURN - .4);
#elif defined(FIN)
  // Sweep the rear body and turn the whole fork around its root. Eyes and snout point ahead.
  if (aPart == 1. || aPart == 2.) {
    float side = aPart == 1. ? 1. : -1.;
    float root = FIN < -.4 ? .14 : .099;
    hinge(p.yz, n.yz, vec2(-.06,side * root), side * (.36 + .54 * sin(t * 5.4 + side * .33)));
  }
  float bend = smoothstep(.02, -FIN, -p.x);
  if (aPart == 8.) hinge(p.xz, n.xz, vec2(FIN,0.), .33 * sin(t * 5.4 - 1.22));
  hinge(p.xz, n.xz, vec2(-.04,0.), bend * .225 * sin(t * 5.4));
#elif defined(BEAVER)
  if (aPart == 3. || aPart == 4.) {
    float side = aPart == 3. ? 1. : -1.;
    hinge(p.xy, n.xy, vec2(-.31,-.085), .24 * side * cos(6.1 * t));
    hinge(p.xz, n.xz, vec2(-.31,.136 * side), .31 * sin(6.1 * t) - .18 * side);
  } else if (aPart == 8.) {
    hinge(p.xy, n.xy, vec2(-.37,0.), .074 * sin(t * 3.2));
    hinge(p.xz, n.xz, vec2(-.37,0.), .14 * sin(t * 3.05 - .4));
  } else if (aPart == 7.) {
    hinge(p.xy, n.xy, vec2(.3,.08), .06 * sin(t * 2.7));
  }
#else
  // Stand-ins used only if a skinned asset can't load.
  if (aPart > .5 && aPart < 2.5) {
    float side = aPart < 1.5 ? 1. : -1.;
    float a = mode > 2.5 && mode < 3.5 ? sin(t * TURN) * .95 : mode > 3.5 && mode < 4.5 ? .12 + sin(t * 1.3) * .06 : -1.25;
    hinge(p.yz, n.yz, vec2(0.), a * side);
  }
  if (aPart > 2.5 && aPart < 6.5) {
    float amp = mode > .5 && mode < 1.5 ? .35 : mode > 1.5 && mode < 2.5 ? .85 : 0.;
    float ph = t * TURN + (mod(aPart,2.) > .5 ? 0. : 3.1416) + (aPart < 4.5 ? 0. : 1.5708);
    hinge(p.xy, n.xy, vec2(0.,aAnim.w), sin(ph) * amp);
  }
  if (aPart == 7. && mode < .5 && aAnim.w > 0.) hinge(p.xy, n.xy, vec2(.45,aAnim.w + .45), -.9 * (.5 + .5 * sin(t * .7)));
  if (aPart == 8. && aAnim.w < -.5) {
    float u = max(0., -p.x - .5);
    p.y += sin(t * 3. - u * 2.) * .17 * u * u;
  } else if (aPart == 8.) p.z += sin(t * 9.) * .04 * (1. + max(0., 1. - p.y));
  if (mode > 4.5 && mode < 5.5) p.y += sin(t * 1.7) * .03;
  if (mode > 2.5 && mode < 3.5) p.y -= sin(t * TURN) * .05;
#endif
#endif
  return p;
}`;

/** Folded shoulder xyz, maximum peck angle. Feet stay on the plane set by wildlife's STAND. */
export const FOLD = { seagull: [.205,.125,.18,1.18], bird: [.205,.139,.22,.70] };
const DEFINE = {
  rabbit: 'RABBIT', crab: 'CRAB', beaver: 'BEAVER', fish: 'FIN (-.455)', reeffish: 'FIN (-.39)',
  butterfly: 'INSECT', firefly: 'INSECT',
};
/** The material for a model: vertex animation, per-instance colour with painted markings. */
export function faunaMaterial(model) {
  const glow = model === 'firefly';
  const m = glow ? new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
    : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0, side: ['butterfly', 'bird', 'fish', 'duck', 'reeffish', 'turtle', 'dolphin', 'seagull'].includes(model) ? THREE.DoubleSide : THREE.FrontSide });
  const fold = FOLD[model];
  if (glow) m.side = THREE.DoubleSide;
  const marking = model === 'butterfly' ? `
    vec2 wing = vec2(vObj.x, abs(vObj.z));
    if (wing.y > .08 && wing.x < .47) {
      float vein = abs(sin(atan(wing.x, wing.y) * 11.0));
      float tip = max(smoothstep(.73, .82, wing.y), smoothstep(.45, .52, -wing.x));
      diffuseColor.rgb *= mix(.13, 1., smoothstep(.02,.18,vein) * (1.-tip));
      vec2 spot = (wing - vec2(.215,.775)) * vec2(1.,1.32);
      float edge = length(spot);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.04,.026,.022), 1.-smoothstep(.093,.11,edge));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.,.94,.71), 1.-smoothstep(.039,.055,edge));
    }` : model === 'fish' ? `
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82,.91,.87), smoothstep(.04,.22,-vObj.y) * .78);
    diffuseColor.rgb *= 1. - .36 * smoothstep(.68,1.,sin(vObj.x*29.)) * smoothstep(0.,.15,vObj.y);
    ` : model === 'reeffish' ? `
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.96,.94,.86), smoothstep(.09,.31,-vObj.y) * .75);
    float band = abs(vObj.x - .13 - vObj.y * .09);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.08,.08,.12), (1. - smoothstep(.024,.04,band)) * .85);
    ` : '';
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = GU.uTime;
    const defs = fold ? `#define FOLD vec4(${fold.join(', ')})\n#define PERCH ${model === 'bird' ? '.054' : '0.'}\n`
      : DEFINE[model] ? `#define ${DEFINE[model]}\n` : '';
    // Standard materials need the posed normal before Three transforms it. Unlit glow has no normal chunk.
    const vertex = glow
      ? sh.vertexShader.replace('#include <begin_vertex>', 'vec3 n = normal; vec3 transformed = animate(position, n);')
      : sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 posed = animate(position, objectNormal);')
        .replace('#include <begin_vertex>', 'vec3 transformed = posed;');
    sh.vertexShader = defs + ANIM + '\n' + vertex;
    sh.fragmentShader = `varying vec4 vTone;\nvarying vec3 vObj;\nvarying float vGlow;
float fH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float fN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fH(i), fH(i + vec3(1, 0, 0)), f.x), mix(fH(i + vec3(0, 1, 0)), fH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(fH(i + vec3(0, 0, 1)), fH(i + vec3(1, 0, 1)), f.x), mix(fH(i + vec3(0, 1, 1)), fH(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      if (vTone.a < -1.5) diffuseColor.rgb *= vTone.r;   // a shaded part of the coat
      else if (vTone.a < -0.5) {
        // patches (a dark coat with white, a pale one with brown)
        float n = fN(vObj * 4.2) * 0.65 + fN(vObj * 9.0) * 0.35, coat = dot(diffuseColor.rgb, vec3(0.33));
        diffuseColor.rgb = mix(diffuseColor.rgb, coat < 0.5 ? vTone.rgb : vec3(0.42, 0.26, 0.16), smoothstep(0.56, 0.6, n) * 0.95);
      } else diffuseColor.rgb = mix(diffuseColor.rgb, vTone.rgb, vTone.a);
      ${marking}
      ${glow ? 'diffuseColor.a *= 0.25 + 0.75 * vGlow; diffuseColor.rgb *= 1.0 + vGlow * 2.0;' : ''}`);
  };
  m.customProgramCacheKey = () => `fauna4-${model}`;
  return m;
}
