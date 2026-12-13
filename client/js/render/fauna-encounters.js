// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Local encounters are choreography, not server population changes. The seeded paths are home ranges. An animal
// can leave its path to evade, follow or hunt, then travel back to it. Sensor ranges / speeds in metres and m/s.
// Values shared by the procedural vertex shader and the baked clip selector.
export const MODE = { rest: 0, walk: 1, run: 2, fly: 3, glide: 4, swim: 5, hop: 6, glow: 7 };
const raptors = ['hawk', 'owl', 'eagle'], land = ['fox', 'wolf', 'tiger', 'white-tiger', 'black-bear'];
const hunters = {
  // target list, acquisition radius, burst speed, pursuit limit, recovery
  hawk: [['rabbit', 'songbird'], 60, 18, 11, 28],
  owl: [['rabbit', 'songbird'], 34, 10, 6, 20],
  eagle: [['fish', 'rabbit'], 64, 21, 12, 36],
  gull: [['crab', 'reef-fish'], 24, 11, 5, 12],
  otter: [['fish'], 13, 3.6, 6, 12],
  alligator: [['duck', 'fish'], 16, 4.1, 7, 20],
  shark: [['reef-fish'], 32, 5.6, 8, 16],
  marlin: [['reef-fish'], 38, 8, 5, 10],
  dolphin: [['reef-fish'], 32, 7, 6, 13],
};
// Threats, detection distance, response to a player on foot, escape speed. Zeroes are intentional:
// mantas filter-feed; a whale, a jelly or a glowing insect isn't a generic predator or chase target.
const alarm = {
  rabbit: [[...land, ...raptors], 20, 14, 6.5],
  songbird: [[...land, ...raptors], 14, 8, 8], crow: [[...land, ...raptors], 13, 7, 9],
  parrot: [[...land, ...raptors], 15, 9, 9], 'gull-beach': [land, 10, 6, 7],
  duck: [[...land, 'alligator', 'eagle'], 10, 6, 2.1], swan: [[...land, 'alligator'], 10, 6, 1.6],
  flamingo: [land, 13, 8, 0], fish: [['alligator', 'otter', 'eagle'], 6, 3, 3.6],
  beaver: [land, 12, 7, 1.7], otter: [['alligator'], 9, 5, 2.4],
  crab: [['gull', 'gull-beach', 'crow'], 5, 4, 2.4],
  'reef-fish': [['shark', 'marlin', 'dolphin', 'gull'], 11, 3, 3.4],
  'sea-turtle': [['shark'], 11, 4, 1.6], butterfly: [['songbird'], 2, 1.6, 1.8],
};
const space = { duck: .88, swan: 1.8, beaver: 1.2, otter: 1.25, 'reef-fish': .42, dolphin: 2.4 };
const CELL = 64, key = (x, z) => x * 1048576 + z;
const sq = n => n * n;
const flyingHunter = id => raptors.includes(id) || id === 'gull';
const sameLake = (a, b) => a && b && a.x === b.x && a.z === b.z;
const isFresh = (a, b) => !!(a?.lake || a?.river) && !!(b?.lake || b?.river);

/** At 4 Hz. Only visible animals within local detail range decide; include a one-cell rim of neighbours.
 * References to prey last one scan only (serials carry attention across scans, never across respawns). */
