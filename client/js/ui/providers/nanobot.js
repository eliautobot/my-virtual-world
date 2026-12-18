// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// One nanobot gateway is one assistant. Names, presets and chat history belong to that gateway.
import {manage} from './nanobot-settings.js';
import { esc } from '../../core/util.js';

export const TABS = Object.freeze([
  { id: 'assistant', label: 'Assistant', icon: '🐈' }, { id: 'chats', label: 'Chats', icon: '💬' },
  { id: 'models', label: 'Models', icon: '🧠' }, { id: 'skills', label: 'Skills', icon: '🧩' },
  {id:'approvals',label:'Approvals',icon:'🔐'},
  {id:'settings',label:'Gateway settings',icon:'⚙'}, {id:'services',label:'Services',icon:'🔌'}, {id:'automations',label:'Automations',icon:'⏱'},
]);
const method = { assistant: 'overview', chats: 'sessions', models: 'overview', skills: 'skills', approvals:'pairing.list' };
const button = (action, label, primary = false) =>
  `<button class="btn small${primary ? ' primary' : ''}" type="button" data-action="${action}">${esc(label)}</button>`;
const tag = (text, on = false) => `<span class="tag${on ? ' set' : ''}">${esc(text)}</span>`;
const fact = (what, value) => `<div class="kv2"><span>${esc(what)}</span><b>${esc(value ?? 'Not reported')}</b></div>`;
const hint = text => `<p class="hint">${esc(text)}</p>`;
const join = (...parts) => parts.filter(Boolean).join(' · ');
const title = chat => chat.title || 'Untitled chat';
// Model IDs are URI-encoded by the adapter, unlike the display label or the underlying model name.
function preset(id) {
  try { return decodeURIComponent(id || ''); } catch { return id; }
}
const switchable = skill => skill.toggle === true && (skill.available || skill.enabled);

const onOff = v => typeof v === 'boolean' ? v ? 'On' : 'Off' : null;
const tokens = v => Number.isInteger(v) ? v.toLocaleString() : null;
function defaults(s) {
  return `<section class="ap-card"><h4 data-i18n>Model defaults</h4>
    ${fact('Context tokens', tokens(s.contextTokens))}${fact('Max output tokens', tokens(s.outputTokens))}
    ${fact('Temperature', s.temperature)}${fact('Image input', onOff(s.supportsImages))}
    ${fact('Image fallback', s.imageFallback == null ? null : s.imageFallback ? 'Configured' : 'Not configured')}
    ${hint('Change supported defaults in Gateway settings, then refresh here. A chat can use a different preset.')}
  </section>
  <section class="ap-card"><h4 data-i18n>Tools and runtime</h4>
    ${fact('Max tool iterations', s.toolIterations)}${fact('Max concurrent subagents', s.concurrentSubagents)}
    ${fact('Web tools', onOff(s.web))}${fact('Shell commands', onOff(s.shell))}
    ${fact('Restrict to workspace', onOff(s.workspaceRestriction))}
    ${fact('MCP servers', s.mcpServers)}${fact('Heartbeat', onOff(s.heartbeat))}
    ${hint('Configured in nanobot. These settings do not verify sandbox isolation.')}
  </section>`;
}

function modelOrder(d) {
  const order = d.settings.order;
  const rows = order?.length ? order.map((index, step) => {
    const model = d.models[index];
    return fact(step ? 'Fallback ' + step : 'Primary', model.label || preset(model.id));
  }).join('') : hint('No named preset order reported. Check nanobot for other fallback settings.');
  return `<section class="ap-card"><h4 data-i18n>Default call order</h4>${rows}</section>`;
}

