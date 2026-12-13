// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Native interiors. Keep work surfaces clear and at shared/surfaces.js heights, including the
// pan and prep board (shared/eating.js). Front is +Z; all trim lives in the existing instance.
const walnut = '#644432',
  oak = '#b78054',
  brass = '#c79b60',
  iron = '#273035',
  steel = '#a5afb4',
  porcelain = '#f4f1eb',
  ink = '#171e22',
  quartz = '#e1dbd2',
  lamp = '#ffe3b8';

// Two triangles for flush inlays, retaining the current colour.
function face(f, x0, y0, x1, y1, z) {
  f.quad(
    [
      [x0, y0, z],
      [x1, y0, z],
      [x1, y1, z],
      [x0, y1, z],
    ],
    [0, 0, 1],
  );
}
function strip(f, x0, z0, x1, z1, y) {
  f.quad(
    [
      [x0, y, z0],
      [x1, y, z0],
      [x1, y, z1],
      [x0, y, z1],
    ],
    [0, 1, 0],
  );
}

// Shadow lines between drawers, a stepped plinth and bronze tab pulls.
function base(f, w, top) {
  f.col(iron).box(-w + 0.025, 0, -0.31, w - 0.025, 0.08, 0.24, 'tb');
  f.tint('#b9aca4').box(-w, 0.08, -0.33, w, top, 0.28, 't');
  f.col(brass).box(-w, top - 0.014, 0.28, w, top, 0.307, 'kt');
}
function drawers(f, left, right, top, count) {
  for (let i = 0; i < count; i++) {
    const y = top - 0.018 - (i * (top - 0.098)) / count,
      x = (left + right) / 2;
    f.tint().box(left + 0.005, y - (top - 0.098) / count + 0.009, 0.28, right - 0.005, y, 0.305, 'k');
    f.col(brass).box(x - 0.093, y - 0.042, 0.305, x + 0.093, y - 0.023, 0.326, 'k');
  }
}

// Each flowing tap has a thin, bright core and droplets spreading from the
// impact. Anchor the top to the underside of the spout, not the actor's hands.
function tap(f, x, z, top, water) {
  f.motion('flow', [x, top, z], () => {
    f.col('#84d6f6').lathe(x, z, [[0.019, water], [0.008, water + 0.021], [0.011, top]], 7);
    f.col('#e6fbff', 0, 1).lathe(x, z + 0.008, [[0.002, water], [0.002, top]], 4);
  }, (m, { t, w }) => {
    if (w < 0.02) return false;
    const r = w * (0.92 + 0.08 * Math.sin(22 * t));
    m.makeScale(r, Math.min(1, w * 2), r);
  }, 'wash');
  f.motion('splash', [x, water, z], () => {
    f.col('#c8effc');
    f.lathe(x, z, [[0.033, water + 0.002], [0.028, water + 0.002]], 10);
    for (let j = 0; j < 6; j++) {
      const a = j * Math.PI / 3;
      f.sph(x + 0.026 * Math.cos(a), water + 0.009 * (1 + j % 3), z + 0.026 * Math.sin(a), 0.004, 0.006, 0.004, 4, 2);
    }
  }, (m, { t, w }) => {
    if (w < 0.5) return false;
    const u = (t * 4) % 1, r = 0.54 + u * 0.45;
    m.makeScale(r, 0.1 + 4 * u * (1 - u), r);
  }, 'wash');
}

// Rain from the fitted shower head. Two interlaced sets of short streaks,
// each travelling one spacing per cycle, not separate particles per droplet.
function rain(f, x, z, head, floor, dx, dz) {
  const pitch = (head - floor) / 8;
  // Thin streams start right under the disk. Break into drops as they fan out.
  f.col('#addcf0');
  for (let j = 0; j < 7; j++) {
    const a = j * 2 * Math.PI / 7, ox = Math.cos(a), oz = Math.sin(a);
    const v = 0.08 + 0.019 * (j % 3), r = 0.056 + 0.13 * v;
    f.rod([x + 0.056 * ox, head, z + 0.056 * oz], [x + r * ox + dx * v, head - v * (head - floor), z + r * oz + dz * v], 0.0027, 3);
  }
  for (let group = 0; group < 2; group++) {
    f.motion('rain' + group, [x, head, z], () => {
      for (let j = group; j < 10; j += 2) {
        const angle = j * Math.PI / 5, cs = Math.cos(angle), sn = Math.sin(angle);
        for (let i = 0; i < 7; i++) {
          const v = (i + 0.25 * (j % 3)) / 8, r = 0.056 + 0.13 * v;
          const px = x + r * cs + v * dx, pz = z + r * sn + v * dz;
          const y = head - v * (head - floor);
          f.col(j % 3 ? '#9cd9f0' : '#d6f4ff');
          f.box(px - 0.0027, y - pitch * (0.19 + 0.075 * (j % 4)), pz - 0.0027, px + 0.0027, y, pz + 0.0027, 'tb');
        }
      }
    }, (m, { t, w }) => {
      if (w < 0.02) return false;
      const u = (t * 6 + 0.5 * group) % 1;
      m.makeScale(1, w, 1).setPosition(u * dx / 8, -pitch * u * w, u * dz / 8);
    });
  }
  f.motion('spray', [x + dx, floor, z + dz], () => {
    f.col('#d4f1fc');
    for (let j = 0; j < 14; j++) {
      const a = j * Math.PI / 7, r = 0.14 + 0.022 * (j % 4);
      f.sph(x + dx + r * Math.cos(a), floor + 0.012 * (1 + j % 3), z + dz + r * Math.sin(a), 0.009, 0.013, 0.009, 4, 2);
    }
  }, (m, { t, w }) => {
    if (w < 0.9) return false;
    m.makeRotationY(t * 2.3);
    m.elements[5] = 0.81 + 0.48 * Math.sin(t * 17);
  });
}

