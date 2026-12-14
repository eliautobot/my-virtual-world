// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Simulation core: clock, agents, decision scheduling, plan broadcasting, agent info.
import { performance } from 'node:perf_hooks';
import { Nav, MinHeap } from './nav.js';
import { Router, evalPlan, continuePlan } from './plan.js';
import { WorldIndex } from './windex.js';
import { FaceSignals } from './face-signals.js';
import { Brain, makeAgent } from './agents.js';
import { dialogLine } from './dialog.js';
import { validatePerson, reassign } from './population.js';
import { encodePlans } from '../../shared/proto.js';
import { DriveTraffic } from './drive-traffic.js';
import { simAt, hourAt, dayAt, worldSeconds, DEFAULT_DAY_SCALE, clamp, ctxB, ctxF, WEEKDAYS, mod } from '../../shared/constants.js';
import { hashStr, RNG } from '../../shared/rng.js';
import { cleanReal, realReading, REPLAN_S } from '../../shared/real-clock.js';
import { appToArr } from '../../shared/appearance.js';

export const realNow = () => (performance.timeOrigin + performance.now()) / 1000;
const VK = 1048576;

/** A resident's look for the wire. Saved looks from before the textured characters have no character and no body type:
 *  their gender is the person's own `fem` flag, so the character picked for them is a male or a female to match. */
function lookOf(p) { return p.app && p.app.char ? p.app : { ...p.app, body: p.fem ? 1 : 0 }; }
export class Sim {
  constructor(world, people, o = {}) {
    this.world = world; this.people = people;
    this.seed = hashStr(world.seed + ':sim');
    this.clock = o.clock || Sim.defaultClock();
    this.presence = o.presence || { isWorking: () => false, info: () => null, ok: false };
    this.agentShown = o.agentShown || o.agentOk || (() => true);   // whether an agent's resident is drawn as an agent to the public (a hidden connected agent is not)
    this.agentOk = o.agentOk || (() => true);   // demo mode (WP1.11): only 3 agents are agents; the rest are residents
    this.nav = new Nav(world);
    this.router = new Router(world, this.nav);
    // Residents' drives (WP4.9): every browser draws the car along its lanes while the driver is at the wheel (one
    // resident may have more than one planned: there and back, each its own)
    this.driveTraffic = new DriveTraffic(this);
    this.drives = this.driveTraffic.records;
    this.router.taxiAvailable = path => this.driveTraffic.available(path, this.now());
    this.router.onDrive = (rec, details) => this.driveTraffic.add(rec, details);
    this.index = o.index || new WorldIndex(world);
    this.brain = new Brain(this);
    this.agents = people.map((p, i) => makeAgent(i, p, this.seed));
    this.heap = new MinHeap();
    this.dirty = new Set();
    this.listeners = new Set();
    this.actObservers = new Set();   // fn(agent, act) after each planned activity; they only look (server/agent-life/)
    this.events = new Set();
    this.faces = new FaceSignals(this);
    this.errors = []; this.errorCount = 0;
    this.budgetMs = o.budgetMs ?? 25;
    this.stats = { decisions: 0, lastTickMs: 0, maxTickMs: 0, lag: 0, plansSent: 0, bytesSent: 0, warmMs: 0 };
    this.rng = new RNG(this.seed ^ 0x5bd1e995);
  }
  static defaultClock() {
    // world starts on a Monday at 07:30, on its own time (an administrator may switch it to real time: setMode)
    return { simBase: 0, realBase: realNow(), rate: 1, dayBase: 7.5 * 3600, dayScale: DEFAULT_DAY_SCALE, mode: 'world' };
  }
  /** A saved clock set to real time at start-up (server/index.mjs): one world second a real second, the time the zone's
   *  now (the server was off a while: the world catches up). The world's own day length and speed are kept for later. */
  static realClock(clock, real, ms = Date.now()) {
    const r = cleanReal(real), t = simAt(clock, realNow()), ws = worldSeconds(clock, t);
    const world = clock.world && clock.world.dayScale > 0 ? clock.world : { dayScale: clock.dayScale > 0 && clock.mode !== 'real' ? clock.dayScale : DEFAULT_DAY_SCALE, rate: clock.rate > 0 ? clock.rate : 1 };
    return { ...clock, simBase: t, realBase: realNow(), rate: 1, dayScale: 1, dayBase: realReading(ws, r, ms) - t, mode: 'real', real: r, world };
  }
  now() { return simAt(this.clock, realNow()); }
  /** Plan continuation keeps segments that ended within this window (client clocks may lag slightly). */
  margin() { return 2 + 2 * this.clock.rate; }
  /** Decide this long (sim s) before a plan runs out so clients receive the continuation in time. */
  lead() { return 1.5 + 1.5 * this.clock.rate; }
  hour(t = this.now()) { return hourAt(this.clock, t); }
  clockInfo() {
    const t = this.now();
    return { ...this.clock, serverTime: realNow(), sim: t, hour: hourAt(this.clock, t), day: dayAt(this.clock, t), weekday: WEEKDAYS[mod(dayAt(this.clock, t), 7)] };
  }
  emit(ev) {
    if (ev.t === 'say') this.faces.speech(ev);
    for (const fn of this.events) { try { fn(ev); } catch (e) { this.noteError(e); } }
  }

