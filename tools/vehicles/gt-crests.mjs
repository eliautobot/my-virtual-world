// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).

// Inlaid relief fitted over the studio's physical shields. A closed silhouette
// is legible at arm's length; the separate original pin-width rods were not.
import { Shape, ShapeUtils, Vector3 } from 'three';

const crests = {
  f40: [416, 2130, 0.506],
  f8: [518, 2395, 0.55],
  p930: [598, 1817, 0.506],
  gt3: [595, 2060, 0.509],
};
const flank = { f40: [658, 865], f8: [703, 967] };
function outline() {
  const s = new Shape();
  s.moveTo(-36, 38);
  s.lineTo(-27, 51);
  s.lineTo(-25, 62);
  s.lineTo(-20, 54);
  s.lineTo(-14, 61);
  s.lineTo(-14, 54);
  s.quadraticCurveTo(-2, 54, 9, 42);
  s.lineTo(3, 43);
  s.lineTo(12, 35);
  s.lineTo(6, 36);
  s.bezierCurveTo(12, 25, 5, 22, 19, 11);
  s.quadraticCurveTo(26, 7, 28, 1);
  s.bezierCurveTo(41, 12, 24, 33, 48, 43);
  s.bezierCurveTo(37, 30, 53, 32, 39, 14);
  s.lineTo(45, 17);
  s.quadraticCurveTo(40, 3, 29, -5);
  s.bezierCurveTo(31, -12, 24, -19, 21, -21);
  s.lineTo(28, -31);
  s.lineTo(19, -57);
  s.lineTo(9, -60);
  s.lineTo(12, -53);
  s.lineTo(16, -51);
  s.lineTo(19, -33);
  s.lineTo(5, -24);
  s.lineTo(4, -19);
  s.lineTo(-1, -33);
  s.lineTo(-17, -46);
  s.lineTo(-19, -51);
  s.lineTo(-30, -50);
  s.lineTo(-25, -44);
  s.lineTo(-21, -41);
  s.lineTo(-9, -26);
  s.quadraticCurveTo(-11, -19, -7, -11);
  s.quadraticCurveTo(-15, -4, -18, 8);
  s.lineTo(-29, 7);
  s.lineTo(-32, -6);
  s.lineTo(-41, -11);
  s.lineTo(-40, -2);
  s.lineTo(-36, 13);
  s.lineTo(-20, 17);
  s.lineTo(-32, 25);
  s.lineTo(-44, 15);
  s.lineTo(-50, 18);
  s.lineTo(-48, 24);
  s.lineTo(-34, 34);
  s.lineTo(-15, 28);
  s.quadraticCurveTo(-8, 35, -14, 42);
  s.lineTo(-21, 40);
  s.lineTo(-31, 33);
  s.lineTo(-36, 34);
  s.closePath();
  return s.getPoints(6);
}

// Coordinates below are in mm in the same frame as the source GLB.
export function pinwork(n, e, x, y, z) {
  const f = crests[n];
  if (!f) return false;
  if (e.name.startsWith('Coachwork')) return n === 'f8' && e.t === 'Chrome';
  if (!e.name.startsWith('Cloisonne')) return false;
  if (flank[n] && x > 600) return e.t === 'Onyx' && y > flank[n][0] - 18;
  const dy = y - f[0],
    dz = z - f[1],
    si = Math.sin(f[2]),
    co = Math.cos(f[2]);
  if (flank[n]) return e.t === 'Grille' && dy * si - dz * co > -17.45;
  return e.t === 'Onyx' && x < 4 && dy * co + dz * si > 4.7;
}
function heightAt(skin, y, z, side, dz) {
  const { p, idx } = skin;
  let h = -Infinity;
  for (let j = 0; j < idx.length; j += 3) {
    const a = 3 * idx[j],
      b = 3 * idx[j + 1],
      c = 3 * idx[j + 2];
    if (side * p[a] < 0.65) continue;
    const u = y * 0.001 - p[a + 1],
      v = z * 0.001 + dz - p[a + 2];
    const ay = p[b + 1] - p[a + 1],
      az = p[b + 2] - p[a + 2],
      by = p[c + 1] - p[a + 1],
      bz = p[c + 2] - p[a + 2];
    const det = ay * bz - az * by;
    if (Math.abs(det) < 1e-12) continue;
    const l = (u * bz - v * by) / det,
      r = (ay * v - az * u) / det;
    if (l < -0.001 || r < -0.001 || l + r > 1.001) continue;
    h = Math.max(h, side * 1000 * (p[a] * (1 - l - r) + p[b] * l + p[c] * r));
  }
  if (!Number.isFinite(h)) throw Error('Crest outside shield');
  return h;
}
export function castBadges(n, entries, dx, dz, material) {
  const f = crests[n];
  if (!f) return [];
  const [cy, cz, a] = f;
  const o = outline(),
    tri = ShapeUtils.triangulateShape(o, []);
  const p = [],
    idx = [],
    ids = [],
    normal = [];
  const black = material('Jet enamel', 0x101113),
    metal = material('Cast chrome', 0xe2e4e5);
  function stamp(frame, w, h, id) {
    const m = o.map(({ x, y }) => frame((x * w) / 98, ((y - 1) * h) / 122));

    for (const [i, j, k] of tri) {
      const a = m[i],
        b = m[j],
        c = m[k];
      const u = new Vector3().subVectors(b, a),
        v = new Vector3().subVectors(c, a),
        N = u.cross(v).normalize();
      // Position and normals share the same tangent frame, also on the curved fender.
      for (const v of [a, b, c]) {
        p.push(dx + v.x * 0.001, v.y * 0.001, dz + v.z * 0.001);
        normal.push(...N);
        ids.push(id);
      }
      const q = ids.length - 3;
      idx.push(q, q + 1, q + 2);
    }
  }
  const ferrari = !!flank[n];
  const height = ferrari ? 4.1 : 5.5;
  stamp(
    (u, v) => new Vector3(u, cy + Math.cos(a) * height + Math.sin(a) * v, cz + Math.sin(a) * height - Math.cos(a) * v),
    ferrari ? 23 : 11.5,
    ferrari ? 29 : 14,
    black
  );
  if (ferrari) {
    const skin = entries.find((e) => e.name.startsWith('Trace') && e.slot === 'Fittings' && e.t === 'Signal');
    const [sy, sz] = flank[n];
    for (const side of [1, -1])
      stamp(
        (u, v) => {
          const y = sy + v + 2,
            z = sz - side * u;
          return new Vector3(side * (heightAt(skin, y, z, side, dz) + 1.36), y, z);
        },
        31,
        37,
        black
      );
  }
  if (n === 'f8')
    stamp(
      (u, v) =>
        new Vector3(
          -u,
          722 + Math.cos(0.808) * v + Math.sin(0.808) * 7.5,
          -2066 + Math.sin(0.808) * v - Math.cos(0.808) * 7.5
        ),
      43,
      56,
      metal
    );
  return [{ slot: 'Fittings', name: 'Cloisonne | relief', t: 'Inlay', key: 'details', joint: 0, idx, p, normal, ids }];
}
