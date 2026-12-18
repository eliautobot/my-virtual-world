// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// The connected device's own bots, rooms and routines. The same confirm and chat controls as other providers.
import { esc } from '../../core/util.js';

export const TABS = Object.freeze([
  { id: 'overview', label: 'Overview', icon: '📊' }, { id: 'agents', label: 'Bots', icon: '🤖' },
  { id: 'channels', label: 'Channels', icon: '💬' }, { id: 'automations', label: 'Automations', icon: '⏰' },
]);
const names = { agents: 'bot', channels: 'channel', automations: 'routine' };
const labels = { name: 'Name', title: 'Title', description: 'Description', modelSelection: 'Model', memberIds: 'Members',
  defaultResponder: 'Replies', bulletin: 'Bulletin', botId: 'Bot', schedule: 'Schedule', prompt: 'Instructions', enabled: 'Enabled' };
const hint = s => `<p class="hint">${esc(s)}</p>`;
const kv = (key, value) => `<div class="kv2"><span>${esc(key)}</span><b>${esc(value)}</b></div>`;
const button = (action, label, primary = false) => `<button type="button" class="btn small${primary ? ' primary' : ''}" data-action="${action}">${esc(label)}</button>`;
const option = (id, title, on = false) => `<option value="${esc(id)}"${on ? ' selected' : ''}>${esc(title)}</option>`;
const botName = (data, id) => data.bots.find(b => b.id === id)?.name || id;
function responder(r, data) {
  if (r.kind === 'auto') return r.fallbackBotId ? 'Automatic, fallback: ' + botName(data, r.fallbackBotId) : 'Automatic';
  return r.kind === 'everyone' ? 'Everyone' : r.kind === 'mentions' ? 'Mentions only' : botName(data, r.botId);
}
const tag = (s, on = false) => `<span class="tag${on ? ' set' : ''}">${esc(s)}</span>`;
const join = (...a) => a.filter(Boolean).join(' · ');
const access = data => data.writable ? '' : hint(data.full ? 'Read only. Manage this workspace with a full-access MausBot pairing.' :
  'Chat only. To change settings, choose Chat and management on the Connection tab and use a full-access pairing.');
function schedule(s) {
  if (s.type === 'once') return new Date(s.at).toLocaleString();
  if (s.type === 'daily') return s.time + ' on ' + s.weekdays.map(i => ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][i]).join(', ') + ' (server time)';
  if (s.type === 'interval') return 'Every ' + s.everyMinutes + ' minutes';
  if (s.type === 'cron') return s.expression + ' · ' + s.timeZone;
  return s.type === 'limit_reset' ? 'When the usage limit resets' : s.type;
}
function overview(data) {
  return `<div class="op-grid">
    <div class="ap-card"><h4 data-i18n>Workspace</h4>${kv('MausBot', data.version || 'Connected')}
      ${kv('Access', data.writable ? 'Chat and management' : 'Chat only')}${kv('Bots', data.bots)}${kv('Working', data.busy)}${kv('Channels', data.channels)}</div>
    <div class="ap-card${data.problems.length ? ' wait' : ''}"><h4 data-i18n>Diagnostics</h4>
      ${data.checks === null ? hint('No startup checks reported.') : kv('Startup checks', data.checks) + kv('Problems', data.problems.join(', ') || 'None reported')}
      ${hint('Keep MausBot running. To revoke access, remove this device in MausBot → Settings → Devices.')}</div>
    </div>${access(data)}`;
}
function row(tab, r, data, i) {
  let details, status;
  if (tab === 'agents') {
    status = r.waiting ? 'Waiting' : r.busy ? 'Working' : r.chief ? 'Chief of staff' : '';
    details = join(r.title, r.instanceId, r.model);
  } else if (tab === 'channels') {
    status = r.working ? 'Working' : '';
    details = join(r.memberIds.map(k => botName(data, k)).join(', '), 'Replies: ' + responder(r.defaultResponder, data));
  } else {
    status = r.enabled ? 'On' : 'Paused';
    if (!r.enabled && r.schedule.type === 'once' && r.schedule.at <= Date.now()) status = 'Done';
    details = join(botName(data, r.botId), schedule(r.schedule), r.enabled && r.next && 'Next: ' + new Date(r.next).toLocaleString());
  }
  const canEdit = data.writable && status !== 'Done' && (tab !== 'channels' || r.memberIds.every(k => data.bots.some(b => b.id === k)));
  return `<div class="op-row" data-index="${i}"><span class="op-main"><small><strong>${esc(r.name)}</strong></small>
    ${status ? tag(status, !!r.enabled || !!r.busy || !!r.working) : ''}<small>${esc(details)}</small></span>
    <span class="op-acts">${tab === 'agents' ? button('chat', 'Chat') : tab === 'channels' ? button('messages', 'Messages') : ''}${canEdit ? button('edit', 'Edit') : ''}</span></div>`;
}

