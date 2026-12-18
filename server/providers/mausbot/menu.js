// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// MausBot's own workspace. Keep both requests and responses allowlisted: the fleet and instances
// APIs also include conversations, local paths and configuration that a menu doesn't need.
import { createHash } from 'node:crypto';
import { valid as validId, str as text, list, catalog, busy } from './translate.js';

const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
const bad = message => fail('bad_request', message);
const id = v => validId(v) ? v : bad('Invalid MausBot ID');
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const stamp = row => ({ ...row, revision: hash(row) });
const current = (rows, p) => {
  const key = id(p.id);
  const row = rows.find(x => x.id === key);
  if (!row) fail('not_found', 'This item no longer exists or is not available to this device.');
  if (row.revision !== p.revision) fail('conflict', 'This changed in MausBot. Refresh and review it before saving.');
  return row;
};
function field(v, label, max, required = true) {
  if (typeof v !== 'string' || v.length > max || (required && !v.trim()) || v.includes('\0')) bad('Check the ' + label + '.');
  return required ? v.trim() : v;
}
function patchFor(p, columns, required) {
  const patch = {};
  for (const [k, v] of Object.entries(p.changes || {})) {
    if (!Object.hasOwn(columns, k)) bad('That setting is managed in MausBot.');
    patch[k] = columns[k](v);
  }
  if (!Object.keys(patch).length || required.some(k => !Object.hasOwn(patch, k))) bad('Missing required settings.');
  return patch;
}
function receipt(result, type, expected) {
  const key = result?.[type]?.id;
  if (!validId(key) || (expected && expected !== key)) fail('unavailable', 'MausBot did not confirm that change. Refresh before trying again.');
  return type === 'bot' ? { agentId: key } : { id: key };
}
const access = l => ({ writable: !!l.admin && !!l.full, full: !!l.full });
const fleet = l => l.request('GET', '/api/bots?messages=0');
function botsOf(f) {
  if (!Array.isArray(f?.bots)) fail('unavailable', 'MausBot did not return its bots.');
  return f.bots.filter(b => validId(b?.id) && !b.hidden).map(b => ({
    ...stamp({ id: b.id, name: text(b.name), title: text(b.title), description: text(b.description),
      instanceId: text(b.modelSelection?.instanceId), model: text(b.modelSelection?.model) }),
    busy: busy(b), waiting: !!b.waitingForTeammates, chief: !!b.chiefOfStaff,
  }));
}
function responder(v) {
  if (v?.kind === 'member') return { kind: 'member', botId: id(v.botId) };
  if (v?.kind === 'auto') return v.fallbackBotId == null ? { kind: 'auto' } : { kind: 'auto', fallbackBotId: id(v.fallbackBotId) };
  if (v?.kind === 'mentions' || v?.kind === 'everyone') return { kind: v.kind };
  bad('Choose who replies in the channel.');
}
function channelsOf(f) {
  return list(f.groups).filter(g => validId(g?.id) && !g.dm).map(g => ({
    ...stamp({ id: g.id, name: text(g.name), bulletin: text(g.bulletin), memberIds: list(g.memberIds).filter(validId),
      defaultResponder: responder(g.defaultResponder) }), working: !!g.working,
  }));
}
async function instances(l) {
  const r = await l.request('GET', '/api/instances');
  // Match the chat picker: only available, selectable models from the paired host.
  const groups = new Map();
  for (const x of list(r?.instances)) {
    if (text(x?.instanceId)) groups.set(x.instanceId, {
      id: x.instanceId, name: text(x.displayName) || x.instanceId, state: text(x.snapshot?.state), models: [],
    });
  }
  for (const { selection } of catalog(r?.instances).values()) {
    if (text(selection.model)) groups.get(selection.instanceId)?.models.push(selection.model);
  }
  return [...groups.values()];
}
async function saveBot(l, p, edit) {
  const old = edit ? current(botsOf(await fleet(l)), p) : null;
  const body = patchFor(p, {
    name: v => field(v, 'name', 100), title: v => field(v, 'title', 200, false),
    description: v => field(v, 'description', 4000, false),
    modelSelection: v => ({ instanceId: field(v?.instanceId, 'engine', 256), model: field(v?.model, 'model', 512) }),
  }, edit ? [] : ['name']);
  if (body.modelSelection) {
    if (old?.busy) fail('conflict', 'Wait for this bot to finish before changing its model.');
    const { instanceId, model } = body.modelSelection;
    if (!(await instances(l)).some(x => x.id === instanceId && x.state === 'available' && x.models.includes(model))) bad('This model is not available. Refresh the list.');
    body.requireAvailableModel = true;
  }
  return receipt(await l.request(edit ? 'PATCH' : 'POST', edit ? '/api/bots/' + old.id : '/api/bots', body), 'bot', old?.id);
}
async function saveChannel(l, p, edit) {
  const f = await fleet(l), old = edit ? current(channelsOf(f), p) : null;
  const allowed = new Set(botsOf(f).map(b => b.id));
  const body = patchFor(p, {
    name: v => field(v, 'channel name', 100), bulletin: v => field(v, 'bulletin', 12000, false),
    memberIds: v => {
      if (!list(v).length || !v.every(k => allowed.has(k)) || new Set(v).size !== v.length) bad('Choose one or more different bots.');
      return v;
    }, defaultResponder: responder,
  }, edit ? [] : ['name', 'memberIds', 'defaultResponder']);
  const replies = body.defaultResponder || old.defaultResponder;
  const lead = replies.botId || replies.fallbackBotId;
  if (lead && !(body.memberIds || old.memberIds).includes(lead)) bad('The responder must belong to the channel.');
  if (edit) return receipt(await l.request('PATCH', '/api/groups/' + old.id, body), 'group', old.id);
  const { name, memberIds, bulletin = '', defaultResponder } = body;
  return receipt(await l.request('POST', '/api/groups', { name, memberIds, setup: { bulletin, defaultResponder } }), 'group');
}

