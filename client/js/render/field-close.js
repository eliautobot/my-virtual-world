// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Walking-distance crop meshes. Same origin, +X flower face, head heights and
// attribute format as field-plants.js, so a stalk changes detail in place.
import * as THREE from 'three';

const tau = 2 * Math.PI, golden = 2.39996323;
const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const radial = a => vec(Math.cos(a), 0, Math.sin(a));
const up = vec(0, 1, 0);
const shift = (p, axis, d) => p.clone().addScaledVector(axis, d);
const colour = (hex, gain = 1) => new THREE.Color(hex).multiplyScalar(gain);

export function fieldClose(kind) {
  if (!['sunflower', 'maize', 'ears'].includes(kind)) throw new RangeError('Unknown field crop');
  const pos = [], normal = [], rgb = [], tint = [], index = [];
  function v(p, n, col, dyed = 1) {
    pos.push(p);
    normal.push(n.clone().normalize());
    rgb.push(...col.toArray().map(t => Math.round(255 * Math.min(1, t))));
    tint.push(dyed);
    return pos.length - 1;
  }
  // Specify the lit side by its normals. Folded blades keep their sky light
  // from either side; the flower disk and bracts face away from one another.
  function tri(a, b, c) {
    const face = pos[b].clone().sub(pos[a]).cross(pos[c].clone().sub(pos[a]));
    if (face.dot(normal[a].clone().add(normal[b]).add(normal[c])) < 0) index.push(a, c, b);
    else index.push(a, b, c);
  }
  const quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
  function join(a, b) {
    for (let i = 1; i < a.length; i++) quad(a[i - 1], a[i], b[i], b[i - 1]);
  }
  const sun = kind === 'sunflower', h = sun ? 1.93 : 2.38;
  // Centreline of the tapered stem. A bowed neck on the heavy flower.
  const axis = y => vec(sun ? -0.059 * (y / h) ** 2 : 0, y, 0);
  if (kind !== 'ears') {
    let prev;
    for (const [y, r, col] of [[-0.04, 0.032, 0x354213], [0.61, 0.029, 0x667729], [1.2, 0.024, 0x7a9239],
      [h - 0.18, 0.018, 0x94a541], [sun ? h - 0.035 : h, sun ? 0.024 : 0.009, 0xb0af45]]) {
      const row = [];
      for (let j = 0; j < 6; j++) {
        const dir = radial(j * tau / 6);
        row.push(v(shift(axis(y), dir, r), shift(dir, up, 0.32), colour(col, j % 2 ? 1 : 0.74)));
      }
      if (prev) for (let i = 0; i < 6; i++) quad(prev[i], prev[(i+1)%6], row[(i+1)%6], row[i]);
      prev = row;
    }

    for (let i = 0; i < (sun ? 8 : 9); i++) {
      // Swirling phyllotaxis versus the two ranks of corn blades.
      const a = sun ? 0.21 + i * golden : i * Math.PI + 0.73 * Math.sin(i * 2.2) + 0.4;
      const out = radial(a), side = radial(a + tau / 4), y = h * (0.134 + i * (sun ? 0.102 : 0.085));
      const root = axis(y), len = sun ? 0.58 - i * 0.033 : 0.79 - i * 0.041 + 0.055 * Math.cos(3.6 * i);
      const arch = sun ? 0.17 + i * 0.004 : 0.24 + i * 0.017 + 0.041 * Math.sin(1.72 * i);
      const twist = Math.sin(a * 2.8) * 0.07;
      function point(t, w, lift, roll = 0) {
        return shift(shift(shift(root, out, len * t), side, w + twist * t * t),
          up, lift * arch + roll * w + (sun ? 0.012 : i * 0.012) * t);
      }
      if (sun) {
        // A petiole runs into a bright central rib. The two lobes wrap back
        // on either side of its base, then fold down to a drooping point.
        const scale = (0.84 + i * 0.044) * (i % 2 ? 1.08 : 0.9);
        const width = 0.205 - i * 0.008;
        let last = [-1, 1].map(sign => v(point(0, sign * 0.013, 0), up, colour(0x374e13)));
        for (const [t, w, height, slope] of [[0.32, 0.63, 0.81, -0.5], [0.49, 1, 1, -0.02], [0.69, 0.84, 0.88, 0.36], [0.865, 0.44, 0.42, 0.74]]) {
          const row = [-1, 0, 1].map(sign => {
            const margin = Math.abs(sign);
            const u = t === 0.32 ? t - 0.145 * margin : t + sign * twist * 0.4;
            const p = point(u, sign * w * width, height - margin * (0.28 + 0.12 * Math.sin(22*t + i + sign)), twist * 3.6);
            const n = shift(shift(up, out, slope), side, sign * 0.52 - twist);
            return v(p, n, colour(margin ? (sign < 0 ? 0x24471f : 0x315516) : 0x557930, scale));
          });
          if (last.length === 2) {
            tri(last[0], last[1], row[1]); tri(last[0], row[0], row[1]); tri(last[1], row[1], row[2]);
          } else {
            // The diagonal of each leaf panel is a raised vein. Follow the
            // panel's edge so each vein stays registered as the leaf bends.
            for (const k of [0, 2]) {
              quad(last[1], last[k], row[k], row[1]);
              const n = normal[last[1]];
              const vein = (p, shade) => v(shift(p, up, 0.0014), n, colour(shade, scale));
              tri(vein(pos[last[1]], 0x8a9d45), vein(pos[last[1]].clone().lerp(pos[row[1]], 0.16), 0x6b8437),
                vein(pos[last[1]].clone().lerp(pos[row[k]], 0.85), 0x3d6722));
            }
          }
          last = row;
        }
        const end = v(point(1, 0, -0.35 + i * 0.06), shift(up, out, 1.6), colour(0x668828, scale));
        tri(last[0], last[1], end); tri(last[1], last[2], end);
      } else {
        let last;
        // Rising leaf sheath, swept blade and twisting dry tip. Lift the
        // upper blades while the older bottom leaves hang below their nodes.
        for (const [t, width, lift] of [[0, 0.02, 0], [0.19, 0.065, 0.57], [0.40, 0.091, 0.88], [0.59, 0.083, 0.87], [0.81, 0.05, 0.46]]) {
          const roll = (t - 0.28) * (i % 2 ? 1.04 : -1.28);
          const row = [-1, 0, 1].map(sign => {
            const p = point(t, width * sign, lift + Math.abs(sign) * 0.087, roll);
            const n = shift(shift(up, out, (t - 0.4) * 2.8 - i * 0.07), side, -0.22 * sign - roll);
            return v(p, n, colour(sign ? 0x396425 : 0x84a736, (0.5 + t) * (0.78 + i * 0.04)));
          });
          if (last) join(last, row);
          last = row;
        }
        const tip = v(point(1, 0, -0.51 + i * 0.042 + 0.27 * Math.cos(i*3.2)), shift(up, out, 1.4), colour(i < 3 ? 0xc2a651 : 0x83a02a));
        tri(last[0], last[1], tip); tri(last[1], last[2], tip);
      }
    }
  }
  if (sun) {
    const centre = vec(0.002, h, 0), face = vec(0.941, 0.338, 0), vertical = vec(-0.338, 0.941, 0);
    const spoke = a => vec(0, 0, Math.cos(a)).addScaledVector(vertical, Math.sin(a));
    const disk = (a, radius, d) => shift(shift(centre, spoke(a), radius), face, d);
    // An overlapping, pointed green involucre behind the gold rays.
    const dome = r => 0.049 - 1.73 * r * r;
    const rear = v(disk(0, 0, -0.086), face.clone().negate(), colour(0x50651b));
    for (let j = 0; j < 18; j++) {
      const a = j * tau / 18, da = tau / 18, n = shift(spoke(a), face, -1.4);
      const l = v(disk(a, 0.137, dome(0.137)), n, colour(0x446119));
      const r = v(disk(a + da, 0.137, dome(0.137)), n, colour(0x738529));
      tri(rear, l, r);
      tri(l, r, v(disk(a + da/2, 0.177, -0.049 - 0.012*Math.cos(j)), n, colour(0x94a839)));
    }
    // Two offset whorls: warm, recurved outer rays and lighter, cupped
    // inner rays. Each has its own length, curl, fold and drift.
    for (let layer = 0; layer < 2; layer++) for (let j = 0; j < 18; j++) {
      const a = (j + 0.47 * layer) * tau / 18 + 0.041 * Math.sin(j * 4 + layer);
      const bend = Math.sin(j * 2.4 + layer), tip = 0.30 - layer * 0.018 + bend * 0.024;
      const curl = (layer ? 0.01 : -0.052) + Math.sin(j * 23.1 + layer * 4) * 0.044;
      const ray = (u, side, span, depth, col) => {
        const t = a + side * span + bend * 0.095 * u * u;
        const n = shift(shift(face, spoke(a), -curl * 6 + (u - 0.5) * 0.22), spoke(a+tau/4), -0.42 * side + 0.14 * bend);
        return v(disk(t, 0.104 + u * (tip - 0.104), depth + curl * u * u), n, colour(col, 0.92 + 0.08 * bend), 0);
      };
      const base = ray(0, 0, 0, 0.001, 0xc85b03);
      const A = [-1, 0, 1].map(s => !layer && !s ? null : ray(0.26, s, 0.222, 0.005 + 0.013 * Math.abs(s) + layer * 0.014, s ? 0xf6aa0b : 0xdb7000));
      const B = [-1, 0, 1].map(s => ray(0.637 + 0.083 * s * bend, s, 0.12, 0.004 + 0.017 * Math.abs(s) + layer * 0.016, s ? 0xffdf36 : 0xffbf0b));
      const end = ray(1, 0, 0, 0.014, 0xffef67);
      if (layer) {
        tri(base, A[0], A[1]); tri(base, A[1], A[2]);
        join(A, B);
      } else {
        tri(base, A[0], A[2]); tri(A[0], A[2], B[1]);
        tri(A[0], B[0], B[1]); tri(A[2], B[2], B[1]);
      }
      tri(end, B[0], B[1]); tri(end, B[1], B[2]);
    }
    // A domed disk with a warm rim, inset florets and a raised seed spiral.
    const apex = v(disk(0, 0, dome(0)), face, colour(0x28150f), 0);
    const ring = (r, hex) => Array.from({ length: 18 }, (_, i) => {
      const a = i * tau / 18;
      return v(disk(a, r, dome(r)), shift(face, spoke(a), r * 3.46), colour(hex, 0.72 + 0.28 * Math.sin(19.99*i)), 0);
    });
    const inner = ring(0.113, 0x381d0e), edge = ring(0.137, 0x7d3912);
    for (let i = 0; i < 18; i++) {
      const j = (i + 1) % 18;
      tri(apex, inner[i], inner[j]); quad(inner[i], inner[j], edge[j], edge[i]);
    }
    for (let i = 0; i < 76; i++) {
      const a = i * golden, r = 0.128 * Math.sqrt((i + 1) / 76), z = dome(r);
      const n = shift(face, spoke(a), 0.4);
      const seed = (offset, radius, col, lift) => v(disk(a + offset/r, r + radius, z + lift), n, colour(col), 0);
      tri(seed(-0.0073, 0.006, 0x190d08, -0.003), seed(0.007, 0.007, 0x4d2210, -0.002),
        seed(0, -0.009, i % 3 ? 0x623317 : 0x9e5214, 0.009));
    }
  } else if (kind === 'maize') {
    // Ears wrapped in pale folded husks with silk protruding at the top.
    for (let j = 0; j < 2; j++) {
      const dir = radial(0.46 + j*Math.PI), root = axis(1.02 + j*0.43);
      const ear = (t, a, radius, hex) => {
        const n = radial(a);
        const q = shift(shift(shift(root, dir, 0.184*t), up, 0.34*t), n, radius);
        return v(q, shift(n, up, 0.4), colour(hex));
      };
      const bottom = ear(0, 0, 0, 0x3c5713), tip = ear(1, 0, 0, 0xc2ca59);
      for (let i = 0; i < 5; i++) {
        const a = i*tau/5, b = (i+1)*tau/5;
        const l = ear(0.32, a, 0.055, 0x92ae40), r = ear(0.32, b, 0.055, 0x647c21);
        const m = ear(0.75, a+0.24, 0.051, 0xc0c84a), n = ear(0.75, b+0.24, 0.051, 0x779b2d);
        tri(l, r, bottom); quad(l, r, n, m); tri(m, n, tip);
        tri(m, n, ear(1.08, a+0.75, 0.043, 0xce8b26));
      }
    }
    for (let i = 0; i < 9; i++) {
      const dir = radial(i*golden), side = radial(i*golden + tau / 4);
      const tuft = (t, w, col) => v(shift(shift(axis(h-0.12+t*(0.19 + i*0.01)), dir, t*(0.21-i*0.024)), side, w), shift(up, dir, 0.5), colour(col), 0);
      const root = tuft(0, 0, 0x69541b), l = tuft(0.46,-0.015,0xd49d45), r = tuft(0.47,0.015,0xecbd57);
      tri(root,l,r); tri(l,r,tuft(1,0,0xffde8c));
      tri(l,r,tuft(0.82,0.045,0xf3c35a));
    }
  } else if (kind === 'ears') {
    for (let i = 0; i < 5; i++) {
      const a = i * golden, dir = radial(a), side = radial(a + tau / 4), r = 0.12 + i * 0.05, h = 0.99 + (i*7%5)*0.045;
      const at = (d, w, depth, hex) => v(shift(shift(vec(0,h+d,0), dir, r*(h+d)+depth), side, w), shift(up, dir, 0.63), colour(hex));
      const l = at(-0.013, -0.007, 0, 0xcaa462), t = at(-0.013, 0.007, 0, 0xedd8ac);
      quad(at(-0.58,-0.006,0,0x865e29), at(-0.58,0.006,0,0xa77a30),t,l);
      for (let j = 0; j < 6; j++) {
        const s = j % 2 ? 1 : -1, d = j*0.022 - 0.16;
        const twist = 0.019 * Math.cos(j * golden + i);
        const base = at(d - 0.015, 0, 0, 0xb47931), shoulder = at(d + 0.032, s*0.033, twist, 0xead3a0);
        const top = at(d + 0.067, s*0.02, twist * 1.15, 0xfff8d2), rib = at(d + 0.039, -s*0.006, s*0.017, 0xffeabd);
        quad(base, shoulder, top, rib);
        tri(shoulder, top, at(d + 0.12, s*0.055, twist * 2, 0xffffeb));
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos.flatMap(p => p.toArray()), 3));
  g.setAttribute('normal', new THREE.Int8BufferAttribute(normal.flatMap(n => n.toArray().map(x => Math.round(x * 127))), 3, true));
  g.setAttribute('color', new THREE.Uint8BufferAttribute(rgb, 3, true));
  g.setAttribute('aTint', new THREE.Uint8BufferAttribute(tint, 1));
  g.setIndex(index);
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}
