// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Art (docs/features/art.md, shared/art.js): works, the frames they hang in, and shows.
//
//   works   a picture with its title, note and medium, belonging to an account or to an agent; its file is in
//           <data>/art/<id>.<ext>, named once and never rewritten (served to anyone watching while it is not hidden)
//   hangs   the work an art frame shows, by the frame's floor layout (lv) and item id: set by whoever may furnish the
//           floor (an account), or by an agent on its owner's own property — always one of the works they manage
//   shows   an exhibition on one floor for a time (shared/art.js showWhenWhy): its title and blurb, its host, and which work
//           hangs in which frame. While it is open its frames show its works; the floor's own hangs come back after.
//           Shows on a floor never overlap.
//
// Who acts (`who`): { kind: 'account', id, P (the request's principal), admin (may edit the world: furnishing rights
// everywhere), moderator (art.manage: hides works and shows), owner (the world's owner) } or { kind: 'agent', id, agent
// (its record), account (its owner's account) }. An agent never acts as an administrator, whoever its owner is.
// Everything that changes what a floor shows is told to the browsers at once ({ t: 'art', lv: [[lv, version]] }): those on that
// floor ask for it again (GET /api/art/floor). Nothing here touches the world's own data: a frame is ordinary furniture.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ART, ART_ID, imageInfo, workWhy, workWords, showWords, showWhenWhy, shownFrame, sizeWords, normalizeFrame, FEEDBACK, feedbackNote, artWalls, wallKeys } from '../../shared/art.js';
import { isArtFrame, signFace, INDOOR_SIGNS } from '../../shared/signs.js';
import { MUNICIPALITY } from '../property.js';
import { artOnOuterWall, ART_OUTER_WHY } from '../../shared/edit.js';

export class ArtError extends Error {
  constructor(status, code, message, retryAfter = 0) { super(message); this.status = status; this.code = code; this.retryAfter = retryAfter; }
}
const fail = (status, code, msg, retryAfter = 0) => { throw new ArtError(status, code, msg, retryAfter); };
const newId = () => crypto.randomBytes(8).toString('hex');
const ownerKey = o => `${o.kind}:${o.id}`;
const DAY = 86400000;

export class Art {
  /**
   * @param o { dbs, dataDir, world(), sim(), agents, rights (LotRights), property, broadcast(msg), nameOf(accountId),
   *   placeName(b, f), log, now() }
   */
  constructor(o) {
    this.setting = o.setting || (() => undefined);
    this.notify = o.notify || null;   // (accountId, { title, body, link }): a note left for an artist (server/notify/)   // (the Art Center's booking rules: art.center.* — server/settings.js)
    Object.assign(this, { dbs: o.dbs, worldOf: o.world, simOf: o.sim || (() => null), agents: o.agents, rights: o.rights, property: o.property,
      broadcast: o.broadcast || (() => {}), nameOf: o.nameOf || (() => ''), placeNameOf: o.placeName || null, log: o.log || console, now: o.now || (() => Date.now()) });
    this.dir = path.join(o.dataDir, 'art');
    fs.mkdirSync(this.dir, { recursive: true });
    this.works = new Map();     // id → work
    this.hangs = new Map();     // 'lv:item' → { lv, item, work, by: { kind, id }, at }
    this.shows = new Map();     // id → show (those not long over)
    this.ver = new Map();       // lv → its version (what its frames show)
    this.dirtyLv = new Set();
    this.flushT = null;
    this.tickT = null;
    this.drops = new Map();     // one-time upload links: token → { owner, account, words, until }
    this.openNow = new Set();   // shows open at the last tick (one opening or closing tells its floor)
    this.load();
  }

  // ---------------------------------------------------------------- storage
  get db() { return this.dbs.db; }
  get W() { return this.dbs.worldId; }
  load() {
    for (const r of this.db.prepare('SELECT * FROM art_works WHERE world_id = ?').all(this.W)) this.works.set(r.id, this.workOf(r));
    for (const r of this.db.prepare('SELECT * FROM art_hangs WHERE world_id = ?').all(this.W)) this.hangs.set(`${r.lv}:${r.item}`, { lv: r.lv, item: r.item, work: r.work, by: { kind: r.by_kind, id: r.by_id }, at: r.at });
    for (const r of this.db.prepare('SELECT * FROM art_shows WHERE world_id = ? AND ends > ?').all(this.W, this.now() - 30 * DAY)) this.shows.set(r.id, this.showOf(r));
    this.votes = new Map();   // work → { up, down }
    for (const r of this.db.prepare('SELECT work, SUM(vote = 1) AS up, SUM(vote = -1) AS down FROM art_feedback WHERE world_id = ? GROUP BY work').all(this.W)) this.votes.set(r.work, { up: Number(r.up) || 0, down: Number(r.down) || 0 });
  }
  workOf(r) {
    return { id: r.id, owner: { kind: r.owner_kind, id: String(r.owner_id) }, account: r.account ?? null, title: r.title, note: r.note || '', medium: r.medium || '',
      file: r.file, mime: r.mime, w: r.w, h: r.h, bytes: r.bytes, sha: r.sha, hidden: !!r.hidden, hiddenBy: r.hidden_by ?? null, hiddenWhy: r.hidden_why || '', created: r.created, updated: r.updated,
      frame: (() => { try { const f = normalizeFrame(r.frame_json ? JSON.parse(r.frame_json) : null); return f instanceof Error ? null : f; } catch { return null; } })(), showVotes: !!r.show_votes };
  }
  showOf(r) {
    let hang = {}; try { hang = JSON.parse(r.hang_json) || {}; } catch { /* none */ }
    let claim = null; try { const c = r.claim_json ? JSON.parse(r.claim_json) : null; claim = Array.isArray(c) ? c.map(Number).filter(Number.isInteger) : null; } catch { claim = null; }
    const host = { kind: r.host_kind, id: String(r.host_id) };
    return { id: r.id, lv: r.lv, b: r.b, title: r.title, blurb: r.blurb || '', host, by: r.by_kind ? { kind: r.by_kind, id: String(r.by_id) } : host, account: r.account ?? null,
      starts: r.starts, ends: r.ends, hang, claim, cancelled: !!r.cancelled, hidden: !!r.hidden, hiddenBy: r.hidden_by ?? null, created: r.created, updated: r.updated };
  }
  writeWork(w) {
    this.db.prepare(`INSERT INTO art_works (id, world_id, owner_kind, owner_id, account, title, note, medium, file, mime, w, h, bytes, sha, hidden, hidden_by, hidden_why, created, updated, frame_json, show_votes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET title = excluded.title, note = excluded.note, medium = excluded.medium, hidden = excluded.hidden, hidden_by = excluded.hidden_by,
        hidden_why = excluded.hidden_why, updated = excluded.updated, frame_json = excluded.frame_json, show_votes = excluded.show_votes`)
      .run(w.id, this.W, w.owner.kind, w.owner.id, w.account, w.title, w.note, w.medium, w.file, w.mime, w.w, w.h, w.bytes, w.sha, w.hidden ? 1 : 0, w.hiddenBy, w.hiddenWhy || null, w.created, w.updated, w.frame ? JSON.stringify(w.frame) : null, w.showVotes ? 1 : 0);
  }
  writeShow(s) {
    this.db.prepare(`INSERT INTO art_shows (id, world_id, lv, b, title, blurb, host_kind, host_id, account, starts, ends, hang_json, cancelled, hidden, hidden_by, created, updated, by_kind, by_id, claim_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET title = excluded.title, blurb = excluded.blurb, starts = excluded.starts, ends = excluded.ends, hang_json = excluded.hang_json,
        cancelled = excluded.cancelled, hidden = excluded.hidden, hidden_by = excluded.hidden_by, updated = excluded.updated, claim_json = excluded.claim_json`)
      .run(s.id, this.W, s.lv, s.b, s.title, s.blurb, s.host.kind, s.host.id, s.account, s.starts, s.ends, JSON.stringify(s.hang), s.cancelled ? 1 : 0, s.hidden ? 1 : 0, s.hiddenBy, s.created, s.updated,
        s.by.kind, String(s.by.id), s.claim ? JSON.stringify(s.claim) : null);
  }

