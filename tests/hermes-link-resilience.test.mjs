// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A Hermes connection rides out what passes and stops only for what a person must fix (server/providers/hermes/link.js):
// a backend slow, restarting, answering 5xx/429, a proxy's page, a status page stalled midway, a connection reset — retried
// by itself, never left in error; an address that never answered as Hermes says so and is looked at again, slowly; a wrong
// password is never tried again by itself; a person's Test tries at once; a socket kept while it lives (WebSocket pings)
// and an answer that holds up the others arrives; a socket alive but answering nothing is made again; a REST answer that
// stops midway is an error, never an empty answer; a reconnect during a sign-in renewal keeps the renewed sign-in. Hermes'
// live transcript of a long session is read once per change of its record (server/providers/hermes/chat.js).
import assert from 'node:assert/strict';
import { after, test, mock } from 'node:test';
import { HermesLink, transient } from '../server/providers/hermes/link.js';
import { LinkChat } from '../server/providers/hermes/chat.js';
import { startFakeHermes } from './helpers/fake-hermes.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const FAST = { heartbeatMs: 60, deadlineMs: 400, appSilenceMs: 1000, backoffBaseMs: 20, backoffCapMs: 120, stableOpenMs: 200, recheckBaseMs: 150, recheckCapMs: 600, statusMs: 400, readyMs: 500 };
const fakes = [], links = [];
after(async () => { for (const l of links) await l.stop(); for (const f of fakes) await f.stop(); });

async function fake(opts) { const f = await startFakeHermes(opts); fakes.push(f); return f; }
function link(hm, { timing = FAST, config = null, secrets = null } = {}) {
  const events = [], persisted = [];
  const l = new HermesLink({ connectionId: 'c1', emit: e => events.push(e), persist: (field, value) => persisted.push([field, value]), timing });
  links.push(l);
  l.configure(config || { url: hm.url, auth: 'token' }, secrets || { token: hm.token });
  return { l, events, persisted };
}
async function until(fn, what, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await fn(); if (v) return v; await sleep(10); }
  assert.fail(`timed out waiting for ${what}`);
}
const connected = (l, ms) => until(() => l.connected, 'connected', ms);
const statusCalls = hm => hm.calls.filter(c => c === 'GET /api/status').length;

