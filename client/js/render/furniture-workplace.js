// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Office furniture: keep active display planes, work surfaces, chairs and attachment locations.
// Small markings are single faces in the same instanced geometry, never textures or extra meshes.
const ink = '#172736',
  graphite = '#243642',
  pewter = '#9aa1a6',
  pearl = '#f1f0ec';
const cyan = '#42dcd4',
  amber = '#ffb450',
  paper = '#fcfaf1',
  walnut = '#895836';
function face(f, x, y, z, w, h) {
  f.quad(
    [
      [x, y, z],
      [x + w, y, z],
      [x + w, y + h, z],
      [x, y + h, z],
    ],
    [0, 0, 1],
  );
}
function print(f, x, y, z, w, d) {
  f.quad(
    [
      [x, y, z],
      [x + w, y, z],
      [x + w, y, z + d],
      [x, y, z + d],
    ],
    [0, 1, 0],
  );
}
function report(f, x, y, z) {
  f.col('#2e536e');
  print(f, x, y, z, 0.094, 0.018);
  for (let i = 0; i < 3; i++) print(f, x, y, z + 0.105 + i * 0.016, 0.126 - i * 0.012, 0.005);
  for (let i = 0; i < 6; i++) {
    const h = [0.025, 0.035, 0.019, 0.042, 0.052, 0.036][i];
    f.col(i === 4 ? '#ee8f41' : '#51aca8');
    print(f, x + i * 0.022, y, z + 0.09 - h, 0.016, h);
  }
}

