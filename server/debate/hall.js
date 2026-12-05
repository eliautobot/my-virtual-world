// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see
// LICENSE).
// Debates at the Debate Hall (docs/features/debate.md; shared/debate.js the rules): booked, run and scored.
// - Booking: a member (or an agent, for itself or as its owner's agent) books the hall for a motion, a format and a time,
//   takes a side and invites the other: a member, an agent, or anyone (an open seat). The moderator is the hall's own
//   (./house.js) or a member it invites. One debate in a hall at a time; so many a debater at once and a day; the
//   administrators may close booking. Only its booker (or an administrator) calls it off.
// - Who debates: members always (by microphone, or typing — the hall voices typed turns in the voice they chose); agents
//   only with a brain of their own (a model provider, or a connected AI that answers through its tools), a voice of
//   their own and an answer in time (a readiness test when they accept). Others watch.
// - Before it starts its debaters check in (members in its window, connected agents through their tools, agents with
//   a brain of their own by themselves); one who doesn't in time: it is called off (a no-show).
// - Running: its running order (shared/debate.js planOf), step by step on the server's clock — the moderator speaking
//   (the house's lines voiced by the hall; a human moderator's by microphone or typed), each side on its timer, the floor
//   turn and turn about, the chess clock's banks; one live voice at a time (only who has the floor may send); everything
//   said becomes the transcript (members' microphones heard by the hall; typed and agents' turns as written). The
//   audience — the members and agents in its room — votes before and after; the agents with a brain of their own in the
//   hall vote by themselves. Then the moderator's call, the judges, the combined scorecard; the result read out.
// - Live updates only to the debate's room (the pages watching it, ./routes.js): its state, its lines with their audio,
//   a microphone's segments and their captions, the house's reactions; the city sees a small index of what is on.
// - A debate running when the server stops goes on from the step it was in when it starts again.
import crypto from 'node:crypto';
import { DEBATE, FORMATS, SIDE, SIDES, otherSide, isSide, timingOf, planOf, durationOf, debateWords, turnWords, turnChars, scorecard, normalizeWeights } from '../../shared/debate.js';
import { JUDGES } from './house.js';
import { evalPlan } from '../sim/plan.js';
import { ctxB } from '../../shared/constants.js';
import { interiorBounds } from '../../shared/edit.js';
import { toWorld, toLocal } from '../../shared/geom.js';
import { pastRopes, foyerSpot } from '../../shared/debate-layout.js';
import { PF_USING } from '../../shared/playerproto.js';
import { femaleLook } from '../../shared/appearance.js';

const MIN = 60000, DAY = 86400000;
const READY_TTL = 3600e3, TICK_MS = 250, KEEP_DONE_DAYS = 14;
const VOICING_MS = 45000;   // words accepted in time: so long, at most, for their voice to be made (the turn waits for it)
const REACTIONS = Object.freeze(['clap', 'laugh', 'hear', 'boo']);
const newId = () => crypto.randomBytes(8).toString('hex');
const fail = (status, code, message, extra = {}) => { throw Object.assign(new Error(message), { status, code }, extra); };
const pkey = p => (p ? `${p.kind}:${p.id}` : '');

export class DebateHall {
  /**
   * @param {object} o
   * @param {object} o.dbs  the world's database (dbs.db, dbs.worldId)
   * @param {() => object} o.world, o.sim, o.mind, o.life
   * @param {object} o.agents, o.house (./house.js), o.voice (./voice.js HallVoice), o.speech (server/voice/voice.js Voice)
   * @param {(id) => object|null} o.principalFor   the principal an account acts as
   * @param {(login) => object|null} o.accountByLogin
   * @param {(id) => string} o.nameOf             an account's display name
   * @param {(accountId, m) => void} o.notify     a notification (kind debate)
   * @param {(agentId, notice) => void} o.agentNotice   a notice in a connected agent's mailbox (and its wake-up)
   * @param {(conn, frame) => void} o.send, {(frame) => void} o.broadcast
   * @param {(text) => Promise} o.screen         the world's checks and moderation for public words (the Mind's)
   */
  constructor(o) {
    Object.assign(this, { dbs: o.dbs, worldOf: o.world, simOf: o.sim || (() => null), mindOf: o.mind || (() => null), lifeOf: o.life || (() => null),
      agents: o.agents, house: o.house, voice: o.voice, speech: o.speech || null, principalFor: o.principalFor || (() => null), accountByLogin: o.accountByLogin || (() => null),
      nameOf: o.nameOf || (() => ''), notifyFn: o.notify || null, agentNotice: o.agentNotice || null, send: o.send || (() => {}), broadcast: o.broadcast || (() => {}),
      screen: o.screen || null, setting: o.setting || (() => undefined), log: o.log || console, now: o.now || (() => Date.now()), playersOf: o.players || (() => null) });
    this.sessions = new Map();  // hall b → the debate that has it now (on, or its doors open): its chamber is roped off
    this.passes = new Map();    // account id → until (ms): on its way from the reception to the seat it was given
    this.debates = new Map();   // id → debate (booked, live, and those over not long ago)
    this.runs = new Map();      // id → its live state
    this.rooms = new Map();     // id → Set of connections watching it
    this.ready = new Map();     // agent id → { at, ok, why } (its readiness test)
    this.reacts = new Map();    // id → { counts, t } (the house's reactions, a second at a time)
    this.load();
  }
  get db() { return this.dbs.db; }
  get W() { return this.dbs.worldId; }

  // ------------------------------------------------------------------ storage
  load() {
    const since = this.now() - KEEP_DONE_DAYS * DAY;
    for (const r of this.db.prepare("SELECT * FROM debates WHERE world_id = ? AND (status IN ('booked', 'live') OR starts > ?)").all(this.W, since)) {
      const d = this.of(r); this.debates.set(d.id, d);
      if (d.status === 'live') this.resume(d);
    }
  }
  of(r) {
    const j = (s, v) => { try { return s ? JSON.parse(s) : v; } catch { return v; } };
    const p = (k, id) => (k && id ? { kind: k, id: String(id) } : null);
    return { id: r.id, b: r.b, motion: r.motion, about: r.about || '', format: r.format, timing: j(r.timing_json, {}), status: r.status, starts: r.starts,
      by: { kind: r.by_kind, id: String(r.by_id) }, pro: p(r.pro_kind, r.pro_id), con: p(r.con_kind, r.con_id), ok: { pro: !!r.pro_ok, con: !!r.con_ok },
      mod: { kind: r.mod_kind || 'house', id: r.mod_id ? String(r.mod_id) : null, ok: !!r.mod_ok }, voices: j(r.voices_json, {}), run: j(r.run_json, null),
      result: j(r.result_json, null), hidden: !!r.hidden, hiddenBy: r.hidden_by ?? null, why: r.why || '', created: r.created, updated: r.updated };
  }
  write(d) {
    d.updated = this.now();
    const R = this.runs.get(d.id), run = R ? { ...(d.run || {}), live: this.snapshot(R).live } : d.run;
    this.db.prepare(`INSERT INTO debates (id, world_id, b, motion, about, format, timing_json, status, starts, by_kind, by_id, pro_kind, pro_id, pro_ok, con_kind, con_id, con_ok,
        mod_kind, mod_id, mod_ok, voices_json, run_json, result_json, hidden, hidden_by, why, created, updated)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET motion = excluded.motion, about = excluded.about, timing_json = excluded.timing_json, status = excluded.status, starts = excluded.starts,
        pro_kind = excluded.pro_kind, pro_id = excluded.pro_id, pro_ok = excluded.pro_ok, con_kind = excluded.con_kind, con_id = excluded.con_id, con_ok = excluded.con_ok,
        mod_kind = excluded.mod_kind, mod_id = excluded.mod_id, mod_ok = excluded.mod_ok, voices_json = excluded.voices_json, run_json = excluded.run_json,
        result_json = excluded.result_json, hidden = excluded.hidden, hidden_by = excluded.hidden_by, why = excluded.why, updated = excluded.updated`)
      .run(d.id, this.W, d.b, d.motion, d.about, d.format, JSON.stringify(d.timing), d.status, d.starts, d.by.kind, d.by.id, d.pro?.kind ?? null, d.pro?.id ?? null, d.ok.pro ? 1 : 0,
        d.con?.kind ?? null, d.con?.id ?? null, d.ok.con ? 1 : 0, d.mod.kind, d.mod.id, d.mod.ok ? 1 : 0, JSON.stringify(d.voices || {}), run ? JSON.stringify(run) : null,
        d.result ? JSON.stringify(d.result) : null, d.hidden ? 1 : 0, d.hiddenBy, d.why, d.created, d.updated);
  }
  debate(id) {
    const d = /^[0-9a-f]{16}$/.test(String(id || '')) ? this.debates.get(String(id)) : null;
    if (d) return d;
    const r = /^[0-9a-f]{16}$/.test(String(id || '')) ? this.db.prepare('SELECT * FROM debates WHERE world_id = ? AND id = ?').get(this.W, String(id)) : null;
    if (!r) fail(404, 'no_debate', 'There is no such debate');
    return this.of(r);
  }
  lines(id, after = 0, max = 500) {
    return this.db.prepare('SELECT * FROM debate_lines WHERE debate = ? AND n > ? ORDER BY n LIMIT ?').all(id, after, max)
      .map(r => ({ n: r.n, at: r.at, role: r.role, step: r.step, name: r.name, text: r.text, source: r.source, secs: r.seconds }));
  }
  votesOf(id) {
    return this.db.prepare('SELECT voter_kind, voter_id, before_vote, after_vote FROM debate_votes WHERE debate = ?').all(id)
      .map(r => ({ voter: { kind: r.voter_kind, id: r.voter_id }, before: r.before_vote, after: r.after_vote }));
  }

