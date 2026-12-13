// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Cosmetic proximity doors for parked Couriers only. Use the same visible
// on-foot positions on each client; no vehicle input, inventory or packets.
// Channels 0/1 are always reserved for actual driver/passenger boarding.
export class CargoDoors {
  constructor() {
    this.active = new Map();
  }
  begin(now) {
    this.now = now;
    for (const [id, state] of this.active) if (now - state.at > 1000) this.active.delete(id);
  }
  zones(m, p) {
    const e = m.elements,
      dx = p.x - e[12],
      dy = p.y - e[13],
      dz = p.z - e[14];
    if (dx * dx + dy * dy + dz * dz > 23 || Math.abs(dx * e[4] + dy * e[5] + dz * e[6]) > 0.74) return 0;
    // Rigid body basis maps the same trigger zones onto grades and turns.
    const x = dx * e[0] + dy * e[1] + dz * e[2],
      z = dx * e[8] + dy * e[9] + dz * e[10];
    if (z < -2.81 && z > -4.56 && Math.abs(x) < 0.83) return 1;
    return x < -1.07 && x > -2.04 && z > -0.984 && z < 0.053 ? 2 : 0;
  }
  sample(app, car, pose, boarding) {
    let state = this.active.get(car.id),
      zones = 0;
    if (car.mode === 2 && !car.driver && Math.abs(car.v) < 0.15) {
      const p = app.player;
      if (p?.active && p.ctx === -1 && !app.driving.id) zones = this.zones(pose, p);
      if (app.remote?.byPid)
        for (const r of app.remote.byPid.values()) {
          if (r.you || r.observing || r.driving || r.gone || r.ctx !== -1) continue;
          zones |= this.zones(pose, r.extra);
        }
    }
    if (!state) {
      if (!zones) return boarding;
      state = { at: this.now, rear: 0, side: 0, backUntil: -1, slideUntil: -1, open: [0, 0, 0, 0] };
      this.active.set(car.id, state);
    }
    const dt = Math.min(0.1, Math.max(0, (this.now - state.at) * 0.001));
    state.at = this.now;
    if (zones & 1) state.backUntil = this.now + 550;
    if (zones & 2) state.slideUntil = this.now + 550;
    if (car.mode !== 2 || car.driver || Math.abs(car.v) >= 0.15) state.backUntil = state.slideUntil = -1;
    const { open } = state;
    state.rear = Math.max(0, Math.min(1, state.rear + dt * (state.backUntil >= this.now ? 1.26 : -1.82)));
    state.side = Math.max(0, Math.min(1, state.side + dt * (state.slideUntil >= this.now ? 1.05 : -1.55)));
    if (!zones && !state.rear && !state.side) this.active.delete(car.id);
    open[0] = boarding?.[0] || 0;
    open[1] = boarding?.[1] || 0;
    open[2] = state.rear * state.rear * (3 - 2 * state.rear);
    open[3] = state.side;
    return open;
  }
}
