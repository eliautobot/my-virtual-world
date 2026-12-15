// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).

// All measurements in the local millimetre frame of the studio GLBs,
// before chassis centring. Ring profile stations run from outer lip to hub.
// [cx,cy,cz, rx,ry, dz/dx,dz/dy] on one side of the car.
const tails = {
  gtr: [
    [692, 863, 2106, 96, 91, -0.34, -0.35],
    [485, 843, 2195, 75, 71, -0.26, -0.37],
  ],
  f8: [
    [579, 768, 1996, 73, 72, -0.31, -0.05],
    [737, 767, 1948, 73, 72, -0.31, -0.05],
  ],
};
const forward = {
  gtr: [
    [642, 659, 1964, 29, 28, -0.1, -0.11],
    [705, 688, 1914, 24, 24, -0.09, -0.12],
    [762, 698, 1867, 24, 24, -0.1, -0.12],
  ],
  gt3: [
    [698, 686, 1698, 32, 27, -0.074, -0.06],
    [651, 730, 1660, 14.6, 14.4, 0.57, -0.46],
    [744, 730, 1664, 14.6, 14.4, -0.54, -0.46],
    [651, 647, 1665, 14.6, 14.4, 0.57, 0.5],
    [744, 647, 1668, 14.6, 14.4, -0.54, 0.5],
  ],
  f8: [[778, 584, 1967, 33, 31, -0.05, -0.025]],
};
const rubber = 0x131116,
  graphite = 0x35383f,
  chrome = 0xb5c1c9,
  ice = 0x6f92b8,
  smoke = 0x24303e;
const ruby = 0xb20b19,
  scarlet = 0xf73433,
  dark = 0x500415,
  pearl = 0xe4e5d6;
const tail = 0x85252b,
  lamp = 0xd8ddd6; // light IDs in vehicle-effects.js
const afterburner = [
  [1.024, -36, rubber],
  [1.024, -5, rubber],
  [0.989, -1, graphite],
  [0.964, 0.3, dark],
  [0.92, 1, ruby],
  [0.868, 3, scarlet],
  [0.839, 4, tail],
  [0.78, 5, tail],
  [0.727, 3, ruby],
  [0.699, 0.4, dark],
  [0.66, -2, ruby],
  [0.606, -1, dark],
  [0.544, -3, ruby],
  [0.492, -5, rubber],
  [0.435, -7, graphite],
  [0.38, -4, chrome],
  [0.356, -4, pearl],
  [0.3, -3, chrome],
  [0.23, -4, 0x9ba2a4],
  [0.12, -3, pearl],
  [0, -2],
];
const twin = [
  [1.008, -91, rubber],
  [1.008, -25, graphite],
  [0.998, -4, rubber],
  [0.964, 1, dark],
  [0.907, 4, ruby],
  [0.869, 4, dark],
  [0.826, 3, ruby],
  [0.795, 3, scarlet],
  [0.751, 3, tail],
  [0.686, 2, tail],
  [0.637, -2, ruby],
  [0.587, -5, dark],
  [0.53, -11, ruby],
  [0.467, -13, rubber],
  [0.389, -14, graphite],
  [0.365, -13, rubber],
  [0.33, -12, chrome],
  [0.312, -11, graphite],
  [0.286, -10, smoke],
  [0.21, -9, rubber],
  [0, -8],
];
const projector = [
  [1.06, -7, graphite],
  [1, 0, chrome],
  [0.93, 2, rubber],
  [0.865, 3, ice],
  [0.827, 4, chrome],
  [0.787, 4, graphite],
  [0.702, 4.4, lamp],
  [0.58, 6.1, ice],
  [0.526, 7, smoke],
  [0.43, 8.2, 0x34475f],
  [0.25, 9.6, 0x45596b],
  [0, 10.2, 0x212938],
];
const led = [
  [1, -2, graphite],
  [0.94, 0, rubber],
  [0.88, 1, chrome],
  [0.792, 1, ice],
  [0.716, 2, lamp],
  [0.51, 2.5, pearl],
  [0.395, 2.9, lamp],
  [0, 3],
];

