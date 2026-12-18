// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// City stores, sportswear, terminal and mailroom. All markings are facets of the same cached FB
// mesh as the fixture. No fonts, per-item textures, extra materials, or browser dependencies.
const ink = '#172736',
  graphite = '#243642',
  nickel = '#b9bec5',
  ivory = '#f3ede0',
  oak = '#a87a50';
const sea = '#0b5260',
  mint = '#86f2d4',
  brass = '#b8924a',
  red = '#ed6045',
  night = '#0c1520';
const sides = [-1, 1],
  up = [0, 1, 0],
  front = [0, 0, 1];
function print(f, x, y, z, w, h, dx = 0) {
  f.quad(
    [
      [x, y, z],
      [x + w, y, z],
      [x + w + dx, y + h, z],
      [x + dx, y + h, z],
    ],
    front,
  );
}
function trim(f, x, y, z, w, d, dx = 0) {
  f.quad(
    [
      [x, y, z],
      [x + w, y, z],
      [x + w + dx, y, z + d],
      [x + dx, y, z + d],
    ],
    up,
  );
}

// A tiny segmented face for illuminated wayfinding and enamel cabinet numbers. Each
// stroke is joined into the longest possible strips rather than a quad for every dot.
const type = {
  0: '75557',
  1: '26227',
  2: '71747',
  3: '71717',
  4: '55711',
  5: '74717',
  6: '74757',
  7: '71111',
  8: '75757',
  9: '75717',
  ':': '02020',
  A: '25755',
  B: '65656',
  C: '74447',
  D: '65556',
  E: '74647',
  F: '74644',
  G: '74557',
  H: '55755',
  I: '72227',
  J: '11152',
  K: '55655',
  L: '44447',
  M: '57755',
  N: '57775',
  O: '25552',
  P: '75744',
  R: '75655',
  S: '74717',
  T: '72222',
  U: '55557',
  V: '55552',
  X: '55255',
  Y: '55222',
};
function letters(f, text, x, y, z, size) {
  for (const c of text) {
    const rows = Array.from(type[c], Number);
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 3; i++) {
        let mask = 4 >> i,
          w = 1,
          h = 1;
        if (!(rows[j] & mask)) continue;
        while (rows[j] & (4 >> (i + w))) {
          mask |= 4 >> (i + w);
          w++;
        }
        while (j + h < 5 && (rows[j + h] & mask) === mask) h++;
        for (let k = 0; k < h; k++) rows[j + k] &= ~mask;
        print(f, x + i * size, y + (5 - j - h) * size, z, w * size, h * size);
      }
    x += 4 * size;
  }
}

const tau = 2 * Math.PI;
function ease(k) {
  k = Math.max(0, Math.min(1, k));
  return k * k * (3 - 2 * k);
}
// Match the right hand's pickup, pause to look, and return in the baked act_browse clip.
function browsing({ u, w }) {
  return w * (u < 0.2 ? ease(u / 0.2) : 1 - ease((u - 0.55) / 0.2));
}
// Start by drawing the item straight off its shelf. Only after it clears the neighbors
// may it swivel toward the shopper. The back of the gondola is a separate customer side.
function inspect(f, name, x, y, z, draw) {
  const slot = f.useSlot,
    side = Math.sign(slot.z);
  f.motion(name, [x, y, z], draw, (M, c) => {
    const k = browsing(c),
      turn = ease((k - 0.46) / 0.54);
    M.makeRotationY(-0.28 * turn);
    M.setPosition((slot.x + 0.08 * side - x) * turn, (1.23 - y) * turn + 0.019 * k, (slot.z - side * 0.31 - z) * (2 - k) * k);
  });
}

// Treat each complete package as one cuttable piece. A hand-placed good should take
// all of it away together (particularly labels, laces and other small loose parts).
function occupied(f, y, x, z, w, d) {
  return f.cuts?.some((c) => Math.abs(y - c[0]) < 0.012 && x + w > c[2] && x - w < c[4] && z + d > c[3] && z - d < c[5]);
}
// Pick only reachable store-supplied stock on this user's side, not a hand-placed item
// or a package behind it. Fall back to the next nearest, or just browse a cleared shelf.
function nearest(f, side, y, n, pitch, z, width, depth) {
  if (!f.useSlot || Math.sign(f.useSlot.z) !== side) return -1;
  let best = -1,
    distance = 0.34;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * pitch;
    const d = Math.abs(x - f.useSlot.x * side - 0.08);
    if (d >= distance || occupied(f, y, x * side, z * side, width, depth)) continue;
    best = i;
    distance = d;
  }
  return best;
}
function stock(f, table) {
  if (table) {
    f.tint().box(-0.75, 0.7, -0.5, 0.75, 0.76, 0.5);
    f.col(ink).box(-0.71, 0.639, -0.465, 0.71, 0.7, 0.465, 't');
    for (const s of sides) {
      f.col(oak).boxC(0, 0.673, s * 0.468, 0.696, 0.018, 0.004);
      f.push(0, 0, 0, s > 0 ? 0 : Math.PI);
      f.col(brass).box(-0.147, 0.645, 0.472, 0.147, 0.699, 0.479, 'k');
      f.col(ink);
      letters(f, 'GIFTS', -0.073, 0.652, 0.481, 0.0077);
      f.pop();
      for (const z of [-0.41, 0.41]) f.col(graphite).boxC(0.645 * s, 0.335, z, 0.032, 0.304, 0.032, 0, 'tb');
      f.col(ink).boxC(s * 0.645, 0.02, 0, 0.045, 0.02, 0.455, 0, 'b');
    }
  } else {
    f.col(graphite).box(-0.94, 0, -0.26, 0.94, 0.12, 0.26, 'tb');
    f.tint('#d6d3ca').box(-1, 0.12, -0.05, 1, 1.76, 0.05);
    f.col(ink).box(-1, 1.76, -0.066, 1, 1.8, 0.066, 'b');
    for (const s of sides) f.col(oak).boxC(s * 0.98, 0.938, 0, 0.02, 0.818, 0.06, 0, 'tb');
  }
  const colors = ['#386c80', '#e1af43', '#66916a', '#b24238', '#ddd4ba', '#426655', '#d78859', '#793d55'];
  for (const side of sides)
    for (let k = 0; k < (table ? 1 : 4); k++) {
      const y = table ? 0.76 : 0.145 + k * 0.42;
      f.push(0, y, 0, side < 0 ? Math.PI : 0);
      if (!table) {
        f.tint().box(-1, -0.025, 0.05, 1, 0, 0.294, 'k');
        f.col(ink).box(-1, -0.032, 0.294, 1, 0, 0.298, 'k');
        for (let i = 0; i < 5; i++) {
          f.col(ivory);
          print(f, -0.944 + i * 0.4, -0.026, 0.3, 0.108, 0.021);
          f.col('#ffbd60');
          print(f, -0.83 + i * 0.4, -0.026, 0.3, 0.031, 0.021);
        }
      }
      const n = table ? 8 : 12,
        pitch = (table ? 1.36 : 1.92) / n;
      const choice = table || k === 2 ? nearest(f, side, y, n, pitch, table ? 0.31 : 0.174, 0.073, table ? 0.19 : 0.126) : -1;
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * pitch,
          z = table ? 0.226 : 0.177;
        const q = (i >> 1) + 3 * k + (side + 1),
          col = colors[q % 8],
          h = table ? 0.086 + 0.015 * (q % 4) : 0.165 + 0.038 * (q % 4);
        // Box backs sit against the opaque spine. Omit those hidden faces, but include
        // the full depth when clearing a spot for a player-placed object.
        const flush = !table && q % 6 !== 1;
        if (occupied(f, y, x * side, (flush ? 0.162 : z) * side, 0.073, flush ? 0.113 : 0.104)) continue;
        const picked = i === choice;
        const pack = () => {
          if (q % 6 === 1) {
            f.col(col).lathe(
              x,
              z,
              [
                [0.062, 0],
                [0.062, h * 0.73],
                [0.032, h * 0.87],
              ],
              8,
            );
            f.col(brass).lathe(
              x,
              z,
              [
                [0.033, h * 0.87],
                [0.033, h],
                [0, h],
              ],
              8,
            );
            f.col(ivory);
            print(f, x - 0.022, h * 0.22, z + 0.064, 0.044, h * 0.3);
          } else {
            f.col(col).box(x - 0.068, 0, flush ? 0.05 : z - 0.097, x + 0.068, h, z + 0.097, picked ? '' : flush ? 'bk' : 'b');
            f.col(q % 8 === 4 ? ink : ivory);
            print(f, x - 0.068, h * 0.29, z + 0.099, 0.136, h * 0.28);
            print(f, x - 0.048, h * 0.75, z + 0.099, 0.075, h * 0.049);
            f.col(col);
            print(f, x - 0.029, h * 0.36, z + 0.101, 0.055, h * 0.14, 0.012);
          }
        };
        if (picked) inspect(f, 'package', x * side, y + h / 2, z * side, pack);
        else pack();
      }
      f.pop();
    }
}