// An office copier: the negative space between the scanner bridge and the engine is an
// open delivery bay. The document feeder above has its own, separate, return shelf.
function copier(f) {
  const shell = '#c9ced4',
    shadow = '#141b23';
  for (const x of [-0.3, 0.3]) for (const z of [-0.18, 0.18]) f.col(ink).box(x - 0.038, 0, z - 0.032, x + 0.038, 0.063, z + 0.032, 'bt');
  f.col(graphite).box(-0.377, 0.046, -0.256, 0.377, 0.096, 0.234);
  f.col(shell).box(-0.407, 0.092, -0.275, 0.405, 0.582, 0.196);
  f.col(ink).box(-0.391, 0.101, 0.196, 0.389, 0.562, 0.212, 'k');
  f.col(pearl).box(0.199, 0.094, 0.212, 0.397, 0.577, 0.24, 'k');
  // Flush paper cassettes: dark handle wells, brushed lips, paper gauges.
  for (let i = 0; i < 3; i++) {
    const y = 0.104 + i * 0.153;
    f.col(pearl).box(-0.396, y, 0.212, 0.19, y + 0.146, 0.245, 'k');
    f.col(ink).box(-0.198, y + 0.079, 0.245, -0.003, y + 0.12, 0.252, 'k');
    f.col(pewter).box(-0.208, y + 0.106, 0.252, 0.007, y + 0.129, 0.269, 'k');
    f.col(graphite);
    face(f, 0.13, y + 0.041, 0.247, 0.021, 0.072);
    f.col(i ? '#46b1ac' : '#eb9742');
    face(f, 0.135, y + 0.047, 0.248, 0.011, 0.017 + i * 0.016);
    f.col(pewter);
    face(f, -0.36, y + 0.087, 0.247, 0.061, 0.02);
  }
  f.col(graphite);
  for (let i = 0; i < 8; i++) {
    face(f, 0.227, 0.224 + i * 0.018, 0.242, 0.14, 0.008);
    const y = 0.39 + i * 0.017;
    f.quad(
      [
        [0.407, y, -0.222],
        [0.407, y, 0.088],
        [0.407, y + 0.008, 0.088],
        [0.407, y + 0.008, -0.222],
      ],
      [1, 0, 0],
    );
  }
  // Rear duplex path, dark cradle, printed pages, output lip and support tower.
  f.col(ink).box(-0.411, 0.58, -0.28, 0.409, 0.622, 0.255);
  f.col(graphite).box(-0.39, 0.62, -0.246, 0.2, 0.844, -0.148);
  f.col(ink).box(0.193, 0.622, -0.255, 0.409, 0.844, 0.228);
  f.col(shell).box(0.209, 0.622, 0.228, 0.401, 0.844, 0.241, 'k');
  f.col(pewter).box(-0.392, 0.622, -0.128, 0.164, 0.641, 0.238, 'b');
  f.col(pearl).box(-0.292, 0.641, -0.091, 0.042, 0.652, 0.142, 'b');
  f.push(-0.102, 0.652, 0.048, 0.068);
  f.col(paper).box(-0.152, 0, -0.11, 0.152, 0.004, 0.11, 'b');
  report(f, -0.123, 0.005, -0.076);
  f.pop();
  f.col(graphite).box(-0.357, 0.641, 0.216, 0.122, 0.663, 0.238, 'b');
  f.col(ink).box(-0.388, 0.801, -0.152, 0.213, 0.845, -0.112);
  for (const x of [-0.315, -0.164, -0.013, 0.138]) f.col(pewter).box(x - 0.022, 0.791, -0.134, x + 0.022, 0.815, -0.104);
  // Scanner platen with a turquoise trim and a cantilevered, tilted control console.
  f.col(pearl).box(-0.43, 0.844, -0.288, 0.43, 0.917, 0.213);
  f.col('#167e84').box(-0.395, 0.851, 0.213, 0.078, 0.865, 0.219, 'k');
  f.col(ink).box(-0.421, 0.917, -0.275, 0.421, 0.932, 0.198, 'b');
  f.col('#ecf0ed').box(-0.408, 0.932, -0.264, 0.408, 0.964, 0.184, 'b');
  f.col(graphite).box(0.09, 0.811, 0.178, 0.398, 0.906, 0.228);
  const slope = (x, y, w, h, lift = 0) => {
    const point = (u, v) => [u, v, 0.296 - (v - 0.783) * 0.41 + lift];
    f.quad([point(x, y), point(x + w, y), point(x + w, y + h), point(x, y + h)], [0, 0.41, 1]);
  };
  f.col(shadow);
  slope(0.054, 0.783, 0.362, 0.146);
  for (const x of [0.054, 0.416])
    f.quad(
      [
        [x, 0.783, 0.211],
        [x, 0.783, 0.296],
        [x, 0.929, 0.23614],
        [x, 0.929, 0.211],
      ],
      [x < 0.1 ? -1 : 1, 0, 0],
    );
  f.box(0.054, 0.78, 0.211, 0.416, 0.783, 0.296, 't');
  f.box(0.054, 0.929, 0.184, 0.416, 0.934, 0.236, 'b');
  f.col('#275779', 0, 1);
  slope(0.074, 0.801, 0.168, 0.106, 0.002);
  for (let i = 0; i < 3; i++) {
    f.col([cyan, amber, '#89ade8'][i], 0, 1);
    slope(0.085 + i * 0.051, 0.84, 0.04, 0.037, 0.004);
    f.col('#f0f3ea', 0, 1);
    slope(0.085 + i * 0.051, 0.827, 0.028, 0.005, 0.004);
    f.col(pewter);
    for (let j = 0; j < 3; j++) slope(0.258 + i * 0.025, 0.834 + 0.025 * j, 0.018, 0.016, 0.002);
  }
  f.col(cyan, 0, 1);
  slope(0.342, 0.823, 0.047, 0.039, 0.002);
  f.col('#ed6d50', 0, 1);
  slope(0.342, 0.878, 0.023, 0.014, 0.002);
  // The feeder hood, top-loader stream and sliding guides clear the 1.1 m catalog envelope.
  f.col(graphite).box(-0.353, 0.964, -0.218, 0.344, 0.981, 0.127, 'b');
  // Raised roller cover with a rolled leading edge and a finger recess on top.
  const edge = [
    [-0.385, 0.981],
    [-0.385, 1.034],
    [-0.38, 1.058],
    [-0.365, 1.076],
    [-0.342, 1.085],
    [-0.319, 1.087],
    [-0.121, 1.087],
    [-0.102, 1.066],
    [-0.102, 0.981],
  ];
  for (let i = 1; i < edge.length; i++) {
    const [x, y] = edge[i - 1],
      [a, b] = edge[i],
      length = Math.hypot(b - y, x - a);
    f.col(i < 5 ? shell : pearl);
    f.quad(
      [
        [x, y, -0.232],
        [x, y, 0.136],
        [a, b, 0.136],
        [a, b, -0.232],
      ],
      [(y - b) / length, (a - x) / length, 0],
    );
    for (const side of [-1, 1]) {
      const z = side < 0 ? -0.232 : 0.136;
      f.col(shell);
      f.tri(f.vert(x, y, z, 0, 0, side), f.vert(a, b, z, 0, 0, side), f.vert(-0.24, 1.02, z, 0, 0, side));
    }
  }
  f.col(shell);
  for (const z of [-0.232, 0.136]) {
    const n = Math.sign(z);
    f.tri(f.vert(-0.385, 0.981, z, 0, 0, n), f.vert(-0.102, 0.981, z, 0, 0, n), f.vert(-0.24, 1.02, z, 0, 0, n));
  }
  f.col(graphite).box(-0.278, 1.086, -0.121, -0.241, 1.092, 0.037, 'b');
  f.col(ink).box(-0.114, 1.006, -0.189, -0.087, 1.056, 0.094);
  f.col(pewter).box(-0.097, 1.014, -0.201, 0.304, 1.033, 0.111);
  f.col(paper).box(-0.094, 1.033, -0.167, 0.207, 1.041, 0.053, 'b');
  for (const z of [-0.18, 0.056]) f.col(graphite).box(-0.076, 1.033, z, 0.076, 1.063, z + 0.012, 'b');
  f.col(cyan, 0, 1);
  face(f, -0.321, 1.017, 0.138, 0.055, 0.009);
  f.col(ink);
  face(f, 0.236, 0.451, 0.242, 0.126, 0.071);
  for (const [i, c] of ['#32a7cc', '#c3426f', '#f8bf42', graphite].entries()) {
    f.col(c);
    face(f, 0.245 + 0.029 * i, 0.462, 0.244, 0.021, 0.048 - 0.008 * i);
  }
  // Side maintenance hatch and ventilation slots; the copier is visible from a full orbit.
  f.col(graphite).box(-0.411, 0.267, -0.223, -0.407, 0.543, 0.153, 'r');
  f.col(shell).box(-0.415, 0.273, -0.218, -0.411, 0.537, 0.148, 'r');
  f.col(ink).box(-0.419, 0.48, -0.107, -0.415, 0.508, 0.034, 'r');
  f.col(graphite).box(-0.281, 0.24, -0.282, 0.284, 0.503, -0.275, 'f');
  for (let i = 0; i < 6; i++) {
    const y = 0.263 + i * 0.036;
    f.col(ink);
    f.quad(
      [
        [-0.248, y, -0.284],
        [0.25, y, -0.284],
        [0.25, y + 0.014, -0.284],
        [-0.248, y + 0.014, -0.284],
      ],
      [0, 0, -1],
    );
  }
  f.col(ink).box(0.022, 0.125, -0.28, 0.309, 0.193, -0.275, 'f');
  if (f.useSlot) {
    // Scan a page under the roller cover; the printed sheet then advances from
    // the rear rollers and settles on the tray. Keep the display in step.
    const cycle = t => (t % 2.65) / 2.65;
    f.motion('original', [-0.094, 1.041, 0], () => {
      f.col('#fffdf5').box(-0.094, 1.041, -0.167, 0.207, 1.044, 0.053, 'b');
      report(f, -0.041, 1.045, -0.132);
    }, (m, { t }) => {
      const feed = Math.min(1, cycle(t) * 2.6);
      return feed < 1 && m.makeScale(1 - feed, 1, 1);
    });
    f.motion('scan', [0, 0, 0], () => {
      f.col('#b5ffff', 0, 2);
      face(f, -0.389, 0.851, 0.221, 0.082, 0.014);
    }, (m, { t }) => m.makeTranslation(0.38 * Math.sin(Math.PI * cycle(t)) ** 2, 0, 0));
    f.motion('progress', [0.085, 0, 0], () => {
      f.col(cyan, 0, 2);
      slope(0.085, 0.809, 0.143, 0.009, 0.005);
    }, (m, { t }) => m.makeScale(0.05 + 0.95 * cycle(t), 1, 1));
    f.motion('print', [0, 0.669, -0.139], () => {
      f.col('#fffdf8').box(-0.278, 0.669, -0.139, 0.034, 0.673, 0.097);
      report(f, -0.235, 0.675, -0.094);
    }, (m, { t }) => {
      const u = cycle(t);
      if (u <= 0.22) return false;
      const out = Math.min(1, (u - 0.22) / 0.5);
      const settle = Math.max(0, Math.min(1, (u - 0.72) / 0.18));
      return m.makeScale(1, 1, out).setPosition(0, (0.115 - 0.074 * out) * (1 - settle), 0.197 * out - 0.12 * settle);
    });
  }
}

