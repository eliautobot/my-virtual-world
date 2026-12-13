// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { ShallowWaterCore, createShallowWater } from '../client/js/render/shallow-water-core.js';

const open = { west: 'outflow', east: 'outflow', south: 'outflow', north: 'outflow' };
const maximum = values => values.reduce((a, b) => Math.max(a, b), -Infinity);
const minimum = values => values.reduce((a, b) => Math.min(a, b), Infinity);
const relative = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
function initialize(core, cell) {
  for (let y = 0; y < core.ny; y++) for (let x = 0; x < core.nx; x++) core.set(y * core.nx + x, cell(x, y));
  return core;
}
function advance(core, duration, options) {
  const target = core.time + duration;
  let calls = 0;
  while (core.time < target - 1e-12) {
    const advanced = core.step(Math.min(0.1, target - core.time), options);
    assert.ok(advanced > 0, 'step must actually advance');
    assert.ok(++calls < 50000, 'CFL must not collapse indefinitely');
  }
}
function finiteState(core) {
  for (const key of ['h', 'hu', 'hv', 'u', 'v', 'eta']) assert.ok(core[key].every(Number.isFinite), `${key} is finite`);
  assert.ok(minimum(core.h) >= 0, 'water depth is nonnegative');
}
function energy(core) {
  let e = 0;
  for (let i = 0; i < core.count; i++) {
    const h = core.h[i];
    e += 0.5 * h * (core.u[i] ** 2 + core.v[i] ** 2) + core.gravity * (0.5 * h * h + h * core.bed[i]);
  }
  return e * core.dx * core.dy;
}

test('clear SI API, stable arrays, validation, and no legacy depth/velocity caps', () => {
  const s = createShallowWater({ nx: 6, ny: 4, dx: 2, dy: 3, manning: 0, boundaries: open });
  initialize(s, () => ({ bed: 120, h: 20, u: 12, v: -8 }));
  const refs = Object.fromEntries(['h', 'hu', 'hv', 'u', 'v', 'eta', 'bed'].map(key => [key, s[key]]));
  assert.equal(s.volume(), 6 * 4 * 2 * 3 * 20);
  assert.equal(s.step(0.01), 0.01);
  for (const [key, ref] of Object.entries(refs)) assert.equal(s[key], ref);
  assert.ok(s.h.every(h => Math.abs(h - 20) < 1e-12));
  assert.ok(s.u.every(u => Math.abs(u - 12) < 1e-12));
  assert.ok(s.v.every(v => Math.abs(v + 8) < 1e-12));
  assert.ok(s.eta.every(eta => Math.abs(eta - 140) < 1e-12));
  s.hu[7] = 4; s.hv[7] = -6; s.sync();
  assert.equal(s.u[7], 0.2); assert.equal(s.v[7], -0.3);
  assert.throws(() => new ShallowWaterCore({ cfl: 0.6 }), /cfl/);
  assert.throws(() => new ShallowWaterCore({ cell: 0 }), /positive/);
  assert.throws(() => new ShallowWaterCore({ nx: 2.5 }), /integer/);
  assert.throws(() => s.set(0, { h: -1 }), /nonnegative/);
  assert.throws(() => s.set(0, { bed: NaN }), /finite/);
  assert.throws(() => s.step(-1), /nonnegative/);
  assert.throws(() => s.setBoundary('west', { type: 'reservoir' }), /reservoir needs/);
  assert.throws(() => s.setBoundary('elsewhere', 'wall'), /unknown/);
  s.h[1] = NaN;
  assert.throws(() => s.step(0.01), /invalid shallow-water state/);
});

test('lake at rest is well-balanced over discontinuous irregular bed, dry banks and rocks', t => {
  const level = 103.25;
  const s = initialize(new ShallowWaterCore({ nx: 36, ny: 28, dx: 0.8, dy: 1.2 }), (x, y) => ({
    bed: 101.5 + 0.7 * Math.sin(x * 0.63) * Math.cos(y * 0.41) + (x > 24 ? 1.4 : 0) + (y < 3 ? 1 : 0),
    eta: level, solid: x === 16 && y > 6 && y < 20,
  }));
  const initial = s.h.slice(), mass = s.volume();
  advance(s, 12);
  const heightError = maximum(s.h.map((h, i) => Math.abs(h - initial[i])));
  const speed = maximum(s.u.map((u, i) => Math.hypot(u, s.v[i])));
  t.diagnostic(`lake max depth drift=${heightError}, max speed=${speed}, relative volume drift=${relative(s.volume(), mass)}`);
  assert.ok(heightError < 2e-12);
  assert.ok(speed < 2e-11);
  assert.ok(relative(s.volume(), mass) < 1e-13);
  assert.equal(s.boundaryVolume, 0);
  assert.equal(s.roundoffVolume, 0);
});

