// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Animated wildlife is local to a page. Check both ends of each encounter.
// Only a dock sale pays; use the actual diver's position when contact began.
import { catchZone, shoreRange } from '../../shared/catch-prices.js';
import { itemOf, itemValue } from '../../shared/items.js';
import { randomUUID } from 'node:crypto';
import {
  DIVE_SPECIES, fightsLine, overLimit, canHandCatch, HAND_REACH, canRecover, PICKUP_REACH, PICKUP_MS,
} from '../../shared/dive-catch.js';
import { HARVEST_MS, HARVEST_REACH, HARVEST_SPECIES, partsFor } from '../../shared/dive-parts.js';
import { TIDEGLASS } from '../../shared/fishing-gear.js';
import { PF_OBSERVING, PF_USING } from '../../shared/playerproto.js';
import { FishError, anglerOf } from './fish-market.js';

const REPLAY_MS = 21000;
const speciesById = new Map(DIVE_SPECIES.map(s => [s.id, s]));
const harvestById = new Map(HARVEST_SPECIES.map(s => [s.id, s]));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const fail = (status, code, msg) => { throw new FishError(status, code, msg); };

const chest = at => ({ x: at.x, y: at.y + .98, z: at.z });
const validMode = (method, mode) => method === 'harvest' ? ['fists', 'knife', 'hunt'].includes(mode)
  : mode === (method === 'hand' ? 'fists' : method === 'net' ? 'net' : 'hunt');

export class DiveCatch {
  constructor({ angler, players, harbour, fishingCrew, now = () => Date.now() }) {
    Object.assign(this, { angler, players, harbour, fishingCrew, now });
    this.slots = new Map();   // signed angler id → one pending encounter or a short cooldown
    this.harvested = [];      // short replay window shared by a player and their companions
  }

  // Use the same water beneath a bridge as Players.move, including its
  // tolerance for a swimmer's feet at the bed (not for pickup contacts).
  water({ x, y, z }, minDepth, bedSlack = .8) {
    if (![x, y, z].every(Number.isFinite)) return null;
    const ground = this.players.ground, under = ground?.under(x, z, y);
    const w = under ? under.water : this.harbour.waterAt(x, z);
    if (!Number.isFinite(w?.level) || w.level - y < minDepth) return null;
    const bed = under ? under.h : ground ? ground.height(x, z) : this.harbour.groundAt(x, z);
    if (!Number.isFinite(bed) || w.level - bed < 1.4 || y < bed - bedSlack) return null;
    return w;
  }

  // A floating fish stays in the water. Use the original contact on land,
  // not a new point submitted by the client. Allow one movement packet.
  nearPickup(at, contact, species) {
    if (![contact?.x, contact?.y, contact?.z].every(Number.isFinite) ||
        distance(contact, chest(at)) > PICKUP_REACH + .65) return false;
    const w = this.water(contact, 0, 0);
    return w?.kind === species.water && w.id === at.water;
  }

  position(owner, id, method, species, starting, now) {
    const p = this.players.byId.get(owner);
    if (!p?.conns?.size || p.ctx !== -1 || p.vehicleId || (p.boatId && id > 0) || p.aircraftId ||
        (method === 'pickup' && (p.vitals?.downMs || p.vitals?.health === 0)) ||
        (p.flags & (PF_OBSERVING | PF_USING)) || !Number.isFinite(p.lastAt) || now - p.lastAt > 8000) {
      fail(409, 'inactive', 'Enter play mode and dive first');
    }
    const econ = this.angler.econ;
    if (!econ || !this.angler.inv || econ.paused?.()) fail(409, 'closed', 'The inventory is unavailable');
    let body = p;
    if (id < 0) {
      if (econ.agentOwner(-id) !== owner) fail(403, 'not_yours', 'That is not your companion');
      body = this.fishingCrew()?.diveFor(owner, -id);
      if (!body || body.owner !== owner || !(distance(body, p) <= 30) || !validMode(method, body.mode)) {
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
    // A swimmer may rise during a fight. Only a pickup can also *start*
    // at surface swimming depth; all species depth limits still apply.
    const w = this.water(body, starting && method !== 'pickup' ? (id < 0 ? 1.26 : 1.4) : .85);
    if (!w) fail(409, 'dry', method === 'pickup' ? 'Swim near the fish first' : 'Dive underwater first');
    if (id < 0 && !p.boatId) {
      const water = this.water(p, .38);
      if (!water || w.kind !== water.kind || w.id !== water.id) fail(409, 'not_diving', 'Swim near your companion');
    }
    if (w.kind !== species.water || (starting && w.level - body.y < species.minDepth)) {
      fail(409, 'habitat', 'That species does not live here');
    }
    if ((method === 'spear' || (method === 'harvest' && id < 0 && body.mode === 'hunt')) &&
        !this.angler.holds(id)?.gear.has(TIDEGLASS.id)) {
      fail(403, 'gear', 'The diver needs their own Tideglass');
    }
    return { x: body.x, y: body.y, z: body.z, depth: w.level - body.y, water: w.id, joined: p.joinedAt, dive: body.start, cut: body.cut };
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
        this.slots.set(id, { expires: now + (slot.method === 'spear' ? 800 : 1200) });
        if (body.action === 'cancel') return { ok: true };
        return this.land(owner, id, slot, now);
      }
    }
    fail(404, 'ticket', 'That dive catch is no longer active');
  }