function garments(f) {
  f.col(nickel);
  f.rod([-0.78, 1.54, 0], [0.78, 1.54, 0], 0.015);
  for (const s of sides) {
    f.col(ink).boxC(0.78 * s, 0.794, 0, 0.016, 0.76, 0.016, 0, 'b');
    f.boxC(s * 0.78, 0.024, 0, 0.02, 0.024, 0.265, 0, 'b');
    f.col(brass).boxC(s * 0.78, 1.53, 0, 0.02, 0.04, 0.02, 0, 'b');
  }
  // Tapered shoulders, contrasting rolled cuffs, brass hanger necks and alternating hems.
  function shirt(i) {
    const x = (i - 5.5) * 0.123,
      hem = [0.74, 0.79, 0.87][(i >> 1) % 3];
    f.push(x, 0, 0, Math.PI / 2 + 0.09);
    f.col(brass).box(-0.007, 1.395, -0.005, 0.007, 1.552, 0.005, 'bt');
    f.tint(['#fffaef', '#dae3eb', '#909aa9', '#525965'][(i >> 1) & 3]);
    // Fold in toward the neck rather than a row of flat panels.
    for (const s of sides) {
      f.quad(
        [
          [-0.176, hem, 0.033 * s],
          [0.176, hem, 0.033 * s],
          [0.155, 1.391, 0.033 * s],
          [-0.155, 1.391, 0.033 * s],
        ],
        [0, 0, s],
      );
      f.quad(
        [
          [0.176 * s, hem, -0.033],
          [0.176 * s, hem, 0.033],
          [0.155 * s, 1.391, 0.033],
          [0.155 * s, 1.391, -0.033],
        ],
        [s, 0.038, 0],
      );
    }
    f.quad(
      [
        [-0.176, hem, -0.033],
        [0.176, hem, -0.033],
        [0.176, hem, 0.033],
        [-0.176, hem, 0.033],
      ],
      [0, -1, 0],
    );
    for (const s of sides) {
      f.quad(
        [
          [0.155 * s, 1.391, -0.033],
          [0.155 * s, 1.391, 0.033],
          [0, 1.452, 0.033],
          [0, 1.452, -0.033],
        ],
        [s * 0.34, 0.94, 0],
      );
      for (const r of sides) {
        f.quad(
          [
            [0, 1.391, 0.033 * r],
            [0.155 * s, 1.391, 0.033 * r],
            [0.155 * s, 1.391, 0.033 * r],
            [0, 1.452, 0.033 * r],
          ],
          [0, 0, r],
        );
      }
      // Swept short sleeves. Leave their undersides open to the contrasting cuffs.
      for (const r of sides)
        f.quad(
          [
            [0.168 * s, 1.148, 0.027 * r],
            [0.25 * s, 1.174, 0.027 * r],
            [0.193 * s, 1.375, 0.029 * r],
            [0.139 * s, 1.391, 0.029 * r],
          ],
          [0, 0, r],
        );
      f.quad(
        [
          [0.25 * s, 1.174, -0.027],
          [0.25 * s, 1.174, 0.027],
          [0.193 * s, 1.375, 0.029],
          [0.193 * s, 1.375, -0.029],
        ],
        [s, 0.28, 0],
      );
      f.quad(
        [
          [0.139 * s, 1.391, -0.029],
          [0.139 * s, 1.391, 0.029],
          [0.193 * s, 1.375, 0.029],
          [0.193 * s, 1.375, -0.029],
        ],
        [s * 0.3, 1, 0],
      );
    }
    f.col(i % 3 ? ivory : graphite);
    for (const s of sides) {
      for (const r of sides)
        f.quad(
          [
            [0.168 * s, 1.127, 0.027 * r],
            [0.25 * s, 1.153, 0.027 * r],
            [0.25 * s, 1.174, 0.027 * r],
            [0.168 * s, 1.148, 0.027 * r],
          ],
          [0, 0, r],
        );
      f.quad(
        [
          [0.25 * s, 1.153, -0.027],
          [0.25 * s, 1.153, 0.027],
          [0.25 * s, 1.174, 0.027],
          [0.25 * s, 1.174, -0.027],
        ],
        [s, 0, 0],
      );
      f.quad(
        [
          [0.168 * s, 1.127, -0.027],
          [0.168 * s, 1.127, 0.027],
          [0.25 * s, 1.153, 0.027],
          [0.25 * s, 1.153, -0.027],
        ],
        [s * 0.3, -1, 0],
      );
    }
    f.col(i % 3 ? '#384758' : oak);
    print(f, -0.041, 1.357, 0.035, 0.082, 0.061);
    f.pop();
  }
  for (let i = 0; i < 12; i++) {
    if (!f.useSlot || i < 4 || i > 7) shirt(i);
    else {
      const side = i < 6 ? -1 : 1;
      const frontSide = Math.sign(f.useSlot.z);
      f.motion(
        'hangers-' + i,
        [0, 1.54, 0],
        () => {
          shirt(i);
          shirt(i + 1);
        },
        (M, c) => {
          const k = browsing(c);
          M.makeRotationX(-0.13 * k * frontSide);
          M.setPosition(0.043 * side * k, 0, 0);
        },
      );
      i++;
    }
  }
}

