// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Home Base (docs/features/home-base.md; shared/home-base.js): an owner keeps AI agents of their own in a building they
// own — the whole building or one floor, all the time or during set hours — so they live and work there and are easy to
// watch, without following them round the city (2026-11-30, the product owner). The rule itself is the world's
// (server/sim/agents.js: nothing outside is offered while an agent is kept; one outside walks back; out with someone as
// their companion, it goes along). This is the owner's side of it: who may run a building's Home Base, which of their
// agents are kept there and how, where each one is and what it lacks, the building's rent for them, and the checks that
// end a keep its owner can no longer give.
// - Only on the owner's own property (as posts: server/agent-posts/posts.js holds): a building on a lot their account
//   holds; a world without lots, its owner's. Only their own agents — never one shared with them, never anyone else's.
// - Kept here, an agent's post elsewhere ends (it is on duty around the clock somewhere it may not go); its work
//   elsewhere waits until it is let out or off its hours (onShift); its flat leases elsewhere end once it lives here.
// - Pay and rent are the economy's (server/economy/households.js keptSeat, keptRent): its desk hours here are paid at the
//   usual wage from work sold outside the city when no business here employs it; its rent here is the building's Home
//   Base rent (none unless its owner sets one) and what it can't pay is let go — no debt, no eviction — its owner told.
import { ctxB, ctxF, MAX_FLOORS } from '../../shared/constants.js';
import { evalPlan } from '../sim/plan.js';
import { checkKeep, inKeep, inAllKeeps, criticalNeeds, HB_LEVELS, HB_ESSENTIALS, hoursWords } from '../../shared/home-base.js';

export class HomeBaseError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const CHECK_MS = 2 * 60000;
const MAX_RENT_VC = 100000;   // whole VC a month

export class HomeBase {
  /**
   * @param {{ sim: () => object, world: () => object, agents: object, posts: object, rights: object, save: (marks: object) => void,
   *   roleOf: (accountId: number) => string|null, notify?: (accountId: number, m: object) => void, leases?: (agentId: number, b: number) => number,
   *   log?: object }} o
   */
  constructor({ sim, world, agents, posts, rights, save, roleOf, notify = null, leases = null, wage = null, log = null, worldOwner = null }) {
    Object.assign(this, { simOf: sim, worldOf: world, agents, posts, rights, save, roleOf, notify, leases, wage, log, worldOwner });
    this.timer = null;
    this.toldShort = new Map();   // agent id → the economic day its owner was last told it couldn't pay its rent here
  }
  attach() {
    this.timer = setInterval(() => this.check(), CHECK_MS); this.timer.unref?.();
    setTimeout(() => this.check(), 20000).unref?.();
    return this;
  }
  stop() { clearInterval(this.timer); }
  /** One line in the server's log: who kept or let out whom, where (so a keep that ended can always be traced). */
  say(text) { try { if (typeof this.log?.info === 'function') this.log.info(text); else if (typeof this.log === 'function') this.log(text); } catch { /* (never in the way) */ } }

  // ---------------------------------------------------------------- who may run a Home Base
  /** Whether account P may run the Home Base of building b: a building on a lot their account holds (a world without
   *  lots: its owner). */
  mayRun(P, b) {
    const actor = this.posts.actorFor(P), B = Number.isInteger(b) ? this.worldOf().buildings[b] : null;
    if (!actor || !B || B.gone || B.module) return false;
    if (!this.rights.active) return !!actor.owner;
    return this.posts.holds(actor, B);
  }
  /** The account agent a belongs to: its owner's, or — an agent of no account's (ownerId null) — the world's owner's, as
   *  agents.isOwner has it (2026-12-01: the world owner's agents were let out by check() two minutes after being kept:
   *  "its owner no longer holds the building", read from no owner at all). */
  ownerOf(a) { return typeof this.agents.ownerAccount === 'function' ? this.agents.ownerAccount(a) : (a?.ownerId ?? this.worldOwner?.() ?? null); }
  /** Whether the agent of account `ownerId` may still be kept in building b (its owner still holds it). */
  ownerHolds(ownerId, b) {
    const role = ownerId == null ? null : this.roleOf(ownerId);
    return !!role && this.mayRun({ account: { id: ownerId }, role }, b);
  }
  /** The buildings P may run a Home Base in: [{ b, name, floors }]. */
  buildings(P) {
    const W = this.worldOf(), out = [];
    for (const B of W.buildings) if (B && !B.gone && this.mayRun(P, B.idx)) out.push({ b: B.idx, name: B.name || 'A building', floors: B.floors });
    return out;
  }
  need(P, b) {
    if (!P?.account) throw new HomeBaseError(401, 'sign_in', 'Sign in first');
    if (!this.mayRun(P, b)) throw new HomeBaseError(403, 'not_yours', 'The Building Manager is only for buildings you own: a building on a lot your account holds');
    return this.worldOf().buildings[b];
  }

