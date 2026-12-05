// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see
// LICENSE).
// The Debate Hall's routes (server/debate/hall.js, docs/features/debate.md): anyone watching the world sees its debates
// (what is on, what is coming, past results and transcripts) and hears them (its clips); members book, take part, vote;
// administrators hide one that breaks the rules (and change the hall's settings: server/settings.js debate.*).
// Over the world's own WebSocket: dbjoin / dbleave (a debate's room: its live state, lines, audio and captions), dbmic
// (a segment of the microphone of whoever has the floor), dbreact (the house's applause and the like).
// Every write is braked (a burst, then a steady pace; a refused attempt costs nothing and says when to try again).
import { DEBATE } from '../../shared/debate.js';

export function addDebateRoutes(router, { hall, perms, audit = null }) {
  const can = (P, cap) => perms.allowed(P, cap);
  const who = P => (P?.account ? { kind: 'account', id: String(P.account.id), P, admin: can(P, 'debate.manage'), name: P.account.displayName } : null);
  const wrap = fn => async ctx => {
    try { return await fn(ctx); } catch (e) {
      if (e && e.status && e.code) return { status: e.status, json: { error: e.message, code: e.code, ...(e.retryAfter ? { retryAfter: e.retryAfter } : {}) }, ...(e.retryAfter ? { headers: { 'retry-after': String(e.retryAfter) } } : {}) };
      throw e;
    }
  };
  const buckets = new Map();
  const slow = (P, kind, per, burst) => {
    const k = `${kind}:${P.account.id}`, now = Date.now(), b = buckets.get(k) || { t: now, n: 0 };
    b.n = Math.max(0, b.n - (now - b.t) / per); b.t = now; buckets.set(k, b);
    if (buckets.size > 5000) for (const [kk, v] of buckets) if (now - v.t > 600e3) buckets.delete(kk);
    if (b.n + 1 > burst) { const wait = Math.max(1, Math.ceil(((b.n + 1 - burst) * per) / 1000)); return { status: 429, headers: { 'retry-after': String(wait) }, json: { error: `Slow down a little: try again in ${wait} s`, code: 'slow_down', retryAfter: wait } }; }
    b.n += 1; return null;
  };
  const log = (P, action, detail) => { try { audit?.log(action, { actor: { id: Number(P.account.id), login: P.account.login }, detail }); } catch { /* best effort */ } };
  const num = v => (v === null || v === undefined || v === '' ? null : Number(v));

  // ------------------------------------------------------------ seeing and hearing
  router.add({ method: 'GET', path: '/api/debate/list', cap: 'world.view', handler: wrap(async ({ P, url }) => {
    const b = num(url.searchParams.get('b'));
    return { json: hall.list({ b: Number.isInteger(b) ? b : null, who: who(P) }), headers: { 'cache-control': 'no-store' } };
  }) });
  router.add({ method: 'GET', path: '/api/debate/get', cap: 'world.view', handler: wrap(async ({ P, url }) => ({ json: hall.detail(url.searchParams.get('id'), who(P)), headers: { 'cache-control': 'no-store' } })) });
  router.add({ method: 'GET', path: '/api/debate/index', cap: 'world.view', handler: wrap(async () => ({ json: { live: hall.index() } })) });
  router.add({ method: 'GET', prefix: '/api/debate/clip/', cap: 'world.view', handler: wrap(async ({ param }) => {
    const c = hall.voice.get(String(param || '').replace(/[^A-Za-z0-9_-]/g, ''));
    if (!c) return { status: 404, json: { error: 'That clip is gone', code: 'no_clip' } };
    return { status: 200, pre: { body: c.audio }, headers: { 'content-type': c.mime, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' } };
  }) });
  router.add({ method: 'GET', path: '/api/debate/voices', cap: 'debate.take', handler: wrap(async () => ({ json: { voices: await hall.voice.voices(), default: hall.voice.defaultVoice(), status: hall.voice.status() } })) });

  // ------------------------------------------------------------ booking
  router.add({ method: 'POST', path: '/api/debate/create', cap: 'debate.take', handler: wrap(async ({ P, body }) => {
    const s = slow(P, 'dbk', 20000, 4); if (s) return s;
    const o = body || {}, d = await hall.create(who(P), { ...o, b: num(o.b), starts: num(o.starts) });
    log(P, 'debate.create', { id: d.id, motion: d.motion, starts: d.starts });
    return { json: { debate: hall.pub(d, who(P)) } };
  }) });
  for (const [op, fn] of Object.entries({ accept: (w, b) => hall.accept(w, b.id), decline: (w, b) => hall.decline(w, b.id), take: (w, b) => hall.take(w, b.id, b.as), leave: (w, b) => hall.leave(w, b.id),
    moderate: (w, b) => hall.moderate(w, b.id), checkin: (w, b) => hall.checkin(w, b.id), cancel: (w, b) => hall.cancel(w, b.id, b.reason) })) {
    router.add({ method: 'POST', path: `/api/debate/${op}`, cap: 'debate.take', handler: wrap(async ({ P, body }) => {
      const s = slow(P, 'dbo', 3000, 10); if (s) return s;
      const d = await fn(who(P), body || {});
      if (op === 'cancel') log(P, 'debate.cancel', { id: d.id });
      return { json: { debate: hall.pub(d, who(P)) } };
    }) });
  }
  /** The voice a member's typed turns are read in (theirs to choose, for their own side). */
  router.add({ method: 'POST', path: '/api/debate/voice', cap: 'debate.take', handler: wrap(async ({ P, body }) => {
    const s = slow(P, 'dbo', 3000, 10); if (s) return s;
    const d = hall.debate(body?.id), me = who(P), side = ['pro', 'con'].find(x => hall.same(me, d[x]));
    if (!side) return { status: 403, json: { error: 'You don\'t debate that one', code: 'not_yours' } };
    const voices = await hall.voice.voices(), v = String(body?.voice || '');
    if (v && voices.length && !voices.includes(v)) return { status: 400, json: { error: 'That voice isn\'t one of the hall\'s', code: 'bad_voice' } };
    d.voices = { ...(d.voices || {}), [side]: v || undefined }; hall.write(d);
    return { json: { ok: true, voice: v || hall.voice.defaultVoice() } };
  }) });

  // ------------------------------------------------------------ taking part
  router.add({ method: 'POST', path: '/api/debate/say', cap: 'debate.take', handler: wrap(async ({ P, body }) => {
    const s = slow(P, 'dbs', 1000, 6); if (s) return s;   // (one message a turn anyway: this only stops a flood)
    return { json: await hall.say(who(P), body?.id, String(body?.text ?? '').slice(0, DEBATE.turnChars * 2)) };
  }) });
  router.add({ method: 'POST', path: '/api/debate/yield', cap: 'debate.take', handler: wrap(async ({ P, body }) => {
    const s = slow(P, 'dbs', 1000, 6); if (s) return s;
    return { json: hall.yieldTurn(who(P), body?.id) };
  }) });
  // (Play mode: a seat in a hall's house while it is in session — the reception shows the player to one; standing up, back
  // to its entrance hall)
  router.add({ method: 'POST', path: '/api/debate/seat', cap: 'debate.take', handler: wrap(async ({ P, body }) => {
    const s = slow(P, 'dbseat', 1500, 6); if (s) return s;
    return { json: hall.seat(who(P), Number(body?.b)) };
  }) });
  router.add({ method: 'POST', path: '/api/debate/unseat', cap: 'debate.take', handler: wrap(async ({ P, body }) => {
    const s = slow(P, 'dbseat', 1500, 6); if (s) return s;
    return { json: hall.unseat(who(P), Number(body?.b)) };
  }) });
  // (a debater concedes while it is on — or an agent's owner for it: the other side wins by concession)
  router.add({ method: 'POST', path: '/api/debate/concede', cap: 'debate.take', handler: wrap(async ({ P, body }) => {
    const s = slow(P, 'dbx', 2000, 4); if (s) return s;
    const r = await hall.concede(who(P), body?.id);
    log(P, 'debate.concede', { id: String(body?.id || '').slice(0, 40) });
    return { json: r };
  }) });
  router.add({ method: 'POST', path: '/api/debate/vote', cap: 'debate.take', handler: wrap(async ({ P, body }) => {
    const s = slow(P, 'dbv', 1500, 6); if (s) return s;
    return { json: hall.vote(who(P), body?.id, body?.side) };
  }) });
  router.add({ method: 'POST', path: '/api/debate/call', cap: 'debate.take', handler: wrap(async ({ P, body }) => ({ json: hall.modCall(who(P), body?.id, body?.side) })) });

  // ------------------------------------------------------------ moderation
  router.add({ method: 'POST', path: '/api/debate/hide', cap: 'debate.manage', handler: wrap(async ({ P, body }) => {
    const hide = body?.show !== true;
    if (hide && !String(body?.reason || '').trim()) return { status: 400, json: { error: 'Say why it is hidden', code: 'reason_required' } };
    const d = hall.hide(who(P), body?.id, hide, body?.reason);
    log(P, hide ? 'debate.hide' : 'debate.unhide', { id: d.id, reason: String(body?.reason || '').slice(0, 200) });
    return { json: { debate: hall.pub(d, who(P)) } };
  }) });
}