function assistant(d, full) {
  return `<div class="op-grid">
    <section class="ap-card"><h4 data-i18n>Assistant</h4>
      ${fact('Default model', d.model || null)}
      ${fact('Access', full ? 'Chat and management' : 'Chat and history')}
      ${fact('Current chats', d.sessionCount)}
      ${hint('Open chat to start a conversation, or browse chats to pick up an existing one.')}
      <div class="nb-actions">${button('chats', 'Browse chats')}${button('models', 'View models')}</div>
    </section>
    <section class="ap-card"><h4 data-i18n>Gateway</h4>
      ${fact('Version', d.version || null)}${fact('Client ID', d.clientId || null)}
      ${fact('Streaming', d.streaming == null ? null : d.streaming ? 'On' : 'Off')}
      ${fact('File uploads', d.uploads ? 'Supported' : 'Unavailable')}
      ${d.uploads && d.limits ? fact('Images and documents', `${d.limits.count} per message · ${d.limits.file.toLocaleString()} bytes each · ${d.limits.total.toLocaleString()} bytes total`) + fact('Video', 'One MP4, MOV or WebM up to 20 MiB') : ''}
      ${d.limits ? fact('Message text', d.limits.text.toLocaleString()+' bytes including project instructions') : ''}
    </section>
    ${full && d.settings ? defaults(d.settings) : ''}
  </div>${full ? '' : hint('Model defaults, fallback order and tool settings require Chat and management.')}
  ${hint('This desk shares the assistant’s memory and tools with nanobot. Even with chat access, prompts can ask it to use tools.')}`;
}

function row(tab, item, index, full) {
  let name, status = '', detail, act = '';
  if (tab === 'chats') {
    name = title(item);
    status = item.archived ? tag('Archived') : item.running ? tag('Working', true) : '';
    if (!item.archived && item.queued) status += tag('Queued');
    if (!item.archived && item.recovery) status += tag('Needs recovery');
    detail = join(preset(item.model), item.updatedAt && new Date(item.updatedAt).toLocaleString(),
      !item.archived && item.recovery && (full && item.interruption ?
        (item.interruption.uncertainTools ? 'Tool outcome unknown. Review the chat before resuming.' :
          item.interruption.canContinue ? 'Review the interrupted chat before resuming.' : 'No saved context to resume.') :
        'Check this chat in nanobot before sending again.'));
    if (!item.archived) act = button('open', 'Open');
    else if (full) act = button('restore', 'Restore');
    if (full && !item.archived && !item.running && item.interruption) {
      act = '<div class="nb-actions">'+act+(item.interruption.canContinue ? button('continue','Resume') : '')+
        button('dismiss','Dismiss')+'</div>';
    }
  } else if (tab === 'skills') {
    name = item.name;
    status = tag(item.enabled ? 'Enabled' : 'Disabled', item.enabled) + (item.available ? '' : tag('Unavailable'));
    detail = join(item.source, item.description);
    if (full && switchable(item)) act = button('toggle', item.enabled ? 'Disable' : 'Enable');
  } else {
    name = item.label || preset(item.id);
    status = item.active ? tag('Default', true) : '';
    detail = join(preset(item.id) !== name && preset(item.id), item.model);
  }
  return `<div class="op-row" data-index="${index}">
    <div class="op-main"><div class="nb-name"><b>${esc(name)}</b>${status}</div><small>${esc(detail)}</small></div>${act}
  </div>`;
}

function list(tab, items, full, root) {
  const filters = {
    chats: ['All chats', 'Current', 'Archived'], skills: ['All skills', 'Enabled', 'Disabled'], models: [],
  }[tab];
  const empty = {
    chats: 'No chats yet. Open chat to start a conversation.', models: 'No model presets reported. Configure them in nanobot.',
    skills: 'No skills reported by nanobot.',
  }[tab];
  const query = root.querySelector('input');
  const select = root.querySelector('select');
  if (filters.length) {
    select.innerHTML = filters.map(name => `<option value="${esc(name)}">${esc(name)}</option>`).join('');
  } else select.remove();
  function filter() {
    const search = query.value.trim().toLowerCase();
    const index = select.selectedIndex;
    let count = 0;
    let html = '';
    items.forEach((item, i) => {
      if (index > 0 && (tab === 'chats' ? item.archived : !item.enabled) !== (index === 2)) return;
      const names = tab === 'chats' ? [title(item), preset(item.model)] : tab === 'skills' ?
        [item.name, item.source, item.description] : [item.model, item.label, preset(item.id)];
      if (search && !names.join(' ').toLowerCase().includes(search)) return;
      html += row(tab, item, i, full);
      count++;
    });
    root.querySelector('.op-list').innerHTML = html || hint(items.length ? 'No matches. Try another search or filter.' : empty);
    root.querySelector('[role="status"]').textContent = `${count} of ${items.length}`;
  }
  query.oninput = select.onchange = filter;
  filter();
}