test('closed basin conserves mass with nonlinear moving water and dissipates energy', t => {
  const s = initialize(new ShallowWaterCore({ nx: 36, ny: 28, cell: 0.6 }), (x, y) => ({
    bed: 0.3 * Math.sin(x * 0.25) * Math.cos(y * 0.27),
    h: 0.15 + 1.2 * Math.exp(-((x - 10) ** 2 + (y - 11) ** 2) / 42),
    u: 1.2 * Math.sin(y * 0.27), v: 0.8 * Math.cos(x * 0.35),
  }));
  const mass = s.volume(), initialEnergy = energy(s);
  advance(s, 18);
  finiteState(s);
  t.diagnostic(`closed volume drift=${relative(s.volume(), mass)}, energy ratio=${energy(s) / initialEnergy}`);
  assert.ok(relative(s.volume(), mass) < 2e-12);
  assert.ok(energy(s) < initialEnergy);
  assert.equal(s.boundaryVolume, 0);
  assert.equal(s.roundoffVolume, 0);
});

test('dry domain stays dry, and sub-tolerance water is not deleted', () => {
  const s = initialize(new ShallowWaterCore({ n: 8 }), (x, y) => ({ bed: x + y }));
  assert.equal(s.step(10), 10);
  assert.equal(s.volume(), 0);
  assert.ok(s.h.every(h => h === 0));
  initialize(s, () => ({ bed: 0, h: 1e-10 }));
  const mass = s.volume();
  s.step(1);
  assert.equal(s.volume(), mass);
  finiteState(s);
});

test('shared interior flux conserves both momentum components on a flat bed with balanced exterior pressure', () => {
  const s = initialize(new ShallowWaterCore({ n: 20, cell: 0.7, manning: 0 }), (x, y) => {
    const active = x > 4 && x < 15 && y > 4 && y < 15;
    return { bed: 0, h: active ? 1 + 0.3 * Math.sin(x * 0.4) : 1, u: active ? 0.7 + 0.2 * Math.sin(y) : 0, v: active ? -0.4 + 0.1 * Math.cos(x) : 0 };
  });
  const sum = a => a.reduce((total, q) => total + q, 0);
  const qx = sum(s.hu), qy = sum(s.hv), mass = s.volume();
  s.step(0.005); // perturbation has not reached walls; opposing wall pressures match
  assert.ok(Math.abs(sum(s.hu) - qx) < 1e-12);
  assert.ok(Math.abs(sum(s.hv) - qy) < 1e-12);
  assert.ok(relative(s.volume(), mass) < 1e-13);
});

test('wet/dry flood advances onto real sloping dry land without water creation', t => {
  const s = initialize(new ShallowWaterCore({ nx: 100, ny: 8, dx: 0.2, dy: 1, manning: 0.025 }), x => ({
    bed: x > 35 ? (x - 35) * 0.007 : 0, h: x < 35 ? 1.2 : 0,
  }));
  const mass = s.volume();
  advance(s, 4);
  finiteState(s);
  const flooded = s.h.filter(h => h > 1e-4).length;
  t.diagnostic(`wet cells 280 -> ${flooded}, volume drift=${relative(s.volume(), mass)}`);
  assert.ok(flooded > 500);
  assert.ok(relative(s.volume(), mass) < 2e-12);
  assert.equal(s.roundoffVolume, 0);
});