function filing(f) {
  f.col(ink).box(-0.227, 0, -0.271, 0.227, 0.079, 0.244, 'tb');
  f.col('#545f6a').box(-0.246, 0.066, -0.298, 0.246, 1.276, 0.241);
  f.col('#a5adb0').box(-0.25, 1.276, -0.3, 0.25, 1.3, 0.3);
  for (let i = 0; i < 4; i++) {
    const y = 0.084 + i * 0.295;
    const drawer = () => {
      f.col('#9aa1aa').box(-0.231, y, 0.241, 0.231, y + 0.286, 0.262, 'k');
      f.col(ink).box(-0.1, y + 0.184, 0.262, 0.1, y + 0.235, 0.268, 'k');
      f.col('#d2d6dc').box(-0.106, y + 0.213, 0.268, 0.106, y + 0.242, 0.298, 'k');
      f.col(graphite);
      face(f, -0.071, y + 0.061, 0.264, 0.142, 0.082);
      f.col(paper);
      face(f, -0.061, y + 0.07, 0.265, 0.122, 0.064);
      f.col('#586878');
      face(f, -0.043, y + 0.101, 0.267, 0.078, 0.008);
      f.col([amber, '#ce5c45', '#388b8d', '#526b98'][i]);
      face(f, -0.06, y + 0.071, 0.267, 0.018, 0.019);
    };
    if (i !== 2 || !f.useSlot) drawer();
    else f.motion('drawer', [0, 0, 0], () => {
      drawer();
      for (const a of [-0.22, 0.21]) f.col(graphite).box(a, y, 0.022, a + 0.01, y + 0.181, 0.243);
      f.col(ink).box(-0.21, y, 0.022, 0.21, y + 0.021, 0.243);
      for (let j = 0; j < 6; j++) {
        const z = 0.042 + 0.033 * j, x = -0.187 + 0.118 * (j % 3);
        f.col(j % 2 ? '#daa66a' : '#f7cf84').box(-0.202, y + 0.016, z, 0.202, y + 0.221, z + 0.029, 'b');
        f.col([cyan, '#d76451', paper][j % 3]).box(x, y + 0.22, z, x + 0.082, y + 0.246, z + 0.011);
      }
    }, (m, { w }) => m.makeTranslation(0, 0, 0.19 * w * w * (3 - 2 * w)));
  }
}

