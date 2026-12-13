// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Shared land wildlife. 'graze' is the catalogue's movement family, not a diet.
// Decide from one snapshot, across region edges, before moving any herd. Only
// identifiers and clocks survive a decision; sleeping herds need no unregister.
import { activeAt } from '../../shared/species.js';

// Weighted by repetition. A new shared species still has ordinary grazing
// behaviour; playful species keep their own simulation entirely.
const habits = new Map(Object.entries({
  deer: ['browse', 'graze', 'browse', 'alert', 'groom'],
  'elder-deer': ['browse', 'guard', 'guard', 'sniff', 'graze'],
  moose: ['browse', 'browse', 'sniff', 'rest', 'guard'],
  'wild-boar': ['root', 'sniff', 'root', 'groom', 'root'],
  goat: ['browse', 'graze', 'guard', 'browse', 'groom'],
  horse: ['graze', 'graze', 'sniff', 'groom', 'alert'],
  cow: ['graze', 'graze', 'rest', 'graze', 'groom'],
  bull: ['guard', 'graze', 'sniff', 'guard', 'rest'],
  sheep: ['graze', 'graze', 'graze', 'rest', 'alert'],
  chicken: ['peck', 'peck', 'groom', 'peck', 'sniff'],
  rooster: ['guard', 'peck', 'guard', 'peck', 'groom'],
  'black-bear': ['sniff', 'root', 'groom', 'browse', 'rest'],
  wolf: ['sniff', 'guard', 'mark', 'groom', 'rest'],
  tiger: ['guard', 'sniff', 'groom', 'mark', 'rest'],
  'white-tiger': ['sniff', 'mark', 'guard', 'rest', 'groom'],
}));
const pack = { family: 'wolf', range: 172, chase: 52, burst: 12, prey: new Set(['deer', 'sheep', 'wild-boar', 'goat', 'moose']) };
const cat = { family: 'tiger', range: 135, chase: 24, burst: 7, prey: new Set(['deer', 'sheep', 'wild-boar', 'goat']) };
const hunters = new Map([['wolf', pack], ['tiger', cat], ['white-tiger', cat]]);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const dawn = hour => hour >= 5.5 && hour < 7;
const dusk = hour => hour >= 17 && hour < 20;
const night = hour => hour >= 20 || hour < 5.5;

export function pauseActivity(H, p, hour, r, now) {
  const id = H.sp.id;
  if (id === 'wolf' && night(hour) && r < 0.11 && !(now < H.nextCall)) {
    H.nextCall = now + 50;
    return 'call';
  }
  if (id === 'black-bear' && H.spot && dist(H.spot, p) - H.spot.r < 9 && r < 0.75) return 'fish';
  // Stagger bedding, including among members of the same flock. Nocturnal
  // foragers and hunters are more likely to lie up in the middle of the day.
  const late = hunters.has(id) || id === 'wild-boar';
  if (r < (late ? (night(hour) || dawn(hour) || dusk(hour) ? 0.025 : 0.23) : (night(hour) ? 0.38 : 0.035))) return 'sleep';
  const a = habits.get(id) || ['graze', 'alert', 'rest'];
  return a[Math.floor(((r * 5) % 1) * a.length)];
}

// Grid of actual member positions (an anchor can be far away during flight).
// Search cost depends on local neighbours rather than everyone on the island.
class Neighbours {
  cells = new Map();
  add(p) {
    const k = Math.floor(p.x / 96) + ',' + Math.floor(p.z / 96);
    let a = this.cells.get(k);
    if (!a) this.cells.set(k, a = []);
    a.push(p);
  }
  scan(p, radius, visit) {
    const x1 = Math.floor((p.x + radius) / 96), z1 = Math.floor((p.z + radius) / 96);
    for (let x = Math.floor((p.x - radius) / 96); x <= x1; x++) {
      for (let z = Math.floor((p.z - radius) / 96); z <= z1; z++) {
        const a = this.cells.get(x + ',' + z);
        if (!a) continue;
        for (const q of a) {
          const d2 = (p.x - q.x) ** 2 + (p.z - q.z) ** 2;
          if (d2 <= radius * radius) visit(q, Math.sqrt(d2));
        }
      }
    }
  }
}