function scheduleOf(s) {
  switch (s?.type) {
    case 'cron': return { type: s.type, expression: text(s.expression), timeZone: text(s.timeZone) };
    case 'daily': return { type: s.type, time: text(s.time), weekdays: list(s.weekdays).filter(Number.isInteger) };
    case 'once': return { type: s.type, at: Number(s.at) };
    case 'interval': return { type: s.type, everyMinutes: Number(s.everyMinutes) };
    default: return { type: text(s?.type) };
  }
}
function cron(s) {
  if (s?.type !== 'cron') bad('Choose a cron schedule.');
  const expression = field(s.expression, 'cron schedule', 256), timeZone = field(s.timeZone, 'time zone', 100);
  if (expression.split(/\s+/).length !== 5) bad('Use a five-field cron schedule.');
  try { new Intl.DateTimeFormat('en', { timeZone }); } catch { bad('Enter a valid time zone.'); }
  return { type: 'cron', expression, timeZone };
}
async function routines(l) {
  const r = await l.request('GET', '/api/routines');
  if (!Array.isArray(r?.routines)) fail('unavailable', 'MausBot did not return its routines.');
  return r.routines.filter(x => validId(x?.id)).map(x => {
    // A prompt edit can change ownership or behavior. Keep specialized automations in MausBot's own editor.
    const simple = x.target === 'bot' && !x.script && !x.checks && !x.botIds && !x.attachments?.length &&
      !x.installedPackage && !x.sourceThreadId && !x.useLentComputer && !x.deliver && x.schedule?.type !== 'limit_reset';
    return { ...stamp({ id: x.id, name: text(x.name), botId: text(x.botId), enabled: !!x.enabled, simple,
      schedule: scheduleOf(x.schedule), ...(simple && access(l).writable ? { prompt: text(x.prompt) } : {}) }),
      next: Number.isFinite(x.nextRunAt) ? x.nextRunAt : null };
  });
}
async function saveRoutine(l, p, edit) {
  const old = edit ? current(await routines(l), p) : null;
  const body = patchFor(p, {
    enabled: v => typeof v === 'boolean' ? v : bad('Choose on or off.'),
    ...(!edit ? { botId: id } : {}),
    ...(!edit || old.simple ? {
      name: v => field(v, 'routine name', 80), prompt: v => field(v, 'instructions', 20000),
      ...(!edit || old.schedule.type === 'cron' ? { schedule: cron } : {}),
    } : {}),
  }, edit ? [] : ['name', 'botId', 'prompt', 'enabled', 'schedule']);
  if (edit) return receipt(await l.request('PATCH', '/api/routines/' + old.id, body), 'routine', old.id);
  if (!botsOf(await fleet(l)).some(b => b.id === body.botId)) bad('Choose an available bot.');
  return receipt(await l.request('POST', '/api/routines', { ...body, target: 'bot' }), 'routine');
}