let serial = 0;
export function sense(groups, herds, player, cam, now) {
  const bins = new Map(), actors = [];
  function add(id, m, a) {
    if (!m || m.hide || !(now - m.seen < .6)) return;
    const d2 = sq(cam.x - m.x) + sq(cam.z - m.z);
    if (d2 > 304 ** 2) return;
    const x = Math.floor(m.x / CELL), z = Math.floor(m.z / CELL), k = key(x, z);
    const item = { id, m, a, x, z };
    let row = bins.get(k);
    if (!row) bins.set(k, row = []);
    row.push(item);
    if (a && d2 < 240 ** 2 && (hunters[id] || alarm[id] || space[id])) actors.push(item);
  }
  for (const g of groups.values()) {
    if (g.leaving != null || g.shown == null || ['glow', 'drift', 'roam'].includes(g.sp.behaviour)) continue;
    for (const m of g.members) add(g.sp.fish ? 'fish' : g.sp.id, m, g.a);
  }
  for (const h of herds.values()) if (land.includes(h.sp.id)) for (const p of h.pos) add(h.sp.id, p, null);
  for (const { id, m, a, x, z } of actors) {
    const b = m.mind ||= {}, hunt = hunters[id], fear = alarm[id];
    b.at = now; b.sx = b.sz = 0;
    let prey, danger, dH = hunt ? sq(hunt[1]) : 0, dF = fear ? sq(fear[1]) : 0;
    if (fear && player) {
      const d = sq(player.x - m.x) + sq(player.z - m.z);
      if (d < sq(fear[2]) && (!Number.isFinite(player.y) || Math.abs(player.y - m.y) < 8)) {
        danger = player; dF = d;
      }
    }
    for (let i = x - 1; i <= x + 1; i++) for (let j = z - 1; j <= z + 1; j++) {
      const row = bins.get(key(i, j)); if (!row) continue;
      for (const q of row) {
        const n = q.m;
        if (n === m || (isFresh(a, q.a) && !sameLake(a.lake, q.a.lake) && !(a.pts && a.pts === q.a.pts) && !(a.riverId != null && a.riverId === q.a.riverId))) continue;
        const dx = m.x - n.x, dz = m.z - n.z, dy = Math.abs(m.y - n.y), d = dx * dx + dz * dz;
        if (q.id === id) {
          const gap = space[id];
          if (gap && d < gap * gap && dy < gap) {
            const force = gap / Math.max(.05, Math.sqrt(d)) - 1;
            b.sx += dx * force; b.sz += dz * force;
          }
          continue;
        }
        if (fear && d < dF && fear[0].includes(q.id) && dy < (flyingHunter(q.id) ? 16 : 6)) {
          danger = n; dF = d;
        }
        if (hunt && hunt[0].includes(q.id) && (!b.target || n.serial === b.target) &&
            d < dH && (flyingHunter(id) ? n.y < m.y + 2 : dy < 9)) { prey = n; dH = d; }
      }
    }
    if (danger) {
      if (!(now < b.until)) b.startle = now;
      const away = Math.atan2(m.z - danger.z, m.x - danger.x) + (m.r[2] - .5) * .9;
      b.fx = Math.cos(away); b.fz = Math.sin(away);
      b.until = now + .8 + m.r[1]; b.near = dF < 9;
    }
    if (!hunt) continue;
    // Abandon a lost quarry, a close pass or a failed chase. Finite attention and recovery prevent a
    // permanent chase, even if a school is pinned against a bank. No remote damage or despawns.
    if (b.target && (!prey || now >= b.end || now < b.until || (dH < 1.44 && Math.abs(prey.y - m.y) < 1.4))) {
      b.target = 0; b.cool = now + hunt[4] * (.8 + .4 * m.r[3]);
    }
    if (!prey || now < b.cool || now < b.until) continue;
    if (!b.target) {
      b.target = prey.serial ||= ++serial;
      b.attack = now; b.end = now + hunt[3];
    }
    b.tx = prey.x; b.tz = prey.z; b.ty = prey.y;
    b.stalk = id === 'alligator' && now - b.attack < 3 && dH > 8;
  }
  return actors.length;
}

export function turn(from, to, k) {
  if (from == null) return to;
  const d = to - from;
  return from + Math.atan2(Math.sin(d), Math.cos(d)) * k;
}

/** Resolve near-field motion after the home path. Use a speed-limited return, not a decaying offset added
 * to a fast orbit (which would drag a diving bird sideways at its full cruising speed). */