// People/vehicles always override a display, then direct danger, pursuit,
// indirect warnings and finally low-priority events (a dawn call or recovery).
function signal(g, action, source, priority) {
  if (!g.command || priority > g.command.priority) g.command = { action, source, priority };
}
function warn(g, source, flight) {
  // The rooster and hens (or stag and deer) share their alarm, not their
  // stride or exact path. Zero-flee livestock watch rather than stampede.
  signal(g.family, flight && g.H.sp.flee ? 'flee' : 'alert', source, flight ? 4 : 2);
}

function endHunt(g, now, hour) {
  const H = g.H;
  H.hunt = null;
  H.nextHunt = now + (dawn(hour) || dusk(hour) || night(hour) ? 38 : 65) + 45 * H.rnd;
  signal(g, 'recover', null, 1);
}

function hunt(g, grid, groups, now, hour) {
  const { H, hunter, lead } = g;
  // A startled predator disengages. Neither people nor the playful foxes
  // are in the prey index. Don't begin another chase until rested.
  if (g.command || !g.active || now - H.fled < 18) {
    if (H.hunt) endHunt(g, now, hour);
    return;
  }
  if (!H.hunt && now < H.nextHunt) return;
  let prey, score = Infinity;
  if (H.hunt) {
    prey = groups.get(H.hunt.id)?.members[H.hunt.k];
  } else {
    grid.scan(lead, hunter.range, (q, d) => {
      const other = q.g.H;
      if (!hunter.prey.has(other.sp.id) || now - other.fled < 22 || !other.sp.run || !other.sp.flee) return;
      if (H.spot && dist(q, H.spot) - H.spot.r > H.spot.within + 5) return;
      // A small pack avoids moose. Prefer a straggler over the centre of a group.
      if (other.sp.id === 'moose' && H.members.length < 4) return;
      const s = d - Math.min(10, dist(q, q.g.lead) * 0.45);
      if (s < score || (s === score && other.id < prey.g.H.id)) { score = s; prey = q; }
    });
    if (!prey) { H.nextHunt = now + 3 + H.rnd * 3; return; }
    H.hunt = { id: prey.g.H.id, k: prey.k, start: now };
  }
  const plan = H.hunt;
  // The target can disappear on a map edit or as a region goes to sleep.
  if (!prey || now - plan.start > 90 || Math.hypot(prey.x - H.ax, prey.z - H.az) > 205 ||
      dist(prey, lead) > hunter.range + 16 || (plan.until && now >= plan.until)) {
    endHunt(g, now, hour);
    return;
  }
  let nearest = lead, d = dist(lead, prey);
  for (const p of g.members) if (dist(p, prey) < d) { nearest = p; d = dist(p, prey); }
  // A bank, gorge or road may split two otherwise suitable patches. Give
  // up if the stalk stops gaining ground, rather than pacing the barrier.
  if (!plan.best || d < plan.best - 1) { plan.best = d; plan.progress = now; }
  if (!plan.until && now - plan.progress > 12) { endHunt(g, now, hour); return; }
  if (d < 2.4) {
    // Break contact instead of deleting a seeded animal or running through it.
    warn(prey.g, nearest, true);
    endHunt(g, now, hour);
    return;
  }
  const wolf = hunter === pack;
  if (d <= hunter.chase && !plan.until) {
    // Cats crouch and wait at the edge of striking distance. Wolves run
    // down prey at once, with the other pack members fanning out.
    if (!wolf && d > 11) plan.wait ??= now + 2.5 + H.rnd * 2;
    if (!plan.wait || d <= 11 || now >= plan.wait) plan.until = now + hunter.burst;
  }
  if (d > hunter.chase + 3) delete plan.wait;
  const charging = !!plan.until;
  signal(g, charging ? 'chase' : plan.wait ? 'guard' : 'stalk', prey, 3);
  if (charging || d < (wolf ? 70 : 25)) warn(prey.g, nearest, charging);
}

