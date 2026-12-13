// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Everyday native objects for shared spaces. +z is the working side. Printed graphics are
// solid-colour cutouts in the same instanced batch (no image loads, atlas or extra materials).
const ink = '#172736',
  rubber = '#101820',
  nickel = '#a7b6be',
  porcelain = '#ecf0ed',
  brass = '#e2bc72',
  teal = '#0b5260',
  cherry = '#d43c37',
  paper = '#fff1ce';
const palette = ['#eb5143', '#149a93', '#edac2d', '#355290', '#a63466', '#7a993e'];
function face(f, x, y, z, w, h) {
  f.quad(
    [
      [x - w / 2, y - h / 2, z],
      [x + w / 2, y - h / 2, z],
      [x + w / 2, y + h / 2, z],
      [x - w / 2, y + h / 2, z],
    ],
    [0, 0, 1],
  );
}
function dot(f, x, y, z, r, n = 10) {
  const center = f.vert(x, y, z, 0, 0, 1);
  for (let i = 0; i < n; i++) {
    const a = (i * 2 * Math.PI) / n;
    f.vert(x + r * Math.cos(a), y + r * Math.sin(a), z, 0, 0, 1);
  }
  for (let i = 0; i < n; i++) f.tri(center, center + i + 1, center + ((i + 1) % n) + 1);
}
function marquee(f, x, y, z, s) {
  // Hand-lettered POP mark, a forward slant cut into the enamel.
  f.col(paper, 0, 1);
  for (let i = 0; i < 3; i++) {
    const x0 = x + s * (i * 6 - 8.5);
    const stroke = (a, b, c, d) =>
      f.quad(
        [
          [a, b],
          [a, d],
          [c, d],
          [c, b],
        ].map(([u, v]) => [x0 + s * (u + 0.15 * v), y + s * v, z]),
        [0, 0, 1],
      );
    stroke(0, 0, 1.35, 6);
    stroke(1.35, 4.8, 5, 6);
    stroke(3.65, i === 1 ? 0 : 2.05, 5, 4.8);
    stroke(1.35, i === 1 ? 0 : 2.05, 3.65, i === 1 ? 1.2 : 3.25);
  }
}
// Motion uses item-local pivots. Age drives a machine cycle; the player's own clip
// drives a performance so a strike, a pressed key or a tap stays in phase with the body.
function ease(t, start, end) {
  const a = Math.max(0, Math.min(1, (t - start) / (end - start)));
  return a * a * (3 - 2 * a);
}
function can(f, x, y, row, tone) {
  const h = row === 2 ? 0.162 : 0.136;
  f.col(tone);
  f.lathe(
    x,
    0.273,
    [
      [0.04, y],
      [0.045, y + 0.012],
      [0.045, y + h - 0.012],
      [0.038, y + h],
    ],
    8,
  );
  f.col(row === 2 ? paper : nickel).cyl(x, 0.273, 0.037, y + h, y + h + 0.009, 8);
  if (row === 2)
    f.col(tone).lathe(
      x,
      0.273,
      [
        [0.026, y + h + 0.009],
        [0.026, y + 0.198],
        [0, y + 0.198],
      ],
      8,
    );
  f.col(paper);
  dot(f, x, y + 0.077, 0.319, 0.027, 7);
  f.col(tone);
  face(f, x, y + 0.077, 0.32, 0.039, 0.009);
}

