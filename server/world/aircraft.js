// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { ROOF, onRoof, floorAt, ctxOf } from '../../shared/constants.js';
import { toLocal, toWorld } from '../../shared/geom.js';
import { roofAccess, roofLevel, roofPoint } from '../../shared/roof-access.js';
// The airport's aircraft on the server (docs/features/play-modules.md §Airport): one record per stand (shared/
// world-modules.js aircraftStands). A player standing next to a free one boards it (fboard) and flies it in the browser
// (shared/flight-model.js); the server takes its poses (fpose: ten a second, each checked against the aircraft's top
// speed — a jump is refused and the pilot corrected), moves the pilot's player with it (so the area of interest, the
// online list and proximity chat follow), and sends everyone near the aircraft that are off their stands (fleet: five a
// second, nearby ones only; the ids of every aircraft away from its stand to all, so no parked copy is drawn twice).
// Landed and stopped, the pilot gets out (fexit) beside it; an aircraft left away from its stand waits there a few
// minutes for anyone to fly it, then the ground crew returns it. A crash (fcrash) returns it at once and puts the pilot
// beside its stand. A pilot who leaves: the aircraft lands where it is if it is on the ground, else goes home.
// AI agents fly too (2026-11-17, server/play/flight-crew.js): an agent at the controls is its pilot as minus its id (never
// an account's), its autopilot's poses given here by the server (takeFor, drive, landFor) and shared as anyone's; the
// companions riding along have the aircraft's passenger seats (seats: shared/aircraft-specs.js SEATS, the pilot's not
// among them), kept as the cars' are (./car-seats.js).
import { aircraftStands } from '../../shared/world-modules.js';
import { AIRCRAFT, maxRunSpeed, passengerSeats } from '../../shared/aircraft-specs.js';
import { PF_DRIVING, PF_USING, PF_OBSERVING } from '../../shared/playerproto.js';
import { CarSeats } from './car-seats.js';

const BOARD_RANGE = 9;          // m from the aircraft's centre (a wing tip away)
const NEAR = 4000;              // m: aircraft this far from a viewer are sent with their poses
const PARK_MS = 4 * 60e3;       // an aircraft left away from its stand waits this long for a pilot
const HOME_RANGE = 30;          // m: an aircraft left this close to its stand goes straight back onto it
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
const r2 = v => Math.round(v * 100) / 100, r4 = v => Math.round(v * 1e4) / 1e4;

export class Fleet {
  /** @param o { world() , players (server/world/players.js), now?, log?, groundAt(x, z) } */
  constructor({ world, players, now = () => Date.now(), log = null, groundAt = () => 0 }) {
    this.world = world; this.players = players; this.now = now; this.log = log; this.groundAt = groundAt;
    this.all = new Map();       // stand id → aircraft
    this.byPilot = new Map();   // account id → aircraft
    this.ver = 0; this.sentVer = -1; this.lastFull = 0;
    // its passengers: who rides in which seat (1 … its class's passenger seats), kept for the flight
    this.seats = new CarSeats({ places: id => { const a = this.all.get(id); return a ? passengerSeats(a.type) : 0; } });
    this.sync();
  }
  /** The stands changed (an airport placed, moved or removed): new aircraft on new stands, gone ones gone. */
  sync() {
    const seen = new Set();
    for (const s of aircraftStands(this.world())) {
      seen.add(s.id);
      const home = { x: s.x, y: s.y, z: s.z, yaw: s.yaw };
      const a = this.all.get(s.id);
      if (a) {
        a.home = home;
        if (a.mode === 'stand') a.pose = this.standPose(a);
        if (a.deck) this.syncDeck(a);
        continue;
      }
      const n = { id: s.id, type: s.type, module: s.module, home, mode: 'stand', pilot: null, pilotName: '', pose: null, at: 0, returnAt: 0 };
      n.pose = this.standPose(n);
      this.all.set(s.id, n);
    }
    for (const [id, a] of this.all) if (!seen.has(id)) { if (a.pilot != null) this.release(a, null, 'The airport closed'); this.seats.clear(id); this.all.delete(id); }
    this.ver++;
  }
  // The pilot can still be seated when an edit changes the height of
  // the landing surface. Move a settled helicopter with that surface,
  // never one airborne above it. If the landing site is gone, recover.
  syncDeck(a) {
    const B = this.world().buildings?.[a.deck.b];
    const p = this.players.byId.get(a.pilot);
    if (roofAccess(B)) {
      const xy = toWorld(B, a.deck.x, a.deck.z);
      const y = floorAt(B, ROOF) + AIRCRAFT[a.type].gearH;
      const moved = Math.hypot(a.pose.x - xy.x, a.pose.z - xy.z, a.pose.y - y) > .02;
      if (moved) Object.assign(a.pose, xy, { y });
      if (this.roofBelow(a, a.pose) === B && this.landing(a)) {
        if (moved && p) {
          Object.assign(p, xy, { y, dirty: true }); p.ver++;
          this.players.toAccount(p.id, { t: 'fcorr', pose: a.pose });
        }
        return;
      }
    }
    if (p) this.release(a, this.besideStand(a), 'The roof changed — back at the airfield');
    this.home(a);
  }
  standPose(a) { return { x: a.home.x, y: a.home.y + AIRCRAFT[a.type].gearH, z: a.home.z, q: yawQ(a.home.yaw), v: 0, g: 1 }; }
  /** A free aircraft's place: on its stand, or where it was left. */
  place(a) { return a.pose || this.standPose(a); }