export function machinedLamps(n, dx, dz, material) {
  const all = [];
  // Use the same indexed batches, night response and damage as the body.
  // Each adjacent pair of stations shares its edge positions exactly.
  for (const dir of [-1, 1]) {
    const list = (dir === 1 ? forward : tails)[n];
    if (!list) continue;
    const p = [],
      normal = [],
      idx = [],
      ids = [];
    for (const [cx, cy, cz, rx, ry, su, sv] of list) {
      const profile = dir < 0 ? (n === 'gtr' ? afterburner : twin) : rx < 20 ? led : projector;
      const count = dir < 0 ? 88 : 48;
      for (const side of [-1, 1]) {
        const flip = side * dir;
        for (let i = 1; i < profile.length; i++) {
          const [r0, d0, pigment] = profile[i - 1],
            [r1, d1] = profile[i],
            dr = r1 - r0,
            dd = d1 - d0;
          const base = p.length / 3;
          const paint = material('Optic ' + pigment.toString(16), pigment);
          // Keep the emitting lip a distinct band; interpolate lens tints
          // inside each passive reflector instead of painting flat rings.
          const next = profile[i][2] ?? pigment;
          const end =
            [tail, lamp].includes(next) || [tail, lamp].includes(pigment)
              ? paint
              : material('Optic ' + next.toString(16), next);
          for (let j = 0; j < count; j++) {
            const a = (j * Math.PI * 2) / count,
              c = Math.cos(a),
              s = Math.sin(a);
            // Cross the surface derivatives. The slope terms account for
            // the tilted face without shearing the concentric ring centres.
            const nx = side * (ry * c * dd + rx * ry * su * dr),
              ny = rx * s * dd + rx * ry * sv * dr,
              nz = -dir * rx * ry * dr;
            const length = Math.hypot(nx, ny, nz);
            for (const [r, d, finish] of [
              [r0, d0, paint],
              [r1, d1, end],
            ]) {
              const u = rx * r * c,
                v = ry * r * s;
              const centre = side < 0 && n === 'gtr' ? cx - 10 : cx;
              p.push(
                dx + (side * (centre + u)) / 1000,
                (cy + v) / 1000,
                dz + (dir * (cz + d + su * u + sv * v)) / 1000
              );
              normal.push(nx / length, ny / length, nz / length);
              ids.push(finish);
            }
            const l = base + 2 * j,
              b = base + 2 * ((j + 1) % count);
            if (flip > 0) {
              idx.push(l, b, l + 1);
              if (r1) idx.push(b, b + 1, l + 1);
            } else {
              idx.push(l, l + 1, b);
              if (r1) idx.push(b, l + 1, b + 1);
            }
          }
        }
      }
    }
    all.push({
      slot: 'Lights',
      name: dir < 0 ? 'Coaxial tail lamps' : 'Projector lenses',
      t: 'Optics',
      key: 'details',
      joint: 0,
      idx,
      p,
      normal,
      ids,
    });
  }
  return all;
}

// These carriers only held maps in the guide. The studio already has
// modelled badges. Remove the carriers, never their supporting paint.
export function blankCarrier(n, e, x, y, z) {
  if (e.slot !== 'Fittings' || !e.name.startsWith('Trace')) return false;
  if (n === 'f40' && e.t === 'Signal' && y < 560 && x > 870 && z > 720 && z < 920) return true;
  if (x > 85) return false;
  if (n === 'f8' && e.t === 'Rubber' && z < -2025 && y > 676 && y < 756) return true;
  if (n === 'rx7' && (e.t === 'Onyx' || e.t === 'Rubber'))
    return (z > 1900 && y > 510 && y < 600) || (z < -2100 && y > 685 && y < 750);
  if (n === 'nsx' && (e.t === 'Chrome' || e.t === 'Onyx')) return z > 2050 && y > 490 && y < 550;
  if (n === 'gt3' && e.t === 'Badge') return z > 1980;
  if (n === 'p930' && e.t === 'Badge') return z > 1740 || (z < -1950 && y > 633);
  return false;
}
// Only the four circular cartridges are replaced. Preserve e.g. the
// side repeaters, third brake light and independent bumper reflectors.
export function oldCartridge(n, e, x, y, z) {
  if (!tails[n] || e.slot !== 'Lights' || z > -1730) return false;
  if (!e.name.startsWith('Trace')) return true;
  if (!['Clear', 'Red', 'Smoke'].includes(e.t)) return false;
  return n === 'gtr' ? x > 384 && x < 804 && y > 750 && y < 965 : x > 489 && x < 824 && y > 683 && y < 850;
}
export function aperture(n, x, y, z) {
  for (const [a, b, c, rx, ry] of tails[n] || []) {
    const r = Math.hypot((x - a) / rx, (y - b) / ry);
    if (r > 0.9 && r < 1.075 && Math.abs(z + c) < 130) return true;
  }
  return false;
}