function vending(f) {
  // Recessed product bay with a real reveal. The door, fascia and return slot don't
  // use decals on a solid red block; the stock sits behind one sheet of glazing.
  f.col(rubber).box(-0.464, 0, -0.369, 0.464, 0.09, 0.359);
  f.col(cherry).box(-0.495, 0.067, -0.4, 0.495, 1.95, 0.153);
  f.box(-0.495, 0.07, 0.15, -0.435, 1.95, 0.382);
  f.box(0.196, 0.07, 0.15, 0.495, 1.95, 0.382);
  f.box(-0.441, 1.693, 0.15, 0.2, 1.95, 0.382);
  f.box(-0.441, 0.066, 0.15, 0.2, 0.39, 0.382);
  f.col(rubber).box(-0.443, 0.387, 0.14, 0.205, 1.697, 0.159);
  for (const x of [-0.432, 0.192]) {
    f.col(ink).box(x - 0.01, 0.39, 0.16, x + 0.01, 1.695, 0.39);
    f.col('#fff4cd', 0, 1).box(x - 0.005, 0.401, 0.354, x + 0.005, 1.682, 0.361, 'tbk');
  }
  for (const y of [0.39, 1.693]) f.col(ink).box(-0.44, y - 0.011, 0.153, 0.2, y + 0.011, 0.39);
  f.glass('#d6ebf5');
  face(f, -0.12, 1.042, 0.366, 0.618, 1.283);
  marquee(f, -0.126, 1.758, 0.385, 0.022);
  for (const s of [-1, 1]) {
    f.col(paper);
    face(f, -0.12 + s * 0.254, 1.821, 0.385, 0.077, 0.009);
    face(f, -0.12 + s * 0.242, 1.8, 0.385, 0.047, 0.005);
    // Panels wrap around both sides, not a blank wall when approached from an aisle.
    f.push(s * 0.496, 0, 0, (s * Math.PI) / 2);
    f.col('#a42932');
    face(f, 0, 1.1, 0, 0.42, 1.66);
    f.col('#f49042');
    dot(f, 0, 1.26, 0.001, 0.292, 24);
    f.col('#a42932');
    dot(f, 0, 1.26, 0.002, 0.25, 24);
    marquee(f, -0.01, 1.185, 0.003, 0.025);
    f.col(ink);
    for (let j = 0; j < 6; j++) face(f, 0, 0.15 + 0.017 * j, 0.002, 0.395, 0.009);
    f.pop();
  }
  // Two rows of cans, juices with crimped caps, then foil pouches. Faces and
  // price tabs rather than more boxes inside each pack.
  for (let row = 0; row < 5; row++) {
    const y = 0.42 + row * 0.255;
    f.col('#35434f').box(-0.422, y - 0.022, 0.159, 0.182, y, 0.348, 'krlb');
    f.col(nickel);
    face(f, -0.12, y - 0.003, 0.349, 0.6, 0.004);
    for (let i = 0; i < 5; i++) {
      const x = -0.36 + i * 0.12,
        tone = palette[(i + 2 * row) % 6];
      f.col(paper);
      face(f, x, y - 0.012, 0.35, 0.048, 0.011);
      if (row < 3) {
        if (f.useSlot && row === 0 && i === 1) {
          // Follow one real can out of the bottom row, behind the fascia, then onto the tray.
          f.motion(
            'chosenCan',
            [x, y + 0.0725, 0.273],
            () => {
              can(f, x, y, row, tone);
              f.col(nickel).cyl(x, 0.273, 0.039, y - 0.001, y, 8);
            },
            (m, { t, w, can }) => {
              if (w < 1 && t > 0.62) return false; // collected; close an empty tray
              const drop = ease(t, 0.24, 0.63);
              const out = ease(t, 0.6, 0.98);
              m.makeRotationZ((-Math.PI / 2) * ease(t, 0.43, 0.63));
              if (can && t > 1.3) {
                const [x, y, z, k] = can;
                m.setPosition(.04 + k * (x + .2), -.255 + k * (y - .2375), .171 + k * (z - .444));
              } else m.setPosition(0.04 * drop, -0.255 * drop * drop, 0.171 * out);
            },
          );
        } else can(f, x, y, row, tone);
      } else {
        f.col(tone).box(x - 0.048, y, 0.215, x + 0.048, y + 0.179, 0.321, 'kb');
        f.col('#ffda8b');
        face(f, x, y + 0.128, 0.322, 0.076, 0.024);
        f.col(paper);
        face(f, x, y + 0.15, 0.322, 0.055, 0.005);
        face(f, x, y + 0.016, 0.322, 0.081, 0.004);
        f.col('#ffb444');
        dot(f, x - 0.012, y + 0.071, 0.322, 0.029, 6);
        f.col(paper);
        dot(f, x + 0.012, y + 0.06, 0.323, 0.022, 6);
      }
    }
  }
  // Card reader, keypad, change door, backlit display, rimmed delivery chute.
  f.col(ink).box(0.227, 0.485, 0.378, 0.469, 1.66, 0.395);
  f.col('#67e8dc', 0, 1);
  face(f, 0.348, 1.52, 0.396, 0.188, 0.113);
  f.col(ink);
  for (const [i, mask] of [6, 109, 119].entries()) {
    for (let j = 0; j < 7; j++)
      if (mask & (1 << j)) {
        const x = 0.284 + i * 0.056,
          y = 1.52;
        if (j % 3 === 0) face(f, x, y + 0.03 - j * 0.01, 0.397, 0.032, 0.006);
        else face(f, x + (j === 1 || j === 2 ? 0.014 : -0.014), y + (j === 1 || j === 5 ? 0.015 : -0.015), 0.397, 0.006, 0.028);
      }
  }
  face(f, 0.316, 1.493, 0.397, 0.007, 0.007);
  f.col(nickel);
  face(f, 0.348, 1.37, 0.397, 0.175, 0.013);
  for (let i = 0; i < 12; i++) {
    const x = 0.291 + (i % 3) * 0.057,
      y = 1.28 - Math.floor(i / 3) * 0.057;
    f.col(i === 11 ? '#44bc9f' : i === 9 ? '#e46351' : nickel).box(x - 0.023, y - 0.02, 0.394, x + 0.023, y + 0.02, 0.4, 'k');
    f.col(ink);
    face(f, x, y, 0.4, 0.014, 0.005);
  }
  f.col('#283f50');
  face(f, 0.348, 0.953, 0.396, 0.155, 0.125);
  f.col('#5cf0be', 0, 1);
  face(f, 0.348, 0.922, 0.397, 0.116, 0.009);
  f.col(rubber);
  face(f, 0.348, 0.65, 0.397, 0.153, 0.115);
  f.col(nickel);
  face(f, 0.348, 0.689, 0.398, 0.139, 0.021);
  f.col(rubber).box(-0.42, 0.129, 0.375, 0.18, 0.335, 0.394);
  const flap = () => {
    f.col('#34414b');
    face(f, -0.12, 0.249, 0.396, 0.567, 0.138);
    f.col(nickel);
    face(f, -0.12, 0.184, 0.397, 0.545, 0.012);
    f.col(paper);
    for (let i = 0; i < 3; i++) face(f, -0.12, 0.268 - 0.012 * i, 0.397, 0.067 - i * 0.025, 0.006);
  };
  if (!f.useSlot) flap();
  else {
    f.motion('flap', [-0.12, 0.318, 0.396], flap, (m, { t, w }) => m.makeRotationX(1.36 * w * ease(t, 0.32, 0.62)));
    f.motion(
      'catch',
      [-0.12, 0.19, 0.394],
      () => {
        f.col(ink).box(-0.398, 0.177, 0.279, 0.158, 0.192, 0.393);
        f.col(nickel).box(-0.398, 0.19, 0.384, 0.158, 0.205, 0.393, 'b');
        f.col('#66f6c3', 0, 1);
        face(f, -0.12, 0.197, 0.3938, 0.41, 0.005);
      },
      (m, { t, w }) => m.makeTranslation(0, 0, 0.104 * w * ease(t, 0.41, 0.78)),
    );
    f.motion(
      'selection',
      [0, 0, 0],
      () => {
        f.col('#8fffd6', 0, 1);
        face(f, -0.24, 0.408, 0.352, 0.102, 0.016);
        face(f, 0.291, 1.223, 0.402, 0.043, 0.038);
        face(f, 0.348, 1.37, 0.399, 0.175, 0.013);
      },
      (m, { t }) => t < 0.54,
    );
  }
  f.col('#762831');
  for (let i = 0; i < 7; i++) face(f, 0.35, 0.168 + i * 0.02, 0.384, 0.196, 0.009);
}