  // ---------------------------------------------------------------- messages
  board(ws, m) {
    const P = this.players, p = ws.pid != null ? P.byId.get(ws.pid) : null;
    const no = text => this.send(ws, { t: 'fstate', ok: false, text });
    if (p?.vitals?.downMs) return no('Respawning');
    if (!p || !P.canPlay(ws)) return no('Enter Play mode to fly');
    if (p.vehicleId) return no('Leave the car first');
    if (p.aircraftId) return no('You are flying already');
    if ((p.ctx !== -1 && !onRoof(p.ctx)) || (p.flags & (PF_OBSERVING | PF_USING))) return no('Walk up to the aircraft outside');
    const a = this.all.get(String(m.id || ''));
    if (!a) return no('That aircraft is not here any more');
    if (a.pilot != null) return no(`${a.pilotName || 'Someone'} is flying it`);
    const at = this.place(a);
    if (p.ctx !== this.boardCtx(a)) return no('Walk up to it on the same level');
    if (Math.hypot(p.x - at.x, p.z - at.z) > BOARD_RANGE || Math.abs(p.y - (at.y - AIRCRAFT[a.type].gearH)) > 4) return no('Walk up to it first');
    a.pilot = p.id; a.pilotName = p.name || ''; a.mode = 'flying'; a.at = this.now(); a.ts = null; a.returnAt = 0;
    this.byPilot.set(p.id, a);
    p.aircraftId = a.id; p.flags = (p.flags | PF_DRIVING) & ~PF_USING; p.clip = 0; p.ver++; p.dirty = true;
    this.ver++;
    this.send(ws, { t: 'fstate', ok: true, id: a.id, type: a.type, pose: at, home: a.home, module: a.module });
  }
  pose(ws, m) {
    const p = ws.pid != null ? this.players.byId.get(ws.pid) : null, a = p ? this.byPilot.get(p.id) : null;
    if (!a) return;
    const x = num(m.x), y = num(m.y), z = num(m.z), q = Array.isArray(m.q) && m.q.length === 4 ? m.q.map(num) : null;
    if (![x, y, z].every(Number.isFinite) || !q || !q.every(Number.isFinite)) return;
    const now = this.now(), last = a.pose;
    // How long passed between this pose and the last: by the time they arrived, or by the flight's own clock (ts, the
    // pilot's simulated seconds) when that says more — two poses arriving together after the pilot's phone or this
    // server stalled were refused as too fast, and the jet stopped dead in the air (2026-10-14, as the car's poses
    // 2026-10-04). The flight's clock can't run ahead: all told, no more than really passed since its first pose, plus 2 s.
    let dt = (now - a.at) / 1000;
    const ts = num(m.ts);
    if (Number.isFinite(ts)) {
      if (a.ts == null || ts < a.ts) Object.assign(a, { ts0: ts, at0: now });   // a new flight's clock (boarded, or the page reloaded)
      else dt = Math.max(dt, Math.min(ts - a.ts, (now - a.at0) / 1000 + 2 - (a.ts - a.ts0)));
    }
    dt = Math.max(0.05, dt);
    const d = Math.hypot(x - last.x, y - last.y, z - last.z);
    if (d > maxRunSpeed(a.type) * dt * 1.5 + 6) {   // faster than it flies: refused, the pilot is put back
      this.send(ws, { t: 'fcorr', pose: last });
      a.at = now;
      return;
    }
    if (Number.isFinite(ts)) a.ts = ts;
    const ql = Math.hypot(...q) || 1;
    a.pose = { x: r2(x), y: r2(y), z: r2(z), q: q.map(c => r4(c / ql)), v: r2(Math.max(0, Math.min(400, num(m.v) || 0))), g: m.g ? 1 : 0, th: Math.max(0, Math.min(1, num(m.th) || 0)) };
    a.at = now;
    const B = a.pose.g && a.pose.v <= 3 ? this.roofBelow(a, a.pose) : null;
    a.deck = B ? { b: B.idx, ...toLocal(B, a.pose.x, a.pose.z) } : null;
    p.x = a.pose.x; p.y = a.pose.y; p.z = a.pose.z; p.ctx = -1; p.lastAt = now; p.ver++; p.dirty = true;
    this.ver++;
  }
  // The flight model reports ground contact on any solid. Only helicopters
  // settled at the actual deck height can transfer to a walkable rooftop.
  roofBelow(a, pose) {
    if (AIRCRAFT[a.type].kind !== 'heli' || !pose?.g) return null;
    const bodies = this.players.nav?.near?.(pose.x, pose.z) || this.world().buildings || [];
    for (const B of bodies) {
      if (!B || B.gone || Math.abs(pose.x - B.x) + Math.abs(pose.z - B.z) > B.w + B.d) continue;
      if (Math.abs(pose.y - AIRCRAFT[a.type].gearH - floorAt(B, ROOF)) > .32 || !roofAccess(B)) continue;
      const l = toLocal(B, pose.x, pose.z);
      if (Math.abs(l.x) > B.w / 2 - 1.45 || Math.abs(l.z) > B.d / 2 - 1.45) continue;
      if (roofLevel(B).solid.some(([x, z, w, d]) => Math.abs(l.x - x) < w + .8 && Math.abs(l.z - z) < d + .8)) continue;
      return B;
    }
    return null;
  }
  boardCtx(a) {
    const B = this.roofBelow(a, this.place(a));
    return B ? ctxOf(B.idx, ROOF) : -1;
  }
  landing(a) {
    const p = a.pose;
    if (!p?.g || p.v > 3) return null;
    const B = this.roofBelow(a, p);
    if (B) {
      const avoid = toLocal(B, p.x, p.z), h = yawOf(p.q);
      for (const d of [2.6, -2.6]) {
        const point = roofPoint(B, p.x + Math.cos(h) * d, p.z - Math.sin(h) * d, avoid, 2);
        if (point) return point;
      }
      return roofPoint(B, p.x, p.z, avoid, 5);
    }
    if (p.y - AIRCRAFT[a.type].gearH - this.groundAt(p.x, p.z) > 1.2) return null;
    return this.exitPoint(a, p);
  }
  park(a, point) {
    const pose = a.pose;
    a.deck = null;
    if (onRoof(point?.ctx)) {
      const b = point.ctx >> 6;
      a.deck = { b, ...toLocal(this.world().buildings[b], pose.x, pose.z) };
    } else if (!point || Math.hypot(pose.x - a.home.x, pose.z - a.home.z) < HOME_RANGE) {
      this.home(a);
      return;
    }
    a.mode = 'parked'; a.returnAt = this.now() + PARK_MS;
  }
  exit(ws) {
    const p = ws.pid != null ? this.players.byId.get(ws.pid) : null, a = p ? this.byPilot.get(p.id) : null;
    if (!a) return;
    const point = this.landing(a);
    if (!point) return this.send(ws, { t: 'fstate', ok: false, text: !a.pose.g ? 'Land first' :
      a.pose.v > 3 ? 'Stop first' : AIRCRAFT[a.type].kind === 'heli' ?
      'Land on clear roof space away from the edge, or on the ground' : 'Land on the ground to get out' });
    this.park(a, point);
    this.release(a, point, a.deck ? 'On the roof · use the elevator to go inside' : a.mode === 'stand' ? 'Back on its stand' : 'You got out');
    this.ver++;
  }
  /** The pilot leaves Play mode while flying (Esc, Leave, another mode): landed and stopped, out beside it; otherwise the
   *  ground crew takes it home and the pilot stands beside its stand. */
  leave(ws) {
    const p = ws.pid != null ? this.players.byId.get(ws.pid) : null, a = p ? this.byPilot.get(p.id) : null;
    if (!a) return;
    const point = this.landing(a);
    if (point) {
      this.park(a, point);
      this.release(a, point, a.mode === 'stand' ? 'Back on its stand' : 'You got out');
    } else {
      this.release(a, this.besideStand(a), 'You left the cockpit — the ground crew took the aircraft back to its stand');
      this.home(a);
    }
    this.ver++;
  }
  crash(ws, m) {
    const p = ws.pid != null ? this.players.byId.get(ws.pid) : null, a = p ? this.byPilot.get(p.id) : null;
    if (!a) return;
    const side = this.besideStand(a);
    this.release(a, side, `💥 ${String(m.why || 'Crashed').slice(0, 80)} — the ground crew takes it back to its stand`);
    this.home(a);
    this.ver++;
  }
  /** Where the pilot stands after getting out: beside the left door, else the right, else beside its stand. */
  exitPoint(a, pose) {
    const nav = this.players.nav, h = yawOf(pose.q), S = AIRCRAFT[a.type], off = S.kind === 'heli' ? 2.6 : S.id === 'jet' ? 3.2 : 2.2;
    for (const sgn of [1, -1]) for (const back of [0, -2.5, 2.5]) {
      const x = pose.x + Math.cos(h) * off * sgn + Math.sin(h) * back, z = pose.z - Math.sin(h) * off * sgn + Math.cos(h) * back;
      if (!nav || nav.ok(x, z, -1)) return { x, z, y: this.groundAt(x, z) };
    }
    return this.besideStand(a);
  }
  besideStand(a) {
    const nav = this.players.nav, h = a.home.yaw;
    for (const d of [8, 11, 14]) for (const sgn of [1, -1]) {
      const x = a.home.x + Math.cos(h) * d * sgn, z = a.home.z - Math.sin(h) * d * sgn;
      if (!nav || nav.ok(x, z, -1)) return { x, z, y: this.groundAt(x, z) };
    }
    const v = nav?.nearestValid?.(a.home.x + 10, a.home.z, -1);
    return v ? { x: v.x, z: v.z, y: this.groundAt(v.x, v.z) } : { x: a.home.x + 10, z: a.home.z, y: a.home.y };
  }
  /** The pilot leaves the aircraft (to point, told why). */
  release(a, point, text) {
    const p = this.players.byId.get(a.pilot);
    this.byPilot.delete(a.pilot);
    a.pilot = null; a.pilotName = '';
    if (!p) return;
    p.aircraftId = null; p.flags &= ~PF_DRIVING; p.clip = 0;
    if (point) { p.x = point.x; p.y = point.y; p.z = point.z; p.ctx = point.ctx ?? -1; }
    p.ver++; p.dirty = true; p.lastAt = this.now();
    this.players.toAccount(p.id, { t: 'pmoved', x: p.x, y: p.y, z: p.z, ctx: p.ctx, yaw: p.yaw, seq: p.seq, text, flight: 'out', home: !String(text).startsWith('💥') });
  }
  home(a) { a.deck = null; a.mode = 'stand'; a.pose = this.standPose(a); a.returnAt = 0; }
  /** A player left (the last tab closed) or was deleted: on the ground the aircraft stays there, in the air it goes home. */
  forgetAccount(id) {
    const a = this.byPilot.get(id); if (!a) return;
    const point = this.landing(a);
    this.park(a, point);
    const p = this.players.byId.get(id);
    if (p && onRoof(point?.ctx)) Object.assign(p, point);
    this.byPilot.delete(id); a.pilot = null; a.pilotName = '';
    this.ver++;
  }
  /** About five times a second: parked aircraft whose wait is over go home; everyone near an aircraft away hears of it. */
  tick(clients) {
    const now = this.now();
    for (const a of this.all.values()) if (a.mode === 'parked' && a.pilot == null && a.returnAt && now > a.returnAt) { this.home(a); this.ver++; }
    const away = [...this.all.values()].filter(a => a.mode !== 'stand');
    if (this.ver === this.sentVer && now - this.lastFull < 2000) return;
    this.sentVer = this.ver; this.lastFull = now;
    const ids = away.map(a => a.id);
    for (const ws of clients || []) {
      if (ws.readyState !== 1) continue;
      const vx = ws.view?.x, vz = ws.view?.z, me = ws.pid;
      const near = away.filter(a => a.pilot !== me && (!Number.isFinite(vx) || Math.hypot(a.pose.x - vx, a.pose.z - vz) < NEAR))
        .map(a => [a.id, a.type, a.mode === 'flying' ? 1 : 0, a.pose.x, a.pose.y, a.pose.z, ...a.pose.q, a.pose.v, a.pose.th ?? 0, a.pilotName]);
      ws.send(JSON.stringify({ t: 'fleet', away: ids, near }));
    }
  }
  send(ws, obj) { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); }

  // ---------------------------------------------------------------- an AI agent at the controls (server/play/flight-crew.js)
  /** A free aircraft taken by agent `agentId` (its autopilot flies it here, on the server): → the aircraft, or null (gone,
   *  or someone is flying it). It stays where it is until the agent's poses move it. */
  takeFor(id, agentId, name = '') {
    const a = this.all.get(String(id || ''));
    if (!a || a.pilot != null || !(agentId > 0)) return null;
    const at = this.place(a);
    a.deck = null;
    a.pilot = -agentId; a.pilotName = String(name || '').slice(0, 40); a.mode = 'flying'; a.at = this.now(); a.ts = null; a.returnAt = 0; a.agent = true;
    a.pose = { ...at };
    this.byPilot.set(-agentId, a);
    this.ver++;
    return a;
  }
  /** The aircraft agent `agentId` flies now, or null. */
  ofAgent(agentId) { const a = this.byPilot.get(-agentId); return a && a.pilot === -agentId ? a : null; }
  /** Its autopilot's pose ({ x, y, z, q, v, g, th }: the flight model's own, so never faster than it flies). */
  drive(a, pose) {
    if (!a || !a.agent || a.pilot == null || !pose) return false;
    a.pose = pose; a.at = this.now();
    this.ver++;
    return true;
  }
  /** The agent's flight is over: landed and stopped — back on its stand when it stopped near it, else parked there for
   *  anyone a while; crashed or given up in the air — the ground crew takes it home. → where the pilot gets out
   *  ({ x, y, z }: beside it, or beside its stand). */
  landFor(a, { crashed = false } = {}) {
    if (!a || !a.agent) return null;
    const landed = !crashed && this.landing(a);
    const point = landed || this.besideStand(a);
    this.byPilot.delete(a.pilot);
    a.pilot = null; a.pilotName = ''; a.agent = false;
    this.park(a, landed);
    this.ver++;
    return point;
  }
  /** What a newly connected page needs (its own flight, if it flies: after a reload it lands back in the cockpit). */
  stateFor(accountId) { const a = this.byPilot.get(accountId); return a ? { t: 'fstate', ok: true, id: a.id, type: a.type, pose: a.pose, home: a.home, module: a.module, resumed: true } : null; }
}
const yawQ = h => [0, r4(Math.sin(h / 2)), 0, r4(Math.cos(h / 2))];
function yawOf(q) {   // the heading of an orientation [x, y, z, w] or {x, y, z, w}
  const [x, y, z, w] = Array.isArray(q) ? q : [q.x, q.y, q.z, q.w];
  const fx = 2 * (x * z + w * y), fz = 1 - 2 * (x * x + y * y);
  return Math.atan2(fx, fz);
}