function tackle(f) {
  f.col('#855434').box(-0.9, 0.035, -0.25, 0.9, 0.12, 0.25);
  f.col(ink).box(-0.86, 0, -0.21, 0.86, 0.035, 0.21, 'tb');
  f.col(oak).box(-0.89, 1.034, -0.081, 0.89, 1.12, 0.081);
  for (const s of sides) {
    f.col(graphite).boxC(s * 0.85, 0.577, 0, 0.03, 0.457, 0.046, 0, 'tb');
    f.col(brass).boxC(s * 0.85, 1.077, 0, 0.037, 0.043, 0.086, 0, 'tb');
  }
  for (let i = 0; i < 9; i++) {
    const x = (i - 4) * 0.18,
      h = 2.03 + (i % 3) * 0.13;
    f.col(ink).boxC(x, 0.145, 0, 0.033, 0.025, 0.034, 0, 'b');
    const rod = () => {
      f.col('#c79860').cyl(x, 0, 0.017, 0.17, 0.535, 5, 0.014, false);
      f.col(i % 2 ? ink : sea).cyl(x, 0, 0.01, 0.535, h, 5, 0.004, false);
      f.col(brass).cyl(x, 0, 0.019, 0.46, 0.504, 5, 0.019, false);
      f.col(graphite).box(x - 0.012, 0.39, 0.01, x + 0.012, 0.42, 0.065, 'k');
      f.col(i % 3 ? nickel : brass).lathe(
        x,
        0.062,
        [
          [0, 0.417],
          [0.036, 0.417],
          [0.028, 0.431],
          [0.028, 0.452],
          [0.036, 0.464],
          [0, 0.464],
        ],
        6,
      );
      f.col(red).boxC(x, h - 0.08, 0, 0.005, 0.047, 0.005, 0, 'tb');
    };
    if (f.useSlot && Math.abs(f.useSlot.x - x) < 0.09)
      f.motion('rod', [x, 1.08, 0], rod, (M, c) => {
        const k = browsing(c);
        M.makeRotationX(-0.165 * k).setPosition(0, 0.066 * k, 0);
      });
    else rod();
  }
}

function lures(f) {
  f.col(ink).box(-1, 0, -0.12, 1, 0.28, 0.12, 'b');
  f.col(oak).box(-1, 0.28, -0.06, 1, 2, 0.04, 'b');
  f.col(graphite).box(-0.968, 0.31, 0.04, 0.968, 1.97, 0.046, 'k');
  const cols = ['#ffb938', '#e86a3a', '#9867ce', mint, '#479be8', '#e04a6a', '#9dde62'];
  for (let row = 0; row < 6; row++) {
    const y = 0.46 + row * 0.258;
    f.col(nickel).box(-0.953, y + 0.096, 0.046, 0.953, y + 0.11, 0.062, 'k');
    for (let i = 0; i < 9; i++) {
      const x = (i - 4) * 0.209,
        c = cols[(i + row * 2) % 7];
      const lure = () => {
        f.col('#d7d2c1').box(x - 0.062, y - 0.094, 0.06, x + 0.062, y + 0.099, 0.072);
        f.col(sea);
        print(f, x - 0.062, y + 0.051, 0.074, 0.124, 0.048);
        f.col(nickel);
        print(f, x - 0.012, y + 0.064, 0.076, 0.024, 0.018);
        f.col(c);
        print(f, x - 0.028, y - 0.052, 0.075, 0.027, 0.091, 0.018);
        print(f, x - 0.041, y - 0.085, 0.075, 0.049, 0.033, 0.003);
        f.col(night);
        print(f, x - 0.004, y + 0.016, 0.077, 0.013, 0.013);
      };
      if (f.useSlot && row === 3 && i === 5) inspect(f, 'lure', x, y, 0.066, lure);
      else lure();
    }
  }
}

function cooler(f) {
  f.col(ink).box(-0.5, 0, -0.36, 0.5, 1.9, -0.31, 'b');
  f.box(-0.5, 0, -0.31, 0.5, 0.25, 0.35, 'bk');
  f.box(-0.5, 1.55, -0.31, 0.5, 1.9, 0.35, 'k');
  for (const s of sides) {
    f.col(graphite).boxC(s * 0.47, 0.9, 0.02, 0.03, 0.65, 0.33, 0, 'kbt');
    f.col('#cbf4ef', 0, 1).boxC(s * 0.433, 0.9, 0.255, 0.007, 0.645, 0.009, 0, 'tb');
  }
  f.col('#b7d4cf').box(-0.44, 0.25, -0.31, 0.44, 1.55, -0.3, 'ktb');
  for (let k = 0; k < 4; k++) {
    const y = 0.25 + k * 0.326;
    f.col(nickel).box(-0.44, y, -0.3, 0.44, y + 0.022, 0.244, 'klr');
    f.col(sea);
    print(f, -0.44, y, 0.246, 0.88, 0.017);
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.205;
      const tub = () => {
        f.col([ivory, '#63958c', '#d18c62'][k % 3]).cyl(x, 0.125, 0.067, y + 0.022, y + 0.154, 8, 0.086, false);
        f.col(i % 2 ? sea : brass).lathe(
          x,
          0.125,
          [
            [0.089, y + 0.154],
            [0.089, y + 0.18],
            [0, y + 0.18],
          ],
          8,
        );
        f.col(ink);
        print(f, x - 0.04, y + 0.067, 0.209, 0.08, 0.044);
      };
      if (f.useSlot && k === 3 && i === 2) inspect(f, 'tub', x, y + 0.101, 0.125, tub);
      else tub();
    }
  }
  f.col(nickel).box(0.403, 0.635, 0.346, 0.437, 1.172, 0.359, 'k');
  f.col(sea);
  print(f, -0.467, 1.59, 0.352, 0.934, 0.27);
  f.col(ivory, 0, 1);
  letters(f, 'BAIT', -0.26, 1.64, 0.355, 0.035);
  for (let j = 0; j < 5; j++) {
    f.col(graphite);
    print(f, -0.46, 0.051 + j * 0.033, 0.352, 0.646, 0.014);
  }
  f.col(mint, 0, 1);
  letters(f, '04', 0.246, 0.104, 0.353, 0.012);
}

function load({ u, w }) {
  return w * ease(u / 0.21) * ease((1 - u) / 0.17);
}