function simmer(f) {
  // Front right burner, shared/eating.js STOVE_PAN. The agent's FoodTable
  // already supplies a specific pot for a recipe, so never stack two pans.
  const x = 0.92, y = 0.94, z = 0.13;
  f.motion('hob', [x, y, z], () => {
    f.col('#ff642e', 0, 1).lathe(x, z, [[0.123, y + 0.001], [0.09, y + 0.001]], 18);
    f.col('#ffa132', 0, 1).lathe(x, z, [[0.115, y + 0.002], [0.111, y + 0.002]], 18);
  }, (m, { w, t }) => {
    if (w < 0.01) return false;
    const r = w * (0.977 + 0.023 * Math.sin(t * 6));
    m.makeScale(r, 1, r);
  }, 'cook');
  f.motion('skillet', [x, y, z], () => {
    f.col(iron).lathe(x, z, [[0.098, y], [0.113, y + 0.038], [0.106, y + 0.038], [0.1, y + 0.012]], 16);
    f.col(walnut).rod([0.815, 0.966, z], [0.68, 0.985, z], 0.013);
    f.col('#ecb259').lathe(x, z, [[0.103, 0.962], [0, 0.962]], 16);
    for (let j = 0; j < 10; j++) {
      const r = j % 2 ? 0.069 : 0.036;
      f.col(j % 3 ? '#b04c25' : '#78a34b').sph(x + r * Math.cos(j * 2.4), 0.965, z + r * Math.sin(j * 2.4), 0.014, 0.01, 0.012, 5, 3);
    }
  }, (m, { item }) => !item, 'cook');
  for (let i = 0; i < 2; i++) {
    const x0 = x + (i ? 0.052 : -0.052);
    f.motion('steam' + i, [x0, 1.005, z], () => {
      f.glass('#fff7de');
      for (let j = 0; j < 4; j++) {
        const a = j * 1.6;
        f.sph(x0 + 0.014 * Math.cos(a), 1.005 + 0.026 * j, z + 0.014 * Math.sin(a), 0.017 + j * 0.004, 0.024, 0.017 + j * 0.004, 5, 3);
      }
    }, (m, { t, w }) => {
      const u = (t * 0.91 + i * 0.5) % 1, r = w * Math.sin(Math.PI * u);
      if (r < 0.02) return false;
      m.makeScale(r, r, r).setPosition(0.022 * Math.sin(u * 5 + i), 0.25 * u, 0);
    }, 'cook');
  }
}

function kitchen(f) {
  base(f, 1.5, 0.88);
  drawers(f, -1.5, -0.85, 0.88, 1);
  drawers(f, -0.85, -0.2, 0.88, 1);
  drawers(f, -0.2, 0.4, 0.88, 3);
  drawers(f, 1.1, 1.5, 0.88, 2);
  // Worktop cut through over the inset basin; solid sides rather than an overpainted slab.
  f.col(quartz).box(-1.5, 0.88, -0.33, -1.025, 0.92, 0.33, 'br').box(-0.475, 0.88, -0.33, 1.5, 0.92, 0.33, 'bl');
  for (const [a, b] of [
    [-0.33, -0.175],
    [0.175, 0.33],
  ])
    f.box(-1.025, 0.88, a, -0.475, 0.92, b, 'brl');
  f.col(steel);
  for (const side of [-1, 1]) {
    const z = side * 0.175,
      x = -0.75 + side * 0.275;
    f.quad(
      [
        [-1.025, 0.881, z],
        [-0.475, 0.881, z],
        [-0.475, 0.92, z],
        [-1.025, 0.92, z],
      ],
      [0, 0, -side],
    );
    f.quad(
      [
        [x, 0.881, -0.175],
        [x, 0.881, 0.175],
        [x, 0.92, 0.175],
        [x, 0.92, -0.175],
      ],
      [-side, 0, 0],
    );
    strip(f, -1.037, z, -0.463, z + side * 0.012, 0.921);
    strip(f, x, -0.175, x + side * 0.012, 0.175, 0.921);
  }
  f.col('#62747e');
  strip(f, -1.025, -0.175, -0.475, 0.175, 0.881);
  f.col(ink).cyl(-0.75, 0, 0.033, 0.881, 0.884, 8);
  f.col(brass).cyl(-0.75, -0.235, 0.018, 0.92, 1.172, 8).box(-0.766, 1.155, -0.235, -0.734, 1.176, -0.048);
  f.col(iron).box(-0.765, 1.135, -0.075, -0.735, 1.155, -0.05, 't');

  if (f.useSlot && f.using('wash')) {
    f.glass('#83cde7');
    strip(f, -1.024, -0.174, -0.476, 0.174, 0.899);
    tap(f, -0.75, -0.062, 1.135, 0.899);
  }
  if (f.useSlot && f.using('cook')) simmer(f);

  // Sea-glass tile splash, walnut reveal and six flush cabinet doors.
  f.col('#748e8e').box(-1.5, 0.92, -0.33, 1.5, 1.45, -0.315, 'tb');
  f.col('#a8bfbb');
  for (let k = 0; k < 15; k++) {
    const x = k * 0.2 - 1.5;
    face(f, x + 0.004, 0.92, x + 0.196, 1.45, -0.312);
  }
  f.col(walnut).box(-1.5, 1.45, -0.33, 1.5, 2.184, -0.026);
  f.box(-1.5, 2.184, -0.33, 1.5, 2.2, 0);
  for (let k = 0; k < 6; k++) {
    const x = k * 0.5 - 1.5;
    f.tint('#f7f2ed').box(x + 0.006, 1.488, -0.026, x + 0.494, 2.179, 0, 'k');
  }
  f.col(lamp, 0, 2).box(-1.46, 1.452, -0.026, 0.36, 1.47, -0.017, 'k');
  f.col(iron).box(0.39, 1.378, -0.305, 1.11, 1.46, 0.136);
  f.col(steel).box(0.385, 1.401, 0.136, 1.115, 1.454, 0.142, 'k');

  f.col(ink).box(0.4, 0.92, -0.26, 1.1, 0.935, 0.26, 'b');
  f.col('#b3b7b9');
  for (const x of [0.58, 0.92])
    for (const z of [-0.12, 0.13]) {
      const r = x > 0.75 === z < 0 ? 0.105 : 0.08;
      f.lathe(
        x,
        z,
        [
          [r, 0.94],
          [r - 0.007, 0.94],
        ],
        14,
      );
    }
  f.col(iron).box(0.4, 0.093, 0.28, 1.1, 0.875, 0.306, 'k');
  f.col(ink);
  face(f, 0.426, 0.14, 1.074, 0.675, 0.31);
  f.col('#553c33');
  face(f, 0.465, 0.18, 1.035, 0.59, 0.311);
  f.col('#ab7b54');
  for (const y of [0.29, 0.39, 0.49]) face(f, 0.49, y, 1.01, y + 0.008, 0.313);
  f.col(steel).box(0.427, 0.655, 0.306, 1.073, 0.685, 0.33, 'k');
  for (const x of [0.475, 1.025]) f.box(x - 0.028, 0.745, 0.306, x + 0.028, 0.801, 0.326, 'k');
  f.col('#89cec5', 0, 1);
  for (const x of [0.71, 0.735, 0.76, 0.785]) face(f, x, 0.759, x + 0.013, 0.786, 0.309);
}