  // ------------------------------------------------------------------ who
  /** Whether `who` is participant p (an account, an agent) or manages it (an agent's owner). */
  same(who, p) { return !!(who && p && who.kind === p.kind && String(who.id) === String(p.id)); }
  manages(who, p) {
    if (this.same(who, p)) return true;
    if (who?.kind !== 'account' || p?.kind !== 'agent') return false;
    const a = this.agents.get(Number(p.id));
    return !!(a && who.P && this.agents.canManage(who.P, a));
  }
  /** The side an agent `who` manages argues (its owner, or one it is shared with to manage) — or null. Its say in the
   *  debate is its agent's: it watches, it doesn't vote. */
  agentSideOf(d, who) { return who?.kind === 'account' ? SIDES.find(s => d[s]?.kind === 'agent' && this.manages(who, d[s])) || null : null; }
  isAdmin(who) { return !!(who && who.kind === 'account' && (who.admin || who.manager)); }
  nameOfP(p) {
    if (!p) return 'an open seat';
    if (p.kind === 'agent') return this.agents.get(Number(p.id))?.name || 'An agent';
    return this.nameOf(Number(p.id)) || 'A member';
  }
  roleOf(d, who) {
    if (!who) return null;
    for (const s of SIDES) if (this.same(who, d[s])) return s;
    if (d.mod.kind === 'account' && who.kind === 'account' && d.mod.id === String(who.id)) return 'mod';
    return null;
  }
  /** Whether an agent may debate, and why not: a brain of its own (a model provider or a connected AI), a voice. */
  agentWhy(a) {
    if (!a || !a.enabled) return 'That agent isn\'t available';
    const connected = String(a.key || '').startsWith('ext-');
    if (!connected) {
      const br = this.mindOf()?.brainOf?.(a);
      if (!br?.connection || !br.own) return `${a.name} has no brain of its own (a model provider) to debate with`;
    }
    if (this.speech) {
      const P = this.principalFor(a.ownerId ?? null);
      let sp = null; try { sp = P ? this.speech.speaker(P, { agent: a }) : null; } catch { sp = null; }
      if (!sp || sp.source === 'browser') return `${a.name} has no voice of its own (a voice service): give it one in its Studio`;
    }
    return null;
  }
  isConnected(a) { return String(a?.key || '').startsWith('ext-'); }
  /** An agent's readiness test: its brain answers in time (a connected AI: answering through its tools is its test). */
  async readyTest(a) {
    if (this.isConnected(a)) return null;
    const hit = this.ready.get(a.id);
    if (hit && this.now() - hit.at < READY_TTL) return hit.ok ? null : hit.why;
    const br = this.mindOf()?.brainOf?.(a);
    let why = null;
    try {
      const r = await this.house.completeFn(br.connection, { system: 'You are being checked before a timed debate. Reply with the single word READY.', turns: [{ role: 'user', text: 'Ready?' }], maxTokens: 8, temperature: 0, timeoutMs: 20000, thinking: 'off' });
      if (!/ready/i.test(String(r?.text || ''))) why = `${a.name}'s brain didn't answer the readiness test as asked`;
    } catch (e) { why = `${a.name}'s brain didn't answer in time (${e.code || 'no answer'})`; }
    this.ready.set(a.id, { at: this.now(), ok: !why, why });
    return why;
  }
  /** Settings: the hall's limits. */
  limits() {
    const n = (k, d, lo, hi) => { const v = Math.round(Number(this.setting(k))); return Number.isFinite(v) && v >= lo && v <= hi ? v : d; };
    const open = this.setting('debate.open');
    return { open: open === undefined || open === null ? true : !!open && open !== 'false', perMember: n('debate.perMember', 2, 1, 10), perDay: n('debate.perDay', 3, 1, 50),
      maxLive: n('debate.maxLive', 3, 1, 20), maxMinutes: n('debate.maxMinutes', 90, 20, DEBATE.maxMinutes), agentVoters: n('debate.agentVoters', 8, 0, 40), voteSeconds: n('debate.voteSeconds', DEBATE.voteSeconds, 10, 300),
      weights: normalizeWeights({ audience: this.setting('debate.weightAudience'), judges: this.setting('debate.weightJudges'), moderator: this.setting('debate.weightModerator') }) };
  }
  hall(b) {
    const B = this.worldOf()?.buildings?.[Number(b)];
    if (!B || B.gone || !B.debate) fail(404, 'no_hall', 'That is not a Debate Hall');
    return B;
  }
  halls() { return (this.worldOf()?.buildings || []).filter(B => B && !B.gone && B.debate).map(B => ({ b: B.idx, name: B.name })); }
  /** Whether hall b still stands (a hall closed — its module removed or its building demolished — calls off what it holds). */
  stands(b) { const B = this.worldOf()?.buildings?.[Number(b)]; return !!(B && !B.gone && B.debate); }

  // ------------------------------------------------------------------ what people see
  pub(d, who = null, { full = false } = {}) {
    const R = this.runs.get(d.id), mine = this.roleOf(d, who), F = FORMATS[d.format];
    const side = s => (d[s] ? { name: this.nameOfP(d[s]), kind: d[s].kind, ...(d[s].kind === 'agent' ? { agent: Number(d[s].id) } : { account: Number(d[s].id) }), ok: d.ok[s], ...(R ? { here: true } : d.run?.here ? { here: !!d.run.here[s] } : {}) } : null);
    const out = { id: d.id, b: d.b, hall: this.worldOf()?.buildings?.[d.b]?.name || 'Debate Hall', motion: d.motion, about: d.about, format: d.format, formatLabel: F?.label || d.format,
      timing: d.timing, minutes: Math.ceil(durationOf(d.format, d.timing) / 60), starts: d.starts, status: d.status, pro: side('pro'), con: side('con'),
      mod: d.mod.kind === 'house' ? { house: true, name: this.house.name() } : { name: this.nameOf(Number(d.mod.id)) || 'A member', account: Number(d.mod.id), ok: d.mod.ok },
      booker: this.nameOfP(d.by), ...(d.why ? { why: d.why } : {}), ...(d.hidden ? { hidden: true } : {}), ...(d.status === 'booked' && this.doorsOpen(d) ? { doors: true } : {}),
      ...(d.result ? { result: full ? d.result : { winner: d.result.winner, pro: d.result.pro, con: d.result.con, ...(d.result.conceded ? { conceded: d.result.conceded } : {}) } } : {}),
      can: this.can(d, who), ...(mine ? { you: mine } : !mine && this.agentSideOf(d, who) ? { yours: this.agentSideOf(d, who) } : {}), ...(who && this.manages(who, d.by) ? { booked: true } : {}) };
    if (R) out.live = this.stateOf(d, R);
    return out;
  }
  can(d, who) {
    if (!who) return {};
    const booker = this.manages(who, d.by), admin = this.isAdmin(who), open = d.status === 'booked';
    const invited = s => open && d[s] && !d.ok[s] && this.manages(who, d[s]);
    const takeable = open && SIDES.some(s => !d[s]) && !SIDES.some(s => this.manages(who, d[s]));
    return { cancel: open && (booker || admin) || (d.status === 'live' && admin), accept: SIDES.some(invited), take: takeable, leave: open && SIDES.some(s => d[s] && d.ok[s] && this.manages(who, d[s]) && !this.manages(who, d.by)),
      moderate: open && d.mod.kind === 'account' && !d.mod.ok && who.kind === 'account' && d.mod.id === String(who.id), checkin: this.checkinOpen(d) && SIDES.concat(['mod']).some(s => this.needsCheckin(d, s, who)),
      hide: admin };
  }
  list({ b = null, who = null } = {}) {
    const now = this.now(), all = [...this.debates.values()].filter(d => (b === null || d.b === b) && (!d.hidden || this.isAdmin(who) || SIDES.some(s => this.manages(who, d[s]))));
    const live = all.filter(d => d.status === 'live').sort((x, y) => x.starts - y.starts);
    const upcoming = all.filter(d => d.status === 'booked').sort((x, y) => x.starts - y.starts);
    const past = all.filter(d => d.status === 'done' || (d.status === 'cancelled' && now - d.updated < DAY)).sort((x, y) => y.starts - x.starts).slice(0, 30);
    return { live: live.map(d => this.pub(d, who)), upcoming: upcoming.map(d => this.pub(d, who)), past: past.map(d => this.pub(d, who)), halls: this.halls(), limits: this.limits(), voice: this.voice.status() };
  }
  /** A debate in full: its words, sides, its transcript, its result. */
  /** A hidden debate is seen by administrators and its own debaters only (for the rest: no such debate). */
  mustSee(d, who) { if (d.hidden && !this.isAdmin(who) && !SIDES.some(s => this.manages(who, d[s]))) fail(404, 'no_debate', 'There is no such debate'); }
  detail(id, who = null) {
    const d = this.debate(id);
    this.mustSee(d, who);
    return { debate: this.pub(d, who, { full: true }), lines: this.lines(d.id) };
  }
  /** The small index the whole city gets: what is on now (a marker on the hall). */
  index() {
    // (the hall's own moderator, when it moderates: its name and its look — at its dais while it is on, render/debate-room.js)
    const look = String(this.setting('debate.moderatorLook') || 'm02'), house = d => d.mod.kind === 'house' || (d.status === 'live' && this.runs.get(d.id)?.house);
    return [...this.debates.values()].filter(d => !d.hidden && (d.status === 'live' || this.doorsOpen(d))).map(d => ({ id: d.id, b: d.b, motion: d.motion, status: d.status === 'live' ? 'live' : 'doors',
      ...(house(d) && look !== 'none' ? { mod: { name: this.house.name(), look } } : {}) }));
  }
  tellIndex() { this.broadcast({ t: 'dbidx', live: this.index() }); }