function scale(f) {
  f.col(ink).box(-1.06, 0, -0.35, 1.06, 0.082, 0.35, 'bt');
  f.col('#447577').box(-1.1, 0.082, -0.387, 1.1, 0.823, 0.387, 't');
  f.col(nickel).box(-1.1, 0.823, -0.4, 1.1, 0.9, 0.4);
  for (const s of sides) {
    f.push(0, 0, 0, s > 0 ? 0 : Math.PI);
    f.col(ink);
    for (let j = 0; j < 13; j++) print(f, -1.015 + j * 0.168, 0.095, 0.389, 0.007, 0.722);
    f.col(brass);
    print(f, -1.1, 0.729, 0.39, 2.2, 0.019);
    f.pop();
  }
  f.col(graphite).box(-1.05, 0.9, -0.36, 0.19, 0.938, 0.36, 'b');
  f.col('#cae2e4').box(-1.025, 0.938, -0.31, 0.157, 0.95, 0.31, 'b');
  for (let i = 0; i < 8; i++) {
    f.col(i % 2 ? '#f1f6f5' : '#deedef');
    trim(f, -1.019 + 0.145 * i, 0.951, -0.295, 0.118, 0.59, 0.022);
  }
  f.col(graphite).box(0.35, 0.9, -0.2, 0.85, 0.948, 0.2, 'b');
  const tray = () => f.col(nickel).box(0.38, 0.948, -0.1, 0.82, 0.974, 0.187);
  if (f.useSlot) {
    // Only the tray and its readout respond, never the goods arranged on ice beside it.
    f.motion('tray', [0.6, 0.948, 0], tray, (M, c) => M.makeTranslation(0, -0.012 * load(c), 0));
    f.motion(
      'tare',
      [0.6, 1.19, 0],
      () => {
        f.col(ink);
        print(f, 0.448, 1.166, -0.093, 0.3, 0.12);
        f.col(mint, 0, 1);
        letters(f, '0000', 0.46, 1.19, -0.091, 0.018);
        print(f, 0.528, 1.19, -0.091, 0.008, 0.008);
      },
      (M, c) => load(c) < 0.55,
    );
    f.motion(
      'meter',
      [0.46, 1.16, 0],
      () => {
        f.col('#fbcc77', 0, 1);
        print(f, 0.46, 1.15, -0.089, 0.26, 0.011);
      },
      (M, c) => M.makeScale(0.02 + 0.98 * load(c), 1, 1),
    );
  } else tray();
  f.col(nickel);
  f.box(0.562, 0.948, -0.165, 0.638, 1.175, -0.113, 'bt');
  f.col(ink).box(0.42, 1.142, -0.19, 0.78, 1.298, -0.1);
  f.col(mint, 0, 1);
  letters(f, '0234', 0.46, 1.19, -0.096, 0.018);
  print(f, 0.528, 1.19, -0.096, 0.008, 0.008);
}

function till(f) {
  f.col(ink).box(-0.856, 0, -0.3, 0.856, 0.087, 0.3, 'tb');
  f.col('#255357').box(-0.88, 0.087, -0.324, 0.88, 0.841, 0.33, 't');
  f.col(nickel).box(-0.9, 0.841, -0.35, 0.9, 0.9, 0.35);
  for (let i = 0; i < 16; i++) f.col(oak).boxC(-0.809 + 0.084 * i, 0.462, 0.334, 0.035, 0.329, 0.01, 0, 'k');
  f.col(brass).box(0.541, 0.461, 0.33, 0.767, 0.66, 0.342, 'k');
  f.col(ink);
  letters(f, '01', 0.59, 0.512, 0.344, 0.019);
  f.box(-0.85, 0.9, -0.1, 0.4, 0.924, 0.3, 'b');
  const belt = () => {
    f.col(graphite);
    for (let i = 0; i < 9; i++) trim(f, -0.779 + 0.106 * i, 0.926, -0.081, 0.007, 0.365);
  };
  if (f.useSlot?.use === 'buy') {
    f.motion('checkout-belt', [0, 0, 0], belt, (M, c) => {
      M.makeTranslation(0.106 * ((ease((c.t % 3) / 1.6) * 5) % 1), 0, 0);
    });
    f.motion(
      'scan',
      [0, 0, 0],
      () => {
        f.col('#ff6358', 0, 1);
        trim(f, 0.198, 0.928, -0.061, 0.009, 0.326);
      },
      (M, c) => c.t % 3 < 1.6,
    );
  } else belt();
  for (const z of [-0.095, 0.282]) f.col(nickel).box(-0.85, 0.922, z, 0.4, 0.948, z + 0.018, 'b');
  f.col(graphite).box(0.5, 0.9, -0.25, 0.8, 0.958, 0.05, 'b');
  f.col(ink).box(0.61, 0.958, -0.225, 0.68, 1.12, -0.172, 'bt');
  f.box(0.506, 1.002, -0.176, 0.794, 1.2, -0.132);
  f.col('#10383c', 0, 1);
  print(f, 0.52, 1.017, -0.13, 0.26, 0.168);
  f.col(mint, 0, 1);
  letters(f, '1205', 0.568, 1.105, -0.128, 0.011);
  print(f, 0.65, 1.105, -0.128, 0.004, 0.006);
  for (let i = 0; i < 4; i++) print(f, 0.538 + i * 0.057, 1.033, -0.128, 0.044, 0.026);
  f.col(night).box(0.531, 0.958, -0.089, 0.766, 0.978, 0.037, 'b');
  f.col(nickel);
  for (let i = 0; i < 5; i++) trim(f, 0.547 + 0.042 * i, 0.98, -0.08, 0.026, 0.098);
  if (f.useSlot) {
    // A till key follows each tap; no receipts until someone checks out.
    f.motion(
      'till-key',
      [0.56, 1.046, 0],
      () => {
        f.col('#ffb64e', 0, 1);
        print(f, 0.538, 1.033, -0.125, 0.044, 0.026);
      },
      (M, c) => {
        const key = Math.floor(c.t * 2.1) % 4;
        M.makeTranslation(key * 0.057, 0, 0);
      },
    );
    if (f.useSlot.use === 'buy') {
      f.col(night).box(0.558, 1.199, -0.17, 0.745, 1.207, -0.138, 'b');
      f.motion(
        'receipt',
        [0.65, 1.205, -0.15],
        () => {
          f.col(ivory).box(0.575, 1.205, -0.154, 0.728, 1.395, -0.151, 'b');
          f.col(ink);
          for (let j = 0; j < 7; j++) {
            print(f, 0.588, 1.228 + j * 0.021, -0.149, 0.076 + (j % 3) * 0.009, 0.006);
            print(f, 0.692, 1.228 + j * 0.021, -0.149, 0.025, 0.006);
          }
        },
        (M, c) => {
          const feed = ease(((c.t % 3) - 0.82) / 0.94);
          if (!feed) return false;
          M.makeScale(1, feed, 1);
        },
      );
    }
  }
}