function counter(f) {
  base(f, 0.9, 0.9);
  drawers(f, -0.9, -0.3, 0.9, 3);
  drawers(f, -0.3, 0.3, 0.9, 1);
  drawers(f, 0.3, 0.9, 0.9, 1);
  f.col(quartz).box(-0.9, 0.9, -0.33, 0.9, 0.94, 0.33, 'b');
  f.col(oak).box(-0.3, 0.94, -0.15, 0.15, 0.96, 0.15, 'b');
  for (let i = 0; i < 7; i += 2) {
    f.col('#cb9567');
    strip(f, -0.3 + i * 0.06, -0.15, -0.27 + i * 0.06, 0.15, 0.9608);
  }
  f.col('#dd4936').sph(0.4, 0.985, 0, 0.046, 0.045, 0.046, 8, 5);
  f.col('#638044').sph(0.399, 1.027, 0, 0.028, 0.006, 0.021, 5, 2);
  if (!f.useSlot) return;

  // The resident's prepared dish already occupies PREP_BOARD. A bare board
  // instead gets produce under the hands. Three chop contacts per act_prep.
  f.motion('produce', [0, 0.961, 0], () => {
    f.col('#dc7341').rod([-0.152, 0.982, 0.094], [-0.018, 0.982, 0.094], 0.021, 8);
    f.col('#5e984a').rod([-0.149, 0.982, 0.094], [-0.213, 0.973, 0.076], 0.009, 5);
    for (const [x, z] of [[0.031, 0.068], [0.072, 0.092], [0.069, 0.044]]) {
      f.col('#df7042').cyl(x, z, 0.021, 0.961, 0.973, 8);
      f.col('#ffa345').lathe(x, z, [[0.015, 0.974], [0, 0.974]], 8);
    }
  }, (m, { item }) => !item);
  f.motion('slice', [0, 0.96, 0.092], () => {
    f.col('#f0834e').rod([-0.015, 0.982, 0.092], [-0.003, 0.982, 0.092], 0.021, 8);
  }, (m, { u, item }) => {
    if (item) return false;
    const r = (3 * u + 0.5) % 1;
    if (r > 0.58) return false;
    const v = r / 0.58;
    m.makeTranslation(0.115 * v, 0.048 * Math.sin(v * Math.PI), -0.075 * v);
  });
  f.motion('herbs', [-0.073, 0.961, -0.082], () => {
    for (let i = 0; i < 8; i++) {
      const x = -0.076 + Math.cos(0.81 * i) * 0.056, z = -0.074 + Math.sin(2 * i) * 0.03;
      f.col(i % 2 ? '#81af36' : '#43934b').boxC(x, 0.966, z, 0.014, 0.005, 0.008, i, 'b');
    }
  }, (m, { u, w }) => {
    const v = (3 * u + 0.5) % 1, hop = w * Math.max(0, Math.sin(Math.PI * 2 * v));
    m.makeRotationY(0.27 * hop).setPosition(0, 0.032 * hop, -0.018 * hop);
  });
}

function fridgeInterior(f) {
  // The half behind the moving leaf is hollow. The crown remains continuous
  // so player-placed goods on top are still supported while the door is open.
  f.col('#86949e').box(-0.4, 0.075, -0.36, 0.4, 1.89, 0.267, 'ft');
  f.col(iron);
  face(f, -0.397, 0.075, 0.397, 0.598, 0.269);
  face(f, -0.397, 0.598, 0.018, 1.89, 0.269);
  f.col('#bccdd3').box(0.018, 0.585, -0.245, 0.376, 1.882, -0.233, 'k');
  f.col('#d6e3e9').box(0, 0.585, -0.245, 0.018, 1.89, 0.267, 'blkt');
  f.box(0.376, 0.585, -0.245, 0.4, 1.89, 0.267, 'brkt');
  f.box(0.018, 1.85, -0.245, 0.376, 1.89, 0.267, 'tlrk');
  f.col('#dbfbff', 0, 1).box(0.038, 1.838, 0.113, 0.352, 1.85, 0.152, 't');
  for (const h of [0.616, 0.892, 1.196, 1.492]) {
    f.col('#d8e3ec').box(0.018, h - 0.018, -0.233, 0.376, h, 0.253, 'lrk');
    f.col('#789baa');
    face(f, 0.02, h - 0.016, 0.375, h - 0.009, 0.254);
  }
  for (let i = 0; i < 3; i++) {
    const x = 0.089 + i * 0.107;
    f.col(['#f3e6c7', '#e19835', '#98b549'][i]);
    f.lathe(x, 0.116, [[0.044, 1.492], [0.044, 1.676], [0.021, 1.703], [0.021, 1.733], [0, 1.733]], 8);
    f.col(ink).cyl(x, 0.116, 0.023, 1.731, 1.765, 8);
    f.col('#fff5e1');
    face(f, x - 0.028, 1.537, x + 0.028, 1.628, 0.161);
    f.col(['#31579a', '#e1703e', '#528d45'][i]);
    face(f, x - 0.028, 1.565, x + 0.028, 1.609, 0.163);
    f.col(i % 2 ? '#e58c34' : '#c95742').sph(x, 1.241, 0.175, 0.052, 0.045, 0.048, 7, 4);
    f.col('#83ac58').sph(x, 0.685, 0.131, 0.06, 0.069, 0.073, 7, 4);
  }
  f.col('#bed6e0').box(0.028, 0.616, 0.221, 0.366, 0.719, 0.24);
  for (let i = 0; i < 2; i++) {
    const y = 0.892 + 0.093 * i;
    f.col('#e6e4d9').box(0.05, y, -0.025, 0.302, y + 0.077, 0.21, 'bt');
    f.col(i ? '#487e80' : '#cb6a3d').box(0.041, y + 0.077, -0.03, 0.31, y + 0.093, 0.216, 'b');
  }
}

function fridgeDoor(f, x, open) {
  f.col('#c7ced1').box(x - 0.194, 0.585, 0.269, x + 0.194, 1.884, 0.308, open ? '' : 'k');
  const h = x * 0.265;
  f.col(iron).box(h - 0.016, 0.875, 0.308, h + 0.016, 1.524, 0.332, 'k');
  f.col(steel).box(h - 0.021, 0.85, 0.332, h + 0.021, 1.549, 0.36, 'k');
}

