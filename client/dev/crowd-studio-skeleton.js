// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Crowd Studio's skeleton (2026-11-20, the product owner: "include skeletal view and skeletal control of each
// individual component and also manipulate the skeleton for a specific animation so that they can be updated on the
// fly"): the body's bones drawn over the resident as it plays (the builder's bind points, inferred from
// motion only for older rigs, carried by the interpolated frame shown), a joint picked by clicking it or from the list, and
// turned with three sliders: the tuning's bones (shared/crowd-tuning.js cleanBones / applyRig), for every animation of
// the body or only the one playing, mirrored to the other side if asked.
import * as THREE from 'three';
import { T } from '../js/render/charClips.js';
import { seatFix, SEAT_CLIPS } from '../js/render/seat-fix.js';
import { pivot, parentName, BONE_LIMIT } from '../../shared/crowd-tuning.js';

/** A bone's name in plain words (the builder's skeleton, Mixamo's names). */
export function boneLabel(n) {
  const side = n.startsWith('Left') ? 'Left ' : n.startsWith('Right') ? 'Right ' : '', r = side ? n.slice(side.length - 1) : n;
  const fixed = { Hips: 'Hips (the whole body)', Spine: 'Lower back', Spine1: 'Middle back', Spine2: 'Chest', Neck: 'Neck', Head: 'Head',
    Shoulder: 'collarbone', Arm: 'upper arm (shoulder)', ForeArm: 'forearm (elbow)', Hand: 'hand (wrist)', UpLeg: 'thigh (hip joint)', Leg: 'shin (knee)', Foot: 'foot (ankle)', ToeBase: 'toes' };
  if (fixed[r]) return side + fixed[r];
  const m = /^Hand(Thumb|Index|Middle|Ring|Pinky)(\d)$/.exec(r);
  if (m) return `${side}${m[1].toLowerCase()} ${['', 'base', 'middle', 'tip'][+m[2]] || m[2]}`;
  return side + r;
}
/** The list's groups: [label, test]. */
const GROUPS = [
  ['Back, neck and head', n => /^(Hips|Spine|Spine1|Spine2|Neck|Head)$/.test(n)],
  ['Left arm', n => /^Left(Shoulder|Arm|ForeArm|Hand)$/.test(n)], ['Right arm', n => /^Right(Shoulder|Arm|ForeArm|Hand)$/.test(n)],
  ['Left fingers', n => /^LeftHand(Thumb|Index|Middle|Ring|Pinky)[123]$/.test(n)], ['Right fingers', n => /^RightHand(Thumb|Index|Middle|Ring|Pinky)[123]$/.test(n)],
  ['Left leg', n => /^Left(UpLeg|Leg|Foot|ToeBase)$/.test(n)], ['Right leg', n => /^Right(UpLeg|Leg|Foot|ToeBase)$/.test(n)],
];
export const AXES = [['Bend back', 'Bend forward'], ['Turn right', 'Turn left'], ['Tilt left', 'Tilt right']];
/** The other side's bone (Left… ↔ Right…), or null. */
export const mirrorOf = n => (n.startsWith('Left') ? 'Right' + n.slice(4) : n.startsWith('Right') ? 'Left' + n.slice(5) : null);
/** A turn as the other side's: about x the same, about y and z back. */
export const mirrored = v => [v[0], -v[1], -v[2]];
export const boneGroups = names => GROUPS.map(([label, ok]) => [label, names.filter(ok)]).filter(([, l]) => l.length);

/**
 * The skeleton drawn over resident 0 of `C` (render/characters.js), the clip and moment of `state`; `pickAt(x, y)` → the
 * joint under a point of the canvas (or null). { group, update(), pickAt(ev), names, setSelected(name) }.
 */