// Section-built running shoe: sole, welt, leather, contrasting heel and toe, padded
// open collar. The 16-shoe wall used to be ~20k triangles of overlapping ellipsoids.
function runner(f, upper, accent, s) {
  // Along x: station, half-width, vamp height, sole rise.
  const sections = [
    [-0.145, 0.024, 0.095, 0.011],
    [-0.131, 0.042, 0.118, 0.002],
    [-0.096, 0.05, 0.12, 0],
    [-0.047, 0.046, 0.113, 0],
    [0.021, 0.05, 0.078, 0],
    [0.085, 0.055, 0.061, 0],
    [0.132, 0.043, 0.05, 0.006],
    [0.148, 0.021, 0.041, 0.015],
  ];
  const dye = () => (upper ? f.col(upper) : f.tint());
  for (let i = 0; i < sections.length; i++) {
    const [x, w, h, l] = sections[i];
    const band = (x, w, h, l, z) =>
      [
        [x, l, w * 0.95 * z],
        [x, l + 0.01, w * z],
        [x, l + 0.032, w * z],
        [x, h, w * 0.71 * z],
      ].map((a) => a.map((n) => n * s));
    for (const side of sides) {
      const a = band(x, w, h, l, side);
      if ((!i || i === sections.length - 1) && side > 0) {
        const b = band(x, w, h, l, -1);
        for (let k = 0; k < 3; k++) {
          f.col([ink, ivory, accent][k]);
          f.quad([a[k], b[k], b[k + 1], a[k + 1]], [i ? 1 : -1, 0, 0]);
        }
      }
      if (!i) continue;
      const [u, v, j, m] = sections[i - 1],
        b = band(u, v, j, m, side);
      const nx = (v - w) / (x - u);
      f.col(ink);
      f.quad([a[0], b[0], b[1], a[1]], [nx, 0, side]);
      f.col(ivory);
      f.quad([a[1], b[1], b[2], a[2]], [nx, 0, side]);
      if (i === 1 || i === 7) f.col(accent);
      else dye();
      f.quad([a[2], b[2], b[3], a[3]], [nx, 0.22, side]);
    }
    if (!i) continue;
    const [u, v, j, m] = sections[i - 1];
    const bridge = (x, w, y) => [
      [x * s, y * s, w * s],
      [x * s, y * s, -w * s],
    ];
    f.col(ink);
    f.quad([...bridge(x, w * 0.95, l), ...bridge(u, -v * 0.95, m)], [0, -1, 0]);
    if (i === 2 || i === 3) f.col(night);
    else if (i === 1 || i === 7) f.col(accent);
    else dye();
    f.quad([...bridge(x, w * 0.71, h), ...bridge(u, -v * 0.71, j)], [(j - h) / (x - u), 1, 0]);
  }
  f.col(ivory);
  for (let i = 0; i < 4; i++) {
    const x = -0.04 + 0.016 * i,
      y = 0.115 - (x + 0.047) * 0.515;
    f.quad(
      [
        [x, y, 0.032],
        [x, y, -0.032],
        [x + 0.008, y - 0.004, -0.032],
        [x + 0.008, y - 0.004, 0.032],
      ].map((a) => a.map((n) => n * s)),
      [0.5, 1, 0],
    );
  }
  f.col(accent);
  for (const side of sides) {
    for (let k = 0; k < 2; k++) {
      const x = -0.067 + k * 0.029;
      f.quad(
        [
          [x, 0.04, 0.051],
          [x + 0.017, 0.04, 0.051],
          [x + 0.04, 0.076, 0.044],
          [x + 0.023, 0.076, 0.044],
        ].map(([x, y, z]) => [x * s, y * s, z * side * s]),
        [0, 0.17, side],
      );
    }
  }
}
function footwear(f) {
  f.tint().box(-1, 0.152, -0.16, 1, 2.3, -0.1);
  f.col(ink).box(-1, 0, -0.16, 1, 0.152, 0.12, 'b');
  for (const s of sides) f.col(nickel).boxC(s * 0.968, 1.206, -0.074, 0.023, 1.054, 0.026, 0, 'k');
  f.col(ink).box(-0.939, 2.034, -0.1, 0.939, 2.25, -0.021, 'k');
  f.col('#fce8bf', 0, 1);
  letters(f, 'SPRINT', -0.327, 2.07, -0.018, 0.029);
  const colors = ['#d6d7d3', '#285666', '#d15d35', '#53485c', '#15242d', '#daab47', '#276559', '#993534'];
  for (let j = 0; j < 4; j++) {
    const y = 0.42 + j * 0.44;
    const choice = j === 2 ? nearest(f, 1, y, 4, 0.46, 0.03, 0.153, 0.09) : -1;
    f.col(graphite).box(-0.94, y - 0.031, -0.1, 0.94, y, 0.12, 'k');
    f.col('#fff5d9', 0, 1);
    print(f, -0.938, y - 0.026, 0.122, 1.876, 0.017);
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.46;
      if (occupied(f, y, x, 0.01, 0.153, 0.057)) continue;
      const shoe = () => {
        f.push(x, y, 0.01, j % 2 ? Math.PI : 0);
        runner(f, colors[(i + 3 * j) % 8], [ivory, red, '#5db2bb', brass][(2 * i + j) % 4], 1);
        f.pop();
      };
      if (i === choice) inspect(f, 'shoe', x, y + 0.056, 0.01, shoe);
      else shoe();
    }
  }
}

function showcase(f) {
  f.col(ink).box(-0.31, 0, -0.31, 0.31, 0.087, 0.31, 'b');
  f.col('#e0d8c9').box(-0.3, 0.087, -0.3, 0.3, 0.94, 0.3, 'tb');
  f.col(brass).box(-0.305, 0.94, -0.305, 0.305, 0.964, 0.305);
  f.col(ink).box(-0.3, 0.964, -0.3, 0.3, 1, 0.3, 'tb');
  for (const side of sides) {
    f.push(0, 0, 0, side > 0 ? 0 : Math.PI);
    f.col(ink);
    letters(f, 'SPRINT', -0.187, 0.651, 0.302, 0.016);
    f.col(oak);
    print(f, -0.09, 0.613, 0.303, 0.18, 0.013);
    f.pop();
  }
  f.col('#fff0d1', 0, 1).box(-0.284, 1, -0.284, 0.284, 1.014, 0.284);
  f.col(graphite).lathe(
    0,
    0,
    [
      [0.171, 1.014],
      [0.147, 1.056],
      [0, 1.056],
    ],
    14,
  );
  const turntable = () => {
    f.push(0, 1.056, 0, -0.36);
    runner(f, null, red, 1.44);
    f.pop();
  };
  if (f.useSlot) f.motion('showcase', [0, 1.056, 0], turntable, (M, c) => M.makeRotationY(c.t * 0.93));
  else turntable();
  f.glass('#d9e9f0').box(-0.27, 1.014, -0.27, 0.27, 1.42, 0.27);
  f.col(nickel).box(-0.28, 1.42, -0.28, 0.28, 1.44, 0.28);
}

