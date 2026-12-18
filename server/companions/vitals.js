// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The body owns the meters, not the follower slot. Reordering the party (or another authorized manager
// giving an order) cannot heal an agent. This is runtime state: a new simulation owns new bodies.
import { advanceVitals, recoverHealth, canSprint, createVitals, hurt, landingDamage, SPRINT_SPEED } from '../../shared/vitals.js';
import { RUN_SPEED } from '../../shared/playernav.js';
import { A } from '../../shared/anims.js';
import { CTX_OUT, F_HIDDEN, F_SNAP } from '../../shared/proto.js';
import { evalPlan } from '../sim/plan.js';
import { vehicleDamage, vehicleOverlap } from '../world/vital-contacts.js';

/** Only the *currently played* visible run counts. Plans also contain the future, lifts, ferries,
 * instant joins and car rides; distance between arbitrary samples would mistake those for a sprint. */
export function segmentMotion(plan, e, t) {
  const s = e.s;
  if (!s || s.h || (s.flags & (F_HIDDEN | F_SNAP)) || t >= plan.t || t < plan.base) return { sprint: false, dropping: false };
  const prev = plan.segs[e.k - 1];
  const dx = s.x - (prev?.x ?? plan.sx), dz = s.z - (prev?.z ?? plan.sz);
  const d = Math.hypot(dx, dz), drop = (prev?.y ?? plan.sy) - s.y;
  return {
    sprint: s.anim === A.run && d > (RUN_SPEED + .01) * s.dur,
    // Outdoor routes normally follow the ground. Only a steep downward leg can start a fall;
    // stairs, ordinary slopes and changing floors are not falls.
    dropping: e.ctx === CTX_OUT && drop > Math.max(.5, d * 1.5) && (s.anim === A.walk || s.anim === A.run || s.anim === A.jog),
  };
}

export class CompanionVitals {
  constructor(party) {
    this.party = party;
    this.bodies = new WeakMap();
    this.tracked = [];
  }
  meters(a) {
    let v = this.bodies.get(a);
    if (!v) { v = createVitals(); v.fall = {}; this.bodies.set(a, v); }
    return v;
  }
  down(a) {
    const v = this.bodies.get(a);
    // A dismissal can end the order during recovery. Do not block the next command indefinitely
    // or drag the former companion back into a party on its own.
    if (v?.downMs && v.order !== a.order) {
      const now = this.party.now();
      advanceVitals(v, Math.max(0, now - v.at) / 1000);
      v.at = now;
    }
    return !!v?.downMs;
  }
  limit(a) { return canSprint(this.meters(a)) ? SPRINT_SPEED : RUN_SPEED; }
  view(a) {
    const { health, stamina, downMs } = this.meters(a);
    return { health: Math.round(health), stamina: Math.round(stamina), downMs: Math.ceil(downMs) };
  }
  /** 10 Hz between regular party checks. Do not scan every resident, interrupt someone taking
   * a paid activity, or advance a body from a retired world. */
  sample() {
    if (!this.tracked.length) return;
    const sim = this.party.sim, now = this.party.now();
    if (!sim) return;
    for (const { a, o } of this.tracked) {
      if (a.order !== o || sim.agents[a.i] !== a || a.p.retired) continue;
      try { this.step(a, o, now); } catch (e) { sim.noteError(e); }
    }
  }
  step(a, o, now) {
    if (!a.plan || (o.kind !== 'follow' && o.kind !== 'hold')) return;
    const v = this.meters(a);
    const dt = v.at === undefined ? 0 : Math.max(0, (now - v.at) / 1000);
    if (v.at !== undefined && dt < .045) return;
    v.at = now;
    const { sim, players } = this.party, t = sim.now(), e = evalPlan(a.plan, t);
    const foot = !a.ride && !o.seat && a.act?.kind === 'follow' && !(e.s?.flags & (F_HIDDEN | F_SNAP));
    const { sprint, dropping } = foot ? segmentMotion(a.plan, e, t) : {};
    const running = sprint && v.t !== t && dt < 1;
    v.t = t;
    if (advanceVitals(v, dt, running)) {
      if (a.ride || o.seat || this.party.isBusy(a)) return;
      const safe = this.returnPoint(a, o, e);
      if (safe) sim.brain.joinAt(a, safe);
      else sim.brain.reorder(a, true);
      return;
    }
    if (v.downMs) return;
    // A new order keeps the body's countdown, but never credits an untracked
    // interval after dismissal. Riders and waiting companions still recover.
    if (v.order === o) recoverHealth(v, dt);
    const street = foot && e.ctx === CTX_OUT;
    const drop = landingDamage(v.fall, e.y, e.ctx, !dropping, !street || dt >= 1 || v.order !== o);
    v.order = o;
    if (street && !v.immuneMs) {
      const hit = Math.max(drop, vehicleDamage(players.vehicles, e));
      if (hit && !this.party.isBusy(a) && hurt(v, hit) && v.downMs) {
        v.fall = {};
        sim.brain.reorder(a, true); // hide immediately, without cancelling or reissuing its order
        return;
      }
    }
    if (running && !canSprint(v)) sim.brain.reorder(a); // shorten the outstanding sprint leg as well
  }
  returnPoint(a, o, e) {
    const { sim, players } = this.party, brain = sim.brain;
    const clear = p => {
      if (!p || !sim.leads.open(p.x, p.z, p.ctx)) return false;
      if (p.ctx >= 0) return true;
      const y = players.groundY(p.x, p.z, p.ctx);
      return Number.isFinite(y) && !vehicleOverlap(players.vehicles, { ...p, y });
    };
    const lead = o.kind === 'follow' && brain.leadAt(a, o, sim.now());
    if (lead && !lead.car && !lead.hidden && !lead.gone) {
      const slot = brain.slotSpot({ ...lead, moving: false }, o.slot || 0);
      if (clear(slot)) return slot;
    }
    // Waiting for a leader, or no safe slot: try nearby dry land before the world spawn.
    const spawn = players.spawnPoint();
    for (const center of [e, spawn]) {
      if (center === spawn && clear(spawn)) return spawn;
      for (const d of [2, 5, 9, 15]) for (let j = 0; j < 8; j++) {
        const angle = j * Math.PI / 4;
        const p = { x: center.x + Math.cos(angle) * d, z: center.z + Math.sin(angle) * d, ctx: CTX_OUT };
        if (clear(p)) return p;
      }
    }
    return null;
  }
}