function fridge(f) {
  f.col(ink).box(-0.377, 0, -0.34, 0.377, 0.075, 0.251, 'tb');
  if (!f.useSlot) {
    f.col('#86949e').box(-0.4, 0.075, -0.36, 0.4, 1.89, 0.267);
    f.box(-0.4, 1.89, -0.36, 0.4, 1.9, 0.33);
    f.col(iron);
    face(f, -0.397, 0.075, 0.397, 1.896, 0.269);
    for (const x of [-0.2, 0.2]) fridgeDoor(f, x, false);
  } else {
    fridgeInterior(f);
    f.col('#86949e').box(-0.4, 1.89, -0.36, 0.4, 1.9, 0.33);
    fridgeDoor(f, -0.2, false);
    f.motion('coldDoor', [0.382, 0, 0.307], () => {
      fridgeDoor(f, 0.2, true);
      f.col(iron);
      face(f, 0.294, 1.74, 0.361, 1.76, 0.31);
    }, (m, { w, t }) => {
      m.makeRotationY(w * (1.208 + 0.014 * Math.sin(3 * t)));
    });
  }
  f.col('#b8c2c7').box(-0.394, 0.084, 0.269, 0.394, 0.568, 0.308, 'k');
  f.col(iron).box(-0.32, 0.475, 0.308, 0.32, 0.522, 0.343, 'k');
  f.col(steel).box(-0.32, 0.492, 0.343, 0.32, 0.53, 0.353, 'k');
  // Dispenser with inset black fascia, paddles, icons and a ridged catch tray.
  f.col(iron).box(-0.336, 0.912, 0.308, -0.106, 1.423, 0.32, 'k');
  f.col(ink).box(-0.34, 1.266, 0.32, -0.102, 1.421, 0.358, 'k');
  f.col('#78ddcf', 0, 1);
  for (const x of [-0.307, -0.245, -0.183]) {
    face(f, x, 1.338, x + 0.037, 1.37, 0.36);
    face(f, x, 1.311, x + 0.028, 1.317, 0.36);
  }
  for (const x of [-0.268, -0.173]) f.col(steel).box(x - 0.03, 0.985, 0.32, x + 0.03, 1.222, 0.329, 'k');
  f.col(ink).box(-0.336, 0.906, 0.32, -0.106, 0.941, 0.36, 'k');
  f.col(steel);
  for (let i = 0; i < 8; i++) strip(f, -0.323 + i * 0.027, 0.326, -0.315 + i * 0.027, 0.356, 0.943);
  f.col(iron);
  if (!f.useSlot) face(f, 0.294, 1.74, 0.361, 1.76, 0.31);
}

// Soft-edge loft. Each row is half width/depth, corner radius, height, normal slope.
// A negative radial component turns the last rings inward for the bath.
function loft(f, rows, steps = 2) {
  const n = 4 * (steps + 1);
  let prev;
  for (const [w, d, r, y, ny, nr = 1] of rows) {
    const start = f.buf().P.length / 3;
    for (let c = 0; c < 4; c++)
      for (let j = 0; j <= steps; j++) {
        const a = ((c + j / steps) * Math.PI) / 2,
          u = Math.cos(a),
          v = Math.sin(a);
        f.vert((c === 0 || c === 3 ? w - r : r - w) + u * r, y, (c < 2 ? d - r : r - d) + v * r, u * nr, ny, v * nr);
      }
    if (prev != null)
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        f.tri(prev + i, prev + j, start + j);
        f.tri(start + j, start + i, prev + i);
      }
    prev = start;
  }
  for (let i = 1; i < n - 1; i++) f.tri(prev, prev + i, prev + i + 1);
}

function chair(f, x, z, yaw, cafe) {
  f.push(x, 0, z, yaw);
  const frame = cafe ? iron : walnut;
  f.col(frame);
  for (const side of [-1, 1]) {
    const a = 0.173 * side;
    for (const b of [-0.18, 0.124]) f.box(a - 0.016, 0, b - 0.016, a + 0.016, 0.417, b + 0.016, 'tb');
    f.box(a - 0.016, 0.418, -0.204, a + 0.016, 0.838, -0.176, 'tb');
  }
  f.box(-0.198, 0.387, -0.207, 0.198, 0.419, 0.149, 't');
  f.col(cafe ? '#b76c41' : '#46585c');
  f.push(0, 0, -0.027);
  loft(
    f,
    [
      [0.21, 0.187, 0.035, 0.416, -0.2],
      [0.21, 0.187, 0.035, 0.445, 0.1],
      [0.196, 0.173, 0.03, 0.46, 1, 0],
    ],
    1,
  );
  f.pop();
  // Open back with a tapered central splat, contrast metal caps, curved top rail.
  f.col(frame).box(-0.064, 0.418, -0.203, 0.064, 0.727, -0.182, 'tb');
  f.col(cafe ? oak : walnut).box(-0.207, 0.713, -0.207, 0.207, 0.846, -0.172);
  for (const side of [-1, 1]) {
    f.boxC(side * 0.205, 0.779, -0.161, 0.017, 0.061, 0.044, -side * 0.42);
    f.col(brass);
    face(f, side * 0.173 - 0.015, 0.744, side * 0.173 + 0.015, 0.809, -0.17);
    f.col(cafe ? oak : walnut);
  }
  f.pop();
}

function dining(f) {
  f.tint().box(-0.8, 0.723, -0.45, 0.8, 0.76, 0.45);
  f.col(walnut).box(-0.785, 0.702, -0.435, 0.785, 0.723, 0.435, 't');
  for (const s of [-1, 1]) {
    f.box(-0.7, 0.638, s * 0.385 - 0.018, 0.7, 0.702, s * 0.385 + 0.018, 'tlr');
    f.box(0.72 * s - 0.018, 0.638, -0.36, 0.72 * s + 0.018, 0.702, 0.36, 'tfk');
    for (const end of [-1, 1]) {
      const x = 0.72 * s,
        z = 0.38 * end;
      f.col(brass).box(x - 0.026, 0, z - 0.026, x + 0.026, 0.067, z + 0.026, 'tb');
      f.col(walnut).box(x - 0.033, 0.067, z - 0.033, x + 0.033, 0.702, z + 0.033, 't');
      chair(f, 0.42 * s, 0.78 * end, end === 1 ? Math.PI : 0, false);
      f.col(walnut);
    }
  }
}

function cafe(f, n) {
  const r = n === 4 ? 0.48 : 0.36,
    spread = n === 4 ? 0.7 : 0.62;
  f.tint().lathe(
    0,
    0,
    [
      [0, 0.725],
      [r, 0.725],
      [r, 0.748],
      [r - 0.01, 0.76],
      [0, 0.76],
    ],
    18,
  );
  f.col(brass).lathe(
    0,
    0,
    [
      [r - 0.025, 0.71],
      [r - 0.007, 0.71],
      [r - 0.007, 0.725],
    ],
    18,
  );
  f.col(iron).lathe(
    0,
    0,
    [
      [0.22, 0],
      [0.22, 0.021],
      [0.074, 0.052],
      [0.04, 0.09],
      [0.04, 0.663],
      [0.12, 0.725],
    ],
    10,
  );
  f.col(brass).cyl(0, 0, 0.044, 0.082, 0.123, 10, 0.044, false);
  chair(f, 0, spread, Math.PI, true);
  chair(f, 0, -spread, 0, true);
  if (n === 4) for (const s of [-1, 1]) chair(f, spread * s, 0, (-s * Math.PI) / 2, true);
}

