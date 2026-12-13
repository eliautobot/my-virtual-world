// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A transient event, not a second physics world. Rigid contacts come from
// the chassis solver. Small movable items use the same grid as the street
// renderer. A car travelling at the speed limit moves <1 metre per step.
import { GROUND_Y } from './constants.js';
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const kinds = ['wall', 'tree', 'car', 'pole', 'bin', 'hydrant', 'person', 'player'];
export const isWalker = (k) => k === 'person' || k === 'player';
export const isProp = (k) => k === 'pole' || k === 'bin' || k === 'hydrant';
export const hitStrength = (s) => Math.sqrt(clamp((s - 0.48) / 20, 0, 1));

// One optional compact row on a pose with an impact. No per-frame field.
export function hitRow(h) {
  const cm = (n) => Math.round(n * 100);
  return [
    kinds.indexOf(h.kind),
    h.target,
    cm(h.x),
    cm(h.y),
    cm(h.z),
    Math.round(Math.atan2(h.nz, h.nx) * 1000),
    Math.round(h.speed * 10),
    h.scrape ? 1 : 0,
  ];
}
export function fromHitRow(id, a) {
  if (!Array.isArray(a) || a.length !== 8 || !a.every(Number.isSafeInteger)) return null;
  const [k, target, x, y, z, angle, speed, scrape] = a;
  if (
    !kinds[k] ||
    target < 0 ||
    target > 0xffffffff ||
    Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > 1100000 ||
    Math.abs(angle) > 3142 ||
    speed < 5 ||
    speed > 650 ||
    (scrape !== 0 && scrape !== 1)
  )
    return null;
  return {
    id,
    kind: kinds[k],
    target,
    x: x * 0.01,
    y: y * 0.01,
    z: z * 0.01,
    nx: Math.cos(angle * 0.001),
    nz: Math.sin(angle * 0.001),
    speed: speed * 0.1,
    scrape: !!scrape,
  };
}
// Distance from a sample to any side of a yawed rectangle. Includes corners.
export function shellDistance(c, r, p) {
  const co = Math.cos(c.yaw),
    si = Math.sin(c.yaw),
    dx = p.x - c.x,
    dz = p.z - c.z;
  const x = Math.abs(co * dx - si * dz) - r.halfLength,
    z = Math.abs(si * dx + co * dz) - r.halfWidth;
  return Math.hypot(Math.max(0, x), Math.max(0, z)) + Math.min(0, Math.max(x, z));
}

// A short, off-centre impulse preserves the existing steering, suspension
// and angular momentum. Never pull the car forward or add vertical speed.
function yieldAt(v, h) {
  const a = v.body.linvel(),
    closing = a.x * h.nx + a.z * h.nz;
  if (closing <= 0) return;
  const weight = { bin: 22, pole: 185, hydrant: 340, person: 66, player: 66 }[h.kind];
  const j = Math.min(v.mass * closing * 0.44, weight * Math.min(28, closing));
  const p = v.body.translation();
  v.body.applyImpulseAtPoint({ x: -h.nx * j, y: 0, z: -h.nz * j }, { x: h.x, y: p.y - 0.085, z: h.z }, true);
}
function emit(v, h, other) {
  const t = v.elapsed,
    key = h.kind + ':' + (h.kind === 'wall' ? other : h.target);
  const last = (v.impactTimes ??= new Map());
  const old = last.get(key);
  if (old && t - old.time < (h.scrape ? 0.62 : old.soft ? 1.15 : 0.37)) return;
  if (last.size >= 32) last.delete(last.keys().next().value);
  const soft = isWalker(h.kind) || isProp(h.kind);
  last.set(key, { time: t, soft });
  const pending = (v.impacts ??= []);
  if (pending.length < 4) pending.push(h);
}

function street(v, layout, yaw, p, vx, vz) {
  const length = v.halfLength,
    width = v.halfWidth,
    co = Math.cos(yaw),
    si = Math.sin(yaw);
  const base = p.y - v.radius - 0.18;
  if (base > GROUND_Y + 6.7 || base < -2) return;
  const r = Math.hypot(length, width) + 0.4;
  layout.index.near(p.x, p.z, r, (o) => {
    if (base + 0.18 > GROUND_Y + o.top || layout.fallen?.has(o.id + 1)) return;
    const dx = o.x - p.x,
      dz = o.z - p.z,
      x = co * dx - si * dz,
      z = si * dx + co * dz;
    const a = Math.abs(x) - length,
      b = Math.abs(z) - width;
    if (a > o.r || b > o.r || Math.max(0, a) ** 2 + Math.max(0, b) ** 2 > o.r ** 2) return;
    const until = (v.itemContacts ??= new Map()),
      last = until.get(o.id);
    if (until.size >= 48 && last === undefined) until.delete(until.keys().next().value);
    until.set(o.id, v.elapsed);
    if (last !== undefined && v.elapsed - last < (o.kind === 'bin' ? 7 : o.kind === 'pole' ? 12 : 1.2)) return;
    // Use the approaching face rather than centre-to-centre. A side touch
    // against the back door should not brake like a frontal impact.
    const nx = a >= b ? co * Math.sign(x) : si * Math.sign(z),
      nz = a >= b ? -si * Math.sign(x) : co * Math.sign(z);
    const direct = nx * vx + nz * vz,
      speed = Math.hypot(vx, vz);
    if (speed < 0.65 || direct < -0.1) return;
    const rake = direct < 0.45 * speed;
    const h = {
      id: +v.id,
      kind: o.kind,
      target: o.id,
      x: o.x,
      y: Math.min(p.y, GROUND_Y + o.top),
      z: o.z,
      nx: rake ? vx / speed : nx,
      nz: rake ? vz / speed : nz,
      speed: rake ? speed * 0.34 : direct,
      scrape: false,
    };
    if (h.speed >= 0.6) emit(v, h);
  });
}