  // Batch only synchronous reads of the same roster and landscape. Do not
  // freeze the clock, cache decisions, or keep a snapshot between ticks.
  planningPass(run) {
    return this.brain.withAssignments(() => this.nav.withGround(run));
  }
  warmAll(now) {
    this.planningPass(() => { for (const a of this.agents) this.brain.warm(a, now); });
  }
  start() {
    const now = this.now(), t0 = performance.now();
    this.warmAll(now);
    this.stats.warmMs = Math.round(performance.now() - t0);
  }
  commit(a, P) {
    a.plan = P;
    this.dirty.add(a.i);
    this.schedule(a);
    if (this.onCommit) this.onCommit(a, P);   // Free Will asks ahead for the decision at the end of this plan (server/free-will/)
  }
  schedule(a, traffic = false) {
    // A jam can extend a trip repeatedly. Reuse the pending wake-up
    // instead of leaving one stale heap record for every extension.
    const due = a.plan.t - this.lead();
    a.deferDecision = traffic && due >= a.queuedAt ? due : null;
    if (a.deferDecision !== null) return;
    a.queuedAt = due;
    a.ver++;
    this.heap.push(due, a.ver * VK + a.i);
  }
  noteError(e) {
    this.errorCount++;
    const msg = String(e && e.stack || e).split('\n').slice(0, 4).join(' | ');
    if (this.errors.length < 40 && !this.errors.some(x => x.msg === msg)) this.errors.push({ at: new Date().toISOString(), msg });
  }
  tick() {
    const t0 = performance.now(), now = this.now();
    if (this.heap.size && this.heap.peekKey() <= now) this.planningPass(() => this.decideDue(now, t0));
    this.stats.lag = this.heap.size ? Math.max(0, now - this.heap.peekKey()) : 0;
    const ms = performance.now() - t0;
    this.stats.lastTickMs = Math.round(ms * 10) / 10;
    this.stats.maxTickMs = Math.max(this.stats.maxTickMs * 0.999, ms);
  }
  decideDue(now, t0) {
    let n = 0;
    while (this.heap.size && this.heap.peekKey() <= now) {
      if (performance.now() - t0 > this.budgetMs) break;
      const v = this.heap.pop(), i = v % VK, ver = Math.floor(v / VK);
      const a = this.agents[i];
      if (!a || a.ver !== ver) continue;
      if (a.p.retired) continue;   // a removed agent's body is no longer planned (WP2.1)
      if (a.deferDecision != null && a.deferDecision > now) {
        a.queuedAt = a.deferDecision;
        this.heap.push(a.queuedAt, v);
        continue;
      }
      this.brain.decide(a, now);
      n++;
    }
    this.stats.decisions += n;
  }
  flush() {
    if (!this.dirty.size) return null;
    const list = [];
    for (const i of this.dirty) { const a = this.agents[i]; if (a && a.plan && !a.p.retired) list.push([i, a.plan]); }
    this.dirty.clear();
    const bufs = [];
    for (let k = 0; k < list.length; k += 4000) bufs.push(encodePlans(list.slice(k, k + 4000)));
    for (const b of bufs) { this.stats.bytesSent += b.byteLength; for (const fn of this.listeners) fn(b); }
    this.stats.plansSent += list.length;
    return bufs;
  }
  snapshot() {
    const t = this.now() - this.margin();
    const list = this.agents.filter(a => a.plan && !a.p.retired).map(a => [a.i, continuePlan(a.plan, t)]);
    const bufs = [];
    for (let k = 0; k < list.length; k += 2000) bufs.push(encodePlans(list.slice(k, k + 2000)));
    return bufs;
  }
  /** Change speed (0 = paused). Sim time stays continuous. Real time has no speed but one: false. */
  setRate(rate) {
    if (this.clock.mode === 'real') return false;
    const r = clamp(+rate || 0, 0, 60), t = this.now();
    this.clock = { ...this.clock, simBase: t, realBase: realNow(), rate: r };
    this.emit({ t: 'clock', clock: this.clockInfo() });
    return true;
  }
  /** Jump the world clock forward to hour h; every agent re-plans from scratch. Not on real time: false. */
  skipTo(h) {
    if (this.clock.mode === 'real') return false;
    const t = this.now(), cur = hourAt(this.clock, t);
    let dh = (((+h % 24) + 24) % 24) - cur; if (dh <= 0) dh += 24;
    this.clock = { ...this.clock, dayBase: this.clock.dayBase + dh * 3600 };
    this.rewarm();
    this.emit({ t: 'clock', clock: this.clockInfo() });
    return true;
  }
  /**
   * The clock's mode (shared/real-clock.js; an administrator's choice): o = { mode: 'world'|'real', real: { tz, auto,
   * offset } }. Into real time: one world second a real second, the clock set to the zone's weekday and time (forward,
   * or back at most 12 hours); the world's own day length and speed are kept. Back to the world's own time: that day
   * length and speed again (a paused world comes back running), from the time it reads now. Everyone re-plans when the
   * day length changes or the time jumps. Returns the clock info.
   */
  setMode(o, ms = Date.now()) {
    const c = this.clock, t = this.now(), ws = worldSeconds(c, t), was = c.mode === 'real' ? 'real' : 'world';
    if (o.mode === 'real') {
      const real = cleanReal(o.real, c.real?.tz), target = realReading(ws, real, ms);
      const world = was === 'real' ? c.world : { dayScale: c.dayScale, rate: c.rate > 0 ? c.rate : 1 };
      this.clock = { ...c, simBase: t, realBase: realNow(), rate: 1, dayScale: 1, dayBase: target - t, mode: 'real', real, world };
      if (was !== 'real' || Math.abs(target - ws) > REPLAN_S) this.rewarm();
    } else if (was === 'real') {
      const w = c.world || {}, dayScale = w.dayScale > 0 ? w.dayScale : DEFAULT_DAY_SCALE, rate = clamp(Number.isFinite(w.rate) && w.rate > 0 ? w.rate : 1, 0, 60);
      const { world: _w, ...rest } = c;
      this.clock = { ...rest, simBase: t, realBase: realNow(), rate, dayScale, dayBase: ws - t * dayScale, mode: 'world' };
      this.rewarm();
    } else {
      // (on its own time already: a zone chosen ahead is kept, for when it switches)
      if (!o.real) return this.clockInfo();
      this.clock = { ...c, real: cleanReal(o.real, c.real?.tz) };
    }
    this.emit({ t: 'clock', clock: this.clockInfo() });
    return this.clockInfo();
  }
  /** Real time kept (server/index.mjs: every 30 s): the clock follows the zone's. A small drift or a daylight-saving
   *  hour is set right in place; a bigger change (the computer slept, its clock was set) re-plans everyone. Returns how
   *  many seconds it moved the clock. */
  syncReal(ms = Date.now()) {
    const c = this.clock;
    if (c.mode !== 'real') return 0;
    const t = this.now(), ws = worldSeconds(c, t), d = realReading(ws, c.real, ms) - ws;
    if (Math.abs(d) < 1) return 0;
    this.clock = { ...c, simBase: t, realBase: realNow(), rate: 1, dayScale: 1, dayBase: ws + d - t };
    if (Math.abs(d) > REPLAN_S) this.rewarm();
    this.emit({ t: 'clock', clock: this.clockInfo() });
    return d;
  }
  rewarm() {
    for (const r of this.drives.values()) this.driveTraffic.remove(r);
    const now = this.now();
    this.heap = new MinHeap();
    this.brain.res.clear(); this.brain.at.clear(); this.brain.joinable.clear();
    for (const a of this.agents) { a.res = null; a.resv = null; a.act = null; a.actCtx = null; a.joinKey = null; a.queue.length = 0; a.busyUntil = 0; }
    this.warmAll(now);
  }