function bar(f) {
  f.col(ink).box(-1.5, 0.075, -0.3, 1.5, 1.05, 0.253, 't');
  f.box(-1.46, 0, -0.275, 1.46, 0.075, 0.222, 'tb');
  // Fluted walnut, brass band and rail, deep bullnose.
  for (let i = 0; i < 26; i++) {
    const x = i * 0.115 - 1.49;
    f.col(i % 3 === 0 ? '#744532' : '#88503a').box(x, 0.076, 0.253, x + 0.102, 0.984, 0.286, 'kb');
  }
  f.col(brass).box(-1.49, 0.91, 0.286, 1.49, 0.93, 0.29, 'k');
  f.box(-1.5, 0.205, 0.336, 1.5, 0.231, 0.358);
  for (const x of [-1.41, 0, 1.41]) f.box(x - 0.017, 0.195, 0.253, x + 0.017, 0.241, 0.336, 'f');
  f.col('#362521').box(-1.55, 1.014, -0.32, 1.55, 1.1, 0.38);
  f.col(brass);
  face(f, -1.543, 1.026, 1.543, 1.043, 0.382);
  for (const x of [-1.1, -0.37, 0.37, 1.1]) {
    f.col(iron).lathe(
      x,
      0.55,
      [
        [0.2, 0],
        [0.2, 0.022],
        [0.064, 0.041],
        [0.029, 0.07],
        [0.029, 0.644],
        [0.14, 0.68],
      ],
      9,
    );
    f.col(brass).lathe(
      x,
      0.55,
      [
        [0.145, 0.293],
        [0.157, 0.3],
        [0.157, 0.315],
        [0.145, 0.315],
      ],
      10,
    );
    f.box(x - 0.148, 0.297, 0.541, x + 0.148, 0.311, 0.559);
    f.col('#984e32').lathe(
      x,
      0.55,
      [
        [0, 0.68],
        [0.18, 0.68],
        [0.192, 0.717],
        [0.174, 0.745],
        [0, 0.745],
      ],
      12,
    );
  }
  const colors = ['#304f46', '#8a4c2a', '#4c2d35', '#1d4545', '#ad6135'];
  for (let i = 0; i < 12; i++) {
    const x = i * 0.24 - 1.33,
      y = 1.284 + 0.012 * (i % 4);
    f.col(colors[i % 5]).lathe(
      x,
      -0.2,
      [
        [0.033, 1.1],
        [0.033, y - 0.045],
        [0.014, y],
        [0.014, y + 0.052],
        [0, y + 0.052],
      ],
      7,
    );
    f.col(i % 3 ? quartz : brass).lathe(
      x,
      -0.2,
      [
        [0.034, 1.13],
        [0.034, 1.217],
      ],
      2,
      (-Math.PI * 2) / 7,
      (Math.PI * 2) / 7,
    );
  }
}

function cafeTrim(f) {
  f.col(walnut);
  for (let i = 0; i < 9; i++) {
    const x = -1.32 + 0.33 * i;
    f.box(x - 0.018, 0.08, 0.36, x + 0.018, 0.968, 0.38, 'kb');
  }
  f.col(brass).box(-1.6, 0.93, 0.36, 1.6, 0.963, 0.388, 'k');
  f.col(iron).box(0.3, 1.43, -0.05, 1.5, 1.448, 0.305);
  for (const x of [0.308, 0.9, 1.49]) f.box(x - 0.009, 1.05, 0.286, x + 0.009, 1.43, 0.305, 'tb');
  f.col(brass).box(0.302, 1.053, 0.295, 1.498, 1.098, 0.313, 'k');
  f.col(iron).box(-1.296, 1.28, 0.05, -0.704, 1.421, 0.065, 'k');
  for (const x of [-1.17, -0.83]) {
    f.col(brass).box(x - 0.061, 1.219, 0.05, x + 0.061, 1.254, 0.111, 'k');
    f.col(ink).box(x - 0.025, 1.2, 0.071, x + 0.025, 1.219, 0.094, 'tb');
    f.col('#e2cb9e', 0, 1);
    face(f, x - 0.045, 1.324, x + 0.045, 1.365, 0.067);
  }
  // The till displays a dark receipt list, a subtotal line and a green touch pad.
  f.col(iron);
  face(f, -0.179, 1.101, 0.029, 1.279, 0.035);
  for (let i = 0; i < 4; i++) {
    const y = 1.233 - i * 0.029;
    f.col('#a9bcbb', 0, 1);
    face(f, -0.157, y, -0.07 + i * 0.016, y + 0.011, 0.036);
  }
  f.col('#6ad5b7', 0, 1);
  face(f, -0.045, 1.12, 0.012, 1.165, 0.036);
  if (!f.useSlot) return;
  // A barista can be on duty for hours. Keep the espresso pressure indicators
  // cycling while staffed, but only feed a ticket for an actual order.
  if (f.using('staff')) {
    f.motion('pressure', [-1, 1.3, 0.067], () => {
      f.col('#f9b363', 0, 1);
      for (const x of [-1.17, -0.83]) face(f, x - 0.012, 1.293, x + 0.012, 1.308, 0.067);
    }, (m, { t, w }) => {
      m.makeTranslation(0.053 * Math.sin(t * 2.1) * w, 0, 0);
    }, 'staff');
  }
  if (f.using('order')) {
    f.col(ink).box(-0.18, 1.08, 0.087, -0.074, 1.091, 0.117, 'b');
    f.motion('ticket', [-0.127, 1.091, 0.102], () => {
      f.col(porcelain).box(-0.17, 1.091, 0.1, -0.084, 1.196, 0.102, 'b');
      f.col(iron);
      for (let i = 0; i < 4; i++) {
        const y = 1.107 + i * 0.019;
        face(f, -0.16, y, -0.094 - 0.009 * (i % 3), y + 0.005, 0.104);
      }
    }, (m, { t, w }) => {
      const feed = Math.min(1, (t - 0.18) * 1.8) * w;
      if (feed < 0.01) return false;
      m.makeScale(1, feed, 1);
    }, 'order');
  }
}