function phone(f) {
  const teal = '#214f54',
    liner = '#477774';
  f.col(teal).box(-0.6, 0, -0.6, 0.6, 2.2, -0.553);
  f.box(-0.6, 2.13, -0.553, 0.6, 2.2, 0.57);
  for (const s of [-1, 1]) {
    f.col(teal).box(s * 0.6, 0, -0.553, s * 0.544, 2.13, 0.57);
    f.col(liner).box(s * 0.544, 0.09, -0.53, s * 0.52, 2.062, 0.42);
    f.col(walnut).box(s * 0.544, 0.035, 0.45, s * 0.505, 2.125, 0.569);
    f.col(ink).box(s * 0.541, 0.055, 0.526, s * 0.476, 2.117, 0.572);
    f.col(pewter).box(s * 0.505, 1.29, 0.571, s * 0.485, 1.34, 0.584);
  }
  // Timber baffles, paired cushions, a suspended writing shelf and overhead light.
  f.col(walnut);
  for (let i = 0; i < 16; i++) f.box(-0.5 + i * 0.063, 0.4, -0.553, -0.454 + i * 0.063, 2.13, -0.519, 'ktb');
  f.col(ink).box(-0.542, 0, -0.553, 0.542, 0.042, 0.57);
  f.col(teal).box(-0.505, 0.042, -0.514, 0.505, 0.383, -0.266);
  f.col('#da9550').box(-0.493, 0.383, -0.52, 0.493, 0.46, -0.2, 'b');
  f.col('#bc7942').box(-0.485, 0.468, -0.523, 0.485, 0.83, -0.452, 'k');
  f.col('#d6b88f').box(-0.52, 0.716, 0.15, 0.52, 0.751, 0.4);
  f.col('#c49a62').box(0.384, 0.815, 0.546, 0.416, 1.319, 0.6);
  f.col('#fff3ce', 0, 2).box(-0.338, 2.097, -0.08, 0.338, 2.13, 0.041, 't');
  f.col(ink).box(-0.587, 2.114, 0.57, 0.587, 2.193, 0.594);
  f.box(-0.564, 0.026, 0.57, 0.564, 0.064, 0.594);
  f.col(cyan, 0, 1);
  face(f, -0.087, 2.144, 0.596, 0.174, 0.019);
  if (f.useSlot) {
    f.col(ink);
    face(f, -0.091, 2.131, 0.597, 0.182, 0.045);
    for (let i = -3; i <= 3; i++) {
      f.motion('voice' + i, [0, 2.153, 0], () => {
        f.col('#ffb75e', 0, 2);
        face(f, i * 0.025 - 0.008, 2.122, 0.598, 0.016, 0.062);
      }, (m, { u, w }) => m.makeScale(1, 0.21 + w * 0.76 * Math.sin(12 * u + i) ** 2, 1));
    }
  }
  f.glass('#badbd9').box(-0.476, 0.064, 0.54, 0.476, 2.114, 0.547, 'tb');
}

