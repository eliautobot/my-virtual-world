// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Native device transport, offline. No existing installation, fixed ports or external requests.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { setTimeout as pause } from 'node:timers/promises';
import { endpoint, request } from '../server/providers/mausbot/http.js';
import adapter from '../server/providers/mausbot/adapter.js';

const code = 'BDCA-HKJL-QXYZ', token = 'omb_sess_' + 'a'.repeat(48);
async function waitFor(fn) {
  const end = Date.now() + 6000;
  while (Date.now() < end) { if (fn()) return; await pause(30); }
  throw Error('Expected device state did not arrive');
}
async function fixture(t) {
  const seen = [], notices = [], secrets = { pairCode: code }, streams = [];
  const state = { wrong: false, fail: false, revoked: false, badList: false };
  const server = createServer(async (req,res) => {
    const parts = [];
    for await (const x of req) parts.push(x);
    const url = req.url, auth = req.headers.authorization;
    seen.push({ url, auth, cursor: req.headers['last-event-id'] });
    const json = (data, status = 200) => res.writeHead(status, { 'Content-Type':'application/json' }).end(JSON.stringify(data));
    if (url === '/api/health') return json({ app: state.wrong ? 'unknown' : 'openmausbot', version: 'test' });
    if (url === '/api/auth/pair') {
      if (state.fail) return res.writeHead(307, { Location: '/never' }).end();
      if (JSON.parse(Buffer.concat(parts)).code !== code.replaceAll('-', '')) return json({ error: token },401);
      return json({ token });
    }
    if (auth !== 'Bearer ' + token || state.revoked) return json({ error: 'sensitive ' + token },401);
    if (url === '/api/auth/session') return json({ kind: 'session', scopes: ['client'] });
    if (url === '/api/auth/logout') return json({ ok: true });
    if (url === '/api/bots?messages=0') return json(state.badList ? {} : { bots: [
      { id: 'a', name: 'Two', token }, { id: 'b', name: 'Two' }, { id: 'c', hidden: true, name: 'Hidden' },
    ] });
    if (url === '/api/events?screens=off') {
      streams.push(res);
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(':ping\r\n\r\ndata: {"kind":');
      res.write('"hello","cursor":"a:2"}\n\n');
      res.write('id: a:3\ndata: {"kind":"bots.order"}\n\n');
      return;
    }
    json({ error: 'Unexpected request' },404);
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { await adapter.shutdown(); server.closeAllConnections(); server.close(); });
  const url = 'http://127.0.0.1:' + server.address().port;
  adapter.attach({ emit: e => notices.push(e), persist: (id, k, v) => { if (!v) delete secrets[k]; else secrets[k] = v; } });
  const params = () => ({ connectionId: '22', config: { url }, allowPrivate: true, secrets: { ...secrets } });
  return { seen, notices, streams, state, url, params, secrets };
}
test('trust boundaries: origin only, no private member URLs or public HTTP even for an administrator', async () => {
  for (const url of ['https://[::ffff:127.0.0.1]', 'http://127.0.0.1', 'https://10.1.0.1', 'https://[::1]', 'https://100.80.0.2'])
    assert.throws(() => endpoint(url, false), { code:'address_not_public' });
  assert.throws(() => endpoint('http://203.0.113.1', true), { code:'address_not_public' });
  for (const url of ['https://user@example.org', 'https://example.org?key=q', 'https://example.org/path', 'ws://example.org', 'https://example.org/#q'])
    assert.throws(() => endpoint(url, true), { code: 'bad_url' });
  const base = endpoint('https://example.org', false);
  for (const path of ['//example.org/api', '/api/../other', 'https://example.org/test'])
    await assert.rejects(request(base, token, 'GET', path), { code: 'bad_request' });
});
test('one code exchange across concurrent calls; duplicate names, hidden bots, scope, malformed list and logout', async t => {
  const f = await fixture(t);
  assert.deepEqual(await adapter.detect({ candidates:[f.url] }), { found:[f.url] });
  const p = f.params();
  const [,data] = await Promise.all([adapter.connect(p), adapter.agents(p), adapter.test(p)]);
  assert.deepEqual(data.agents.map(a => a.id), ['a','b']);
  assert(f.secrets.deviceToken && !f.secrets.pairCode);
  await assert.rejects(adapter.menu({ ...f.params(), method:'agents.create', params:{} }), { code:'forbidden' });
  assert.equal(f.seen.filter(r => r.url === '/api/auth/pair').length,1);
  assert(!f.seen.find(r => r.url === '/api/auth/pair').auth);
  f.state.badList = true;
  await assert.rejects(adapter.agents(f.params()), { code:'incompatible' });
  assert(!JSON.stringify([data,f.notices]).includes(token));
  assert((await adapter.forget(f.params())).unpaired);
});
test('reconnect with event cursor; revoked device never falls back to local trust', async t => {
  const f = await fixture(t);
  await adapter.agents(f.params());
  f.streams[0].end();
  await waitFor(() => f.notices.filter(n => n.state === 'connected').length === 2);
  assert.equal(f.seen.filter(r => r.cursor === 'a:3').length,1);
  f.state.revoked = true;
  f.streams[1].end();
  await waitFor(() => f.notices.at(-1).state === 'error');
  assert.equal(f.notices.at(-1).code,'pair_again');
  assert(!JSON.stringify(f.notices).includes(token));
  assert.equal(f.seen.filter(r => r.url === '/api/auth/pair').length,1);
});
test('no credential handed to an unidentified service, redirected or retried after rejection', async t => {
  const f = await fixture(t);
  f.state.wrong = true;
  assert.equal((await adapter.test(f.params())).code,'incompatible');
  assert(!f.seen.some(r => r.url === '/api/auth/pair'));
  await adapter.disconnect(f.params());
  f.state.wrong = false; f.state.fail = true;
  assert.equal((await adapter.test(f.params())).code,'bad_url');
  assert.equal((await adapter.test(f.params())).code,'bad_url');
  assert.equal(f.seen.filter(r => r.url === '/api/auth/pair').length,1);
  assert(!f.seen.some(r => r.url === '/never'));
});