function bed(f, w, d) {
  const n = w > 0.6 ? 2 : 1;
  f.col(walnut).box(-w, 0, -d, w, 1, -d + 0.06, 'b');
  f.box(-w, 0.158, -d + 0.06, w, 0.352, d, 'tk');
  f.col(iron).box(-w + 0.092, 0, -d + 0.06, w - 0.092, 0.158, d - 0.09, 'tb');
  // Channel-stitched upholstered headboard with a bronze edge and plump pillows.
  for (let j = 0; j < n * 3; j++) {
    const step = (2 * w - 0.09) / (3 * n),
      left = -w + 0.045 + j * step;
    f.col(j % 2 ? '#ad9380' : '#b69d86').box(left + 0.006, 0.442, -d + 0.06, left + step - 0.006, 0.948, -d + 0.106, 'k');
  }
  f.col(brass);
  face(f, -w + 0.04, 0.952, w - 0.04, 0.964, -d + 0.062);
  f.col(porcelain).box(-w + 0.032, 0.352, -d + 0.103, w - 0.032, 0.548, d - 0.033, 'b');
  f.push(0, 0, 0.5 * d - 0.181);
  f.tint();
  loft(f, [
    [w - 0.01, d * 0.5 + 0.167, 0.049, 0.37, 0],
    [w - 0.01, d * 0.5 + 0.167, 0.049, 0.541, 0.1],
    [w - 0.038, d * 0.5 + 0.143, 0.049, 0.575, 1, 0],
  ]);
  f.pop();
  for (let i = 0; i < n; i++) {
    const pillow = () => {
      f.push((i - (n - 1) * 0.5) * 0.76, 0, -d + 0.337, i === 1 ? 0.055 : -0.038);
      f.col('#faf8f0');
      loft(f, [
        [0.315, 0.173, 0.06, 0.546, -0.25],
        [0.33, 0.19, 0.064, 0.597, 0],
        [0.275, 0.152, 0.07, 0.664, 1, 0],
      ]);
      f.pop();
    };
    if (!f.usedPads?.includes(i)) pillow();
    else f.motion('pillow' + i, [(i - (n - 1) * 0.5) * 0.76, 0.546, -d + 0.337], pillow,
      (m, { w }) => m.makeScale(1 + 0.03 * w, 1 - 0.21 * w, 1 + 0.05 * w), i);
  }
  f.tint('#e2d6ca').box(-w + 0.043, 0.575, -0.313, w - 0.043, 0.595, -0.166, 'b');
  f.col('#89543e').box(-w + 0.044, 0.575, d - 0.465, w - 0.044, 0.587, d - 0.134, 'b');
  f.col('#dca66a');
  for (const z of [d - 0.448, d - 0.423, d - 0.205, d - 0.177]) strip(f, -w + 0.044, z, w - 0.044, z + 0.012, 0.588);
}

function nightTrim(f) {
  f.col(iron);
  face(f, -0.218, 0.024, 0.218, 0.279, 0.222);
  f.col('#8a6242').box(-0.207, 0.055, 0.222, 0.207, 0.257, 0.23, 'k');
  f.col(steel).box(-0.05, 0.145, 0.23, 0.05, 0.165, 0.25, 'k');
  f.col(brass).box(-0.239, 0.509, 0.22, 0.239, 0.521, 0.232, 'k');
  f.col('#d5d7de');
  face(f, -0.17, 0.556, -0.029, 0.574, 0.181);
  f.col(brass);
  strip(f, -0.157, 0.024, -0.054, 0.058, 0.581);
  f.cyl(0.05, -0.05, 0.081, 0.553, 0.568, 9, 0.081, false);
  f.col(walnut).lathe(
    0.05,
    -0.05,
    [
      [0.106, 0.939],
      [0.111, 0.939],
      [0.111, 0.951],
      [0.105, 0.951],
    ],
    12,
  );
}

// The right panel retracts behind the fixed left panel, staying clear of
// the user's head and torso in a narrow aisle.
function closetInterior(f) {
  f.col(walnut);
  for (const x of [-0.65, 0.607]) f.box(x, 0.082, -0.3, x + 0.043, 2.029, 0.244, x < 0 ? 'lbkt' : 'rbkt');
  f.box(-0.607, 0.082, -0.3, 0.607, 0.125, 0.244, 'bklr');
  f.box(-0.607, 1.979, -0.3, 0.607, 2.029, 0.244, 'tklr');
  f.col('#3a2a21');
  face(f, -0.607, 0.125, 0.607, 1.979, -0.287);
  f.col(oak);
  for (const y of [0.476, 1.691]) f.box(-0.607, y - 0.028, -0.287, 0.607, y, 0.124, 'lrk');
  f.col(brass).rod([-0.608, 1.556, -0.102], [0.61, 1.556, -0.102], 0.014, 6);
  const hanging = (i) => {
    const x = 0.084 + 0.108 * i;
    f.col(steel).cyl(x, -0.102, 0.007, 1.43, 1.551, 5);
    f.col(['#b1503b', '#5e9283', '#ecc776', '#d9dee0', '#485978'][i]);
    f.box(x - 0.04, 0.662 + i * 0.056, -0.277, x + 0.04, 1.444, 0.094, 'k');
    f.box(x - 0.021, 1.428, -0.183, x + 0.021, 1.493, -0.022, 'b');
    f.tint('#e6e4e3');
    face(f, x - 0.019, 1.358, x + 0.019, 1.373, 0.095);
  };
  for (let i = 2; i < 5; i++) hanging(i);
  // The first pair of hangers slides along the rail as the hand reaches.
  f.motion('hangers', [0, 1.556, -0.102], () => {
    hanging(0);
    hanging(1);
  }, (m, { u, w }) => {
    const pull = Math.max(0, Math.sin(4 * Math.PI * u)) ** 2;
    m.makeTranslation(-0.053 * pull * w, 0, 0);
  });
  for (let i = 0; i < 3; i++) {
    const y = 0.125 + 0.091 * i;
    f.col(i === 1 ? '#b1c4b6' : '#e4ddce').box(0.113, y, -0.231, 0.551, y + 0.091, 0.092);
  }
  f.col('#b8865e').box(0.057, 1.691, -0.264, 0.549, 1.901, 0.11, 'b');
  f.col('#ebd4b4');
  face(f, 0.221, 1.768, 0.387, 1.822, 0.112);
}

function closetDoor(f, side) {
  f.push(side * 0.306, 0, 0);
  f.tint('#d4c7b9').box(-0.301, 0.125, 0.244, 0.301, 1.979, 0.265, f.useSlot ? '' : 'k');
  f.tint().box(-0.268, 0.52, 0.265, 0.268, 1.932, 0.28, 'k');
  f.box(-0.268, 0.172, 0.265, 0.268, 0.478, 0.28, 'k');
  for (let i = -2; i <= 2; i++) {
    const x = side * (0.181 + i * 0.031);
    f.tint('#d9cebf');
    face(f, x - 0.006, 0.52, x + 0.006, 1.932, 0.282);
  }
  const x = -side * 0.221;
  f.col(iron).box(x - 0.01, 0.856, 0.28, x + 0.01, 1.265, 0.303, 'k');
  f.col(brass).box(x - 0.016, 0.824, 0.303, x + 0.016, 1.297, 0.324, 'k');
  f.pop();
}

function wardrobe(f) {
  f.col(ink).box(-0.604, 0, -0.282, 0.604, 0.082, 0.226, 'tb');
  // One continuous cap: the front molding is part of the usable top, not a beveled join.
  if (f.useSlot) closetInterior(f);
  f.col(walnut).box(-0.65, 0.082, -0.3, 0.65, 2.029, 0.244, f.useSlot ? 'tf' : 't');
  f.box(-0.65, 2.029, -0.3, 0.65, 2.05, 0.28);
  f.col(brass);
  face(f, -0.62, 1.995, 0.62, 2.008, 0.246);
  closetDoor(f, -1);
  if (!f.useSlot) closetDoor(f, 1);
  else f.motion('slide', [0, 0, 0], () => closetDoor(f, 1), (m, { w }) => {
    m.makeTranslation(-0.603 * Math.max(0, (w - 0.24) / 0.76), 0, -0.098 * Math.min(1, w / 0.24));
  });
}

