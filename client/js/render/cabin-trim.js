// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Each station is [distance, half-width, half-depth, corner radius,
// centre offset]. Sweep along Y for padding, or Z for the instrument hood.
// Tangents incorporate the taper and rake between adjacent stations.
import { sides } from './airframe.js';
import { finish, leather, cloth, aluminium, walnut, rubber, quilt, mesh } from './cockpit-material.js';

export const graphite = '#30363d',
  black = '#141a20',
  silver = '#acb6bb',
  espresso = '#633925';
export function loft(f, rows, alongZ = false, segments = 3) {
  function vertex(x, t, u, nx, ny, nz) {
    return alongZ ? f.vert(x, u, t, nx, nz, ny) : f.vert(x, t, u, nx, ny, nz);
  }
  const count = 4 * (segments + 1);
  let prev;
  for (let j = 0; j < rows.length; j++) {
    const [t, w, d, r, c = 0] = rows[j],
      a = rows[Math.max(0, j - 1)],
      b = rows[Math.min(rows.length - 1, j + 1)];
    const row = [],
      cap = [],
      end = j === 0 ? -1 : j === rows.length - 1 ? 1 : 0;
    for (let k = 0; k < 4; k++) {
      const sx = k === 1 || k === 2 ? -1 : 1,
        sz = k >= 2 ? -1 : 1;
      for (let i = 0; i <= segments; i++) {
        const theta = ((k + i / segments) * Math.PI) / 2,
          nx = Math.cos(theta),
          nz = Math.sin(theta);
        const x = (w - r) * sx + r * nx,
          z = (d - r) * sz + r * nz + c;
        const dx = (b[1] - a[1]) * sx + (b[3] - a[3]) * (nx - sx);
        const dz = (b[2] - a[2]) * sz + (b[3] - a[3]) * (nz - sz) + (b[4] || 0) - (a[4] || 0);
        const slope = -(nx * dx + nz * dz) / (b[0] - a[0]);
        row.push(vertex(x, t, z, nx, slope, nz));
        if (end) cap.push(vertex(x, t, z, 0, end, 0));
      }
    }
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;
      if (prev) {
        f.tri(prev[i], prev[next], row[i]);
        f.tri(prev[next], row[next], row[i]);
      }
      if (end && i > 0 && next) f.tri(cap[0], cap[i], cap[next]);
    }
    prev = row;
  }
}
export function pad(f, x, y, z, w, h, d, r, alongZ = false) {
  const a = alongZ ? d : h,
    b = alongZ ? h : d;
  const edge = Math.min(r, w, b),
    lip = Math.min(edge * 0.68, a * 0.68);
  f.push(x, y, z);
  loft(
    f,
    [
      [-a, w - lip, b - lip, edge - lip],
      [-a + lip, w, b, edge],
      [a - lip, w, b, edge],
      [a, w - lip, b - lip, edge - lip],
    ],
    alongZ,
    2
  );
  f.pop();
}
function chair(f, type, p, trim, passenger) {
  const jet = type === 'jet',
    prop = type === 'prop';
  const outer = jet ? '#845237' : prop ? '#343a3e' : '#252c33',
    inner = jet ? '#c99468' : prop ? '#696b66' : '#505d66';
  const insert = jet ? quilt : prop ? cloth : mesh;
  f.push(p.x, p.y, p.z);
  // Twin rails and a recessed pedestal with a height adjuster.
  finish(f, black, rubber);
  const floor = p.floor - p.y;
  loft(f, [
    [floor, 0.153, 0.176, 0.052],
    [floor + 0.041, 0.153, 0.176, 0.046],
    [-0.166, 0.109, 0.146, 0.04],
    [-0.104, 0.211, 0.183, 0.049],
  ]);
  for (const s of sides) {
    finish(f, silver, aluminium).rod([s * 0.134, -0.113, -0.167], [s * 0.134, -0.113, 0.19], 0.014, 8);
  }
  finish(f, outer);
  loft(f, [
    [-0.123, 0.195, 0.171, 0.075],
    [-0.096, 0.236, 0.216, 0.079],
    [-0.039, 0.246, 0.221, 0.07],
    [-0.013, 0.227, 0.207, 0.058],
  ]);
  finish(f, inner, insert);
  loft(f, [
    [-0.023, 0.188, 0.182, 0.054, 0.018],
    [-0.004, 0.178, 0.187, 0.067, 0.022],
    [0.003, 0.16, 0.167, 0.06, 0.024],
  ]);
  // Upholstered shoulders tilt aft and narrow toward the head restraint.
  finish(f, outer);
  loft(f, [
    [-0.045, 0.197, 0.067, 0.048, -0.16],
    [0.053, 0.239, 0.079, 0.061, -0.164],
    [0.268, 0.244, 0.065, 0.059, -0.209],
    [0.431, 0.239, 0.057, 0.053, -0.237],
    [0.506, 0.212, 0.056, 0.051, -0.246],
    [0.539, 0.152, 0.042, 0.04, -0.249],
  ]);
  finish(f, inner, insert);
  loft(f, [
    [0.009, 0.158, 0.032, 0.022, -0.082],
    [0.101, 0.169, 0.039, 0.032, -0.099],
    [0.275, 0.16, 0.04, 0.031, -0.151],
    [0.41, 0.158, 0.037, 0.029, -0.188],
    [0.46, 0.143, 0.031, 0.027, -0.194],
    [0.482, 0.122, 0.021, 0.019, -0.197],
  ]);
  for (const s of sides) {
    f.push(s * 0.203, 0, 0);
    finish(f, outer);
    loft(f, [
      [-0.033, 0.049, 0.15, 0.038, 0.003],
      [0.004, 0.058, 0.18, 0.046, 0.013],
      [0.051, 0.047, 0.136, 0.041, -0.009],
      [0.063, 0.03, 0.096, 0.028, -0.012],
    ]);
    loft(f, [
      [0.009, 0.042, 0.081, 0.04, -0.057],
      [0.078, 0.062, 0.108, 0.056, -0.07],
      [0.253, 0.06, 0.093, 0.057, -0.112],
      [0.41, 0.052, 0.084, 0.047, -0.162],
      [0.474, 0.038, 0.066, 0.035, -0.186],
      [0.495, 0.022, 0.038, 0.02, -0.199],
    ]);
    // Contrast welt follows the same contour as the molded bolsters.
    finish(f, jet ? '#e8c18e' : trim);
    const path = [
      [0.005, 0.063, 0.028],
      [0.005, 0.08, 0.039],
      [0.005, 0.25, -0.017],
      [0.005, 0.405, -0.075],
      [0.002, 0.468, -0.114],
    ];
    for (let i = 1; i < path.length; i++) f.rod(path[i - 1], path[i], 0.0037, 5);
    f.pop();
    finish(f, silver, aluminium).rod([s * 0.073, 0.523, -0.244], [s * 0.073, 0.606, -0.244], 0.0115, 8);
    if (jet && passenger) {
      finish(f, espresso, walnut).rod([s * 0.244, 0.191, -0.168], [s * 0.244, 0.191, 0.124], 0.025, 8);
      pad(finish(f, outer), s * 0.244, 0.219, -0.034, 0.032, 0.028, 0.155, 0.029);
    }
  }
  finish(f, outer);
  loft(f, [
    [0.563, 0.107, 0.045, 0.041, -0.231],
    [0.579, 0.147, 0.071, 0.061, -0.228],
    [0.674, 0.161, 0.083, 0.071, -0.235],
    [0.72, 0.14, 0.074, 0.063, -0.247],
    [0.739, 0.099, 0.046, 0.039, -0.25],
  ]);
  finish(f, inner, jet ? leather : cloth);
  loft(f, [
    [0.589, 0.106, 0.027, 0.021, -0.164],
    [0.616, 0.13, 0.034, 0.029, -0.172],
    [0.678, 0.126, 0.036, 0.03, -0.185],
    [0.703, 0.09, 0.026, 0.022, -0.192],
  ]);
  // Slotted lap buckle and belt webbing beside the seat cushion.
  const side = p.x > 0 ? -1 : 1;
  finish(f, black, cloth).rod([side * 0.225, -0.097, -0.059], [side * 0.268, 0.042, -0.031], 0.014);
  pad(finish(f, black), side * 0.269, 0.05, -0.03, 0.018, 0.035, 0.028, 0.012);
  pad(finish(f, '#c53a24'), side * 0.269, 0.083, -0.03, 0.014, 0.004, 0.018, 0.004);
  f.pop();
}