  // ------------------------------------------------------------------ booking
  participant(who, as) {
    const s = String(as ?? 'me');
    if (s === 'me' || s === '') return { kind: who.kind, id: String(who.id) };
    const m = /^agent:(\d{1,12})$/.exec(s);
    if (!m) fail(400, 'bad_as', 'as is "me" or "agent:<id>" (an agent you manage)');
    const p = { kind: 'agent', id: m[1] };
    if (!this.manages(who, p)) fail(403, 'not_yours', 'You don\'t manage that agent');
    return p;
  }
  /** Why participant p can't take part: an agent's readiness, its limits. */
  async mayDebate(p, skipId = null) {
    if (p.kind === 'agent') {
      const a = this.agents.get(Number(p.id)); const why = this.agentWhy(a);
      if (why) fail(409, 'not_ready', why);
      const t = await this.readyTest(a); if (t) fail(409, 'not_ready', t);
    }
    const L = this.limits(), mine = [...this.debates.values()].filter(d => d.id !== skipId && ['booked', 'live'].includes(d.status) && SIDES.some(s => this.same(p, d[s]))).length;
    if (mine >= L.perMember) fail(409, 'too_many', `${this.nameOfP(p)} has ${L.perMember === 1 ? 'a debate' : `${L.perMember} debates`} booked already: one at a time`);
  }
  clashWhy(b, starts, ends, skip = null) {
    for (const d of this.debates.values()) {
      if (d.id === skip || d.b !== b || !['booked', 'live'].includes(d.status)) continue;
      const e = d.starts + durationOf(d.format, d.timing) * 1000 + 10 * MIN;
      if (starts < e && d.starts < ends) return `«${d.motion}» has the hall then (${new Date(d.starts).toISOString().slice(0, 16).replace('T', ' ')} UTC)`;
    }
    return null;
  }
  async create(who, o = {}) {
    const B = this.hall(o.b), L = this.limits(), now = this.now();
    if (!L.open && !this.isAdmin(who)) fail(403, 'closed', 'The Debate Hall is booked by its administrators for now');
    const words = debateWords(o); if (words.why) fail(400, 'bad_motion', words.why);
    const format = String(o.format || 'moderated'); if (!FORMATS[format]) fail(400, 'bad_format', `format is one of ${Object.keys(FORMATS).join(', ')}`);
    const timing = timingOf(format, o.timing || {}); if (timing instanceof Error) fail(400, 'bad_timing', timing.message);
    const mins = Math.ceil(durationOf(format, timing) / 60);
    if (mins > L.maxMinutes) fail(400, 'too_long', `A debate here runs at most ${L.maxMinutes} minutes; that one would run ${mins}`);
    const starts = Math.round(Number(o.starts));
    // (an administrator may book one to start at once: a house exhibition, a demonstration)
    const lead = this.isAdmin(who) ? 0 : DEBATE.leadMinutes * MIN - 30000;
    if (!Number.isFinite(starts) || starts < now + lead) fail(400, 'bad_time', lead ? `A debate starts at least ${DEBATE.leadMinutes} minutes from now` : 'That time has passed: choose a time from now on');
    if (starts > now + DEBATE.aheadDays * DAY) fail(400, 'bad_time', `A debate is booked at most ${DEBATE.aheadDays} days ahead`);
    const clash = this.clashWhy(B.idx, starts, starts + mins * MIN + 10 * MIN); if (clash) fail(409, 'clash', clash);
    const side = isSide(o.side) ? o.side : 'pro', me = this.participant(who, o.as);
    const today = [...this.debates.values()].filter(d => this.same(who, d.by) && now - d.created < DAY).length;
    if (today >= L.perDay && !this.isAdmin(who)) fail(429, 'daily_limit', `At most ${L.perDay} debates booked a day`, { retryAfter: 3600 });
    await this.mayDebate(me);
    // the other side: a member by login, an agent by id, or open
    let opp = null;
    const op = o.opponent;
    if (op && typeof op === 'object' && op.login) {
      const acc = this.accountByLogin(String(op.login).slice(0, 64));
      if (!acc) fail(404, 'no_member', 'There is no member with that login');
      opp = { kind: 'account', id: String(acc.id) };
    } else if (op && typeof op === 'object' && op.agent !== undefined) {
      const a = this.agents.get(Number(op.agent)); if (!a) fail(404, 'no_agent', 'There is no such agent');
      opp = { kind: 'agent', id: String(a.id) };
      const why = this.agentWhy(a); if (why) fail(409, 'not_ready', why);
    } else if (op !== undefined && op !== null && op !== 'open') fail(400, 'bad_opponent', 'opponent is { login }, { agent } or "open"');
    if (opp && pkey(opp) === pkey(me)) fail(400, 'bad_opponent', 'Not against yourself');
    // the moderator: the hall's own, or a member invited
    let mod = { kind: 'house', id: null, ok: true };
    if (o.moderator && typeof o.moderator === 'object' && o.moderator.login) {
      const acc = this.accountByLogin(String(o.moderator.login).slice(0, 64));
      if (!acc) fail(404, 'no_member', 'There is no member with that login (the moderator)');
      if ([me, opp].some(p => p && p.kind === 'account' && p.id === String(acc.id))) fail(400, 'bad_moderator', 'A debater can\'t moderate their own debate');
      mod = { kind: 'account', id: String(acc.id), ok: false };
    }
    const d = { id: newId(), b: B.idx, ...{ motion: words.motion, about: words.about }, format, timing, status: 'booked', starts, by: { kind: who.kind, id: String(who.id) },
      pro: side === 'pro' ? me : opp, con: side === 'con' ? me : opp, ok: { pro: side === 'pro', con: side === 'con' }, mod,
      voices: o.voice && me.kind === 'account' ? { [side]: String(o.voice).slice(0, 80) } : {}, run: { here: {} }, result: null, hidden: false, hiddenBy: null, why: '', created: now, updated: now };
    this.debates.set(d.id, d); this.write(d);
    if (opp) this.invite(d, otherSide(side));
    if (mod.kind === 'account') this.tell(Number(mod.id), { title: `Moderate a debate? «${d.motion}»`, body: `${this.nameOfP(d.by)} asks you to moderate, ${new Date(starts).toUTCString().slice(0, 22)}`, link: { debate: d.id } });
    return d;
  }
  invite(d, s) {
    const p = d[s]; if (!p) return;
    const body = `${this.nameOfP(d.by)} invites ${p.kind === 'agent' ? this.nameOfP(p) : 'you'} to debate «${d.motion}» for the ${SIDE[s].name}, ${new Date(d.starts).toUTCString().slice(0, 22)}`;
    if (p.kind === 'account') this.tell(Number(p.id), { title: 'An invitation to debate', body, link: { debate: d.id } });
    else {
      const a = this.agents.get(Number(p.id));
      if (a && this.isConnected(a)) this.agentNotice?.(a.id, { kind: 'invited', debate: d.id, motion: d.motion, side: s, starts: d.starts, say: 'Answer with debate_accept or debate_decline.' });
      if (a?.ownerId) this.tell(a.ownerId, { title: `An invitation for ${a.name} to debate`, body, link: { debate: d.id } });
    }
  }
  /** A notice for a connected agent taking part (its mailbox: server/agent-world.js debateNotice). */
  noticeAgent(p, n) { if (p?.kind !== 'agent') return; const a = this.agents.get(Number(p.id)); if (a && this.isConnected(a)) { try { this.agentNotice?.(a.id, n); } catch (e) { this.log.warn?.(`[debate] notice: ${e.message}`); } } }
  tell(accountId, m) { try { if (accountId) this.notifyFn?.(accountId, m); } catch (e) { this.log.warn?.(`[debate] notify: ${e.message}`); } }
  mustBook(d) { if (d.status !== 'booked') fail(409, 'not_booked', d.status === 'live' ? 'That debate is on now' : 'That debate is over or called off'); }
  async accept(who, id) {
    const d = this.debate(id); this.mustBook(d);
    const s = SIDES.find(x => d[x] && !d.ok[x] && this.manages(who, d[x]));
    if (!s) fail(403, 'not_invited', 'You aren\'t invited to that debate');
    await this.mayDebate(d[s], d.id);
    d.ok[s] = true; this.write(d);
    this.tell(this.accountOfP(d.by), { title: `${this.nameOfP(d[s])} will debate «${d.motion}»`, body: `For the ${SIDE[s].name}.`, link: { debate: d.id } });
    this.roomState(d);
    return d;
  }
  decline(who, id) {
    const d = this.debate(id); this.mustBook(d);
    const s = SIDES.find(x => d[x] && !d.ok[x] && this.manages(who, d[x]));
    if (s) {
      const was = this.nameOfP(d[s]); d[s] = null; d.ok[s] = false; this.write(d);
      this.tell(this.accountOfP(d.by), { title: `${was} won't debate «${d.motion}»`, body: `The ${SIDE[s].name}'s seat is open for anyone to take now.`, link: { debate: d.id } });
      return d;
    }
    if (d.mod.kind === 'account' && !d.mod.ok && who.kind === 'account' && d.mod.id === String(who.id)) {
      d.mod = { kind: 'house', id: null, ok: true }; this.write(d);
      this.tell(this.accountOfP(d.by), { title: `${this.nameOf(Number(who.id))} won't moderate «${d.motion}»`, body: 'The hall\'s own moderator will.', link: { debate: d.id } });
      return d;
    }
    fail(403, 'not_invited', 'You aren\'t invited to that debate');
  }
  /** The moderator invited says yes. */
  moderate(who, id) {
    const d = this.debate(id); this.mustBook(d);
    if (!(d.mod.kind === 'account' && who.kind === 'account' && d.mod.id === String(who.id))) fail(403, 'not_invited', 'You aren\'t asked to moderate that debate');
    d.mod.ok = true; this.write(d); return d;
  }
  /** Anyone eligible takes an open seat. */
  async take(who, id, as = 'me') {
    const d = this.debate(id); this.mustBook(d);
    const s = SIDES.find(x => !d[x]); if (!s) fail(409, 'full', 'Both seats are taken');
    const p = this.participant(who, as);
    if (SIDES.some(x => d[x] && (pkey(d[x]) === pkey(p) || this.manages(who, d[x])))) fail(409, 'already', 'You (or your agent) already debate it');
    if (d.mod.kind === 'account' && p.kind === 'account' && d.mod.id === p.id) fail(409, 'already', 'You moderate it');
    await this.mayDebate(p, d.id);
    d[s] = p; d.ok[s] = true; this.write(d);
    this.tell(this.accountOfP(d.by), { title: `${this.nameOfP(p)} takes the ${SIDE[s].name} in «${d.motion}»`, body: 'Both seats are filled.', link: { debate: d.id } });
    this.roomState(d);
    return d;
  }
  /** A debater (not its booker) gives up its seat. */
  leave(who, id) {
    const d = this.debate(id); this.mustBook(d);
    const s = SIDES.find(x => d[x] && this.manages(who, d[x]));
    if (!s) fail(403, 'not_yours', 'You don\'t debate that one');
    if (!d.ok[s]) fail(409, 'invited', 'You are invited: decline it instead');
    if (this.manages(who, d.by)) fail(409, 'booker', 'You booked it: call it off instead');
    const was = this.nameOfP(d[s]); d[s] = null; d.ok[s] = false; this.write(d);
    this.tell(this.accountOfP(d.by), { title: `${was} left «${d.motion}»`, body: `The ${SIDE[s].name}'s seat is open again.`, link: { debate: d.id } });
    return d;
  }
  cancel(who, id, why = '') {
    const d = this.debate(id);
    if (!['booked', 'live'].includes(d.status)) fail(409, 'over', 'That debate is over already');
    const admin = this.isAdmin(who);
    if (d.status === 'live' && !admin) fail(403, 'forbidden', 'Only an administrator stops a debate under way');
    if (!admin && !this.manages(who, d.by)) fail(403, 'not_yours', 'Only whoever booked it (or an administrator) calls it off');
    this.close(d, 'cancelled', admin && !this.manages(who, d.by) ? `called off by an administrator${why ? `: ${String(why).slice(0, 140)}` : ''}` : 'called off');
    return d;
  }
  hide(who, id, hide = true, why = '') {
    if (!this.isAdmin(who)) fail(403, 'forbidden', 'Only administrators hide debates');
    const d = this.debate(id);
    d.hidden = !!hide; d.hiddenBy = hide ? Number(who.id) : null;
    if (hide && d.status === 'live') this.close(d, 'cancelled', `stopped by an administrator${why ? `: ${String(why).slice(0, 140)}` : ''}`);
    else this.write(d);
    this.tellIndex();
    return d;
  }
  accountOfP(p) {
    if (!p) return null;
    if (p.kind === 'account') return Number(p.id);
    return this.agents.get(Number(p.id))?.ownerId ?? null;
  }