test('dry-bed dam break approaches the Ritter rarefaction, front and velocity', t => {
  const nx = 400, dx = 0.1, gate = nx * dx / 2, duration = 2, g = 9.81, c = Math.sqrt(g);
  const s = initialize(new ShallowWaterCore({ nx, ny: 2, dx, dy: 10, manning: 0 }), x => ({ h: x < nx / 2 ? 1 : 0 }));
  const mass = s.volume();
  advance(s, duration);
  const frontDepth = 0.01, exactFront = duration * (2 * c - 3 * Math.sqrt(g * frontDepth));
  let l1 = 0, front = 0;
  for (let x = 0; x < nx; x++) {
    const position = (x + 0.5) * dx - gate, xi = position / duration;
    const exact = xi <= -c ? 1 : xi >= 2 * c ? 0 : (2 * c - xi) ** 2 / (9 * g);
    l1 += Math.abs(s.h[x] - exact) * dx;
    if (s.h[x] > frontDepth) front = position;
  }
  const mid = nx / 2;
  t.diagnostic(`Ritter mean L1=${l1 / (nx * dx)}, 1cm front=${front} vs ${exactFront}, gate h=${s.h[mid]}, u=${s.u[mid]}`);
  assert.ok(l1 / (nx * dx) < 0.015);
  assert.ok(Math.abs(front - exactFront) < 1.3, 'compare the same nonzero depth contour, not a threshold to the vacuum front');
  assert.ok(Math.abs(s.h[mid] - 4 / 9) < 0.035);
  assert.ok(Math.abs(s.u[mid] - 2 * c / 3) < 0.12);
  assert.ok(relative(s.volume(), mass) < 2e-12);

  // First-order HLL is diffusive near the vacuum edge. Test actual refinement
  // convergence rather than claiming an exactly resolved front on a 0.1m grid.
  const refined = initialize(new ShallowWaterCore({ nx: nx * 2, ny: 1, dx: dx / 2, dy: 10, manning: 0 }), x => ({ h: x < nx ? 1 : 0 }));
  advance(refined, duration);
  let refinedL1 = 0, refinedFront = 0;
  for (let x = 0; x < refined.nx; x++) {
    const position = (x + 0.5) * refined.dx - gate, xi = position / duration;
    const exact = xi <= -c ? 1 : xi >= 2 * c ? 0 : (2 * c - xi) ** 2 / (9 * g);
    refinedL1 += Math.abs(refined.h[x] - exact) * refined.dx;
    if (refined.h[x] > frontDepth) refinedFront = position;
  }
  t.diagnostic(`Ritter refined mean L1=${refinedL1 / (nx * dx)}, 1cm front=${refinedFront}`);
  assert.ok(refinedL1 < l1 * 0.7, 'halving cell size reduces L1 error');
  assert.ok(Math.abs(refinedFront - exactFront) < Math.abs(front - exactFront));
});

test('a real downward bed/free-surface slope accelerates water without prescribed interior velocity', t => {
  const slope = 0.01, duration = 1;
  const s = initialize(new ShallowWaterCore({ nx: 80, ny: 6, cell: 1, manning: 0, boundaries: open }), x => ({
    bed: 12 - slope * (x + 0.5), h: 1,
  }));
  advance(s, duration);
  const i = 3 * s.nx + 40, exact = s.gravity * slope * duration;
  t.diagnostic(`downslope u=${s.u[i]}, g*S*t=${exact}`);
  assert.ok(s.u[i] > 0);
  assert.ok(Math.abs(s.u[i] - exact) / exact < 0.015);
  assert.ok(Math.abs(s.v[i]) < 1e-12);
});

test('Manning friction matches the constant-depth analytic decay and damps rough banks more', t => {
  const h = 1.5, u = 1.2, v = 0.4, n = 0.08, duration = 2;
  const s = initialize(new ShallowWaterCore({ nx: 3, ny: 3, cell: 2, manning: n, boundaries: open }), () => ({ h, u, v }));
  advance(s, duration);
  const damping = 1 / (1 + duration * 9.81 * n * n * Math.hypot(u, v) / h ** (4 / 3));
  assert.ok(Math.abs(s.u[4] - u * damping) < 2e-12);
  assert.ok(Math.abs(s.v[4] - v * damping) < 2e-12);
  const channel = initialize(new ShallowWaterCore({ nx: 24, ny: 24, cell: 1, boundaries: open }), (_x, y) => ({
    h: 1, u: 2, manning: y < 5 || y > 18 ? 0.12 : 0.025,
  }));
  advance(channel, 3);
  const bank = channel.u[2 * 24 + 12], middle = channel.u[12 * 24 + 12];
  t.diagnostic(`rough-bank u=${bank}, channel-middle u=${middle}`);
  assert.ok(bank < middle * 0.8);
  assert.ok(middle < 2);
});