function server(f) {
  f.col('#1b1d22').box(-0.318, 0, -0.5, 0.318, 2, 0.439);
  for (const s of [-1, 1]) f.col('#566273').box(s * 0.309, 0.056, 0.439, s * 0.283, 1.949, 0.499, 'k');
  for (let i = 0; i < 12; i++) {
    const y = 0.092 + i * 0.151;
    f.col(i > 9 ? '#778595' : graphite).box(-0.273, y, 0.439, 0.273, y + 0.14, 0.463, 'k');
    f.col('#111720');
    face(f, -0.212, y + 0.022, 0.465, 0.387, 0.096);
    if (i > 9) {
      f.col('#c3cbd1');
      for (let k = 0; k < 12; k++) face(f, -0.2 + k * 0.031, y + 0.048, 0.467, 0.022, 0.033);
    } else {
      for (let k = 0; k < 5; k++) {
        const x = -0.206 + k * 0.076;
        f.col('#3d4c5d');
        face(f, x, y + 0.03, 0.467, 0.068, 0.079);
        f.col('#18232c');
        face(f, x + 0.016, y + 0.04, 0.469, 0.039, 0.022);
      }
    }
    for (const s of [-1, 1]) f.col(pewter).box(s * 0.26, y + 0.031, 0.463, s * 0.24, y + 0.105, 0.487, 'k');
    f.col(i % 4 ? cyan : amber, 0, 1);
    face(f, 0.19, y + 0.073, 0.466, 0.018, 0.026);
    f.col('#619fe7', 0, 1);
    face(f, 0.19, y + 0.04, 0.466, 0.018, 0.019);
  }
  // Patch leads loop between the upper two bays, inset behind the front rails.
  for (const [i, c] of ['#cf8746', '#49a4b8', '#e7c769', '#5488b0'].entries()) {
    const x = -0.189 + i * 0.093;
    f.col(c);
    const lead = [
      [x, 1.818, 0.468],
      [x, 1.795, 0.495],
      [x + 0.009, 1.711, 0.496],
      [x + 0.035, 1.683, 0.493],
      [x + 0.062, 1.666, 0.468],
    ];
    for (let k = 1; k < lead.length; k++) {
      const [a, b, z] = lead[k - 1],
        [u, v, w] = lead[k];
      f.quad(
        [
          [a - 0.005, b, z],
          [a + 0.005, b, z],
          [u + 0.005, v, w],
          [u - 0.005, v, w],
        ],
        [0, 0, 1],
      );
    }
  }
  // Vent slits are single flat faces on the sides.
  f.col('#394552');
  for (const s of [-1, 1])
    for (const y of [0.144, 1.702])
      for (let j = 0; j < 6; j++) {
        const x = s * 0.32,
          z = y + j * 0.022;
        f.quad(
          [
            [x, z, -0.378],
            [x, z, 0.31],
            [x, z + 0.009, 0.31],
            [x, z + 0.009, -0.378],
          ],
          [s, 0, 0],
        );
      }
}

function library(f) {
  f.tint().box(-0.8, 0, -0.2, 0.8, 2, -0.18);
  for (const s of [-1, 1]) {
    f.tint().box(s * 0.8, 0, -0.18, s * 0.77, 1.97, 0.198);
    f.col('#b28b57');
    face(f, s * 0.785 - 0.004, 0.032, 0.2, 0.008, 1.93);
  }
  f.tint().box(-0.8, 1.97, -0.18, 0.8, 2, 0.2);
  f.tint('#85776b').box(-0.77, 0.01, -0.18, 0.77, 0.06, 0.17);
  const jackets = ['#263b4d', '#9f4837', '#a97b43', '#e5d7b8', '#5c8280', '#335b66', '#4f3c4e', '#e1b45a'];
  let pick, distance = Infinity;
  for (let row = 0; row < 5; row++) {
    const y = 0.085 + row * 0.4;
    f.tint().box(-0.77, y - 0.025, -0.18, 0.77, y, 0.198);
    f.col('#a77b43');
    face(f, -0.77, y - 0.02, 0.2, 1.54, 0.004);
    // Alternate matching runs of folios with individual bindings; leave a little air at the ends.
    let x = -0.752;
    for (let i = 0; x < 0.68; i++) {
      const k = i + row * 7,
        w = 0.047 + ((k * 13) % 23) * 0.0013,
        z = 0.101 + 0.009 * ((k * 13) % 7);
      const group = k % 10 < 4,
        h = group ? 0.24 : 0.17 + 0.014 * ((k * 3) % 8);
      const jacket = group ? (Math.floor(k / 10) + row) % 6 : (k * 5 + row) % jackets.length;
      // A hand-placed item clears whole books using CutFB. A cut that clips only a
      // rear corner must also remove the narrow gold foil over that spine.
      const drawn = f.o.I.length;
      const start = f.o.P.length;
      f.col(jackets[jacket]).box(x, y, -0.142, x + w, y + h, z, 'b');
      if (f.o.I.length !== drawn) {
        f.col(jacket === 3 || jacket === 7 ? '#79502e' : '#edcd8c');
        face(f, x + 0.006, y + h - 0.046, z + 0.0015, w - 0.012, group ? 0.023 : 0.009);
        if (group) face(f, x, y + 0.029, z + 0.0015, w, 0.006);
        f.col('#dcd3bc');
        print(f, x + 0.005, y + h + 0.001, -0.137, w - 0.01, z + 0.122);
        if (f.useSlot && row === 2) {
          const d = Math.abs(x + w / 2 - f.useSlot.x + 0.16);
          if (d < distance) {
            distance = d;
            pick = { name: 'binding', pivot: [x, y, z], start, end: f.o.P.length, glass: false,
              move(m, { u, w }) {
                const amount = w * Math.max(0, Math.min(1, u * 6 - 0.3, (0.76 - u) * 6));
                m.makeRotationX(0.17 * amount).setPosition(0, 0, 0.088 * amount);
              } };
          }
        }
      }
      x += w + 0.004 + (k % 11 === 7 ? 0.046 : 0);
    }
  }
  if (pick) f.ranges.push(pick);
}

