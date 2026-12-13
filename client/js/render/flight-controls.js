// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Pilot-only fittings. All controls below are part of the same static
// cabin batch; changing flight data is drawn on the separate live panel.
import { sides } from './airframe.js';
import { loft, pad, graphite, black, silver, espresso } from './cabin-trim.js';
import { finish, aluminium, walnut, rubber, leather } from './cockpit-material.js';

function fascia(f, type, D) {
  const { z, y, width, h, trim } = D,
    jet = type === 'jet',
    prop = type === 'prop';
  const w = width / 2,
    t = h / 2;
  f.push(0, y, z);
  // The top and both shoulders pull in toward the nose, below the glass.
  // The outer corners roll under rather than continuing past the skin.
  finish(f, graphite);
  loft(
    f,
    [
      [0.011, w + 0.017, t + 0.042, 0.038, -0.023],
      [0.035, w + 0.026, t + 0.053, 0.051, -0.029],
      [0.114, w - 0.036, t + 0.058, 0.068, -0.042],
      [jet ? 0.234 : 0.207, w * (jet ? 0.56 : 0.7), t + 0.038, 0.083, -0.072],
    ],
    true,
    5
  );
  finish(f, black, rubber);
  loft(
    f,
    [
      [0, w + 0.008, t + 0.009, 0.014],
      [0.006, w + 0.014, t + 0.014, 0.021],
      [0.021, w + 0.017, t + 0.016, 0.026],
    ],
    true
  );
  // Padded anti-glare eyebrow and recessed rolled-metal edging.
  if (prop) {
    finish(f, graphite, rubber);
    loft(
      f,
      [
        [0.042, 0.339, 0.079, 0.078, t - 0.052],
        [0.174, 0.31, 0.081, 0.078, t - 0.034],
        [0.273, 0.243, 0.081, 0.071, t - 0.035],
        [0.347, 0.174, 0.071, 0.065, t - 0.051],
      ],
      true,
      5
    );
  }
  const brim = w + (jet ? 0.013 : 0.033);
  finish(f, '#242932');
  loft(
    f,
    [
      [-0.033, brim - 0.034, 0.01, 0.009, t + 0.033],
      [-0.021, brim, 0.022, 0.019, t + 0.035],
      [0.011, brim + 0.004, 0.025, 0.021, t + 0.034],
      [0.099, brim - 0.09, 0.018, 0.017, t + 0.029],
      [jet ? 0.23 : 0.181, brim * (jet ? 0.47 : 0.66), 0.014, 0.012, t - (jet ? 0.028 : 0.003)],
    ],
    true,
    5
  );
  finish(f, jet ? '#d8ae76' : trim, aluminium).rod([-brim + 0.033, t + 0.023, -0.033], [brim - 0.033, t + 0.023, -0.033], 0.0026, 7);
  for (const s of sides) {
    const x = s * (w - 0.031);
    // Detented dimmer and paired switch bank below each display.
    const sy = -t - 0.031;
    finish(f, black, rubber).rod([x, sy, 0.022], [x, sy, -0.015], 0.023, 16);
    finish(f, silver, aluminium).rod([x, sy, -0.015], [x, sy, -0.019], 0.018, 16);
    finish(f, graphite).rod([x, sy, -0.019], [x, sy, -0.033], 0.016, 16);
    finish(f, '#e6ebec').rod([x, sy + 0.006, -0.033], [x + 0.005, sy + 0.014, -0.033], 0.0017);
    for (let j = 0; j < (prop ? 4 : 7); j++) {
      const a = s * (0.091 + j * (prop ? 0.057 : 0.058)),
        hot = j === 1;
      pad(finish(f, black, rubber), a, sy, 0.004, 0.021, 0.018, 0.014, 0.005, true);
      pad(finish(f, hot ? trim : '#49515c'), a, sy, -0.014, 0.016, 0.012, 0.009, 0.004, true);
      finish(f, hot ? '#fff4c7' : '#a5e9f2', leather, hot ? 2 : 0).rod(
        [a - 0.009, sy + 0.006, -0.023],
        [a + 0.009, sy + 0.006, -0.023],
        0.0016
      );
    }
  }
  f.pop();
}

