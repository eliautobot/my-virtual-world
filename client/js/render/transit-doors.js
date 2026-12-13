// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Two visual curbside plug doors. Passenger assignments and the stop
// threshold remain server decisions. Track only buses in the near batch.
export const bays = [
  { z: 3.559, half: 0.459 },
  { z: 0, half: 0.595 },
];
export class TransitDoors {
  constructor() {
    this.active = new Map();
  }
  begin(now) {
    this.now = now;
    for (const [id, state] of this.active) if (now - state.at > 1400) this.active.delete(id);
  }
  zone(m, p) {
    const e = m.elements,
      x = p.x - e[12],
      y = p.y - e[13],
      z = p.z - e[14];
    if (x * x + y * y + z * z > 31 || Math.abs(x * e[4] + y * e[5] + z * e[6]) > 0.73) return 0;
    const side = x * e[0] + y * e[1] + z * e[2],
      along = x * e[8] + y * e[9] + z * e[10];
    if (side > -1.16 || side < -2.48) return 0;
    if (Math.abs(along - bays[0].z) < 0.729) return 1;
    return Math.abs(along) < 0.878 ? 2 : 0;
  }
  sample(app, c, m) {
    if (c.mode === 0 || Math.abs(c.v) > 0.15) {
      this.active.delete(c.id);
      return null;
    }
    let mask = 0;
    if (app.player?.active && app.player.ctx === -1 && !app.driving.id) mask = this.zone(m, app.player);
    if (app.remote?.byPid)
      for (const p of app.remote.byPid.values()) {
        if (p.you || p.observing || p.gone || p.driving || p.ctx !== -1 || !p.extra) continue;
        mask |= this.zone(m, p.extra);
      }
    const count = app.net?.vseats?.get(c.id)?.length || 0;
    const driver = !!c.driver || (c.id === app.driving.id && !app.driving.passenger);
    let st = this.active.get(c.id);
    if (!st) {
      st = { at: this.now, count, driver, until: [-1, -1], open: [0, 0, 0, 0] };
      this.active.set(c.id, st);
    }
    if (st.driver !== driver) mask |= 1;
    if (st.count !== count) mask |= 2;
    const dt = Math.min(0.12, Math.max(0, (this.now - st.at) * 0.001));
    st.at = this.now;
    st.count = count;
    st.driver = driver;
    for (let i = 0; i < 2; i++) {
      if (mask & (1 << i)) st.until[i] = this.now + 1360;
      const v = st.open[i] + dt * (this.now <= st.until[i] ? 1.64 : -1.79);
      st.open[i] = Math.max(0, Math.min(1, v));
    }
    return st.open;
  }
}
