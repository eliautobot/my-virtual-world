// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Body-relative commands, independent of surface advection. Units are metres and seconds.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const approach = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const AIR_TIME = 30;
export function resetSwim(p) {
  Object.assign(p, { diving:false, floating:false, surfacing:false, swimMove:0, subSpeed:0,
    diveHold:0, diveLatch:false, directional:false, swimTilt:0, turnRate:0, fins:null, swimPhase:0, depth:0, glide:0, bracing:false, refilling:false, kit:null, hazard:0, pressure:false, airLeft:AIR_TIME, subY:null });
}

// Free look and drift must never dive the swimmer. Commit only to a forward
// stroke, with headroom for the elevated chase orbit (default pitch .62).
// Releasing or leveling out re-arms entry after a voluntary or forced ascent.
export function steerDive(p, forward, pitch, fp, dt, t) {
  const threshold = fp ? .20 : .66;
  if (p.diving || forward < .20 || pitch < threshold || p.bracing) {
    p.diveHold = 0;
    if (!p.diving && (forward < .12 || pitch < threshold - .08)) p.diveLatch = false;
    return false;
  }
  if (p.diveLatch) return false;
  p.diveHold += Math.min(.1,dt);
  if (p.diveHold < .115) return false;
  return startDive(p,t,true);
}

// Once committed, the same pitch drives the whole stroke. Optional
// vertical trim takes priority even when looking straight down.
export function swimInput(ix, iz, yaw, pitch, vertical, dive, fast, analog) {
  const mag = Math.hypot(ix, iz), n = Math.max(1, mag);
  let x = ix / n, z = iz / n, y = vertical;
  if (dive && !vertical) {
    const angle = Math.sign(pitch) * Math.max(0, Math.abs(pitch) - .055) * 1.04;
    y = z * Math.sin(angle);
    z *= Math.cos(angle);
  }
  const scale = (fast ? 2.45 : 1.52) * (dive ? .93 : 1) /
    Math.max(1, Math.hypot(x, y, z));
  const power = analog || vertical || mag > .08 ? scale : 0;
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return {x:(x*c + z*s)*power, z:(z*c - x*s)*power, y:y*power};
}

export function startDive(p, t, directional=false) {
  if (!p.swim || !p.wet || p.diving || p.wet.level - p.wet.bed < 1.65 || p.airLeft < 3) return false;
  p.diving = true; p.diveT = t; p.floating = false; p.surfacing = false;
  p.directional = directional; p.diveHold = 0;
  p.subY = p.y; p.subSpeed = directional ? 0 : -.9; p.glide = 0;
  return true;
}

// A movement correction carries the last accepted feet height. Taking a
// swimmer through the land/spawn path instead would discard the dive,
// refill the tank and send the camera to the surface in a single frame.
export function correctDive(p, point, water, height) {
  if (!p.swim || !p.diving || p.ctx !== -1 || point.ctx !== -1 ||
      point.t !== 'pcorr' || point.why === 'nearest' || !Number.isFinite(point.y) ||
      !water || water.kind !== p.wet?.kind || water.level-water.bed < 1.48 ||
      point.y >= water.level) return false;
  p.wet = water;
  p.y = p.subY = Math.max(water.bed, point.y);
  p.depth = Math.max(0, water.level-p.y-.98*height);
  // Keep air, controls, equipment, the dive timer and any safety ascent.
  return true;
}

// Hip pivots in the swim clips sit .98 m above the rig origin. The
// surface should cut the upper back, not graze the underside of the hips.
export function surfaceDraft(height, prone, floating=false) {
  return height * (1.405 - (floating ? .305 : .26) * prone);
}