function approvals(items) {
  return hint('Channel pairing grants a sender ongoing access to this gateway. Verify the exact account independently. These are not individual tool approvals.')+
    (items.length ? items.map((item,i)=>`<section class="ap-card" data-index="${i}">
      <h4 data-i18n>Pending channel request</h4>
      ${fact('Channel',item.channel)}${fact('Sender ID',item.sender)}
      ${fact('Requested',new Date(item.created).toLocaleString())}${fact('Expires',new Date(item.expires).toLocaleString())}
      <div class="nb-actions">${button('deny','Deny')}${button('approve','Approve')}</div>
    </section>`).join('') : hint('No channel pairing requests returned by nanobot.'));
}

async function decide(ctx,root,item,action,reload) {
  const pair = action==='approve'||action==='deny';
  const grant = action==='approve', resume = action==='continue';
  const review = pair ? item.review : item.interruption?.review;
  if (!review || (resume && !item.interruption?.canContinue)) return;
  if (pair && item.expires<=Date.now()) throw new Error('This request expired. Refresh the list.');
  const accepted=await ctx.confirm(pair ? {
    title:grant?'Grant this sender access?':'Deny this pairing request?',danger:grant,yes:grant?'Approve sender':'Deny pairing',
    rows:[{label:item.channel,from:'Pending',to:grant?'Ongoing access':'Denied'}],
    details:[{label:'Sender ID',items:[item.sender]},{label:'Expires',items:[new Date(item.expires).toLocaleString()]}],
    note:grant?'Only approve a sender you have independently verified. They may use this assistant and its tools. Manage revocation in nanobot.':
      'This removes the request. It does not block future requests.',
  } : {
    title:resume?'Resume interrupted work?':'Dismiss recovery?',danger:true,yes:resume?'Resume work':'Dismiss recovery',
    rows:[{label:title(item),from:'Interrupted',to:resume?'Resume':'Dismissed'}],
    details:[{label:'Chat ID',items:[item.key]}],
    note:resume?'Review this chat first. Work may have already run. Resuming can repeat tool actions and incur model charges.':
      'This clears the recovery prompt without starting work or reversing previous actions.',
  });
  if (!accepted || !root.isConnected) return;
  const method = pair ? 'pairing.resolve' : 'recovery.'+action;
  const receipt = await ctx.call(method,{review,confirmed:true,...(pair ? {action} : {key:item.key})});
  if (receipt?.ok!==true || receipt.action!==(pair?action:method))
    throw new Error('Decision not confirmed. Check nanobot before trying again.');
  if (!root.isConnected) return;
  ctx.toast(pair ? (grant?'Sender approved in nanobot.':'Pairing request denied.') :
    (resume?'nanobot accepted the resume request. Check the chat for results.':'Recovery dismissed.'),'good');
  await reload();
}

