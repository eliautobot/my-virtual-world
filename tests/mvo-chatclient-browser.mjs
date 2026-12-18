// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Run: node tests/mvo-chatclient-browser.mjs
// Real MVW window on desktop/phone, disposable static server. Intercept every API
// request. No auth, model, device, account, production data or real gateway.
import assert from 'node:assert/strict';
import { BUILTIN_MANIFESTS, connectionCaps } from '../server/providers/manifest.js';
import { launch } from '../tools/lib/browser.cjs';
import { startServer } from '../tools/lib/testserver.mjs';

const server = await startServer({ population: 30, demo: true });
let browser;
try {
  browser = await launch();
  for (const phone of [false, true]) await check(phone);
} finally { await browser?.close(); await server.stop(); }

async function check(phone) {
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1350, height: 820 },
    isMobile: phone, hasTouch: phone, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [], calls = [];
  let observed = false, kind = 'openclaw', full = true, approval = false, model = null, enhanced = false;
  const caps = () => connectionCaps({ kind, config: { access: full ? 'full' : 'chat', enhanced: enhanced ? 'on' : 'off' } },
    BUILTIN_MANIFESTS.find(m => m.id === kind));
  const get = path => calls.filter(x => x.path === '/api/' + path);
  const last = path => get(path).at(-1)?.body;
  const files = { size: 0, offsets: [], retry: true };
  const primary = { id: 1, key: 'primary', agentId: 1, label: 'Unrelated chat', updated: Date.now() };
  const exact = { id: 9, key: '789', agentId: 1, label: 'Chosen by key', nativeId: 'thread', revision: 'R1', updated: Date.now() };
  const fork = { id: 26, key: 'next', agentId: 1, label: 'Fresh conversation', updated: Date.now() };
  page.on('pageerror', err => { console.error(err.message); errors.push(err.message); });
  await page.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname, q = url.searchParams;
    if (url.origin !== server.url) return route.abort();
    if (path === '/') {
      const index = await (await route.fetch()).text();
      const links = index.match(/<link rel="stylesheet"[^>]*>/g).join('');
      const imports = index.match(/<script type="importmap">[\s\S]*?<\/script>/)[0];
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">' + links + imports + '<div id="ui"><div class="chat-layer"></div></div>' });
    }
    if (!path.startsWith('/api/')) return route.continue();
    const write = req.method() === 'POST';
    const body = write && req.headers()['content-type'] === 'application/json' ? req.postDataJSON() : {};
    if (write && req.headers()['x-csrf-token'] !== 'fixture') errors.push('Missing anti-forgery header on ' + path);
    calls.push({ path, body, q });
    const oc = kind === 'openclaw';
    let json = {}, status = 200;
    switch (path) {
      case '/api/chat/can':
        json = { ok: true, manage: full, kind, caps: caps() };
        break;
      case '/api/chat/recent': json = { sessions: [primary], current: 1, ocAccess: { manage: full, full } }; break;
      case '/api/chat-sessions/create': json = { session: { ...fork, key: '@new' } }; break;
      case '/api/chat-sessions/open':
        json = { session: body.key === '789' ? exact : body.key === 'next' || body.session === 26 ? fork : primary }; break;
      case '/api/providers/history': {
        const sid = q.get('session');
        json = { session: { model }, historySource: 'provider', messages: [{ source: 'provider', role: 'user', historyId: 'h' + sid, text: 'Prompt ' + sid,
          forkPoint: { entryId: 'user-note', sessionId: 'thread' } }, { role: 'assistant', historyId: 'a' + sid, text: 'Answer ' + sid }] };
        if (oc && sid === '9') json.openclaw = { activeRunId: observed ? 'active-turn' : null, nativeSessionId: 'thread', inputCan: { steer: full, dismiss: full, stop: full },
          inputs: [{ text: 'Queue 1', runId: 'remote-turn', steerNow: 'available' }, { text: 'Queue 2', state: 'cancelled', id: 'dismiss-me' }] };
        break;
      }
      case '/api/providers/models': json = { default: 'm1', models: [{ id: 'm1', effort: [] }, { id: 'm2', effort: [{ id: 'high' }] }] }; break;
      case '/api/chat-sessions/prefs': model = body.model; json = { session: { ...exact, model } }; break;
      case '/api/providers/branch': json = { session: fork, editorText: 'For editing only' }; break;
      case '/api/providers/openclaw/input': json = { dismissed: true, status: 'interrupted' }; break;
      case '/api/providers/openclaw/projects': json = { projects: [{ id: 'prj', displayName: 'My Project', source: 'registered' }], intent: 'observed' }; break;
      case '/api/providers/openclaw/projects/chat': json = { projectId: 'prj', sessionKey: 'next' }; break;
      case '/api/chat/attachments/start': files.size = body.size; json = { uploadId: 'id/1', offset: 0 }; break;
      case '/api/chat/attachments/chunk': {
        const offset = Number(q.get('offset'));
        files.offsets.push(offset);
        if (q.get('uploadId') !== 'id/1') errors.push('missing uploadId');
        if (files.retry) { status = 503; files.retry = false; break; }
        const b = req.postDataBuffer();
        if (b.some(x => x !== 35)) errors.push('wrong bytes');
        json = { offset: offset + b.length }; break;
      }
      case '/api/chat/attachments/finish': json = { attachment: { size: files.size, id: 17, mime: 'application/octet-stream' } }; break;
      case '/api/chat/attachments': json = { attachment: { size: -1, id: 18, mime: 'application/octet-stream' } }; break;
      case '/api/providers/runs':
        json = { runId: 'r', fileDelivery: { native: body.attachments?.length || 0, shared: 0 } }; break;
      case '/api/providers/approvals': json = { ok: approval }; break;
      case '/api/providers/watch': json = { ok: true }; break;
    }
    return route.fulfill({ json, status });
  });
  await page.goto(server.url);
  await page.evaluate(async () => {
    const { S } = await import('/js/core/state.js'), { auth } = await import('/js/core/auth.js');
    const { create } = await import('/js/ui/chat-window.js');
    auth.me = { account: { id: 1, displayName: 'Fixture' }, csrf: 'fixture', caps: { 'chat.use': true } };
    const mgr = { layer: () => document.querySelector('.chat-layer'), count: () => 1, holder: () => null,
      rects: () => [], changed() {}, front() {}, closed() {}, isFront: () => true, showing: () => 1, canOpen: () => true };
    window.warnings = [];
    window.setup = async (kind, key) => {
      window.chat?.close();
      S.agentList = [{ id: 1, name: 'Fixture', level: 'use', provider: { kind, label: kind } }];
      window.chat = create({ toast: message => warnings.push(message), sure: async () => true }, mgr, { id: 1, mode: 'max' });
      await chat.show(1, { session: { nativeKey: key } });
    };
    window.frame = fields => chat.frame({ agent: 1, session: 9, run: 'r', ...fields });
  });
  const open = async (key = '789') => {
    model = null;
    await page.evaluate(([kind, key]) => setup(kind, key), [kind, key]);
  };
  const wait = str => page.waitForFunction(str => document.body.innerText.includes(str), str);
  const action = async (sel, path) => {
    const reply = page.waitForResponse(r => new URL(r.url()).pathname === '/api/' + path);
    await page.locator(sel).click();
    await reply;
  };
  const file = (name, size) => page.locator('.cw-file').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.alloc(size, 35) });
  const type = text => page.fill('.cw-in', text);
  const frame = data => page.evaluate(data => frame(data), data);
  await open('wrong-key');
  assert.equal(await page.evaluate(() => chat.sessionId()), null);
  assert.match(await page.textContent('.cw-blocked'), /exact chat/);
  assert.equal(await page.locator('.cw-msg.user').count(), 0);
  full = false;
  await open();
  assert.equal(await page.locator('[data-a="oc-fork"], [data-oc="steerNow"]').count(), 0);
  full = true;
  await open();
  await action('[data-oc="steerNow"]', 'providers/openclaw/input');
  assert.equal(last('providers/openclaw/input').runId, 'remote-turn');
  await action('[data-oc="dismissInput"]', 'providers/openclaw/input');
  assert.equal(last('providers/openclaw/input').id, 'dismiss-me');
  await page.click('[data-a="oc-fork"]');
  await page.waitForFunction(() => document.querySelector('.cw-in').value === 'For editing only');
  assert.equal(last('providers/branch').observed.nativeId, 'thread');
  assert.equal(last('providers/branch').entryId, 'user-note');
  assert.equal(get('providers/runs').length, 0);
  await open();
  if (phone) await page.click('.cw-burger');
  await page.click('.cw-nav[data-view="projects"]');
  await page.selectOption('.cw-native-projects select', 'prj');
  await action('[data-a="oc-proj-chat"]', 'providers/openclaw/projects/chat');
  await page.waitForFunction(() => chat.sessionId() === 26);
  assert.equal(last('providers/openclaw/projects/chat').intent, 'observed');
  await open();
  await type('do not send alone');
  await file('bad.any', 12);
  await page.waitForSelector('.cw-file-alert');
  assert(await page.isDisabled('.cw-send'));
  await open();
  await frame({ observed: true, run: 'native', event: { type: 'approval.requested', approvalId: 'foreign', options: ['deny'] } });
  await wait('Review this request in OpenClaw Approvals.');
  assert.equal(await page.locator('[data-dec]').count(), 0);
  observed = true;
  await action('[data-oc="refresh"]', 'providers/history');
  page.once('dialog', d => d.accept());
  await action('[data-oc="stopObserved"]', 'providers/openclaw/input');
  assert.deepEqual(last('providers/openclaw/input'), { agent: 1, session: 9, action: 'stopObserved', nativeSessionId: 'thread', runId: 'active-turn' });
  observed = false;
  await open();
  await file('example.zip', 4 * 1024 * 1024 + 23);
  await wait('In MVW');
  assert.deepEqual(files.offsets, [0, 0, 4194304]);
  assert.equal(await page.locator('.cw-file-receipt').count(), 0);
  await action('.cw-send', 'providers/runs');
  await wait('Provider accepted: 1 native attachment');
  assert.deepEqual(last('providers/runs').attachments, [17]);
  await frame({ event: { type: 'approval.requested', approvalId: 'A', options: ['allow-once', 'deny'] } });
  await action('[data-dec="deny"]', 'providers/approvals');
  await page.waitForFunction(() => warnings.some(w => w.includes('not confirm')));
  assert.equal(await page.locator('.cw-appr.approved, .cw-appr.declined').count(), 0);
  approval = true;
  await action('[data-dec="deny"]', 'providers/approvals');
  await wait('Denied.');
  assert.deepEqual(last('providers/approvals'), { run: 'r', approval: 'A', decision: 'deny' });
  const combinations = ['openclaw', 'nanobot', 'agent-zero', 'letta', 'paperclip', 'mausbot'].map(k => [k, true, false]);
  combinations.push(['agent-zero', true, true], ['letta', false, false], ['nanobot', false, false], ['paperclip', false, false]);
  for ([kind, full, enhanced] of combinations) {
    await open();
    assert.equal(last('chat-sessions/open').key, '789');
    await wait('Answer 9');
    if (kind === 'paperclip') {
      await page.keyboard.press('Control+Shift+O');
      assert.equal(await page.evaluate(() => chat.sessionId()), 9);
      assert.equal(await page.isVisible('.cw-new'), false);
    }
    if (caps().models) {
      await page.waitForFunction(() => document.querySelector('.cw-model').textContent.includes('m1'));
      if (kind === 'openclaw') assert(!(await page.isVisible('.cw-effort')));
      await page.click('.cw-model');
      await action('[data-model="m2"]', 'chat-sessions/prefs');
      if (kind === 'openclaw') await page.waitForSelector('.cw-effort');
      assert.equal(last('chat-sessions/prefs').session, 9);
      assert.equal(last('chat-sessions/prefs').model, 'm2');
      assert.equal(get('providers/models').at(-1).q.get('session'), ['openclaw','agent-zero'].includes(kind) ? '9' : null);
    } else assert.equal(await page.isVisible('.cw-model'), false);
    await type('Question: ' + kind);
    await action('.cw-send', 'providers/runs');
    assert.equal(last('providers/runs').session, 9);
    await frame({ delta: { text: 'Initial text' } });
    await wait('Initial text');
    await frame({ delta: { text: 'Corrected', replace: true } });
    await wait('Corrected');
    if (kind === 'paperclip') await wait('awaiting board confirmation');
    const before = get('providers/interrupt').length;
    if (kind === 'letta' && caps().stop) {
      await page.click('.cw-send.stop');
      await page.click('.confirm [data-v="0"]');
      assert.equal(get('providers/interrupt').length, before);
      await page.click('.cw-send.stop');
      await action('.confirm [data-v="1"]', 'providers/interrupt');
      assert.deepEqual(last('providers/interrupt'), { run: 'r', confirmConversation: true });
    } else if (!caps().stop) {
      assert.equal(await page.locator('.cw-send.stop').count(), 0);
      assert.equal(get('providers/interrupt').length, before);
    } else {
      await action('.cw-send.stop', 'providers/interrupt');
      assert.deepEqual(last('providers/interrupt'), { run: 'r' });
    }
    assert.deepEqual(errors, []);
    console.log(kind, enhanced ? 'enhanced' : full ? 'management' : 'chat-only', phone ? 'phone' : 'desktop', 'OK');
  }
  kind = 'openclaw'; full = true;
  await open();
  if (phone) await page.click('.cw-burger');
  await page.click('.cw-new');
  await page.waitForFunction(() => chat.sessionId() === null);
  await type('Start a new local chat');
  await action('.cw-send', 'providers/runs');
  assert.equal(last('providers/runs').session, 26);
  assert.equal(get('chat-sessions/create').length, 1);
  assert.deepEqual(errors, []);
  await context.close();
}