// Keep a world-space target below the surface. Releasing input arrests
// momentum, not depth. Never displace a diver through the bed or a stone.
export function swimHeight(p, w, level, height, verticalSpeed, dt, t) {
  // A stale ocean loadout must not refill air when crossing into a lake.
  const kit=w.kind==='sea'||p.kitWater===w.kind?p.kit:null, capacity=kit?.air||AIR_TIME;
  const wet = level - w.bed, stroking = p.speed > .22 && !p.bracing;
  const prone = p.floating || stroking || p.diving;
  p.swimMove = approach(p.swimMove, prone ? 1 : 0, 6, dt);
  const surface = level - surfaceDraft(height, p.swimMove, p.floating && !p.diving);
  let goal = surface, tilt = 0;
  if (p.diving) {
    p.airLeft = p.refilling ? Math.min(capacity, p.airLeft + dt*7) : Math.max(0, p.airLeft - dt*(1+(p.hazard||0)));
    p.pressure=!!kit && w.level-p.y-.98>=kit.limit;
    if(p.pressure)p.surfacing=true;
    // A deliberate down-key tap used to supply the whole plunge. Don't
    // keep driving a directional swimmer down after they turn or stop.
    const first = !p.directional && t - p.diveT < .38;
    if (p.airLeft <= 0 || wet < 1.48) p.surfacing = true;
    const speed = p.surfacing ? 2.55*(kit?.boost||1) : first && verticalSpeed <= 0 ? Math.min(-1.4, verticalSpeed) : verticalSpeed;
    p.subSpeed = approach(p.subSpeed, speed, speed ? 7 : 10, dt);
    // Ease out of a descent near the bed instead of alternating between
    // a vertical dive and a horizontal pose on consecutive frames.
    const bottom = Math.max(w.bed, w.top);
    const space = Math.max(0, (p.subY ?? p.y) - bottom);
    p.subSpeed = Math.max(p.subSpeed, -3.5 * space);
    tilt = Math.atan2(-p.subSpeed, Math.max(.46, p.speed));
    const ceiling = level - height * .98;
    if (Number.isFinite(w.ceiling)) {
      const limit = Math.max(bottom,w.ceiling - Math.max(1.77,2.03*height));
      if (p.subY + p.subSpeed*dt >= limit) {
        p.subY = limit; p.y = Math.min(p.y,limit);
        p.subSpeed = Math.min(p.subSpeed,0); tilt = 0;
      }
    }
    // A passing trough can dip below a hovering diver. Keep the mask
    // submerged without treating that wave as a command to surface.
    const rising = speed > 0;
    const targetTop = rising ? ceiling : Math.max(ceiling, w.level - height * .98);
    p.subY = clamp((p.subY ?? p.y) + p.subSpeed * dt, Math.min(bottom, targetTop), targetTop);
    if (p.subY <= bottom && p.subSpeed < 0) { p.subSpeed = 0; tilt = 0; }
    goal = Math.min(p.subY, ceiling);
    if (wet < 1.48 || bottom >= ceiling || (rising && p.subY >= ceiling - .13)) {
      p.diving = p.surfacing = false;
      p.diveLatch = true; p.diveHold = 0;
      p.subSpeed = tilt = 0; goal = surface;
    }
  } else {
    p.airLeft = Math.min(capacity, p.airLeft + dt * (capacity>AIR_TIME?30:5));
  }
  p.swimTilt = approach(p.swimTilt, tilt, 7, dt);
  // Include the outstretched hands when diving head-first.
  const reach = 1.3 * Math.abs(Math.sin(p.swimTilt));
  const floor = w.bed + height * Math.max(0, reach - .94);
  p.y = Math.max(floor, w.top, approach(p.y, goal, p.diving ? 14 : w.kind === 'sea' ? 17 : 8, dt));
  p.depth = p.diving ? Math.max(0, level - p.y - .98 * height) : 0;
  p.glide = stroking || Math.abs(p.subSpeed) > .28 ? .78 : Math.max(0, p.glide - dt);
}

export function stroke(p) {
  if (!p.diving) {
    if (p.floating) return 'swim_float';
    if (p.bracing || p.speed < .22) return 'swim_idle';
    return p.speed > 1.87 ? 'swim_sprint' : 'swim';
  }
  if (p.surfacing || p.subSpeed > .52) return 'swim_rise';
  if (p.subSpeed < -.52) return 'swim_dive';
  if (p.speed < .22) return p.glide ? 'swim_glide' : 'swim_hover';
  return p.speed > 1.78 ? 'swim_kick' : 'swim_under';
}

export function cycleRate(name, speed) {
  switch (name) {
    case 'swim_idle': return .42;
    case 'swim_float': return .28;
    case 'swim_glide': case 'swim_hover': return .37;
    case 'swim_dive': case 'swim_rise': return .87+.29*clamp(speed/2.8,0,1);
    case 'swim_kick': return clamp(.74+speed*.21,1.08,1.62);
    case 'swim_under': return clamp(speed / 2.06, .36, .88);
    default: return clamp(speed / 1.98, .42, 1.24);
  }
}
