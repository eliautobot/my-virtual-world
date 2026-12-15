// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Animated wildlife is local to a page, not a source of trip fish, score or
// money. Check what the server can know at *both* ends of the encounter and
// grant one non-tradeable collectible to the body that started it.
import { randomUUID } from 'node:crypto';
import { DIVE_SPECIES } from '../../shared/dive-catch.js';
import { TIDEGLASS } from '../../shared/fishing-gear.js';
import { PF_OBSERVING, PF_USING } from '../../shared/playerproto.js';
import { FishError, anglerOf } from './fish-market.js';

const speciesById = new Map(DIVE_SPECIES.map(s => [s.id, s]));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const fail = (status, code, msg) => { throw new FishError(status, code, msg); };

export class DiveCatch {
  constructor({ angler, players, harbour, fishingCrew, now = () => Date.now() }) {
    Object.assign(this, { angler, players, harbour, fishingCrew, now });
    this.slots = new Map();   // signed angler id → one pending encounter or a short cooldown
  }

  // Use the same water beneath a bridge as Players.move. Feet at the surface
  // can be 1.32 m down; require a submerged body to begin an encounter.
  water({ x, y, z }, minDepth) {
    if (![x, y, z].every(Number.isFinite)) return null;
    const ground = this.players.ground, under = ground?.under(x, z, y);
    const w = under ? under.water : this.harbour.waterAt(x, z);
    if (!Number.isFinite(w?.level) || w.level - y < minDepth) return null;
    const bed = under ? under.h : ground ? ground.height(x, z) : this.harbour.groundAt(x, z);
    if (!Number.isFinite(bed) || w.level - bed < 1.4 || y < bed - .8) return null;
    return w;
  }

  position(owner, id, method, species, starting, now) {
    const p = this.players.byId.get(owner);
    if (!p?.conns?.size || p.ctx !== -1 || p.vehicleId || (p.boatId && id > 0) || p.aircraftId ||
        (p.flags & (PF_OBSERVING | PF_USING)) || !Number.isFinite(p.lastAt) || now - p.lastAt > 8000) {
      fail(409, 'inactive', 'Enter play mode and dive first');
    }
    const econ = this.angler.econ;
    if (!econ || !this.angler.inv || econ.paused?.()) fail(409, 'closed', 'The inventory is unavailable');
    let body = p;
    if (id < 0) {
      if (econ.agentOwner(-id) !== owner) fail(403, 'not_yours', 'That is not your companion');
      body = this.fishingCrew()?.diveFor(owner, -id);
      if (!body || body.owner !== owner || !(distance(body, p) <= 30) || body.mode !== (method === 'net' ? 'net' : 'hunt')) {
        fail(409, 'not_diving', 'That companion is not fishing with you');
      }
      // Only the companion may dive alone, and only beside the owner's
      // actual boat. A guest can have a reservation just like the skipper.
      if (p.boatId) {
        const boat = this.harbour.boatOf(owner);
        if (boat?.mode !== 'out' || boat.id !== p.boatId || boat.id !== body.boat || boat.divers.has(owner)) {
          fail(409, 'not_diving', 'That companion is not diving from your boat');
        }
      }
    }
    // A swimmer may rise during a fight. For a companion's catch, the
    // owner can already be at the surface when the encounter begins.
    const w = this.water(body, starting ? (id < 0 ? 1.26 : 1.4) : .85);
    if (!w) fail(409, 'dry', 'Dive underwater first');
    if (id < 0 && !p.boatId) {
      const water = this.water(p, .38);
      if (!water || w.kind !== water.kind || w.id !== water.id) fail(409, 'not_diving', 'Swim near your companion');
    }
    if (w.kind !== species.water || (starting && w.level - body.y < species.minDepth)) {
      fail(409, 'habitat', 'That species does not live here');
    }
    if (method === 'spear' && !this.angler.holds(id)?.gear.has(TIDEGLASS.id)) {
      fail(403, 'gear', 'The diver needs their own Tideglass');
    }
    return { x: body.x, y: body.y, z: body.z, water: w.id, joined: p.joinedAt, dive: body.start, cut: body.cut };
  }

  act(P, body) {
    const owner = P?.account?.id, now = this.now();
    if (!Number.isSafeInteger(owner) || owner <= 0 || !this.players.canPlay({ P })) fail(403, 'inactive', 'Sign in to play');
    // No timers or persisted tickets. Expiry also frees a slot abandoned on reload.
    for (const [id, slot] of this.slots) if (slot.expires <= now) this.slots.delete(id);
    if (body?.action === 'start') return this.start(owner, body, now);
    if (body?.action !== 'land' && body?.action !== 'cancel') fail(400, 'action', 'Start, land or cancel a dive catch');
    if (typeof body.ticket === 'string') {
      for (const [id, slot] of this.slots) {
        if (slot.owner !== owner || slot.ticket !== body.ticket) continue;
        // Consume before credit. A cut, lost connection, failed validation or
        // full inventory cannot make the same catch available a second time.
        this.slots.set(id, { expires: now + (slot.method === 'net' ? 1200 : 800) });
        if (body.action === 'cancel') return { ok: true };
        return this.land(owner, id, slot, now);
      }
    }
    fail(404, 'ticket', 'That dive catch is no longer active');
  }

  start(owner, { method, species, metres, agent }, now) {
    if (agent !== undefined && !(Number.isSafeInteger(agent) && agent > 0)) fail(400, 'agent', 'Invalid companion');
    const id = agent === undefined ? owner : -agent, s = speciesById.get(species);
    if (!s || (method !== 'net' && method !== 'spear') || (method === 'net' && s.heavy)) {
      fail(400, 'catch', 'That is not an eligible dive catch');
    }
    // Allow a length rounded to the nearest centimetre.
    if (!Number.isFinite(metres) || metres < s.min - .005 || metres > s.max + .005) fail(400, 'size', 'Invalid catch size');
    const at = this.position(owner, id, method, s, true, now);
    if (this.slots.has(id)) fail(409, 'busy', 'Finish the previous dive catch first');
    const ticket = randomUUID(), cm = Math.round(metres * 100);
    this.slots.set(id, { owner, ticket, method, species: s, cm, at, start: now, expires: now + (method === 'net' ? 5000 : 35000) });
    return { ok: true, ticket };
  }

  land(owner, id, slot, now) {
    const { method, species, at, cm, ticket } = slot, elapsed = now - slot.start;
    // Allow latency below the local scoop (1.05 s), recovery (at least
    // 1.36 s) or sustained fight (5.1–13.1 s depending on the span).
    const minMs = method === 'net' ? 650 : species.heavy ? 4000 + Math.min(7000, cm * 5) : 900;
    if (elapsed < minMs) fail(409, 'early', 'The catch is not ready');
    const end = this.position(owner, id, method, species, false, now);
    const reach = method === 'net' ? 8 : species.heavy ? 110 : 35;
    if (end.joined !== at.joined || end.dive !== at.dive || end.cut !== at.cut || end.water !== at.water ||
        distance(end, at) > Math.min(reach, 4 + elapsed * .01)) {
      fail(409, 'lost', 'The diver moved too far from the catch');
    }
    const item = `dive:${species.id}`, inv = this.angler.inv, who = anglerOf(id);
    inv.welcome(who);
    const result = inv.add(who, item, 1, null, {
      kind: 'catch', actor: `account:${owner}`, memo: `Dive · ${cm} cm`, idem: `dive:${ticket}`,
    });
    if (result.dup) fail(409, 'ticket', 'That catch was already stowed');
    return { ok: true, item, cm, stack: result.stacks[0] };
  }
}