  // ---------------------------------------------------------------- reading
  bodyOf(a) { try { return this.agents.resolver.resolveBody(a.bodyRef); } catch { return -1; } }
  /** P's own agents (never ones shared with them), with their body: [{ a, i, p }] (i -1: no body in the city). */
  mine(P) {
    const sim = this.simOf(), out = [];
    for (const a of this.agents.list()) {
      if (!a.enabled || !this.agents.isOwner(P, a)) continue;
      const i = this.bodyOf(a), p = i >= 0 ? sim?.people[i] : null;
      out.push({ a, i: p && !p.retired ? i : -1, p: p && !p.retired ? p : null });
    }
    return out;
  }
  floorName(B, f) { return this.posts.floorName(B, f) || (B.floors === 1 ? 'its floor' : f === 0 ? 'ground floor' : `floor ${f + 1}`); }
  /** How many slots of `uses` building b has outside its flats (its common rooms), and in flat (f, u). */
  commonCount(b, uses, f0 = -1, u0 = -1) {
    const W = this.worldOf(), sim = this.simOf(), B = W.buildings[b], idx = sim.index, set = new Set(uses);
    let n = 0;
    for (let f = 0; f < B.floors; f++) {
      const lv = B.lv[f], units = W.levels[lv]?.units || [], shut = new Set();
      units.forEach((U, u) => { if (U && !(f === f0 && u === u0)) for (const id of idx.unitItems(lv, u)) shut.add(id); });
      for (const e of idx.findUses(lv, set)) if (!shut.has(e[0])) n++;
    }
    return n;
  }
  /** What agent body p lacks to live and work at keep k: ['bed', 'bathroom', 'food', 'desk'] (shared/home-base.js
   *  HB_ESSENTIALS) — its own flat's or the building's common rooms'; work counts at its desk, counter or post there. */
  missing(p, k) {
    const out = [], h = p.home, homeHere = !!(h && inKeep(k, h.b, h.f));
    const own = homeHere ? [h.f, h.u ?? -1] : [-1, -1];
    const has = id => this.commonCount(k.b, HB_ESSENTIALS[id].uses, own[0], own[1]) > 0;
    if (!homeHere && !has('bed')) out.push('bed');   // (its own flat here has its bed; else a free one in the building's rooms)
    if (!has('bathroom')) out.push('bathroom');
    const venues = this.simOf().index.venues || {};
    if (!has('food') && !['cafe', 'restaurant'].some(v => (venues[v] || []).some(x => inKeep(k, x.b, x.f)))) out.push('food');
    const j = p.post || (p.job && p.job.b !== undefined && p.job.kind !== 'free' && p.job.kind !== 'remote' ? p.job : null);
    if (!j || !inKeep(k, j.b, j.f)) out.push('desk');
    return out;
  }
  /** A keep layer k as building b's window shows it: { b, f, mode, start, end, days, hours, since, here, place }. */
  layerRow(k, b) {
    if (!k) return null;
    const B = this.worldOf().buildings[k.b];
    return { b: k.b, f: k.f ?? -1, mode: k.mode, ...(k.mode === 'hours' ? { start: k.start, end: k.end, days: k.days, hours: hoursWords(k) } : {}), since: k.since || null,
      here: k.b === b, place: k.b === b ? null : (B?.name || 'another building'), ...(k.f >= 0 && B ? { floorName: this.floorName(B, k.f) } : {}) };
  }
  /** One of P's agents as building b's window (the Building Manager) shows it. */
  row(b, { a, i, p }) {
    const sim = this.simOf(), W = this.worldOf(), brain = sim.brain;
    const base = { id: a.id, name: a.name, emoji: a.emoji || '' };
    if (!p) return { ...base, body: false };
    const ag = sim.agents[i], now = sim.now();
    const act = ag?.act, kNow = ag ? brain.keepOf(ag, now) : null;
    const ctx = ag?.plan ? evalPlan(ag.plan, now).ctx : -1, inside = ctx >= 0 && ctxB(ctx) === b;
    const place = (bb, ff) => brain.placeName(bb, ff) || W.buildings[bb]?.name || '';
    const needs = ag ? brain.needsAt(ag, now, {}) : null;
    const j = p.job || {}, post = p.post || null;
    const out = {
      ...base, body: true, i,
      // (its two keep layers — Keep in Building, Keep on Floor: shared/home-base.js — each with its times and where it is)
      keep: this.layerRow(p.keep, b), floorKeep: this.layerRow(p.keepFloor, b),
      here: p.keep?.b === b || p.keepFloor?.b === b,
      elsewhere: !(p.keep?.b === b || p.keepFloor?.b === b) && (p.keep || p.keepFloor) ? (W.buildings[(p.keep || p.keepFloor).b]?.name || 'another building') : null,
      keptNow: !!kNow, heldNow: kNow ? { b: kNow.b, f: kNow.f ?? -1, layer: kNow === p.keepFloor ? 'floor' : 'building' } : null, companion: !!(ag && ag.order && ag.order.until > now && brain.isCompanion(ag)),
      inside, floor: inside ? ctxF(ctx) : null, doing: act ? { label: act.label || '', icon: act.icon || '', place: act.place || '' } : null,
      home: p.home ? { here: p.home.b === b, place: place(p.home.b, p.home.f), f: p.home.f, u: p.home.u ?? -1 } : null,
      work: post ? { here: post.b === b, place: place(post.b, post.f), post: true, f: post.f }
        : j.b !== undefined && j.kind !== 'free' && j.kind !== 'remote' ? { here: j.b === b, place: place(j.b, j.f), f: j.f, start: j.start ?? null, end: j.end ?? null, chosen: !!j.pin } : null,
      needs: needs ? Object.fromEntries(Object.entries(needs).map(([n, v]) => [n, Math.round(v * 100) / 100])) : null,
      critical: criticalNeeds(needs),
    };
    const kHere = p.keep?.b === b ? p.keep : p.keepFloor?.b === b ? p.keepFloor : null;   // (where it lives and works here: its building layer's, else its floor's)
    if (kHere) out.missing = this.missing(p, kHere);
    if (p.keepShort && p.keepShort.b === b) out.rentShort = { day: p.keepShort.day, vc: Math.round(p.keepShort.short) / 100 };
    return out;
  }
  /** The flats of building b with room, for moving an agent in: [{ f, u, name, beds, free, tenants }] (tenants: the list a
   *  flat.set keeps — its record's, else who lives there now — as the flats window builds it: ui/flats.js). */
  flats(b) {
    const W = this.worldOf(), sim = this.simOf(), B = W.buildings[b], out = [];
    const used = new Set();
    sim.people.forEach(p => { if (p && !p.retired && p.home) used.add(`${p.home.b}:${p.home.f}:${p.home.bed[0]}:${p.home.bed[1]}`); });
    for (let f = 1; f < B.floors; f++) {
      const lv = B.lv[f], units = W.levels[lv]?.units || [];
      units.forEach((U, u) => {
        if (!U) return;
        let beds = 0, free = 0;
        for (const id of sim.index.unitItems(lv, u)) for (const s of sim.index.slots(lv).get(id)?.slots || []) if (s.use === 'sleep') { beds++; if (!used.has(`${b}:${f}:${id}:${s.k}`)) free++; }
        const rec = W.flats?.[`${b}:${f}:${u}`];
        if (rec && rec.deal && rec.deal !== 'own' && rec.deal !== 'assigned') return;   // (sold or let to someone: not the owner's to give)
        const living = []; sim.people.forEach((p, i) => { if (p && !p.retired && p.home && p.home.b === b && p.home.f === f && p.home.u === u) living.push({ kind: 'person', id: i }); });
        const tenants = (rec?.tenants?.length ? rec.tenants : living).map(t => (t.kind === 'account' ? { kind: 'account', id: t.id } : t));
        out.push({ f, u, name: `Flat ${u + 1}, ${this.floorName(B, f)}`, beds, free, tenants });
      });
    }
    return out;
  }
  /** The desks and counters on building b where P may give an agent its work (server/agent-posts/posts.js floor). */
  desks(P, b) {
    const B = this.worldOf().buildings[b], out = [];
    for (let f = 0; f < B.floors; f++) {
      for (const it of this.posts.floor(P, b, f).items || []) {
        if (it.kind !== 'desk' && it.kind !== 'service') continue;
        const free = it.slots.filter(s => !s.holder || !s.holder.agent).length;   // (a resident working there makes way: posts.js work)
        out.push({ f, item: it.id, name: it.name, kind: it.kind, seats: it.slots.length, free, floor: this.floorName(B, f) });
      }
    }
    return out;
  }
  /**
   * The building's essentials, for the window's dashboard (2026-11-30, the product owner, of "0 showers" in a building of
   * flats: "are building details being accounted for properly?"): the shared rooms' (outside its flats) and its flats'.
   * → { bed, bathroom, food, desk: slots in the shared rooms; bedFree: of those beds, the free ones; flats: how many;
   * flatBeds: their beds; flatShowers / flatKitchens: flats with their own shower (or bath) / kitchen (a fridge or a
   * cooker); foodPlaces: the café and restaurant floors' names }. A flat's own are for whoever lives in it.
   */
  essentials(b) {
    const out = {};
    for (const id of Object.keys(HB_ESSENTIALS)) out[id] = this.commonCount(b, HB_ESSENTIALS[id].uses, -2, -2);
    const W = this.worldOf(), sim = this.simOf(), B = W.buildings[b], idx = sim.index;
    const used = new Set();
    sim.people.forEach(p => { if (p && !p.retired && p.home?.bed) used.add(`${p.home.b}:${p.home.f}:${p.home.bed[0]}:${p.home.bed[1]}`); });
    const food = new Set(HB_ESSENTIALS.food.uses);
    let flats = 0, flatBeds = 0, flatShowers = 0, flatKitchens = 0, bedFree = 0;
    for (let f = 0; f < B.floors; f++) {
      const lv = B.lv[f], units = W.levels[lv]?.units || [], inFlat = new Set();
      units.forEach((U, u) => {
        if (!U) return;
        flats++;
        let shower = false, kitchen = false;
        for (const id of idx.unitItems(lv, u)) {
          inFlat.add(id);
          for (const sl of idx.slots(lv).get(id)?.slots || []) {
            if (sl.use === 'sleep') flatBeds++;
            if (sl.use === 'shower') shower = true;
            if (food.has(sl.use)) kitchen = true;
          }
        }
        if (shower) flatShowers++;
        if (kitchen) flatKitchens++;
      });
      for (const [id, e] of idx.slots(lv)) if (!inFlat.has(id)) for (const sl of e.slots || []) if (sl.use === 'sleep' && !used.has(`${b}:${f}:${id}:${sl.k}`)) bedFree++;
    }
    const venues = sim.index.venues || {}, foodPlaces = [];
    for (const v of ['cafe', 'restaurant']) for (const x of venues[v] || []) if (x.b === b) foodPlaces.push(String(W.levels[B.lv[x.f]]?.name || '').trim() || this.floorName(B, x.f));
    return { ...out, bedFree, flats, flatBeds, flatShowers, flatKitchens, foodPlaces: [...new Set(foodPlaces)] };
  }
  /** Each floor of building b, for the window's picture of the building: { f, label (its number's words), name (its own,
   *  when named), named, kind ('venue' | 'flats' | 'office' | 'lobby' | 'floor'), venue, desks { seats, free }, flats
   *  { count, freeBeds } } — street floor first. */
  floorsOf(b, desks, flats) {
    const W = this.worldOf(), B = W.buildings[b], idx = this.simOf().index;
    return Array.from({ length: B.floors }, (_, f) => {
      const L = W.levels[B.lv[f]], D = desks.filter(d => d.f === f), F = flats.filter(x => x.f === f);
      const work = idx.findUses(B.lv[f], new Set(['work'])).length;
      const kind = L?.venue && L.venue !== 'lobby' ? 'venue' : (L?.units?.length ? 'flats' : work ? 'office' : f === 0 ? 'lobby' : 'floor');
      return { f, label: this.floorName(B, f), name: L?.name || '', named: !!L?.named, kind, venue: L?.venue || null, theme: L?.theme || null,
        desks: { seats: D.reduce((s, d) => s + d.seats, 0), free: D.reduce((s, d) => s + d.free, 0) }, flats: { count: (L?.units || []).filter(Boolean).length, freeBeds: F.reduce((s, x) => s + x.free, 0) } };
    });
  }
  /** The most floors building B may have: its kind's, and its lot's zoning's (server/lot-rights.js envelopes). */
  maxFloors(B) {
    const cap = ['office', 'apartment', 'hq'].includes(B.type) ? MAX_FLOORS : 4;
    const lot = B.lot ? this.posts.property?.get?.(B.lot) : null, env = lot && typeof this.rights?.envelope === 'function' ? this.rights.envelope(lot.zoning) : null;
    return Math.min(cap, Number.isFinite(env?.maxFloors) ? env.maxFloors : cap);
  }
  /** Everything the Home Base window of building b shows P. */
  status(P, b) {
    const B = this.need(P, b), W = this.worldOf();
    const rows = this.mine(P).map(x => this.row(b, x)).sort((x, y) => Number(y.here) - Number(x.here) || x.name.localeCompare(y.name));
    const set = W.homeBase?.[b] || {}, desks = this.desks(P, b), flats = this.flats(b);
    return {
      b, name: B.name || 'A building', type: B.type, floors: this.floorsOf(b, desks, flats),
      level: 'easy', levels: HB_LEVELS, rent: Number(set.rent) || 0, maxRent: MAX_RENT_VC, maxFloors: this.maxFloors(B),
      wage: this.wage?.() ?? null,
      essentials: this.essentials(b), flats, desks, agents: rows,
    };
  }
  /** The viewer's own agents with a need gone red, for the icons over their name tags: [{ i, n: ['energy', …] }]. */
  needs(P) {
    const sim = this.simOf(), out = [];
    if (!sim || !P?.account) return out;
    const now = sim.now();
    for (const { i } of this.mine(P)) {
      if (i < 0 || !sim.agents[i]?.plan) continue;
      const n = criticalNeeds(sim.brain.needsAt(sim.agents[i], now, {}));
      if (n.length) out.push({ i, n });
    }
    return out;
  }