  // ------------------------------------------------------------------ people
  publicPerson(p, i) {
    const j = p.job || {};
    const ag = !!p.vip && this.agentShown(p.agentId);
    return { i, x: p.retired ? 1 : 0, id: p.id, n: p.name, v: ag ? p.vip : 0, e: ag ? p.emoji : '', r: ag ? p.role : '', ag: ag ? p.agentId : '', a: appToArr(lookOf(p)),
      jk: j.kind === 'vip' && !ag ? 'office' : j.kind || 'free', jt: this.publicTitle(j, ag), jb: j.b ?? -1, jf: j.f ?? -1, hb: p.home ? p.home.b : -1, hf: p.home ? p.home.f : -1, hu: p.home ? p.home.u ?? -1 : -1,
      ...(ag && p.post ? { po: 1, pb: p.post.b, pf: p.post.f } : {}) };   // (on duty around the clock: anyone may walk up and ask)
  }
  /** A job title as the public reads it: an agent's own title ("Agent at HQ") is never shown for a resident that is not shown as an agent. */
  publicTitle(j, ag) {
    if (ag) return j.title || '';
    if (j.kind === 'post') return 'Staff';   // (an agent that passes for a citizen: its role stays its own)
    if (j.kind === 'vip') return 'Office worker';
    return (j.prev === 'vip' ? 'Newcomer' : j.title) || '';
  }
  /** The drives still under way or to come (for a browser that connects now). */
  activeDrives() { return this.driveTraffic.active(this.now()); }
  residentCarsNow(traffic, obstacles = [], now = this.now()) {
    return this.nav.withGround(() => this.driveTraffic.positions(traffic, obstacles, now));
  }
  peopleList() { return this.people.map((p, i) => this.publicPerson(p, i)); }
  agentInfo(i) {
    const a = this.agents[i]; if (!a || !a.plan) return null;
    const now = this.now(), p = a.p, B = this.world.buildings;
    const e = evalPlan(a.plan, now);
    const needs = this.brain.needsAt(a, now, {});
    const act = a.act, j = p.job || {};
    const ag = !!p.vip && this.agentShown(p.agentId);
    const jobPlace = (j.b ?? -1) >= 0 && B[j.b] ? this.brain.placeName(j.b, j.f) : '';
    const r = x => Math.round(x * 100) / 100;
    return {
      i, id: p.id, name: p.name, vip: ag ? p.vip : 0, emoji: ag ? p.emoji : '', role: ag ? p.role : '', agentId: ag ? p.agentId : '', app: p.app,
      job: { kind: j.kind || 'free', title: this.publicTitle(j, ag), b: j.b ?? -1, f: j.f ?? -1, start: j.start ?? null, end: j.end ?? null, place: jobPlace },
      home: p.home ? { b: p.home.b, f: p.home.f, u: p.home.u, place: this.brain.placeName(p.home.b, p.home.f), name: B[p.home.b]?.name || '' } : null,
      post: ag && p.post ? { b: p.post.b, f: p.post.f, place: this.brain.placeName(p.post.b, p.post.f), since: p.post.since || null } : null,
      sched: p.sched, traits: p.tr,
      needs: Object.fromEntries(Object.entries(needs).map(([k, v]) => [k, r(v)])),
      act: act ? { label: act.label, icon: act.icon, use: act.use, kind: act.kind, place: act.place, holdStart: act.holdStart, holdEnd: act.holdEnd, travelEnd: act.travelEnd, b: act.b, f: act.f } : null,
      pos: { x: r(e.x), y: r(e.y), z: r(e.z), ctx: e.ctx }, moving: !!(e.s && !e.s.h),
      presence: p.vip ? this.presence.info(p.agentId) : null, now,
    };
  }
  updatePerson(i, patch) {
    const a = this.agents[i]; if (!a) return null;
    if (patch.name) a.p.name = patch.name;
    if (patch.app) a.p.app = patch.app;
    this.emit({ t: 'person', i, person: this.publicPerson(a.p, i) });
    return this.publicPerson(a.p, i);
  }
  /** A player (account withPlayer, when known) walks up to resident i at (x, z) and talks: it turns to them a moment. */
  talk(i, x, z, withPlayer = null) {
    const a = this.agents[i]; if (!a) return null;
    const prev = a.act ? { ...a.act } : null;
    const secs = this.brain.wm(4);
    const ok = this.brain.talkTo(a, x, z, secs, '', null, null, withPlayer);
    const text = dialogLine(this, a, a.rng, prev, a.p.vip ? this.presence.info(a.p.agentId) : null);
    this.emit({ t: 'say', i, text, until: this.now() + Math.min(14, Math.max(7, secs * 0.6)) });
    return { ok, text };
  }
  /** An AI agent stopping to talk with someone in person (a talk in the city, server/agent-talk/): it turns to (x, z) and
   *  stays `secs` — no line of its own and nothing shown to others (what it says is its answer, seen only by whom it talks
   *  with); while it talks it is not called away to work on a message (index.mjs: presence). False when it can't (asleep). */
  hold(i, x, z, secs = this.brain.wm(10), label = '', withIdx = null, withName = null, withPlayer = null) {
    const a = this.agents[i]; if (!a) return false;
    const marked = this.brain.bookmark(a);   // (after the talk it goes back to what it was doing: Brain.resumeActivity)
    const ok = this.brain.talkTo(a, x, z, secs, label, withIdx, withName, withPlayer);   // (withName, withPlayer: a player who walked up to it, by name and account)
    if (ok) a.talkUntil = this.now() + secs;
    else if (marked) a.resume = null;
    return ok;
  }
  command(i, cmd) { const a = this.agents[i]; if (!a) return false; return this.brain.command(a, cmd); }
  /** An order from a connected agent's own AI (server/agent-world.js): { kind, venue, minutes } → { ok, why }. */
  order(i, o) { const a = this.agents[i]; if (!a || !a.plan) return { ok: false, why: 'no_body' }; return this.brain.order(a, o); }
  /** An event at building b, floor f is over: its uses' slots emptied (server/sim/agents.js eventOver). */
  eventOver(b, f, uses) { return this.brain.eventOver(b, f, uses); }
  endOrder(i) { const a = this.agents[i]; return !!(a && this.brain.endOrder(a)); }
  orderOf(i) { const a = this.agents[i]; return a ? this.brain.liveOrder(a, this.now()) : null; }
  /** How its last order ended (until its next order), or null. */
  orderEndedOf(i) { const a = this.agents[i]; if (a) this.brain.liveOrder(a, this.now()); return a?.orderEnded || null; }
  /** Posts AI agent i at a piece of furniture around the clock ({ b, f, id, k, since }), or lets it go (null): it goes
   *  there, or back to its day, at once; everyone sees it (server/agent-posts/). o.now: it is there this moment instead
   *  of walking there (posted from the furniture itself: Brain.postNow). */
  setPost(i, post, o = {}) {
    const a = this.agents[i]; if (!a) return false;
    // (its post is its job, its job record says so: one record that every reader agrees on — the Studio, the Mind and its
    // problems, the venue's staff, the town's jobs; let go, it looks for work again: 2026-10-28, the product owner: "their
    // assigned post is their job"; "fix any inconsistencies on how a post is reported as a job")
    if (post) { a.p.post = { b: post.b, f: post.f, id: post.id, k: post.k, since: post.since }; a.p.job = this.postJob(a.p, a.p.post); }
    else { delete a.p.post; if (a.p.job?.kind === 'post') a.p.job = { kind: 'free', title: a.p.role || 'Agent', seek: 1, prev: 'vip' }; }
    this.brain.forgetAssigned?.();   // (its place is its own from now on, or no longer)
    a.resume = null;
    if (!(post && o.now && this.brain.postNow(a))) this.brain.interruptSoon(a);
    this.emit({ t: 'person', i, person: this.publicPerson(a.p, i) });
    return true;
  }
  /** The job record of person p's post: the piece it serves at, around the clock, under its role ("Host at New Radio
   *  Station"); pinned (its owner's choice: the city's placing never moves it). */
  postJob(p, post) {
    const place = this.brain.placeName(post.b, post.f) || this.world.buildings[post.b]?.name || 'its post';
    return { kind: 'post', b: post.b, f: post.f, id: post.id, k: post.k, start: 0, end: 24, days: 127, title: `${p.role || 'Agent'} at ${place}`, pin: 1 };
  }
  /** AI agent i's work changed by its owner (posts.js work): re-planned, at its desk or counter at once when its shift is
   *  on (o.now: Brain.workNow); everyone sees its new work. */
  setJob(i, o = {}) {
    const a = this.agents[i]; if (!a) return false;
    this.brain.forgetAssigned?.();   // (its desk is its own from now on: Brain.assigned)
    a.resume = null;
    if (!(o.now && this.brain.workNow(a))) this.brain.interruptSoon(a);
    this.emit({ t: 'person', i, person: this.publicPerson(a.p, i) });
    return true;
  }
  /** Resident i gives its place at work up to an AI agent its owner posts there (server/agent-posts/ here): between jobs,
   *  hired at a free place elsewhere when there is one (population.js reassign), and on its way; everyone sees it.
   *  → the indices of everyone changed (others the re-hiring placed too). */
  leaveWork(i) {
    const p = this.people[i]; if (!p || !p.job) return [];
    p.job = { kind: 'free', title: 'Between jobs', lost: 1, prev: p.job.kind };
    const changed = new Set([i, ...reassign(this.world, this.index, this.people, new RNG(`post:${i}:${Date.now()}`)).changed]);
    this.brain.forgetAssigned();
    for (const k of changed) {
      const a = this.agents[k];
      if (a?.plan) this.brain.interruptSoon(a);
      this.emit({ t: 'person', i: k, person: this.publicPerson(this.people[k], k) });
    }
    return [...changed];
  }

