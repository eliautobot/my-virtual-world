// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Original implementation of the published Saint-Venant finite-volume equations.
// Method, assumptions, references and integration contract: docs/research/water-physics-core.md.

const SIDES = ['west', 'east', 'south', 'north'];
const finite = (value, name) => {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite`);
  return value;
};
const positive = (value, name) => {
  finite(value, name);
  if (value <= 0) throw new RangeError(`${name} must be positive`);
  return value;
};
const nonnegative = (value, name) => {
  finite(value, name);
  if (value < 0) throw new RangeError(`${name} must be nonnegative`);
  return value;
};
const gridSize = (value, name) => {
  if (!Number.isSafeInteger(value) || value < 1) throw new RangeError(`${name} must be a positive integer`);
  return value;
};

/**
 * Cartesian, first-order, unsplit hydrostatic-reconstruction/HLL solver.
 * SI units: bed/h/eta [m], u/v [m/s], hu/hv [m²/s], Manning n [s/m^(1/3)].
 * +v is the second horizontal coordinate (+world z), NOT vertical velocity.
 *
 * Canonical state is bed, h, hu, hv, solid and manning; arrays never swap.
 * u, v and eta are derived read-only views by convention. Use set() to change
 * velocity, or edit hu/hv then sync(). step() also syncs before reading state.
 * A dry cell is not a wall: retain its real bed and it can subsequently flood.
 */
export class ShallowWaterCore {
  constructor({
    n = 48, nx = n, ny = n, cell = 2, dx = cell, dy = cell,
    gravity = 9.81, cfl = 0.45, dryTolerance = 1e-8,
    manning = 0.03, maxSubsteps = 16, boundaries = {}, internalBoundary = null,
  } = {}) {
    this.nx = gridSize(nx, 'nx');
    this.ny = gridSize(ny, 'ny');
    this.n = nx === ny ? nx : undefined;
    this.count = nx * ny;
    this.dx = positive(dx, 'dx');
    this.dy = positive(dy, 'dy');
    this.cell = dx === dy ? dx : undefined;
    this.gravity = positive(gravity, 'gravity');
    this.cfl = positive(cfl, 'cfl');
    if (cfl > 0.5) throw new RangeError('cfl must be <= 0.5 for this unsplit scheme');
    this.dryTolerance = nonnegative(dryTolerance, 'dryTolerance');
    this.maxSubsteps = gridSize(maxSubsteps, 'maxSubsteps');
    nonnegative(manning, 'manning');
    for (const key of ['bed', 'h', 'hu', 'hv', 'u', 'v', 'eta', 'manning', '_dh', '_dhu', '_dhv']) {
      this[key] = new Float64Array(this.count);
    }
    this.height = this.h;
    this.bathymetry = this.bed;
    this.manning.fill(manning);
    this.solid = new Uint8Array(this.count);
    // Signed last-substep mass flux per unit face width [m²/s]. Useful for
    // diagnostics/passive tracer transport; not time-integrated step fluxes.
    this.fluxX = new Float64Array((nx + 1) * ny);
    this.fluxY = new Float64Array(nx * (ny + 1));
    // Optional cached interfaces between different elevation layers. Free-fall
    // curtains are not hydrostatic columns connecting two adjacent 2-D cells.
    this.barrierX = new Uint8Array((nx + 1) * ny);
    this.barrierY = new Uint8Array(nx * (ny + 1));
    this._ghost = new Float64Array(4); // bed, h, u, v; reused, never allocated per face
    if (internalBoundary !== null && typeof internalBoundary !== 'function') throw new TypeError('internalBoundary must be a function or null');
    this.internalBoundary = internalBoundary;
    this.boundaries = {};
    for (const side of SIDES) this.setBoundary(side, boundaries[side] ?? 'wall');
    this.time = 0;
    this.steps = 0;
    this.boundaryVolume = 0;
    this.roundoffVolume = 0;
    this.lastStep = { advanced: 0, remaining: 0, substeps: 0, cflDt: Infinity, boundaryVolume: 0, positivityReductions: 0 };
  }

  /** Initialize/change one cell. h (or height) is depth; eta is absolute stage. */
  set(i, state = {}) {
    if (!Number.isInteger(i) || i < 0 || i >= this.count) throw new RangeError('cell index outside grid');
    const bed = finite(state.bed ?? this.bed[i], 'bed');
    const h = nonnegative(state.h ?? state.height ??
      (state.eta === undefined ? this.h[i] : Math.max(0, finite(state.eta, 'eta') - bed)), 'h');
    const manning = nonnegative(state.manning ?? this.manning[i], 'manning');
    const solid = state.solid === undefined ? this.solid[i] : Number(Boolean(state.solid));
    const hu = finite(state.hu ?? (state.u === undefined ? this.hu[i] : h * finite(state.u, 'u')), 'hu');
    const hv = finite(state.hv ?? (state.v === undefined ? this.hv[i] : h * finite(state.v, 'v')), 'hv');
    this.bed[i] = bed;
    this.manning[i] = manning;
    this.solid[i] = solid;
    this.h[i] = solid ? 0 : h;
    this.hu[i] = solid || h <= this.dryTolerance ? 0 : hu;
    this.hv[i] = solid || h <= this.dryTolerance ? 0 : hv;
    this.u[i] = this.h[i] > this.dryTolerance ? this.hu[i] / h : 0;
    this.v[i] = this.h[i] > this.dryTolerance ? this.hv[i] / h : 0;
    this.eta[i] = bed + this.h[i];
    return this;
  }

  /**
   * side: west/east/south/north. condition: 'wall', 'outflow',
   * {type:'reservoir', eta|h, bed?, u?, v?}, or (cellIndex,time,core)=>condition.
   * Reservoirs are EXTERIOR ghost states, never pinned interior water cells.
   */
  setBoundary(side, condition) {
    if (!SIDES.includes(side)) throw new RangeError(`unknown boundary side: ${side}`);
    if (typeof condition !== 'function') this._checkBoundary(condition);
    this.boundaries[side] = condition;
    return this;
  }

  _checkBoundary(condition) {
    const type = typeof condition === 'string' ? condition : condition?.type;
    if (type !== 'wall' && type !== 'outflow' && type !== 'reservoir') throw new RangeError('invalid boundary condition');
    if (type === 'reservoir') {
      if (condition.h === undefined && condition.height === undefined && condition.eta === undefined) {
        throw new RangeError('reservoir needs h, height or eta');
      }
      if (condition.h !== undefined) nonnegative(condition.h, 'reservoir h');
      if (condition.height !== undefined) nonnegative(condition.height, 'reservoir height');
      for (const key of ['bed', 'eta', 'u', 'v']) {
        if (condition[key] !== undefined) finite(condition[key], `reservoir ${key}`);
      }
    }
    return type;
  }

  /** Refresh derived views after direct edits; invalid state is an error, not a clamp. */
  sync() {
    const { h, bed, hu, hv, u, v, eta, solid, manning, dryTolerance } = this;
    for (let i = 0; i < h.length; i++) {
      if (!Number.isFinite(h[i]) || h[i] < 0 || !Number.isFinite(bed[i]) ||
          !Number.isFinite(hu[i]) || !Number.isFinite(hv[i]) || !Number.isFinite(manning[i]) || manning[i] < 0) {
        throw new RangeError(`invalid shallow-water state at cell ${i}`);
      }
      if (solid[i]) h[i] = 0;
      if (h[i] <= dryTolerance) { hu[i] = hv[i] = u[i] = v[i] = 0; }
      else { u[i] = hu[i] / h[i]; v[i] = hv[i] / h[i]; }
      eta[i] = bed[i] + h[i];
    }
    return this;
  }

  surface(i) { return this.bed[i] + this.h[i]; }

  volume() {
    let sum = 0;
    for (let i = 0; i < this.count; i++) sum += this.h[i];
    return sum * this.dx * this.dy;
  }

  /**
   * Advance up to dt seconds and RETURN THE ACTUAL ADVANCED TIME.
   * Recomputes wave speeds each substep. When the work budget is exhausted,
   * lastStep.remaining is unadvanced time for the caller to carry forward.
   * No hidden frame-dt truncation, velocity cap or free-surface displacement cap.
   */
  step(dt, { maxSubsteps = this.maxSubsteps, boundaries = this.boundaries, internalBoundary = this.internalBoundary, stressX = 0, stressY = 0 } = {}) {
    nonnegative(dt, 'dt');
    finite(stressX, 'stressX'); finite(stressY, 'stressY');
    gridSize(maxSubsteps, 'maxSubsteps');
    if (internalBoundary !== null && typeof internalBoundary !== 'function') throw new TypeError('internalBoundary must be a function or null');
    this.sync();
    let advanced = 0, substeps = 0, cflDt = Infinity, exchanged = 0, positivityReductions = 0;
    while (advanced < dt && substeps < maxSubsteps) {
      this._fluxes(boundaries, internalBoundary);
      const rate = this._waveX / this.dx + this._waveY / this.dy;
      cflDt = rate > 0 ? this.cfl / rate : Infinity;
      let subdt = Math.min(dt - advanced, cflDt);
      // Conservative *time-step* safeguard, not after-the-fact height clipping.
      // Normally inactive under the HLL CFL bound; guards severe draining cells
      // without scaling one side of a shared face or manufacturing water.
      for (let i = 0; i < this.count; i++) {
        if (this._dh[i] < 0 && this.h[i] + subdt * this._dh[i] < 0) {
          subdt = Math.min(subdt, (1 - 16 * Number.EPSILON) * this.h[i] / -this._dh[i]);
          positivityReductions++;
        }
      }
      if (!(subdt > 0) || !Number.isFinite(subdt)) throw new RangeError('shallow-water timestep cannot advance');
      this._advance(subdt, stressX, stressY);
      exchanged += subdt * this._boundaryRate;
      advanced = subdt === dt - advanced ? dt : advanced + subdt;
      this.time += subdt;
      substeps++;
    }
    this.steps = substeps;
    this.boundaryVolume += exchanged;
    Object.assign(this.lastStep, { advanced, remaining: dt - advanced, substeps, cflDt, boundaryVolume: exchanged, positivityReductions });
    return advanced;
  }

  _ghostState(i, axis, condition) {
    if (typeof condition === 'function') condition = condition(i, this.time, this);
    condition ??= 'wall';
    const type = this._checkBoundary(condition), q = this._ghost;
    q[0] = this.bed[i]; q[1] = this.h[i]; q[2] = this.u[i]; q[3] = this.v[i];
    if (type === 'wall') q[axis + 2] = -q[axis + 2];
    else if (type === 'reservoir') {
      q[0] = condition.bed ?? q[0];
      q[1] = condition.h ?? condition.height ?? Math.max(0, condition.eta - q[0]);
      q[2] = q[1] > this.dryTolerance ? condition.u ?? 0 : 0;
      q[3] = q[1] > this.dryTolerance ? condition.v ?? 0 : 0;
    }
    return type === 'wall';
  }

  _fluxes(boundaries, internalBoundary) {
    const { nx, ny } = this;
    this._internalBoundary = internalBoundary;
    this._dh.fill(0); this._dhu.fill(0); this._dhv.fill(0);
    this._waveX = this._waveY = this._boundaryRate = 0;
    for (let y = 0; y < ny; y++) {
      const row = y * nx, face = y * (nx + 1);
      this._face(-1, row, 0, face, boundaries.west);
      for (let x = 1; x < nx; x++) this._face(row + x - 1, row + x, 0, face + x);
      this._face(row + nx - 1, -1, 0, face + nx, boundaries.east);
    }
    for (let x = 0; x < nx; x++) this._face(-1, x, 1, x, boundaries.south);
    for (let y = 1; y < ny; y++) {
      const row = y * nx;
      for (let x = 0; x < nx; x++) this._face(row + x - nx, row + x, 1, row + x);
    }
    for (let x = 0; x < nx; x++) this._face((ny - 1) * nx + x, -1, 1, ny * nx + x, boundaries.north);
  }

  /** One face, one shared mass/momentum flux, two bed-source corrections. */
  _face(left, right, axis, face, boundary) {
    const { h, bed, u, v, solid, gravity: g } = this;
    if(left>=0&&right>=0&&(axis===0?this.barrierX:this.barrierY)[face]){
      this._face(left,-1,axis,face,'wall');
      this._face(-1,right,axis,face,'wall');
      return;
    }
    const blockedL = left < 0 || solid[left], blockedR = right < 0 || solid[right];
    const fluxes = axis === 0 ? this.fluxX : this.fluxY;
    if (blockedL && blockedR) { fluxes[face] = 0; return; }
    let bl = 0, hl = 0, ul = 0, vl = 0, br = 0, hr = 0, ur = 0, vr = 0, wall = false;
    if (!blockedL) { bl = bed[left]; hl = h[left]; ul = u[left]; vl = v[left]; }
    if (!blockedR) { br = bed[right]; hr = h[right]; ur = u[right]; vr = v[right]; }
    if (blockedL) {
      // A masked-out domain cell can be an explicit internal inlet/outlet.
      // The caller distinguishes such cells from rocks; default is still wall.
      const condition = left < 0 ? boundary : this._internalBoundary?.(right, left, axis, axis === 0 ? 'west' : 'south') ?? 'wall';
      wall = this._ghostState(right, axis, condition);
      [bl, hl, ul, vl] = this._ghost;
    } else if (blockedR) {
      const condition = right < 0 ? boundary : this._internalBoundary?.(left, right, axis, axis === 0 ? 'east' : 'north') ?? 'wall';
      wall = this._ghostState(left, axis, condition);
      [br, hr, ur, vr] = this._ghost;
    }
    // Audusse et al. hydrostatic reconstruction. Difference form avoids
    // subtracting two large absolute world elevations to recover tiny depths.
    const dl = Math.max(0, hl - Math.max(0, br - bl));
    const dr = Math.max(0, hr - Math.max(0, bl - br));
    const nl = axis === 0 ? ul : vl, nr = axis === 0 ? ur : vr;
    const tl = axis === 0 ? vl : ul, tr = axis === 0 ? vr : ur;
    const cl = Math.sqrt(g * dl), cr = Math.sqrt(g * dr);
    let sl = Math.min(0, nl - cl, nr - cr), sr = Math.max(0, nl + cl, nr + cr);
    // Wet/dry Riemann fronts travel at u +/- 2c, not u +/- c.
    if (dr === 0 && dl > 0) { sl = Math.min(0, nl - cl); sr = Math.max(0, nl + 2 * cl); }
    else if (dl === 0 && dr > 0) { sl = Math.min(0, nr - 2 * cr); sr = Math.max(0, nr + cr); }
    let mass = 0, normal = 0, tangent = 0;
    if (dl > 0 || dr > 0) {
      const ql = dl * nl, qr = dr * nr, inverse = 1 / (sr - sl);
      const pl = 0.5 * g * dl * dl, pr = 0.5 * g * dr * dr;
      mass = (sr * ql - sl * qr + sl * sr * (dr - dl)) * inverse;
      normal = (sr * (ql * nl + pl) - sl * (qr * nr + pr) + sl * sr * (qr - ql)) * inverse;
      tangent = (sr * ql * tl - sl * qr * tr + sl * sr * (dr * tr - dl * tl)) * inverse;
      const speed = Math.max(-sl, sr);
      if (axis === 0) this._waveX = Math.max(this._waveX, speed);
      else this._waveY = Math.max(this._waveY, speed);
    }
    // Reflected walls have exactly zero mass and tangential momentum flux.
    if (wall) mass = tangent = 0;
    fluxes[face] = mass;
    const inverseCell = 1 / (axis === 0 ? this.dx : this.dy);
    const fh = mass * inverseCell, ft = tangent * inverseCell;
    if (!blockedL) {
      const fn = (normal + 0.5 * g * (hl * hl - dl * dl)) * inverseCell;
      this._dh[left] -= fh;
      this._dhu[left] -= axis === 0 ? fn : ft;
      this._dhv[left] -= axis === 0 ? ft : fn;
    }
    if (!blockedR) {
      const fn = (normal + 0.5 * g * (hr * hr - dr * dr)) * inverseCell;
      this._dh[right] += fh;
      this._dhu[right] += axis === 0 ? fn : ft;
      this._dhv[right] += axis === 0 ? ft : fn;
    }
    if (blockedL || blockedR) this._boundaryRate += (blockedL ? mass : -mass) * (axis === 0 ? this.dy : this.dx);
  }

  _advance(dt, stressX, stressY) {
    const { h, hu, hv, u, v, bed, eta, solid, manning, gravity: g, dryTolerance } = this;
    for (let i = 0; i < this.count; i++) {
      if (solid[i]) continue;
      let depth = h[i] + dt * this._dh[i];
      // Surface stress divided by water density [m²/s²] is a momentum source,
      // not a velocity kick. Acceleration is stress/h; never force dry land.
      let qx = hu[i] + dt * (this._dhu[i] + (depth > dryTolerance ? stressX : 0));
      let qy = hv[i] + dt * (this._dhv[i] + (depth > dryTolerance ? stressY : 0));
      if (!Number.isFinite(depth) || !Number.isFinite(qx) || !Number.isFinite(qy)) throw new RangeError(`nonfinite update at cell ${i}`);
      if (depth < 0) {
        // Floating-point cleanup only; a meaningful negative depth is a bug.
        if (depth < -64 * Number.EPSILON * Math.max(1, h[i])) throw new RangeError(`negative update at cell ${i}`);
        this.roundoffVolume -= depth * this.dx * this.dy;
        depth = 0;
      }
      if (depth <= dryTolerance) qx = qy = 0;
      else if (manning[i] > 0) {
        // Exact local friction solve at fixed h: dq/dt = -g*n²*|q|*q/h^(7/3).
        // Always dissipative, does not reverse flow, does not change water mass.
        const damping = 1 / (1 + dt * g * manning[i] * manning[i] *
          Math.sqrt(qx * qx + qy * qy) / (depth * depth * Math.cbrt(depth)));
        qx *= damping; qy *= damping;
      }
      h[i] = depth; hu[i] = qx; hv[i] = qy;
      u[i] = depth > dryTolerance ? qx / depth : 0;
      v[i] = depth > dryTolerance ? qy / depth : 0;
      eta[i] = bed[i] + depth;
    }
  }
}

export const createShallowWater = options => new ShallowWaterCore(options);