export async function render(tab, el, ctx) {
  const reload = () => render(tab, el, ctx);
  el.innerHTML = hint('Reading MausBot…');
  try {
    const data = await ctx.call(tab === 'overview' ? tab : tab + '.list');
    const items = data[{ agents: 'bots', channels: 'channels', automations: 'routines' }[tab]];
    const create = !!items && data.writable && (tab === 'agents' || data.bots.length);
    el.innerHTML = `<div class="row wrap">${create ? button('new', 'New ' + names[tab], true) : ''}${button('refresh', 'Refresh')}</div>` +
      (tab === 'overview' ? overview(data) : access(data) + hint({
        agents: 'Open a conversation with any bot. Changes here also appear in MausBot.',
        channels: 'Channels are shared rooms in MausBot. Direct messages are private and not listed here.',
        automations: 'MausBot runs routines on its own schedule. Next runs are shown in your local time.',
      }[tab]) + `<div class="op-list">${items.map((item, i) => row(tab, item, data, i)).join('') || hint('No ' + names[tab] + 's yet.')}</div>`);
    el.onclick = e => {
      const b = e.target.closest('button[data-action]');
      if (!b) return;
      const item = items?.[b.closest('[data-index]')?.dataset.index];
      switch (b.dataset.action) {
        case 'refresh': return reload();
        case 'messages': return room(item, data, el, ctx, reload);
        case 'chat': return ctx.openChat(item.id);
        case 'edit': case 'new': return editor(tab, item, data, el, ctx, reload);
      }
    };
  } catch (e) {
    el.innerHTML = `<div class="ap-card bad"><h4 data-i18n>Could not read MausBot</h4>${hint(e.message)}${button('refresh', 'Retry')}</div>`;
    el.querySelector('button').onclick = reload;
  }
}

const input = (key, value, limit, required = false) => `<label class="op-field">${labels[key]}
  <input class="input" name="${key}" value="${esc(value)}" maxlength="${limit}" ${required ? 'required' : ''}></label>`;
const area = (key, value, limit, required = false) => `<label>${labels[key]}
  <textarea class="input op-search" name="${key}" maxlength="${limit}" rows="4" ${required ? 'required' : ''}>${esc(value)}</textarea></label>`;
function channelFields(r, data) {
  const replies = r?.defaultResponder;
  return `<div>Members</div><div class="row wrap">${data.bots.map(b => `<label class="check"><input type="checkbox" name="members" value="${esc(b.id)}"
    ${r?.memberIds.includes(b.id) ? 'checked' : ''}> ${esc(b.name)}</label>`).join('')}</div>
    <label class="op-field">Who replies<select name="responder" class="input">
    ${option('mentions', 'Mentions only', replies?.kind === 'mentions')}${option('everyone', 'Everyone', replies?.kind === 'everyone')}
    ${option('auto', 'Automatic', replies?.kind === 'auto' && !replies.fallbackBotId)}
    ${data.bots.map(b => option('bot:' + b.id, b.name, replies?.botId === b.id)).join('')}
    ${data.bots.map(b => option('auto:' + b.id, 'Automatic, fallback: ' + b.name, replies?.fallbackBotId === b.id)).join('')}</select></label>
    ${area('bulletin', r?.bulletin, 12000)}`;
}
function routineFields(r, data) {
  const simple = !r || r.simple;
  return `${r ? kv('Bot', botName(data, r.botId)) : `<label class="op-field">Bot<select name="botId" class="input" required>
      ${option('', 'Choose a bot')}${data.bots.map(b => option(b.id, b.name)).join('')}</select></label>`}
    ${simple ? area('prompt', r?.prompt, 20000, true) : hint('Change this advanced routine in MausBot. Here you can pause or resume it.')}
    ${!r ? `<label class="op-field">Repeat<select class="input" name="repeat">${option('daily','Every day')}${option('weekdays','Weekdays')}${option('cron','Custom cron')}</select></label>
      <label class="op-field">At<input type="time" class="input" name="at" required></label>` : ''}
    ${!r || (simple && r.schedule.type === 'cron') ? `<label class="op-field">Cron expression
      <input class="input" name="cron" placeholder="Minute hour day month weekday" value="${esc(r?.schedule.expression)}" maxlength="256"></label>
      <label class="op-field">Time zone<input class="input" name="zone" value="${esc(r?.schedule.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone)}" required></label>` :
      kv('Schedule', schedule(r.schedule)) + hint('To change this schedule, open the routine in MausBot.')}
    <label class="check"><input type="checkbox" name="enabled" ${r?.enabled ? 'checked' : ''}> Enabled</label>
    ${hint('Enabled routines run automatically and may consume your model allowance.') }`;
}
function format(key, value, data) {
  if (value === undefined) return '';
  if (key === 'enabled') return value ? 'On' : 'Paused';
  if (key === 'schedule') return schedule(value);
  if (key === 'modelSelection') return join(value.instanceId, value.model);
  if (key === 'memberIds') return value.map(k => botName(data, k)).join(', ');
  if (key === 'botId') return botName(data, value);
  if (key === 'defaultResponder') return responder(value, data);
  return value;
}