  // ---------------------------------------------------------------- who
  /** Who an owner is, in words: an account's display name, an agent's name. */
  nameOfOwner(o) {
    if (!o) return '';
    if (o.kind === 'agent') return this.agents?.get(o.id)?.name || 'An agent';
    return this.nameOf(Number(o.id)) || 'Someone';
  }
  /** Whether `who` manages works of `owner`: their own; an account those of the agents it manages. */
  manages(who, owner) {
    if (!who || !owner) return false;
    if (owner.kind === who.kind && String(owner.id) === String(who.id)) return true;
    if (who.kind === 'account' && owner.kind === 'agent') { const a = this.agents?.get(owner.id); return !!(a && who.P && this.agents.canManage(who.P, a)); }
    return false;
  }
  /** Whether `who` is `x` itself (an account, an agent): the one who booked a show is the only one who changes it. */
  same(who, x) { return !!(who && x && who.kind === x.kind && String(who.id) === String(x.id)); }
  /** The owners `who` acts for: itself, and an account's agents it manages. */
  ownersOf(who) {
    const out = [{ kind: who.kind, id: String(who.id) }];
    if (who.kind === 'account' && who.P) for (const a of this.agents?.list() || []) if (this.agents.canManage(who.P, a)) out.push({ kind: 'agent', id: String(a.id) });
    return out;
  }
  /** An owner named in a request (`as`: 'me', or 'agent:<id>' for an agent `who` manages), or an error. */
  ownerFor(who, as) {
    const s = String(as ?? 'me');
    if (s === 'me' || s === '') return { kind: who.kind, id: String(who.id) };
    const m = /^agent:(\d{1,12})$/.exec(s);
    if (!m) fail(400, 'bad_owner', 'as is "me" or "agent:<id>" (an agent you manage)');
    const o = { kind: 'agent', id: m[1] };
    if (!this.manages(who, o)) fail(403, 'not_yours', 'You don\'t manage that agent');
    return o;
  }
  /** The account answerable for an owner's works (an agent's owner). */
  accountOf(owner) {
    if (owner.kind === 'account') return Number(owner.id);
    const a = this.agents?.get(owner.id);
    return a ? this.agents.ownerAccount(a) : null;
  }

  // ---------------------------------------------------------------- where art hangs
  /** Floor f of building b and its layout: { B, f, lv, L } or an error. */
  floorAt(b, f) {
    const W = this.worldOf(), B = W?.buildings?.[Number(b)];
    if (!B || B.gone || !Number.isInteger(Number(f)) || f < 0 || f >= B.floors) fail(404, 'no_floor', 'There is no such floor');
    const lv = B.lv[Number(f)], L = W.levels[lv];
    if (!L) fail(404, 'no_floor', 'There is no such floor');
    return { B, f: Number(f), lv, L };
  }
  /** The floors that use layout lv: [{ b, f }] (a layout shared by several floors shows its art on each). */
  floorsOf(lv) {
    const W = this.worldOf(), out = [];
    const b = W?.levels?.[lv]?.b, B = Number.isInteger(b) ? W.buildings[b] : null;
    if (B && !B.gone) B.lv.forEach((x, f) => { if (x === lv) out.push({ b: B.idx, f }); });
    return out;
  }
  /** The art frames of a floor layout that take art: [{ id, t, it }] — never one on its building's own wall (its windows:
   *  shared/edit.js artOnOuterWall). B: the building whose floor it is (else the layout's own). */
  framesOf(L, B = null) {
    const Bd = B || this.worldOf()?.buildings?.[L?.b];
    return (L?.items || []).filter(it => isArtFrame(it.t) && !artOnOuterWall(Bd, it));
  }
  frameAt(b, f, id) {
    const at = this.floorAt(b, f), it = at.L.items.find(x => x.id === Number(id));
    if (!it || !isArtFrame(it.t)) fail(404, 'no_frame', 'There is no art frame there (art_frames lists a floor\'s frames)');
    if (artOnOuterWall(at.B, it)) fail(409, 'outer_wall', `${ART_OUTER_WHY}: move this frame to one`);
    return { ...at, it };
  }
  /** Whether lot holder subject holds B's lot itself (not the city's, not one they were only given rights on). */
  holds(subject, B) {
    const lot = B?.lot ? this.property?.get(B.lot) : null;
    return !!(lot && subject && lot.lifecycle !== 'retired' && lot.lifecycle !== 'custodial' && lot.holder && lot.holder.kind !== MUNICIPALITY.kind
      && lot.holder.kind === subject.kind && String(lot.holder.id) === String(subject.id));
  }
  /** Whether item it of floor layout L is inside a flat account `acc` owns. */
  inOwnFlat(acc, B, f, L, it) {
    const us = L?.units || [];
    for (let u = 0; u < us.length; u++) {
      const U = us[u]; if (!U || it.x < U.x0 || it.x > U.x1 || it.z < U.z0 || it.z > U.z1) continue;
      const rec = this.worldOf().flats?.[`${B.idx}:${f}:${u}`];
      return !!(rec?.owner?.kind === 'account' && String(rec.owner.id) === String(acc));
    }
    return false;
  }
  /**
   * Why `who` may not hang art on floor f of building b (frame `it`, when it is about one), or null. An account: where it
   * may furnish (its lots and those it was given furnishing rights on, its flats; an administrator anywhere; a world
   * without lots, its administrators). An agent: its owner's own property only — a building on a lot its owner's account
   * holds, a flat it owns; a world without lots, the world owner's agents — never a world module's building.
   */
  hangWhy(who, b, f, it = null) {
    const { B, L } = this.floorAt(b, f);
    if (B.type === 'park') return 'Art hangs inside buildings';
    if (who.kind === 'account') {
      if (who.admin) return null;
      if (!this.rights?.active) return 'Only the world\'s administrators hang art here';
      if (it && this.inOwnFlat(who.id, B, f, L, it)) return null;
      return this.rights.check({ op: 'item.sign', b: B.idx, f }, { admin: false, subject: { kind: 'account', id: String(who.id) } });
    }
    const acc = who.account;
    if (acc == null) return 'You have no owner here';
    if (!this.rights?.active) return this.agents?.worldOwner?.() === acc ? null : 'Only the world owner\'s agents hang art in this world';
    if (B.module) return 'That building is the world\'s: its halls are booked through its own programme';
    if (this.holds({ kind: 'account', id: String(acc) }, B)) return null;
    if (it && this.inOwnFlat(acc, B, f, L, it)) return null;
    return 'You hang art only on your owner\'s own property (a building on a lot they hold, or a flat they own)';
  }