test('emergent solid obstacle has exact no-through flux and deflects current to both sides', t => {
  const s = initialize(new ShallowWaterCore({ nx: 64, ny: 40, cell: 0.5, manning: 0.015, boundaries: {
    west: { type: 'reservoir', h: 1, u: 1 }, east: 'outflow',
  } }), (x, y) => ({ h: 1, u: 1, solid: (x - 31.5) ** 2 + (y - 19.5) ** 2 < 4.2 ** 2 }));
  const mass = s.volume();
  advance(s, 5);
  finiteState(s);
  let north = 0, south = 0;
  for (let y = 0; y < s.ny; y++) for (let x = 0; x < s.nx; x++) {
    const i = y * s.nx + x;
    if (s.solid[i]) {
      assert.equal(s.h[i], 0); assert.equal(s.hu[i], 0); assert.equal(s.hv[i], 0);
      assert.equal(s.fluxX[y * (s.nx + 1) + x], 0);
      assert.equal(s.fluxX[y * (s.nx + 1) + x + 1], 0);
      assert.equal(s.fluxY[y * s.nx + x], 0);
      assert.equal(s.fluxY[(y + 1) * s.nx + x], 0);
    }
    if (x >= 25 && x <= 35) {
      if (y > 20) north = Math.max(north, s.v[i]);
      if (y < 19) south = Math.min(south, s.v[i]);
    }
  }
  t.diagnostic(`obstacle transverse velocities: south=${south}, north=${north}`);
  assert.ok(north > 0.08); assert.ok(south < -0.08);
  assert.ok(relative(s.volume() - s.boundaryVolume, mass) < 2e-12);
});

test('open reservoirs preserve a still lake and exchange only measured boundary flux, never pinned rows', () => {
  const s = initialize(new ShallowWaterCore({ nx: 32, ny: 8, cell: 1, boundaries: {
    west: { type: 'reservoir', eta: 2 }, east: { type: 'reservoir', eta: 2 },
  } }), (x, y) => ({ bed: 0.4 * Math.sin(x * 0.4) * Math.cos(y * 0.3), eta: 2 }));
  advance(s, 2);
  assert.ok(s.eta.every(eta => Math.abs(eta - 2) < 2e-12));
  const mass = s.volume();
  s.setBoundary('west', (_i, time) => ({ type: 'reservoir', eta: 2 + 0.5 * (time >= 2) }));
  s.step(0.001);
  assert.ok(s.eta[0] > 2 && s.eta[0] < 2.1, 'boundary stage acts through Riemann flux, not overwrite');
  assert.ok(Math.abs(s.eta[16] - 2) < 2e-12);
  advance(s, 3);
  assert.ok(s.boundaryVolume > 0);
  assert.ok(relative(s.volume() - s.boundaryVolume, mass) < 2e-12);
});

test('CFL work limit reports unadvanced time and incorporates fast external reservoirs', () => {
  const s = initialize(new ShallowWaterCore({ n: 12, cell: 0.5, manning: 0, maxSubsteps: 1 }), () => ({ h: 1 }));
  s.setBoundary('west', { type: 'reservoir', h: 10, u: 20 });
  const advanced = s.step(1);
  assert.ok(advanced > 0 && advanced < 0.01);
  assert.equal(s.time, advanced);
  assert.equal(s.lastStep.remaining, 1 - advanced);
  assert.equal(s.steps, 1);
  assert.ok(advanced <= s.cfl / ((20 + Math.sqrt(98.1)) / s.dx));
  finiteState(s);
});

test('internal domain outlets drain through counted flux in all directions without pinning or turning rocks into outlets', () => {
  const directions = { west: [-1, 0], east: [1, 0], south: [0, -1], north: [0, 1] };
  for (const [side, [u, v]] of Object.entries(directions)) {
    const nx = 12, rock = 6 * nx + 6;
    const initial = (x, y) => ({
      bed: 0.2, h: 0.8, u, v,
      solid: x < 2 || x > 9 || y < 2 || y > 9 || y * nx + x === rock,
    });
    const s = initialize(new ShallowWaterCore({ n: nx, cell: 1, manning: 0, internalBoundary: (i, blocked, axis, faceSide) => {
      assert.ok(i >= 0 && i < nx * nx && blocked >= 0 && blocked < nx * nx);
      assert.equal(axis, faceSide === 'west' || faceSide === 'east' ? 0 : 1);
      return blocked !== rock && faceSide === side ? 'outflow' : undefined;
    } }), initial);
    const wall = initialize(new ShallowWaterCore({ n: nx, cell: 1, manning: 0 }), initial);
    const mass = s.volume();
    s.step(0.01); wall.step(0.01);
    const expectedLoss = 8 * 0.8 * 0.01;
    assert.ok(Math.abs(s.boundaryVolume + expectedLoss) < 1e-12, `${side}: counted loss`);
    assert.ok(Math.abs(s.volume() - mass - s.boundaryVolume) < 1e-12, `${side}: volume balance`);
    assert.ok(Math.abs(wall.volume() - mass) < 1e-12);
    assert.equal(s.h[rock], 0);
    assert.equal(s.fluxX[6 * (nx + 1) + 6], 0);
    assert.equal(s.fluxX[6 * (nx + 1) + 7], 0);
    assert.equal(s.fluxY[6 * nx + 6], 0);
    assert.equal(s.fluxY[7 * nx + 6], 0);
    const i = side === 'west' ? 5 * nx + 2 : side === 'east' ? 5 * nx + 9 : side === 'south' ? 2 * nx + 5 : 9 * nx + 5;
    const speed = Math.hypot(s.u[i], s.v[i]), reflected = Math.hypot(wall.u[i], wall.v[i]);
    assert.ok(Math.abs(speed - 1) < 1e-12, 'transmissive ghost does not reflect uniform flow');
    assert.ok(Math.abs(s.h[i] - 0.8) < 1e-12, 'no pinned replacement or accumulation at outlet');
    assert.ok(reflected < speed, 'wall comparison reacts to blocked flow');
    advance(s, 1);
    finiteState(s);
    assert.ok(relative(s.volume() - s.boundaryVolume, mass) < 2e-12);
  }
});

