// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Ambient freshwater life. All id, length and mesh references come from fishing.
// No catches, inventories or server populations are created by a camera visit.
import { speciesOf } from '/shared/fish-species.js';
import { lakeShore } from '/shared/terrain.js';

const TAU = 2 * Math.PI;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
const mod = (x, n) => ((x % n) + n) % n;
const ease = (v, target, dt, rate) => v + (target - v) * (1 - Math.exp(-dt * rate));

// Two straight runs with real semicircular returns, parameterized by
// distance. An elongated ellipse nearly stopped at each tip, then spun its
// tangent through 180 degrees with the following animals piled on top.
function circuit(distance, run, radius) {
  const arc = Math.PI * radius, half = run + arc, d = mod(distance, 2 * half);
  const sign = d < half ? 1 : -1, s = d % half;
  const a = Math.max(0, s - run) / radius;
  return {
    along: sign * (Math.min(s, run) - run / 2 + radius * Math.sin(a)),
    side: -sign * radius * Math.cos(a), u: sign * Math.cos(a), v: sign * Math.sin(a)
  };
}

// Course distance s and a smooth downstream frame for each bank offset.
function alongRiver(st, s) {
  const P = st.pts; let k = 1; while (k < P.length - 1 && P[k].s < s) k++;
  const a = P[k - 1], b = P[k], u = clamp((s - a.s) / Math.max(1e-3, b.s - a.s), 0, 1);
  const before = P[k - 2] || a, after = P[k + 1] || b;
  const dx = (b.x - before.x) * (1 - u) + (after.x - a.x) * u;
  const dz = (b.z - before.z) * (1 - u) + (after.z - a.z) * u;
  const n = Math.hypot(dx, dz) || 1;
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u, dx: dx / n, dz: dz / n };
}

export function riverSwim(g, m, i, t, dt, now, hash) {
  const { a, sp } = g, b = m.mind, aware = b && now - b.at < .6;
  const flee = aware && b.until > now, chase = !flee && aware && b.target && b.end > now;
  const radius = Math.min(4, a.w * .24), run = a.s1 - a.s0 - 2 * radius;
  // React inside the watercourse instead of chasing a point that can be
  // directly behind or on the other bank. The group catches up gradually.
  const ahead = chase && (b.tx - m.px) * Math.cos(m.heading) - (b.tz - m.pz) * Math.sin(m.heading) > 0;
  m.lead = ease(m.lead || 0, flee ? 4 : ahead ? 3 : 0, dt, flee || ahead ? .46 : .05);
  const phase = hash(g.key, 5) * (run + Math.PI * radius) * 2;
  const p = circuit(t * sp.speed + phase - i * Math.max(1.55, 1.8 * sp.size) + m.lead, run, radius);
  const q = alongRiver(a, (a.s0 + a.s1) * .5 + p.along);
  const side = flee ? b.fz * q.dx - b.fx * q.dz : chase ? (b.tz - m.pz) * q.dx - (b.tx - m.px) * q.dz : 0;
  m.evade = ease(m.evade || 0, clamp(side, -1, 1) * .07 * a.w, dt, 1.2);
  const off = p.side + m.evade + (hash(g.key, 6) - .5) * a.w * .10 + (m.r[0] - .5) * .38;
  m.x = q.x - q.dz * off; m.z = q.z + q.dx * off; m.y = q.y;
  m.yaw = Math.atan2(-q.dz * p.u - q.dx * p.v, q.dx * p.u - q.dz * p.v);
  return flee ? 'flee' : ahead ? 'chase' : null;
}

function species(fish, group, speed) {
  const { len, name } = speciesOf(fish);
  return { id: 'fresh-' + fish, fish, name, group, speed, size: len[1] / 100, min: len[0] / 100,
    behaviour: 'freshwater', model: 'reeffish', colors: ['#ffffff'], asset: '/assets/fish/' + fish + '/' + fish + '.json' };
}
const perch = species('perch', [5, 8], .43), bluegill = species('bluegill', [4, 7], .32);
const bass = species('largemouth', [1, 1], .5), pike = species('pike', [1, 1], .49);
const rainbow = species('rainbow', [2, 4], .62), brook = species('brook', [3, 5], .48);
const riverBass = species('smallmouth', [1, 2], .52);

// A bridge occupies the walking surface, not the riverbed.
function bed(I, x, z) {
  return I.roads?.deckAt(x, z) != null ? I.belowDeck(x, z) : I.height(x, z);
}

const reachCache = new WeakMap();
function reaches(R) {
  if (reachCache.has(R)) return reachCache.get(R);
  const out = [], P = R.pts;
  let next = 8;
  for (let j = 1; j + 1 < P.length; j++) {
    const q = P[j];
    if (q.s < next || q.w < 3.2) continue;
    const a = P[j - 1], b = P[j + 1], span = b.s - a.s;
    if (span < .1 || Math.abs(a.y - b.y) > span * .065) continue;
    const n = Math.hypot(b.x - a.x, b.z - a.z);
    if (!n) continue;
    out.push({ river: true, riverId: R.id, x: q.x, y: q.y, z: q.z, w: q.w, s: q.s,
      dx: (b.x - a.x) / n, dz: (b.z - a.z) / n });
    next = q.s + 19;
  }
  reachCache.set(R, out);
  return out;
}

