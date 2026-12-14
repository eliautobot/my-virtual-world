// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Isolated desktop + phone check. Real chat module, styles and local server;
// synthetic provider messages, no signed-in account or external connections.
// Run: node tools/chat-scrollback.mjs
import assert from 'node:assert/strict';
import { launch } from './lib/browser.cjs';
import { startServer } from './lib/testserver.mjs';

const server = await startServer({ population: 30, demo: true });
let browser;
try {
  browser = await launch();
  for (const kind of ['models', 'openclaw', 'hermes', 'agentapi']) {
    for (const phone of [false, true]) await check(kind, phone);
  }
} finally { await browser?.close(); await server.stop(); }

async function check(kind, phone) {
  const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 820 },
    isMobile: phone, hasTouch: phone, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  const errors = [], native = kind === 'openclaw' || kind === 'hermes';
  page.on('pageerror', e => errors.push(e.message));
  const draft = 'Please keep this draft.\n'.repeat(4);
  const sessions = [1, 2].map(id => ({ id, label: 'Session ' + id, key: 'k' + id, agentId: 1, updated: Date.now() }));
  const row = n => ({ ...(native ? { historyId: 'row' + n } : { id: n }),
    role: n % 2 ? 'user' : 'assistant', text: 'Line ' + n, ts: 10000 + n });
  const all = Array.from({ length: 867 }, (_, i) => row(i + 1));
  let count = 0, fail = true, hold = null;
  await page.route('**/*', async route => {
    const url = new URL(route.request().url()), path = url.pathname, q = url.searchParams;
    if (url.origin !== server.url) return route.abort();
    if (path === '/') {
      const index = await (await route.fetch()).text();
      const css = index.match(/<link rel="stylesheet"[^>]*>/g).join('');
      const imports = index.match(/<script type="importmap">[\s\S]*?<\/script>/)[0];
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">' + css + imports + '<div id="ui"><div class="chat-layer"></div></div>' });
    }
    if (!path.startsWith('/api/')) return route.continue();
    let json = {};
    if (path === '/api/chat/can') json = { ok: true, kind, caps: {} };
    if (path === '/api/chat/recent') json = { sessions, current: 1 };
    if (path === '/api/providers/history') {
      const before = q.get('before'), limit = Number(q.get('limit'));
      if (limit !== (before ? 160 : 500)) errors.push('unexpected page size');
      const rows = q.get('session') === '1' ? all : [row(9001)];
      const end = before ? Number(before) : rows.length, start = Math.max(end - limit, 0);
      json = { messages: rows.slice(start, end), start, before: start ? String(start) : null, historySource: native ? 'provider' : 'mirror' };
      if (before) {
        count++;
        if (fail) { fail = false; return route.fulfill({ status: 503, json: { error: 'retry' } }); }
        if (hold) { hold.seen(); await hold.wait; }
      }
    }
    return route.fulfill({ json });
  });
  await page.goto(server.url);
  await page.evaluate(async ({ kind, draft, native }) => {
    const { S } = await import('/js/core/state.js'), { auth } = await import('/js/core/auth.js');
    const { create } = await import('/js/ui/chat-window.js');
    S.agentList = [{ id: 1, name: 'Test', level: 'use', ...(native ? { provider: { kind, label: kind } } : {}) }];
    auth.me = { account: { id: 1, displayName: 'Guest' }, caps: { 'chat.use': true } };
    const mgr = { layer: () => document.querySelector('.chat-layer'), count: () => 1, holder: () => null,
      rects: () => [], changed() {}, front() {}, closed() {}, isFront: () => true, showing: () => 1, canOpen: () => true };
    window.chat = create({ toast() {} }, mgr, { id: 1, draft, mode: 'max' });
    await chat.show(1, { session: 1 });
    window.s = document.querySelector('.cw-scroll');
    window.line = n => [...document.querySelectorAll('.cw-msg[data-id]')].find(el => el.textContent.includes('Line ' + n));
    window.observe = data => chat.frame({ observed: true, agent: 1, session: 1, run: 'fixture', ...data });
  }, { kind, draft, native });
  const settle = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  const total = n => page.waitForFunction(n => document.querySelectorAll('.cw-msg[data-id]').length === n, n);
  const top = () => page.evaluate(() => { s.scrollTop = 85; });
  const gate = () => {
    const seen = Promise.withResolvers(), wait = Promise.withResolvers();
    hold = { seen: seen.resolve, wait: wait.promise };
    return { requested: () => Promise.race([seen.promise, new Promise((_, no) => setTimeout(() => no(Error('No older request')), 5000).unref())]),
      release() { hold = null; wait.resolve(); } };
  };
  await total(500); await settle();
  assert.ok(Math.abs(await page.evaluate(() => s.scrollHeight - s.scrollTop - s.clientHeight)) <= 1, 'starts at newest');
  await top();
  await page.waitForFunction(() => document.querySelector('.cw-older').textContent.includes('Retry'));
  const older = gate();
  await page.locator('.cw-older').click();
  await older.requested();
  await page.evaluate(() => {
    s.scrollTop = 40;
    s.dispatchEvent(new Event('scroll'));
    observe({ delta: { text: 'streaming' } });
  });
  await page.waitForFunction(() => document.querySelector('.cw-msg.live')?.textContent.includes('streaming'));
  const anchor = await page.evaluate(() => {
    window.live = document.querySelector('.cw-msg.live');
    return line(369).getBoundingClientRect().top;
  });
  assert.equal(count, 2, 'only retry while busy');
  older.release(); await total(660); await settle();
  assert.ok(await page.evaluate(() => live.isConnected && live.textContent.includes('streaming')));
  assert.ok(Math.abs(await page.evaluate(() => line(369).getBoundingClientRect().top) - anchor) <= 1, 'prepend anchor');
  const pending = gate();
  await top(); await pending.requested();
  const pos = await page.evaluate(() => line(209).getBoundingClientRect().top);
  all.push(row(868));
  await page.evaluate(() => observe({ event: { type: 'run.end', status: 'ok' } }));
  await total(661);
  pending.release(); await total(821); await settle();
  assert.ok(Math.abs(await page.evaluate(() => line(209).getBoundingClientRect().top) - pos) <= 1, 'refresh during prepend');
  await top(); await total(868); await settle();
  assert.equal(await page.locator('.cw-older').isVisible(), false);
  assert.equal(await page.locator('.cw-in').inputValue(), draft);
  const rows = await page.evaluate(() => [...document.querySelectorAll('.cw-msg[data-id]')].map(el => [el.dataset.id, Number(el.textContent.match(/Line (\d+)/)?.[1])]));
  assert.equal(new Set(rows.map(r => r[0])).size, 868);
  assert.deepEqual(rows.map(r => r[1]), all.map((_, i) => i + 1));
  await page.evaluate(() => chat.show(1, { session: 1 })); await total(500); await settle();
  const stale = gate(); await top(); await stale.requested();
  await page.evaluate(() => chat.show(1, { session: 2 })); await total(1);
  stale.release(); await page.waitForLoadState('networkidle'); await settle();
  assert.equal(await page.locator('.cw-msg').count(), 1);
  assert.ok(await page.evaluate(() => !!line(9001)));
  assert.deepEqual(errors, []);
  console.log(kind, phone ? 'phone' : 'desktop', 'OK: 868 ordered messages, retry, live prepend, refresh, draft, switched session');
  await ctx.close();
}