test('physical wind stress adds depth-integrated momentum for actual advanced time only', () => {
  for (const h of [0.5, 2]) {
    const s = initialize(new ShallowWaterCore({ n: 4, cell: 1, manning: 0, boundaries: open, maxSubsteps: 1 }), () => ({ h }));
    const mass = s.volume(), advanced = s.step(10, { stressX: 0.003, stressY: -0.001 });
    assert.ok(Math.abs(s.hu[5] - advanced * 0.003) < 1e-14);
    assert.ok(Math.abs(s.hv[5] + advanced * 0.001) < 1e-14);
    assert.ok(Math.abs(s.u[5] - advanced * 0.003 / h) < 1e-14);
    assert.equal(s.volume(), mass);
  }
  const dry = new ShallowWaterCore({ n: 3 });
  dry.step(1, { stressX: 1 });
  assert.equal(dry.volume(), 0);
  assert.ok(dry.hu.every(q => q === 0));
});

test('finite long-run wet/dry stability under steep steps, roughness and strong initial currents', t => {
  let seed = 0x12345678;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  const s = initialize(new ShallowWaterCore({ nx: 40, ny: 32, cell: 0.5 }), (x, y) => ({
    bed: 0.8 * Math.sin(x * 0.25) + (y > 22 ? 1 : 0),
    h: random() < 0.2 ? 0 : 0.05 + random() * 2,
    u: (random() - 0.5) * 10, v: (random() - 0.5) * 10,
    manning: 0.025 + random() * 0.05, solid: x === 24 && y > 10 && y < 20,
  }));
  const mass = s.volume();
  advance(s, 40);
  finiteState(s);
  t.diagnostic(`40s stress test volume drift=${relative(s.volume(), mass)}, final max depth=${maximum(s.h)}, roundoff volume=${s.roundoffVolume}`);
  assert.ok(relative(s.volume(), mass) < 5e-12);
  assert.equal(s.roundoffVolume, 0);
});

test('CPU budget benchmark: warmed 48/64/80/96 grids at 60 Hz (timings are diagnostic, not machine-dependent gates)', t => {
  const rows = [];
  for (const { n, cell, depth, speed } of [
    ...[48, 64, 80, 96].map(n => ({ n, cell: 1, depth: 0.8, speed: 0.8 })),
    { n: 80, cell: 0.75, depth: 8, speed: 3 },
    { n: 96, cell: 0.75, depth: 8, speed: 3 },
  ]) {
    const s = initialize(new ShallowWaterCore({ n, cell, manning: 0.035, boundaries: open }), (x, y) => ({
      bed: 10 - x * 0.003 + 0.08 * Math.sin(y * 0.2),
      h: depth + 0.15 * Math.cos(y * 0.15), u: speed, v: 0.05,
      solid: (x - n * 0.55) ** 2 + (y - n * 0.5) ** 2 < 9,
    }));
    for (let i = 0; i < 40; i++) s.step(1 / 60);
    const samples = [], iterations = 80;
    let steps = 0;
    for (let i = 0; i < iterations; i++) {
      const start = performance.now();
      assert.equal(s.step(1 / 60), 1 / 60);
      samples.push(performance.now() - start);
      steps += s.steps;
    }
    samples.sort((a, b) => a - b);
    rows.push({ n, cell, depth, speed, medianMs: +samples[Math.floor(iterations * 0.5)].toFixed(3), p95Ms: +samples[Math.floor(iterations * 0.95)].toFixed(3), meanSubsteps: steps / iterations });
    finiteState(s);
  }
  t.diagnostic(JSON.stringify({ node: process.version, benchmark: rows }));
});