// A status-page fault for the next n attempts, then the real page again.
function statusFault(hm, n, answer) {
  let left = n;
  hm.httpFault = (p, req, res) => {
    if (p !== '/api/status' || left <= 0) return false;
    left--; answer(req, res); return true;
  };
  return () => left;
}
const FAULTS = {
  '503': (req, res) => { res.writeHead(503, { 'content-type': 'text/plain' }); res.end('Service Unavailable'); },
  '502 with Retry-After 0': (req, res) => { res.writeHead(502, { 'retry-after': '0' }); res.end(); },
  '429': (req, res) => { res.writeHead(429, { 'content-type': 'application/json' }); res.end('{"detail":"slow down"}'); },
  'a proxy\'s HTML page': (req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html><body>Bad gateway</body></html>'); },
  'JSON without a version': (req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}'); },
  '404 from a proxy': (req, res) => { res.writeHead(404, { 'content-type': 'text/html' }); res.end('<h1>404</h1>'); },
  'a body that stalls midway': (req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.write('{"vers'); setTimeout(() => res.destroy(), 1500).unref(); },
  'a reset connection': req => { req.socket.destroy(); },
};

test('transient: what passes by itself, and what needs a person', () => {
  for (const code of ['unreachable', 'timeout', 'unavailable', 'rate_limited', 'signin_cancelled', 'unexpected_answer']) assert.equal(transient({ code }), true, code);
  for (const st of [500, 502, 503, 504, 408, 429]) assert.equal(transient({ code: 'signin_refused', httpStatus: st }), true, `HTTP ${st}`);
  for (const code of ['not_hermes', 'bad_credentials', 'signin_needed', 'auth_rejected', 'host_refused', 'signin_engaged', 'signin_proxy_blocked', 'signin_redirect_untrusted', 'no_password_signin', 'bad_url'])
    assert.equal(transient({ code }), false, code);
  assert.equal(transient({ code: 'signin_refused', httpStatus: 401 }), false);
  assert.equal(transient(null), false);
});

test('after a drop, a status page that answers 5xx, 429, a proxy\'s page, garbage, stalls or resets is retried by itself — never left in error — and it connects again', async () => {
  const hm = await fake();
  const { l, events } = link(hm);
  await connected(l);
  for (const [name, answer] of Object.entries(FAULTS)) {
    const left = statusFault(hm, 3, answer);
    const from = events.length;
    hm.dropSockets();
    await until(() => left() === 0, `${name}: three faulty status pages`);
    await connected(l, 8000);
    const seen = events.slice(from).map(e => `${e.state}:${e.code || ''}`);
    assert.ok(!seen.some(x => x.startsWith('error')), `${name}: never in error (${seen.join(' → ')})`);
    assert.ok(seen.some(x => x.startsWith('offline')), `${name}: said it was trying again (${seen.join(' → ')})`);
    hm.httpFault = null;
  }
  await until(() => hm.sockets.size === 1, 'one socket on the backend');
});

test('an address that never answered as Hermes says so (error), is looked at again by itself, slowly — and connects once Hermes answers there', async () => {
  const hm = await fake();
  const left = statusFault(hm, 3, FAULTS['a proxy\'s HTML page']);
  const { l } = link(hm);
  await until(() => l.status.state === 'error' && l.status.code === 'not_hermes', 'not_hermes');
  await assert.rejects(l.whenConnected(5000), e => e.code === 'not_connected', 'a request fails at once with why');
  const at = Date.now();
  await until(() => left() === 0, 'looked at again');
  assert.ok(Date.now() - at >= FAST.recheckBaseMs * 0.8, 'not hammered');
  await connected(l, 5000);
});

test('a status page with a 503 and Retry-After waits as long as the backend asks', async () => {
  const hm = await fake();
  const { l } = link(hm);
  await connected(l);
  const left = statusFault(hm, 1, (req, res) => { res.writeHead(503, { 'retry-after': '1' }); res.end(); });
  const at = Date.now();
  hm.dropSockets();
  await until(() => left() === 0, 'the 503');
  await connected(l, 5000);
  assert.ok(Date.now() - at >= 950, `waited the second it asked (${Date.now() - at} ms)`);
});

test('a wrong password is not tried again by itself (an account could lock); Test tries once more', async () => {
  const hm = await fake({ mode: 'password' });
  const logins = () => hm.calls.filter(c => c.endsWith('/auth/password-login')).length;
  const { l } = link(hm, { config: { url: hm.url, auth: 'password', username: 'casey' }, secrets: { password: 'wrong' } });
  await until(() => l.status.state === 'error' && l.status.code === 'bad_credentials', 'bad_credentials');
  assert.equal(logins(), 1);
  await sleep(700);
  assert.equal(logins(), 1, 'not retried by itself');
  assert.equal(l.retryNow(), true, 'Test tries again');
  await until(() => logins() === 2, 'tried again once');
  await until(() => l.status.state === 'error' && l.status.code === 'bad_credentials', 'said why again');
});

test('Test while connected, or while an attempt is under way, starts nothing more; one socket', async () => {
  const hm = await fake();
  let hold = null;
  const { l } = link(hm);
  await connected(l);
  assert.equal(l.retryNow(), false, 'connected: nothing to do');
  hm.httpFault = async p => { if (p === '/api/status' && !hold) { hold = true; await sleep(250); } return false; };
  hm.dropSockets();
  await until(() => hold, 'an attempt reading the status page');
  const before = statusCalls(hm);
  assert.equal(l.retryNow(), false, 'an attempt is under way');
  await connected(l);
  assert.equal(statusCalls(hm), before, 'no second attempt');
  await until(() => hm.sockets.size === 1, 'one socket');
  hm.httpFault = null;
});

test('an answer that holds up the others (frames answered in order) keeps the socket while it lives — it arrives, no reconnect', async () => {
  const hm = await fake();
  const { l, events } = link(hm);
  await connected(l);
  hm.serial = true;
  hm.callDelay = m => m === 'model.options' ? 700 : 0;   // longer than the deadline (400), shorter than the stuck limit (1000)
  const gen = l.gen, from = events.length;
  const r = await l.request('model.options', { profile: 'default' }, { timeoutMs: 5000 });
  assert.ok(Array.isArray(r.providers), 'the answer arrived');
  assert.equal(l.gen, gen, 'the same socket');
  assert.equal(events.slice(from).filter(e => e.state !== 'connected').length, 0, 'never offline');
  hm.serial = false; hm.callDelay = null;
});

test('a socket alive but answering nothing is stuck: dropped after the longer limit and made again; a dead one at the deadline', async () => {
  const hm = await fake();
  const { l } = link(hm);
  await connected(l);
  const first = [...hm.sockets][0];
  let closedAt = null;
  first.on('close', () => { closedAt = Date.now(); });
  const at = Date.now();
  hm.appSilent = true;
  await until(() => closedAt, 'the stuck socket dropped', 5000);
  assert.ok(closedAt - at >= FAST.deadlineMs, `kept while it lived (${closedAt - at} ms)`);
  assert.ok(closedAt - at < FAST.appSilenceMs + 3 * FAST.heartbeatMs + 400, `not kept forever (${closedAt - at} ms)`);
  hm.appSilent = false;
  await connected(l, 15000);
  // (dead: nothing at all — no frames, no pongs)
  const second = [...hm.sockets][0];
  let deadAt = null;
  second.on('close', () => { deadAt = Date.now(); });
  const t0 = Date.now();
  second._socket.pause();
  await until(() => deadAt || !l.connected, 'the dead socket dropped', 5000);
  assert.ok(Date.now() - t0 < FAST.deadlineMs + 3 * FAST.heartbeatMs + 400, 'at the deadline');
  second._socket.resume();
  await connected(l, 15000);
});

test('a socket Hermes accepts but never readies (its gateway restarting) is dropped and made again — never left connecting', async () => {
  const hm = await fake();
  hm.noReady = true;
  const { l } = link(hm);
  await until(() => l.status.state === 'offline', 'offline, trying again', 4000);
  assert.equal(l.connected, false);
  hm.noReady = false;
  await connected(l, 5000);
  await until(() => hm.sockets.size === 1, 'one socket');
});

test('a REST answer that stops midway is an error (timeout), never an empty answer', async () => {
  const hm = await fake();
  const { l } = link(hm);
  await connected(l);
  hm.httpFault = (p, req, res) => { if (p !== '/api/sessions') return false; res.writeHead(200, { 'content-type': 'application/json' }); res.write('{"sessions":[{"id":"a"'); setTimeout(() => res.destroy(), 2000).unref(); return true; };
  await assert.rejects(l.rest('GET', '/api/sessions', { query: { profile: 'default' }, timeoutMs: 300 }), e => e.code === 'timeout' || e.code === 'unreachable');
  hm.httpFault = null;
  const ok = await l.rest('GET', '/api/sessions', { query: { profile: 'default' } });
  assert.ok(Array.isArray(ok.sessions));
});

test('a reconnect while the sign-in is renewed keeps the renewed sign-in (Hermes uses up a refresh token once)', async () => {
  const hm = await fake({ mode: 'password' });
  hm.accessTtl = 61;   // (renewed 60 s before it expires: due at once)
  const { l, persisted } = link(hm, { config: { url: hm.url, auth: 'password', username: 'casey' }, secrets: { password: 'pw-correct' } });
  await connected(l);
  const firstTokens = persisted.filter(([f, v]) => f === 'tokens' && v).at(-1)[1];
  await sleep(1100);
  hm.accessTtl = 3600; hm.refreshDelay = 300;
  const call = l.rest('GET', '/api/sessions', { query: { profile: 'default' } });   // (its renewal starts)
  await until(() => hm.refreshed === 1, 'the renewal under way');
  hm.dropSockets();                                                                 // (and a reconnect starts meanwhile)
  const r = await call;
  assert.ok(Array.isArray(r.sessions), 'the call went through');
  await connected(l, 8000);
  const last = persisted.filter(([f, v]) => f === 'tokens' && v).at(-1)[1];
  assert.notEqual(last, firstTokens, 'the renewed sign-in was kept');
  assert.equal(hm.refreshed, 1, 'renewed once');
  assert.equal(l.status.state, 'connected');
  hm.refreshDelay = 0;
});

// ------------------------------------------------------------------ the live transcript, read once per change
function stubLink({ rows, revision = 1 }) {
  const calls = { history: 0, resume: 0, rest: [] };
  const st = { rows, revision };
  const l = {
    gen: 1, calls, st,
    async request(method, params) {
      if (method === 'session.resume') { calls.resume++; return { session_id: 'live-1' }; }
      if (method === 'session.history') { calls.history++; await sleep(30); return { session_id: 'live-1', messages: [{ role: 'assistant', row_id: 2, text: 'What it wrote before it stopped' }] }; }
      throw new Error(`unexpected ${method}`);
    },
    async rest(method, path, { query } = {}) {
      calls.rest.push({ method, path, query });
      if (/\/messages$/.test(path)) return { messages: st.rows };
      if (path === '/api/sessions') return { sessions: [] };
      return { id: 's1', transcript_revision: st.revision, message_count: st.rows.length };
    },
  };
  return l;
}
const STOPPED = [
  { id: 1, role: 'user', content: 'Do the thing', active: 1 },
  { id: 2, role: 'assistant', content: '', display_kind: 'hidden', active: 1 },
  { id: 3, role: 'user', content: 'Again', active: 1 },
  { id: 4, role: 'assistant', content: 'Done', active: 1 },
];

test('a long session\'s live transcript is read once per change of its record, one read at a time — not on every open', async () => {
  const l = stubLink({ rows: STOPPED });
  const chat = new LinkChat(l, { emit: () => {}, kind: 'hermes' });
  const h1 = await chat.history({ agentKey: 'default', sessionKey: 's1' });
  assert.ok(JSON.stringify(h1.messages).includes('What it wrote before it stopped'), 'the stopped turn shows');
  await chat.history({ agentKey: 'default', sessionKey: 's1' });
  await chat.history({ agentKey: 'default', sessionKey: 's1' });
  assert.equal(l.calls.history, 1, 'read once while the record is the same');
  l.st.revision = 2;
  const all = await Promise.all([1, 2, 3].map(() => chat.history({ agentKey: 'default', sessionKey: 's1' })));
  assert.equal(l.calls.history, 2, 'a changed record: read again — once for three at the same time');
  assert.ok(all.every(h => JSON.stringify(h.messages).includes('What it wrote before it stopped')));
  const now = Date.now(), m = mock.method(Date, 'now', () => now + 3 * 60 * 1000);
  try { await chat.history({ agentKey: 'default', sessionKey: 's1' }); } finally { m.mock.restore(); }
  assert.equal(l.calls.history, 3, 'kept only a short while');
  chat.close('switched off');
  await chat.history({ agentKey: 'default', sessionKey: 's1' });
  assert.equal(l.calls.history, 4, 'forgotten when the connection closes');
});

test('a record that ends on the person\'s message is read afresh every time (its answer may not be stored yet)', async () => {
  const l = stubLink({ rows: STOPPED.slice(0, 3) });
  const chat = new LinkChat(l, { emit: () => {}, kind: 'hermes' });
  await chat.history({ agentKey: 'default', sessionKey: 's1' });
  await chat.history({ agentKey: 'default', sessionKey: 's1' });
  assert.equal(l.calls.history, 2);
});

test('sessions are asked for at most 100 at a time (Hermes refuses more)', async () => {
  const l = stubLink({ rows: [] });
  const chat = new LinkChat(l, { emit: () => {}, kind: 'hermes' });
  await chat.sessions({ agentKey: 'default', limit: 500 });
  await chat.sessions({ agentKey: 'default' });
  await chat.sessions({ agentKey: 'default', limit: 20 });
  assert.deepEqual(l.calls.rest.filter(c => c.path === '/api/sessions').map(c => c.query.limit), [100, 100, 20]);
});