  // ------------------------------------------------------------------ world edits support
  /** Interrupt every agent that is (or will soon be) on any floor using level lv, or inside building b. */
  touchAgents(pred, jumpFn = null) {
    const now = this.now();
    let n = 0;
    for (const a of this.agents) {
      if (!a.plan) continue;
      let hit = false;
      const e = evalPlan(a.plan, now);
      if (pred(e.ctx)) hit = true;
      else for (const s of a.plan.segs) if (pred(s.ctx)) { hit = true; break; }
      if (!hit) continue;
      this.brain.interruptSoon(a, jumpFn ? jumpFn(a, e) : null);
      n++;
    }
    return n;
  }
  /**
   * Furniture changed (server/world/edit.js softTouch: ctx → [{ b, f, id, pts: [{ x, z, r }] }]): re-plan only the people
   * using one of those pieces or holding a place at it, those standing (or lying) where a piece was or now is, and those
   * walking on that floor (a new way round it) — everyone else carries on (a sleeper sleeps on). skip: floors already
   * re-planned as a whole.
   */
  touchUsers(soft, skip = new Set()) {
    const now = this.now();
    let n = 0;
    for (const a of this.agents) {
      if (!a.plan) continue;
      const e = evalPlan(a.plan, now);
      if (skip.has(e.ctx)) continue;
      let hit = false;
      for (const [ctx, list] of soft) {
        for (const c of list) {
          const act = a.act;
          if (act && act.b === c.b && act.f === c.f && act.id === c.id) hit = true;
          else if (a.resv?.some(key => key.startsWith(`${c.b}:${c.f}:${c.id}:`))) hit = true;   // (any stop of its plan: brain.reserve)
          else if (e.ctx === ctx && c.pts.some(p => Math.hypot(e.x - p.x, e.z - p.z) < p.r)) hit = true;
          else if (e.ctx === ctx && e.s && !e.s.h) hit = true;   // walking there: a new way round the furniture
          if (hit) break;
        }
        if (hit) break;
      }
      if (!hit) continue;
      this.brain.interruptSoon(a, null);
      n++;
    }
    return n;
  }
  revalidateOne(a) {
    const changed = validatePerson(this.world, this.index, a.p);
    if (changed) this.brain.forgetAssigned();
    return changed;
  }
  addPeople(list) {
    this.brain.forgetAssigned();
    const out = [];
    for (const p of list) {
      this.people.push(p);
      const i = this.people.length - 1;
      this.agents.push(makeAgent(i, p, this.seed));
      out.push(i);
    }
    return out;
  }
  revalidatePeople() {
    let n = 0;
    for (const a of this.agents) if (this.revalidateOne(a)) { n++; this.emit({ t: 'person', i: a.i, person: this.publicPerson(a.p, a.i) }); }
    return n;
  }
  buildingOccupancy(b) {
    const now = this.now(), floors = {};
    let total = 0;
    for (const a of this.agents) {
      if (!a.plan) continue;
      const e = evalPlan(a.plan, now);
      if (e.ctx >= 0 && ctxB(e.ctx) === b) { const f = ctxF(e.ctx); floors[f] = (floors[f] || 0) + 1; total++; }
    }
    let residents = 0, workers = 0;
    for (const p of this.people) {
      if (p.home && p.home.b === b) residents++;
      if (p.job && p.job.b === b && p.job.id !== undefined) workers++;
    }
    return { total, floors, residents, workers };
  }
  health() {
    const counts = { out: 0, inside: 0, under: 0, moving: 0 };
    const now = this.now();
    for (const a of this.agents) {
      if (!a.plan) continue;
      const e = evalPlan(a.plan, now);
      if (e.ctx === -2) counts.under++; else if (e.ctx < 0) counts.out++; else counts.inside++;
      if (e.s && !e.s.h) counts.moving++;
    }
    return { agents: this.agents.length, ...counts, stats: this.stats, heap: this.heap.size, errors: this.errorCount, lastErrors: this.errors.slice(-8),
      presence: { ok: !!this.presence.ok, source: this.presence.source || '', working: this.presence.workingList ? this.presence.workingList() : [] },
      clock: this.clockInfo(), mem: Math.round(process.memoryUsage().rss / 1048576) };
  }
}
export { ctxB, ctxF, worldSeconds };