// Stable sites on the actual water, not camera-relative spawns. Only nearby
// sites request models. Avoid streams over cliffs, ice and plunge foam.
export function fishingSites(I, cam, quality, level, seed, hash) {
  if (!I?.waterAt || level === 'off') return [];
  const low = quality === 'low', fewer = level === 'fewer';
  const range = low ? 50 : quality === 'medium' ? 70 : 90;
  const limit = fewer ? 3 : low ? 5 : quality === 'medium' ? 8 : 11;
  const sites = [];
  function consider(key, sp, a) {
    const d = Math.hypot(a.x - cam.x, a.y - cam.y, a.z - cam.z);
    if (d > range) return;
    sites.push({ key, sp, a, d });
  }
  for (const R of I.rivers || []) for (const a of reaches(R)) {
    if (Math.abs(a.x - cam.x) > range || Math.abs(a.z - cam.z) > range) continue;
    const key = seed + ':run:' + R.id + ':' + Math.round(a.s), u = hash(key, 31);
    consider(key, u < .42 ? rainbow : u < .81 ? brook : riverBass, a);
  }
  for (const L of I.lakes || []) {
    if (L.pool || L.frozen || L.r < 3 || Math.abs(cam.y - L.level) > range) continue;
    if (Math.hypot(L.x - cam.x, L.z - cam.z) > L.r * 1.2 + range) continue;
    const base = seed + ':shoal:' + L.x + ':' + L.z;
    const bands = Math.max(1, Math.ceil(L.r / 31));
    for (let h = 0; h < bands; h++) {
      const r = L.r * (.76 - (h + .16) * .76 / bands);
      if (Math.abs(Math.hypot(cam.x - L.x, cam.z - L.z) - r) > range + .16 * r) continue;
      const n = L.r < 12 ? 1 : Math.max(2, Math.round(TAU * r / 24));
      for (let i = 0; i < n; i++) {
        const key = base + ':' + h + ':' + i, angle = TAU * (i / n + hash(base, h));
        const dx = Math.cos(angle), dz = Math.sin(angle);
        const radius = n === 1 ? 0 : r * lakeShore(L, angle);
        const u = hash(key, 48);
        const sp = u < .37 || n === 1 ? perch : u < .69 ? bluegill : u < .91 || L.r < 30 ? bass : pike;
        consider(key, sp, { x: L.x + dx * radius, y: L.level, z: L.z + dz * radius,
          dx: -dz, dz: dx, lake: L, radius: Math.min(3.3, L.r * (n === 1 ? .37 : .10)) });
      }
    }
  }
  sites.sort((a, b) => a.d - b.d);
  const wanted = [];
  for (const item of sites) {
    const { a, sp } = item, h = bed(I, a.x, a.z), w = I.waterAt(a.x, a.z, h);
    if (!w || w.kind !== (a.river ? 'river' : 'lake') || w.level - h < Math.max(.42, sp.size * .55)) continue;
    wanted.push(item);
    if (wanted.length >= limit) break;
  }
  return wanted;
}

export function waterColumn(T, x, z) {
  const fluid = T.rivers?.fluid;
  // The active river simulation can diverge from the generated surface.
  // null is deliberately dry; only undefined lies outside its current patch.
  const local = fluid?.regional ? fluid.waterAt(x, z) : undefined;
  if (local !== undefined) return local;
  const I = T.ground.island, h = bed(I, x, z), w = I.waterAt(x, z, h);
  if (w) return { ...w, depth: w.level - h };
  return null;
}

// A few predators share a productive reach with juveniles. Reuse the
// validated water site, without changing the seeded species of other groups.
export function forageSite(site,hash){
  const {key,a,sp}=site;
  if(!['largemouth','pike','smallmouth'].includes(sp.fish) || hash(key,73)>.77)return;
  const food=a.river?brook:hash(key,74)<.5?bluegill:perch;
  return {...site,key:key+':forage',sp:food};
}