function editor(tab, r, data, el, ctx, reload) {
  const title = (r ? 'Edit ' : 'New ') + names[tab];
  const bot = tab === 'agents', room = tab === 'channels';
  const models = [];
  el.onclick = null;
  el.innerHTML = `<form class="ap-card op-fields"><h4>${esc(title)}</h4>
    ${tab !== 'automations' || !r || r.simple ? input('name', r?.name, tab === 'automations' ? 80 : 100, true) : kv('Routine', r.name)}
    ${bot ? input('title', r?.title, 200) + area('description', r?.description, 4000) +
       `<label class="op-field">Model<select class="input" name="model" disabled>${option('', r ? 'Keep ' + (r.model || 'current model') : 'MausBot default')}</select></label>
        <small class="hint" data-model>Checking available models…</small>` :
       room ? channelFields(r, data) : routineFields(r, data)}
    <div class="row end"><button type="button" class="btn">Cancel</button>
      <button type="submit" class="btn primary">${r ? 'Review changes' : 'Review and create'}</button></div></form>`;
  const form = el.querySelector('form'), f = form.elements;
  const cancel = form.querySelector('button[type=button]'), submit = form.querySelector('button[type=submit]');
  cancel.onclick = reload;
  form.querySelector('input,textarea,select')?.focus();
  if (bot) {
    const help = form.querySelector('[data-model]');
    ctx.call('models.list').then(({ instances }) => {
      for (const x of instances.filter(x => x.state === 'available')) {
        for (const model of x.models) {
          f.model.add(new Option(join(x.name, model), String(models.length)));
          models.push({ instanceId: x.id, model });
        }
      }
      f.model.disabled = !models.length || !!r?.busy;
      help.textContent = r?.busy ? 'Wait until the bot finishes to change the model.' :
        models.length ? 'Models come from the engines available in MausBot.' : 'No selectable models. Check your engines in MausBot.';
    }, e => { help.textContent = 'Could not read models: ' + e.message; });
  }
  if (f.repeat) {
    f.repeat.onchange = () => {
      const custom = f.repeat.value === 'cron';
      for (const field of [f.at, f.cron]) {
        const show = field === f.cron ? custom : !custom;
        field.required = show;
        field.closest('label').classList.toggle('hidden', !show);
      }
    };
    f.repeat.onchange();
  } else if (f.cron) f.cron.required = true;
  form.onsubmit = async e => {
    e.preventDefault();
    if (submit.disabled) return;
    const before = { ...r, ...(r && bot ? { modelSelection: { model: r.model, instanceId: r.instanceId } } : {}) };
    const values = new FormData(form), changes = {};
    for (const k of ['name','title','description','bulletin','prompt','botId']) {
      if (values.has(k)) changes[k] = ['name','prompt'].includes(k) ? values.get(k).trim() : values.get(k);
    }
    if (bot && f.model.value) changes.modelSelection = models[Number(f.model.value)];
    if (room) {
      const members = values.getAll('members');
      if (!members.length) return ctx.toast('Choose at least one bot.', 'bad');
      // Avoid reordering an existing member list when the workspace order changes.
      if (!r || members.length !== r.memberIds.length || !members.every(k => r.memberIds.includes(k))) changes.memberIds = members;
      const [kind, lead] = f.responder.value.split(':');
      if (lead && !members.includes(lead)) return ctx.toast('Choose a responder from the members.', 'bad');
      changes.defaultResponder = kind === 'bot' ? { kind: 'member', botId: lead } : lead ? { kind, fallbackBotId: lead } : { kind };
    }
    if (tab === 'automations') {
      changes.enabled = f.enabled.checked;
      if (f.cron) {
        const [hour, minute] = (f.at?.value || '').split(':');
        const expression = f.repeat && f.repeat.value !== 'cron' ?
          `${Number(minute)} ${Number(hour)} * * ${f.repeat.value === 'weekdays' ? '1-5' : '*'}` : f.cron.value.trim();
        changes.schedule = { type: 'cron', expression, timeZone: f.zone.value.trim() };
      }
    }
    for (const k of Object.keys(changes)) {
      if (JSON.stringify(before[k]) === JSON.stringify(changes[k]) || (!r && changes[k] === '')) delete changes[k];
    }
    const rows = Object.keys(changes).map(k => ({ label: labels[k], from: format(k, before[k], data), to: format(k, changes[k], data) }));
    if (!rows.length) return ctx.toast('Nothing has changed.');
    submit.disabled = cancel.disabled = true;
    try {
      const note = room && changes.memberIds ? 'This changes who participates in the MausBot room. Review its audience carefully.' :
        tab === 'automations' && changes.enabled ? 'MausBot will run this on schedule, even while the world is closed.' :
        'This is saved to the connected MausBot workspace.';
      if (!await ctx.confirm({ title, rows, note })) return;
      await ctx.call(tab + (r ? '.update' : '.create'), { ...(r ? { id: r.id, revision: r.revision } : {}), changes });
      ctx.toast('Saved in MausBot', 'good');
      await reload();
    } catch (error) { ctx.toast(error.message, 'bad'); }
    finally { submit.disabled = cancel.disabled = false; }
  };
}