export async function render(tab, el, ctx) {
  const root = document.createElement('div');
  root.className = 'nb-menu';
  root.innerHTML = '<p role="status" class="hint">Reading nanobot…</p>';
  el.replaceChildren(root);
  if (['settings','services','automations'].includes(tab)) return manage(tab,root,ctx);
  const reload = () => render(tab, el, ctx);
  // The host only mounts a provider menu for managers. Also enforce this connection’s access setting.
  const full = ctx.access === 'full';
  if (tab==='approvals' && !full) {
    root.innerHTML=hint('Choose Chat and management to review channel pairing requests.');
    return;
  }
  try {
    const data = await ctx.call(method[tab]);
    if (!root.isConnected) return;
    const items = tab === 'chats' ? data.sessions : tab==='approvals' ? data.requests : data[tab];
    const heading = tab === 'assistant' ? data.agentName || 'nanobot' : TABS.find(t => t.id === tab).label;
    const intro = {
      models: 'Choose a preset in the chat window for that conversation. Manage defaults in Gateway settings.',
      skills: full ? 'Changes apply to this assistant across all chats.' : 'Viewing skills only. Changing skills requires Chat and management.',
      chats: full ? 'Open a nanobot conversation or restore an archived chat.' : 'Restoring archived chats requires Chat and management.',
    };
    root.innerHTML = `<div class="nb-heading"><h3>${esc(heading)}</h3>
      ${tab !== 'skills' && tab!=='approvals' ? button('chat', 'Open chat', true) : ''}${button('refresh', 'Refresh')}</div>` +
      (tab === 'assistant' ? assistant(data, full) : tab==='approvals' ? approvals(items) : hint(intro[tab]) +
      (tab === 'models' && full && data.settings ? modelOrder(data) : '') +
      `<div class="nb-filter"><input class="input" type="search" placeholder="Search ${tab}" aria-label="Search ${tab}">
        <select class="input" aria-label="Filter ${tab}"></select><small role="status"></small></div>
      <div class="op-list"></div>`);
    if (tab !== 'assistant' && tab!=='approvals') list(tab, items, full, root);
    let pending = false;
    root.onclick = async e => {
      const b = e.target.closest('button[data-action]');
      if (!b || pending) return;
      const action = b.dataset.action;
      const item = items?.[b.closest('[data-index]')?.dataset.index];
      pending = b.disabled = true;
      try {
        if (action === 'refresh') return reload();
        if (action === 'chats' || action === 'models') return ctx.navigate(action);
        if (action === 'chat') return await ctx.openChat('main');
        if (action === 'open' && tab === 'chats' && item?.key && !item.archived) return await ctx.openChat('main', item.key);
        if (!full) return;
        if (item && ((tab==='approvals' && ['approve','deny'].includes(action)) ||
            (tab==='chats' && ['continue','dismiss'].includes(action))))
          return await decide(ctx,root,item,action,reload);
        const restore = action === 'restore' && tab === 'chats' && item?.archived && item.key;
        if (!restore && !(action === 'toggle' && tab === 'skills' && item && switchable(item))) return;
        const yes = restore ? 'Restore' : item.enabled ? 'Disable' : 'Enable';
        const accepted = await ctx.confirm({
          title: restore ? 'Restore this chat?' : yes + ' this skill?', yes,
          rows: [restore ? { label: title(item), from: 'Archived', to: 'Current' } :
            { label: item.name, from: item.enabled ? 'Enabled' : 'Disabled', to: item.enabled ? 'Disabled' : 'Enabled' }],
          note: restore ? 'This moves the chat back to the conversation list in nanobot.' :
            'This changes the skill for all chats on this nanobot gateway.',
        });
        if (!accepted || !root.isConnected) return;
        const result = restore ? await ctx.call('sessions.restore', { key: item.key }) :
          await ctx.call('skill.toggle', { name: item.name, enabled: !item.enabled });
        if (!result?.ok) throw new Error('nanobot did not confirm this change. Refresh to check its status.');
        ctx.toast(restore ? 'Chat restored in nanobot.' : 'Skill updated in nanobot.', 'good');
        if (root.isConnected) await reload();
      } catch (err) { ctx.toast(err.message, 'bad'); }
      finally { pending = b.disabled = false; }
    };
  } catch (err) {
    root.innerHTML = `<div role="alert" class="ap-card bad"><h4 data-i18n>Could not read nanobot</h4>${hint(err.message)}${button('retry', 'Retry')}</div>`;
    root.querySelector('button').onclick = reload;
  }
}
