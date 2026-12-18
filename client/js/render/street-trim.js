// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Stroked enamel lettering. Map the pen onto any curved body panel without
// one texture, decal mesh or font request per vehicle. Coordinates in tenths.
const glyphs = {
  0: '1090a1a99a1a090110',
  6: 'a01001091a9aa9a69505',
  A: '0a4060aa 2686',
  C: 'a01001091aaa',
  E: 'a0000aaa 0585',
  G: 'a01001091aaaa565',
  H: '000a a0aa 05a5',
  I: '00a0 505a 0aaa',
  L: '000aaa',
  N: '0a00aaa0',
  O: '1090a1a99a1a090110',
  P: '0a0090a1a49505',
  R: '0a0090a1a49505 55aa',
  S: 'a01001041595a6a99a0a',
  T: '00a0 505a',
  X: '00aa 0aa0',
  Y: '0055a0 555a',
};
export function paintText({ panel }, text, point, height, color, weight = 0.061, aspect = 0.622) {
  const w = height * aspect,
    step = w + height * 0.28;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === ' ') continue;
    const left = step * (i - (text.length - 1) / 2) - w / 2;
    for (const line of glyphs[text[i]].split(' ')) {
      const coord = (j) => parseInt(line[j], 16) / 10;
      for (let k = 2; k < line.length; k += 2) {
        const x = left + w * coord(k - 2),
          y = height * (0.5 - coord(k - 1)),
          u = left + w * coord(k),
          v = height * (0.5 - coord(k + 1));
        const r = (height * weight) / Math.hypot(x - u, y - v),
          dx = r * (u - x),
          dy = r * (v - y);
        const corner = (a, b, t, s) => point(a + dx * t - dy * s, b + dy * t + dx * s);
        panel(corner(x, y, -0.66, -1), corner(x, y, -0.66, 1), corner(u, v, 0.66, 1), corner(u, v, 0.66, -1), color);
      }
    }
  }
}

// Independent wheel stream. Tread, bead and diamond-cut spokes share the
// same spin axis. The reverse face uses the same template on the other side.
export function streetWheel({ pen, patch, steps, panel, cylinder, alongX }, radius, half, kind) {
  pen.bucket = 'wheel';
  pen.joint = 0;
  const bus = kind === 'bus',
    cab = kind === 'taxi',
    R = radius,
    r = R * (bus ? 0.587 : cab ? 0.661 : 0.703),
    tau = 2 * Math.PI;
  const tyre = 0x191c22,
    graphite = 0x292f37,
    satin = 0x959da5,
    bright = 0xd8dee3;
  const ring = (x, r, t) => [x, Math.cos(t) * r, Math.sin(t) * r];
  const circle = steps(bus ? 28 : 24, 0, tau);
  for (const s of [-1, 1]) {
    const band = (path, color) => patch(path, circle, ([x, y], t) => ring(x * half * s, y, t), color, s > 0);
    band(
      [
        [0, R],
        [0.74, R],
        [0.918, R * 0.968],
        [1, R * 0.88],
        [0.96, r + 0.006],
      ],
      tyre
    );
    band(
      [
        [0.996, R * 0.86],
        [0.997, R * 0.833],
      ],
      0x292c32
    );
    band(
      [
        [0.96, r + 0.006],
        [0.97, r],
        [0.97, r - 0.012],
        [0.78, r - 0.018],
      ],
      satin
    );
    if (s < 0) {
      band([[0.78, r - 0.018], [-0.48, r - 0.018]], graphite);
      band([[-0.48, r - 0.018], [-0.47, 0.022]], 0x414852);
      continue;
    }
    band(
      [
        [0.78, r - 0.018],
        [0.48, r - 0.018],
        [0.47, 0.022],
      ],
      graphite
    );
    if (bus) {
      band(
        [
          [0.65, 0.215],
          [0.84, 0.194],
          [0.87, 0.099],
          [0.95, 0.084],
        ],
        satin
      );
      // Stamped cut-outs: one facing disc each, not a solid cylinder through the hub.
      const disc = (x, y, z, size, col, n) =>
        patch([0, size], steps(n, 0, tau), (r, t) => [s * x, y + r * Math.cos(t), z + r * Math.sin(t)], col, s < 0);
      for (const t of steps(9, 0, 0.9 * tau)) {
        const [, y, z] = ring(0, 0.15, t);
        disc(0.873 * half, y, z, 0.027, graphite, 7);
        disc(0.972 * half, y * 0.55, z * 0.55, 0.011, bright, 5);
      }
    } else {
      for (let i = 0; i < 5; i++) {
        const a = (i * tau) / 5;
        cylinder(0.007, 0.011, 6, satin, s * (0.864 * half + 0.017), 0.039 * Math.cos(a), 0.039 * Math.sin(a), alongX);
      }
      const n = cab ? 10 : 6,
        da = tau / n;
      for (let i = 0; i < n; i++) {
        const t = da * i;
        const blade = (p) => panel(...(s < 0 ? p.reverse() : p));
        const at = (a, b, d) => ring(s * half * d, a * r, t + da * b);
        blade([at(0.22, -0.2, 0.78), at(0.965, -0.06, 0.815), at(0.965, 0.48, 0.815), at(0.22, 0.21, 0.78)], cab ? satin : 0x434b56);
        blade([at(0.23, -0.18, 0.853), at(0.965, -0.048, 0.954), at(0.965, 0.135, 0.954), at(0.23, 0.068, 0.853)], bright);
        if (!cab) blade([at(0.47, 0.12, 0.894), at(0.957, 0.34, 0.925), at(0.957, 0.463, 0.925), at(0.47, 0.195, 0.894)], bright);
      }
    }
    cylinder(bus ? 0.085 : 0.053, 0.032, 12, graphite, s * (0.865 * half), 0, 0, alongX);
    cylinder(bus ? 0.062 : 0.026, 0.015, 10, bus ? satin : bright, s * (0.865 * half + 0.016), 0, 0, alongX);
  }
}
