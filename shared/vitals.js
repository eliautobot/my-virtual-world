// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Game seconds here are real seconds. A paused or accelerated city clock must not change the cost of a sprint.
export const SPRINT_SPEED = 7.5, RESPAWN_MS = 3000, SAFE_DROP = 3.5;
const RECOVERY_DELAY_MS = 30_000, RECOVERY_INTERVAL_MS = 1_000;
const bounded = (value, max = 100, fallback = 0) => Number.isFinite(value) ? Math.max(0, Math.min(max, value)) : fallback;
export function createVitals(saved = {}) {
  const downMs = bounded(saved?.downMs, RESPAWN_MS);
  return {
    health: downMs ? 0 : Math.max(1, bounded(saved?.health, 100, 100)),
    recoveryMs: bounded(saved?.recoveryMs, RECOVERY_DELAY_MS, RECOVERY_DELAY_MS),
    stamina: bounded(saved?.stamina, 100, 100),
    downMs, immuneMs: bounded(saved?.immuneMs, RESPAWN_MS),
    restMs: bounded(saved?.restMs, 1500), exhausted: !!saved?.exhausted || saved?.stamina === 0,
  };
}
export const canSprint = v => v.health > 0 && !v.exhausted && v.stamina > 0;
export const fallDamage = metres => Math.ceil(bounded((metres - SAFE_DROP) * 11));
export function hurt(v, amount) {
  if (v.downMs || v.immuneMs > 0) return 0;
  const hit = Math.min(v.health, Math.round(bounded(amount)));
  if (!hit) return 0;
  v.health -= hit;
  v.recoveryMs = RECOVERY_DELAY_MS;
  v.immuneMs = 1200;
  if (!v.health) { v.downMs = RESPAWN_MS; v.stamina = 0; }
  return hit;
}
/** Called by the authority for a body, never by online stamina prediction.
 * Store time to the next whole HP so reconnects cannot skip the wait. */
export function recoverHealth(v, dt) {
  if (v.downMs || !(v.health > 0 && v.health < 100) || !Number.isFinite(dt) || dt <= 0) return 0;
  const elapsed = dt * 1000 - v.recoveryMs;
  // Allow for accumulated rounding over many small frame deltas.
  if (elapsed < -1e-6) { v.recoveryMs = -elapsed; return 0; }
  const gained = Math.min(100 - v.health, 1 + Math.floor((elapsed + 1e-6) / RECOVERY_INTERVAL_MS));
  v.health += gained;
  v.recoveryMs = v.health === 100 ? RECOVERY_DELAY_MS : gained * RECOVERY_INTERVAL_MS - elapsed;
  return gained;
}
/** True exactly once when caller should relocate to safe ground. Hysteresis prevents stuttering at zero. */
export function advanceVitals(v, dt, sprinting = false) {
  const ms = Number.isFinite(dt) ? Math.max(0, dt * 1000) : 0;
  if (v.downMs) {
    v.downMs = Math.max(0, v.downMs - ms);
    if (v.downMs) return false;
    Object.assign(v, createVitals(), { immuneMs: RESPAWN_MS });
    return true;
  }
  v.immuneMs = Math.max(0, v.immuneMs - ms);
  if (sprinting && canSprint(v)) {
    v.stamina = Math.max(0, v.stamina - ms / 80);
    if (v.stamina < .001) { v.stamina = 0; v.exhausted = true; }
    v.restMs = v.exhausted ? 1500 : 750;
  } else {
    v.stamina = Math.min(100, v.stamina + Math.max(0, ms - v.restMs) / 60);
    v.restMs = Math.max(0, v.restMs - ms);
    if (v.stamina >= 30) v.exhausted = false;
  }
  return false;
}
/** Only a continuous, same-space descent counts. No damage for elevators, warps, bridges over deep water or swimming. */
export function landingDamage(track, y, ctx, grounded, reset = false) {
  if (!Number.isFinite(y) || reset || track.ctx !== ctx) {
    track.peak = undefined; track.ctx = ctx;
  }
  if (reset || !Number.isFinite(y)) return 0;
  const peak = Math.max(track.peak ?? y, y);
  track.peak = grounded ? y : peak;
  return grounded ? fallDamage(peak - y) : 0;
}