  start(owner, { method, species, metres, agent, contact }, now) {
    if (agent !== undefined && !(Number.isSafeInteger(agent) && agent > 0)) fail(400, 'agent', 'Invalid companion');
    const id = agent === undefined ? owner : -agent, harvest = method === 'harvest', pickup = method === 'pickup';
    if (pickup && id < 0) fail(400, 'agent', 'Only players can pick up a fish');
    const s = (harvest ? harvestById : speciesById).get(species);
    if (!s || (!harvest && (!['net', 'spear', 'hand', 'pickup'].includes(method) || (method !== 'spear' && s.heavy)))) {
      fail(400, 'catch', 'That is not an eligible dive catch');
    }
    // Allow a length rounded to the nearest centimetre.
    if (!Number.isFinite(metres) || metres < s.min - .005 || metres > s.max + .005) fail(400, 'size', 'Invalid catch size');
    if (pickup && !canRecover(species, metres)) fail(400, 'catch', 'That fish cannot be picked up whole');
    const parts = harvest ? partsFor(species, metres) : null;
    if (harvest && !parts.length) fail(400, 'size', 'Too small to harvest');
    const heavy = fightsLine(species, metres);
    if (method === 'net' && heavy) fail(400, 'catch', 'That fish is too large for a net');
    const at = this.position(owner, id, method, s, true, now);
    if (method === 'hand' || harvest) {
      if (!harvest && !canHandCatch(species, metres)) fail(400, 'catch', 'That fish cannot be held in one hand');
      // The server knows the diver, not the client's animated shoal. Allow
      // a movement packet of slack and the companion's short local pursuit.
      const reach = (harvest ? HARVEST_REACH : HAND_REACH) + .65 + (id < 0 ? 1.75 : 0);
      if (![contact?.x, contact?.y, contact?.z].every(Number.isFinite) || distance(contact, chest(at)) > reach) {
        fail(409, 'reach', 'Swim closer to the fish');
      }
    }
    if (pickup && !this.nearPickup(at, contact, s)) fail(409, 'reach', 'Swim closer to the fish');
    if (!harvest && overLimit(species, metres)) fail(409, 'overload', 'Too large for the line');
    if (this.slots.has(id)) fail(409, 'busy', 'Finish the previous dive catch first');
    const ticket = randomUUID(), cm = Math.round(metres * 100);
    const slot = { owner, ticket, method, species: s, heavy, cm, at, start: now, expires: now + (method === 'spear' ? 35000 : 5000) };
    if (harvest) {
      const water = this.water(contact, -.85);
      if (!water || water.kind !== s.water || water.id !== at.water) fail(409, 'reach', 'Stay beside the body');
      slot.parts = parts;
    }
    if (harvest || pickup) {
      // There is no authoritative wildlife id. Block repeated claims at
      // the same body-sized spot, including simultaneous buddy claims.
      this.harvested = this.harvested.filter(h => h.expires > now);
      const radius = pickup ? .5 : Math.max(3, metres);
      const same = h => h.owner === owner && h.species === s && h.contact &&
        Math.abs(h.cm - cm) <= 2 && distance(contact, h.contact) <= radius;
      if (this.harvested.some(same) || [...this.slots.values()].some(same)) {
        fail(409, 'claimed', pickup ? 'Already picked up here' : 'Already harvested here');
      }
      slot.contact = { x: contact.x, y: contact.y, z: contact.z };
    }
    this.slots.set(id, slot);
    return { ok: true, ticket };
  }