// Tide-independent, loosely staggered schools. The same stroke travels
// along the group with a lag; separate phases for fins, depth and feeding.
export function swimFish(g, m, i, t, dt, now, T, hash) {
  const { a, sp } = g, r = m.r, b = m.mind;
  const length = m.length ??= sp.min + (sp.size - sp.min) * (.12 + .85 * r[3] ** .85);
  const phase = TAU * hash(g.key, 71), lag = i * .29 + r[1] * .11;
  const alarm = b?.until > now && now - b.at < .6;
  m.alarm = ease(m.alarm || 0, alarm ? 1 : 0, dt, alarm ? 5 : 1.25);
  const burst = Math.max(0, Math.cos(t * .91 + phase - lag)) ** 6;
  const old = now - m.seen < .6;
  let u, v, vx, vz, pace;
  if (a.river) {
    // Face upstream even when easing backwards. Short feeding dashes
    // interrupt station holding; stagger the trailing pockets downstream.
    const beat = .61 * t + phase - lag, strike = Math.max(0, Math.sin(beat * .63)) ** 6;
    u = (i - (g.members.length - 1) * .5) * (sp.size + .58) + .72 * Math.sin(beat) - 1.16 * strike;
    v = Math.min(a.w * .23, 2) * ((r[0] - .5) * 1.18 + .21 * Math.sin(.8 * beat + r[2] * TAU));
    vx = -1; vz = .18 * Math.cos(.8 * beat + r[2] * TAU) + .1 * Math.sin(beat);
    pace = sp.speed * (.65 + .44 * burst + .5 * strike);
  } else {
    const solo = sp.group[1] === 1;
    const radius = a.radius, run = radius * (solo ? 2.55 : 1.8);
    // Bass and pike pause between lunges. Integrate the speed curve
    // analytically so a frame drop can't jump the school to another path.
    const effort = solo ? .87 : .28, freq = solo ? .52 : .81;
    const stroke = freq * t + phase - lag;
    const speed = sp.speed * (1 + effort * Math.sin(stroke));
    const dist = t * sp.speed + phase * radius - i * (sp.size + .28) -
      sp.speed * effort / freq * Math.cos(stroke);
    const p = circuit(dist, run, radius);
    const stagger = solo ? 0 : (i % 2 ? 1 : -1) * .14;
    const weave = radius * (stagger + (r[0] - .5) * .28) + .11 * Math.sin(t * .63 + TAU * r[2]);
    u = p.along - weave * p.v; v = p.side + weave * p.u;
    vx = p.u; vz = p.v; pace = speed;
  }
  const away = alarm ? b.fx * a.dx + b.fz * a.dz : 0;
  const across = alarm ? b.fz * a.dx - b.fx * a.dz : 0;
  m.dash = ease(m.dash || 0, away * 1.55, dt, alarm ? 2.1 : .56);
  m.dodge = ease(m.dodge || 0, across * Math.min(.85, a.river ? .12 * a.w : .5 * a.radius), dt, alarm ? 2.1 : .56);
  u += m.dash; v += m.dodge;
  const x = a.x + a.dx * u - a.dz * v, z = a.z + a.dz * u + a.dx * v;
  if (!(now < m.sampleAt) || m.column?.depth < .9 || Math.hypot(x - m.wx, z - m.wz) > .18) {
    m.column = waterColumn(T, x, z);
    m.sampleAt = now + .11 + .06 * r[1]; m.wx = x; m.wz = z;
  }
  const w = m.column, half = length * .33 + .045;
  if (!w || !Number.isFinite(w.level) || w.kind === 'sea' || !(w.depth >= half * 2 + .06)) { m.hide = true; return; }
  const current = w.current;
  if (a.river && current) {
    const flow = Math.hypot(current.x, current.z);
    pace += Math.min(.54, flow * .28);
    vz -= clamp((current.z * a.dx - current.x * a.dz) * .32, -.44, .44);
  }
  const holding = Math.min(w.depth * .44, .34 + r[2] * .58 + length * .26);
  const depth = clamp(holding + .13 * Math.sin(t * .63 + TAU * r[0]) + m.alarm * .57 - burst * .09, half, w.depth - half);
  const y = clamp(old ? ease(m.y, w.level - depth, dt, 5) : w.level - depth, w.level - w.depth + half, w.level - half);
  let yaw = Math.atan2(-a.dz * vx - a.dx * vz, a.dx * vx - a.dz * vz);
  if (old && (!a.river || alarm) && Math.hypot(x - m.x, z - m.z) > .001) yaw = Math.atan2(m.z - z, x - m.x);
  const delta = old ? clamp(Math.atan2(Math.sin(yaw - m.yaw), Math.cos(yaw - m.yaw)), -dt * 2.1, dt * 2.1) : 0;
  m.roll = m.bank = ease(m.bank || 0, clamp(-.2 * delta / Math.max(.01, dt), -.21, .21), dt, 5);
  m.pitch = m.tilt = ease(m.tilt || 0, old ? clamp(Math.atan2(y - m.y, Math.max(.01, pace * dt)), -.29, .29) : 0, dt, 5);
  m.yaw = old ? m.yaw + delta : yaw; m.x = x; m.y = y; m.z = z;
  m.action = alarm ? 'flee' : a.river ? 'hold' : burst > .65 ? 'forage' : 'swim';
  m.vigor = .62 + .64 * burst + m.alarm; m.rate = 1.6;
  m.pace = pace + 1.4 * m.alarm; m.seen = now;
}