  // ---------------------------------------------------------------- changing
  /** P's own agents asked for: ids (an array) or 'all' — those with a body in the city. */
  pick(P, ids) {
    const all = this.mine(P);
    if (ids === 'all') return all.filter(x => x.p);
    if (!Array.isArray(ids) || !ids.length || ids.length > 500) throw new HomeBaseError(400, 'bad_request', 'Choose your agents');
    return ids.map(id => {
      const x = all.find(y => y.a.id === Number(id));
      if (!x) throw new HomeBaseError(404, 'not_found', 'No such agent of yours');
      if (!x.p) throw new HomeBaseError(409, 'no_body', `${x.a.name} has no body in the city`);
      return x;
    });
  }
  /**
   * Keeps P's agents (body.agents: ids or 'all') in building b, one layer (shared/home-base.js):
   *   - body.layer 'building' — Keep in Building: { mode: 'always' | 'hours', start, end, days };
   *   - body.layer 'floor' — Keep on Floor: { f, mode, start, end, days } (needs no keep in building; its building may be
   *     another than the building layer's).
   * (No layer: a floor given — f ≥ 0 — is the floor layer, else the building one: as asked before the layers.)
   * Kept now and outside, each is brought in at once; a post outside its keeps ends. → { status, ended: [names] }.
   */
  keep(P, b, body = {}) {
    const B = this.need(P, b), sim = this.simOf();
    const layer = body.layer === 'floor' || body.layer === 'building' ? body.layer : Number(body.f) >= 0 ? 'floor' : 'building';
    const k0 = checkKeep(layer === 'floor' ? body : { ...body, f: -1 }, B.floors);
    if (k0 instanceof Error) throw new HomeBaseError(400, 'bad_keep', k0.message);
    if (layer === 'floor' && !(k0.f >= 0)) throw new HomeBaseError(400, 'bad_keep', 'Choose the floor it stays on');
    const key = layer === 'floor' ? 'keepFloor' : 'keep', list = this.pick(P, body.agents), touched = [], ended = [];
    for (const { a, i, p } of list) {
      const was = p[key];
      p[key] = { b, ...k0, since: was?.b === b && was.since ? was.since : Date.now() };
      if (p.post && !inAllKeeps(p, p.post.b, p.post.f)) { sim.setPost(i, null); this.posts.ended(a); ended.push(a.name); }
      touched.push(i);
      this.leaseCheck(a, p);
    }
    this.save({ people: touched });
    for (const i of touched) this.nudge(i);
    const when = k0.mode === 'hours' ? hoursWords({ start: k0.start, end: k0.end }) : '24/7';
    this.say(`[home-base] ${P.account.login || P.account.id} kept ${list.map(x => x.a.name).join(', ')} ${layer === 'floor' ? `on floor ${k0.f + 1} of` : 'in'} ${B.name || `building ${b}`} (${when})`);
    return { status: this.status(P, b), ended };
  }
  /**
   * Lets P's agents out (body.agents: ids, or 'all' — those with a keep layer in building b): body.layer 'building' (its
   * Keep in Building off), 'floor' (its Keep on Floor off), or 'all' (the default: Allow Open World — both off, wherever
   * they are). What is left holds it (its other layer), else it lives in the open world again.
   */
  release(P, b, body = {}) {
    this.need(P, b);
    const layer = body.layer === 'building' || body.layer === 'floor' ? body.layer : 'all';
    const has = p => !!p && ((layer !== 'floor' && p.keep) || (layer !== 'building' && p.keepFloor));
    const list = body.agents === 'all' ? this.mine(P).filter(x => has(x.p) && (x.p.keep?.b === b || x.p.keepFloor?.b === b)) : this.pick(P, body.agents).filter(x => has(x.p));
    const touched = [];
    for (const { i, p } of list) {
      if (layer !== 'floor') delete p.keep;
      if (layer !== 'building') delete p.keepFloor;
      if (!p.keep && !p.keepFloor) delete p.keepShort;
      touched.push(i);
    }
    if (touched.length) { this.save({ people: touched }); for (const i of touched) this.nudge(i); }
    if (list.length) this.say(`[home-base] ${P.account.login || P.account.id} let ${list.map(x => x.a.name).join(', ')} out ${layer === 'floor' ? 'of their floor' : layer === 'building' ? 'of their building' : 'into the open world'} (from ${this.worldOf().buildings[b]?.name || `building ${b}`}${body.agents === 'all' ? ', all' : ''})`);
    return { status: this.status(P, b) };
  }
  /** The building's Home Base rent for its owner's agents living there (whole VC a month; 0: free). */
  settings(P, b, body = {}) {
    this.need(P, b);
    const W = this.worldOf(), cur = { ...(W.homeBase?.[b] || {}) };
    if (body.rent !== undefined) {
      const v = Number(body.rent);
      if (!Number.isInteger(v) || v < 0 || v > MAX_RENT_VC) throw new HomeBaseError(400, 'bad_rent', `Rent is a whole number of VC a month, 0 to ${MAX_RENT_VC}`);
      cur.rent = v;
    }
    if (body.level !== undefined && body.level !== 'easy') throw new HomeBaseError(400, 'coming_soon', 'Medium and Hard are coming soon: Easy for now');
    W.homeBase = { ...(W.homeBase || {}), [b]: cur };
    this.save({ docs: ['homeBase'] });
    return { status: this.status(P, b) };
  }
  /** Agent body i decides again now when it is kept and outside its keep (it walks back) — or kept to a floor and on
   *  another one. */
  nudge(i) {
    const sim = this.simOf(), ag = sim?.agents[i];
    if (!ag?.plan) return;
    try {
      const now = sim.now(), k = sim.brain.keepOf(ag, now);
      if (!k) return;
      // (inside already, and staying inside with what it is doing: nothing to change)
      const here = evalPlan(ag.plan, now).ctx, act = ag.act, to = act?.ctx ?? here;
      if (here >= 0 && inKeep(k, ctxB(here), ctxF(here)) && to >= 0 && inKeep(k, ctxB(to), ctxF(to))) return;
      sim.brain.interruptSoon(ag);
    } catch (e) { this.log?.warn?.('[home-base] nudge:', e.message); }
  }
  /** Its flat leases outside its Home Base end once it lives there (it would pay rent twice). */
  leaseCheck(a, p) {
    const k = this.leases && p.home ? [p.keep, p.keepFloor].find(x => x && x.b === p.home.b) : null;
    if (!k) return;
    try {
      const n = this.leases(a.id, k.b);
      if (n && this.ownerOf(a) != null) this.notify?.(this.ownerOf(a), { t: 'mind', ev: 'note', agent: { id: a.id, name: a.name, emoji: a.emoji || '' }, text: `${a.name} lives where you keep it now: its ${n === 1 ? 'lease' : `${n} leases`} elsewhere ended, so it doesn't pay rent twice.` });
    } catch (e) { this.log?.warn?.('[home-base] leases:', e.message); }
  }
  /** The economy's day (households.js keptRent): agents that couldn't pay all their Home Base rent — let go, owners told
   *  once a day each. list: [{ p, short (cents), b, day }]. */
  rentShort(list) {
    const touched = [];
    for (const x of list) {
      const sim = this.simOf(), i = sim.people.indexOf(x.p);
      if (i < 0) continue;
      x.p.keepShort = { b: x.b, day: x.day, short: x.short };
      touched.push(i);
      const a = this.agents.byKey(x.p.agentId);
      if (!a || this.ownerOf(a) == null || this.toldShort.get(a.id) === x.day) continue;
      this.toldShort.set(a.id, x.day);
      const B = this.worldOf().buildings[x.b];
      this.notify?.(this.ownerOf(a), { t: 'mind', ev: 'note', agent: { id: a.id, name: a.name, emoji: a.emoji || '' },
        text: `${a.name} couldn't pay all of its rent at ${B?.name || 'the building you keep it in'} (${(x.short / 100).toFixed(2)} VC short). It stays: nothing is owed and nobody is evicted there. You can lower the rent in its Home Base window.` });
    }
    if (touched.length) this.save({ people: touched });
  }
  /** Every couple of minutes, each keep layer on its own (shared/home-base.js): one its owner can no longer give (the
   *  building gone or sold, the agent switched off) or whose floor is gone ends, its owner told — what is left holds it
   *  (its building layer), else it lives in the open world; a kept agent living there has no lease elsewhere. (A keep with
   *  a floor from before the layers becomes the floor layer.) */
  check() {
    const sim = this.simOf(), W = this.worldOf();
    if (!sim) return;
    try {
      const touched = [];
      for (const a of this.agents.list()) {
        const i = this.bodyOf(a), p = i >= 0 ? sim.people[i] : null;
        if (!p || (!p.keep && !p.keepFloor)) continue;
        if (p.keep && Number.isInteger(p.keep.f) && p.keep.f >= 0) {   // (from before the layers: a keep on a floor is the floor layer)
          if (!p.keepFloor) p.keepFloor = { ...p.keep };
          delete p.keep; touched.push(i);
        }
        const owner = this.ownerOf(a);
        for (const key of ['keepFloor', 'keep']) {
          const k = p[key];
          if (!k) continue;
          const B = W.buildings[k.b], gone = !B || B.gone, lost = !gone && (!a.enabled || !this.ownerHolds(owner, k.b));
          const floorGone = !gone && key === 'keepFloor' && !(Number.isInteger(k.f) && k.f >= 0 && k.f < B.floors);
          if (!gone && !lost && !floorGone) continue;
          delete p[key]; touched.push(i);
          if (!p.keep && !p.keepFloor) delete p.keepShort;
          const where = B?.name || 'a building', what = key === 'keepFloor' ? `on its floor${B ? ` of ${where}` : ''}` : `in ${where}`;
          const why = gone ? 'the building is gone' : lost ? (!a.enabled ? 'the agent is switched off' : 'its owner no longer holds the building') : 'the floor is gone';
          const left = p.keep ? `It stays in ${W.buildings[p.keep.b]?.name || 'its building'} (Keep in Building).` : p.keepFloor ? 'Its Keep on Floor still holds it.' : 'It lives in the open world again.';
          this.say(`[home-base] ${a.name} no longer kept ${what}: ${why}`);
          if (owner != null) this.notify?.(owner, { t: 'mind', ev: 'note', agent: { id: a.id, name: a.name, emoji: a.emoji || '' },
            text: `${a.name} is no longer kept ${what}: ${gone ? 'the building is gone' : lost ? 'you no longer hold that building' : 'that floor is gone'}. ${left}` });
        }
        if (p.keep || p.keepFloor) this.leaseCheck(a, p);
      }
      if (touched.length) this.save({ people: [...new Set(touched)] });
    } catch (e) { this.log?.warn?.('[home-base] check failed:', e.message); }
  }
}