export function makeSkeleton({ C, getState, cam, canvas }) {
  const group = new THREE.Group(); group.visible = false; group.renderOrder = 10;
  const jointMat = new THREE.MeshBasicMaterial({ color: 0x6fd3ff, depthTest: false, transparent: true, opacity: 0.95 });
  const selMat = new THREE.MeshBasicMaterial({ color: 0xff9a2e, depthTest: false });
  const editMat = new THREE.MeshBasicMaterial({ color: 0xffe14d, depthTest: false });
  const ball = new THREE.SphereGeometry(0.016, 12, 8);
  const lineGeo = new THREE.BufferGeometry(), lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.85 }));
  lines.renderOrder = 10; group.add(lines);
  let cache = null, selected = null, edited = new Set();
  /** The body's joints (once per animation data): bind points, parents, a sphere each. */
  const build = () => {
    const d = C.kinds[C.kindOf[0]]?.d, A = d?.anim;
    if (!A?.data || !A.names) return null;
    if (cache && cache.A === A) return cache;
    for (const m of cache?.balls || []) group.remove(m);
    const names = A.names.map(n => String(n).replace(/^mixamorig:/, '')), B = A.bones;
    const parent = names.map(n => names.indexOf(parentName(n) ?? ''));
    const show = names.map(n => !/(_End|4)$/.test(n) && !/HeadTop/.test(n));
    // (from the animation as baked, as applyRig finds them: the turns it then makes turn about the same points)
    const points = A.bindPoints || names.map((n, j) => (parent[j] < 0 ? null : pivot(A.src || A.data, A.motionBase?.frames || A.frames, B, j, parent[j])));
    // Packs without exported bind points only.
    const hip = names.indexOf('Hips'), l = names.indexOf('LeftUpLeg'), r = names.indexOf('RightUpLeg');
    if (!A.bindPoints && hip >= 0 && points[l] && points[r]) points[hip] = [0, 1, 2].map(i => (points[l][i] + points[r][i]) / 2);
    const balls = names.map((n, j) => { if (!show[j] || !points[j]) return null; const m = new THREE.Mesh(ball, jointMat); m.renderOrder = 11; m.userData.bone = n; group.add(m); return m; });
    const pairs = names.map((n, j) => (show[j] && points[j] && parent[j] >= 0 && points[parent[j]] && show[parent[j]] ? [parent[j], j] : null)).filter(Boolean);
    lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pairs.length * 6), 3));
    posed.clear();
    cache = { A, names, B, parent, points, balls, pairs, d, seat: seatFix(d.man),
      rows: new Float32Array(12 * B), local: names.map(() => new THREE.Vector3()), ready: false };
    return cache;
  };
  const HALF = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023; HALF[h] = e === 0 ? s * f * 2 ** -24 : e === 31 ? (f ? NaN : s * Infinity) : s * (1 + f / 1024) * 2 ** (e - 15); }
  const posed = new Map();
  /** Sample precisely the instance sent to chBoneAt: the pack can contain both original and repaired
   *  cycles with the same name. Cache one set of blended matrices for drawing, rings and the IK solver. */
  const update = () => {
    if (!group.visible) return;
    const c = build(); lines.visible = !!c;
    if (!c) { for (const b of cache?.balls || []) group.remove(b); cache = null; posed.clear(); return; }
    const { clip, phase } = getState(), id = T[clip] ?? 0;
    const n = Math.abs(c.d.len[id]), start = c.d.off[id];
    if (!n) { c.ready = false; return; }
    const t = Math.fround(phase), f = Math.fround((t - Math.floor(t)) * n), frame = Math.floor(f), mix = f - frame;
    const width = c.rows.length, a = (start + frame % n) * width, b = (start + (frame + 1) % n) * width;
    const { data } = c.A;
    for (let k = 0; k < width; k++) c.rows[k] = HALF[data[a + k]] * (1 - mix) + HALF[data[b + k]] * mix;
    const [H, Bd] = C.bodyScale?.(0) || [1, 1];
    const seated = c.seat[3] && SEAT_CLIPS.includes(clip);
    const dy = seated ? c.seat[0] * H + c.seat[2] * (1 - H) : 0, dz = seated ? c.seat[1] : 0;
    c.ready = true;
    c.names.forEach((nm, j) => {
      const p = c.points[j]; if (!p) return;
      const o = j * 12, m = c.rows;
      const x = m[o] * p[0] + m[o + 1] * p[1] + m[o + 2] * p[2] + m[o + 3];
      const y = m[o + 4] * p[0] + m[o + 5] * p[1] + m[o + 6] * p[2] + m[o + 7];
      const z = m[o + 8] * p[0] + m[o + 9] * p[1] + m[o + 10] * p[2] + m[o + 11];
      // IK uses deltas from the displayed handle: translation cancels, so solve in animation space.
      c.local[j].set(x, y, z);
      const v = posed.get(j) || new THREE.Vector3(); v.set(x * H * Bd, y * H + dy, (z + dz) * H * Bd); posed.set(j, v);
      const b = c.balls[j]; if (b) { b.position.copy(v); b.material = nm === selected ? selMat : edited.has(nm) ? editMat : jointMat; b.scale.setScalar(nm === selected ? 1.5 : 1); }
    });
    const arr = lineGeo.attributes.position.array;
    c.pairs.forEach(([a, b], i) => { const A = posed.get(a), Bv = posed.get(b); if (!A || !Bv) return; arr.set([A.x, A.y, A.z, Bv.x, Bv.y, Bv.z], i * 6); });
    lineGeo.attributes.position.needsUpdate = true; lineGeo.computeBoundingSphere();
  };
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  /** The joint under a click (or null). */
  const pickAt = ev => {
    if (!group.visible || !cache?.ready) return null;
    const r = canvas.getBoundingClientRect(); ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    // (the nearest joint to the ray, within a few pixels' reach: small balls are hard to hit)
    let best = null, bd = 0.035;
    for (const b of cache.balls) { if (!b) continue; const d = ray.ray.distanceToPoint(b.position); if (d < bd) { bd = d; best = b.userData.bone; } }
    return best;
  };
  // Half floats and a linear frame blend leave slightly skew axes. Rebuild a right-handed basis
  // before converting to a quaternion; using the uncorrected rows makes rotation rings drift.
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), axes = new THREE.Matrix4();
  const orientation = (m, j) => {
    const o = j * 12;
    X.set(m[o], m[o + 4], m[o + 8]).normalize(); Y.set(m[o + 1], m[o + 5], m[o + 9]);
    Z.crossVectors(X, Y).normalize(); Y.crossVectors(Z, X);
    return new THREE.Quaternion().setFromRotationMatrix(axes.makeBasis(X, Y, Z)).normalize();
  };
  /** World position and carried bind axes for the selected joint's handle. */
  const frameOf = name => {
    const c = cache; if (!c?.ready) return null;
    const j = c.names.indexOf(name); if (j < 0 || !posed.get(j)) return null;
    return { pos: posed.get(j).clone(), quat: orientation(c.rows, j) };
  };
  /** The joints of `names` in the frame shown, unscaled (the animation's own space) — { pos: { name: Vector3 }, quat:
   *  { name: Quaternion }, scale: [height, build] } — for moving a joint (the bones above it turned to reach). */
  const poseOf = names => {
    const out = { pos: {}, quat: {}, scale: C.bodyScale?.(0) || [1, 1] }, c = cache;
    if (!c?.ready) return null;
    for (const n of names) {
      const j = c.names.indexOf(n), p = c.points[j]; if (j < 0 || !p) return null;
      out.pos[n] = c.local[j].clone();
      out.quat[n] = orientation(c.rows, j);
    }
    return out;
  };
  /** Bone `name`'s parent's name (or null). */
  const parentOf = name => { const c = build(); if (!c) return null; const j = c.names.indexOf(name), p = j >= 0 ? c.parent[j] : -1; return p >= 0 ? c.names[p] : null; };
  return {
    group, update, pickAt, frameOf, poseOf, parentOf,
    names: () => build()?.names || [],
    setSelected: n => { selected = n; }, setEdited: list => { edited = new Set(list); },
    reset: () => { for (const b of cache?.balls || []) group.remove(b); cache = null; posed.clear(); },
  };
}
export { BONE_LIMIT };
