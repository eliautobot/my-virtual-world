// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A Hermes agent's thinking levels on a real server, as Hermes' own Desktop offers them (docs/features/agent-providers.md
// §9): each model's own — its declared levels, else the ladder of the Hermes connected (max and ultra from 0.21.6),
// Persistent where offered, Off unless thinking is mandatory, none for a model that does not think —; a level chosen goes
// to Hermes for that chat, and the chat says what Hermes runs it on and what its route sends ("ultra" sends "max").
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startServer, ownerSession } from './helpers/server.mjs';
import { startFakeHermes } from './helpers/fake-hermes.mjs';

let s, owner, newer, older;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function connect(hm, label) {
  const c = await owner.post('/api/connections', { kind: 'hermes', label, scope: 'installation', config: { url: hm.url, auth: 'token' }, secrets: { token: hm.token } });
  assert.equal(c.status, 200, c.text);
  for (let i = 0; i < 200; i++) {
    const p = (await owner.get('/api/agent-providers')).json.providers.find(x => x.id === c.json.id);
    if (p?.status?.state === 'connected' && p.agents.length) return p.agents.find(a => a.nativeId === 'default').id;
    await sleep(100);
  }
  assert.fail('not connected');
}
async function run(agent, session, input) {
  const r = await owner.post('/api/providers/runs', { agent, session, input });
  assert.equal(r.status, 200, r.text);
  for (let i = 0, since = 0; i < 400; i++) {
    await sleep(40);
    const e = (await owner.get(`/api/providers/runs/events?run=${r.json.runId}&since=${since}`)).json;
    for (const x of e.events || []) since = x.seq;
    if (e.done) return;
  }
  assert.fail('run did not end');
}
const CATALOG = { provider: 'local', model: 'qwen', providers: [
  { slug: 'local', name: 'My server', is_current: true, authenticated: true, aliases: ['custom:local'], models: ['qwen', 'tiny'],
    capabilities: { qwen: { reasoning: true, reasoning_efforts: ['low', 'medium', 'high', 'max'] }, tiny: { reasoning: false } } },
  { slug: 'openai-codex', name: 'ChatGPT or Codex', authenticated: true, models: ['gpt-6.3-astra', 'gpt-6.1-sol'],
    capabilities: { 'gpt-6.3-astra': { reasoning: true, persistent_reasoning: true }, 'gpt-6.1-sol': { reasoning: true, can_disable_reasoning: false } } }] };
before(async () => {
  newer = await startFakeHermes({ token: 'newer-token', version: '1.0.4' });
  Object.assign(newer, { modelOptions: CATALOG, levels: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent'],
    wireFor: v => (v === 'ultra' ? 'max' : v), sessionInfo: { provider: 'custom:local', model: 'qwen' } });
  older = await startFakeHermes({ token: 'older-token', version: '0.21.5' });
  older.modelOptions = { provider: 'local', model: 'qwen', providers: [{ slug: 'local', name: 'Local', is_current: true, models: ['qwen'], capabilities: { qwen: { reasoning: true } } }] };
  s = await startServer({ population: 150 });
  owner = await ownerSession(s);
});
after(async () => { await s?.stop(); await newer?.stop(); await older?.stop(); });

test('each model\'s own levels, as Hermes\' Desktop offers them', async () => {
  const agent = await connect(newer, 'Newer');
  const m = (await owner.get(`/api/providers/models?agent=${agent}`)).json;
  const by = Object.fromEntries(m.models.map(x => [x.id, x.effort.map(e => e.id).join(' ')]));
  assert.equal(by['local:qwen'], 'none low medium high max', 'its declared levels, Off first');
  assert.equal(by['local:tiny'], '', 'a model that does not think: none');
  assert.equal(by['openai-codex:gpt-6.3-astra'], 'none minimal low medium high xhigh max ultra persistent', 'the whole ladder and Persistent, offered');
  assert.equal(by['openai-codex:gpt-6.1-sol'], 'minimal low medium high xhigh max ultra', 'thinking mandatory: no Off, no Persistent');
  assert.deepEqual(m.providers.find(x => x.slug === 'local').aliases, ['custom:local']);
});

test('an older Hermes (before 0.21.6): its own ladder, without max and ultra', async () => {
  const agent = await connect(older, 'Older');
  const m = (await owner.get(`/api/providers/models?agent=${agent}`)).json;
  assert.deepEqual(m.models[0].effort.map(e => e.id), ['none', 'minimal', 'low', 'medium', 'high', 'xhigh']);
});

test('a level chosen goes to Hermes for that chat; the chat says what Hermes runs it on and what its route sends', async () => {
  const agent = (await owner.get('/api/agent-providers')).json.providers.find(x => x.label === 'Newer').agents.find(a => a.nativeId === 'default').id;
  const chat = (await owner.post('/api/chat-sessions/create', { agent, label: 'New chat' })).json.session;
  await run(agent, chat.id, 'first');
  const set = await owner.post('/api/chat-sessions/prefs', { agent, session: chat.id, effort: 'ultra' });
  assert.equal(set.status, 200, set.text);
  assert.deepEqual(set.json.prov, { model: 'custom:local:qwen', effort: 'ultra', modelName: 'qwen', provider: 'custom:local', effortWire: 'max' }, 'the change answered with what Hermes runs it on');
  assert.deepEqual(newer.configSets.filter(x => x.key === 'reasoning').map(x => x.value).slice(-1), ['ultra']);
  let h;
  for (let i = 0; i < 50; i++) { h = (await owner.get(`/api/providers/history?agent=${agent}&session=${chat.id}`)).json; if (h.session?.effortWire) break; await sleep(40); }
  assert.deepEqual(h.session, { model: 'custom:local:qwen', modelName: 'qwen', provider: 'custom:local', effort: 'ultra', effortWire: 'max' });
  assert.equal((await owner.post('/api/chat-sessions/prefs', { agent, session: chat.id, effort: 'persistent' })).status, 200, 'a newer Hermes takes persistent');
  assert.equal((await owner.post('/api/chat-sessions/prefs', { agent, session: chat.id, effort: 'none' })).status, 200, 'thinking off');
  for (let i = 0; i < 50; i++) { h = (await owner.get(`/api/providers/history?agent=${agent}&session=${chat.id}`)).json; if (h.session?.effort === 'none') break; await sleep(40); }
  assert.equal(h.session.effort, 'none'); assert.equal(h.session.effortWire, null);
});