function treadmill(f) {
  f.col(ink).box(-0.398, 0.046, -0.945, 0.398, 0.16, 0.95);
  f.col('#222b32').box(-0.303, 0.16, -0.777, 0.303, 0.19, 0.928, 'b');
  f.col(graphite).box(-0.396, 0.16, -0.945, 0.396, 0.234, -0.777, 'b');
  for (const s of sides) {
    for (const z of [-0.85, 0.85]) f.col(ink).boxC(0.33 * s, 0.023, z, 0.062, 0.023, 0.077, 0, 'bt');
    f.col(nickel).boxC(0.35 * s, 0.181, 0.079, 0.047, 0.021, 0.852, 0, 'b');
    f.col(red);
    trim(f, 0.35 * s - 0.009, 0.204, -0.75, 0.018, 1.66);
    f.col(graphite).rod([0.36 * s, 0.205, -0.868], [0.33 * s, 1.257, -0.689], 0.036, 5);
    f.col(nickel).rod([0.345 * s, 1.025, -0.722], [0.371 * s, 0.985, -0.208], 0.02, 5);
    f.col(ink).rod([0.359 * s, 1.004, -0.456], [0.371 * s, 0.985, -0.204], 0.027, 5);
    f.col(red).boxC(0.345 * s, 1.014, -0.726, 0.036, 0.037, 0.041);
  }
  const ribs = () => {
    f.col(graphite);
    for (let k = 0; k < 18; k++) trim(f, -0.302, 0.191, -0.734 + 0.091 * k, 0.604, 0.009);
  };
  if (f.useSlot) {
    // Eighteen ribs per stride, running toward +z (opposite the user's stride). Avoid
    // aliasing a fast belt into reverse by tracking one widely spaced white edge mark.
    f.motion('running-belt', [0, 0, 0], ribs, (M, c) => M.makeTranslation(0, 0, 0.091 * (((18 * c.u + 0.43) % 1) - 0.43)));
    f.motion(
      'belt-mark',
      [0, 0, 0],
      () => {
        f.col('#adbdc1');
        for (const x of [-0.294, 0.258]) {
          trim(f, x, 0.193, -0.769, 0.036, 0.032);
          trim(f, x, 0.193, -0.727, 0.036, 0.011);
        }
      },
      (M, c) => M.makeTranslation(0, 0, 1.638 * c.u),
    );
  } else ribs();
  f.col(ink).box(-0.4, 1.152, -0.82, 0.4, 1.234, -0.57);
  f.col(graphite).box(-0.242, 1.234, -0.754, 0.242, 1.39, -0.666, 'b');
  f.col(night);
  print(f, -0.222, 1.246, -0.664, 0.444, 0.131);
  f.col(mint, 0, 1);
  letters(f, '12:03', -0.064, 1.307, -0.662, 0.009);
  const bars = () => {
    for (let i = 0; i < 13; i++) print(f, -0.193 + 0.03 * i, 1.26, -0.662, 0.024, 0.012 + Math.abs((i % 6) - 3) * 0.008);
  };
  if (f.useSlot) f.motion('cadence', [0, 1.26, 0], bars, (M, c) => M.makeScale(1, 0.92 + 0.31 * Math.sin(tau * 2 * c.u), 1));
  else bars();
  for (const s of sides) f.col(s > 0 ? red : '#48a579').boxC(0.104 * s, 1.24, -0.617, 0.055, 0.006, 0.022, 0, 'b');
  f.col(red).boxC(0, 1.173, -0.563, 0.028, 0.024, 0.011, 0, 'k');
}

function dumbbells(f) {
  for (const s of sides) {
    f.col(ink).boxC(0.764 * s, 0.483, 0, 0.036, 0.417, 0.278, 0, 'b');
    f.col(nickel).boxC(0.764 * s, 0.033, 0, 0.035, 0.033, 0.3, 0, 'b');
    f.col(red);
    print(f, 0.764 * s - 0.026, 0.137, 0.28, 0.052, 0.606);
  }
  const turn = f.m.clone().makeRotationZ(Math.PI / 2);
  for (const y of [0.38, 0.73]) {
    f.col(graphite).box(-0.728, y - 0.038, -0.256, 0.728, y, 0.122, 'lr');
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * 0.239,
        r = 0.046 + i * 0.006;
      // act_lift already supplies a single dumbbell in the right hand.
      const weight = () => {
        f.push(x, y + r, -0.07);
        f.m.multiply(turn);
        f.col(nickel).cyl(0, 0, 0.016, -0.058, 0.058, 6, 0.016, false);
        for (const s of sides) {
          const a = 0.058 * s,
            b = 0.098 * s;
          const plate = [
            [0, a],
            [r, a],
            [r, b],
            [r * 0.87, b + 0.009 * s],
            [0, b + 0.009 * s],
          ];
          f.col(ink).lathe(0, 0, s > 0 ? plate : plate.reverse(), 8);
        }
        f.pop();
      };
      if (f.useSlot && y > 0.7 && Math.abs(x - f.useSlot.x) < 0.1) f.motion('in-hand', [x, y, 0], weight, () => false);
      else weight();
      f.col(nickel);
      letters(f, String(2 * (i + 1)), x - 0.024, y - 0.031, 0.124, 0.0044);
      f.col(i < 2 ? mint : i < 4 ? brass : red);
      print(f, x - 0.077, y - 0.03, 0.124, 0.017, 0.021);
    }
  }
}

function yoga(f) {
  f.tint('#b4b7b6').box(-0.33, 0, -0.93, 0.33, 0.011, 0.93, 'b');
  f.tint();
  trim(f, -0.318, 0.012, -0.918, 0.636, 1.836);
  f.tint('#b5bdbd');
  for (const s of sides) {
    trim(f, -0.003, 0.013, 0.31 * s - 0.148, 0.006, 0.296);
    for (let k = 0; k < 5; k++) trim(f, -0.24, 0.013, s * (0.77 + k * 0.021), 0.48, 0.008);
    for (const u of sides) trim(f, 0.135 * s, 0.013, 0.51 * u, 0.012, 0.156 * u, -0.096 * s);
  }
  f.col(ivory);
  for (const s of sides) {
    trim(f, -0.097, 0.014, 0, 0.022, 0.086 * s, 0.083);
    trim(f, 0.075, 0.014, 0, 0.022, 0.086 * s, -0.083);
  }
}

