// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A Hermes provider on a real server rides out a backend caught restarting (docs/features/agent-providers.md §9): after a
// drop its status page answers a proxy's page for a while — the provider says it is trying again, never stays in error,
// connects by itself and its models load; a connection whose address first answered as something else says so, and a
// person's Test tries again at once (it does not repeat the old error).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startServer, ownerSession } from './helpers/server.mjs';
import { startFakeHermes } from './helpers/fake-hermes.mjs';

let s, owner, hm;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const provider = async id => (await owner.get('/api/agent-providers')).json.providers.find(x => x.id === id);
async function until(id, ok, what, ms = 20000) {
  const end = Date.now() + ms, seen = [];
  let p = null;
  while (Date.now() < end) {
    p = await provider(id);
    const st = p && p.status ? `${p.status.state}:${p.status.code || ''}` : 'none';
    if (seen.at(-1) !== st) seen.push(st);
    if (p && ok(p)) return { p, seen };
    await sleep(60);
  }
  assert.fail(`provider ${id} never ${what} (seen: ${seen.join(' → ')})`);
}
const html = (left) => (p, req, res) => {
  if (p !== '/api/status' || left.n <= 0) return false;
  left.n--; res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html><body>502 Bad Gateway</body></html>'); return true;
};
before(async () => {
  hm = await startFakeHermes({ token: 'hermes-SECRET-session-token' });
  s = await startServer({ population: 150 });
  owner = await ownerSession(s);
});
after(async () => { await s?.stop(); await hm?.stop(); });

test('a backend caught restarting (its status page a proxy\'s for a while): trying again, never in error, connected by itself, models load', async () => {
  const c = await owner.post('/api/connections', { kind: 'hermes', label: 'Hermes', scope: 'installation', config: { url: hm.url, auth: 'token' }, secrets: { token: hm.token } });
  assert.equal(c.status, 200, c.text);
  const { p } = await until(c.json.id, x => x.status?.state === 'connected' && x.agents.length >= 2, 'connected');
  const agent = p.agents.find(a => a.nativeId === 'default').id;
  const left = { n: 3 };
  hm.httpFault = html(left);
  hm.dropSockets();
  const { seen } = await until(c.json.id, x => left.n === 0 && x.status?.state === 'connected', 'connected again by itself');
  assert.ok(!seen.some(x => x.startsWith('error')), `never in error (${seen.join(' → ')})`);
  assert.ok(seen.some(x => x === 'offline:unexpected_answer'), `said Hermes answered unexpectedly and it is trying again (${seen.join(' → ')})`);
  hm.httpFault = null;
  const m = (await owner.get(`/api/providers/models?agent=${agent}`)).json;
  assert.deepEqual(m.models.map(x => x.id), ['custom:stub-1', 'custom:stub-2'], 'its models load');
  await owner.post('/api/connections/remove', { id: c.json.id });
});

test('an address that first answered as something else says so; once it answers as Hermes, Test connects at once', async () => {
  const left = { n: 1000 };
  hm.httpFault = html(left);
  const c = await owner.post('/api/connections', { kind: 'hermes', label: 'Later', scope: 'installation', config: { url: hm.url, auth: 'token' }, secrets: { token: hm.token } });
  assert.equal(c.status, 200, c.text);
  const { p } = await until(c.json.id, x => x.status?.state === 'error', 'in error');
  assert.equal(p.status.code, 'not_hermes');
  hm.httpFault = null;
  const at = Date.now();
  const t = await owner.post('/api/connections/test', { id: c.json.id });
  assert.equal(t.status, 200, t.text);
  assert.equal(t.json.ok, true, `Test connected (${t.text})`);
  assert.ok(Date.now() - at < 4500, 'at once, not at the next slow look');
  await until(c.json.id, x => x.status?.state === 'connected', 'connected');
  await owner.post('/api/connections/remove', { id: c.json.id });
});