export function observe(herds, at, now, hour, threats) {
  const groups = new Map(), grid = new Neighbours(), danger = new Neighbours();
  let extra = 0;
  for (const T of threats) { danger.add(T); extra = Math.max(extra, T.r || 0); }
  for (const H of herds) {
    if (H.sp.behaviour === 'play') continue;
    const g = { H, hunter: H.sp.run > 0 && H.sp.speed > 0 && hunters.get(H.sp.id), active: activeAt(H.sp, hour) };
    g.members = H.members.map((m, k) => {
      const p = at(m), dt = m.t1 - now;
      return { x: p.x, z: p.z, k, g, vx: dt > 0 ? (m.x1 - p.x) / dt : 0, vz: dt > 0 ? (m.z1 - p.z) / dt : 0 };
    });
    g.lead = g.members[0];
    groups.set(H.id, g);
    for (const p of g.members) grid.add(p);
  }
  for (const g of groups.values()) {
    const { H } = g;
    g.family = groups.get(H.with) || g;
    if (g.family !== g) g.family.companion = g;
    if (!threats.length) continue;
    const radius = H.sp.flee || 5;
    for (const p of g.members) danger.scan(p, radius + extra, (T, d) => {
      if (d < radius + (T.r || 0)) signal(g.family, H.sp.flee ? 'flee' : 'guard', T, 6);
    });
  }
  for (const g of groups.values()) {
    const { H, lead, hunter } = g;
    if (hunter) {
      // The animal closest to its original range centre holds its ground.
      // Resolve ties by id, so both sides agree regardless of region order.
      grid.scan(lead, 58, (p, d) => {
        const other = p.g, O = other.H;
        if (other === g) return;
        if (other.hunter?.family === hunter.family && !p.k && !(now < H.nextDisplay) &&
            !(now < O.nextDisplay) && !H.hunt && !O.hunt && !g.command && !other.command && H.id < O.id) {
          const a = Math.hypot(lead.x - H.ax, lead.z - H.az), b = Math.hypot(p.x - O.ax, p.z - O.az);
          const [resident, visitor] = a <= b ? [g, other] : [other, g];
          signal(resident, 'mark', visitor.lead, 5);
          signal(visitor, 'patrol', resident.lead, 5);
          H.nextDisplay = O.nextDisplay = now + 52;
          H.nextHunt = O.nextHunt = now + 10;
        }
        // A resting hunter isn't a threat at a distance. At very close
        // quarters, even animals it doesn't hunt give it a wide berth.
        if (d < 16 && g.active && !g.command && !other.hunter && !hunter.prey.has(O.sp.id)) warn(other, lead, true);
      });
    } else if (H.sp.id === 'bull' || H.sp.id === 'cow') {
      grid.scan(lead, 42, (p, d) => {
        if (!p.k && p.g.H.sp.id === (H.sp.id === 'bull' ? 'cow' : 'bull') && (!g.company || d < dist(lead, g.company))) g.company = p;
      });
    }
  }
  // Resolve all rival displays before choosing prey. A hunter shouldn't
  // launch a chase simply because its region happened to wake first.
  for (const g of groups.values()) if (g.hunter) hunt(g, grid, groups, now, hour);
  // A single hop, never a self-sustaining wave of panic. Neighbours look
  // towards a bolting herd; only the threatened family takes flight.
  for (const g of groups.values()) if (g.command?.action === 'flee' && now - g.H.fled > 9) {
    grid.scan(g.lead, 55, p => {
      if (p.g.family !== g && !p.g.hunter && !p.k) warn(p.g, g.lead, false);
    });
  }
  for (const g of groups.values()) {
    const { H } = g;
    if (H.sp.id !== 'rooster' || !g.active || !dawn(hour) || now < H.nextCall || g.family.command || now - H.fled < 10) continue;
    H.nextCall = now + 28 + H.rnd * 22;
    signal(g, 'call', null, 1);
    g.family.H.gatherUntil = now + 5;
  }
  return groups;
}