// The upper end stays anchored at the spout while the pour starts, pulses and cuts off.
function stream(f, x, z, floor, top, radius, colour, pressure) {
  f.motion(
    'pour',
    [x, top, z],
    () => {
      f.col(colour).cyl(x, z, radius, floor, top, 7, 0.76 * radius);
    },
    (m, { t, w }) => {
      const p = pressure(t) * w;
      if (p <= 0.01) return false;
      const r = Math.sqrt(p) * (1 + 0.105 * Math.sin(30 * t));
      m.makeScale(r, Math.min(1, p * 3), r);
    },
  );
}
function brewing(t) {
  t %= 3.6;
  return ease(t, 0.15, 0.36) * (1 - ease(t, 1.38, 1.65));
}
function saucerTravel(t) {
  const k = t % 3.6;
  return 0.083 * (ease(k, 1.7, 2.19) - ease(k, 3.1, 3.6));
}
// Translucent tapered steam ribbons follow the cup, appearing once the shot is clear of the spout.
function steam(f, x) {
  for (const side of [-1, 1]) {
    const cx = x + side * 0.012,
      z = 0.086 + side * 0.004;
    f.motion(
      'steam' + side,
      [cx, 1.059, z],
      () => {
        f.glass('#fffbeb', 1);
        const edge = (v, sign) => [cx + side * 0.007 * Math.sin(v * 8) + sign * 0.005 * (1 - v * v), 1.059 + v * 0.093, z + v * 0.02];
        for (let i = 0; i < 7; i++) {
          const a = i / 7,
            b = (i + 1) / 7;
          f.quad([edge(a, -1), edge(a, 1), edge(b, 1), edge(b, -1)], [0, -0.21, 1]);
        }
      },
      (m, { t, w }) => {
        const k = t % 3.6,
          a = w * ease(k, 1.92, 2.16) * (1 - ease(k, 3.05, 3.34));
        if (a < 0.01) return false;
        const sway = Math.sin(t * 9 + side);
        m.makeScale(a, a * (0.95 + 0.2 * sway), 1).setPosition(0.004 * sway, 0.006 * (sway + 1), w * saucerTravel(t));
      },
    );
  }
}
function coffee(f) {
  // A walnut cabinet and stone counter under a two-group espresso machine.
  f.col(ink).box(-0.423, 0, -0.27, 0.423, 0.115, 0.252);
  f.tint('#b89072').box(-0.44, 0.09, -0.284, 0.44, 0.895, 0.254);
  for (const x of [-0.219, 0.219]) {
    f.tint('#e0bd93').box(x - 0.212, 0.105, 0.248, x + 0.212, 0.88, 0.277);
    f.col(brass).box(x - 0.069, 0.79, 0.277, x + 0.069, 0.804, 0.295);
  }
  f.col('#e8e1d4').box(-0.45, 0.895, -0.3, 0.45, 0.93, 0.3);
  f.col(ink).box(-0.392, 0.93, -0.238, 0.169, 0.985, 0.211);
  f.col(teal).box(-0.391, 0.981, -0.233, 0.168, 1.37, -0.023);
  f.box(-0.406, 1.194, -0.25, 0.181, 1.396, 0.147);
  f.col(nickel).box(-0.387, 1.209, 0.143, 0.162, 1.336, 0.16);
  f.col(brass).box(-0.405, 1.356, 0.145, 0.18, 1.37, 0.15);
  f.col(nickel);
  for (let i = 0; i < 8; i++) f.box(-0.38, 0.984, 0.018 + i * 0.024, 0.157, 0.99, 0.029 + i * 0.024, 'b');
  for (const x of [-0.238, 0.012]) {
    f.col(nickel).cyl(x, 0.066, 0.056, 1.154, 1.197, 10);
    f.col(ink).cyl(x, 0.066, 0.046, 1.133, 1.157, 10);
    f.rod([x, 1.145, 0.066], [x - 0.055, 1.127, 0.24], 0.015, 7);
    f.col(nickel).cyl(x, 0.066, 0.012, 1.097, 1.136, 7);
    const cup = () => {
      f.col(porcelain).lathe(
        x,
        0.066,
        [
          [0.034, 0.99],
          [0.05, 1.043],
          [0.05, 1.064],
          [0.044, 1.064],
          [0.044, 1.05],
        ],
        12,
      );
      f.col('#8a5030').lathe(
        x,
        0.066,
        [
          [0.044, 1.053],
          [0, 1.053],
        ],
        12,
      );
    };
    if (f.useSlot && x > 0) {
      // At the end of the shot slide the saucer toward the lip of the drip tray.
      f.motion(
        'espresso',
        [x, 0.99, 0.066],
        () => {
          cup();
          f.col(porcelain).cyl(x, 0.066, 0.059, 0.99, 0.994, 12);
          f.col('#f1c183').cyl(x, 0.066, 0.042, 1.054, 1.056, 12);
          f.col('#ab6736').cyl(x, 0.066, 0.029, 1.056, 1.057, 10);
        },
        (m, { t, w }) => m.makeTranslation(0, 0, w * saucerTravel(t)),
      );
      steam(f, x);
      stream(f, x, 0.066, 1.056, 1.098, 0.007, '#b65f2d', brewing);
      f.motion(
        'charge',
        [-0.145, 1.26, 0.164],
        () => {
          f.col(teal);
          face(f, -0.116, 1.26, 0.164, 0.058, 0.018);
        },
        (m, { t, w }) => {
          const k = t % 3.6;
          const fill = w * ease(k, 0.14, 1.64) * (1 - ease(k, 2.95, 3.4));
          if (fill < 0.01) return false;
          m.makeScale(fill, 1, 1);
        },
      );
    } else cup();
    f.col(ink);
    dot(f, x, 1.271, 0.162, 0.042, 16);
    f.col(paper);
    dot(f, x, 1.271, 0.164, 0.034, 16);
    f.col(cherry);
    const needle = () => face(f, x, 1.284, 0.165, 0.004, 0.03);
    if (f.useSlot && x > 0) {
      f.motion('pressure', [x, 1.271, 0.165], needle, (m, { t, w }) => m.makeRotationZ(-w * brewing(t) * (1.6 + 0.07 * Math.sin(18 * t))));
    } else needle();
    for (let j = 0; j < 2; j++) {
      f.col(ink);
      dot(f, x + 0.06 + j * 0.028, 1.28, 0.162, 0.011, 8);
    }
  }
  f.col(nickel).rod([-0.354, 1.2, 0.127], [-0.355, 1.028, 0.199], 0.009);
  f.col('#83ffe0', 0, 1);
  face(f, -0.116, 1.26, 0.162, 0.065, 0.032);
  // Separate dosing grinder with a smoked bean hopper.
  f.col(ink).cyl(0.31, 0, 0.096, 0.93, 0.952, 12);
  f.col('#43566a').cyl(0.31, -0.04, 0.079, 0.95, 1.224, 12);
  f.col(ink).box(0.263, 1.1, -0.01, 0.357, 1.2, 0.074);
  f.col(nickel).cyl(0.31, 0.046, 0.032, 1.064, 1.107, 8);
  f.col('#573529').lathe(
    0.31,
    -0.04,
    [
      [0.05, 1.224],
      [0.108, 1.34],
      [0.108, 1.44],
    ],
    12,
  );
  f.col('#2b2021').cyl(0.31, -0.04, 0.115, 1.44, 1.46, 12);
  f.col(brass).cyl(0.31, -0.04, 0.083, 1.211, 1.232, 12);
}
function coldWater(t) {
  t %= 3.05;
  return ease(t, 0.09, 0.24) * (1 - ease(t, 1.09, 1.28));
}
function cooler(f) {
  f.col(ink).box(-0.19, 0, -0.183, 0.19, 0.055, 0.172);
  f.col(porcelain).box(-0.2, 0.045, -0.2, 0.2, 0.935, 0.052);
  f.box(-0.2, 0.045, 0.049, 0.2, 0.525, 0.201);
  f.box(-0.2, 0.789, 0.049, 0.2, 0.934, 0.201);
  f.col('#3e515e').box(-0.172, 0.525, 0.052, 0.172, 0.792, 0.062);
  for (const s of [-1, 1]) {
    const x = s * 0.079;
    f.col(porcelain).box(s * 0.177 - 0.023, 0.5, 0.048, s * 0.177 + 0.023, 0.805, 0.201);
    f.col(ink).cyl(x, 0.134, 0.029, 0.748, 0.79, 9);
    f.col(nickel).cyl(x, 0.134, 0.013, 0.723, 0.753, 8);
    const button = () => f.col(s < 0 ? '#197dc6' : cherry).box(x - 0.034, 0.776, 0.169, x + 0.034, 0.817, 0.219);
    if (f.useSlot && s < 0) {
      f.motion('coldTap', [x, 0.794, 0.169], button, (m, { t, w }) => m.makeRotationX(0.46 * w * coldWater(t)));
      // A conical paper cup under the cold outlet. The character's own drinking mug
      // remains attached to their hand, even in first person.
      f.col('#eef6fa').lathe(
        x,
        0.134,
        [
          [0.026, 0.541],
          [0.042, 0.628],
          [0.043, 0.634],
          [0.039, 0.634],
          [0.038, 0.619],
        ],
        12,
      );
      f.col('#2f95b7').lathe(
        x,
        0.134,
        [
          [0.032, 0.57],
          [0.034, 0.58],
        ],
        12,
      );
      f.motion(
        'waterLevel',
        [x, 0.628, 0.134],
        () => {
          f.col('#5ac7ed').cyl(x, 0.134, 0.038, 0.625, 0.628, 12);
        },
        (m, { t }) => {
          const k = t % 3.05;
          m.makeTranslation(0, -0.011 * (1 - ease(k, 0.19, 1.25) + ease(k, 2.69, 3.05)), 0);
        },
      );
      stream(f, x, 0.134, 0.615, 0.724, 0.008, '#83e2ff', coldWater);
      f.motion(
        'air',
        [0, 1.03, 0],
        () => {
          // The bottle's opaque water core is inside the clear shell: run small bubbles
          // just along the front wall, not outside the bottle or buried in the core.
          f.col('#b6f0ff');
          for (const [bx, by, r] of [
            [-0.02, 1.026, 0.008],
            [0.004, 1.045, 0.006],
            [0.023, 1.02, 0.005],
          ]) {
            f.sph(bx, by, Math.sqrt(0.138 ** 2 - bx * bx), r, r * 1.24, 0.004, 7, 4);
          }
        },
        (m, { t, w }) => {
          const k = (t % 3.05) / 0.67;
          if (k >= 2) return false;
          const v = k % 1,
            r = w * Math.sin(v * Math.PI);
          if (r < 0.01) return false;
          m.makeScale(r, r, 1).setPosition(0.009 * Math.sin(v * 8), v * 0.141, 0);
        },
      );
    } else button();
    f.col('#70e9e0', 0, 1);
    dot(f, s * 0.021, 0.866, 0.203, 0.006);
  }
  f.col(ink).box(-0.157, 0.518, 0.063, 0.157, 0.538, 0.216);
  f.col(nickel);
  for (let j = 0; j < 7; j++) f.box(-0.141, 0.537, 0.076 + j * 0.019, 0.141, 0.541, 0.086 + j * 0.019, 'b');
  f.col('#889aa7');
  for (let i = 0; i < 5; i++) face(f, 0, 0.115 + i * 0.016, 0.202, 0.24, 0.006);
  f.col(ink).cyl(0, 0, 0.124, 0.933, 0.955, 16);
  f.col('#478fbc').lathe(
    0,
    0,
    [
      [0.055, 0.955],
      [0.136, 1.013],
      [0.136, 1.192],
      [0, 1.192],
    ],
    16,
  );
  f.glass('#8bd8fb');
  f.lathe(
    0,
    0,
    [
      [0.056, 0.946],
      [0.065, 0.97],
      [0.143, 1.011],
      [0.148, 1.218],
      [0.126, 1.25],
      [0, 1.25],
    ],
    16,
  );
  f.col('#7ac6e2');
  for (const y of [1.023, 1.051, 1.153, 1.18])
    f.lathe(
      0,
      0,
      [
        [0.143, y],
        [0.15, y + 0.004],
        [0.15, y + 0.012],
        [0.143, y + 0.016],
      ],
      14,
    );
}