  // ---------------------------------------------------------------- the Art Center's halls (booked for shows)
  /** Whether building B is an Art Center's museum (a world module's: shared/world-modules.js WORLD_KINDS.artcenter). */
  isCenter(B) { return !!(B && !B.gone && B.module && B.artcenter); }
  /** The Art Center's booking rules now (server/settings.js art.center.*). */
  centerRules() {
    const n = (k, d, lo, hi) => { const v = Number(this.setting(k)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d; };
    const open = this.setting('art.center.open');
    return { open: open === undefined || open === null ? true : !!open && open !== 'false', maxDays: n('art.center.maxDays', 7, 1, ART.showMaxDays), aheadDays: n('art.center.aheadDays', 30, 1, ART.showAheadDays), perHost: n('art.center.perHost', 1, 1, 10), maxWalls: n('art.center.maxWalls', 10, 1, 60) };
  }
  /**
   * Why `who` may not hold a show on floor f of building b (from starts to ends, when known; `skip`: the show being
   * changed), or null. On a floor where it may hang art: never (its own rules: shows on one floor don't overlap). In an
   * Art Center's halls (the world's): any member or agent, while the administrators let them book, within the booking
   * rules — how long, how far ahead, how many at a time — administrators (who may edit the world) without them.
   */
  showWhy(who, b, f, { starts = null, ends = null, skip = null, walls = null } = {}) {
    const { B } = this.floorAt(b, f);
    if (!this.isCenter(B)) return this.hangWhy(who, b, f);
    if (who.kind === 'account' && who.admin) return null;
    const R = this.centerRules();
    if (!R.open) return 'The Art Center\'s halls are booked by its administrators for now';
    if (Number.isFinite(starts) && Number.isFinite(ends)) {
      if (ends - starts > R.maxDays * DAY + 60000) return `A show at the Art Center runs at most ${R.maxDays} day${R.maxDays === 1 ? '' : 's'}`;
      if (starts > this.now() + R.aheadDays * DAY) return `The Art Center is booked at most ${R.aheadDays} days ahead`;
    }
    if (walls !== null && walls > R.maxWalls) return `A show at the Art Center takes at most ${R.maxWalls} wall${R.maxWalls === 1 ? '' : 's'}`;
    const now = this.now();
    const mine = [...this.shows.values()].filter(s => s.id !== skip && !s.cancelled && !s.hidden && s.ends > now && this.same(who, s.by) && this.isCenter(this.worldOf()?.buildings?.[s.b])).length;
    if (mine >= R.perHost) return `You have ${R.perHost === 1 ? 'a show' : `${R.perHost} shows`} at the Art Center already: one at a time${R.perHost > 1 ? ` (${R.perHost})` : ''}`;
    return null;
  }

  // ---------------------------------------------------------------- works
  pubWork(w, who = null) {
    if (!w) return null;
    const mine = !!(who && this.manages(who, w.owner));
    return { id: w.id, title: w.title, note: w.note, medium: w.medium, w: w.w, h: w.h, size: sizeWords(w.w, w.h), url: `/api/art/file/${w.file}`,
      artist: this.nameOfOwner(w.owner), by: w.owner.kind === 'agent' ? { kind: 'agent', id: Number(w.owner.id) } : { kind: 'account' },
      created: w.created, ...(w.hidden ? { hidden: true, ...(mine || who?.moderator ? { hiddenWhy: w.hiddenWhy } : {}) } : {}),
      ...(w.frame ? { frame: w.frame } : {}),
      ...(w.showVotes || mine ? { votes: this.votes.get(w.id) || { up: 0, down: 0 } } : {}),
      ...(mine ? { mine: true, bytes: w.bytes, showVotes: w.showVotes, unread: this.unreadOf(w.id) } : {}) };
  }
  work(id) {
    const w = ART_ID.test(String(id || '')) ? this.works.get(String(id)) : null;
    if (!w) fail(404, 'no_work', 'There is no such work');
    return w;
  }
  /** The works of the owners `who` manages (its own, an account's agents'), newest first. */
  worksOf(who, { owner = null } = {}) {
    const keys = new Set((owner ? [owner] : this.ownersOf(who)).map(ownerKey)), out = [];
    for (const w of this.works.values()) if (keys.has(ownerKey(w.owner))) out.push(w);
    return out.sort((a, b) => b.created - a.created);
  }
  /** The visible works of one owner (an artist's other works, for anyone). */
  worksBy(owner, max = 60) {
    const k = ownerKey(owner), out = [];
    for (const w of this.works.values()) if (!w.hidden && ownerKey(w.owner) === k) out.push(w);
    return out.sort((a, b) => b.created - a.created).slice(0, max);
  }
  /**
   * A new work from a picture's bytes: { owner, buf, words: { title, note, medium } }. The picture is checked by its own
   * header (its type and size, shared/art.js workWhy), never by what the uploader says it is. The same picture again from
   * the same owner gives back the work they have.
   */
  addWork(who, { owner, buf, words, frame = null }) {
    if (!this.manages(who, owner)) fail(403, 'not_yours', 'You don\'t manage that agent');
    const fr = normalizeFrame(frame); if (fr instanceof Error) fail(400, 'bad_frame', fr.message);
    if (!Buffer.isBuffer(buf) || !buf.length) fail(400, 'bad_image', 'Send the picture');
    const info = imageInfo(buf), why = workWhy(info, buf.length);
    if (why) fail(info ? 413 : 415, info ? 'too_big' : 'bad_image', why);
    const sha = crypto.createHash('sha256').update(buf).digest('hex'), k = ownerKey(owner), now = this.now();
    for (const w of this.works.values()) if (w.sha === sha && ownerKey(w.owner) === k) return { work: w, again: true };
    const n = this.db.prepare('SELECT COUNT(*) AS n FROM art_works WHERE world_id = ? AND owner_kind = ? AND owner_id = ?').get(this.W, owner.kind, owner.id).n;
    if (n >= ART.worksMax) fail(409, 'too_many', `${owner.kind === 'agent' ? 'This agent keeps' : 'You keep'} ${ART.worksMax} works already: remove some first`);
    const today = this.db.prepare('SELECT COUNT(*) AS n, MIN(created) AS first FROM art_works WHERE world_id = ? AND owner_kind = ? AND owner_id = ? AND created > ?').get(this.W, owner.kind, owner.id, now - DAY);
    if (today.n >= ART.uploadsPerDay) {   // (the next one is possible once the first of the day's is a day old)
      const wait = Math.max(60, Math.ceil((today.first + DAY - now) / 1000));
      fail(429, 'daily_limit', `At most ${ART.uploadsPerDay} new works a day: the next in ${wait >= 3600 ? `${Math.ceil(wait / 3600)} h` : `${Math.ceil(wait / 60)} min`}`, wait);
    }
    const id = newId(), file = `${id}.${info.ext}`, dst = path.join(this.dir, file), tmp = path.join(this.dir, `.up-${file}`);
    const w = { id, owner: { kind: owner.kind, id: String(owner.id) }, account: this.accountOf(owner), ...workWords(words), file, mime: info.mime, w: info.w, h: info.h, bytes: buf.length, sha,
      hidden: false, hiddenBy: null, hiddenWhy: '', created: now, updated: now, frame: fr, showVotes: false };
    try {
      fs.writeFileSync(tmp, buf, { mode: 0o644 });
      fs.renameSync(tmp, dst);
      this.writeWork(w);
    } catch (e) {
      for (const p of [tmp, dst]) { try { fs.unlinkSync(p); } catch { /* none */ } }
      throw e;
    }
    this.works.set(id, w);
    return { work: w, again: false };
  }
  /** A work's title, note or medium changed by whoever manages it. */
  editWork(who, id, patch = {}) {
    const w = this.work(id);
    if (!this.manages(who, w.owner)) fail(403, 'not_yours', 'That work is not yours');
    const cur = { title: w.title, note: w.note, medium: w.medium }, next = workWords({ ...cur, ...Object.fromEntries(['title', 'note', 'medium'].filter(k => patch[k] !== undefined).map(k => [k, patch[k]])) });
    if (patch.frame !== undefined) { const fr = normalizeFrame(patch.frame); if (fr instanceof Error) fail(400, 'bad_frame', fr.message); next.frame = fr; }
    if (patch.showVotes !== undefined) next.showVotes = patch.showVotes === true;
    Object.assign(w, next, { updated: this.now() });
    this.writeWork(w);
    this.touchWork(w.id);
    return w;
  }
  /** A work taken away by whoever manages it: off every frame and out of every show, its file deleted. */
  removeWork(who, id) {
    const w = this.work(id);
    if (!this.manages(who, w.owner)) fail(403, 'not_yours', 'That work is not yours');
    this.touchWork(w.id);
    for (const [k, h] of this.hangs) if (h.work === w.id) this.hangs.delete(k);
    this.db.prepare('DELETE FROM art_hangs WHERE world_id = ? AND work = ?').run(this.W, w.id);
    for (const s of this.shows.values()) {
      if (!Object.values(s.hang).includes(w.id)) continue;
      s.hang = Object.fromEntries(Object.entries(s.hang).filter(([, v]) => v !== w.id)); s.updated = this.now(); this.writeShow(s);
    }
    this.db.prepare('DELETE FROM art_works WHERE world_id = ? AND id = ?').run(this.W, w.id);
    this.db.prepare('DELETE FROM art_feedback WHERE world_id = ? AND work = ?').run(this.W, w.id);
    this.works.delete(w.id); this.votes.delete(w.id);
    try { fs.unlinkSync(path.join(this.dir, w.file)); } catch { /* gone already */ }
    return { ok: true };
  }
  /** An administrator hides a work that breaks the rules (on every frame, in every show), or shows it again. */
  hideWork(who, id, hide, why = '') {
    if (!who?.moderator) fail(403, 'forbidden', 'Only administrators hide works');
    const w = this.work(id);
    w.hidden = !!hide; w.hiddenBy = hide ? Number(who.id) : null; w.hiddenWhy = hide ? String(why || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 200) : ''; w.updated = this.now();
    this.writeWork(w);
    this.touchWork(w.id);
    return w;
  }
  /** The file to send for a work's picture: { path, size, type } — a hidden one only to those who manage it and administrators. */
  fileOf(name, who = null) {
    const m = /^([0-9a-f]{16})\.(png|jpg|webp)$/.exec(String(name || ''));
    const w = m ? this.works.get(m[1]) : null;
    if (!w || w.file !== name) return null;
    if (w.hidden && !(who && (who.moderator || this.manages(who, w.owner)))) return null;
    const p = path.join(this.dir, w.file);
    try { const st = fs.statSync(p); return { path: p, size: st.size, type: w.mime }; } catch { return null; }
  }

  // ---------------------------------------------------------------- feedback: likes, dislikes, notes to the artist
  /** Unread notes on work id (its owner's count). */
  unreadOf(id) { return this.db.prepare("SELECT COUNT(*) AS n FROM art_feedback WHERE world_id = ? AND work = ? AND seen = 0 AND comment <> ''").get(this.W, id).n; }
  recount(id) {
    const r = this.db.prepare('SELECT SUM(vote = 1) AS up, SUM(vote = -1) AS down FROM art_feedback WHERE world_id = ? AND work = ?').get(this.W, id);
    this.votes.set(id, { up: Number(r?.up) || 0, down: Number(r?.down) || 0 });
  }
  /** What `who` left on work id: { vote (1, -1, 0), note } or null. */
  reactionOf(who, id) {
    if (!who) return null;
    const r = this.db.prepare('SELECT vote, comment FROM art_feedback WHERE world_id = ? AND work = ? AND by_kind = ? AND by_id = ?').get(this.W, String(id), who.kind, String(who.id));
    return r ? { vote: r.vote, note: r.comment } : null;
  }
  /**
   * `who` (a person or an agent) likes (1), dislikes (-1) or neither (0) work id, and/or leaves its artist a private note
   * (note: undefined keeps the one left, '' takes it back). Never on one's own work (or one's agents'), never on a hidden
   * one; so many a day (FEEDBACK). Its owner (an agent's: the account answerable for it) is told of a new note.
   */
  react(who, id, { vote, note, at = null } = {}) {
    const w = this.work(id);
    if (w.hidden) fail(409, 'hidden', 'An administrator has hidden that work');
    // (an agent: only to a work it stands before — one shown on the floor its body is on)
    if (at && !(at.b >= 0 && Object.values(this.floorView(at.b, at.f).frames).some(x => x.work.id === w.id))) fail(409, 'not_here', 'Only a work shown where you are: art_look lists them');
    if (this.manages(who, w.owner)) fail(403, 'own_work', 'Your own work: its likes and notes are for others to leave');
    const v = vote === undefined ? undefined : vote === 1 || vote === 'like' ? 1 : vote === -1 || vote === 'dislike' ? -1 : vote === 0 || vote === 'none' || vote === null ? 0 : NaN;
    if (Number.isNaN(v)) fail(400, 'bad_vote', 'vote is like (1), dislike (-1) or none (0)');
    const n = note === undefined ? undefined : feedbackNote(note);
    if (v === undefined && n === undefined) fail(400, 'nothing', 'Like, dislike, or leave a note');
    const now = this.now(), had = this.db.prepare('SELECT vote, comment, created FROM art_feedback WHERE world_id = ? AND work = ? AND by_kind = ? AND by_id = ?').get(this.W, w.id, who.kind, String(who.id));
    const day = this.db.prepare("SELECT COUNT(*) AS n, SUM(comment <> '') AS notes FROM art_feedback WHERE world_id = ? AND by_kind = ? AND by_id = ? AND updated > ?").get(this.W, who.kind, String(who.id), now - DAY);
    if (!had && day.n >= FEEDBACK.perDay) fail(429, 'daily_limit', `At most ${FEEDBACK.perDay} works a day: try again tomorrow`, 3600);
    const noteNew = n !== undefined && n !== '' && n !== (had?.comment || '');
    if (noteNew && (Number(day.notes) || 0) >= FEEDBACK.notesPerDay && !(had?.comment)) fail(429, 'daily_limit', `At most ${FEEDBACK.notesPerDay} notes a day: try again tomorrow`, 3600);
    const next = { vote: v === undefined ? (had?.vote ?? 0) : v, comment: n === undefined ? (had?.comment ?? '') : n };
    if (!next.vote && !next.comment) { if (had) this.db.prepare('DELETE FROM art_feedback WHERE world_id = ? AND work = ? AND by_kind = ? AND by_id = ?').run(this.W, w.id, who.kind, String(who.id)); }
    else this.db.prepare(`INSERT INTO art_feedback (world_id, work, by_kind, by_id, vote, comment, seen, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (world_id, work, by_kind, by_id) DO UPDATE SET vote = excluded.vote, comment = excluded.comment, seen = CASE WHEN ? THEN 0 ELSE art_feedback.seen END, updated = excluded.updated`)
      .run(this.W, w.id, who.kind, String(who.id), next.vote, next.comment, noteNew ? 0 : 1, had?.created ?? now, now, noteNew ? 1 : 0);
    const before = this.votes.get(w.id);
    this.recount(w.id);
    if (w.showVotes && JSON.stringify(before) !== JSON.stringify(this.votes.get(w.id))) this.touchWork(w.id);   // (its plaque's numbers)
    if (noteNew) {
      const acc = this.accountOf(w.owner), from = who.kind === 'agent' ? (who.agent?.name || 'An agent') : (who.name || this.nameOf(Number(who.id)) || 'Someone');
      try { if (acc != null) this.notify?.(acc, { title: `A note on «${w.title}»`, body: `${from}: ${next.comment.slice(0, 160)}`, link: { art: w.id } }); } catch (e) { this.log.warn?.(`[art] note: ${e.message}`); }
    }
    return { vote: next.vote, note: next.comment, ...(w.showVotes ? { votes: this.votes.get(w.id) } : {}) };
  }
  /** Work id's feedback, for whoever manages it: its likes and dislikes and its notes (newest first, each with who left
   *  it); the notes read now. */
  feedbackOf(who, id) {
    const w = this.work(id);
    if (!this.manages(who, w.owner)) fail(403, 'not_yours', 'Only its artist reads the notes left on a work');
    const rows = this.db.prepare("SELECT rowid AS k, by_kind, by_id, vote, comment, seen, updated FROM art_feedback WHERE world_id = ? AND work = ? AND comment <> '' ORDER BY updated DESC LIMIT 200").all(this.W, w.id);
    const notes = rows.map(r => ({ key: r.k, from: r.by_kind === 'agent' ? (this.agents?.get(r.by_id)?.name || 'An agent') : (this.nameOf(Number(r.by_id)) || 'Someone'), byAgent: r.by_kind === 'agent' || undefined, vote: r.vote, note: r.comment, at: r.updated, new: !r.seen || undefined }));
    this.db.prepare('UPDATE art_feedback SET seen = 1 WHERE world_id = ? AND work = ? AND seen = 0').run(this.W, w.id);
    return { work: w.id, title: w.title, votes: this.votes.get(w.id) || { up: 0, down: 0 }, showVotes: w.showVotes, notes };
  }
  /** Its artist takes a note off a work (the like or dislike stays). */
  dropNote(who, id, key) {
    const w = this.work(id);
    if (!this.manages(who, w.owner)) fail(403, 'not_yours', 'Only its artist removes the notes left on a work');
    const r = this.db.prepare("UPDATE art_feedback SET comment = '', seen = 1 WHERE world_id = ? AND work = ? AND rowid = ? AND comment <> ''").run(this.W, w.id, Number(key));
    if (!r.changes) fail(404, 'no_note', 'There is no such note');
    this.db.prepare('DELETE FROM art_feedback WHERE world_id = ? AND work = ? AND rowid = ? AND vote = 0').run(this.W, w.id, Number(key));
    return { ok: true };
  }

  // ---------------------------------------------------------------- one-time upload links (agents that can send bytes)
  /** A link one picture can be sent to for the next 15 minutes, as `owner`'s new work (whoever holds the link). */
  dropLink(who, owner, words, frame = null) {
    if (!this.manages(who, owner)) fail(403, 'not_yours', 'You don\'t manage that agent');
    const now = this.now();
    for (const [k, d] of this.drops) if (d.until < now) this.drops.delete(k);
    const mine = [...this.drops.values()].filter(d => ownerKey(d.owner) === ownerKey(owner)).length;
    if (mine >= 5) fail(429, 'too_many_links', 'Five upload links are open already: use them or wait 15 minutes');
    const token = crypto.randomBytes(24).toString('base64url');
    const fr = normalizeFrame(frame); if (fr instanceof Error) fail(400, 'bad_frame', fr.message);
    this.drops.set(token, { owner, who: { kind: who.kind, id: String(who.id), agent: who.agent, account: who.account, P: who.P }, words: workWords(words), frame: fr, until: now + 15 * 60000 });
    return { token, until: now + 15 * 60000 };
  }
  /** Whether an upload link is open (asked before its picture is read). */
  dropOpen(token) { const d = this.drops.get(String(token || '')); return !!(d && d.until >= this.now()); }
  /** The picture sent to an upload link (once). */
  drop(token, buf) {
    const d = this.drops.get(String(token || ''));
    if (!d || d.until < this.now()) { this.drops.delete(String(token || '')); fail(404, 'no_link', 'That upload link is unknown or has expired'); }
    this.drops.delete(String(token));
    return this.addWork(d.who, { owner: d.owner, buf, words: d.words, frame: d.frame });
  }

  // ---------------------------------------------------------------- hanging
  /** What frame `it` (floor layout lv) shows now: { work, from: 'show' | 'own', show } or null. */
  shownIn(lv, item, now = this.now()) {
    const s = this.showAt(lv, item, now);
    const id = s && s.hang[item] ? s.hang[item] : this.hangs.get(`${lv}:${item}`)?.work;
    const w = id ? this.works.get(id) : null;
    if (!w || w.hidden) return null;
    return { work: w, from: s && s.hang[item] ? 'show' : 'own', show: s && s.hang[item] ? s : null };
  }
  /** Hangs work `workId` (null: takes the frame's work down) in frame `id` of floor f of building b. */
  hang(who, b, f, id, workId) {
    const at = this.frameAt(b, f, id), why = this.hangWhy(who, at.B.idx, at.f, at.it);
    if (why) fail(403, 'forbidden', why);
    const key = `${at.lv}:${at.it.id}`, had = this.hangs.get(key);
    if (workId === null || workId === undefined || workId === '') {
      if (!had) return { ok: true, frame: at.it.id, work: null };
      this.hangs.delete(key);
      this.db.prepare('DELETE FROM art_hangs WHERE world_id = ? AND lv = ? AND item = ?').run(this.W, at.lv, at.it.id);
      this.touch(at.lv);
      return { ok: true, frame: at.it.id, work: null };
    }
    const w = this.work(workId);
    if (!this.manages(who, w.owner)) fail(403, 'not_yours', 'You hang only your own works (and your agents\')');
    if (w.hidden) fail(409, 'hidden', 'An administrator has hidden that work');
    const h = { lv: at.lv, item: at.it.id, work: w.id, by: { kind: who.kind, id: String(who.id) }, at: this.now() };
    this.db.prepare(`INSERT INTO art_hangs (world_id, lv, item, work, by_kind, by_id, at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (world_id, lv, item) DO UPDATE SET work = excluded.work, by_kind = excluded.by_kind, by_id = excluded.by_id, at = excluded.at`).run(this.W, h.lv, h.item, h.work, h.by.kind, h.by.id, h.at);
    this.hangs.set(key, h);
    this.touch(at.lv);
    return { ok: true, frame: at.it.id, work: w.id, fit: this.fitWords(at.it, w) };
  }
  /** How a work shows in a frame: the frame takes its shape within the frame's space (shared/art.js shownFrame), in words too. */
  fitWords(it, w) {
    const B = signFace(it), S = shownFrame(it, w);
    return { space: { w: B.w, h: B.h }, frame: { w: S.face.w, h: S.face.h }, picture: S.picture, words: `the frame takes the work's shape: ${S.face.w.toFixed(2)} × ${S.face.h.toFixed(2)} m (the picture ${S.picture.w.toFixed(2)} × ${S.picture.h.toFixed(2)} m) in the ${B.w.toFixed(2)} × ${B.h.toFixed(2)} m space` };
  }

  // ---------------------------------------------------------------- shows
  /** The shows open on floor layout lv at `now` (each on its own walls, or the whole floor): soonest closing first. */
  showsOn(lv, now = this.now()) {
    const out = [];
    for (const s of this.shows.values()) if (s.lv === lv && !s.cancelled && !s.hidden && s.starts <= now && now < s.ends) out.push(s);
    return out.sort((a, b) => a.ends - b.ends);
  }
  /** The show open on lv at `now` that holds frame `item` (its walls take it in), or null. */
  showAt(lv, item, now = this.now()) {
    for (const s of this.showsOn(lv, now)) if (!s.claim || s.claim.includes(Number(item))) return s;
    return null;
  }
  /** Floor `at`'s walls (shared/art.js artWalls: its frames that may show art, grouped by the wall they hang on, lettered). */
  wallsOf(at) { return artWalls(this.framesOf(at.L, at.B)); }
  /** The frames on walls `raw` (["A", "C"]) of floor `at`: sorted ids, or an error. */
  claimFor(at, raw) {
    const walls = this.wallsOf(at), keys = wallKeys(raw, walls);
    if (keys instanceof Error) fail(400, 'bad_walls', keys.message);
    return { keys, frames: walls.filter(w => keys.includes(w.key)).flatMap(w => w.frames).sort((a, b) => a - b) };
  }
  /** The walls a claim takes on floor `at` (their letters now), its frames as they are. */
  claimWalls(at, claim) {
    const walls = this.wallsOf(at);
    if (!claim) return walls.map(w => w.key);
    const set = new Set(claim);
    return walls.filter(w => w.frames.some(id => set.has(id))).map(w => w.key);
  }
  pubShow(s, who = null) {
    if (!s) return null;
    const floors = this.floorsOf(s.lv), at = floors[0] || { b: s.b, f: null }, now = this.now();
    const mine = !!(who && this.same(who, s.by)), can = mine || this.isAdmin(who);
    let walls = null; try { if (at.f !== null) walls = this.claimWalls(this.floorAt(at.b, at.f), s.claim); } catch { walls = null; }
    // (a few of its works, for the reception's cards: the ones not hidden)
    const covers = [];
    for (const wid of Object.values(s.hang)) { const w = this.works.get(wid); if (w && !w.hidden && !covers.some(c => c.id === w.id)) covers.push({ id: w.id, title: w.title, url: `/api/art/file/${w.file}` }); if (covers.length >= 4) break; }
    return { id: s.id, title: s.title, blurb: s.blurb, host: this.nameOfOwner(s.host), hostBy: s.host.kind === 'agent' ? { kind: 'agent', id: Number(s.host.id) } : { kind: 'account' },
      b: at.b, f: at.f, place: at.f === null ? '' : this.placeName(at.b, at.f), starts: s.starts, ends: s.ends,
      status: s.cancelled ? 'cancelled' : s.hidden ? 'hidden' : now < s.starts ? 'upcoming' : now < s.ends ? 'open' : 'over',
      works: Object.keys(s.hang).length, covers, walls, whole: !s.claim, frames: s.claim ? s.claim.length : null,
      ...(can ? { ...(mine ? { mine: true } : { admin: true }), hang: s.hang, claim: s.claim } : {}) };
  }
  placeName(b, f) {
    try { const n = this.placeNameOf?.(b, f); if (n) return n; } catch { /* the plain name */ }
    const B = this.worldOf()?.buildings?.[b]; if (!B) return 'somewhere';
    return B.floors > 1 ? `${B.name}, floor ${f + 1}` : B.name;
  }
  /** A show's hang list checked: { frameId: workId } of the frames it holds (claim: its frames; null: all the floor's)
   *  and works `who` manages. */
  hangList(who, at, raw, claim = null) {
    if (raw === undefined || raw === null) return {};
    if (typeof raw !== 'object' || Array.isArray(raw)) fail(400, 'bad_hang', 'hang is { "<frame id>": "<work id>" }');
    const ids = new Set(this.framesOf(at.L, at.B).map(it => it.id)), mineSet = claim ? new Set(claim) : null, out = {};
    const entries = Object.entries(raw);
    if (entries.length > ART.hangMax) fail(400, 'bad_hang', `A show hangs at most ${ART.hangMax} works`);
    for (const [k, v] of entries) {
      const id = Number(k), it = at.L.items.find(x => x.id === id);
      if (it && isArtFrame(it.t) && artOnOuterWall(at.B, it)) fail(409, 'outer_wall', `Frame ${k}: ${ART_OUTER_WHY}`);
      if (!ids.has(id)) fail(400, 'bad_hang', `There is no art frame ${k} on that floor (art_frames lists them)`);
      if (mineSet && !mineSet.has(id)) fail(409, 'not_your_wall', `Frame ${k} is on a wall the show hasn't booked`);
      const w = this.work(v);
      if (!this.manages(who, w.owner)) fail(403, 'not_yours', `«${w.title}» is not yours to show`);
      if (w.hidden) fail(409, 'hidden', `An administrator has hidden «${w.title}»`);
      out[id] = w.id;
    }
    return out;
  }
  /** Why a show on lv from starts to ends holding `claim` (frame ids; null: the whole floor) would clash with another
   *  there then (except `skip`) — the same wall in both — or null. */
  clashWhy(lv, starts, ends, skip = null, claim = null) {
    const mineSet = claim ? new Set(claim) : null;
    for (const s of this.shows.values()) {
      if (s.id === skip || s.lv !== lv || s.cancelled || s.hidden) continue;
      if (!(starts < s.ends && s.starts < ends)) continue;
      if (mineSet && s.claim && !s.claim.some(id => mineSet.has(id))) continue;   // (other walls: both may be on)
      const when = `${new Date(s.starts).toISOString().slice(0, 16).replace('T', ' ')} to ${new Date(s.ends).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
      return mineSet && s.claim ? `«${s.title}» has some of those walls then (${when})` : `«${s.title}» is on that floor then (${when})`;
    }
    return null;
  }
  /**
   * A new show: { b, f, title, blurb, starts, ends (ms), walls (["A", …]: the walls it takes; none: the whole floor —
   * an Art Center's are always booked by the wall), hang, as }, by whoever may hold one there. Who books it is the only
   * one who changes or calls it off (its host may be an agent they manage: `as`).
   */
  planShow(who, o = {}) {
    const at = this.floorAt(o.b, o.f), center = this.isCenter(at.B);
    const host = o.as !== undefined ? this.ownerFor(who, o.as) : { kind: who.kind, id: String(who.id) };
    const words = showWords(o); if (!words.title) fail(400, 'bad_title', 'Give the show a title');
    if (center && (o.walls === undefined || o.walls === null)) fail(400, 'bad_walls', 'Choose the walls the show takes (the floor\'s walls: A, B, C…)');
    const claim = o.walls === undefined || o.walls === null ? null : this.claimFor(at, o.walls);
    const now = this.now(), starts = Math.round(Number(o.starts)), ends = Math.round(Number(o.ends));
    const why = this.showWhy(who, at.B.idx, at.f, { starts, ends, walls: claim ? claim.keys.length : null });
    if (why) fail(403, center ? 'booking' : 'forbidden', why);
    const when = showWhenWhy(starts, ends, now); if (when) fail(400, 'bad_time', when);
    const clash = this.clashWhy(at.lv, starts, ends, null, claim?.frames || null); if (clash) fail(409, 'clash', clash);
    const live = s => !s.cancelled && !s.hidden && s.ends > now;
    if ([...this.shows.values()].filter(s => s.lv === at.lv && live(s)).length >= ART.showsAheadMax) fail(409, 'too_many', `That floor has ${ART.showsAheadMax} shows planned already`);
    if ([...this.shows.values()].filter(s => this.same(who, s.by) && live(s)).length >= ART.showsByHostMax) fail(409, 'too_many', `At most ${ART.showsByHostMax} shows planned at a time`);
    const s = { id: newId(), lv: at.lv, b: at.B.idx, ...words, host, by: { kind: who.kind, id: String(who.id) }, account: this.accountOf(host), starts, ends,
      claim: claim?.frames || null, hang: this.hangList(who, at, o.hang, claim?.frames || null), cancelled: false, hidden: false, hiddenBy: null, created: now, updated: now };
    this.writeShow(s);
    this.shows.set(s.id, s);
    this.touch(s.lv);
    return s;
  }
  show(id) {
    const s = ART_ID.test(String(id || '')) ? this.shows.get(String(id)) : null;
    if (!s) fail(404, 'no_show', 'There is no such show');
    return s;
  }
  /** Whether `who` is an administrator of the world's art (2026-12-03, the product owner: "admin should have full
   *  control"): they change, move and call off any show. */
  isAdmin(who) { return !!(who && who.kind === 'account' && (who.admin || who.moderator)); }
  /** That `who` booked show s, or is an administrator — nobody else changes it or calls it off (2026-12-03, the product
   *  owner: "none else should be able to delete or remove or edit someone else's slot/show"; "admin should have full
   *  control") — or an error. */
  mustHaveBooked(who, s) { if (!this.same(who, s.by) && !this.isAdmin(who)) fail(403, 'not_yours', 'Only whoever booked that show (or an administrator) changes it'); }
  /** A show changed by whoever booked it: its words, its times, its walls, its hang (whole, or `frames` changed one by
   *  one: { "<frame id>": "<work id>" | null }). */
  editShow(who, id, o = {}) {
    const s = this.show(id);
    this.mustHaveBooked(who, s);
    if (s.cancelled || s.hidden) fail(409, 'closed', 'That show has been called off');
    const now = this.now();
    if (s.ends <= now) fail(409, 'over', 'That show is over');
    const floors = this.floorsOf(s.lv); if (!floors.length) fail(404, 'no_floor', 'That show\'s floor is gone');
    const at = this.floorAt(floors[0].b, floors[0].f), center = this.isCenter(at.B), mine = this.same(who, s.by);
    const why0 = center || !mine ? null : this.hangWhy(who, at.B.idx, at.f);   // (an Art Center's: its booking rules, with its times below; an administrator's: none)
    if (why0) fail(403, 'forbidden', why0);
    const next = { ...s };
    if (o.title !== undefined || o.blurb !== undefined || o.about !== undefined) { const wd = showWords({ title: o.title ?? s.title, blurb: o.blurb ?? o.about ?? s.blurb }); if (!wd.title) fail(400, 'bad_title', 'Give the show a title'); Object.assign(next, wd); }
    let wallsN = s.claim ? this.claimWalls(at, s.claim).length : null;
    if (o.walls !== undefined) {
      if (o.walls === null) { if (center) fail(400, 'bad_walls', 'A show at the Art Center takes walls, not the whole hall'); next.claim = null; wallsN = null; }
      else { const c = this.claimFor(at, o.walls); next.claim = c.frames; wallsN = c.keys.length; }
      if (next.claim) { const keep = new Set(next.claim); next.hang = Object.fromEntries(Object.entries(s.hang).filter(([k]) => keep.has(Number(k)))); }   // (off the walls it gives back)
    }
    if (o.starts !== undefined || o.ends !== undefined) {
      next.starts = o.starts !== undefined ? Math.round(Number(o.starts)) : s.starts; next.ends = o.ends !== undefined ? Math.round(Number(o.ends)) : s.ends;
      if (s.starts <= now && next.starts !== s.starts) fail(409, 'started', 'The show has opened: only its closing time can change');
      const when = showWhenWhy(next.starts, next.ends, now); if (when) fail(400, 'bad_time', when);
    }
    if (o.starts !== undefined || o.ends !== undefined || o.walls !== undefined) { const clash = this.clashWhy(s.lv, next.starts, next.ends, s.id, next.claim); if (clash) fail(409, 'clash', clash); }
    if (center && mine) { const why = this.showWhy(who, at.B.idx, at.f, { starts: next.starts, ends: next.ends, skip: s.id, walls: wallsN }); if (why) fail(403, 'booking', why); }
    if (o.hang !== undefined) next.hang = this.hangList(who, at, o.hang, next.claim);
    if (o.frames !== undefined) {
      if (!o.frames || typeof o.frames !== 'object' || Array.isArray(o.frames)) fail(400, 'bad_hang', 'frames is { "<frame id>": "<work id>" | null }');
      const h = { ...next.hang }, add = {};
      for (const [k, v] of Object.entries(o.frames)) { if (v === null || v === '') delete h[Number(k)]; else add[k] = v; }
      Object.assign(h, this.hangList(who, at, add, next.claim));
      if (Object.keys(h).length > ART.hangMax) fail(400, 'bad_hang', `A show hangs at most ${ART.hangMax} works`);
      next.hang = h;
    }
    Object.assign(s, next, { updated: now });
    this.writeShow(s);
    this.touch(s.lv);
    return s;
  }
  /** A show called off by whoever booked it, or by an administrator. */
  cancelShow(who, id) {
    const s = this.show(id);
    this.mustHaveBooked(who, s);
    if (s.cancelled) return s;
    s.cancelled = true; s.updated = this.now();
    this.writeShow(s); this.touch(s.lv);
    return s;
  }
  hideShow(who, id, hide) {
    if (!who?.moderator) fail(403, 'forbidden', 'Only administrators hide shows');
    const s = this.show(id);
    s.hidden = !!hide; s.hiddenBy = hide ? Number(who.id) : null; s.updated = this.now();
    this.writeShow(s); this.touch(s.lv);
    return s;
  }
  /** The city's shows: those open now and those coming (not called off or hidden), soonest first; `who`'s own too (the
   *  ones it booked or hosts); `b`: one building's only (an Art Center's reception). */
  listShows({ who = null, upcomingDays = 30, max = 60, b = null } = {}) {
    const now = this.now(), out = [];
    for (const s of this.shows.values()) {
      if (b !== null && s.b !== b) continue;
      const mine = who && (this.same(who, s.by) || this.manages(who, s.host));
      if (s.ends <= now && !mine) continue;
      if ((s.cancelled || s.hidden) && !mine && !who?.moderator) continue;
      if (s.starts > now + upcomingDays * DAY && !mine) continue;
      if (!this.floorsOf(s.lv).length) continue;
      out.push(s);
    }
    return out.sort((a, b2) => a.starts - b2.starts).slice(0, max);
  }
  /**
   * Floor f of building b's walls, for booking from `starts` to `ends` (ms; `skip`: the show being changed): [{ key, a, b,
   * x, z, len, facing, frames (how many), free, taken: { id, title, host } | null }] and the floor's outline.
   */
  wallsView(b, f, { starts = null, ends = null, skip = null } = {}, who = null) {
    const at = this.floorAt(b, f), walls = this.wallsOf(at), now = this.now();
    const t0 = Number.isFinite(starts) ? starts : now, t1 = Number.isFinite(ends) ? ends : t0 + 60000;
    const over = [...this.shows.values()].filter(s => s.id !== skip && s.lv === at.lv && !s.cancelled && !s.hidden && t0 < s.ends && s.starts < t1);
    const out = walls.map(w => {
      const s = over.find(x => !x.claim || x.claim.some(id => w.frames.includes(id)));
      return { key: w.key, a: w.a, b: w.b, x: w.x, z: w.z, len: w.len, facing: w.facing, frames: w.frames.length, ids: w.frames, free: !s,
        taken: s ? { id: s.id, title: s.title, host: this.nameOfOwner(s.host), ...(who && this.same(who, s.by) ? { yours: true } : {}) } : null };
    });
    const B = at.B, hw = B.w / 2, hd = B.d / 2, core = B.core ? { x: B.core.x, z: B.core.z } : null;
    return { b: B.idx, f: at.f, name: this.placeName(B.idx, at.f), walls: out, outline: { x0: -hw, z0: -hd, x1: hw, z1: hd }, door: B.door ? { x: B.door.x, z: hd } : null, core,
      ...(this.isCenter(B) ? { rules: this.centerRules() } : {}) };
  }
  /** An Art Center's halls and what is on in them, for its reception: { b, name, halls: [{ f, name, walls, frames, open:
   *  [shows], next: [shows] }], rules, can: { book } }. */
  centerView(b, who = null) {
    const B = this.worldOf()?.buildings?.[b];
    if (!this.isCenter(B)) fail(404, 'no_center', 'That is not an Art Center');
    const now = this.now(), halls = [];
    for (let f = 0; f < B.floors; f++) {
      const at = this.floorAt(b, f), walls = this.wallsOf(at);
      const all = [...this.shows.values()].filter(s => s.lv === at.lv && !s.cancelled && !s.hidden && s.ends > now).sort((p, q) => p.starts - q.starts);
      halls.push({ f, name: this.placeName(b, f), walls: walls.length, frames: walls.reduce((n, w) => n + w.frames.length, 0),
        open: all.filter(s => s.starts <= now).map(s => this.pubShow(s, who)), next: all.filter(s => s.starts > now).slice(0, 8).map(s => this.pubShow(s, who)) });
    }
    let book = false; if (who) { try { book = !this.showWhy(who, b, 0); } catch { book = false; } }
    return { b, name: B.name, halls, rules: this.centerRules(), can: { book } };
  }

  // ---------------------------------------------------------------- a floor's art (what its browsers draw)
  /** What floor f of building b shows: { lv, v, frames: { id: { work, from } }, show, next, can } */
  floorView(b, f, who = null) {
    const at = this.floorAt(b, f), now = this.now(), frames = {};
    for (const it of this.framesOf(at.L, at.B)) {
      const s = this.shownIn(at.lv, it.id, now);
      if (s) frames[it.id] = { work: this.pubWork(s.work, who), from: s.from, ...(s.show ? { show: s.show.id } : {}) };
    }
    const open = this.showsOn(at.lv, now);
    const next = [...this.shows.values()].filter(s => s.lv === at.lv && !s.cancelled && !s.hidden && s.starts > now).sort((a, c) => a.starts - c.starts).slice(0, 6);
    let can = false; try { can = !!who && !this.hangWhy(who, at.B.idx, at.f); } catch { can = false; }
    let book = false; if (this.isCenter(at.B) && who) { try { book = !this.showWhy(who, at.B.idx, at.f); } catch { book = false; } }
    // the shows `who` booked here, as they will hang (its curator sees them in the frames while hanging them; nobody else):
    // { show id: { hang: { frame: work }, claim: [frames] | null } }
    const preview = {};
    for (const s of [...open, ...next]) {
      if (!who || !this.same(who, s.by)) continue;
      const fr = {};
      for (const [id, wid] of Object.entries(s.hang)) { const w = this.works.get(wid); if (w && !w.hidden) fr[id] = this.pubWork(w, who); }
      preview[s.id] = { hang: fr, claim: s.claim };
    }
    const center = this.isCenter(at.B) ? { rules: this.centerRules() } : null;
    return { b: at.B.idx, f: at.f, lv: at.lv, v: this.ver.get(at.lv) || 0, frames, show: this.pubShow(open[0] || null, who), shows: open.map(s => this.pubShow(s, who)), next: next.map(s => this.pubShow(s, who)),
      can: { hang: can, book: book || (can && !!center) }, ...(center ? { center } : {}), ...(Object.keys(preview).length ? { preview } : {}) };
  }
  /** The frames of floor f of building b showing a work now: a Set of item ids (for the city's visitors: they look at the
   *  works, not the empty walls — server/sim/agents.js galleryVisit). Kept until that floor changes. */
  hungAt(b, f) {
    const B = this.worldOf()?.buildings?.[b], lv = B && !B.gone ? B.lv[f] : undefined;
    if (lv === undefined) return null;
    const v = this.ver.get(lv) || 0, c = (this.hungCache ||= new Map()).get(lv);
    if (c && c.v === v) return c.set;
    const set = new Set(), L = this.worldOf().levels[lv];
    for (const it of this.framesOf(L, B)) if (this.shownIn(lv, it.id)) set.add(it.id);
    this.hungCache.set(lv, { v, set });
    return set;
  }
  /** The places `who` may hang art: [{ b, f, name, frames }] — floors with art frames on property it may hang on. */
  placesFor(who, max = 40) {
    const W = this.worldOf(), out = [];
    for (const B of W?.buildings || []) {
      if (!B || B.gone || B.type === 'park') continue;
      for (let f = 0; f < B.floors && out.length < max; f++) {
        const L = W.levels[B.lv[f]], fr = this.framesOf(L, B); if (!fr.length) continue;
        let ok = false, book = false;
        try { ok = !this.hangWhy(who, B.idx, f) || fr.some(it => !this.hangWhy(who, B.idx, f, it)); } catch { ok = false; }
        if (!ok && this.isCenter(B)) { try { book = !this.showWhy(who, B.idx, f); } catch { book = false; } }   // (an Art Center's hall: booked for a show)
        if (ok || book) out.push({ b: B.idx, f, name: this.placeName(B.idx, f), frames: fr.length, gallery: L.theme === 'gallery', ...(book ? { artCenter: true, book: 'a show only (art_show_plan): its frames are the Art Center\'s' } : {}) });
      }
      if (out.length >= max) break;
    }
    return out;
  }
  /** A floor's frames, for an agent: [{ id, type, size (m), shows }] */
  framesView(b, f, who = null) {
    const at = this.floorAt(b, f), now = this.now();
    return this.framesOf(at.L, at.B).map(it => {
      const F = signFace(it), s = this.shownIn(at.lv, it.id, now);
      return { id: it.id, type: INDOOR_SIGNS[it.t].label, frame: `room for ${F.w.toFixed(2)} × ${F.h.toFixed(2)} m (the frame takes the shape of the work hung in it)`, w: F.w, h: F.h,
        shows: s ? { id: s.work.id, title: s.work.title, artist: this.nameOfOwner(s.work.owner), from: s.from, ...(who && this.manages(who, s.work.owner) ? { yours: true } : {}) } : null };
    });
  }

  // ---------------------------------------------------------------- telling the browsers
  /** Floor layout lv shows something else now: its version moves on and its browsers are told (in one message a moment later). */
  touch(lv) {
    this.ver.set(lv, (this.ver.get(lv) || 0) + 1);
    this.dirtyLv.add(lv);
    if (!this.flushT) { this.flushT = setTimeout(() => this.flush(), 150); this.flushT.unref?.(); }
  }
  /** Every floor showing work `id` now or in a show. */
  touchWork(id) {
    const lvs = new Set();
    for (const h of this.hangs.values()) if (h.work === id) lvs.add(h.lv);
    for (const s of this.shows.values()) if (Object.values(s.hang).includes(id)) lvs.add(s.lv);
    for (const lv of lvs) this.touch(lv);
  }
  flush() {
    this.flushT = null;
    if (!this.dirtyLv.size) return;
    const lv = [...this.dirtyLv]; this.dirtyLv.clear();
    try { this.broadcast({ t: 'art', lv: lv.map(x => [x, this.ver.get(x) || 0]) }); } catch (e) { this.log.warn?.(`[art] ${e.message}`); }
  }
  /** Shows opening and closing (every 20 s): their floors told; the hangs of frames gone dropped (each hour). */
  tick() {
    const now = this.now(), open = new Set();
    for (const s of this.shows.values()) if (!s.cancelled && !s.hidden && s.starts <= now && now < s.ends) open.add(s.id);
    for (const id of open) if (!this.openNow.has(id)) this.touch(this.shows.get(id).lv);
    for (const id of this.openNow) if (!open.has(id)) { const s = this.shows.get(id); if (s) this.touch(s.lv); }
    this.openNow = open;
    if (!this.sweptAt || now - this.sweptAt > 3600000) { this.sweptAt = now; try { this.sweep(); } catch (e) { this.log.warn?.(`[art] sweep: ${e.message}`); } }
  }
  /** The hangs of frames no longer there; shows over for a month; files no work names (a failed upload's). */
  sweep() {
    const W = this.worldOf(); if (!W) return;
    for (const [k, h] of this.hangs) {
      const L = W.levels?.[h.lv], it = L?.items?.find(x => x.id === h.item);
      if (it && isArtFrame(it.t) && this.floorsOf(h.lv).length) continue;
      this.hangs.delete(k);
      this.db.prepare('DELETE FROM art_hangs WHERE world_id = ? AND lv = ? AND item = ?').run(this.W, h.lv, h.item);
    }
    const old = this.now() - 30 * DAY;
    for (const [id, s] of this.shows) if (s.ends < old) this.shows.delete(id);
    const named = new Set([...this.works.values()].map(w => w.file));
    for (const f of fs.readdirSync(this.dir)) {
      const p = path.join(this.dir, f);
      if (named.has(f)) continue;
      try { const st = fs.statSync(p); if (st.isFile() && Date.now() - st.mtimeMs > 3600000) fs.unlinkSync(p); } catch { /* gone */ }
    }
  }
  start() { this.tickT = setInterval(() => this.tick(), 20000); this.tickT.unref?.(); this.tick(); return this; }
  stop() { clearInterval(this.tickT); clearTimeout(this.flushT); }
}