// The wheels' suspension rays are not impacts. Only lateral chassis
// manifolds with closing impulse or sustained sliding count. The centroid
// of the contact patch avoids choosing an arbitrary bumper corner.
function rigid(v, other, m, flip, vx, vz) {
  if (!m.numSolverContacts()) return;
  const n = m.normal(),
    mag = Math.hypot(n.x, n.z);
  if (mag < 0.56) return;
  const nx = (n.x * (flip ? -1 : 1)) / mag,
    nz = (n.z * (flip ? -1 : 1)) / mag;
  const kind = other.hitKind || 'wall',
    target = other.hitId || 0;
  let x = 0,
    y = 0,
    z = 0,
    count = 0,
    impulse = 0;
  for (let i = 0; i < m.numSolverContacts(); i++) {
    if (m.solverContactDist(i) > 0.012) continue;
    const p = m.solverContactPoint(i);
    x += p.x;
    y += p.y;
    z += p.z;
    count++;
  }
  if (!count) return;
  x /= count;
  y /= count;
  z /= count;
  const closing = nx * vx + nz * vz,
    slide = Math.abs(vx * nz - vz * nx);
  const walker = isWalker(kind);
  if (walker) {
    const last = (v.walkerContacts ??= new Map()),
      key = kind + target,
      prior = last.get(key);
    if (last.size >= 32 && !last.has(key)) last.delete(last.keys().next().value);
    last.set(key, v.elapsed);
    if ((prior != null && v.elapsed - prior < 0.8) || closing < 0.5) return;
  } else {
    for (let i = 0; i < m.numContacts(); i++) impulse += Math.abs(m.contactImpulse(i));
  }
  const dv = impulse / v.mass;
  const scrape = !walker && dv < 1.45 && slide > 2.6 && Math.abs(closing) < slide * 0.43;
  const speed = walker ? closing : scrape ? slide * 0.48 : Math.max(dv, kind === 'car' && dv > 0.4 ? closing * 0.65 : 0);
  if (speed < 0.62 || (!walker && !scrape && dv < 0.48)) return;
  emit(v, { id: +v.id, kind, target, x, y, z, nx, nz, speed: Math.min(65, speed), scrape }, other.handle);
}

export function afterContacts(physics, v, layout, notify) {
  if (!v || v.body.isSleeping()) return;
  const vx = v.approachX,
    vz = v.approachZ;
  if (layout && vx * vx + vz * vz > 0.42) street(v, layout, v.yaw, v.body.translation(), vx, vz);
  physics.contactPairsWith(v.collider, (other) => {
    if (other.hitKind === 'floor') return;
    physics.contactPair(v.collider, other, (m, flip) => rigid(v, other, m, flip, vx, vz));
  });
  // Do not mutate the collider collection or send messages from inside
  // Rapier's WASM narrow-phase callback.
  if (v.impacts?.length) {
    for (const h of v.impacts) {
      if (isWalker(h.kind) || isProp(h.kind)) yieldAt(v, h);
      notify?.(h);
    }
    v.impacts.length = 0;
  }
}
export function beforeContacts(v) {
  const vel = v.body.linvel();
  v.approachX = vel.x;
  v.approachZ = vel.z;
}
export function tagObstacle(col, key) {
  col.hitKind = key[0] === 'p' ? 'player' : key[0] === 'c' ? 'car' : 'person';
  col.hitId = Number(key.replace(/^[a-z]:?/, '')) || 0;
  // Keep an actual capsule (including for exits and narrow-phase contacts)
  // but do not give a walking character the mass of a concrete barrier.
  if (col.hitKind !== 'car') col.setSolverGroups(0);
  return col;
}

// Signed compact identities used only for transient street state. Negative
// values are trees; positive ones are light poles. Zero is never a valid id.
export const streetCode = (kind, id) => (kind === 'tree' ? -1 - id : kind === 'pole' ? 1 + id : 0);
export function breakable(street, code) {
  if (!Number.isSafeInteger(code) || !code || !street) return null;
  if (code > 0) {
    const p = street.items[code - 1];
    return p?.kind === 'pole' ? { x: p.x, z: p.z, threshold: 8, life: 60000 } : null;
  }
  const t = street.trees[-1 - code];
  // The same scale as the street mesh. Unscaled and mature trees stay solid.
  if (!t || !(t[3] > 0 && t[3] < 1)) return null;
  return { x: t[0], z: t[1], threshold: 9 + 18 * (t[3] - 0.85), life: 90000 };
}
export function setFallen(street, code, down) {
  if (!street?.fallen || street.fallen.has(code) === down) return;
  if (code < 0) street.colliders[-1 - code]?.setEnabled(!down);
  if (down) street.fallen.add(code);
  else street.fallen.delete(code);
}
export function matchFallen(street, down) {
  if (!street?.fallen) return;
  for (const key of street.fallen) if (!down.has(key)) setFallen(street, key, false);
  for (const key of down.keys()) if (breakable(street, key)) setFallen(street, key, true);
}