export function upholstery(f, type, D, seats) {
  const prop = type === 'prop',
    jet = type === 'jet',
    { floor, trim, z } = D;
  if (prop) {
    for (const s of sides) {
      pad(finish(f, graphite, rubber), s * 0.347, -0.233, 0.868, 0.06, 0.126, 0.201, 0.042);
      finish(f, silver, aluminium).rod([s * 0.289, -0.169, 0.809], [s * 0.289, -0.169, 0.936], 0.009);
    }
  }
  const reach = prop ? 0.348 : jet ? 0.566 : 0.643,
    back = prop ? -0.882 : jet ? -0.43 : -0.61;
  finish(f, jet ? '#514845' : '#303338', cloth).box(-reach, floor - 0.014, back, reach, floor, z - 0.05);
  f.push(0, 0, back);
  finish(f, jet ? '#635247' : graphite, leather);
  loft(f, [
    [floor, 0.48 * reach, 0.033, 0.025],
    [floor + 0.162, reach, 0.033, 0.025],
    [0.304, reach, 0.034, 0.029],
    [0.72, reach * 0.72, 0.03, 0.024],
    [0.86, reach * 0.47, 0.024, 0.022],
  ]);
  f.pop();
  if (jet) {
    // Crown trim hides the external beacon base in a rearward glance.
    pad(finish(f, '#b9aa94'), 0, 0.893, 1.199, 0.309, 0.045, 1.712, 0.046);
    pad(finish(f, '#514a41'), 0, 0.842, 1.199, 0.168, 0.013, 1.686, 0.012);
    for (const s of sides) {
      pad(finish(f, '#ffe3b3', leather, 2), s * 0.187, 0.845, 1.199, 0.012, 0.009, 1.692, 0.009);
      // Upholstered knee panel spans from the carpet edge to the
      // window rail. The wood sits on it, not on the outside paint.
      for (const z of [0.194, 1.549, 2.814]) {
        finish(f, '#885436').rod([s * 0.538, floor, z], [s * 0.785, 0.011, z], 0.029, 10);
      }
      f.push(s * 0.699, -0.043, 1.314);
      finish(f, '#806555');
      loft(f, [
        [-0.37, 0.027, 1.78, 0.023],
        [-0.243, 0.053, 1.777, 0.042],
        [0.003, 0.061, 1.779, 0.033],
      ]);
      f.pop();
      pad(finish(f, espresso, walnut), s * 0.786, 0.014, 1.314, 0.047, 0.084, 1.812, 0.041);
      pad(finish(f, '#e3bf87', aluminium), s * 0.751, 0.084, 1.314, 0.006, 0.006, 1.799, 0.005);
    }
  }
  seats.forEach((p, i) => chair(f, type, { ...p, floor }, trim, jet && i > 1));
  for (const s of sides) {
    const cx = s * (prop ? 0.39 : jet ? 0.692 : 0.777),
      cy = prop ? -0.014 : jet ? -0.107 : -0.21;
    const length = prop ? 0.46 : jet ? 0.428 : 0.414,
      mid = prop ? 0.28 : jet ? 3.565 : 1.18;
    // Armrest bracket runs down to the inboard edge of the floor rail.
    f.push(0, 0, mid);
    const foot = prop ? 0.304 : jet ? 0.539 : 0.609;
    finish(f, graphite, rubber).rod([s * foot, floor, 0], [cx, cy - 0.025, 0], 0.026, 9);
    f.pop();
    pad(finish(f, jet ? espresso : graphite, jet ? walnut : leather), cx, cy, mid, 0.056, 0.053, length, 0.052);
    pad(finish(f, jet ? '#a06b48' : '#454d53'), cx, cy + 0.053, mid, 0.05, 0.024, length - 0.039, 0.039);
    finish(f, silver, aluminium).rod([cx, cy + 0.105, mid - 0.133], [cx, cy + 0.105, mid + 0.153], 0.011, 9);
    for (const sign of sides) f.rod([cx, cy + 0.105, mid + 0.01 + sign * 0.142], [cx, cy + 0.067, mid + 0.01 + sign * 0.142], 0.011);
  }
}