function locker(f) {
  f.col(ink).box(-0.956, 0, -0.21, 0.956, 0.078, 0.18, 'bt');
  const bay = f.useSlot ? (f.useSlot.x < 0 ? 1 : 3) : -1;
  f.tint('#8d9194');
  if (bay < 0) f.box(-1, 0.078, -0.25, 1, 1.95, 0.208);
  else {
    const x = (bay - 2) * 0.392;
    f.box(-1, 0.078, -0.25, x - 0.177, 1.95, 0.208);
    f.box(x + 0.177, 0.078, -0.25, 1, 1.95, 0.208);
    f.box(x - 0.177, 0.078, -0.25, x + 0.177, 0.112, 0.208, 'lr');
    f.box(x - 0.177, 1.909, -0.25, x + 0.177, 1.95, 0.208, 'lr');
    f.col(night).box(x - 0.177, 0.112, -0.25, x + 0.177, 1.909, -0.21, 'tblr');
    f.col(graphite).box(x - 0.177, 1.258, -0.2, x + 0.177, 1.28, 0.186, 'lr');
    for (let i = 0; i < 3; i++) {
      f.col(i === 1 ? '#609ba1' : ivory).boxC(x, 1.312 + 0.064 * i, 0.02, 0.134, 0.032, 0.148, 0, 'b');
    }
    f.col(sea).boxC(x, 0.226, 0.012, 0.148, 0.114, 0.164);
    f.col(nickel).box(x - 0.147, 0.264, 0.176, x + 0.147, 0.275, 0.178, 'k');
  }
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 0.392;
    const door = () => {
      f.tint().box(x - 0.19, 0.104, 0.208, x + 0.19, 1.92, 0.234, i === bay ? '' : 'k');
      f.col(ink);
      for (const y of [0.232, 1.46]) for (let j = 0; j < 4; j++) print(f, x - 0.113, y + 0.052 * j, 0.236, 0.226, 0.017);
      f.box(x + 0.082, 0.908, 0.234, x + 0.158, 1.125, 0.243, 'k');
      f.col(nickel).box(x + 0.108, 0.946, 0.243, x + 0.132, 1.084, 0.249, 'k');
      f.col(ink);
      print(f, x - 0.064, 1.73, 0.236, 0.128, 0.099);
      f.col(ivory);
      letters(f, '0' + (i + 1), x - 0.05, 1.746, 0.238, 0.014);
    };
    // Limit the arc to the space between the frame and the user's chest.
    if (i === bay)
      f.motion('locker-door', [x - 0.19, 0, 0.221], door, (M, c) => {
        M.makeRotationY(-0.55 * ease(c.t / 0.52) * c.w);
      });
    else door();
  }
}

function mail(f) {
  f.col('#604430').box(-0.9, 0.45, -0.15, 0.9, 1.5, 0.02);
  for (let r = 0; r < 4; r++)
    for (let i = 0; i < 8; i++) {
      const x = (i - 3.5) * 0.214,
        y = 0.487 + r * 0.248;
      const selected = f.useSlot && i === 4 && r === 2;
      const flap = () => {
        f.col((i + r) % 3 ? '#b49365' : '#b99764').box(x - 0.102, y, 0.02, x + 0.102, y + 0.236, 0.035, selected ? '' : 'k');
        f.col(ink);
        print(f, x - 0.079, y + 0.163, 0.038, 0.158, 0.026);
        print(f, x + 0.043, y + 0.058, 0.038, 0.027, 0.032);
        f.col(ivory);
        print(f, x - 0.074, y + 0.052, 0.038, 0.083, 0.042);
        f.col('#74532b');
        print(f, x - 0.068, y + 0.067, 0.04, 0.027 + (i % 4) * 0.012, 0.009);
      };
      if (selected) {
        f.col(night);
        print(f, x - 0.094, y + 0.007, 0.021, 0.188, 0.22);
        f.motion('mail-door', [x - 0.1, y, 0.028], flap, (M, c) => M.makeRotationY(-1.59 * c.w * ease(c.t / 0.36)));
        f.motion(
          'letter',
          [x, y + 0.087, 0.025],
          () => {
            f.col(ivory).box(x - 0.077, y + 0.033, 0.023, x + 0.077, y + 0.141, 0.026);
            f.col(red);
            print(f, x + 0.044, y + 0.108, 0.028, 0.023, 0.024);
            f.col(graphite);
            for (let j = 0; j < 3; j++) print(f, x - 0.041, y + 0.054 + j * 0.012, 0.028, j ? 0.074 : 0.05, 0.005);
          },
          (M, c) => {
            const k = ease((c.t - 0.4) / 0.67) * ease((c.w - 0.88) / 0.12);
            M.makeRotationX(-0.2 * k).setPosition(0, 0.096 * k, 0.24 * k);
          },
        );
      } else flap();
    }
  f.col(brass).box(-0.885, 1.473, 0.02, 0.885, 1.493, 0.046, 'k');
}

// Static decorative routes, not a timetable or an overlay on the live flight UI.
function departures(f) {
  f.col(graphite).box(-1.6, 1.4, -0.1, 1.6, 2.7, -0.025);
  f.col(night).box(-1.56, 1.44, -0.025, 1.56, 2.66, -0.022, 'k');
  f.col('#ffc368', 0, 2);
  letters(f, 'DEPARTURES', -1.233, 2.458, -0.018, 0.031);
  print(f, -1.48, 2.51, -0.018, 0.184, 0.023);
  for (const s of sides) print(f, -1.417, 2.521, -0.018, 0.034, s * 0.088, -0.051);
  f.col('#46566b');
  print(f, -1.502, 2.406, -0.018, 3.004, 0.009);
  const routes = [
    ['07:25', 'LAX'],
    ['08:35', 'MIA'],
    ['09:40', 'ORD'],
    ['10:35', 'JFK'],
    ['11:20', 'DUB'],
    ['12:55', 'SEA'],
  ];
  for (let i = 0; i < routes.length; i++) {
    const [time, code] = routes[i],
      y = 2.286 - i * 0.146;
    if (!(i % 2)) {
      f.col('#18293a');
      print(f, -1.5, y - 0.028, -0.019, 3, 0.138);
    }
    f.col('#d6eeff', 0, 1);
    letters(f, time, -1.43, y, -0.016, 0.016);
    f.col('#6e8d9c');
    print(f, -0.924, y, -0.016, 0.006, 0.076);
    f.col(ivory, 0, 1);
    letters(f, code, -0.715, y, -0.016, 0.017);
    f.col('#edc285', 0, 1);
    letters(f, 'A' + (i + 1), 0.298, y, -0.016, 0.016);
    f.col(i < 2 ? mint : i === 3 ? red : brass, 0, 1);
    print(f, 0.866, y + 0.02, -0.016, 0.04, 0.04);
    for (let j = 0; j < 3; j++) print(f, 0.95 + 0.166 * j, y + 0.031, -0.016, 0.142, 0.022);
  }
  // The board's row selector advances while browsing, without changing route text.
  if (f.useSlot)
    f.motion(
      'flight-row',
      [0, 0, 0],
      () => {
        f.col('#ffbc54', 0, 1);
        print(f, -1.498, 2.268, -0.013, 0.021, 0.116);
        print(f, -1.477, 2.268, -0.013, 2.954, 0.009);
      },
      (M, c) => {
        const p = (c.t * 1.18) % 6;
        M.makeTranslation(0, -0.146 * (Math.floor(p) + (p > 5 ? -5 : 1) * ease(((p % 1) - 0.83) / 0.17)), 0);
      },
    );
}