// Layered ochre dusk with a mountain ridge reflected in the water. The same artwork
// works as a framed print or a backlit idle TV, without covering active PC/board surfaces.
function coast(f, w, h, z, lit) {
  const poly = (pts, col, d) => {
    f.col(col, 0, lit);
    const ids = pts.map(([x, y]) => f.vert(x * w, y * h, z + d * 0.0006, 0, 0, 1));
    for (let i = 1; i < ids.length - 1; i++) f.tri(ids[0], ids[i], ids[i + 1]);
  };
  f.col('#e18c56', 0, lit);
  face(f, 0, 0, z, w, h);
  f.col('#fbe39a', 0, lit);
  dot(f, w * 0.19, h * 0.116, z + 0.001, h * 0.146, 24);
  for (let i = 0; i < 3; i++) face(f, (-0.28 + 0.12 * i) * w, (0.34 - 0.036 * i) * h, z + 0.001, w * 0.21, h * 0.006);
  poly(
    [
      [-0.5, -0.16],
      [-0.5, 0.19],
      [-0.38, 0.28],
      [-0.06, -0.16],
    ],
    '#9c4741',
    3,
  );
  poly(
    [
      [-0.35, -0.16],
      [-0.18, 0.14],
      [0.18, -0.16],
    ],
    '#784454',
    4,
  );
  poly(
    [
      [0.5, 0.32],
      [0.5, -0.16],
      [-0.17, -0.16],
    ],
    '#4f4059',
    5,
  );
  poly(
    [
      [-0.5, 0.105],
      [-0.5, -0.16],
      [0.04, -0.16],
    ],
    ink,
    6,
  );
  f.col('#175765', 0, lit);
  face(f, 0, -h * 0.326, z + 0.004, w, 0.348 * h);
  for (let j = 0; j < 10; j++) {
    f.col(j % 3 ? '#f3bc7c' : '#74a499', 0, lit);
    face(f, (j % 3 ? 0.19 + Math.cos(j * 2) * 0.04 : -0.15) * w, (-0.17 - j * 0.032) * h, z + 0.005, w * (0.14 - j * 0.009), h * 0.008);
  }
}
function consoleTV(f) {
  f.col(ink).box(-0.87, 0, -0.21, 0.87, 0.11, 0.21);
  f.col('#5a3a24').box(-0.95, 0.086, -0.25, 0.95, 0.5, 0.246);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 12; i++) {
      const x = s * (0.41 + i * 0.044);
      f.col(i % 2 ? '#8a5a36' : '#945c37').box(x - 0.019, 0.112, 0.245, x + 0.019, 0.477, 0.25, 'k');
    }
    f.col(ink).rod([s * 0.56, 0.618, -0.07], [s * 0.66, 0.506, 0.056], 0.012);
  }
  f.col(rubber);
  face(f, 0, 0.294, 0.248, 0.727, 0.34);
  f.col('#72482e');
  face(f, 0, 0.308, 0.249, 0.727, 0.022);
  f.col('#384651');
  face(f, 0, 0.21, 0.25, 0.56, 0.074);
  f.col('#70e9e0', 0, 1);
  face(f, 0.174, 0.21, 0.251, 0.055, 0.009);
  f.col(ink).box(-0.784, 0.58, -0.092, 0.784, 1.3, -0.046);
  f.push(0, 0.943, 0);
  coast(f, 1.533, 0.675, -0.044, 1);
  f.pop();
  f.col('#d2d6dc');
  face(f, 0, 0.594, -0.044, 0.054, 0.004);
}
function upholstered(f, width, n, h) {
  const x = width / 2,
    w = (width - 0.27) / n;
  // Floating base on tapered legs, inset reveal, independent piped seat and back cushions.
  for (const u of [x - 0.085, -x + 0.085]) for (const z of [-0.375, 0.368]) f.col('#5a3a24').cyl(u, z, 0.025, 0, 0.144, 7, 0.042);
  f.col('#72482e').box(0.04 - x, 0.114, -0.42, x - 0.04, 0.16, 0.43);
  f.tint('#d0cfcf').box(-x, 0.147, -0.445, x, 0.326, 0.448);
  f.tint('#dfdede').box(-x, 0.303, -0.446, x, h - 0.024, -0.27);
  for (const s of [-1, 1]) {
    f.tint().box(x * s - s * 0.132, 0.289, -0.433, x * s, 0.645, 0.45);
    f.tint('#b2b0ae').box(x * s - s * 0.126, 0.583, -0.411, x * s + s * 0.001, 0.593, 0.449, 'b');
  }
  for (let i = 0; i < n; i++) {
    const m = -x + 0.135 + w * (i + 0.5),
      a = m - w / 2 + 0.006,
      b = m + w / 2 - 0.006;
    const cushion = () => {
      f.tint().box(a, 0.311, -0.266, b, 0.457, 0.439);
      f.tint('#bcbdbd');
      face(f, m, 0.376, 0.4405, b - a - 0.052, 0.006);
      f.tint('#f4f2ef').box(a, 0.445, -0.327, b, h, -0.132);
      for (const u of [m - w * 0.218, m + w * 0.218]) {
        f.tint('#b9b6b6');
        dot(f, u, 0.46 + (h - 0.46) * 0.53, -0.13, 0.013, 8);
      }
    };
    // Compress towards the frame, keeping the sitting surface at the catalog height.
    if (!f.usedPads?.includes(i)) cushion();
    else f.motion('cushion' + i, [m, 0.457, -0.27], cushion, (matrix, { w }) =>
      matrix.makeScale(1 + w * 0.009, 1 - w * 0.052, 1 - w * 0.026), i);
  }
}
function rug(f) {
  f.tint('#868085').box(-1.3, 0, -0.9, 1.3, 0.009, 0.9, 'b');
  const inlay = (x, z, w, d, y) =>
    f.quad(
      [
        [x - w, y, z - d],
        [x - w, y, z + d],
        [x + w, y, z + d],
        [x + w, y, z - d],
      ],
      [0, 1, 0],
    );
  f.col('#eedeb8');
  inlay(0, 0, 1.25, 0.851, 0.01);
  f.tint();
  inlay(0, 0, 1.234, 0.834, 0.011);
  for (let i = -3; i <= 3; i++)
    for (let j = -2; j <= 2; j++) {
      const x = i * 0.336,
        z = j * 0.31;
      for (const s of [-1, 1]) {
        f.col((i + j) % 2 === 0 ? '#eee0be' : '#b45a41');
        f.quad(
          [
            [x - 0.149, 0.012, z],
            [x, 0.012, z + s * 0.132],
            [x + 0.149, 0.012, z],
            [x, 0.012, z + s * 0.1],
          ],
          [0, 1, 0],
        );
      }
      f.tint('#78767a');
      inlay(x, z, 0.035, 0.035, 0.013);
    }
}
function lamp(f) {
  f.col(ink).lathe(
    0,
    0,
    [
      [0.18, 0],
      [0.18, 0.018],
      [0.129, 0.036],
      [0.024, 0.046],
    ],
    16,
  );
  f.col(brass).cyl(0, 0, 0.016, 0.042, 1.564, 10);
  f.col(ink).cyl(0, 0, 0.023, 0.94, 1.102, 9);
  f.col(paper, 0, 2).lathe(
    0,
    0,
    [
      [0.197, 1.397],
      [0.134, 1.693],
      [0.127, 1.692],
      [0.19, 1.396],
    ],
    24,
  );
  for (const [r, y] of [
    [0.2, 1.39],
    [0.139, 1.687],
  ])
    f.col(brass).lathe(
      0,
      0,
      [
        [r, y],
        [r, y + 0.012],
        [r - 0.012, y + 0.012],
        [r - 0.012, y],
      ],
      24,
    );
  f.col('#fff4cf', 0, 2).sph(0, 1.548, 0, 0.053, 0.071, 0.053, 10, 6);
  f.col(ink).cyl(0.094, 0, 0.002, 1.24, 1.505, 5);
  f.col(brass).cyl(0.094, 0, 0.008, 1.22, 1.256, 6);
}
function plant(f, tall) {
  const h = tall ? 0.51 : 0.36,
    r = tall ? 0.245 : 0.185;
  f.col(tall ? '#d5c7ae' : '#a85a40').lathe(
    0,
    0,
    [
      [r * 0.74, 0],
      [r * 0.77, 0.048],
      [r * 0.82, 0.052],
      [r, h - 0.063],
      [r * 1.04, h - 0.056],
      [r * 1.04, h],
      [r * 0.924, h],
      [r * 0.924, h - 0.038],
    ],
    12,
  );
  f.col(ink).lathe(
    0,
    0,
    [
      [r * 0.93, h - 0.028],
      [0, h - 0.028],
    ],
    12,
  );
  f.col(tall ? ink : paper).lathe(
    0,
    0,
    [
      [r * 1.045, h - 0.044],
      [r * 1.045, h - 0.027],
    ],
    12,
  );
  // Split folds on two-sided lance leaves, a golden-angle rosette or a climbing stem.
  const count = tall ? 24 : 16;
  if (tall) f.col('#596a34').cyl(0, 0, 0.024, h - 0.03, 1.65, 7, 0.013);
  for (let j = 0; j < count; j++) {
    const k = j / count,
      y = tall ? h + j * 0.046 : h - 0.032,
      a = j * 2.4,
      l = (tall ? 0.303 : 0.247) * (1 - 0.42 * k * k);
    const reach = tall ? 0.13 + 0.177 * k : 0.084 + 0.55 * k,
      w = tall ? 0.095 : 0.052;
    f.push(0, y, 0, a);
    f.col(['#2e6541', '#547b38', '#689b50', '#214f3d'][j % 4]);
    for (const s of [-1, 1]) {
      const u = [0, 0, 0],
        v = [s * w, reach * 0.68, l * 0.52],
        t = [0, reach, l],
        m = [0, reach * 0.46, l * 0.48];
      for (const d of [-1, 1]) {
        const n = [-s * 0.38 * d, 0.72 * d, -0.67 * d];
        f.quad([u, v, t, m], n);
      }
    }
    f.pop();
  }
}
// The cabinet's sloped panel remains in the base builder along with its exact screen
// plane. Use that same local placement for these controls, with item-space pivots.
export function arcadeControls(f, at) {
  at(-0.17, 0.45, () => {
    f.col('#0e0f12').cyl(0, 0, 0.035, 0, 0.006, 12);
    const stick = () => {
      f.col('#d2d6dc').cyl(0, 0, 0.007, 0, 0.075, 6);
      f.col('#e11d48').sph(0, 0.09, 0, 0.026, 0.026, 0.026, 10, 6);
    };
    if (f.useSlot)
      f.motion('stick', [-0.17, 1.0115, 0.2875], stick, (m, { u, w }) => m.makeRotationZ(0.34 * w * Math.sin(2 * Math.PI * u)));
    else stick();
  });
  const slope = Math.atan2(0.07, 0.25);
  [
    ['#ef476f', 0.03],
    ['#06d6a0', 0.12],
    ['#ffd166', 0.21],
  ].forEach(([col, x], i) =>
    at(x, 0.5, () => {
      f.col('#0e0f12').cyl(0, 0, 0.03, 0, 0.004, 12);
      const button = () => f.col(col, 0, 1).cyl(0, 0, 0.022, 0.004, 0.018, 12);
      if (f.useSlot)
        f.motion('button' + i, [x, 1.015, 0.275], button, (m, { u, w }) => {
          const push = -0.011 * w * Math.max(0, Math.sin(2 * Math.PI * (u - i / 3))) ** 6;
          m.makeTranslation(0, Math.cos(slope) * push, Math.sin(slope) * push);
        });
      else button();
    }),
  );
}