function whiteboard(f) {
  f.col('#73838d').box(-0.95, 0.883, -0.08, 0.95, 2, -0.026);
  f.col(pearl).box(-0.929, 0.905, -0.026, 0.929, 1.978, -0.018, 'k');
  f.col('#aebac0').box(-0.82, 0.86, -0.067, 0.82, 0.883, 0.068);
  f.col(graphite).box(-0.82, 0.883, 0.051, 0.82, 0.904, 0.068, 'b');
  // A branching progress diagram in marker, with different-coloured notes at the side.
  const blue = '#345576',
    rust = '#c54c40',
    teal = '#298479';
  const line = (x, y, w, h) => face(f, x, y, -0.014, w, h);
  f.col(blue);
  line(-0.81, 1.818, 0.352, 0.025);
  line(-0.416, 1.818, 0.167, 0.025);
  line(-0.82, 1.773, 1.066, 0.008);
  for (let i = 0; i < 3; i++) {
    const x = -0.81 + i * 0.39,
      y = i === 1 ? 1.318 : 1.485;
    f.col([blue, rust, teal][i]);
    line(x, y, 0.276, 0.011);
    line(x, y + 0.165, 0.276, 0.011);
    line(x, y + 0.011, 0.01, 0.154);
    line(x + 0.266, y + 0.011, 0.01, 0.154);
    line(x + 0.046, y + 0.093, 0.181, 0.012);
    line(x + 0.046, y + 0.059, 0.106, 0.012);
    if (i < 2) {
      f.col(blue);
      line(x + 0.276, y + 0.083, 0.062, 0.011);
      line(x + 0.338, 1.401, 0.011, 0.178);
      line(x + 0.349, 1.401 + i * 0.167, 0.041, 0.011);
    }
  }
  f.col(blue);
  line(-0.77, 1.069, 0.89, 0.01);
  line(-0.781, 1.069, 0.011, 0.255);
  for (let i = 0; i < 8; i++) {
    f.col(i < 4 ? blue : teal);
    line(-0.738 + i * 0.104, 1.079, 0.072, 0.064 + i * 0.015 + (i % 3) * 0.026);
  }
  for (const [x, y, col] of [
    [0.369, 1.556, '#f5d26e'],
    [0.625, 1.466, '#83c4af'],
    [0.392, 1.254, '#f6a16b'],
  ]) {
    f.col(col).box(x, y, -0.018, x + 0.219, y + 0.211, -0.012, 'k');
    f.col('#6b6059');
    face(f, x + 0.032, y + 0.115, -0.01, 0.157, 0.009);
    face(f, x + 0.032, y + 0.082, -0.01, 0.101, 0.009);
    f.col(graphite).box(x + 0.097, y + 0.164, -0.012, x + 0.124, y + 0.191, 0.004, 'k');
  }
  for (let i = 0; i < 3; i++) {
    const x = -0.634 + i * 0.183;
    f.col(pearl).box(x, 0.883, 0.004, x + 0.14, 0.904, 0.025, 'b');
    f.col([blue, rust, teal][i]).box(x + 0.14, 0.883, 0.004, x + 0.17, 0.904, 0.025, 'b');
  }
  f.col(graphite).box(0.402, 0.883, -0.01, 0.579, 0.927, 0.047, 'b');
  if (f.useSlot) {
    // Trace the three steps of the presentation, then the bar chart.
    for (const [i, x] of [-0.81, -0.42, -0.03, -0.74].entries()) {
      f.motion('underline' + i, [x, 0, 0], () => {
        f.col(rust);
        face(f, x, [1.45, 1.278, 1.45, 1.025][i], -0.009, i === 3 ? 0.816 : 0.27, 0.016);
      }, (m, { t }) => {
        const n = (t % 7) / 1.4;
        return n > i && m.makeScale(Math.min(1, (n - i) * 2), 1, 1);
      });
    }
  }
}

function wallDisplay(f) {
  // The live board is drawn at z=-.0155. Keep the whole idle dashboard behind it.
  f.col(ink).box(-0.95, 1, -0.08, 0.95, 2, -0.042);
  f.col('#152c48', 0, 1);
  face(f, -0.91, 1.04, -0.039, 1.82, 0.92);
  f.col('#2d4968', 0, 1);
  for (let i = 0; i < 4; i++) face(f, -0.792, 1.184 + i * 0.125, -0.035, 0.961, 0.007);
  f.col('#99cedd', 0, 1);
  face(f, -0.791, 1.819, -0.032, 0.324, 0.045);
  face(f, -0.791, 1.762, -0.032, 0.17, 0.014);
  const trend = [0.146, 0.184, 0.132, 0.23, 0.21, 0.285, 0.377, 0.287, 0.274, 0.413, 0.426, 0.487];
  for (let i = 0; i < trend.length; i++) {
    const x = -0.787 + i * 0.08;
    f.col(i < 9 ? '#419eac' : cyan, 0, 1);
    face(f, x, 1.194, -0.031, 0.055, trend[i]);
  }
  for (let i = 0; i < 3; i++) {
    const y = 1.194 + i * 0.23;
    f.col('#284665', 0, 1);
    face(f, 0.262, y, -0.035, 0.556, 0.194);
    f.col([amber, cyan, '#87b0ec'][i], 0, 1);
    face(f, 0.262, y, -0.032, 0.021, 0.194);
    f.col('#cbe6ea', 0, 1);
    face(f, 0.33, y + 0.112, -0.032, 0.192, 0.029);
    face(f, 0.33, y + 0.063, -0.032, 0.311, 0.014);
  }
  f.col(cyan, 0, 1);
  face(f, 0.829, 1.016, -0.038, 0.046, 0.006);
}