  // ------------------------------------------------------------------ check-in
  checkinOpen(d) { const now = this.now(); return d.status === 'booked' && now >= d.starts - DEBATE.checkinMinutes * MIN && now <= d.starts + DEBATE.graceMinutes * MIN; }
  needsCheckin(d, role, who) {
    if (role === 'mod') return d.mod.kind === 'account' && d.mod.ok && who?.kind === 'account' && d.mod.id === String(who.id) && !d.run?.here?.mod;
    const p = d[role]; if (!p || !d.ok[role] || d.run?.here?.[role]) return false;
    if (p.kind === 'account') return this.same(who, p);
    const a = this.agents.get(Number(p.id));
    return !!a && this.isConnected(a) && this.same(who, p);
  }
  checkin(who, id) {
    const d = this.debate(id);
    if (!this.checkinOpen(d)) fail(409, 'not_now', `Check in from ${DEBATE.checkinMinutes} minutes before it starts`);
    const role = [...SIDES, 'mod'].find(r => this.needsCheckin(d, r, who));
    if (!role) fail(403, 'not_yours', 'Nothing to check in for there');
    d.run = { ...(d.run || {}), here: { ...(d.run?.here || {}), [role]: true } };
    this.write(d); this.roomState(d);
    return d;
  }
  /** Agents with a brain of their own check in by themselves (still able: their readiness again). */
  async autoCheckin(d) {
    for (const s of SIDES) {
      const p = d[s]; if (!p || p.kind !== 'agent' || d.run?.here?.[s]) continue;
      const a = this.agents.get(Number(p.id)); if (!a || this.isConnected(a)) continue;
      const why = this.agentWhy(a) || await this.readyTest(a);
      if (!why) { d.run = { ...(d.run || {}), here: { ...(d.run?.here || {}), [s]: true } }; this.write(d); this.roomState(d); }
    }
  }

  // ------------------------------------------------------------------ the clock
  start() { this.tickT = setInterval(() => { this.tick().catch(e => this.log.error?.(`[debate] tick: ${e.stack || e.message}`)); }, TICK_MS); this.tickT.unref?.(); return this; }
  stop() { clearInterval(this.tickT); }
  async tick() {
    const now = this.now();
    this.sessionsTick();
    for (const d of this.debates.values()) {
      // its hall closed: a debate under way stops, one booked is called off when its check-in opens (an undo before then
      // keeps the booking)
      if ((d.status === 'live' || (d.status === 'booked' && now >= d.starts - DEBATE.checkinMinutes * MIN)) && !this.stands(d.b)) { this.close(d, 'cancelled', 'the Debate Hall closed'); continue; }
      if (d.status === 'booked') {
        if (now >= d.starts - DEBATE.checkinMinutes * MIN && !d.run?.reminded) {
          d.run = { ...(d.run || {}), reminded: true }; this.write(d);
          // (its debaters who said yes: a member to check in; an agent's owner that it checks in by itself, or by its tools)
          for (const s of SIDES) {
            const p = d[s]; if (!p || !d.ok[s]) continue;
            const a = p.kind === 'agent' ? this.agents.get(Number(p.id)) : null;
            const body = !a ? 'Check in at the Debate Hall: it starts on time.' : this.isConnected(a) ? `${a.name} checks in with its tools (debate_checkin): it starts on time.` : `${a.name} checks in by itself and debates for the ${SIDE[s].name}.`;
            this.tell(this.accountOfP(p), { title: `«${d.motion}» starts soon`, body, link: { debate: d.id } });
          }
          for (const s of SIDES) this.noticeAgent(d[s], { kind: 'starts_soon', debate: d.id, motion: d.motion, side: s, starts: d.starts, say: 'Check in with debate_checkin: it starts on time, without you if you aren\'t there.' });
          if (d.mod.kind === 'account' && d.mod.ok) this.tell(Number(d.mod.id), { title: `«${d.motion}» starts soon`, body: 'Check in to moderate.', link: { debate: d.id } });
        }
        if (now >= d.starts - DEBATE.checkinMinutes * MIN && !d.run?.autoAt) { d.run = { ...(d.run || {}), autoAt: now }; this.autoCheckin(d).catch(() => {}); }
        if (this.doorsOpen(d)) { if (!d.run?.doors) { d.run = { ...(d.run || {}), doors: now }; this.write(d); this.tellIndex(); } this.toLecterns(d); }   // (the city comes in; its agent debaters to their places as they check in)
        if (now >= d.starts) {
          const ready = SIDES.every(s => d[s] && d.ok[s] && d.run?.here?.[s]);
          if (ready) { if (this.liveCount() < this.limits().maxLive) await this.begin(d); }
          else if (now >= d.starts + DEBATE.graceMinutes * MIN) this.close(d, 'cancelled', SIDES.some(s => !d[s] || !d.ok[s]) ? 'a seat was never filled' : `a debater didn't check in (${SIDES.filter(s => !d.run?.here?.[s]).map(s => this.nameOfP(d[s])).join(', ')})`);
        }
      } else if (d.status === 'live') {
        const R = this.runs.get(d.id);
        if (R && !R.busy) await this.step(d, R);
      } else if ((d.status === 'done' || d.status === 'cancelled') && now - d.updated > KEEP_DONE_DAYS * DAY) this.debates.delete(d.id);
    }
    this.flushReactions();
  }
  liveCount() { return [...this.debates.values()].filter(d => d.status === 'live').length; }

  // ------------------------------------------------------------------ running it
  names(d) { return { pro: this.nameOfP(d.pro), con: this.nameOfP(d.con), mod: d.mod.kind === 'house' ? this.house.name() : this.nameOf(Number(d.mod.id)) || 'The Moderator' }; }
  houseModerates(d) { return d.mod.kind === 'house' || !d.run?.here?.mod; }
  /** Who argues each side, with the words for them from their characters (an agent's body; a member's own look, when the
   *  city has it): { pro: { name, pron }, con } — for the house's prompts (house.js motion). */
  castOf(d) {
    const pron = p => {
      try {
        if (p?.kind === 'agent') { const g = this.speech?.genderOf?.(this.agents.get(Number(p.id))); return g === 'male' ? 'he/him' : g === 'female' ? 'she/her' : null; }
        const look = p?.kind === 'account' ? this.playersOf?.()?.byId?.get(Number(p.id))?.look : null;
        return look ? (femaleLook(look) ? 'she/her' : 'he/him') : null;
      } catch { return null; }
    };
    return Object.fromEntries(SIDES.map(s => [s, { name: this.nameOfP(d[s]), pron: pron(d[s]) }]));
  }
  async begin(d) {
    d.status = 'live'; d.run = { ...(d.run || {}), began: this.now() }; d.cast = this.castOf(d);
    const R = { plan: planOf(d.format, d.timing, { voteSeconds: this.limits().voteSeconds }), i: -1, at: this.now(), end: null, floor: null, turn: null, banks: null, turns: 0, prep: null, qn: 0, votes: null, present: new Set(), watchers: new Map(),
      lineN: 0, busy: false, house: this.houseModerates(d), call: null, judges: null, judging: null };
    this.runs.set(d.id, R);
    for (const c of this.rooms.get(d.id) || []) if (c.P?.account) R.present.add(String(c.P.account.id));   // (those already watching are in its audience)
    this.write(d); this.tellIndex(); this.toLecterns(d, { again: true });   // (there since its doors opened: held from now to its end)
    R.busy = true;
    try {
      const qn = d.format === 'moderated' ? d.timing.questions : 0;
      R.prep = R.house ? await this.house.prepare({ ...d, formatLabel: FORMATS[d.format].label }, this.names(d), qn) : { questions: [] };
    } finally { R.busy = false; }
    await this.next(d, R);
  }
  /** A debate running when the server stopped: on from the step it was in. */
  resume(d) {
    const s = d.run?.live; if (!s) { d.status = 'cancelled'; d.why = 'interrupted'; this.write(d); return; }
    d.cast = this.castOf(d);
    const R = { plan: planOf(d.format, d.timing, { voteSeconds: this.limits().voteSeconds }), i: s.i - 1, at: this.now(), end: null, floor: null, turn: null, banks: s.banks || null, turns: s.turns || 0, prep: s.prep || { questions: [] }, qn: s.qn || 0,
      votes: null, present: new Set(s.present || []), watchers: new Map(), lineN: this.db.prepare('SELECT MAX(n) AS n FROM debate_lines WHERE debate = ?').get(d.id)?.n || 0, busy: false, house: this.houseModerates(d), call: s.call || null, judges: null, judging: null, resumed: true };
    this.runs.set(d.id, R);
    this.toLecterns(d, { again: true });   // (the world restarted too: back to them)
  }

