// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Art's routes (server/art/art.js, docs/features/art.md): anyone watching sees the works in their frames and the city's
// shows; members add works (theirs and their agents'), hang them where they may furnish and hold shows; administrators
// hide a work or a show that breaks the rules. A one-time upload link takes one picture from an agent that can send bytes
// (POST /api/art/drop/<token>: the token is the only key, good for 15 minutes and one picture).
import { ArtError } from './art.js';
import { ART, ART_TYPES } from '../../shared/art.js';

/** @param router @param d { art, perms, readStream(req, limit), audit?, agentsOf? } */
export function addArtRoutes(router, d) {
  const A = d.art, can = (P, c) => d.perms.allowed(P, c);
  const wrap = fn => async ctx => {
    try { return await fn(ctx); } catch (e) {
      if (e instanceof ArtError) return { status: e.status, json: { error: e.message, code: e.code, ...(e.retryAfter ? { retryAfter: e.retryAfter } : {}) }, ...(e.retryAfter ? { headers: { 'retry-after': String(e.retryAfter) } } : {}) };
      throw e;
    }
  };
  // who acts: an account, its furnishing rights (world.edit: everywhere) and its moderation (art.manage)
  const who = P => (P?.account ? { kind: 'account', id: String(P.account.id), P, admin: can(P, 'world.edit'), moderator: can(P, 'art.manage'), owner: P.role === 'owner', name: P.account.displayName } : null);
  // a burst, then one every `per` ms; a refused request costs nothing and says when to try again (seconds)
  const buckets = new Map();
  const brake = (key, per, burst) => {
    const now = Date.now(), b = buckets.get(key) || { t: now, n: 0 };
    b.n = Math.max(0, b.n - (now - b.t) / per); b.t = now; buckets.set(key, b);
    if (buckets.size > 5000) for (const [k, v] of buckets) if (now - v.t > 600e3) buckets.delete(k);
    if (b.n + 1 > burst) return Math.max(1, Math.ceil(((b.n + 1 - burst) * per) / 1000));
    b.n += 1;
    return 0;
  };
  const slowly = wait => ({ status: 429, headers: { 'retry-after': String(wait) }, json: { error: `Slow down a little: try again in ${wait} s`, code: 'slow_down', retryAfter: wait } });
  const slow = (P, kind, per = 4000, burst = 10) => { const w = brake(`${kind}:${P.account.id}`, per, burst); return w ? slowly(w) : null; };
  const audit = (P, action, detail) => { try { d.audit?.log(action, { actor: { id: Number(P.account.id), login: P.account.login }, detail }); } catch { /* the log is best effort */ } };
  const int = v => (v === null || v === undefined || v === '' ? NaN : Number(v));
  // a picture's bytes: one declared bigger than a work may be is refused before any is read (a body that grows past it
  // while it is read is cut off there)
  const tooBig = { status: 413, json: { error: `A work is at most ${ART.maxBytes / 1048576} MB`, code: 'too_big' } };
  const picture = async req => {
    if (Number(req.headers['content-length']) > ART.maxBytes) return { out: tooBig };
    try { return { buf: await d.readStream(req, ART.maxBytes) }; } catch (e) { return { out: e.status === 413 ? tooBig : { status: e.status || 400, json: { error: 'The upload failed', code: 'bad_image' } } }; }
  };

  // ------------------------------------------------------------ seeing
  router.add({ method: 'GET', path: '/api/art/floor', cap: 'world.view', handler: wrap(async ({ P, url }) => {
    const q = url.searchParams;
    return { json: A.floorView(int(q.get('b')), int(q.get('f')), who(P)), headers: { 'cache-control': 'no-store' } };
  }) });
  router.add({ method: 'GET', prefix: '/api/art/file/', cap: 'world.view', handler: wrap(async ({ P, param }) => {
    const f = A.fileOf(String(param || ''), who(P));
    if (!f) return { status: 404, json: { error: 'No such picture', code: 'not_found' } };
    return { file: { path: f.path, size: f.size }, headers: { 'content-type': f.type, 'cache-control': 'private, max-age=86400', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'", 'cross-origin-resource-policy': 'same-origin' } };
  }) });
  router.add({ method: 'GET', path: '/api/art/work', cap: 'world.view', handler: wrap(async ({ P, url }) => {
    const w = A.work(url.searchParams.get('id')), me = who(P);
    if (w.hidden && !(me && (me.moderator || A.manages(me, w.owner)))) return { status: 404, json: { error: 'There is no such work', code: 'no_work' } };
    return { json: { work: A.pubWork(w, me), more: A.worksBy(w.owner, 13).filter(x => x.id !== w.id).slice(0, 12).map(x => A.pubWork(x, me)), ...(me ? { you: A.reactionOf(me, w.id) } : {}) } };
  }) });
  router.add({ method: 'GET', path: '/api/art/shows', cap: 'world.view', handler: wrap(async ({ P, url }) => {
    const b = url.searchParams.get('b'), bi = b === null || b === '' ? null : int(b);
    return { json: { shows: A.listShows({ who: who(P), ...(Number.isInteger(bi) ? { b: bi } : {}) }).map(s => A.pubShow(s, who(P))) } };
  }) });
  // an Art Center's halls and what is on in them (its reception); a floor's walls, free or taken from one time to another
  router.add({ method: 'GET', path: '/api/art/center', cap: 'world.view', handler: wrap(async ({ P, url }) => ({ json: A.centerView(int(url.searchParams.get('b')), who(P)), headers: { 'cache-control': 'no-store' } })) });
  router.add({ method: 'GET', path: '/api/art/walls', cap: 'world.view', handler: wrap(async ({ P, url }) => {
    const q = url.searchParams, t = k => (q.get(k) === null || q.get(k) === '' ? null : int(q.get(k)));
    return { json: A.wallsView(int(q.get('b')), int(q.get('f')), { starts: t('starts'), ends: t('ends'), skip: q.get('skip') || null }, who(P)), headers: { 'cache-control': 'no-store' } };
  }) });

  // ------------------------------------------------------------ your works (and your agents')
  router.add({ method: 'GET', path: '/api/art/works', cap: 'art.create', handler: wrap(async ({ P, url }) => {
    const me = who(P), as = url.searchParams.get('as'), owner = as ? A.ownerFor(me, as) : null;
    const agents = A.ownersOf(me).filter(o => o.kind === 'agent').map(o => ({ id: Number(o.id), name: A.nameOfOwner(o), key: `agent:${o.id}` }));
    return { json: { works: A.worksOf(me, { owner }).map(w => ({ ...A.pubWork(w, me), owner: w.owner.kind === 'agent' ? `agent:${w.owner.id}` : 'me' })), agents, limits: { maxBytes: ART.maxBytes, maxSide: ART.maxSide, types: Object.keys(ART_TYPES), perDay: ART.uploadsPerDay, max: ART.worksMax } } };
  }) });
  // A work: the picture as the body (PNG, JPEG or WebP; its own header decides), its words in the query: title, note,
  // medium, as ('me', or 'agent:<id>' for an agent of yours).
  router.add({ method: 'POST', path: '/api/art/works', cap: 'art.create', raw: true, handler: wrap(async ({ P, req, url }) => {
    const s = slow(P, 'up', 15000, 20); if (s) return s;   // (an exhibition at a time: twenty at once, then four a minute — as the music's albums)
    const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!ART_TYPES[type] && type !== 'application/octet-stream') return { status: 415, json: { error: 'A work is a PNG, JPEG or WebP picture', code: 'unsupported_media_type' } };
    const me = who(P), q = url.searchParams, owner = A.ownerFor(me, q.get('as'));
    const got = await picture(req); if (got.out) return got.out;
    const buf = got.buf;
    const frame = q.get('frameStyle') || q.get('frameColor') ? { style: q.get('frameStyle') || null, color: q.get('frameColor') || null } : null;
    const r = A.addWork(me, { owner, buf, words: { title: q.get('title'), note: q.get('note'), medium: q.get('medium') }, frame });
    if (!r.again) audit(P, 'art.add', { id: r.work.id, title: r.work.title, owner: `${owner.kind}:${owner.id}` });
    return { json: { work: A.pubWork(r.work, me), again: r.again } };
  }) });
  router.add({ method: 'POST', path: '/api/art/work', cap: 'art.create', handler: wrap(async ({ P, body }) => {
    const s = slow(P, 'ed'); if (s) return s;
    return { json: { work: A.pubWork(A.editWork(who(P), body?.id, { title: body?.title, note: body?.note, medium: body?.medium, frame: body?.frame, showVotes: body?.showVotes }), who(P)) } };
  }) });
  router.add({ method: 'POST', path: '/api/art/work/delete', cap: 'art.create', handler: wrap(async ({ P, body }) => {
    const s = slow(P, 'ed'); if (s) return s;
    const w = A.work(body?.id), r = A.removeWork(who(P), w.id);
    audit(P, 'art.remove', { id: w.id, title: w.title });
    return { json: r };
  }) });
  // a link an agent (or a tool) sends one picture to, as a new work: { as, title, note, medium } → { url, until }
  router.add({ method: 'POST', path: '/api/art/drop-link', cap: 'art.create', handler: wrap(async ({ P, body }) => {
    const s = slow(P, 'dl', 10000, 6); if (s) return s;
    const me = who(P), r = A.dropLink(me, A.ownerFor(me, body?.as), body || {}, body?.frame ?? null);
    return { json: { url: `/api/art/drop/${r.token}`, until: r.until } };
  }) });
  // (no CSRF token: the link's own token is its only key — no cookie, no session, nothing a page on another site could borrow)
  router.add({ method: 'POST', prefix: '/api/art/drop/', cap: 'public', raw: true, csrf: false, handler: wrap(async ({ req, param, ip }) => {
    const w = brake(`drop:${ip}`, 10000, 12); if (w) return slowly(w);
    if (!A.dropOpen(String(param || ''))) return { status: 404, json: { error: 'That upload link is unknown or has expired', code: 'no_link' } };   // (before a byte is read)
    const got = await picture(req); if (got.out) return got.out;
    const r = A.drop(String(param || ''), got.buf);
    return { json: { work: A.pubWork(r.work), again: r.again } };
  }) });

  // ------------------------------------------------------------ feedback: likes, dislikes, a private note to the artist
  router.add({ method: 'POST', path: '/api/art/react', cap: 'art.create', handler: wrap(async ({ P, body }) => {
    const s = slow(P, 'rx', 3000, 20); if (s) return s;
    return { json: A.react(who(P), body?.id, { vote: body?.vote, note: body?.note }) };
  }) });
  router.add({ method: 'GET', path: '/api/art/feedback', cap: 'art.create', handler: wrap(async ({ P, url }) => ({ json: A.feedbackOf(who(P), url.searchParams.get('id')) })) });
  router.add({ method: 'POST', path: '/api/art/feedback/drop', cap: 'art.create', handler: wrap(async ({ P, body }) => ({ json: A.dropNote(who(P), body?.id, body?.key) })) });

  // ------------------------------------------------------------ hanging
  router.add({ method: 'GET', path: '/api/art/places', cap: 'art.create', handler: wrap(async ({ P }) => ({ json: { places: A.placesFor(who(P)) } })) });
  router.add({ method: 'POST', path: '/api/art/hang', cap: 'art.create', handler: wrap(async ({ P, body }) => {
    const s = slow(P, 'hg', 1500, 20); if (s) return s;
    return { json: A.hang(who(P), int(body?.b), int(body?.f), int(body?.id), body?.work ?? null) };
  }) });

  // ------------------------------------------------------------ shows
  router.add({ method: 'POST', path: '/api/art/show', cap: 'art.create', handler: wrap(async ({ P, body }) => {
    const s = slow(P, 'sh', 2000, 30); if (s) return s;   // (hanging a show is a change a frame: a wall of them in a row)
    const me = who(P), o = body || {};
    const show = o.id ? A.editShow(me, o.id, o) : A.planShow(me, { ...o, b: int(o.b), f: int(o.f) });
    audit(P, o.id ? 'art.show.edit' : 'art.show.plan', { id: show.id, title: show.title, starts: show.starts, ends: show.ends });
    return { json: { show: A.pubShow(show, me) } };
  }) });
  router.add({ method: 'POST', path: '/api/art/show/cancel', cap: 'art.create', handler: wrap(async ({ P, body }) => {
    const show = A.cancelShow(who(P), body?.id);
    audit(P, 'art.show.cancel', { id: show.id, title: show.title });
    return { json: { show: A.pubShow(show, who(P)) } };
  }) });

  // ------------------------------------------------------------ moderation (administrators)
  router.add({ method: 'POST', path: '/api/art/hide', cap: 'art.manage', handler: wrap(async ({ P, body }) => {
    const hide = body?.show !== true, me = who(P);
    if (hide && !String(body?.reason || '').trim()) return { status: 400, json: { error: 'Say why it is hidden: its owner reads it', code: 'reason_required' } };
    const out = body?.show_id ? { show: A.pubShow(A.hideShow(me, body.show_id, hide), me) } : { work: A.pubWork(A.hideWork(me, body?.id, hide, body?.reason), me) };
    audit(P, hide ? 'art.hide' : 'art.unhide', { id: body?.show_id || body?.id, reason: String(body?.reason || '').slice(0, 200) });
    return { json: out };
  }) });
}
