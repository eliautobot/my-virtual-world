// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A disposable, real OpenMausBot server; the only simulated service is its text model.
// Node 24+, OMB_CLI=/absolute/path/to/node_modules/openmausbot/cli.js (tested: 0.1.207).
// Run this file directly for a smoke test, or use await using lab = await startLab().
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}

const model = { instanceId: 'openaiCompat', model: 'fixture-chat' };

async function completion(req, res, reply) {
  const json = data => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
  if (req.url === '/v1/models') return json({ object: 'list', data: [
    { id: model.model, object: 'model', owned_by: 'fixture' },
    { id: 'fixture-other', object: 'model', owned_by: 'fixture' },
  ] });
  if (req.url !== '/v1/chat/completions') return res.writeHead(404).end();
  const parts = [];
  for await (const part of req) parts.push(part);
  const request = JSON.parse(Buffer.concat(parts));
  const shared = { id: randomUUID(), model: request.model, created: Math.floor(Date.now() / 1000) };
  const last = request.messages.findLast(m => m.role === 'user')?.content;
  const payload = typeof last === 'string' ? last : last?.find(m => m.type === 'text')?.text;
  const prompt = payload?.trim().split('\n').at(-1) || '';
  if (!request.stream) {
    // Initial connection check, setup cards and thread titles.
    const content = payload?.includes('JSON array of 5') ? '["Test one","Test two","Test three","Test four","Test five"]' : 'OK';
    return json({ ...shared, object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }] });
  }
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const write = (delta, finish_reason = null) => res.write('data: ' + JSON.stringify({
    ...shared, object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }],
  }) + '\n\n');
  write({ role: 'assistant' });
  const text = await reply(prompt, request);
  const mid = Math.ceil(text.length / 2);
  write({ content: text.slice(0, mid) });
  await wait(60);
  write({ content: text.slice(mid) });
  write({}, 'stop');
  res.end('data: [DONE]\n\n');
}

export async function startLab({ cli = process.env.OMB_CLI, reply = prompt => 'Fixture reply: ' + prompt } = {}) {
  assert(cli, 'Set OMB_CLI to the installed openmausbot/cli.js path');
  const home = await mkdtemp(join(tmpdir(), 'mausbot-lab-'));
  const mock = createServer((req, res) => completion(req, res, reply).catch(error => res.destroy(error)));
  let proc, closed = false;
  async function close() {
    if (closed) return;
    closed = true;
    if (proc && proc.exitCode === null && proc.signalCode === null) {
      const stopped = once(proc, 'exit');
      proc.kill();
      const stop = setTimeout(() => proc.kill('SIGKILL'), 5000);
      try { await stopped; } finally { clearTimeout(stop); }
    }
    mock.close();
    mock.closeAllConnections();
    await rm(home, { recursive: true, force: true, maxRetries: 3 });
  }
  try {
    const engine = 'http://127.0.0.1:' + await listen(mock) + '/v1';
    const temp = createServer();
    const port = await listen(temp);
    await new Promise(done => temp.close(done));
    const url = 'http://127.0.0.1:' + port;
    // No machine login, human home, provider variables, tunnels or fixed ports.
    proc = spawn(process.execPath, [resolve(cli), 'serve', '--port', String(port)], {
      cwd: home, env: {
        PATH: dirname(process.execPath) + ':/bin:/usr/bin', HOME: home, TMPDIR: home,
        OMB_WEBHOOK_PORT: '0', OMB_TELEMETRY: '0', OMB_DAILY_CHECKIN: '0',
        OMB_DISABLE_MODEL_MANIFEST_FETCH: '1', DO_NOT_TRACK: '1', CI: '1',
      }, stdio: 'ignore',
    });
    const listenFile = join(home, '.openmausbot', 'listen-url.json');
    let ready = false;
    for (let i = 0; !ready && i < 200 && proc.exitCode === null; i++) {
      await wait(100);
      const record = await readFile(listenFile, 'utf8').then(JSON.parse).catch(() => null);
      ready = record?.url === url;
    }
    assert(ready, 'Unable to start isolated OpenMausBot; verify OMB_CLI and Node 24+');
    async function api(path, body, method = body ? 'POST' : 'GET', token) {
      const headers = { 'content-type': 'application/json' };
      if (token) headers.authorization = 'Bearer ' + token;
      const result = await fetch(url + path, { method, body: JSON.stringify(body), headers, redirect: 'error', signal: AbortSignal.timeout(15000) });
      const data = await result.json();
      if (!result.ok) throw Object.assign(new Error(path + ': ' + result.status + ' ' + data.error), { status: result.status });
      return data;
    }
    const pairCode = async (clientOnly = false) => (await api('/api/auth/pairing', {
      label: 'Office fixture', ...(clientOnly ? { scopes: ['client'] } : {}),
    })).code;
    await api('/api/config', { openaiCompat: { url: engine, model: model.model, key: 'fixture-local' } }, 'PUT');
    const initial = (await api('/api/bots?messages=0')).bots;
    for (const bot of initial) {
      await api('/api/bots/' + bot.id, { modelSelection: model, requireAvailableModel: true }, 'PATCH');
    }
    for (let i = initial.length; i < 2; i++) {
      await api('/api/bots', { name: ['Lab One', 'Lab Two'][i], useDefaults: false, modelSelection: model });
    }
    const { bots } = await api('/api/bots?messages=0');
    assert(bots.length >= 2 && bots.every(b => b.modelSelection?.model === model.model), 'Expected two isolated fixture bots');
    return { url, bots, pairCode, api, close, [Symbol.asyncDispose]: close };
  } catch (error) {
    await close();
    throw error;
  }
}

if (import.meta.main) {
  await using lab = await startLab();
  const { api, bots } = lab;
  const code = await lab.pairCode();
  const { token } = await api('/api/auth/pair', { code, label: 'Office fixture' });
  assert((await api('/api/auth/session', undefined, 'GET', token)).scopes.includes('admin'));
  await assert.rejects(api('/api/auth/pair', { code, label: 'Code reuse' }), { status: 401 });
  const client = await api('/api/auth/pair', { code: await lab.pairCode(true), label: 'Chat fixture' });
  assert.deepEqual(client.session.scopes, ['client']);
  await api('/api/auth/logout', {}, 'POST', client.token);
  await assert.rejects(api('/api/bots?messages=0', undefined, 'GET', client.token), { status: 401 });
  for (const bot of bots) {
    const { threadId, id } = bot;
    const text = 'smoke-' + randomUUID();
    const { message } = await api('/api/bots/' + id + '/messages', { threadId, text }, 'POST', token);
    let reply;
    for (let i = 0; i < 60 && !reply; i++) {
      await wait(200);
      const { messages } = await api('/api/threads/' + threadId + '/messages', undefined, 'GET', token);
      reply = messages.find(m => m.requestMessageId === message.id && m.turnTerminal);
    }
    assert.equal(reply?.text, 'Fixture reply: ' + text);
  }
  console.log('MausBot paired; both bots replied on their own threads.');
}