  // The Fishdex counts what a diver catches or harvests too (server/play/angler.js diveLanded); a failure there never
  // costs the catch, which is already stowed.
  dex(id, species, cm) {
    try {
      const r = this.angler.diveLanded?.(id, species, cm);
      return r ? { fresh: r.fresh, count: r.count, of: r.of, record: !!r.record, badges: r.badges } : null;
    } catch (e) { this.angler.log?.warn?.('[fishdex] a dive catch was not entered', e.message); return null; }
  }

  land(owner, id, slot, now) {
    const { method, species, heavy, at, cm, ticket } = slot, elapsed = now - slot.start;
    // Allow latency below the local scoop (1.05 s), recovery (at least
    // 1.36 s) or sustained fight (5.1–13.1 s depending on the span).
    const minMs = method === 'pickup' ? PICKUP_MS : method === 'harvest' ? HARVEST_MS - 150 :
      method === 'hand' ? 900 : method === 'net' ? 650 : heavy ? 4000 + Math.min(7000, cm * 5) : 900;
    if (elapsed < minMs) fail(409, 'early', 'The catch is not ready');
    const end = this.position(owner, id, method, species, false, now);
    const reach = method === 'harvest' || method === 'pickup' ? 4 :
      method === 'hand' ? 6 : method === 'net' ? 8 : heavy ? 110 : 35;
    if (end.joined !== at.joined || end.dive !== at.dive || end.cut !== at.cut || end.water !== at.water ||
        distance(end, at) > Math.min(reach, 4 + elapsed * .01)) {
      fail(409, 'lost', 'The diver moved too far from the catch');
    }
    if (method === 'pickup' && !this.nearPickup(end, slot.contact, species)) fail(409, 'lost', 'Stay beside the fish');
    const shore = shoreRange(at.x, at.z, (x, z) => {
      const w = this.harbour.waterAt(x, z);
      return w?.kind === species.water && w.id === at.water;
    });
    const zone = catchZone(at.depth, shore), attrs = zone ? { zone } : null;
    const worth = item => itemValue(itemOf(item), attrs);
    const inv = this.angler.inv, who = anglerOf(id);
    if (method === 'harvest') {
      const { contact, parts } = slot;
      if (distance(contact, chest(end)) > HARVEST_REACH + 1 + (id < 0 ? 1.75 : 0)) {
        fail(409, 'lost', 'Stay beside the body');
      }
      inv.welcome(who);
      // One transaction: running out of stack space halfway through a
      // specimen must not grant even its first part.
      this.angler.econ.dbs.tx(() => {
        for (const part of parts) {
          const result = inv.add(who, part.id, part.count, attrs, {
            kind: 'catch', actor: `account:${owner}`, memo: `Harvest · ${cm} cm`, idem: `dive:${ticket}:${part.id}`,
          });
          if (result.dup) fail(409, 'ticket', 'Already harvested');
        }
      });
      this.harvested.push({ owner, species, cm, contact, expires: now + REPLAY_MS });
      const text = parts.map(p => `${p.count} × ${p.name.slice(species.name.length + 1)}`).join(' · '), dex = this.dex(id, species.id, cm);
      return { ok: true, text, parts, cm, value: parts.reduce((n, p) => n + p.count * worth(p.id), 0), ...(dex ? { dex } : {}) };
    }
    const item = `dive:${species.id}`;
    inv.welcome(who);
    const result = inv.add(who, item, 1, attrs, {
      kind: 'catch', actor: `account:${owner}`, memo: `Dive · ${cm} cm`, idem: `dive:${ticket}`,
    });
    if (result.dup) fail(409, 'ticket', 'That catch was already stowed');
    if (method === 'pickup') this.harvested.push({ owner, species, cm, contact: slot.contact, expires: now + REPLAY_MS });
    const dex = this.dex(id, species.id, cm);
    return { ok: true, item, cm, value: worth(item), stack: result.stacks[0], ...(dex ? { dex } : {}) };
  }
}
