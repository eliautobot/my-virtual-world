// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { createVitals, advanceVitals, canSprint, landingDamage, hurt, recoverHealth } from '../../shared/vitals.js';
import { applySeaHit, seaInjury } from '../../shared/dive-injury.js';
import { PF_OBSERVING, PF_USING } from '../../shared/playerproto.js';
import { vehicleDamage, vehicleOverlap } from './vital-contacts.js';

export function resetPath(p) {
  p.fall = {}; p.sprinting = false; p.runWindow = null; p.held = null;
}
export function initLife(p, now) {
  p.vitals = createVitals(p.needs?.vitals);
  p.vitalAt = now;
  resetPath(p);
  return p;
}
// Stamina and health belong to the account, not its current browser or character model.
function tell(players, p, reason) {
  players.toAccount(p.id, { t: 'pvitals', pid: p.id, vitals: p.vitals, reason });
}
function damage(players, p, amount, reason) {
  if (hurt(p.vitals, amount)) report(players, p, reason);
}
function report(players, p, reason) {
  if (p.vitals.downMs) { resetPath(p); p.clip = 0; p.flags &= ~PF_USING; p.ver++; }
  p.dirty = true;
  tell(players, p, reason);
}
export function acceptStep(players, p, {y, g, wet, now, sprint, shark, injury, moving}) {
  if (p.flags & (PF_OBSERVING | PF_USING)) { resetPath(p); return; }
  const deep = wet && wet.level - g > 1.2 && y < wet.level + .4;
  const health = p.vitals.health;
  p.sprinting = !!(moving && sprint && !deep && canSprint(p.vitals));
  const drop = landingDamage(p.fall, p.y, p.ctx, !Number.isFinite(y) || y <= g + .16, !!deep);
  if (drop) damage(players, p, drop, 'Hard landing');
  // Wildlife is locally simulated. Only a self-contact hint, never a target or amount.
  const strike = seaInjury(injury);
  if (deep && wet.kind === 'sea' && now >= (p.nextBite ?? 0)) {
    // Use the accepted feet, not an out-of-bounds height in the packet.
    // Surface swimming can put the feet 1.32 m down without a dive.
    if (strike && Number.isFinite(y) && wet.level - g >= 1.4 && wet.level - p.y >= 1.4) {
      if (applySeaHit(p.vitals, injury, now) !== null) {
        p.nextBite = now + 1350;
        report(players, p, strike[1]);
      }
    } else if (shark && injury === undefined) {
      if (applySeaHit(p.vitals, 'bite', now) !== null) {
        p.nextBite = now + 4000;
        report(players, p, 'Shark bite');
      }
    }
  }
  // Movement can land between server ticks. Don't credit time before this hit.
  if (p.vitals.health < health) p.hurtAt = now;
}
function respawn(players, p) {
  let point = players.spawnPoint();
  const safe = q => q && !vehicleOverlap(players.vehicles, {...q, y:players.groundY(q.x, q.z, q.ctx)});
  if (!safe(point)) {
    outer: for (const radius of [2, 4, 7]) for (let i = 0; i < 8; i++) {
      const a = Math.PI * i / 4;
      const q = players.nav.openGround(point.x + radius * Math.sin(a), point.z + radius * Math.cos(a));
      if (safe(q)) { point = q; break outer; }
    }
  }
  resetPath(p);
  players.place(p, point.x, point.z, point.ctx, 0, null, {tell:false});
  players.toAccount(p.id, { t:'pmoved', x:p.x, y:p.y, z:p.z, ctx:p.ctx, yaw:p.yaw, seq:p.seq, placed:true, home:true, respawn:true });
  players.jumped(p, 'home');
  tell(players, p, 'Respawn');
}
export function tickLife(players, p, now) {
  if (!p.vitals) initLife(p, now);
  const dt = Math.max(0, now - p.vitalAt) / 1000;
  const recoveryDt = Math.max(0, now - Math.max(p.vitalAt, p.hurtAt ?? p.vitalAt)) / 1000;
  p.vitalAt = now;
  const v = p.vitals, before = v.stamina, down = v.downMs;
  const playing = p.conns.size && !(p.flags & PF_OBSERVING);
  const safe = !playing || p.vehicleId || p.aircraftId || p.boatId;
  if (safe) resetPath(p);
  if (now - p.lastAt > 300) p.sprinting = false;
  if (advanceVitals(v, dt, p.sprinting)) { respawn(players, p); return; }
  if (!canSprint(v)) p.sprinting = false;
  // Save the countdown even while standing still. Notify the account only on HP changes.
  const recovering = playing && v.health < 100 && !down;
  const healed = recovering && recoverHealth(v, recoveryDt);
  if (recovering || down || before !== v.stamina) p.dirty = true;
  if (healed || down || before !== v.stamina) {
    if (healed || Math.ceil(down / 1000) !== Math.ceil(v.downMs / 1000) || v.stamina === 100 ||
        v.stamina === 0 && before !== 0 || now >= (p.tellAt ?? 0)) {
      p.tellAt = now + 300; tell(players, p);
    }
  }
  if (!safe && !down && v.immuneMs <= 0 && p.ctx === -1) {
    const hit = vehicleDamage(players.vehicles, p);
    if (hit) damage(players, p, hit, 'Vehicle impact');
  }
}
