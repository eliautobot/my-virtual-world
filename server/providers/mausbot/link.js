// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// One outbound device session per connection, never one per bot. The first authenticated stream hello is
// the readiness boundary. After a drop, resume numbered events and resync the fleet; never replay a send.
import { createHash } from 'node:crypto';
import { endpoint, events, fail, request, wireError } from './http.js';

export const KIND = 'mausbot';
const digest = s => createHash('sha256').update(String(s)).digest('hex');
const isToken = s => typeof s === 'string' && /^omb_sess_[A-Za-z0-9_-]{10,2000}$/.test(s);
const retryable = e => ['timeout', 'unreachable', 'unavailable', 'rate_limit'].includes(e.code);
const offline = () => fail('not_connected', 'MausBot is not connected.');
const identity = b => JSON.stringify([b.name, b.title, !!b.hidden]);

export async function probe(url, allowPrivate = true) {
  try { return (await request(endpoint(url, allowPrivate), null, 'GET', '/api/health', null, { timeoutMs: 2400 }))?.app === 'openmausbot'; }
  catch { return false; }
}

export class MausLink {
  constructor({ connectionId, config, allowPrivate, secrets, emit, persist }) {
    this.connectionId = this.id = String(connectionId);
    this.emit = emit;
    this.persist = persist;
    this.config = config;
    this.full = config.access === 'full';
    this.admin = false;
    this.allowPrivate = allowPrivate;
    this.base = endpoint(config.url, allowPrivate);
    this.stopper = new AbortController();
    this.status = { state: 'offline' };
    this.roster = new Map();
    this.attempts = 0;
    this.code = secrets.pairCode?.trim();
    this.codeHash = this.code ? digest(this.code) : null;
    this.token = null;
    try {
      const data = JSON.parse(secrets.deviceToken);
      if (data.origin === this.base.origin && isToken(data.token)) this.token = data.token;
    } catch { /* first sign-in or a damaged saved credential */ }
  }

  get connected() { return this.status.state === 'connected' && !this.stopper.signal.aborted; }
  matches({ config, allowPrivate, secrets }) {
    if (this.config.url !== config.url || this.full !== (config.access === 'full') || this.allowPrivate !== allowPrivate) return false;
    // The handoff passes over IPC. Concurrent calls can still carry the code until the device token is sealed.
    if (secrets.pairCode) return this.codeHash === digest(secrets.pairCode.trim());
    return this.token ? this.savedSession() === secrets.deviceToken : !secrets.deviceToken && !this.codeHash;
  }
  savedSession() { return JSON.stringify({ origin: this.base.origin, token: this.token }); }
  notify(status) {
    if (this.stopper.signal.aborted) return;
    this.status = status;
    this.emit({ type: 'provider.status', kind: KIND, connectionId: this.id, ...status });
  }
  async ready() {
    if (!this.connected) await this.opening;
    if (!this.connected) throw fail(this.status.code || 'not_connected', this.status.detail || 'MausBot is not connected.', { fix: this.status.fix });
    return this;
  }
  request(method, path, body, options = {}) {
    if (!this.connected) throw offline();
    return this.call(method, path, body, options);
  }
  bytes(path) { return this.request('GET', path, undefined, { bytes: true, timeoutMs: 80000 }); }
  call(method, path, body, options = {}) {
    const signal = options.signal ? AbortSignal.any([this.stopper.signal, options.signal]) : this.stopper.signal;
    return request(this.base, this.token, method, path, body, { ...options, signal });
  }

