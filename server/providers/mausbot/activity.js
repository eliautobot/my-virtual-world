// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import { busy, list, str, valid } from './translate.js';

// Only direct tasks belong to a bot's chats. Never infer a bot's task from group/channel traffic.
// SSE can carry a whole bot or just the changed task (tasksPartial); snapshot on connection/reconnect.
export class LinkActivity {
  constructor(link, { emit, kind }) {
    this.link = link; this.emit = emit; this.kind = kind;
    this.active = new Map();
  }
  onReady() {
    const changed = this.changed = new Set();
    this.link.request('GET', '/api/bots?messages=0').then(fleet => {
      if (changed !== this.changed) return;
      for (const b of list(fleet?.bots)) if (b && !changed.has(b.id)) this.update(b);
    }).catch(() => {}).finally(() => { if (changed === this.changed) this.changed = null; });
  }
  onDown() {
    this.changed = null;
    for (const id of this.active.keys()) this.update({ id, tasks: [] });
  }
  onEvent(e) {
    const bot = e.kind === 'bot.deleted' ? { id: e.botId, tasks: [] } : e.bot;
    if (!valid(bot?.id)) return;
    this.changed?.add(bot.id);
    this.update(bot, e.tasksPartial);
  }
  update(bot, partial = false) {
    if (!valid(bot.id)) return;
    const old = this.active.get(bot.id);
    const next = new Map(partial ? old : []);
    for (const t of list(bot.tasks)) {
      if (!valid(t?.threadId)) continue;
      if (!bot.hidden && busy(t)) next.set(t.threadId, { title: str(t.title), waiting: t.activity === 'waiting-on-you' });
      else next.delete(t.threadId);
    }
    if (next.size === (old?.size || 0) && [...next].every(([k, t]) => old?.get(k)?.waiting === t.waiting && old.get(k).title === t.title)) return;
    if (next.size) this.active.set(bot.id, next); else this.active.delete(bot.id);
    this.emit({ type: 'agent.activity', kind: this.kind, connectionId: this.link.connectionId, agentKey: bot.id,
      active: next.size > 0, sessions: next.size, keys: [...next.keys()], waiting: [...next.keys()].filter(k => next.get(k).waiting),
      task: next.values().next().value?.title || '' });
  }
}