// Shared channel, not a private bot thread. Only follow while the room is mounted and awaiting replies.
function room(item, data, el, ctx, back) {
  el.onclick = null;
  el.innerHTML = `<div class="row wrap">${button('back', '‹ Channels')}<b>${esc(item.name)}</b>${button('reload', 'Refresh')}</div>
    ${hint('Active task · recent text messages shared with this MausBot channel.')}
    <div class="maus-feed" role="log" aria-live="polite"></div>
    <p class="hint" role="status"></p>
    ${data.writable ? `<form class="aform"><label>Reply from<select class="input" name="mention">
      ${option('', responder(item.defaultResponder, data), true)}${item.memberIds.map(k => option(k, botName(data, k))).join('')}</select></label>
      <label>Message<textarea class="input" name="text" maxlength="100000" rows="3" required></textarea></label>
      <button type="submit" disabled class="btn primary">Send to channel</button></form>` : access(data)}`;
  const log = el.querySelector('.maus-feed'), status = el.querySelector('[role="status"]'), form = el.querySelector('form');
  const send = form?.querySelector('button');
  let threadId, timer, sending = false, ticket, serial = 0;
  async function read(follow = 0) {
    clearTimeout(timer);
    if (!log.isConnected) return;
    const round = ++serial;
    try {
      const page = await ctx.call('channels.history', { id: item.id, threadId });
      if (!log.isConnected || serial !== round) return;
      const bottom = !threadId || log.scrollHeight - log.scrollTop - log.clientHeight < 32;
      threadId = page.threadId;
      log.innerHTML = page.messages.map(m => `<div class="ap-card"><strong>${esc(m.author)}</strong>
        <small>${m.at ? esc(new Date(m.at).toLocaleString()) : ''}</small><div>${esc(m.text)}</div></div>`).join('') || hint('No text messages yet.');
      if (bottom) log.scrollTop = log.scrollHeight;
      status.textContent = page.working ? 'Working…' : page.hasMore ? 'Older messages are available in MausBot.' : '';
      if (send && !sending) send.disabled = false;
      if (page.working || follow > 0) timer = setTimeout(() => read(follow - 1), 1800);
    } catch (e) { if (serial === round) status.textContent = e.message; }
  }
  el.querySelector('[data-action="back"]').onclick = () => { clearTimeout(timer); back(); };
  el.querySelector('[data-action="reload"]').onclick = () => read();
  if (form) form.onsubmit = async e => {
    e.preventDefault();
    e.stopPropagation();
    const text = form.elements.text.value.trim(), mention = form.elements.mention.value;
    if (!threadId || !text || sending) return;
    sending = true;
    send.disabled = true;
    clearTimeout(timer);
    serial++;
    if (ticket?.text !== text || ticket.mention !== mention) {
      const sendId = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
      ticket = { id: item.id, threadId, text, mention, sendId };
    }
    try {
      await ctx.call('channels.send', ticket);
      ticket = null;
      if (form.elements.text.value.trim() === text) form.elements.text.value = '';
      await read(2);
    } catch (err) { status.textContent = err.message; }
    finally { sending = false; send.disabled = false; }
  };
  read();
}