  async pair() {
    const code = this.code.replace(/[\s-]/g, '');
    if (!/^[a-z0-9]{12}$/i.test(code)) throw fail('pairing_failed', 'Enter the 12-character pairing code from MausBot → Settings → Devices.');
    // Identify the server without credentials first. Never silently fall back to loopback trust.
    const health = await request(this.base, null, 'GET', '/api/health', undefined, { timeoutMs: 8000, signal: this.stopper.signal });
    if (health?.app !== 'openmausbot') throw fail('incompatible', 'This address did not identify itself as a MausBot server.');
    const result = await request(this.base, null, 'POST', '/api/auth/pair', { code, label: 'My Virtual World' },
      { timeoutMs: 10000, signal: this.stopper.signal });
    if (!isToken(result?.token)) throw fail('incompatible', 'MausBot did not issue a device session.');
    if (this.stopper.signal.aborted) return;
    const previous = this.token;
    this.token = result.token;
    this.code = null;
    this.persist('deviceToken', this.savedSession());
    this.persist('pairCode', null);
    if (previous && previous !== this.token) request(this.base, previous, 'POST', '/api/auth/logout', {}, { timeoutMs: 4000 }).catch(() => {});
  }
  start() {
    this.notify({ state: 'connecting', detail: this.code ? 'Pairing with MausBot…' : 'Connecting to MausBot…' });
    this.opening = this.open();
  }
  async open() {
    try {
      if (this.code) await this.pair();
      if (!this.token) throw fail('pair_again', 'Edit this connection and enter a fresh MausBot pairing code.');
      const session = await this.call('GET', '/api/auth/session');
      if (session?.kind !== 'session' || !Array.isArray(session.scopes)) throw fail('pair_again', 'Pair this world as a MausBot device.');
      this.admin = this.full && session.scopes.includes('admin');
      this.info = await this.call('GET', '/api/health');
      if (this.info?.app !== 'openmausbot') throw fail('incompatible', 'This address is not a MausBot server.');
      const feed = await this.call('GET', '/api/events?screens=off', null, { stream: true, cursor: this.cursor });
      this.feed = feed;
      const stream = events(feed);
      const deadline = setTimeout(() => feed.destroy(), 10000);
      let hello;
      try { hello = (await stream.next()).value?.event; } finally { clearTimeout(deadline); }
      if (hello?.kind !== 'hello') throw fail('incompatible', 'MausBot did not open a compatible event stream.');
      if (this.stopper.signal.aborted) return;
      this.started = Date.now();
      const detail = this.admin ? 'Paired · chat and management' : this.full ? 'Paired · chat only (limited by the MausBot device)' : 'Paired · chat only';
      this.notify({ state: 'connected', detail, ...(this.full && !this.admin ? { code: 'scope_limited' } : {}), version: String(this.info.version || '').slice(0, 48) });
      // hello.cursor is the server's current head, not necessarily the last replay we consumed.
      if (!hello.resumed) this.cursor = /^[\w:.-]{1,180}$/.test(hello.cursor || '') ? hello.cursor : null;
      this.consume(stream);
      Promise.resolve(this.chat.onReady()).catch(() => {});
    } catch (e) { this.down(e); }
  }
  async consume(stream) {
    try {
      for await (const { id, event } of stream) {
        if (!this.connected) return;
        if (id) this.cursor = id;
        if (event.kind === 'bot.deleted' || (event.kind === 'bot' && event.bot?.id && event.bot.name &&
            this.roster.get(event.bot.id) !== identity(event.bot))) this.resync();
        await this.chat.onEvent(event);
      }
      this.down(fail('unreachable', 'The MausBot event stream closed.'));
    } catch (e) { this.down(wireError(e)); }
  }
  resync() {
    if (this.refreshTimer) return;
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      if (this.connected) this.notify(this.status); // provider.status connected triggers the standard agent sync
    }, 300);
  }
  remember(bots) { this.roster = new Map(bots.map(b => [b.id, identity(b)])); }

  down(error) {
    if (this.stopper.signal.aborted || this.retry) return;
    this.feed?.destroy();
    const wasUp = this.connected;
    if (wasUp && Date.now() - this.started > 30000) this.attempts = 0;
    const e = wireError(error);
    // Never retry a rejected or ambiguous single-use pairing request in a loop.
    const again = !this.code && retryable(e);
    this.notify({ state: again ? 'offline' : 'error', code: e.code, detail: e.message,
      fix: again ? 'Reconnecting automatically…' : e.fix || (this.code ? 'Check the address and pair again with a fresh code.' : undefined) });
    if (wasUp) this.chat.onDown();
    if (!again) return;
    const delay = e.code === 'rate_limit' ? 60000 : Math.min(30000, 500 * 2 ** Math.min(this.attempts++, 6)) * (1 + Math.random() / 4);
    this.retry = setTimeout(() => { this.retry = null; this.start(); }, delay);
  }

  async stop(reason, forget = false) {
    this.stopper.abort();
    clearTimeout(this.retry);
    clearTimeout(this.refreshTimer);
    this.feed?.destroy();
    this.chat?.close(reason);
    if (forget && this.token) {
      try { return (await request(this.base, this.token, 'POST', '/api/auth/logout', {}, { timeoutMs: 5000 }))?.ok === true; }
      catch { /* already revoked or unavailable; the UI tells the owner how to revoke it */ }
    }
    return false;
  }
}