function deskTrim(f) {
  f.col(walnut).box(-0.54, 0.659, -0.266, 0.54, 0.72, 0.178, 't');
  f.col(oak).box(-0.493, 0.671, 0.178, 0.493, 0.716, 0.195, 'k');
  f.col(brass).box(-0.067, 0.679, 0.195, 0.067, 0.693, 0.21, 'k');
  f.col(iron);
  for (const x of [-0.55, 0.55]) f.box(x - 0.02, 0.037, -0.248, x + 0.02, 0.071, 0.228, 'kf');
  f.box(-0.56, 0.204, -0.264, 0.56, 0.238, -0.231, 'lr');
  // Low-profile keys and track pad below the existing hinged laptop; leave its screen transform intact.
  f.col(ink);
  strip(f, -0.208, -0.159, 0.108, -0.018, 0.774);
  f.col('#5d6569');
  for (let row = 0; row < 4; row++) {
    const z = -0.154 + row * 0.029;
    for (let i = 0; i < 9; i++) {
      const x = -0.202 + 0.034 * i;
      strip(f, x, z, x + 0.029, z + 0.023, 0.775);
    }
  }
  strip(f, -0.127, -0.034, 0.027, -0.021, 0.775);
  if (f.useSlot) {
    // Two backlit clusters under alternating hands. Do not touch the live
    // laptop display: the screen may be showing a user's actual desktop.
    for (let i = 0; i < 2; i++) {
      const x = -0.202 + 0.17 * i;
      f.motion('keys' + i, [0, 0.775, 0], () => {
        f.col('#9ae2f8', 0, 1);
        strip(f, x, -0.125, x + 0.029, -0.102, 0.776);
        strip(f, x + 0.034, -0.096, x + 0.063, -0.073, 0.776);
      }, (m, { u }) => {
        const key = (u * 12 + 0.5 * i) % 3;
        if (key % 1 > 0.53) return false;
        m.makeTranslation(Math.floor(key) * 0.034, 0, 0);
      });
    }
  }
  f.col('#677682');
  strip(f, -0.109, -0.004, 0.009, 0.05, 0.774);
  f.col(brass).box(-0.151, 0.678, 0.775, 0.151, 0.71, 0.8, 'k');
  f.box(-0.18, 0.577, 0.772, 0.18, 0.602, 0.803);
  f.col('#482626').lathe(
    0.35,
    0.05,
    [
      [0.034, 0.856],
      [0, 0.856],
    ],
    9,
  );
}

function showerTrim(f) {
  // Dark reveal, sage porcelain tiles, warm bottle niche, linear drain and black-edged glass.
  f.col('#2a4345');
  face(f, -0.44, 0.08, 0.48, 2.097, -0.438);
  for (let j = 0; j < 4; j++)
    for (let k = 0; k < 3; k++) {
      const x = -0.44 + k * 0.306,
        y = 0.08 + j * 0.505;
      f.col(['#71918c', '#819f97', '#8eaaa2'][(k + j * 2) % 3]);
      face(f, x + 0.004, y + 0.004, x + 0.302, y + 0.498, -0.435);
    }
  f.col(iron).box(-0.432, 1.086, -0.435, -0.116, 1.387, -0.427, 'k');
  f.box(-0.432, 1.086, -0.427, -0.116, 1.113, -0.312, 'k');
  for (const [x, col, h] of [
    [-0.365, '#a35830', 1.31],
    [-0.267, '#eeeadd', 1.278],
    [-0.178, '#7c9977', 1.236],
  ]) {
    f.col(col).lathe(
      x,
      -0.372,
      [
        [0.032, 1.113],
        [0.032, h - 0.035],
        [0.016, h - 0.026],
        [0.016, h],
        [0, h],
      ],
      6,
    );
    f.col('#e5ceb3');
    face(f, x - 0.02, 1.144, x + 0.02, 1.196, -0.339);
  }
  if (f.useSlot) rain(f, 0, -0.22, 1.96, 0.082, 0, 0.21);
  f.col(iron).box(-0.435, 0.08, 0.448, 0.205, 0.1, 0.477, 'b');
  f.box(0.446, 1.996, -0.44, 0.475, 2.02, 0.451);
  f.box(-0.437, 1.996, 0.453, 0.208, 2.02, 0.48);
  for (const x of [-0.432, 0.2]) f.box(x - 0.008, 0.1, 0.449, x + 0.008, 1.996, 0.477, 'tb');
  f.col(brass).box(0.126, 0.89, 0.411, 0.151, 1.227, 0.424);
  for (const y of [0.9, 1.2]) f.box(0.129, y, 0.424, 0.148, y + 0.018, 0.461, 'kf');
  f.col(iron);
  strip(f, -0.243, -0.39, 0.238, -0.345, 0.082);
  f.col(steel);
  for (let i = 0; i < 9; i++) strip(f, -0.207 + i * 0.05, -0.39, -0.195 + i * 0.05, -0.345, 0.083);
}

function vanity(f) {
  f.col(iron).box(-0.308, 0, -0.225, 0.308, 0.111, 0.172, 'tb');
  f.col(walnut).box(-0.35, 0.111, -0.25, 0.35, 0.775, 0.201, 't');
  for (const bottom of [0.132, 0.452]) {
    f.col(oak).box(-0.33, bottom, 0.201, 0.33, bottom + 0.296, 0.231, 'k');
    f.col(brass).box(-0.136, bottom + 0.239, 0.231, 0.136, bottom + 0.257, 0.248, 'k');
  }
  f.col(quartz).box(-0.35, 0.775, -0.25, 0.35, 0.807, 0.25, 'b');
  // Vessel profile returns down to a metal waste instead of fading into a solid countertop.
  f.col(porcelain).lathe(
    0,
    0.044,
    [
      [0.132, 0.807],
      [0.188, 0.871],
      [0.183, 0.884],
      [0.17, 0.884],
      [0.138, 0.84],
      [0.028, 0.821],
      [0, 0.821],
    ],
    16,
  );
  f.col(steel).cyl(0, 0.044, 0.029, 0.82, 0.825, 8);
  f.col(brass).cyl(0, -0.183, 0.017, 0.807, 1.052, 8);
  f.box(-0.016, 1.031, -0.188, 0.016, 1.055, -0.052).box(-0.012, 1.009, -0.078, 0.012, 1.031, -0.053, 't');
  f.col(walnut).box(-0.276, 0.807, -0.25, 0.276, 1.082, -0.237, 'tb');
  f.col(iron).box(-0.334, 1.082, -0.25, 0.334, 1.817, -0.218);
  f.col('#abcbd1');
  face(f, -0.316, 1.1, 0.316, 1.798, -0.216);
  f.col('#cae1e4');
  for (const [x, w] of [
    [-0.094, 0.047],
    [-0.018, 0.015],
  ])
    f.quad(
      [
        [x - 0.18, 1.101, -0.214],
        [x - 0.18 + w, 1.101, -0.214],
        [x + 0.18 + w, 1.796, -0.214],
        [x + 0.18, 1.796, -0.214],
      ],
      [0, 0, 1],
    );
  f.col(brass).box(-0.289, 1.817, -0.232, 0.289, 1.873, -0.164);
  f.col(lamp, 0, 2).box(-0.276, 1.819, -0.164, 0.276, 1.861, -0.157, 'k');
  if (f.useSlot) {
    f.glass('#93d6ef').lathe(0, 0.044, [[0.146, 0.852], [0, 0.852]], 16);
    tap(f, 0, -0.065, 1.009, 0.852);
  }
  f.col('#495d55').cyl(-0.268, -0.113, 0.038, 0.807, 0.929, 7);
  f.col(brass).box(-0.289, 0.929, -0.123, -0.24, 0.951, -0.102);
}

