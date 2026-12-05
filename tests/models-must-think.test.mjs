// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A model that can't be asked not to think (server/providers/models.js MUST_THINK; 2026-12-04: OpenRouter answered
// "Reasoning is mandatory for this endpoint and cannot be disabled" for some models, and every call with thinking off
// failed as "check the model name"): such a call is asked again at the least effort, with room for its thinking on top of
// the answer's, and the model is remembered — its next calls, streamed too, ask that way at once. Other models are
// still asked not to think.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import models, { BASE, THINK_TOKENS } from '../server/providers/models.js';

let fake, was;
const seen = [];
before(async () => {
  fake = http.createServer((req, res) => {
    let b = ''; req.on('data', d => { b += d; });
    req.on('end', () => {
      const j = JSON.parse(b || '{}'); seen.push(j);
      res.setHeader('content-type', 'application/json');
      if (/^acme\/thinker/.test(j.model) && j.reasoning?.enabled === false) { res.statusCode = 400; res.end(JSON.stringify({ error: { message: 'Reasoning is mandatory for this endpoint and cannot be disabled.', code: 400 } })); return; }
      if (j.stream) { res.setHeader('content-type', 'text/event-stream'); res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: 'READY' } }] })}\n\ndata: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`); return; }
      res.end(JSON.stringify({ model: j.model, choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'READY' } }], usage: { prompt_tokens: 5, completion_tokens: 1 } }));
    });
  }).listen(0, '127.0.0.1');
  await new Promise(r => fake.on('listening', r));
  was = BASE.openrouter; BASE.openrouter = `http://127.0.0.1:${fake.address().port}/v1`;
});
after(() => { BASE.openrouter = was; fake?.close(); });

const ask = (model, o = {}) => models.complete({ config: { provider: 'openrouter', model, thinking: 'off' }, secrets: { apiKey: 'k' }, system: 'Be brief.', user: 'Ready?', maxTokens: 64, ...o });

test('a model that must think is asked again at the least effort, then remembered', async () => {
  seen.length = 0;
  assert.equal((await ask('acme/thinker')).text, 'READY', 'its answer, after all');
  assert.equal(seen.length, 2, 'asked twice: without thinking, refused; then at the least effort');
  assert.deepEqual(seen[0].reasoning, { enabled: false });
  assert.deepEqual(seen[1].reasoning, { effort: 'low' });
  assert.equal(seen[1].max_tokens, 64 + THINK_TOKENS.low, 'room for its thinking on top of its answer');
  seen.length = 0;
  assert.equal((await ask('acme/thinker')).text, 'READY');
  assert.equal(seen.length, 1, 'remembered: asked at the least effort at once');
  assert.deepEqual(seen[0].reasoning, { effort: 'low' });
  seen.length = 0;
  assert.equal((await ask('acme/thinker', { stream: true, streamId: 's1' })).text, 'READY', 'streamed too');
  assert.deepEqual(seen.map(j => j.reasoning), [{ effort: 'low' }]);
});

test('streamed the first time: the same', async () => {
  seen.length = 0;
  assert.equal((await ask('acme/thinker2', { stream: true, streamId: 's2' })).text, 'READY');
  assert.deepEqual(seen.map(j => j.reasoning), [{ enabled: false }, { effort: 'low' }]);
});

test('another model is still asked not to think', async () => {
  seen.length = 0;
  assert.equal((await ask('acme/quick')).text, 'READY');
  assert.deepEqual(seen.map(j => j.reasoning), [{ enabled: false }]);
});