export function steer(g, m, dt, now, ground, isWater, sea) {
  const { sp, a } = g, id = sp.id, b = m.mind, kind = sp.behaviour;
  const fresh = a.lake || a.river, dry = kind === 'graze' || kind === 'scuttle';
  const wing = kind === 'flock' || kind === 'flutter' || flyingHunter(id);
  const active = b && now - b.at < .6, fleeing = active && now < b.until;
  const hunting = active && b.target && now < b.end && !fleeing;
  const spaceOut = active && (b.sx || b.sz);
  const prev = now - m.seen < .6;
  let x = m.x, z = m.z, y = m.y, speed = 0, dive = false;
  const grounded = dry || kind === 'wade';
  // River encounters are resolved in course space. Seeking the next
  // point again here made an animal orbit its own moving waypoint.
  const riverSwimmer = a.river && kind === 'swim';
  const maxTurn = dt * (riverSwimmer ? 1.35 : grounded ? 14 : wing || kind === 'school' ? 10 : 7);
  let course;
  if (prev && !riverSwimmer && (hunting || fleeing || spaceOut || m.returning)) {
    const px = m.px, pz = m.pz, py = m.py;
    if (fleeing) {
      const stand = id === 'flamingo' || (id === 'swan' && !b.near && now < b.startle + 1.25);
      const freeze = id === 'rabbit' && !b.near && now < b.startle + .38;
      speed = freeze || stand ? 0 : alarm[id][3];
      let fx = b.fx, fz = b.fz;
      // A fleeing swimmer reaching the bank curves along it. Pick the escape side once per
      // encounter; repeatedly projecting the same outward vector onto a circle caused reversals.
      if (speed && a.lake) {
        const L = a.lake, radius = Math.hypot(px - L.x, pz - L.z);
        if (radius > L.r - Math.min(L.r * .3, speed * .62) && radius > 0) {
          const nx = (px - L.x) / radius, nz = (pz - L.z) / radius;
          if (nx * fx + nz * fz > -.12) {
            if (m.bankAt !== b.startle) {
              m.bankAt = b.startle;
              m.along = nx * fz - nz * fx > 0 ? 1 : -1;
            }
            fx = -.98 * m.along * nz - .19 * nx; fz = .98 * m.along * nx - .19 * nz;
          }
        }
      }
      x = px + fx * speed; z = pz + fz * speed;
      m.action = speed ? 'flee' : 'alert';
      if (stand) m.yaw = Math.atan2(b.fz, -b.fx);
      if (dry) {
        m.mode = speed ? (id === 'rabbit' ? MODE.hop : MODE.run) : MODE.rest;
        m.rate = speed ? 2.35 : .85;
      }
      if (kind === 'wade') m.mode = MODE.rest;
      if (wing) { y = Math.max(y, ground(px, pz) + (id === 'butterfly' ? 1.25 : 8)); m.mode = MODE.fly; }
      if (id === 'beaver' || id === 'otter') y = m.surface - .62;
      if (id === 'sea-turtle') y = Math.min(y, sea - 1.5);
      m.vigor = speed ? 1.85 : .66;
    } else if (hunting) {
      dive = flyingHunter(id);
      x = b.tx; z = b.tz;
      speed = b.stalk ? .62 : hunters[id][2];
      y = dive ? b.ty + .48 : fresh ? m.surface - (b.stalk ? .14 : .06) : Math.min(sea - .45, b.ty);
      m.action = dive ? 'swoop' : b.stalk ? 'stalk' : 'chase';
      if (dive) {
        // A high bird banks around its target while dropping. Otherwise it arrives overhead in
        // two seconds and hangs there vertically for the rest of a hundred-metre descent.
        const spiral = Math.min(1, Math.max(0, (py - y - 5) / 25));
        const side = m.r[0] > .5 ? 1 : -1;
        const angle = Math.atan2(pz - z, px - x) + side * 1.1;
        x += Math.cos(angle) * spiral * 19; z += Math.sin(angle) * spiral * 19;
        m.mode = MODE.glide; m.roll = .58 * spiral * side;
      }
      m.vigor = b.stalk ? .6 : 1.8;
    } else {
      speed = Math.max(1.25, sp.speed * 1.65);
      if (dry && m.returning) { m.mode = id === 'rabbit' ? MODE.hop : MODE.run; m.rate = 2.3; m.action = 'return'; }
      if (wing && m.returning) { m.mode = MODE.fly; m.action = 'climb'; }
    }
    if (spaceOut && !hunting && !fleeing) {
      x += b.sx * .55; z += b.sz * .55;
    }
    const dx = x - px, dz = z - pz, dist = Math.hypot(dx, dz), step = Math.min(dist, speed * dt);
    if (step && !grounded && m.heading != null) {
      // Steer the path, not just the mesh. Brake through a hairpin rather than flying or
      // swimming sideways while the displayed heading catches the proposed direction.
      const delta = turn(m.heading, Math.atan2(-dz, dx), 1) - m.heading;
      course = m.heading + Math.max(-maxTurn, Math.min(maxTurn, delta));
      const along = step * Math.max(wing ? .32 : .08, Math.cos(delta));
      x = px + along * Math.cos(course); z = pz - along * Math.sin(course);
    } else if (dist) { x = px + dx * step / dist; z = pz + dz * step / dist; }
    // Do not jump the bank, dive into the bottom or pursue from one pond to the next.
    if (a.lake) {
      const L = a.lake, radius = Math.hypot(x - L.x, z - L.z);
      if (radius > L.r) { x = L.x + (x - L.x) * L.r / radius; z = L.z + (z - L.z) * L.r / radius; }
    }
    if (a.river) {
      const offset = Math.hypot(x - m.x, z - m.z);
      if (offset > a.w * .11) { x = m.x + (x - m.x) * a.w * .11 / offset; z = m.z + (z - m.z) * a.w * .11 / offset; }
    }
    if ((dry && isWater(x, z)) || (kind === 'wade' && (sea - ground(x, z) < .1 || sea - ground(x, z) > .45)) ||
        (!fresh && !dry && !wing && kind !== 'wade' && sea - ground(x, z) < (id === 'dolphin' ? 4 : 1))) {
      x = px; z = pz;
    }
    m.returning = Math.hypot(x - m.x, z - m.z) > .03;
    if ((x - px) ** 2 + (z - pz) ** 2 > 1e-7 && (hunting || fleeing || m.returning)) m.yaw = Math.atan2(pz - z, x - px) + (id === 'crab' ? Math.PI / 2 : 0);
    m.x = x; m.z = z;
    if (dry || kind === 'wade') m.y = ground(x, z);
    else {
      const rise = dt * (dive ? speed * 1.2 : wing ? Math.max(3, sp.speed * .8) : 2.5);
      if (wing && (dive || fleeing || m.returning)) {
        y = Math.max(y, ground(x, z) + .12, sea + .12);
        const pitch = Math.atan2(Math.max(-rise, Math.min(rise, y - py)), Math.max(speed * dt, .01));
        m.pitch = Math.max(-.92, Math.min(.6, pitch));
      }
      m.y = py + Math.max(-rise, Math.min(rise, y - py));
      if (wing && (dive || fleeing || m.returning)) m.y = Math.max(m.y, ground(x, z) + .12, sea + .12);
      if (!fresh && !wing) m.y = Math.max(m.y, ground(x, z) + .28);
      if (Math.abs(m.y - y) > .03) m.returning = true;
    }
  }
  // Resolve travel AFTER the bank/shore checks. A blocked animal must not keep running in place.
  const dx = m.x - m.px, dz = m.z - m.pz;
  m.travel = prev && dt > 0 ? Math.hypot(dx, dz) : 0;
  if (m.travel > .00001 && kind !== 'drift') {
    const target = Math.atan2(-dz, dx) + (id === 'crab' ? Math.PI / 2 : 0);
    const delta = turn(m.heading, target, 1) - (m.heading ?? target);
    const bound = riverSwimmer ? Math.min(maxTurn, m.travel * 2.25) : maxTurn;
    m.yaw = (m.heading ?? target) + Math.max(-bound, Math.min(bound, delta));
    if (grounded && Math.abs(delta) > maxTurn) {
      // Pivot first. Never draw a rabbit hopping backwards to its next patch.
      m.x = m.px; m.z = m.pz; m.y = m.py; m.travel = 0; m.returning = true;
    }
  } else if (riverSwimmer && prev && m.heading != null) m.yaw = m.heading;
  else m.yaw = course ?? turn(prev ? m.heading : null, m.yaw, 1 - Math.exp(-dt * (grounded ? 14 : 7)));
  if (grounded && !m.travel) m.mode = MODE.rest;
  const pace = prev && dt > 0 ? m.travel / dt : sp.speed;
  m.pace = prev && m.pace != null ? m.pace + (pace - m.pace) * (1 - Math.exp(-dt * 10)) : pace;
  m.px = m.x; m.py = m.y; m.pz = m.z; m.seen = now; m.heading = m.yaw;
}