function portal(f) {
  f.col(graphite).box(-0.62, 2.102, -0.318, 0.62, 2.25, 0.318);
  for (const s of sides) {
    f.col(ink).boxC(s * 0.56, 0.039, 0, 0.06, 0.039, 0.32, 0, 'b');
    f.col('#d5dad8').boxC(s * 0.56, 1.09, 0, 0.06, 1.012, 0.283, 0, 'bt');
    f.push(0, 0, 0, s > 0 ? 0 : Math.PI);
    f.col(mint, 0, 1);
    print(f, -0.132, 2.157, 0.32, 0.264, 0.028);
    for (const side of sides) {
      const x = 0.56 * side;
      f.col(ink).box(x - 0.042, 0.193, 0.283, x + 0.042, 2.102, 0.302, 'kt');
      f.col(nickel);
      print(f, x - 0.012, 0.244, 0.304, 0.024, 0.884);
      f.col(mint, 0, 1);
      for (let j = 0; j < 7; j++) print(f, x - 0.016, 1.702 + 0.047 * j, 0.304, 0.032, 0.024);
    }
    f.pop();
  }
}

// One continuous rounded rectangle. Parameterizing by distance keeps every bag moving
// at the same speed through the turns; opposite lanes are the same half-path mirrored.
const lane = 0.721,
  corner = 0.3,
  end = 1.967,
  straight = lane - corner;
const arc = (Math.PI / 2) * corner,
  half = 2 * (end + arc + straight);
function beltTravel(t) {
  // The island retracts at the ends before the first case rounds the corner.
  return 0.62 * Math.max(0, t - 0.38);
}
function conveyor(x, z) {
  const side = Math.sign(z);
  return (M, c) => {
    let d = (end + x * side + beltTravel(c.t)) % (2 * half);
    const flip = d >= half;
    if (flip) d -= half;
    const sign = flip ? -side : side;
    let X, Z, yaw;
    if (d < 2 * end) {
      X = d - end;
      Z = lane;
      yaw = 0;
    } else if (d < 2 * end + arc) {
      yaw = (d - 2 * end) / corner;
      X = end + corner * Math.sin(yaw);
      Z = straight + corner * Math.cos(yaw);
    } else if (d < half - arc) {
      yaw = Math.PI / 2;
      X = end + corner;
      Z = straight - (d - 2 * end - arc);
    } else {
      yaw = Math.PI - (half - d) / corner;
      X = end + corner * Math.sin(yaw);
      Z = -straight + corner * Math.cos(yaw);
    }
    M.makeRotationY(yaw + (flip ? Math.PI : 0)).setPosition(sign * X - x, 0, sign * Z - z);
  };
}

function baggage(f) {
  f.col(ink).box(-2.49, 0, -0.99, 2.49, 0.15, 0.99, 'tb');
  f.col(nickel).box(-2.6, 0.15, -1.045, 2.6, 0.428, 1.045);
  f.col(night).box(-2.547, 0.428, -0.988, 2.547, 0.478, 0.988, 'b');
  const deck = () => f.col(graphite).box(-2.277, 0.478, -0.429, 2.277, 0.62, 0.429, 'b');
  const light = () => {
    f.col('#75d9bf', 0, 1);
    print(f, -2.233, 0.579, 0.431, 4.466, 0.014);
  };
  if (f.useSlot) {
    f.motion(
      'island',
      [0, 0, 0],
      () => {
        deck();
        light();
        f.push(0, 0, 0, Math.PI);
        light();
        f.pop();
      },
      (M, c) => M.makeScale(1 - 0.17 * ease(c.t / 0.38), 1, 1),
    );
  } else deck();
  for (const s of sides) {
    f.push(0, 0, 0, s > 0 ? 0 : Math.PI);
    f.col(ink);
    print(f, -2.6, 0.245, 1.047, 5.2, 0.068);
    f.col(brass);
    print(f, -2.6, 0.251, 1.049, 5.2, 0.015);
    f.col('#47535d');
    if (f.useSlot) {
      f.motion(
        'lane-' + s,
        [0, 0, 0],
        () => {
          for (let k = 0; k < 25; k++) trim(f, -2.44 + k * 0.191, 0.48, 0.47, 0.179, 0.494, 0.061);
        },
        (M, c) => M.makeTranslation(s * (((beltTravel(c.t) + 0.09) % 0.191) - 0.09), 0, 0),
      );
      f.motion(
        'return-' + s,
        [0, 0, 0],
        () => {
          for (let k = 0; k < 4; k++) trim(f, 1.815, 0.48, -0.273 + 0.179 * k, 0.707, 0.162);
        },
        (M, c) => M.makeTranslation(0, 0, -s * (beltTravel(c.t) % 0.179)),
      );
    } else {
      for (let k = 0; k < 26; k++) trim(f, -2.486 + k * 0.191, 0.48, 0.47, 0.179, 0.494, 0.061);
      for (let k = 0; k < 5; k++) trim(f, 2.304, 0.48, -0.445 + 0.179 * k, 0.218, 0.162);
      light();
    }
    f.pop();
  }
  const bags = ['#9c4131', '#2b4c68', '#358684', '#c79a61', '#554968', '#3c654b'];
  for (let i = 0; i < 6; i++) {
    const z = i % 2 ? 0.721 : -0.721;
    const x = (i - 2.5) * 0.782;
    const caseBody = () => {
      f.push(x, 0.48, z, i % 2 ? -0.067 : Math.PI + 0.074);
      f.col(bags[i]).box(-0.239, 0, -0.167, 0.239, 0.274, 0.167, 'b');
      f.col(ink).box(-0.244, 0.11, -0.171, 0.244, 0.13, 0.171, 'tb');
      for (const s of sides) f.col(nickel).boxC(0.079 * s, 0.293, 0, 0.012, 0.019, 0.015, 0, 'bt');
      f.col(ink).box(-0.109, 0.309, -0.019, 0.109, 0.339, 0.019, 'b');
      for (const s of sides) f.col('#d8c2a2').boxC(s * 0.156, 0.138, 0, 0.013, 0.138, 0.174, 0, 'b');
      f.col(ivory);
      trim(f, 0.042, 0.277, 0.039, 0.07, 0.104, -0.009);
      f.col(graphite);
      trim(f, 0.051, 0.279, 0.091, 0.042, 0.021);
      f.pop();
    };
    if (f.useSlot) f.motion('case-' + i, [x, 0.48, z], caseBody, conveyor(x, z));
    else caseBody();
  }
}

export { inspect, browsing, scale as fishScale, letters };

export function addRetail(models) {
  models({
    shop_shelf: (f) => stock(f, false),
    display: (f) => stock(f, true),
    clothes_rack: garments,
    rod_rack: tackle,
    lure_wall: lures,
    bait_fridge: cooler,
    fish_counter: scale,
    checkout: till,
    shoe_wall: footwear,
    shoe_plinth: showcase,
    treadmill,
    weights: dumbbells,
    yoga_mat: yoga,
    lockers: locker,
    mailboxes: mail,
    flight_board: departures,
    security_arch: portal,
    baggage_belt: baggage,
  });
}