function rally(f) {
  f.motion(
    'ball',
    [0, 0, 0],
    () => {
      f.col('#ffba3a', 0, 1).sph(0, 0, 0, 0.025, 0.025, 0.025, 9, 6);
    },
    (m, { u, slot }) => {
      // One ball, even with both seats occupied. Contact is on the forward stroke.
      const cycle = ((u + 0.58) % 1) * 2,
        v = cycle % 1;
      const side = (slot.z > 0 ? 1 : -1) * (cycle < 1 ? 1 : -1);
      // At 74% of a return the ball hits the opponent's half, then rebounds.
      const a = v / 0.74,
        b = (v - 0.74) / 0.26;
      const y = v < 0.74 ? 1.158 - 0.373 * a + 0.82 * a * (1 - a) : 0.785 + 0.373 * b + 0.135 * b * (1 - b);
      m.makeTranslation(side * (0.094 * (1 - 2 * v) + 0.12 * Math.sin(Math.PI * v)), y, side * 1.36 * (1 - 2 * v));
    },
  );
}

function piano(f) {
  f.col('#111215').box(-0.758, 0, -0.35, 0.758, 1.272, 0.044);
  f.box(-0.78, 1.262, -0.35, 0.78, 1.3, 0.078);
  f.box(-0.776, 0.65, 0.042, 0.776, 0.72, 0.303);
  f.col('#29242a');
  face(f, 0, 0.383, 0.046, 1.362, 0.46);
  f.col(brass);
  face(f, 0, 1.246, 0.047, 1.46, 0.008);
  face(f, 0, 0.68, 0.304, 1.506, 0.006);
  for (const s of [-1, 1]) {
    f.col('#111215').box(s * 0.75 - 0.03, 0, 0.046, s * 0.75 + 0.03, 0.066, 0.308);
    f.cyl(s * 0.748, 0.239, 0.034, 0.055, 0.661, 10, 0.049);
    f.col(brass).cyl(s * 0.748, 0.239, 0.04, 0.073, 0.09, 10);
  }
  f.col('#952c33').box(-0.69, 0.715, 0.049, 0.69, 0.763, 0.104);
  // A0 to C8. Leave gaps after B and E; decorate the open score with staff lines.
  // Three independently hinged chords, not a draw for every key. Keep the
  // neighboring side faces while playing so depressed keys reveal no holes.
  const chords = [
    [17, 24, 31],
    [20, 27, 34],
    [19, 26, 33],
  ];
  const whiteKey = (i) => {
    const x = (i - 25.5) * 0.0264;
    f.col('#f7f1de').box(x - 0.0128, 0.72, 0.106, x + 0.0128, 0.742, 0.28, f.useSlot ? 'bk' : 'bklr');
  };
  if (f.useSlot)
    chords.forEach((notes, k) => {
      f.motion(
        'chord' + k,
        [0, 0.742, 0.106],
        () => notes.forEach(whiteKey),
        (m, { u, w }) => {
          const down = Math.max(0, Math.sin(2 * Math.PI * (u * 2 - k / 3))) ** 2;
          m.makeRotationX(0.079 * w * down);
        },
      );
    });
  for (let i = 0; i < 52; i++) {
    const x = (i - 25.5) * 0.0264;
    if (!f.useSlot || !chords.some((keys) => keys.includes(i))) whiteKey(i);
    if (i % 7 !== 1 && i % 7 !== 4 && i !== 51) f.col('#111215').box(x + 0.006, 0.742, 0.104, x + 0.02, 0.763, 0.209, 'bk');
  }
  for (const s of [-1, 0, 1]) f.col(brass).box(s * 0.055 - 0.015, 0.062, 0.04, s * 0.055 + 0.015, 0.084, 0.175);
  f.col('#5a3a24').box(-0.352, 0.872, 0.043, 0.352, 0.899, 0.151);
  for (const s of [-1, 1]) {
    f.col(paper).box(s * 0.13 - 0.127, 0.899, 0.061, s * 0.13 + 0.127, 1.182, 0.085);
    f.col('#564735');
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 5; j++) face(f, s * 0.13, 0.938 + i * 0.063 + j * 0.006, 0.086, 0.218, 0.0016);
      for (let j = 0; j < 6; j++)
        face(f, s * 0.13 - 0.088 + j * 0.034, 0.939 + i * 0.063 + 0.005 * ((7 * i + j * 3) % 5), 0.087, 0.01, 0.009);
    }
  }
  f.col('#111215').box(-0.41, 0.369, 0.464, 0.41, 0.42, 0.776);
  f.col('#3b2418').box(-0.408, 0.411, 0.46, 0.408, 0.49, 0.78);
  for (const x of [-0.36, 0.36]) for (const z of [0.503, 0.732]) f.col('#111215').box(x - 0.021, 0, z - 0.021, x + 0.021, 0.37, z + 0.021);
}