// Raise a few caps above the printed key bed and depress them to the typing cadence.
function keyPresses(f, x, y, z, w, h, pad) {
  for (let i = 0; i < 4; i++) {
    const a = x + w * (1.07 + 2 * i), b = z + h * (1.09 + (i % 3));
    f.motion('key' + i, [0, 0, 0], () => {
      f.col('#535d6c').box(a, y, b, a + w * 0.86, y + 0.005, b + h * 0.82, 'b');
    }, (m, { u }) => m.makeTranslation(0, -0.0048 * Math.sin(4 * Math.PI * u + i) ** 6, 0), pad);
  }
}
function keyboard(f, x, y, z, width, depth, cols) {
  // Thin printed caps: four rows, return, accent key, extended space bar and cursor cluster.
  const w = width / cols,
    h = depth / 5;
  if (f.useSlot && f.useSlot.use === 'work') keyPresses(f, x, y, z, w, h);
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < cols; j++) {
      if (i === 4 && j > 2 && j < cols - 2) continue;
      const space = i === 4 && j === 2;
      f.col(!i && !j ? '#519ca7' : j === cols - 1 || !j || space ? '#8a929e' : '#242b32');
      print(f, x + w * (j + 0.07), y, z + h * (i + 0.09), w * (space ? cols - 4.14 : 0.86), h * 0.82);
    }
}
function mobilePC(f, x, y, z, yaw) {
  f.push(x, y, z, yaw);
  keyboard(f, -0.145, 0.0195, -0.082, 0.29, 0.112, 9);
  f.col('#75818d');
  print(f, -0.052, 0.0195, 0.046, 0.104, 0.062);
  f.col('#222a33');
  print(f, -0.143, 0.0195, -0.108, 0.286, 0.013);
  f.pop();
}
function station(f, type) {
  const corner = type === 'desk_l',
    standing = type === 'standing_desk';
  if (standing) {
    keyboard(f, -0.21, 1.067, 0.027, 0.42, 0.116, 14);
    // Adjustable lift sleeves and the two-key height switch.
    for (const s of [-1, 1]) {
      f.col('#526071').box(s * 0.6 - 0.036, 0.03, -0.036, s * 0.6 + 0.036, 0.582, 0.036, 'b');
      f.col('#97a4ad').box(s * 0.6 - 0.038, 0.559, -0.038, s * 0.6 + 0.038, 0.58, 0.038, 'b');
    }
    f.col(ink).box(0.33, 0.97, 0.303, 0.493, 1.02, 0.363, 't');
    f.col(cyan, 0, 1);
    face(f, 0.354, 0.985, 0.365, 0.045, 0.019);
    f.col(pewter);
    for (const x of [0.428, 0.455]) face(f, x, 0.983, 0.365, 0.016, 0.02);
  } else {
    const x = corner ? 0.29 : 0.27,
      z = corner ? -0.017 : 0.103,
      y = corner ? 0.778 : 0.782;
    keyboard(f, corner ? -0.19 : -0.21, corner ? 0.772 : 0.776, corner ? -0.03 : 0.08, 0.36, 0.11, 14);
    f.col('#5b6a7a');
    print(f, x - 0.002, y, z, 0.004, 0.033);
    f.col('#9ba6ad');
    print(f, x - 0.005, y + 0.001, z + 0.011, 0.01, 0.017);
    if (type === 'cubicle') {
      for (const a of [-0.682, -0.586]) {
        f.col(paper);
        face(f, a, 1.185, -0.198, 0.032, 0.061);
        f.col(ink);
        face(f, a + 0.006, 1.201, -0.196, 0.02, 0.006);
      }
      f.col('#f3ca58');
      face(f, 0.45, 1.13, -0.397, 0.126, 0.117);
      f.col('#8fbcae');
      face(f, 0.602, 1.17, -0.397, 0.109, 0.112);
    } else if (corner) {
      f.col(ink);
      print(f, 0.54, 0.776, 0.449, 0.019, 0.2);
      f.col('#dbe4df');
      print(f, 0.611, 0.776, 0.496, 0.108, 0.054);
    } else {
      report(f, 0.452, 0.776, 0.035);
      f.col('#455264');
      print(f, 0.598, 0.777, -0.012, 0.012, 0.273);
    }
  }
  if (!standing) {
    // Rear chair yoke, facing the approach aisle.
    const back = corner ? 0.935 : 0.915;
    f.col('#454e5b');
    face(f, -0.052, 0.548, back + 0.001, 0.104, 0.346);
    f.col('#77838e');
    face(f, -0.168, 0.59, back + 0.002, 0.336, 0.029);
    f.col(ink);
    face(f, -0.036, 0.833, back + 0.003, 0.072, 0.021);
  }
  // Attach the display to the upright with a pivot block and a rear heat vent.
  f.push(0, standing ? 0.29 : 0, corner ? -0.26 : -0.16);
  f.col('#525d6c').box(-0.052, 1.025, -0.112, 0.052, 1.127, -0.068, 'f');
  f.col(ink);
  for (let i = 0; i < 6; i++) {
    const x = -0.164 + i * 0.056;
    f.quad(
      [
        [x, 1.234, -0.072],
        [x + 0.047, 1.234, -0.072],
        [x + 0.047, 1.248, -0.072],
        [x, 1.248, -0.072],
      ],
      [0, 0, -1],
    );
  }
  f.pop();
}
export function receptionUse(f, art = false) {
  for (const [i, slot] of f.useSlots.entries()) {
    const pad = f.usedPads[i];
    if (slot.use === 'staff') {
      keyPresses(f, slot.x - 0.156, art ? 0.773 : 0.779, art ? -0.542 : -0.412, 0.032, 0.026, pad);
      continue;
    }
    if (art) f.push(slot.x + 0.8, -0.11, 0.046);
    f.motion('visitorPass', [0, 0, 0], () => {
      f.col(paper).box(-0.89, 1.192, 0.234, -0.713, 1.196, 0.337);
      f.col('#208985');
      print(f, -0.89, 1.197, 0.234, 0.177, 0.024);
      f.col(ink);
      print(f, -0.869, 1.197, 0.277, 0.038, 0.038);
      for (const y of [0.283, 0.299]) print(f, -0.817, 1.197, y, 0.079, 0.007);
    }, (m, { w, t }) => m.makeTranslation(0, 0, 0.149 * Math.min(w, t / 0.86)), pad);
    if (art) f.pop();
  }
}