function toilet(f) {
  f.col(porcelain).box(-0.154, 0, -0.322, 0.154, 0.413, -0.119, 'b');
  f.push(0, 0, 0.044);
  f.col(porcelain);
  loft(
    f,
    [
      [0.112, 0.146, 0.106, 0, 0],
      [0.127, 0.152, 0.114, 0.185, 0.03],
      [0.183, 0.217, 0.169, 0.33, -0.1],
      [0.193, 0.225, 0.178, 0.39, 0],
      [0.172, 0.212, 0.171, 0.405, 1, 0],
      [0.133, 0.163, 0.13, 0.404, 0.3, -1],
      [0.084, 0.123, 0.075, 0.286, 0.3, -1],
    ],
    3,
  );
  f.col('#c4d6d9');
  loft(f, [[0.083, 0.121, 0.073, 0.29, 1, 0]], 3);
  f.col('#e2e1dc');
  f.box(-0.129, 0.39, -0.232, 0.129, 0.418, -0.177);
  // The oval seat is open, unlike the closed ceramic tank lid.
  f.col('#fbfaf6');
  const n = 18;
  const p = (k, r, d, y) => [Math.cos((k * 2 * Math.PI) / n) * r, y, Math.sin((k * 2 * Math.PI) / n) * d];
  for (let j = 0; j < n; j++) {
    f.quad([p(j, 0.197, 0.225, 0.444), p(j + 1, 0.197, 0.225, 0.444), p(j + 1, 0.13, 0.158, 0.444), p(j, 0.13, 0.158, 0.444)], [0, 1, 0]);
    const a = ((j + 0.5) * 2 * Math.PI) / n,
      normal = [Math.cos(a), 0, Math.sin(a)];
    for (const [w, d, sign] of [
      [0.197, 0.225, 1],
      [0.13, 0.158, -1],
    ])
      f.quad(
        [p(j, w, d, 0.444), p(j + 1, w, d, 0.444), p(j + 1, w, d, 0.408), p(j, w, d, 0.408)],
        normal.map((x) => x * sign),
      );
  }
  f.pop();
  f.col(porcelain).box(-0.18, 0.407, -0.356, 0.18, 0.794, -0.178);
  f.col('#bac7c8').box(-0.177, 0.794, -0.352, 0.177, 0.802, -0.181, 'tb');
  f.col(porcelain).box(-0.191, 0.802, -0.36, 0.191, 0.834, -0.174);
  for (const x of [-0.029, 0.029]) f.col(steel).cyl(x, -0.265, 0.027, 0.834, 0.843, 8);
}

function bathtub(f) {
  f.col(iron).box(-0.768, 0, -0.288, 0.768, 0.051, 0.288, 'b');
  f.col(porcelain);
  loft(
    f,
    [
      [0.81, 0.336, 0.115, 0.051, -0.12],
      [0.85, 0.37, 0.114, 0.536, 0],
      [0.842, 0.37, 0.11, 0.56, 1, 0],
      [0.769, 0.308, 0.126, 0.56, 1, 0],
      [0.749, 0.282, 0.125, 0.534, 0.3, -1],
      [0.694, 0.248, 0.121, 0.163, 0.2, -1],
      [0.676, 0.236, 0.112, 0.13, 1, 0],
    ],
    3,
  );
  f.glass('#a4d6dc');
  loft(f, [[0.725, 0.269, 0.124, 0.36, 1, 0]], 3);
  f.col(steel).cyl(-0.574, 0, 0.037, 0.13, 0.135, 8);
  f.col(iron).cyl(0.798, -0.204, 0.017, 0.56, 0.694, 8);
  f.box(0.674, 0.673, -0.219, 0.805, 0.698, -0.189);
  f.cyl(0.62, -0.338, 0.013, 0.56, 1.958, 8);
  f.box(0.605, 1.947, -0.34, 0.635, 1.969, -0.138);
  f.cyl(0.62, -0.146, 0.101, 1.908, 1.947, 12);
  f.col(brass).box(0.59, 0.768, -0.356, 0.65, 0.838, -0.314);
  f.glass('#d6ecf5').box(0.2, 0.56, 0.341, 0.816, 1.889, 0.357);
  f.col(iron);
  for (const x of [0.207, 0.803]) f.box(x - 0.009, 0.56, 0.334, x + 0.009, 1.89, 0.362, 'tb');
  f.box(0.197, 1.889, 0.334, 0.812, 1.904, 0.362);
  if (f.useSlot) rain(f, 0.62, -0.146, 1.908, 0.36, -0.17, 0.13);
  // Cotton towel on the near rim clear of the shower-end entry.
  f.col('#427070').box(-0.607, 0.169, 0.358, -0.303, 0.556, 0.378, 'k');
  f.box(-0.607, 0.556, 0.281, -0.303, 0.571, 0.378, 'b');
  f.col('#e1dccc');
  for (const y of [0.196, 0.221]) face(f, -0.605, y, -0.305, y + 0.01, 0.38);
}

export function addHome(models, extend) {
  models({
    kitchen,
    counter,
    fridge,
    dining_table: dining,
    cafe_table: (f) => cafe(f, 2),
    cafe_table4: (f) => cafe(f, 4),
    bar_counter: bar,
    bed_double: (f) => bed(f, 0.85, 1.1),
    bed_single: (f) => bed(f, 0.5, 1.05),
    wardrobe,
    sink: vanity,
    toilet,
    bathtub,
  });
  extend('cafe_counter', cafeTrim);
  extend('nightstand', nightTrim);
  extend('desk_home', deskTrim);
  extend('shower', showerTrim);
}