function giltMirror(f) {
  f.col('#774321').box(-0.6, 0.6, -0.047, 0.6, 2.209, 0.007);
  f.col('#839998');
  face(f, 0, 1.405, 0.009, 1.085, 1.494);
  for (const s of [-1, 1]) {
    f.col(brass).box(s * 0.561 - 0.034, 0.616, 0.002, s * 0.561 + 0.034, 2.217, 0.048);
    f.box(-0.594, 1.41 + s * 0.78 - 0.03, 0.003, 0.594, 1.41 + s * 0.78 + 0.03, 0.049);
    f.col('#f9daa2');
    face(f, s * 0.56, 1.41, 0.049, 0.009, 1.51);
    f.col(brass).rod([0, 2.404, 0.02], [s * 0.575, 2.209, 0.02], 0.023, 8);
    for (let i = 0; i < 5; i++) dot(f, s * (0.05 + 0.084 * i), 2.241, 0.023, 0.014, 8);
  }
  f.col(brass);
  dot(f, 0, 2.311, 0.04, 0.084, 16);
  f.glass('#cff5ff');
  face(f, 0, 1.409, 0.022, 1.059, 1.514);
}
function posterFrame(f) {
  f.col(ink).box(-0.42, 1.25, -0.03, 0.42, 2.25, 0);
  f.col(paper);
  face(f, 0, 1.75, 0.002, 0.774, 0.944);
  f.push(0, 1.785, 0);
  coast(f, 0.65, 0.727, 0.005, 0);
  f.pop();
  f.col(ink);
  face(f, -0.149, 1.366, 0.007, 0.352, 0.015);
  face(f, -0.2, 1.343, 0.007, 0.25, 0.008);
}