export function addWorkplace(models, extend) {
  models({
    printer: copier,
    filing,
    bookshelf: library,
    phone_booth: phone,
    server_rack: server,
    tv_wall: wallDisplay,
    whiteboard,
  });
  for (const type of ['desk', 'desk_l', 'cubicle', 'standing_desk', 'desk_exec', 'meeting_table']) {
    extend(type, (f) => {
      if (type === 'desk_exec') {
        // Leather channel back and headrest, with the front of the seat unchanged.
        f.col('#513128').box(-0.218, 1.007, 0.917, 0.218, 1.153, 0.956);
        f.col('#241b19');
        for (const y of [0.654, 0.771, 0.888, 1.005]) face(f, -0.218, y, 0.998, 0.436, 0.006);
        f.box(-0.121, 0.446, 0.897, 0.121, 0.577, 0.983);
        for (const s of [-1, 1]) {
          f.col('#5d3a2a').box(s * 0.27 - 0.039, 0.66, 0.569, s * 0.27 + 0.039, 0.688, 0.939, 'b');
          f.col('#c9a45a');
          face(f, 0.202 * s - 0.004, 0.602, 0.999, 0.008, 0.47);
        }
        f.col('#202a36');
        for (let i = 0; i < 5; i++) {
          const a = (i * 2 * Math.PI) / 5 + 0.3;
          f.sph(-0.292 * Math.sin(a), 0.025, 0.7 - 0.292 * Math.cos(a), 0.024, 0.025, 0.024, 6, 4);
        }
        mobilePC(f, 0, 0.77, 0, 0);
        report(f, 0.44, 0.786, -0.165);
        f.col('#604b3a');
        for (const x of [-0.98, 0.62]) for (const y of [0.051, 0.276, 0.525]) face(f, x, y, 0.382, 0.36, 0.009);
      } else if (type === 'meeting_table') {
        mobilePC(f, -0.9, 0.76, 0.3, Math.PI);
        mobilePC(f, 0.9, 0.76, -0.3, 0);
        report(f, 0.341, 0.766, -0.41);
        f.col(cyan, 0, 1);
        print(f, -0.02, 0.791, -0.006, 0.04, 0.012);
        if (f.useSlot) {
          // The conference puck listens while one or more seats are in use.
          f.motion('conference', [0, 0, 0], () => {
            f.col('#8ffff7', 0, 2);
            print(f, -0.061, 0.793, -0.012, 0.122, 0.024);
          }, (m, { u }) => m.makeScale(0.38 + 0.62 * Math.sin(10 * u) ** 2, 1, 1));
        }
      } else station(f, type);
    });
  }
}
