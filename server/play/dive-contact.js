// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Like pmove injury hints, this can only hurt one's OWN diving character.
// Never accept an account id, arbitrary damage, or the companion's location.
import { seaInjury, applySeaHit } from '../../shared/dive-injury.js';
import { PF_OBSERVING, PF_USING } from '../../shared/playerproto.js';
import { CompanionError } from '../companions/companions.js';
import { FishError } from './fish-market.js';

function deny() { throw new FishError(403, 'inactive', 'No active dive companion'); }

// As in DiveCatch.position, a leader may be at the surface or on the boat
// while the companion is submerged. Check the current reservation, not just
// the dive row, which can outlive a change of boat or a return to shore.
function together(catches, crew, owner, q, now) {
  const p = catches.players.byId.get(owner);
  if (!p?.conns?.size || p.id !== owner || p.ctx !== -1 || p.flags & (PF_OBSERVING | PF_USING) ||
      p.vehicleId || p.aircraftId || !p.vitals?.health || p.vitals.downMs ||
      !Number.isFinite(p.lastAt) || now - p.lastAt > 8000 ||
      !(Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) <= 30)) return false;
  // Dive rows measure depth one metre above the feet.
  const sea = catches.water(q, 1.39);
  if (sea?.kind !== 'sea') return false;
  const boat = crew.boatOfLead(owner);
  if ((boat?.id ?? null) !== q.boat) return false;
  if (boat) {
    const m = crew.crew.get(q.agent);
    if (boat.mode !== 'out' || m?.boat !== boat.id || m.i !== q.i || m.owner !== owner) return false;
    if (p.boatId) return p.boatId === boat.id && q.solo && !boat.divers.has(owner);
    if (!boat.divers.has(owner)) return false;
  } else if (p.boatId) return false;
  const w = catches.water(p, .38);
  return w?.kind === sea.kind && w.id === sea.id;
}

export function diveContact(catches, P, body) {
  const owner = P?.account?.id, agent = body?.agent, hit = seaInjury(body?.injury);
  if (!Number.isSafeInteger(owner) || owner < 1 || !Number.isSafeInteger(agent) || agent < 1 || !hit ||
      !catches.players.canPlay({ P }) || catches.angler.econ?.agentOwner(agent) !== owner) deny();
  const crew = catches.fishingCrew(), q = crew?.dives.contactFor(owner, agent), now = catches.now();
  if (!q || !together(catches, crew, owner, q, now)) deny();

  const party = crew.companionsOf(), a = crew.sim.agents[q.i];
  if (!party?.vitals || party.sim !== crew.sim || a.i !== q.i || a.p !== crew.sim.people[q.i] ||
      crew.sim.now() >= a.order.until) deny();
  try {
    const current = party.bodyOf(agent);
    if (current.i !== q.i || current.a.key !== a.p.agentId || current.a.ownerId !== owner) deny();
  } catch (e) {
    if (e instanceof CompanionError) deny();
    throw e;
  }

  const v = party.vitals.meters(a);
  const loss = applySeaHit(v, body.injury, now);
  // The dive report can arrive between party samples. Start the clock
  // at the actual hit, never at the previous (possibly stale) sample.
  if (loss) { v.at = now; v.order = a.order; }
  if (loss && v.downMs) {
    q.mode = 'up'; q.cut++; q.recoverUntil = now + v.downMs;
    crew.changed();
  }
  return { ok: true, ...party.vitals.view(a) };
}