// Shared channel traffic stays in the connection manager's menu. Do not expose DMs, rely on
// a caller-supplied thread, or redirect a message if the active channel task changed during composition.
async function channel(link, params) {
  const key = id(params.id);
  const group = list((await fleet(link)).groups).find(g => g?.id === key && !g.dm);
  if (!group || !validId(group.threadId)) fail('not_found', 'This channel is no longer available.');
  if (params.threadId && params.threadId !== group.threadId) fail('conflict', 'This channel switched tasks. Reopen it before sending.');
  return group;
}
async function channelHistory(link, params) {
  const group = await channel(link, params);
  const page = await link.request('GET', '/api/threads/' + group.threadId + '/messages?limit=100');
  // Neither tool payloads, approvals, nor connection cards belong in another conversation.
  const messages = list(page.messages).filter(m => m?.kind === 'text' && ['bot', 'user'].includes(m.role) && text(m.text))
    .map(m => ({ author: text(m.from?.name) || (m.role === 'user' ? 'User' : 'Bot'), text: m.text, at: Number(m.at) || null }));
  return { threadId: group.threadId, messages, working: !!group.working, hasMore: !!page.hasMore };
}
async function channelSend(link, params) {
  const group = await channel(link, params);
  const threadId = id(params.threadId);
  const sendId = id(params.sendId);
  if (sendId.length < 16 || sendId.length > 80) bad('Invalid message receipt.');
  const body = { threadId, text: field(params.text, 'message', 100000), sendId };
  if (params.mention) {
    if (!list(group.memberIds).includes(id(params.mention))) bad('That bot is not a member of this channel.');
    body.mentions = [params.mention];
  }
  const r = await link.request('POST', '/api/groups/' + group.id + '/messages', body);
  if (r?.threadId !== threadId || (!r.message?.id && !r.queued && !r.queueId))
    fail('unavailable', 'MausBot did not confirm delivery. Refresh the channel before trying again.');
  return { sent: true, queued: !!(r.queued || r.queueId) };
}

const READ = {
  'channels.history': channelHistory,
  async overview(l) {
    const [health, f] = await Promise.all([l.request('GET', '/api/health'), fleet(l)]);
    const bots = botsOf(f), d = health.doctor;
    return { ...access(l), version: text(health.version), bots: bots.length, busy: bots.filter(b => b.busy).length,
      channels: list(f.groups).filter(g => g && !g.dm).length,
      checks: Number.isInteger(d?.checked) ? d.checked : null, problems: list(d?.problems).filter(x => typeof x === 'string') };
  },
  'agents.list': async l => ({ ...access(l), bots: botsOf(await fleet(l)) }),
  'models.list': async l => ({ instances: await instances(l) }),
  'channels.list': async l => {
    const f = await fleet(l);
    return { ...access(l), bots: botsOf(f).map(({ id, name }) => ({ id, name })), channels: channelsOf(f) };
  },
  'automations.list': async l => {
    const [f, items] = await Promise.all([fleet(l), routines(l)]);
    return { ...access(l), bots: botsOf(f).map(({ id, name }) => ({ id, name })), routines: items };
  },
};
export const MENU_WRITE = Object.freeze({
  'agents.create': (l, p) => saveBot(l, p, false), 'agents.update': (l, p) => saveBot(l, p, true),
  'channels.send': channelSend,
  'channels.create': (l, p) => saveChannel(l, p, false), 'channels.update': (l, p) => saveChannel(l, p, true),
  'automations.create': (l, p) => saveRoutine(l, p, false), 'automations.update': (l, p) => saveRoutine(l, p, true),
});

export async function menuCall(link, method, params = {}) {
  if (Object.hasOwn(READ, method)) return READ[method](link, params || {});
  if (!Object.hasOwn(MENU_WRITE, method)) fail('unsupported', 'Unknown MausBot menu action.');
  if (!link.admin || !link.full) fail('forbidden', 'Full access and a MausBot administrator pairing are required.');
  return MENU_WRITE[method](link, params || {});
}