export function addCommons(models, extend) {
  models({
    gilt_mirror: giltMirror,
    poster_frame: posterFrame,
    vending,
    water_cooler: cooler,
    coffee_machine: coffee,
    sofa: (f) => upholstered(f, 2.1, 3, 0.85),
    sofa_l: (f) => upholstered(f, 2.8, 4, 0.85),
    armchair: (f) => upholstered(f, 0.9, 1, 0.884),
    rug,
    tv_stand: consoleTV,
    plant: (f) => plant(f, false),
    plant_tall: (f) => plant(f, true),
    floor_lamp: lamp,
    piano,
  });
  extend('beanbag', (f) => {
    f.tint('#bcb9b4');
    f.lathe(
      0,
      0.02,
      [
        [0.298, 0],
        [0.318, 0.025],
        [0.355, 0.069],
        [0.364, 0.084],
        [0.354, 0.097],
        [0.32, 0.105],
      ],
      16,
    );
    f.motion('tag', [0, 0.085, 0], () => {
      f.col('#b78054').box(-0.076, 0.426, -0.444, 0.076, 0.485, -0.415);
    }, (m, { w }) => m.makeScale(1 + w * 0.022, 1 - w * 0.065, 1 + w * 0.011));
  });
  extend('coffee_table', (f) => {
    f.col(brass).box(-0.594, 0.367, -0.327, 0.594, 0.38, 0.327, 'tb');
    f.col('#fff4dc');
    face(f, -0.225, 0.425, 0.151, 0.229, 0.006);
    face(f, -0.225, 0.435, 0.121, 0.193, 0.006);
    for (const x of [-0.54, 0.54])
      for (const z of [-0.27, 0.27]) f.col(brass).box(x - 0.023, 0, z - 0.023, x + 0.023, 0.042, z + 0.023, 'b');
  });
  extend('arcade', (f) => {
    // Sunset side decals and a pixel equaliser. Keep the live screen, buttons and stick clear.
    for (const side of [-1, 1]) {
      f.push(side * 0.401, 0, 0, (side * Math.PI) / 2);
      f.col('#211b44');
      dot(f, 0, 0.584, 0, 0.282, 24);
      for (const [j, color] of ['#b047b2', '#d13c91', '#f14c6a', '#fb7056', '#ff9d55', '#ffd26f', '#ffe494'].entries()) {
        const v = (j - 3) * 0.059;
        f.col(color);
        face(f, 0, 0.584 + v, 0.002, 2 * Math.sqrt(0.217 * 0.217 - v * v), 0.038 + 0.003 * j);
      }
      f.pop();
    }
    f.col(ink);
    face(f, 0, 1.748, 0.216, 0.41, 0.122);
    for (let j = -6; j <= 6; j++) {
      f.col(j > 1 ? '#fd9174' : j < -1 ? '#59ead7' : paper, 0, 1);
      face(f, 0.029 * j, 1.748, 0.218, 0.018, [0.096, 0.068, 0.042, 0.077, 0.059, 0.033, 0.016][Math.abs(j)]);
    }
  });
  extend('pingpong', (f) => {
    if (f.useSlot) rally(f);
    for (const s of [-1, 1]) {
      f.col(ink).box(-0.67, 0.62, s * 1.1 - 0.042, 0.67, 0.687, s * 1.1 + 0.042);
      f.box(0.71 * s - 0.025, 0.649, -1.343, 0.71 * s + 0.025, 0.72, 1.343, 't');
      f.col(nickel).rod([0.6 * s, 0.105, -1.1], [0.6 * s, 0.695, -0.23], 0.017);
      f.rod([0.6 * s, 0.105, 1.1], [0.6 * s, 0.695, 0.23], 0.017);
      f.push(0, 0, 0, s === 1 ? 0 : Math.PI);
      f.col('#22394b');
      face(f, 0, 0.831, 0.006, 0.799 * 2, 0.14);
      f.col('#7e91a3');
      for (let i = -21; i <= 21; i++) face(f, i * 0.037, 0.831, 0.007, 0.002, 0.14);
      for (let i = 0; i < 4; i++) face(f, 0, 0.781 + i * 0.034, 0.0075, 1.596, 0.002);
      f.pop();
    }
  });
  extend('bench', (f) => {
    for (const s of [-0.8, 0.8]) {
      f.col(ink).box(s - 0.04, 0.364, -0.248, s + 0.04, 0.42, 0.243, 't');
      for (let i = 0; i < 3; i++) {
        f.col(brass);
        face(f, s, 0.56 + i * 0.12, -0.254, 0.014, 0.014);
      }
    }
  });
  extend('gallery_bench', (f) => {
    for (const s of [-1, 1]) f.col(ink).box(s * 0.74 - 0.059, 0, -0.214, s * 0.74 + 0.059, 0.014, 0.214, 'b');
    f.tint('#dedad3');
    f.box(-0.894, 0.401, -0.236, 0.894, 0.407, 0.236, 'tb');
  });
  extend('picnic_table', (f) => {
    // Shallow dark joints preserve the plank lines without a hole under small placed items.
    f.col('#573925');
    for (let i = 0; i < 4; i++) {
      const z = -0.25 + i * 0.155;
      f.box(-0.899, 0.731, z - 0.007, 0.899, 0.758, z + 0.032, 'fk');
    }
    for (const x of [-0.65, 0.65]) {
      f.col(ink).box(x - 0.035, 0.663, -0.378, x + 0.035, 0.719, 0.378);
      f.col(nickel);
      for (const s of [-1, 1]) f.box(x - 0.039, 0, s * 0.62 - 0.04, x + 0.039, 0.074, s * 0.62 + 0.04, 'b');
    }
  });
  extend('reception', (f) => {
    // Slatted front, datum strip, panel reveals and keyboard; no change to the live PC quad.
    f.col(ink).box(-1.485, 0.008, 0.448, 1.485, 0.099, 0.474);
    for (let j = -19; j <= 19; j++) {
      const x = j * 0.075;
      f.tint(j % 3 ? '#ebe8e5' : '#d7d5d2');
      f.box(x - 0.027, 0.11, 0.45, x + 0.027, 0.59, 0.476, 'kb');
    }
    f.col(brass);
    face(f, 0, 0.701, 0.452, 2.873, 0.012);
    f.col('#15171b');
    for (let j = 0; j < 4; j++) f.box(-0.17, 0.776, -0.41 + j * 0.026, 0.17, 0.779, -0.39 + j * 0.026, 'b');
  });
  extend('show_board', (f) => {
    for (const s of [-1, 1])
      for (const x of [s * 2.45, s * 2.286]) {
        f.col(brass);
        face(f, x, 1.95, 0.075, 0.017, 2.94);
      }
  });
  extend('door', (f) => {
    for (const x of [-0.57, 0.57]) {
      f.col(ink).box(x - 0.052, 0, -0.081, x + 0.052, 0.146, 0.081, 'b');
      f.col(brass).box(x - 0.018, 0.148, -0.082, x + 0.018, 2.117, 0.082, 'lr');
    }
  });
  extend('dance_floor', (f) => {
    for (const x of [-2.214, 2.214])
      for (let i = -6; i <= 6; i++) f.col(ink).box(x - 0.013, 0.07, i * 0.34 - 0.022, x + 0.013, 0.079, i * 0.34 + 0.022, 'b');
  });
  extend('led_pillar', (f) => {
    for (const x of [-0.209, 0.209])
      for (const z of [-0.209, 0.209]) f.col(ink).box(x - 0.014, 0.117, z - 0.014, x + 0.014, 2.681, z + 0.014, 'tb');
  });
  for (const t of ['floor_neon', 'cove_light'])
    extend(t, (f) => {
      for (const s of [-1, 1]) f.col(nickel).box(s * 0.976 - 0.024, 0, -0.042, s * 0.976 + 0.024, 0.029, 0.042, 'b');
    });
  extend('cafe_sconce', (f) => {
    f.col(brass).cyl(0, 0.18, 0.07, 2.044, 2.056, 12);
    f.cyl(0, 0.18, 0.054, 2.215, 2.229, 12);
  });
}