function quadrant(f, type, D) {
  const prop = type === 'prop',
    jet = type === 'jet',
    x = prop ? 0.337 : 0,
    { floor, z, y, h, trim } = D,
    base = y - h / 2 - 0.061,
    w = prop ? 0.066 : 0.119;
  f.push(x, base, z - 0.221);
  finish(f, graphite);
  loft(f, [
    [floor - base, w * 0.75, 0.164, 0.047],
    [floor - base + 0.053, w * 0.79, 0.182, 0.049],
    [-0.128, w - 0.005, 0.217, 0.043],
    [-0.026, w, 0.223, 0.046],
    [-0.008, w - 0.013, 0.21, 0.036],
  ]);
  pad(finish(f, jet ? espresso : '#484f55', jet ? walnut : rubber), 0, -0.01, 0, w - 0.007, 0.014, 0.21, 0.024);
  for (const s of sides) {
    const a = 0.032 * s;
    pad(finish(f, black, rubber), a, 0.005, 0, 0.016, 0.005, 0.117, 0.016);
    finish(f, silver, aluminium).rod([a, 0.006, -0.045], [a, 0.114, -0.009], 0.008, 9);
    finish(f, black, rubber).rod([a - 0.029, 0.116, -0.009], [a + 0.029, 0.116, -0.009], 0.024, 14);
    finish(f, jet ? silver : s < 0 ? trim : '#ccd7de', aluminium).rod(
      [a - 0.026, 0.116, -0.009],
      [a - 0.018, 0.116, -0.009],
      0.0246,
      14
    );
    if (!prop) {
      for (let i = 0; i <= 7; i++) {
        const d = i % 3 === 0 ? 0.012 : 0.005;
        finish(f, '#cec9ae').boxC(s * 0.066, 0.005, i * 0.025 - 0.086, d, 0.001, 0.0016);
      }
      for (let i = 0; i < 3; i++) {
        const l = i * 0.041 + 0.117;
        finish(f, black).cyl(s * 0.06, l, 0.017, 0.001, 0.021, 12);
        finish(f, silver, aluminium).cyl(s * 0.06, l, 0.013, 0.021, 0.024, 12);
      }
    }
  }
  pad(finish(f, jet ? '#915c42' : '#232930'), 0, 0.014, -0.173, w - 0.011, 0.028, 0.053, 0.031);
  f.pop();
}
function yoke(f, x, z) {
  finish(f, silver, aluminium).rod([x, -0.292, z + 0.071], [x, -0.229, z - 0.145], 0.028, 12);
  finish(f, black, rubber).rod([x, -0.243, z - 0.102], [x, -0.229, z - 0.143], 0.039, 14);
  f.push(x, -0.235, z - 0.145);
  pad(finish(f, graphite), 0, 0, 0, 0.068, 0.045, 0.041, 0.029, true);
  pad(finish(f, silver, aluminium), 0, 0, -0.042, 0.032, 0.015, 0.003, 0.009, true);
  for (const s of sides) {
    const path = [
      [0, 0, 0],
      [s * 0.103, 0.024, 0],
      [s * 0.148, 0.051, 0],
      [s * 0.157, 0.073, 0],
      [s * 0.145, 0.153, -0.012],
    ];
    for (let i = 1; i < path.length; i++) {
      finish(f, i === 1 ? '#7c8995' : black, i === 1 ? aluminium : rubber).rod(path[i - 1], path[i], 0.021, 10);
      if (i > 1) f.sph(...path[i - 1], 0.021, 0.021, 0.021, 8, 4);
    }
    pad(finish(f, black, rubber), s * 0.143, 0.154, -0.013, 0.029, 0.023, 0.024, 0.019, true);
    finish(f, s < 0 ? '#c93122' : silver).rod([s * 0.14, 0.154, -0.034], [s * 0.14, 0.154, -0.04], 0.009, 10);
  }
  f.pop();
}
export function controls(f, type, D) {
  const { z, y, h, floor, trim } = D,
    prop = type === 'prop',
    jet = type === 'jet';
  // Recessed footwell and yoke mounts. Leave the helicopter chin
  // windows clear outboard of the pedals.
  const apron = prop ? 0.362 : jet ? 0.576 : 0.533;
  const bottom = y - h / 2 - 0.033;
  f.push(0, 0, z + 0.045);
  finish(f, graphite, rubber);
  loft(f, [
    [floor, apron * 0.87, 0.034, 0.024],
    [floor + 0.091, apron * 0.94, 0.037, 0.028],
    [bottom - 0.006, apron, 0.038, 0.032],
    [bottom + 0.022, apron, 0.037, 0.029],
  ]);
  f.pop();
  fascia(f, type, D);
  quadrant(f, type, D);
  for (const seatX of prop ? [0] : jet ? [-0.35, 0.35] : [-0.4, 0.4]) {
    const pedalFloor = jet ? floor - 0.042 : floor;
    for (const s of sides) {
      const x = seatX + s * 0.104;
      finish(f, silver, aluminium).rod([x, floor, z - 0.027], [x, pedalFloor + 0.131, z - 0.125], 0.013);
      pad(finish(f, black, rubber), x, pedalFloor + 0.138, z - 0.125, 0.069, 0.062, 0.016, 0.015, true);
      for (const u of [-0.032, 0, 0.032])
        finish(f, '#606c77', aluminium).rod(
          [x - 0.054, pedalFloor + 0.139 + u, z - 0.141],
          [x + 0.054, pedalFloor + 0.139 + u, z - 0.141],
          0.004
        );
    }
    if (jet) yoke(f, seatX, z);
    else {
      const base = y - h / 2 - 0.061;
      finish(f, silver, aluminium).rod([seatX, floor, z - 0.341], [seatX, base + 0.012, z - 0.235], 0.018, 10);
      finish(f, black, rubber).rod([seatX, base, z - 0.235], [seatX, base + 0.127, z - 0.248], 0.024, 12);
      for (let i = 0; i < 3; i++) f.sph(seatX, base + 0.026 + i * 0.026, z - 0.245, 0.027, 0.022, 0.026, 9, 5);
      pad(finish(f, graphite), seatX, base + 0.129, z - 0.25, 0.035, 0.032, 0.034, 0.023, true);
      finish(f, trim).rod([seatX, base + 0.137, z - 0.28], [seatX, base + 0.137, z - 0.289], 0.014, 12);
    }
  }
  if (prop) {
    for (const s of sides) finish(f, graphite, rubber).rod([s * 0.396, 0.001, 1.022], [s * 0.353, 0.807, 0.9], 0.017, 12);
    finish(f, black, rubber).rod([-0.353, 0.807, 0.9], [0.353, 0.807, 0.9], 0.018, 12);
  }
  if (type === 'heli') {
    for (const s of sides) finish(f, graphite, rubber).rod([s * 0.772, -0.217, 1.37], [s * 0.873, -0.217, 1.37], 0.021, 10);
    pad(finish(f, black), 0, 0.885, 1.034, 0.116, 0.055, 0.076, 0.042);
    pad(finish(f, graphite), 0, 0.829, 1.118, 0.171, 0.047, 0.317, 0.059);
    for (let i = -2; i <= 2; i++) {
      const x = i * 0.054;
      pad(finish(f, black), x, 0.784, 1.395, 0.021, 0.009, 0.053, 0.012);
      finish(f, i === 2 ? trim : silver, aluminium).rod([x, 0.783, 1.395], [x, 0.755, 1.422], 0.008);
    }
  }
}