  // ------------------------------------------------------------------ the hall in the city (server/sim/agents.js)
  /** Whether debate d has its hall now for the city: on, or about to be — both its seats taken and its doors open
   *  (DEBATE.doorsMinutes before it starts: 2026-12-04, its audience from across the city walked in with minutes left;
   *  an audience comes before the start, as to any show). Hidden ones never. */
  doorsOpen(d) {
    if (d.hidden) return false;
    if (d.status === 'live') return this.runs.has(d.id);
    return d.status === 'booked' && this.now() >= d.starts - DEBATE.doorsMinutes * MIN && SIDES.every(s => d[s] && d.ok[s]);
  }
  /** Real seconds left in hall b of the debate there now — on, or with its doors open (0: none) — its audience from the
   *  city stays till then. */
  leftAt(b) {
    for (const d of this.debates.values()) {
      if (d.b !== b || !this.doorsOpen(d)) continue;
      const end = (d.status === 'live' ? d.run?.began || d.starts : Math.max(d.starts, this.now())) + durationOf(d.format, d.timing) * 1000 + MIN;
      return Math.max(60, (end - this.now()) / 1000);
    }
    return 0;
  }
  /** Whether a resident (p: its person) may take a slot of an event's use at floor f of building b (shared/catalog.js
   *  EVENT_USES): a hall's benches while a debate is on there or its doors are open; its lecterns its own agent debaters';
   *  its dais nobody's in the city (the moderator is the hall's own, or a member at their screen). */
  eventUse(p, b, f, use) {
    if (f !== 0 || !this.worldOf()?.buildings?.[b]?.debate) return false;
    if (use === 'debate') return this.leftAt(b) > 0;
    if (use !== 'debater') return false;
    const a = p?.agentId ? this.agents.byKey(p.agentId) : null; if (!a) return false;
    for (const d of this.debates.values()) if (d.b === b && this.doorsOpen(d) && SIDES.some(s => d[s]?.kind === 'agent' && Number(d[s].id) === a.id)) return true;
    return false;
  }
  /** A side's lectern in hall d.b: the Pro's the one at the lower x of the chamber, the Con's the other (layouts.js debateChamber). */
  lecternOf(d, side) {
    const W = this.worldOf(), B = W?.buildings?.[d.b], L = B ? W.levels[B.lv[0]] : null;
    const ls = (L?.items || []).filter(it => it.t === 'debate_lectern').sort((x, y) => x.x - y.x);
    return ls.length === 2 ? ls[side === 'pro' ? 0 : 1] : null;
  }
  // ------------------------------------------------------------------ the house: its ropes, its seats
  /** The sessions now (tick): halls whose chamber is the house's — a debate on there, or its doors open. A hall that has
   *  just become one: anyone standing in its chamber without a reason to be there is shown back to its entrance hall. */
  sessionsTick() {
    const was = this.sessions, now = new Map();
    for (const d of this.debates.values()) if (this.doorsOpen(d)) now.set(d.b, d);
    this.sessions = now;
    for (const [b, d] of now) if (was.get(b) !== d) this.clearChamber(d);
    for (const [k, t] of this.passes) if (t < this.now()) this.passes.delete(k);
  }
  /** The hall's floor-0 point (building b's own x, z) is past its ropes while it is in session. */
  roped(b, f, lx, lz) {
    if (f !== 0 || !this.sessions.has(b)) return false;
    const B = this.worldOf()?.buildings?.[b]; return !!B && pastRopes(interiorBounds(B), lz);
  }
  /** Whether a player (account id) may be at (x, z) on floor ctx: anywhere but a hall's chamber in session — unless one
   *  of its debaters or its member moderator, seated (using a seat), or on its way to the seat it was just given. */
  playerMay(id, x, z, ctx, using) {
    if (ctx < 0 || (ctx & 63) !== 0 || using) return true;
    const b = ctx >> 6, d = this.sessions.get(b); if (!d) return true;
    const B = this.worldOf()?.buildings?.[b]; if (!B) return true;
    const l = toLocal(B, x, z); if (!pastRopes(interiorBounds(B), l.z)) return true;
    if ((this.passes.get(String(id)) || 0) > this.now()) return true;
    const who = { kind: 'account', id: String(id) };
    return SIDES.some(s => this.same(who, d[s])) || (d.mod.kind === 'account' && d.mod.id === String(id));
  }
  /** Players standing in a hall's chamber as it becomes a session (not seated, not its debaters): to its entrance hall. */
  clearChamber(d) {
    const pl = this.playersOf?.(), B = this.worldOf()?.buildings?.[d.b]; if (!pl?.byId || !B) return;
    let k = 0;
    for (const p of pl.byId.values()) {
      if (p.ctx !== d.b * 64 || this.playerMay(p.id, p.x, p.z, p.ctx, (p.flags & PF_USING) !== 0)) continue;   // (seated already: a spectator)
      this.toFoyer(p, B, k++, 'A debate is about to begin: the chamber is the house\'s now — take a seat at the reception');
    }
  }
  toFoyer(p, B, k, text) {
    const pl = this.playersOf?.(); if (!pl) return;
    const s = foyerSpot(interiorBounds(B), B.door?.x || 0, k), w = toWorld(B, s.x, s.z);
    pl.place(p, w.x, w.z, B.idx * 64, null, text);
  }
  /** A player takes a seat in hall b's house (Play mode, at its reception, while it is in session): a free one of its
   *  benches' seats — none a resident holds or a player is on — given to it, the player put at its way in. → { b, item,
   *  slot } (the client sits it down there: player.js sitAt). */
  seat(who, b) {
    if (who?.kind !== 'account') fail(403, 'members', 'Sign in to take a seat');
    const d = this.sessions.get(Number(b)); if (!d) fail(409, 'not_now', 'No debate is on there: the hall is open to walk about');
    const pl = this.playersOf?.(), p = pl?.byId?.get(Number(who.id)), sim = this.simOf(), B = this.worldOf()?.buildings?.[d.b];
    if (!p || !sim?.brain || !B) fail(409, 'not_here', 'Come into the hall in Play mode first');
    if (p.ctx !== d.b * 64) fail(409, 'not_here', 'You are not in the hall');
    const free = sim.brain.freeSlots(d.b, 0, 'debate', -1);
    if (!free.length) fail(409, 'full', 'The house is full');
    // the nearest to the entrance hall (a short walk in), a little spread
    const ib = interiorBounds(B), pick = free.map(e => ({ e, k: Math.abs(e[2].az - (ib.z1 - 13)) + Math.abs(e[2].ax) * 0.15 + (crypto.randomInt(100) / 100) })).sort((x, y) => x.k - y.k)[0].e;
    const [item, slot, s] = pick, w = toWorld(B, s.ax, s.az);
    this.passes.set(String(who.id), this.now() + 20000);
    pl.place(p, w.x, w.z, p.ctx, null, null, { tell: false });   // (the browser sits it down there itself: no correction)
    return { b: d.b, item, slot, debate: d.id };
  }
  /** A seated player leaves the house (it stood up): back to the entrance hall, quietly. */
  unseat(who, b) {
    const pl = this.playersOf?.(), p = pl?.byId?.get(Number(who?.id)), B = this.worldOf()?.buildings?.[Number(b)];
    if (!p || !B || p.ctx !== B.idx * 64) fail(409, 'not_here', 'You are not in the hall');
    this.passes.delete(String(who.id));
    this.toFoyer(p, B, crypto.randomInt(6), 'You leave the house quietly');
    return { ok: true };
  }
  /** Its agent debaters' bodies walk to their lecterns and stand there till it ends (an order of the world's: its own
   *  life resumes after — server/sim/agents.js useOrder). */
  toLecterns(d, { again = false } = {}) {
    const sim = this.simOf(), life = this.lifeOf(), B = this.worldOf()?.buildings?.[d.b];
    if (!sim?.order || !life?.byAgent || !B) return;
    const mins = Math.max(10, Math.min(8 * 60, this.leftAt(d.b) * Math.max(0, sim.clock?.rate ?? 1) * (sim.clock?.dayScale || 16) / 60));
    // (each sent when its doors open, once it has checked in; again when it starts — its stay held from then to its
    // end, however fast the world's clock — and after a restart)
    const sent = d.run?.lecterns || {};
    for (const s of SIDES) {
      const p = d[s]; if (p?.kind !== 'agent') continue;
      if (!again && (sent[s] === 'ok' || (sent[s] && d.status === 'booked'))) continue;
      if (d.status === 'booked' && !d.run?.here?.[s]) continue;
      const i = life.byAgent.get(Number(p.id)), it = this.lecternOf(d, s);
      let ok = false;
      if (i !== undefined && it) {
        try {
          const r = sim.order(i, { kind: 'use', venue: { b: d.b, f: 0, x: B.x, z: B.z }, piece: it.id, use: 'debater', minutes: mins, maxMinutes: mins, whole: true, via: 'debate' });
          ok = !!r?.ok; if (!ok) this.log.info?.(`[debate] ${this.nameOfP(p)} can't come to the lectern: ${r?.why}`);
        } catch (e) { this.log.warn?.(`[debate] lectern: ${e.message}`); }
      }
      d.run = { ...(d.run || {}), lecterns: { ...(d.run?.lecterns || {}), [s]: ok ? 'ok' : 'tried' } };
    }
  }
  snapshot(R) { return { live: { i: R.i, banks: R.banks, turns: R.turns, prep: R.prep, qn: R.qn, present: [...R.present].slice(0, 2000), call: R.call } }; }
  /** The state the room sees. */
  stateOf(d, R) {
    const st = R.plan[R.i] || null, now = this.now();
    return { i: R.i, steps: R.plan.map(s => ({ k: s.k, label: s.label, ...(s.side ? { side: s.side } : {}) })), step: st ? { k: st.k, label: st.label, ...(st.side ? { side: st.side } : {}) } : null,
      now, end: R.end, floor: R.floor, turn: R.turn ? { side: R.turn.side, at: R.turn.at, end: R.turn.end, said: R.turn.said, mode: R.turn.mode } : null,
      banks: R.banks ? { pro: Math.max(0, Math.round(this.bankLeft(R, 'pro'))), con: Math.max(0, Math.round(this.bankLeft(R, 'con'))) } : null,
      votes: R.votes, voters: R.votes ? this.db.prepare(`SELECT COUNT(*) AS n FROM debate_votes WHERE debate = ? AND ${R.votes === 'before' ? 'before_vote' : 'after_vote'} IS NOT NULL`).get(d.id).n : null,
      watching: this.rooms.get(d.id)?.size || 0, names: this.names(d), house: R.house };
  }
  roomState(d) { const R = this.runs.get(d.id); this.toRoom(d.id, { t: 'dbs', id: d.id, d: this.pub(d, null) }); void R; }
  toRoom(id, frame, except = null) { const set = this.rooms.get(id); if (!set) return; const text = JSON.stringify(frame); for (const c of set) if (c !== except && c.readyState === 1) { try { c.send(text); } catch { /* gone */ } } }
  /** A line of the transcript: kept, and sent to the room with its audio (to play at `at`). */
  line(d, R, { role, name, text, source, clip = null, at = null, force = false }) {
    if (R.conceded && !force) return 0;   // (conceded: nothing still on its way is said after it — only the concession)
    const n = ++R.lineN, when = at ?? this.now();
    this.db.prepare('INSERT INTO debate_lines (debate, n, at, role, step, name, text, source, seconds) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(d.id, n, when, role, Math.max(0, R.i), String(name).slice(0, 80), String(text).slice(0, 4000), source, clip?.seconds || 0);
    this.toRoom(d.id, { t: 'dbl', id: d.id, line: { n, at: when, role, name, text, source, ...(clip ? { clip: clip.id, secs: clip.seconds } : {}) } });
    return n;
  }
  /** How long a line takes to hear (its audio) or read (its words). */
  lineSecs(text, clip) { return clip?.seconds ? clip.seconds + 0.4 : Math.min(9, 1.2 + String(text).length / 25); }
  /** The moderator speaks (the house's words voiced by the hall): seconds until it has finished. */
  async houseSay(d, R, text, { force = false } = {}) {
    if (!text || (R.conceded && !force)) return 0;
    const clip = await this.voice.speak(d.id, text, this.voice.moderatorVoice());
    this.line(d, R, { role: 'mod', name: this.house.name(), text, source: 'house', clip, force });
    return this.lineSecs(text, clip);
  }
  /** On to the next step. */
  async next(d, R) {
    if (d.status !== 'live' || R.conceded) return;
    R.busy = true;
    try {
      await this.flushMod(d, R);
      R.i++; R.turn = null; R.floor = null; R.votes = null; R.end = null;
      const st = R.plan[R.i];
      if (!st) return;
      this.write(d);
      if (R.resumed) { R.resumed = false; await this.houseSay(d, R, 'We resume after a short interruption.'); }
      const say = async text => (R.house ? this.houseSay(d, R, text) : 0);
      const T = d.timing;
      switch (st.k) {
        case 'intro': {
          if (R.house) { const s = await say(R.prep?.intro || this.house.introWords(d, this.names(d))); R.end = this.now() + s * 1000; }
          else { R.floor = 'mod'; R.turn = { side: 'mod', at: this.now(), end: this.now() + DEBATE.introSeconds * 1000, said: false, mode: null, seg: [] }; R.end = R.turn.end; }
          break;
        }
        case 'vote_before': case 'vote_after': {
          const s = await say(this.house.handover(st, this.names(d), T));
          R.votes = st.k === 'vote_before' ? 'before' : 'after'; R.end = this.now() + (s + st.secs) * 1000;
          this.agentVotes(d, R, R.votes).catch(e => this.log.warn?.(`[debate] agents' votes: ${e.message}`));
          break;
        }
        case 'opening': case 'answer': case 'closing': {
          const s = await say(this.house.handover(st, this.names(d), T));
          this.giveFloor(d, R, st.side, st.secs, s);
          R.end = R.turn.end;
          break;
        }
        case 'question': {
          if (R.house) { const q = R.prep?.questions?.[R.qn] || this.house.stock(R.qn + 1)[R.qn]; R.qn++; const s = await say(`Question ${st.n}. ${q}`); R.end = this.now() + s * 1000; }
          else { R.floor = 'mod'; R.turn = { side: 'mod', at: this.now(), end: this.now() + DEBATE.questionSeconds * 1000, said: false, mode: null, seg: [] }; R.end = R.turn.end; }
          break;
        }
        case 'floor': {
          const s = await say(this.house.handover(st, this.names(d), T));
          R.floorEnd = this.now() + (s + st.secs) * 1000; R.turns = 0;
          this.giveFloor(d, R, 'pro', Math.min(T.turnMax, st.secs), s);
          R.end = R.floorEnd;
          break;
        }
        case 'bouts': {
          const s = await say(this.house.handover(st, this.names(d), T));
          R.banks = { pro: T.bank, con: T.bank, used: { pro: 0, con: 0 } }; R.turns = 0;
          this.giveFloor(d, R, 'pro', Math.min(T.turnMax, T.bank), s);
          R.end = null;
          break;
        }
        case 'call': {
          await say(this.house.handover(st, this.names(d), T));
          this.startJudging(d, R);
          if (R.house) { R.call = await this.house.call(d, this.lines(d.id)); R.end = this.now(); }
          else { R.floor = 'mod'; R.end = this.now() + DEBATE.callSeconds * 1000; }
          break;
        }
        case 'judging': { R.end = this.now() + 120000; break; }
        case 'results': { await this.results(d, R); return; }
        default: R.end = this.now();
      }
      this.roomState(d);
    } finally { R.busy = false; }
  }
  /** A human moderator spoke by microphone this step: its words kept as a line before the next. */
  async flushMod(d, R) {
    const t = R.turn; if (!t || t.side !== 'mod' || t.mode !== 'mic' || t.flushed) return;
    t.flushed = true;
    if (t.pending?.size) await Promise.race([Promise.allSettled([...t.pending]), new Promise(r => setTimeout(r, 6000))]);
    const text = t.seg.filter(x => x.text).sort((a, b) => a.seq - b.seq).map(x => x.text).join(' ').replace(/\s+/g, ' ').trim();
    if (text) this.line(d, R, { role: 'mod', name: this.names(d).mod, text, source: 'mic', at: t.at });
  }
  /** The tick for a live debate: a turn or a step whose time is up, a floor turn and turn about, the bouts' clock. */
  async step(d, R) {
    const now = this.now(), st = R.plan[R.i];
    if (!st || R.conceded) return;
    if (st.k === 'judging') { if (R.judges || now >= R.end) await this.next(d, R); return; }
    if (R.turn && R.turn.side !== 'mod') {
      if (R.turn.voicing > now) return;   // (words accepted in time, being voiced: heard in full — spoken)
      if (st.k === 'bouts') { const left = this.bankLeft(R, R.turn.side); if (left <= 0 && now >= R.turn.at) return this.endTurn(d, R, 'time'); }
      if (now >= R.turn.end && !R.turn.ending) return this.endTurn(d, R, 'time');
      return;
    }
    if (R.end !== null && now >= R.end) await this.next(d, R);
  }
  bankLeft(R, side) {
    if (!R.banks) return 0;
    const run = R.turn && R.turn.side === side && this.now() > R.turn.at ? (this.now() - R.turn.at) / 1000 : 0;
    return R.banks[side] - R.banks.used[side] - run;
  }
  /** Side gets the floor for secs (after `wait` seconds: the moderator's words); its debater is asked if it is an agent. */
  giveFloor(d, R, side, secs, wait = 0) {
    if (R.conceded) return;
    const at = this.now() + Math.max(0, wait) * 1000;
    R.floor = side; R.turn = { side, at, end: at + secs * 1000, secs, said: false, mode: null, seg: [], text: [] };
    const p = d[side], a = p?.kind === 'agent' ? this.agents.get(Number(p.id)) : null;
    if (a && !this.isConnected(a)) this.agentTurn(d, R, R.turn, a).catch(e => this.log.warn?.(`[debate] ${a.name}'s turn: ${e.message}`));
    else if (a) this.agentNotice?.(a.id, { kind: 'turn', debate: d.id, motion: d.motion, side, step: R.plan[R.i]?.label, seconds: secs, say: `Your turn: call debate_speak with your words within ${secs} seconds (at most ${turnChars(secs)} characters).` });
    this.roomState(d);
  }
  /**
   * An agent with a brain of its own takes its turn: its words, voiced in its own voice. It finds them while the moderator
   * hands it the floor, and its turn's seconds are what it says — the time its brain and its voice take is not taken from
   * them (2026-12-04: an opening of 45 seconds was cut to the 29 its brain had left it): words by the turn's end, heard
   * in full from when they begin (its clock: its words'; in bouts, its bank spent from then).
   */
  async agentTurn(d, R, turn, a) {
    if (R.turn !== turn || d.status !== 'live') return;
    const br = this.mindOf()?.brainOf?.(a); if (!br?.connection) return;
    const secs = Math.max(5, Math.floor(turn.secs || (turn.end - turn.at) / 1000));
    let text = '';
    try { text = await this.house.turn(br.connection, a, d, this.lines(d.id), R.plan[R.i], turn.side, secs, this.mindOf()?.selfOf?.(a), Math.max(5000, turn.end - this.now() - 1500)); } catch (e) { this.log.warn?.(`[debate] ${a.name} had no words (${e.code || e.message})`); }
    if (R.turn !== turn || d.status !== 'live' || !text) return;
    await this.spoken(d, R, turn, text, 'agent', a, true);
  }
  /** Words for the side that has the floor (typed by a member, an agent's): checked, voiced, heard in full from when the
   *  turn begins (no sooner), and the turn ends with them. A member's (an agent's by its tools) within the seconds it has
   *  left; `found` (the hall's own brain found them for an agent): within its turn's (agentTurn). */
  async spoken(d, R, turn, raw, source, agent = null, found = false) {
    const left = Math.max(1, (turn.end - this.now()) / 1000), side = turn.side;
    let text = turnWords(raw, found ? Math.max(left, turn.secs || 0) : left);
    if (!text) fail(400, 'nothing', 'Nothing to say');
    if (this.screen) {
      const s = await this.screen(text).catch(() => ({ ok: true, text }));
      if (!s.ok && s.moderation !== 'unchecked') { this.log.info?.(`[debate] ${side === 'mod' ? 'the moderator' : this.nameOfP(d[side])}'s words withheld (${s.moderation}${s.reason ? `: ${s.reason}` : ''}${s.categories?.length ? `: ${s.categories.join(', ')}` : ''})`); text = '[words withheld by the hall\'s moderation]'; source = 'withheld'; }
      else if (s.ok && s.text) text = s.text;
    }
    turn.said = true; turn.mode = source; turn.voicing = this.now() + VOICING_MS;
    const role = side === 'mod' ? 'mod' : side, name = side === 'mod' ? this.names(d).mod : this.nameOfP(d[side]);
    let clip = null;
    // (a member moderating speaks in the moderator's voice; a debater in the one chosen; an agent in its own)
    if (source !== 'withheld') clip = agent ? (await this.voice.speakAgent(d.id, agent, text)) || (await this.voice.speak(d.id, text, this.voice.defaultVoice()))
      : await this.voice.speak(d.id, text, side === 'mod' ? this.voice.moderatorVoice() : d.voices?.[side] || this.voice.defaultVoice());
    const early = turn.at - this.now(); if (early > 0) await new Promise(r => setTimeout(r, early));   // (the handover heard first)
    turn.voicing = 0;
    if (R.turn !== turn || d.status !== 'live') return;
    const at = this.now();
    if (found) turn.at = at;   // (its words begin now: its turn's clock, and its bank, from them)
    this.line(d, R, { role, name, text, source, clip, at });
    // (the turn ends once its words have been heard: accepted in time, they are heard in full — their voice's making
    // isn't taken from them)
    turn.end = at + this.lineSecs(text, clip) * 1000;
    if (R.turn === turn && side === 'mod') R.end = turn.end;
    this.roomState(d);
  }
  /** A turn is over: its microphone's words kept, the next turn or step. */
  async endTurn(d, R, why) {
    const turn = R.turn; if (!turn || turn.ending) return;
    turn.ending = true; R.busy = true;
    try {
      // (a microphone's last segments still being heard: a moment for them)
      if (turn.pending?.size) await Promise.race([Promise.allSettled([...turn.pending]), new Promise(r => setTimeout(r, 6000))]);
      if (turn.mode === 'mic') {
        const text = turn.seg.filter(s => s.text).sort((a, b) => a.seq - b.seq).map(s => s.text).join(' ').replace(/\s+/g, ' ').trim();
        if (text) turn.line = this.line(d, R, { role: turn.side === 'mod' ? 'mod' : turn.side, name: turn.side === 'mod' ? this.names(d).mod : this.nameOfP(d[turn.side]), text, source: 'mic', at: turn.at });
      }
      if (!turn.said && turn.mode !== 'mic' && turn.side !== 'mod') this.line(d, R, { role: turn.side, name: this.nameOfP(d[turn.side]), text: '(no answer in time)', source: 'silent' });
      const st = R.plan[R.i], now = this.now();
      if (st.k === 'bouts') {
        R.banks.used[turn.side] += Math.max(0, (Math.min(now, turn.end) - turn.at) / 1000);
        R.turns++;
        const nextSide = otherSide(turn.side), left = R.banks[nextSide] - R.banks.used[nextSide], bothDone = SIDES.every(s => R.banks[s] - R.banks.used[s] <= 0.5);
        R.turn = null;
        if (R.turns >= 2 * d.timing.bouts || bothDone) { R.end = now; }
        else if (left > 0.5) this.giveFloor(d, R, nextSide, Math.min(d.timing.turnMax, left), 0.4);
        else { const s2 = turn.side, l2 = R.banks[s2] - R.banks.used[s2]; this.giveFloor(d, R, s2, Math.min(d.timing.turnMax, l2), 0.4); }
      } else if (st.k === 'floor') {
        R.turns++; R.turn = null;
        const left = (R.floorEnd - now) / 1000;
        if (left > 5) this.giveFloor(d, R, otherSide(turn.side), Math.min(d.timing.turnMax, left), 0.4);
        else R.end = now;
      } else { R.turn = null; R.end = now; }
      this.roomState(d);
    } finally { R.busy = false; }
  }
  /** The side with the floor (or the moderator) says it is done. */
  yieldTurn(who, id) {
    const d = this.live(id), R = this.runs.get(d.id), side = this.floorRole(d, R, who);
    if (side === 'mod' && R.plan[R.i]?.k === 'call') fail(409, 'call', 'Make your call first');
    if (side === 'mod') R.end = this.now();
    else R.turn.end = Math.min(R.turn.end, this.now());
    return { ok: true };
  }
  /**
   * A debater concedes while it is on — a member debating, an agent's owner for it, a connected agent by its tools
   * (2026-12-04, the product owner: can a debater quit or concede?): its clock stops, nothing more is asked or said, the
   * moderator says so and the other side wins by concession. → { ok, winner }.
   */
  async concede(who, id) {
    const d = this.live(id), R = this.runs.get(d.id);
    const s = SIDES.find(x => d[x] && this.manages(who, d[x]));
    if (!s) fail(403, 'not_yours', 'Only a debater, or its agent\'s owner, concedes');
    if (R.conceded || R.plan[R.i]?.k === 'results') fail(409, 'ending', 'It is ending already');
    const w = otherSide(s), names = this.names(d);
    R.conceded = s; R.turn = null; R.floor = null; R.votes = null; R.end = null; R.busy = true;
    try {
      d.result = { winner: w, pro: w === 'pro' ? 100 : 0, con: w === 'con' ? 100 : 0, conceded: s, parts: null, judges: [], call: null, names, at: this.now() };
      this.line(d, R, { role: s, name: names[s], text: '(concedes the debate)', source: 'concede', force: true });
      this.roomState(d);
      await this.houseSay(d, R, this.house.concedeWords(names, s), { force: true });
      const watched = [...R.watchers.keys()].map(Number);
      this.close(d, 'done', '');
      for (const x of SIDES) this.noticeAgent(d[x], { kind: 'result', debate: d.id, motion: d.motion, side: x, winner: SIDE[w].name, conceded: SIDE[s].name, score: x === s ? 'you conceded' : 'the other side conceded' });
      for (const p of [d.pro, d.con, d.by]) { const acc = this.accountOfP(p); if (acc) this.tell(acc, { title: `«${d.motion}»: ${names[s]} conceded`, body: `${names[w]} won, for the ${SIDE[w].name}.`, link: { debate: d.id } }); }
      this.remember(d, { winner: w, pro: d.result.pro, con: d.result.con }, names, watched, `${names[s]} conceded: ${names[w]} won`);
    } finally { R.busy = false; }
    return { ok: true, winner: w };
  }
  live(id) { const d = this.debate(id); if (d.status !== 'live' || !this.runs.get(d.id)) fail(409, 'not_live', 'That debate isn\'t on now'); return d; }
  /** Who has the floor now among who (a member's own side, a connected agent's, the human moderator's), or an error. */
  floorRole(d, R, who) {
    const t = R.turn;
    if (R.floor === 'mod') { if (!R.house && who?.kind === 'account' && d.mod.kind === 'account' && d.mod.id === String(who.id)) return 'mod'; fail(403, 'not_your_turn', 'The moderator has the floor'); }
    if (!t || this.now() < t.at - 500) fail(409, 'not_your_turn', 'Nobody has the floor just now');
    if (!this.same(who, d[t.side])) fail(403, 'not_your_turn', 'It isn\'t your turn');
    return t.side;
  }
  /** Typed words (a member's, a connected agent's, a human moderator's) for the floor. */
  async say(who, id, text) {
    const d = this.live(id), R = this.runs.get(d.id), side = this.floorRole(d, R, who);
    const turn = R.turn || { side: 'mod', at: this.now(), end: this.now() + DEBATE.questionSeconds * 1000, said: false, seg: [] };
    if (turn.said) fail(409, 'said', 'Said: the floor passes when your words have been heard');
    if (turn.mode === 'mic') fail(409, 'mic', 'You are speaking by microphone this turn');
    if (!R.turn) R.turn = turn;
    const a = who.kind === 'agent' ? who.agent : null;
    await this.spoken(d, R, turn, text, a ? 'agent' : 'typed', a);
    void side;
    return { ok: true };
  }

  // ------------------------------------------------------------------ microphones
  /** A segment of a member's live microphone (WS): relayed to the room at once, heard by the hall (a caption). */
  mic(conn, m) {
    const d = this.debates.get(String(m.id || '')), R = d ? this.runs.get(d.id) : null;
    if (!d || !R || d.status !== 'live') return;
    const who = conn.P?.account ? { kind: 'account', id: String(conn.P.account.id) } : null;
    let side;
    try { side = this.floorRole(d, R, who); } catch { return this.send(conn, { t: 'dbe', id: d.id, code: 'not_your_turn' }); }
    const turn = R.turn || (side === 'mod' ? (R.turn = { side: 'mod', at: this.now(), end: R.end || this.now() + DEBATE.questionSeconds * 1000, said: false, seg: [] }) : null);
    if (!turn || turn.said) return;
    const seq = Math.round(Number(m.seq)), data = typeof m.data === 'string' ? m.data : '', mime = String(m.mime || '');
    if (!Number.isInteger(seq) || seq < 0 || seq > 100000 || !/^audio\/(webm|ogg|mp4|mpeg|wav)(;[\w=., -]{0,60})?$/.test(mime) || !data || data.length > Math.ceil(DEBATE.segmentBytes * 4 / 3) + 8) return this.send(conn, { t: 'dbe', id: d.id, code: 'bad_segment' });
    // (a burst a speaker may send: about two segments a second, no more)
    const now = this.now(), rate = conn.dbRate || (conn.dbRate = { t: now, n: 0 });
    rate.n = Math.max(0, rate.n - (now - rate.t) / (DEBATE.segmentMs / 2)); rate.t = now;
    if (rate.n + 1 > 8) return this.send(conn, { t: 'dbe', id: d.id, code: 'slow_down' });
    rate.n++;
    const buf = Buffer.from(data, 'base64');
    if (buf.length < 32 || buf.length > DEBATE.segmentBytes) return this.send(conn, { t: 'dbe', id: d.id, code: 'bad_segment' });
    turn.mode = 'mic';
    this.toRoom(d.id, { t: 'dbm', id: d.id, role: side === 'mod' ? 'mod' : side, seq, mime, data, at: now }, conn);
    const seg = { seq, text: '' }; turn.seg.push(seg);
    if (turn.seg.length > 400) turn.seg.shift();
    const p = this.voice.transcribe(d.id, buf).then(text => {
      if (!text) return;
      seg.text = text.slice(0, 600);
      this.toRoom(d.id, { t: 'dbc', id: d.id, role: side === 'mod' ? 'mod' : side, seq, text: seg.text });
    }).finally(() => turn.pending?.delete(p));
    (turn.pending ||= new Set()).add(p);
  }

  // ------------------------------------------------------------------ the room
  enter(conn, id) {
    const d = this.debates.get(String(id || ''));
    if (!d || (d.hidden && !['admin', 'owner'].includes(conn.P?.role))) return this.send(conn, { t: 'dbe', id: String(id || '').slice(0, 20), code: 'no_debate' });
    let set = this.rooms.get(d.id); if (!set) this.rooms.set(d.id, set = new Set());
    if (set.size >= 5000) return this.send(conn, { t: 'dbe', id: d.id, code: 'full' });
    set.add(conn); (conn.debateRooms ||= new Set()).add(d.id);
    if (conn.debateRooms.size > 3) { const first = [...conn.debateRooms][0]; this.exit(conn, first); }
    const R = this.runs.get(d.id);
    if (R && conn.P?.account) R.present.add(String(conn.P.account.id));
    const who = conn.P?.account ? { kind: 'account', id: String(conn.P.account.id), P: conn.P } : null;
    this.send(conn, { t: 'dbs', id: d.id, d: this.pub(d, who), lines: this.lines(d.id).slice(-60) });
  }
  exit(conn, id) { const set = this.rooms.get(String(id)); if (set) { set.delete(conn); if (!set.size) this.rooms.delete(String(id)); } conn.debateRooms?.delete(String(id)); }
  gone(conn) { for (const id of [...(conn.debateRooms || [])]) this.exit(conn, id); }
  /** A reaction from the house (clap, laugh, hear hear, boo): counted, sent to the room once a second. */
  react(conn, m) {
    const d = this.debates.get(String(m.id || '')); if (!d || d.status !== 'live' || !this.rooms.get(d.id)?.has(conn) || !REACTIONS.includes(m.r)) return;
    const now = this.now(); if (now - (conn.dbReactAt || 0) < 700) return; conn.dbReactAt = now;
    const k = this.reacts.get(d.id) || { counts: {}, t: now }; k.counts[m.r] = (k.counts[m.r] || 0) + 1; this.reacts.set(d.id, k);
  }
  flushReactions() {
    const now = this.now();
    for (const [id, k] of this.reacts) if (now - k.t >= 1000) { this.toRoom(id, { t: 'dbr', id, counts: k.counts }); this.reacts.delete(id); }
  }
  /** A connected agent watching (its tools): in its audience. */
  watch(who, id) {
    const d = this.debate(id); this.mustSee(d, who); const R = this.runs.get(d.id);
    if (R && who.kind === 'agent') R.watchers.set(String(who.id), this.now());
    return d;
  }

  // ------------------------------------------------------------------ votes
  /** A vote from the audience (a member in its room, an agent watching): pro, con or undecided, while its vote is open. */
  vote(who, id, side) {
    const d = this.live(id), R = this.runs.get(d.id); this.mustSee(d, who);
    if (!R.votes) fail(409, 'not_now', 'The vote isn\'t open now');
    if (!['pro', 'con', 'undecided'].includes(side)) fail(400, 'bad_vote', 'side is pro, con or undecided');
    if (this.roleOf(d, who)) fail(403, 'debater', 'Debaters and the moderator don\'t vote');
    if (this.agentSideOf(d, who)) fail(403, 'debater', 'Your agent argues this debate: you watch it, the house votes');
    const present = who.kind === 'account' ? R.present.has(String(who.id)) : (this.now() - (R.watchers.get(String(who.id)) || 0) < 10 * MIN);
    if (!present) fail(403, 'not_here', who.kind === 'account' ? 'Watch the debate to vote in it' : 'Watch the debate (debate_watch) to vote in it');
    this.putVote(d, who, R.votes, side);
    return { ok: true };
  }
  putVote(d, voter, when, side) {
    const col = when === 'before' ? 'before_vote' : 'after_vote';
    this.db.prepare(`INSERT INTO debate_votes (debate, voter_kind, voter_id, ${col}, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (debate, voter_kind, voter_id) DO UPDATE SET ${col} = excluded.${col}, at = excluded.at`)
      .run(d.id, voter.kind, String(voter.id), side, this.now());
  }
  /** The agents in the hall with a brain of their own vote by themselves (so many at most: debate.agentVoters). */
  async agentVotes(d, R, when) {
    const max = this.limits().agentVoters; if (!max) return;
    const sim = this.simOf(), life = this.lifeOf(), mind = this.mindOf(); if (!sim || !life?.byAgent || !mind) return;
    const took = new Set(SIDES.map(s => d[s]).filter(p => p?.kind === 'agent').map(p => Number(p.id)));
    const voters = [];
    for (const [agentId, i] of life.byAgent) {
      if (voters.length >= max * 3) break;
      if (took.has(agentId)) continue;
      const pl = sim.agents?.[i]?.plan; if (!pl) continue;
      let here; try { here = evalPlan(pl, sim.now()); } catch { continue; }
      if (!(here?.ctx >= 0) || ctxB(here.ctx) !== d.b) continue;
      const a = this.agents.get(agentId), br = a ? mind.brainOf(a) : null;
      if (br?.connection && br.own) voters.push({ a, c: br.connection });
    }
    const lines = when === 'after' ? this.lines(d.id) : [];
    await Promise.allSettled(voters.slice(0, max).map(async ({ a, c }) => {
      const v = await this.house.vote(c, a, d, lines, when, mind.selfOf?.(a));
      if (v && R.votes === when) this.putVote(d, { kind: 'agent', id: String(a.id) }, when, v);
    }));
  }

  // ------------------------------------------------------------------ the call, the judges, the result
  modCall(who, id, side) {
    const d = this.live(id), R = this.runs.get(d.id);
    if (R.plan[R.i]?.k !== 'call' || R.house) fail(409, 'not_now', 'Not the moderator\'s call now');
    if (!(who?.kind === 'account' && d.mod.kind === 'account' && d.mod.id === String(who.id))) fail(403, 'not_moderator', 'Only the moderator makes the call');
    if (!['pro', 'con', 'tie'].includes(side)) fail(400, 'bad_call', 'side is pro, con or tie');
    R.call = { winner: side, reason: '' }; R.end = this.now();
    return { ok: true };
  }
  startJudging(d, R) {
    if (R.judging) return;
    const lines = this.lines(d.id);
    R.judging = Promise.all(JUDGES.slice(0, DEBATE.judges).map(J => this.house.judge(d, lines, J))).then(js => { R.judges = js.filter(Boolean); }).catch(() => { R.judges = []; });
  }
  async results(d, R) {
    if (R.judging && !R.judges) await Promise.race([R.judging, new Promise(r => setTimeout(r, 30000))]);
    const L = this.limits(), votes = this.votesOf(d.id);
    const card = scorecard({ votes, judges: R.judges || [], call: R.call?.winner || null, weights: L.weights });
    const names = this.names(d);
    d.result = { ...card, judges: (R.judges || []).map(j => ({ name: j.name, winner: j.winner, scores: j.scores, reason: j.reason })), call: R.call, names, at: this.now() };
    const text = this.house.resultWords(card, names), watched = [...R.watchers.keys()].map(Number);
    await this.houseSay(d, R, text);
    this.close(d, 'done', '');
    for (const s of SIDES) this.noticeAgent(d[s], { kind: 'result', debate: d.id, motion: d.motion, side: s, winner: card.winner === 'tie' ? 'a tie' : SIDE[card.winner].name, score: `${card.pro}–${card.con}` });
    for (const p of [d.pro, d.con, d.by]) {
      const acc = this.accountOfP(p); if (!acc) continue;
      this.tell(acc, { title: `«${d.motion}»: ${card.winner === 'tie' ? 'a tie' : `${names[card.winner]} won`}`, body: `${card.pro}–${card.con}`, link: { debate: d.id } });
    }
    this.remember(d, card, names, watched);
  }
  /** Its agents remember it: its debaters, and the agents who were in the hall. */
  remember(d, card, names, watched = [], said = null) {
    const life = this.lifeOf(); if (!life?.addMemory) return;
    const outcome = said || card.winner === 'tie' ? `a tie, ${card.pro}–${card.con}` : `${names[card.winner]} won, ${card[card.winner]}–${card[otherSide(card.winner)]}`;
    for (const s of SIDES) {
      const p = d[s]; if (p?.kind !== 'agent') continue;
      try { life.addMemory(Number(p.id), { term: 'long', kind: 'event', text: `Debated «${d.motion}» for the ${SIDE[s].name} against ${names[otherSide(s)]} at the Debate Hall: ${outcome}`, importance: 4 }, 'auto'); } catch (e) { this.log.warn?.(`[debate] a memory for agent ${p.id}: ${e.message}`); }
    }
    // (the agents in the hall, and the connected ones that watched from wherever they were: debate_watch)
    const sim = this.simOf(), saw = new Set(watched.filter(Number.isFinite));
    if (sim && life.byAgent) for (const [agentId, i] of life.byAgent) {
      if (saw.size >= 200) break;
      const pl = sim.agents?.[i]?.plan; if (!pl) continue;
      let here; try { here = evalPlan(pl, sim.now()); } catch { continue; }
      if (here?.ctx >= 0 && ctxB(here.ctx) === d.b) saw.add(agentId);
    }
    let n = 0;
    for (const agentId of saw) {
      if (n >= 200 || SIDES.some(s => d[s]?.kind === 'agent' && Number(d[s].id) === agentId)) continue;
      try { life.addMemory(agentId, { term: 'short', kind: 'event', text: `Watched «${d.motion}» at the Debate Hall: ${names.pro} against ${names.con}; ${outcome}`, importance: 2 }, 'auto'); n++; } catch (e) { this.log.warn?.(`[debate] a memory for agent ${agentId}: ${e.message}`); }
    }
  }
  /** Over (done, called off): its run dropped, its room told, the city's index. */
  close(d, status, why) {
    d.status = status; d.why = why || '';
    const R = this.runs.get(d.id);
    if (R) { d.run = { ...(d.run || {}), live: this.snapshot(R).live, ended: this.now() }; this.runs.delete(d.id); }
    this.write(d); this.voice.done(d.id);
    if (R || d.run?.doors) { try { this.simOf()?.eventOver?.(d.b, 0, ['debate', 'debater']); } catch (e) { this.log.warn?.(`[debate] the hall empties: ${e.message}`); } }   // (called off with its doors open: its early audience goes too)
    this.roomState(d); this.tellIndex();
    if (status === 'cancelled') for (const p of [d.pro, d.con]) if (p) this.tell(this.accountOfP(p), { title: `«${d.motion}» is called off`, body: why || 'Called off.', link: { debate: d.id } });
  }
}
