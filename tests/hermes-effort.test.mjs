// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A Hermes model's thinking levels as Hermes' own Desktop offers them (server/providers/hermes/translate.js effortChoices,
// chat.js session info): the model's declared levels (capabilities.reasoning_efforts) in ladder order, else Hermes' whole
// ladder (minimal … ultra); Persistent only where offered; Off unless thinking is mandatory; none for a model that does not
// think; a context variant reads its base model; the session's own model, level and the level its route sends from Hermes'
// session info, the picker's row found by Hermes' own names for its provider (slug, display name, alias).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { effortChoices, capabilitiesOf, modelsOf, providerMatches, EFFORT_LEVELS, ladderFor } from '../server/providers/hermes/translate.js';
import { LinkChat } from '../server/providers/hermes/chat.js';

const ids = cap => effortChoices(cap).map(x => x.id), ids2 = (cap, ladder) => effortChoices(cap, ladder).map(x => x.id);

test('the ladder is Hermes\' own: minimal … ultra and persistent, ascending', () => {
  assert.deepEqual([...EFFORT_LEVELS], ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent']);
});

test('the ladder of the Hermes connected: max and ultra from 0.21.6 (an older one refuses them), the whole ladder when unstated', () => {
  const short = ['minimal', 'low', 'medium', 'high', 'xhigh', 'persistent'];
  for (const v of ['0.21.5', 'v0.20.9', '0.9.99']) assert.deepEqual([...ladderFor(v)], short, v);
  for (const v of ['0.21.6', '0.23.6', '1.0.4', 'v1.0.4+canary.20261219', undefined, '', 'dev']) assert.deepEqual([...ladderFor(v)], [...EFFORT_LEVELS], String(v));
  assert.deepEqual(ids2({ reasoning: true }, ladderFor('0.21.5')), ['none', 'minimal', 'low', 'medium', 'high', 'xhigh']);
  const m = modelsOf({ providers: [{ slug: 'c', name: 'C', is_current: true, models: ['x'], capabilities: { x: { reasoning: true } } }] }, { version: '0.21.5' });
  assert.deepEqual(m.models[0].effort.map(x => x.id), ['none', 'minimal', 'low', 'medium', 'high', 'xhigh']);
});

test('a model that declares its levels offers exactly those, in ladder order; else the whole ladder', () => {
  assert.deepEqual(ids({ reasoning: true, reasoning_efforts: ['high', 'LOW', 'max'] }), ['none', 'low', 'high', 'max']);
  assert.deepEqual(ids({ reasoning: true, reasoning_efforts: ['low', 'high', 'max'], can_disable_reasoning: false }), ['low', 'high', 'max']);
  assert.deepEqual(ids({ reasoning: true }), ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']);
  assert.deepEqual(ids({ reasoning: true, reasoning_efforts: [] }), ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'], 'an empty declaration declares nothing');
  assert.deepEqual(ids({ reasoning: true, reasoning_efforts: ['bogus'] }), ['none'], 'a declaration of levels Hermes does not have: only Off');
});

test('Persistent only where the model offers it; Off unless thinking is mandatory; nothing for a model that does not think', () => {
  assert.deepEqual(ids({ reasoning: true, persistent_reasoning: true }).slice(-3), ['max', 'ultra', 'persistent']);
  assert.ok(!ids({ reasoning: true, reasoning_efforts: ['persistent', 'high'] }).includes('persistent'), 'declared but not offered');
  assert.deepEqual(ids({ reasoning: true, reasoning_efforts: ['persistent', 'high'], persistent_reasoning: true }), ['none', 'high', 'persistent']);
  assert.equal(ids({ reasoning: true, can_disable_reasoning: false })[0], 'minimal');
  assert.equal(ids({ reasoning: true, can_disable_reasoning: true })[0], 'none');
  assert.deepEqual(ids({ reasoning: false, reasoning_efforts: ['high'] }), []);
  assert.deepEqual(ids(undefined), ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'], 'unknown: assumed to think, as Hermes does');
});

test('a context variant the row does not list reads its base model; the catalog as the picker gets it', () => {
  const caps = { 'gpt-6.3-astra': { reasoning: true, persistent_reasoning: true } };
  assert.equal(capabilitiesOf(caps, 'gpt-6.3-astra-900k'), caps['gpt-6.3-astra']);
  assert.equal(capabilitiesOf(caps, 'other'), null);
  const m = modelsOf({ provider: 'openai-codex', model: 'gpt-6.3-astra', providers: [
    { slug: 'openai-codex', name: 'ChatGPT or Codex', authenticated: true, aliases: ['codex'], models: ['gpt-6.3-astra', 'gpt-6.3-astra-900k'], capabilities: caps },
    { slug: 'local', name: 'My server', authenticated: true, aliases: ['custom:local'], models: ['qwen'], capabilities: { qwen: { reasoning: true, reasoning_efforts: ['low', 'medium', 'high'] } } }] });
  assert.deepEqual(m.models.map(x => x.effort.map(e => e.id).join(',')), ['none,minimal,low,medium,high,xhigh,max,ultra,persistent', 'none,minimal,low,medium,high,xhigh,max,ultra,persistent', 'none,low,medium,high']);
  assert.deepEqual(m.providers, [{ slug: 'openai-codex', name: 'ChatGPT or Codex', aliases: ['codex'] }, { slug: 'local', name: 'My server', aliases: ['custom:local'] }]);
  assert.ok(providerMatches(m.providers[1], 'custom:local') && providerMatches(m.providers[1], 'My server') && !providerMatches(m.providers[1], 'other'));
});

test('the session\'s own model, level and the level its route sends: Hermes\' session info, else its stored row', async () => {
  const rows = [{ id: 1, role: 'user', content: 'hi', active: 1 }, { id: 2, role: 'assistant', content: 'hello', active: 1 }];
  const link = { gen: 1, request: async () => ({}), rest: async (m, path) => /\/messages$/.test(path) ? { messages: rows } : { id: 's1', model: 'qwen', billing_provider: 'local' } };
  const chat = new LinkChat(link, { emit: () => {}, kind: 'hermes' });
  let h = await chat.history({ agentKey: 'default', sessionKey: 's1' });
  assert.deepEqual(h.session, { model: 'local:qwen', modelName: 'qwen', provider: 'local', effort: null, effortWire: null }, 'from the stored row');
  chat.bind('s1', 'live-1', 'default');
  chat.onEvent({ type: 'session.info', session_id: 'live-1', payload: { model: 'gpt-6.3-astra', provider: 'openai-codex', reasoning_effort: 'ultra', reasoning_effort_wire: 'max' } });
  h = await chat.history({ agentKey: 'default', sessionKey: 's1' });
  assert.deepEqual(h.session, { model: 'openai-codex:gpt-6.3-astra', modelName: 'gpt-6.3-astra', provider: 'openai-codex', effort: 'ultra', effortWire: 'max' });
  // (a new level not yet stamped by Hermes: the old wire level no longer applies)
  chat.onEvent({ type: 'session.info', session_id: 'live-1', payload: { reasoning_effort: 'high' } });
  assert.equal((await chat.history({ agentKey: 'default', sessionKey: 's1' })).session.effortWire, null);
  chat.onEvent({ type: 'session.info', session_id: 'live-1', payload: { reasoning_effort: 'none', reasoning_effort_wire: '' } });
  assert.equal((await chat.history({ agentKey: 'default', sessionKey: 's1' })).session.effort, 'none', 'thinking off');
  chat.close('switched off');
  assert.equal((await chat.history({ agentKey: 'default', sessionKey: 's1' })).session.model, 'local:qwen', 'forgotten when the connection closes');
});
