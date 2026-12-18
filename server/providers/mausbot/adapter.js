// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import { BUILTIN_MANIFESTS } from '../manifest.js';
import { KIND, MausLink, probe } from './link.js';
import { LinkChat } from './chat.js';
import { valid, str } from './translate.js';
import { fail } from './http.js';
import { menuCall } from './menu.js';

const manifest = BUILTIN_MANIFESTS.find(m => m.id === KIND);
const defaults = Object.fromEntries(manifest.fields.filter(f => f.default !== undefined).map(f => [f.key, f.default]));
const links = new Map();
let host = { emit() {}, persist() {} };

function linkFor({ connectionId, config = {}, secrets = {}, allowPrivate = false }) {
  if (!connectionId) throw fail('bad_request', 'Which connection?');
  const id = String(connectionId);
  const settings = { connectionId: id, config: { ...defaults, ...config }, secrets, allowPrivate: allowPrivate === true };
  const old = links.get(id);
  if (old?.matches(settings)) return old;
  if (old) {
    links.delete(id);
    old.stop('The MausBot connection changed.');
  }
  const link = new MausLink({ ...settings, emit: e => host.emit(e), persist: (field, value) => host.persist(id, field, value) });
  link.chat = new LinkChat(link, { emit: e => host.emit(e), kind: KIND });
  links.set(id, link);
  link.start();
  return link;
}

async function close(id, forget) {
  const link = links.get(String(id));
  links.delete(String(id));
  return !!link && await link.stop('The MausBot connection was closed.', forget);
}

const adapter = {
  manifest,
  attach(h) { host = h; },
  async shutdown() { await Promise.all([...links.keys()].map(id => close(id, false))); },
  async connect(p) { return linkFor(p).status; },
  async disconnect(p) { await close(p.connectionId, false); return { ok: true }; },
  async forget(p) { return { unpaired: await close(p.connectionId, true) }; },
  async status(p) { return links.get(String(p.connectionId))?.status || { state: 'offline' }; },
  async test(p) {
    try {
      const link = await linkFor(p).ready();
      await link.request('GET', '/api/auth/session');
      return { ok: true, ...link.status };
    } catch (e) { return { ok: false, state: 'error', error: e.message, code: e.code, fix: e.fix }; }
  },
  async refresh(p) { return adapter.test(p); },
  async detect({ candidates = [] }) {
    const list = [...new Set(candidates)].slice(0, 8);
    const results = await Promise.all(list.map(url => probe(url)));
    return { found: list.filter((_, i) => results[i]) };
  },
  async agents(p) {
    const link = await linkFor(p).ready();
    const result = await link.request('GET', '/api/bots?messages=0');
    // Never retire desks on a bad response. Names are not identifiers: two bots can share one.
    if (!Array.isArray(result?.bots) || !result.bots.every(b => valid(b?.id)) ||
        new Set(result.bots.map(b => b.id)).size !== result.bots.length)
      throw fail('incompatible', 'MausBot returned an invalid bot list.');
    link.remember(result.bots);
    const bots = result.bots.filter(b => !b.hidden);
    return { defaultId: bots.find(b => b.chiefOfStaff)?.id || bots[0]?.id || null,
      agents: bots.map(b => ({ id: b.id, name: str(b.name) || b.id, role: str(b.title) || 'MausBot agent',
        emoji: str(b.emoji) })) };
  },
  async discover(p) {
    const { agents } = await adapter.agents(p);
    return { ok: true, agents: agents.map(a => ({ nativeId: a.id, name: a.name })) };
  },
  async menu(p) { return menuCall(await linkFor(p).ready(), p.method, p.params); },
};

for (const op of ['run', 'stop', 'approve', 'answer', 'history', 'models', 'sessions', 'patchSession', 'deleteSession', 'archive', 'watch', 'unwatch', 'media']) {
  adapter[op] = async p => (await linkFor(p).ready()).chat[op](p);
}
export default adapter;
