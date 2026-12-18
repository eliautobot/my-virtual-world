// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// OpenClaw's sub-menu in Agent Providers (docs/features/agent-providers.md): its gateway, agents, models, tools and
// plugins, skills, automations, approvals, sessions and every setting it has — what OpenClaw's own Control UI offers, through its gateway.
// Every call goes through the server (POST /api/agent-providers/call: the connection's managers only, a fixed list of
// calls, no secret's value ever comes back); every change is shown first — what it changes, from what to what — and waits
// for the person's OK. The Settings page is drawn from OpenClaw's own description of its settings (config.schema.lookup:
// labels, help, which change needs a restart, which values are secret), so a newer OpenClaw's settings show by themselves.
import { h, esc } from '../../core/util.js';

import { projects } from './openclaw-projects.js';
import { sessions, profiles, channels, devices, usage, maintenance } from './openclaw-console.js';

export const TABS = Object.freeze([
  ['overview', 'Overview', 'Gateway', 'Connection health, access and version'],
  ['sessions', 'Sessions', 'Activity', 'Find a conversation, open it or manage its history'],
  ['projects', 'Projects', 'Activity', 'Register Git folders and manage project names'],
  ['approvals', 'Approvals', 'Activity', 'Review requests, decisions and command policy'],
  ['automations', 'Cron jobs', 'Activity', 'Schedules, execution history and delivery'],
  ['usage', 'Usage', 'Activity', 'Provider limits and estimated costs'],
  ['agents', 'Agents', 'Configure', 'Agents and their default models'],
  ['models', 'Models', 'Configure', 'Availability, thinking levels and accounts'],
  ['tools', 'Tools & plugins', 'Configure', 'Effective access by agent and installed plugins'],
  ['skills', 'Skills', 'Configure', 'Availability and missing requirements'],
  ['channels', 'Channels', 'System', 'Messaging accounts and observed status'],
  ['profiles', 'Profiles', 'System', 'Gateway display names and effective roles'],
  ['devices', 'Devices', 'System', 'Connected nodes and pairing inventory'],
  ['maintenance', 'Maintenance', 'System', 'Gateway stability, backups and update history'],
  ['settings', 'Settings', 'System', 'Gateway configuration'],
].map(([id, label, group, subtitle]) => ({ id, label, group, subtitle })));

const PAGES = { projects, profiles, overview, agents, models, tools, skills, automations, approvals, sessions, channels, devices, usage, maintenance, settings };
const GATE = { projects:'projects.list', profiles:'users.list', agents: 'agents.list', sessions: 'sessions.list', models: 'models.list', skills: 'skills.status',
  channels: 'channels.status', automations: 'cron.list', settings: 'config.get' };
export async function render(tab, root, ctx) {
  // Internal refreshes replace only this section. A late answer cannot overwrite another provider's page.
  if (root.matches('.oc-page')) root = root.parentElement;
  const t = TABS.find(x => x.id === tab);
  if (!t || !root) return;
  root.innerHTML = `<div class="oc-heading"><div><small>${esc(ctx.connectionLabel || 'OpenClaw')} / ${t.group}</small>
    <h3>${t.label}</h3><p class="hint">${t.subtitle}</p></div>
    <button class="btn small oc-refresh" type="button" aria-label="Refresh ${t.label}">Refresh</button></div>
    <div class="oc-page"><p class="hint" role="status">Loading ${t.label.toLowerCase()}…</p></div>`;
  const el = root.querySelector('.oc-page');
  root.querySelector('.oc-refresh').onclick = () => ctx.navigate ? ctx.navigate(tab) : render(tab, root, ctx);
  try {
    if (!ctx.gateway?.available) ctx.gateway = await ctx.call('connection.info').catch(() => ctx.gateway || {});
    if (!root.contains(el)) return;
    ctx.supports = method => !Array.isArray(ctx.gateway?.available) || ctx.gateway.available.includes(method);
    if (GATE[tab] && !ctx.supports(GATE[tab])) throw new Error(`This gateway does not offer ${GATE[tab]}.`);
    await PAGES[tab](el, ctx);
    if (!root.contains(el)) return;
    if (ctx.access === 'chat' && tab !== 'settings') {
      el.insertAdjacentHTML('beforebegin', '<div class="oc-notice">Chat only · Configuration changes are disabled for this connection.</div>');
      for (const button of el.querySelectorAll('form:not(.oc-search) button[type=submit], [data-do]:not([data-do=chat],[data-do=history],[data-do=inspect],[data-do=more],[data-do=prev]), .op-policy select, .op-form input, .op-form select')) button.disabled = true;
      el.classList.add('oc-readonly');
    }
    // The office manifest is an upper bound, not proof that this version offers a write.
    const writes = {
      agents: { rename:'agents.update', model:'agents.update', del:'agents.delete', submit:'agents.create' },
      models: { default:'config.patch' }, tools: { plugin:'plugins.setEnabled', submit:'config.patch' },
      automations: { toggle:'cron.update', run:'cron.run', remove:'cron.remove' },
      approvals: { revoke:'exec.approval.grants.revoke', submit:'exec.approvals.set' },
    }[tab];
    if (writes) for (const b of el.querySelectorAll('[data-do],button[type=submit]')) {
      const op = b.dataset.do || 'submit';
      const method = op === 'answer' ? b.closest('[data-kind]')?.dataset.kind + '.approval.resolve' : writes[op];
      if (method && !ctx.supports(method)) { b.disabled = true; b.title = 'Not supported by this gateway: ' + method; }
    }
    if (tab === 'agents' || tab === 'models') {
      const list = el.querySelector('.op-list');
      if (!list || list.children.length < 5) return;
      list.insertAdjacentHTML('beforebegin', `<input type="search" class="input oc-filter" aria-label="Filter ${t.label}" placeholder="Filter ${t.label.toLowerCase()}…" />`);
      const filter = el.querySelector('.oc-filter');
      filter.oninput = () => {
        const q = filter.value.trim().toLowerCase();
        for (const item of list.children) item.hidden = !item.textContent.toLowerCase().includes(q);
      };
    }
  } catch (e) {
    el.innerHTML = `<div class="ap-card bad" role="alert"><h4>${t.label} unavailable</h4><p>${esc(e.message)}</p>
      <button type="button" class="btn small">Try again</button></div>`;
    el.querySelector('button').onclick = () => render(tab, root, ctx);
  }
}


// ------------------------------------------------------------------ small helpers
const ago = ms => { if (!Number.isFinite(ms)) return ''; const s = Math.round((Date.now() - ms) / 1000); return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86400)} d ago`; };
const until = ms => { if (!Number.isFinite(ms)) return ''; const s = Math.round((ms - Date.now()) / 1000); return s <= 0 ? 'now' : s < 3600 ? `in ${Math.ceil(s / 60)} min` : s < 86400 ? `in ${Math.round(s / 3600)} h` : `in ${Math.round(s / 86400)} d`; };
const span = ms => { const s = Math.round(ms / 1000); const d = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return d ? `${d} d ${hh} h` : hh ? `${hh} h ${m} min` : `${m} min`; };
const bytes = n => (!Number.isFinite(n) ? '' : n > 1e12 ? `${(n / 1e12).toFixed(1)} TB` : n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);
const kv = (k, v) => (v === undefined || v === null || v === '' ? '' : `<div class="kv2"><span>${esc(k)}</span><b>${esc(String(v))}</b></div>`);
const agentName = a => (a.identity && a.identity.name) || a.name || a.id;
const modelRef = m => (m.provider ? `${m.provider}/${m.id}` : m.id);
/** A setting's choices as OpenClaw's schema gives them: an enum, or (its usual form) a list of constants. */
const choicesOf = sc => (!sc ? null : Array.isArray(sc.enum) ? sc.enum : Array.isArray(sc.anyOf) && sc.anyOf.length && sc.anyOf.every(x => x && 'const' in x) ? sc.anyOf.map(x => x.const) : null);
function wire(el, map) { el.onclick = e => { const b = e.target.closest('[data-do]'); if (b && map[b.dataset.do]) map[b.dataset.do](b, e); }; }
async function act(ctx, b, fn, done = 'Done') {
  if (b) b.disabled = true;
  try { await fn(); if (done) ctx.toast(done, 'good'); return true; }
  catch (e) { ctx.toast(e.message, 'bad'); return false; }
  finally { if (b) b.disabled = false; }
}

// ------------------------------------------------------------------ Overview
async function overview(el, ctx) {
  const [sys, upd] = await Promise.all([ctx.call('system.info').catch(() => ({})), ctx.call('update.status').catch(() => null)]);
  const ua = upd && upd.updateAvailable, g = ctx.gateway || {};
  el.innerHTML = `${g.review === false ? '<p class="oc-notice">Chat is available. Reviewing requests requires a paired device with approval access.</p>' : ''}<div class="op-grid">
    <div class="ap-card"><h4 data-i18n>Connection</h4>${kv('Version', g.version)}${kv('Protocol', g.protocol)}${kv('Methods', g.methods)}${kv('Access', ctx.access === 'chat' ? 'Chat only' : 'Full requested')}${kv('Granted', (g.scopes || []).map(s => s.replace('operator.', '')).join(' · ') || 'Not reported')}</div>
    <div class="ap-card"><h4 data-i18n>Gateway</h4>${Object.keys(sys).length ? '' : '<p class="hint">System information unavailable with this connection.</p>'}${kv('Uptime', Number.isFinite(sys.uptimeMs) ? span(sys.uptimeMs) : '')}${kv('Port', sys.port)}${kv('Process', sys.pid)}
      ${kv('Event loop', sys.eventLoop ? (sys.eventLoop.degraded ? `Degraded: ${(sys.eventLoop.reasons || []).join(', ')}` : `Healthy (p99 ${Math.round(sys.eventLoop.delayP99Ms || 0)} ms)`) : '')}
      ${kv('Memory used', sys.processMemory ? bytes(sys.processMemory.rssBytes) : '')}</div>
    <div class="ap-card"><h4 data-i18n>Host</h4>${Object.keys(sys).length ? '' : '<p class="hint">No host information reported.</p>'}${kv('Machine', sys.machineName)}${kv('System', sys.osLabel || sys.platform)}${kv('Processor', sys.cpuModel ? `${sys.cpuModel} (${sys.cpuCount} cores)` : '')}
      ${kv('Memory', Number.isFinite(sys.memoryTotalBytes) ? `${bytes(sys.memoryTotalBytes - sys.memoryFreeBytes)} of ${bytes(sys.memoryTotalBytes)} in use` : '')}
      ${kv('Disk', Number.isFinite(sys.diskTotalBytes) ? `${bytes(sys.diskAvailableBytes)} free of ${bytes(sys.diskTotalBytes)}` : '')}${kv('Node.js', sys.nodeVersion)}</div>
    <div class="ap-card${ua ? ' wait' : ''}"><h4 data-i18n>Updates</h4>${ua ? `${kv('Installed', ua.currentVersion)}${kv('Available', ua.latestVersion)}${kv('Channel', ua.channel)}
      <p class="hint">Update OpenClaw on the gateway's machine: <code>openclaw update</code>. My Virtual Office reconnects by itself afterwards.</p>` : `<p class="hint">${upd ? 'No update reported.' : 'Update status unavailable.'}</p>`}
      ${upd && upd.schedule ? kv('Automatic updates', upd.schedule.autoEnabled ? 'On' : 'Off') : ''}</div>
  </div>`;
}

// ------------------------------------------------------------------ Agents
async function agents(el, ctx) {
  const [r, m] = await Promise.all([ctx.call('agents.list'), ctx.call('models.list').catch(() => ({ models: [] }))]);
  const list = (r.agents || []).filter(a => a.kind !== 'system');
  const models = (m.models || []).filter(x => x.available !== false).map(modelRef);
  const modelOf = a => (a.model && (a.model.primary || a.model)) || a.effectiveModel || '';
  el.innerHTML = `<div class="op-list">${list.map(a => `<div class="op-row" data-id="${esc(a.id)}">
      <span class="ap-av" aria-hidden="true">${esc((a.identity && a.identity.emoji) || '🤖')}</span>
      <span class="op-main"><b>${esc(agentName(a))}</b>${a.id === r.defaultId ? ' <span class="tag">Default</span>' : ''}<small>${esc(a.id)}${typeof modelOf(a) === 'string' && modelOf(a) ? ` · ${esc(modelOf(a))}` : ''}</small></span>
      <span class="op-acts"><button type="button" class="btn small" data-do="chat">💬 Chat</button><button type="button" class="btn small" data-do="rename">Rename</button>
        <button type="button" class="btn small" data-do="model">Model…</button>${a.id === r.defaultId ? '' : '<button type="button" class="btn small danger" data-do="del">Delete</button>'}</span></div>`).join('') || '<p class="hint">No agents.</p>'}</div>
    <h4 class="ap-h">New agent</h4>
    <form class="op-form row wrap"><input class="input op-name" maxlength="60" placeholder="Name" required><input class="input op-emoji" maxlength="4" placeholder="Emoji" style="width:70px">
      <select class="input op-model"><option value="">Default model</option>${models.map(x => `<option>${esc(x)}</option>`).join('')}</select><button class="btn primary" type="submit">Create</button></form>`;
  const row = b => list.find(a => a.id === b.closest('.op-row').dataset.id);
  /** An inline editor in the agent's row: its name, or its model (a choice of the available ones). */
  const editIn = (b, what) => {
    const a = row(b), r = b.closest('.op-row'), cur = what === 'name' ? agentName(a) : (typeof modelOf(a) === 'string' ? modelOf(a) : '');
    const ed = h(`<form class="op-inline row">${what === 'name' ? `<input class="input" maxlength="60" value="${esc(cur)}" aria-label="Name">`
      : `<select class="input" aria-label="Model"><option value="">The default model</option>${models.map(x => `<option${x === cur ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>`}
      <button class="btn small primary" type="submit">Save</button><button type="button" class="btn small" data-do="cancel">Cancel</button></form>`);
    r.querySelector('.op-acts').classList.add('hidden');
    r.appendChild(ed);
    ed.querySelector('input, select').focus();
    ed.querySelector('[data-do="cancel"]').onclick = e => { e.stopPropagation(); ed.remove(); r.querySelector('.op-acts').classList.remove('hidden'); };
    ed.onsubmit = async e => {
      e.preventDefault();
      const v = ed.querySelector('input, select').value.trim();
      if (v === cur || (what === 'name' && !v)) { ed.remove(); r.querySelector('.op-acts').classList.remove('hidden'); return; }
      if (!await ctx.confirm({ title: what === 'name' ? 'Rename an agent' : 'Change an agent\'s model', rows: [{ label: `${a.id}: ${what}`, from: cur || '(default)', to: v || '(default)' }] })) return;
      if (await act(ctx, e.submitter, () => ctx.call('agents.update', { agentId: a.id, ...(what === 'name' ? { name: v } : { model: v || null }) }), what === 'name' ? 'Renamed' : 'Model changed')) render('agents', el, ctx);
    };
  };
  wire(el, {
    chat: b => ctx.openChat(row(b).id),
    rename: b => editIn(b, 'name'),
    model: b => editIn(b, 'model'),
    del: async b => {
      const a = row(b);
      if (!await ctx.confirm({ title: `Delete ${agentName(a)}?`, rows: [{ label: 'Agent', from: `${agentName(a)} (${a.id})`, to: 'deleted' }], note: 'Its workspace files stay on the gateway\'s machine.', danger: true })) return;
      if (await act(ctx, b, () => ctx.call('agents.delete', { agentId: a.id, deleteFiles: false }), 'Deleted')) render('agents', el, ctx);
    },
  });
  el.querySelector('.op-form').onsubmit = async e => {
    e.preventDefault();
    const name = el.querySelector('.op-name').value.trim(), emoji = el.querySelector('.op-emoji').value.trim(), model = el.querySelector('.op-model').value;
    if (!name) return;
    if (!await ctx.confirm({ title: 'Create an agent', rows: [{ label: 'Name', from: '', to: name }, ...(emoji ? [{ label: 'Emoji', from: '', to: emoji }] : []), { label: 'Model', from: '', to: model || '(default)' }] })) return;
    if (await act(ctx, e.submitter, () => ctx.call('agents.create', { name, ...(emoji ? { emoji } : {}), ...(model ? { model } : {}) }), `Created ${name}`)) render('agents', el, ctx);
  };
}

// ------------------------------------------------------------------ Models
async function models(el, ctx) {
  const [m, auth, cfg] = await Promise.all([ctx.call('models.list'), ctx.call('models.authStatus').catch(() => null), (ctx.access === 'chat' ? Promise.resolve({}) : ctx.call('config.get').catch(() => ({})))]);
  const def = cfg.config && cfg.config.agents && cfg.config.agents.defaults && cfg.config.agents.defaults.model;
  const primary = typeof def === 'string' ? def : def && def.primary;
  const list = m.models || [];
  el.innerHTML = `<div class="op-list">${list.map(x => {
    const ref = modelRef(x);
    return `<div class="op-row" data-ref="${esc(ref)}"><span class="op-main"><b>${esc(x.name || x.id)}</b>${ref === primary ? ' <span class="tag set">Default</span>' : ''}${x.available === false ? ' <span class="tag">Unavailable</span>' : ''}
      <small>${esc(ref)}${Number.isFinite(x.contextWindow) ? ` · ${Math.round(x.contextWindow / 1000)}k context` : ''}${x.reasoning ? ' · reasoning' : ''}${Array.isArray(x.thinkingLevels) ? ` · thinking: ${esc(x.thinkingLevels.map(t => t.id || t).join(', '))}` : ''}</small></span>
      <span class="op-acts">${!cfg.hash || ref === primary || x.available === false ? '' : '<button type="button" class="btn small" data-do="default">Make default</button>'}</span></div>`;
  }).join('') || '<p class="hint">No models configured.</p>'}</div>
    ${auth && auth.providers && auth.providers.length ? `<h4 class="ap-h">Signed in to</h4><div class="op-list">${auth.providers.map(p => `<div class="op-row"><span class="op-main"><b>${esc(p.displayName || p.provider)}</b>
      <small>${esc(p.status || '')}${p.apiKey && p.apiKey.source ? ` · key from ${esc(p.apiKey.source)}` : ''}${p.profiles && p.profiles.length ? ` · ${p.profiles.length} account(s)` : ''}</small></span></div>`).join('')}</div>` : ''}
    <p class="hint">Add a model provider, or change one's key, in Settings → Models.</p>`;
  wire(el, {
    default: async b => {
      const ref = b.closest('.op-row').dataset.ref;
      if (!await ctx.confirm({ title: 'Change the default model', rows: [{ label: 'agents.defaults.model.primary', from: primary || '(none)', to: ref }], note: 'Agents without a model of their own use it; it applies at once.' })) return;
      if (await act(ctx, b, () => ctx.call('config.patch', { raw: JSON.stringify({ agents: { defaults: { model: { primary: ref } } } }), baseHash: cfg.hash, note: 'My Virtual World: default model' }), 'Default model changed')) render('models', el, ctx);
    },
  });
}

// ------------------------------------------------------------------ Tools and plugins
// An agent's tools as OpenClaw has them in effect in its main session (built in, from plugins, channels and MCP servers,
// with their risk; an older gateway without tools.effective: its catalogue), its tool profile — all agents' and this one's
// own, each offered only where the gateway's settings have it — and the plugins installed on the gateway. Switching a
// plugin on shows what it declares first and sends OpenClaw's review token of exactly that (its own consent step).
const SOURCE = { core: 'Built in', plugin: 'From plugins', channel: 'From channels', mcp: 'From MCP servers' };
const PLUGIN_STATE = { enabled: ['On', ' set'], disabled: ['Off', ''], 'needs-setup': ['Needs setup', ' warn'] };
async function tools(el, ctx) {
  const ag = await ctx.call('agents.list');
  const list = (ag.agents || []).filter(a => a.kind !== 'system');
  const id = list.some(a => a.id === ctx.toolsAgent) ? ctx.toolsAgent : (ag.defaultId || (list[0] && list[0].id));
  if (!id) { el.innerHTML = '<p class="hint">No agents.</p>'; return; }
  const sessionKey = ag.scope === 'global' ? 'global' : `agent:${id}:${ag.mainKey || 'main'}`;
  const own = /^[\w-]+$/.test(id) ? `agents.entries.${id}.tools.profile` : null;
  const [eff, cat, cfg, plug, allSc, ownSc] = await Promise.all([
    ctx.call('tools.effective', { agentId: id, sessionKey }).catch(() => null), ctx.call('tools.catalog', { agentId: id }).catch(() => null),
    (ctx.access === 'chat' ? Promise.resolve({}) : ctx.call('config.get').catch(() => ({}))), ctx.call('plugins.list').catch(() => null),
    lookup(ctx, 'tools.profile').catch(() => null), own ? lookup(ctx, own).catch(() => null) : null]);
  const groups = (eff || cat || {}).groups || [];
  const label = Object.fromEntries(((cat && cat.profiles) || []).map(p => [p.id, p.label]));
  const named = v => (v ? label[v] || words(v) : '');
  const all = at(cfg.config, 'tools.profile'), mine = own ? at(cfg.config, own) : undefined;
  const choice = (sc, cur, blank) => { const c = choicesOf(sc && sc.schema); return c ? `<select class="input">${blank ? `<option value=""${cur === undefined ? ' selected' : ''}>${esc(blank)}</option>` : ''}${c.map(v => `<option value="${esc(String(v))}"${String(cur) === String(v) ? ' selected' : ''}>${esc(named(v))}</option>`).join('')}</select>` : ''; };
  const plugins = ((plug && plug.plugins) || []).filter(p => p.installed).sort((a, b) => (b.enabled - a.enabled) || String(a.name).localeCompare(b.name));
  const count = groups.reduce((n, g) => n + (g.tools || []).length, 0);
  el.innerHTML = `${list.length > 1 ? `<label class="op-pick">Agent <select class="input op-agent">${list.map(a => `<option value="${esc(a.id)}"${a.id === id ? ' selected' : ''}>${esc(agentName(a))}</option>`).join('')}</select></label>` : ''}
    <div class="op-grid">
      ${cfg.hash && allSc && choicesOf(allSc.schema) ? `<form class="ap-card op-prof" data-path="tools.profile" data-reload="${esc(allSc.reloadKind || '')}"><h4 data-i18n>Tool profile: all agents</h4><p class="hint">${esc((allSc.hint && allSc.hint.help) || '')}</p>
        <div class="row">${choice(allSc, all, all === undefined ? '(OpenClaw\'s default)' : '')}<button class="btn small primary" type="submit">Save</button></div></form>` : ''}
      ${cfg.hash && ownSc && choicesOf(ownSc.schema) ? `<form class="ap-card op-prof" data-path="${esc(own)}" data-reload="${esc(ownSc.reloadKind || '')}"><h4>Tool profile: ${esc(agentName(list.find(a => a.id === id) || { id }))}</h4><p class="hint">${esc((ownSc.hint && ownSc.hint.help) || '')}</p>
        <div class="row">${choice(ownSc, mine, `Same as all agents${all ? ` (${named(all)})` : ''}`)}<button class="btn small primary" type="submit">Save</button></div></form>` : ''}
    </div>
    <h4 class="ap-h">${eff ? `Tools in effect${eff.profile ? ` · ${esc(named(eff.profile))} profile` : ''}` : 'Tools it can have'} · ${count}</h4>
    ${((eff && eff.notices) || []).map(n => `<p class="hint${n.severity === 'warning' ? ' op-err' : ''}">${esc(n.message)}${n.servers && n.servers.length ? ` (${esc(n.servers.join(', '))})` : ''}</p>`).join('')}
    <input type="search" class="input op-search op-tsearch" placeholder="Search ${count} tools"><div class="op-tools"></div>
    <h4 class="ap-h">Plugins installed on the gateway · ${plugins.length}</h4>
    ${plug && plug.mutationAllowed === false ? '<p class="hint">This gateway\'s plugins are managed outside it (a read-only or managed configuration): change them on its machine.</p>' : ''}
    <input type="search" class="input op-search op-psearch" placeholder="Search ${plugins.length} plugins"><div class="op-list op-plugins"></div>`;
  const drawTools = q => {
    const t = (q || '').toLowerCase();
    el.querySelector('.op-tools').innerHTML = groups.map(g => {
      const rows = (g.tools || []).filter(x => !t || `${x.label} ${x.id} ${x.description}`.toLowerCase().includes(t));
      if (!rows.length) return '';
      return `<details class="op-tgroup"${t ? ' open' : ''}><summary><b>${esc(g.label || SOURCE[g.source] || g.id)}</b> <small>${rows.length}${g.pluginId ? ` · ${esc(g.pluginId)}` : ''}</small></summary><div class="op-list">${rows.map(x => `<div class="op-row"><span class="op-main"><b>${esc(x.label || x.id)}</b>${x.label && x.label !== x.id ? ` <code>${esc(x.id)}</code>` : ''}
        ${x.risk && x.risk !== 'low' ? ` <span class="tag${x.risk === 'high' ? ' warn' : ''}">${x.risk === 'high' ? 'High risk' : 'Medium risk'}</span>` : ''}${x.deniedBySession ? ' <span class="tag">Off in this session</span>' : ''}${x.optional ? ' <span class="tag">Optional</span>' : ''}
        <small>${esc(x.description || '')}${x.mcpServer ? ` · MCP server ${esc(x.mcpServer)}` : x.pluginId && !g.pluginId ? ` · ${esc(x.pluginId)}` : ''}</small></span></div>`).join('')}</div></details>`;
    }).join('') || '<p class="hint">No tools match.</p>';
  };
  const drawPlugins = q => {
    const t = (q || '').toLowerCase(), can = !plug || plug.mutationAllowed !== false;
    el.querySelector('.op-plugins').innerHTML = plugins.filter(p => !t || `${p.name} ${p.id} ${p.description}`.toLowerCase().includes(t)).map(p => {
      const [word, cls] = PLUGIN_STATE[p.state] || [words(p.state || ''), ''];
      return `<div class="op-row" data-id="${esc(p.id)}"><span class="op-main"><b>${esc(p.name || p.id)}</b> <span class="tag${cls}">${esc(word)}</span>
        <small>${esc(p.description || '')}</small><small>${esc(p.id)}${p.version ? ` · ${esc(p.version)}` : ''}${p.origin ? ` · ${esc(p.origin)}` : ''}</small></span>
        <span class="op-acts">${can ? `<button type="button" class="btn small" data-do="plugin">${p.enabled ? 'Switch off' : 'Switch on'}</button>` : ''}</span></div>`;
    }).join('') || '<p class="hint">No plugins match.</p>';
  };
  drawTools(''); drawPlugins('');
  el.querySelector('.op-tsearch').oninput = e => drawTools(e.target.value);
  el.querySelector('.op-psearch').oninput = e => drawPlugins(e.target.value);
  const pick = el.querySelector('.op-agent');
  if (pick) pick.onchange = () => { ctx.toolsAgent = pick.value; render('tools', el, ctx); };
  for (const f of el.querySelectorAll('.op-prof')) f.onsubmit = async e => {
    e.preventDefault();
    const path = f.dataset.path, v = f.querySelector('select').value, cur = at(cfg.config, path);
    if ((v || undefined) === cur) return ctx.toast('Nothing changed');
    if (!await ctx.confirm({ title: 'Change a tool profile', rows: [{ label: path, from: cur === undefined ? (path === own ? 'same as all agents' : '(default)') : named(cur), to: v ? named(v) : 'same as all agents', restart: f.dataset.reload === 'restart' }],
      note: f.dataset.reload === 'restart' ? 'It takes effect when the gateway restarts.' : 'It applies to the next run.' })) return;
    if (await act(ctx, e.submitter, () => ctx.call('config.patch', { raw: JSON.stringify(nest(path, v || null)), baseHash: cfg.hash, note: 'My Virtual World: tool profile' }), 'Tool profile changed')) render('tools', el, ctx);
  };
  wire(el, {
    plugin: async b => {
      const p = plugins.find(x => x.id === b.closest('.op-row').dataset.id), on = !p.enabled;
      let token = null, details = [];
      if (on) {
        const i = await ctx.call('plugins.inspect', { pluginId: p.id }).catch(e => { ctx.toast(e.message, 'bad'); return undefined; });
        if (i === undefined) return;
        const d = (i && i.declared) || {};
        // (its contracts name what it registers; those for its tools are its tools again)
        const contracts = Array.isArray(d.contracts) ? d.contracts.filter(c => !/^tools?:/.test(String(c))) : [];
        details = [['Tools', d.tools], ['Model providers', d.providers], ['Channels', d.channels], ['MCP servers', d.mcpServers], ['Hooks', d.hooks], ['Commands', d.cliCommands],
          ['Other registrations', contracts], ['Settings it marks dangerous', d.dangerousConfigFlags]].filter(([, v]) => Array.isArray(v) && v.length).map(([l, v]) => ({ label: l, items: v.map(String) }));
        const missing = ((i && i.credentials) || []).filter(c => c.status !== 'configured' && c.required).map(c => c.label);
        if (missing.length) details.push({ label: 'Needs credentials (set them in Settings)', items: missing });
        token = i && i.reviewToken;
      }
      if (!await ctx.confirm({ title: `${on ? 'Switch on' : 'Switch off'} ${p.name || p.id}`, rows: [{ label: p.id, from: on ? 'off' : 'on', to: on ? 'on' : 'off' }], details, yes: on ? 'Switch on' : 'Switch off',
        note: on ? (details.length ? 'What it declares: switching it on agrees to exactly this.' : 'It declares no tools, providers, channels or hooks.') : 'Its tools leave every agent.' })) return;
      let restart = false;
      if (await act(ctx, b, async () => { const r = await ctx.call('plugins.setEnabled', { pluginId: p.id, enabled: on, ...(on && token ? { acknowledgeCapabilities: { reviewToken: token } } : {}) }); restart = !!(r && r.restartRequired); }, null)) {
        ctx.toast(`${p.name || p.id}: ${on ? 'on' : 'off'}${restart ? ' — it takes effect when the gateway restarts' : ''}`, 'good');
        render('tools', el, ctx);
      }
    },
  });
}

// ------------------------------------------------------------------ Skills
async function skills(el, ctx) {
  const r = await ctx.call('skills.status');
  const list = (r.skills || []).slice().sort((a, b) => (b.eligible - a.eligible) || String(a.name).localeCompare(b.name));
  const draw = q => {
    const t = (q || '').toLowerCase();
    el.querySelector('.op-list').innerHTML = list.filter(s => !t || `${s.name} ${s.description}`.toLowerCase().includes(t)).map(s => {
      const missing = s.missing ? [...(s.missing.bins || []), ...(s.missing.anyBins || []), ...(s.missing.env || []), ...(s.missing.config || []), ...(s.missing.os || [])] : [];
      const state = s.disabled ? 'Off' : s.eligible ? 'Ready' : missing.length ? `Needs ${missing.slice(0, 3).join(', ')}` : s.blockedByAllowlist ? 'Not allowed' : 'Not ready';
      return `<div class="op-row" data-key="${esc(s.skillKey || s.name)}"><span class="ap-av" aria-hidden="true">${esc(s.emoji || '🧩')}</span>
        <span class="op-main"><b>${esc(s.name)}</b> <span class="tag${s.eligible && !s.disabled ? ' set' : ''}">${esc(state)}</span><small>${esc(s.description || '')}</small></span>
        <span class="op-acts"><label class="check"><input type="checkbox" data-do="toggle"${ctx.access === 'chat' || !ctx.supports('skills.update') ? ' disabled' : ''}${s.disabled ? '' : ' checked'}> On</label></span></div>`;
    }).join('') || '<p class="hint">No skills match.</p>';
  };
  el.innerHTML = `<input type="search" class="input op-search" placeholder="Search ${list.length} skills"><div class="op-list"></div>`;
  draw('');
  el.querySelector('.op-search').oninput = e => draw(e.target.value);
  el.onchange = async e => {
    const c = e.target.closest('[data-do="toggle"]'); if (!c) return;
    const key = c.closest('.op-row').dataset.key, on = c.checked;
    if (!await ctx.confirm({ title: `${on ? 'Switch on' : 'Switch off'} a skill`, rows: [{ label: key, from: on ? 'off' : 'on', to: on ? 'on' : 'off' }] })) { c.checked = !on; return; }
    if (!await act(ctx, null, () => ctx.call('skills.update', { skillKey: key, enabled: on }), `${key}: ${on ? 'on' : 'off'}`)) c.checked = !on;
    else { const s = list.find(x => (x.skillKey || x.name) === key); if (s) s.disabled = !on; }
  };
}

// ------------------------------------------------------------------ Automations
const scheduleText = s => {
  if (!s) return '';
  if (s.kind === 'every' && Number.isFinite(s.everyMs)) return `every ${span(s.everyMs)}`;
  if (s.kind === 'cron') return `${s.expr}${s.tz ? ` (${s.tz})` : ''}`;
  if (s.kind === 'at') return `once, ${new Date(s.at).toLocaleString()}`;
  return s.kind || '';
};
const managed = new Set();   // automations OpenClaw refused a change to (its own: it says so) — offered no switch again
async function automations(el, ctx) {
  const [r, status] = await Promise.all([ctx.call('cron.list', { includeDisabled: true, limit: 100, offset: ctx.jobPage || 0 }),
    ctx.call('cron.status').catch(() => null)]);   // (switched-off ones too: to be switched on again)
  const jobs = r.jobs || [];
  el.innerHTML = `<div class="oc-pager"><span>${status ? status.enabled ? 'Scheduler on' : 'Scheduler off' : 'Scheduler unavailable'} · ${esc(String(r.total ?? jobs.length))} jobs</span>
    ${ctx.jobPage ? '<button type="button" class="btn small" data-do="prev">Previous</button>' : ''}
    ${r.hasMore ? '<button type="button" class="btn small" data-do="more">Next</button>' : ''}</div>
    <div class="op-list">${jobs.map(j => `<div class="op-row" data-id="${esc(j.id)}">
      <span class="op-main"><b>${esc(j.displayName || j.name || j.id)}</b> <span class="tag${j.enabled ? ' set' : ''}">${j.enabled ? 'On' : 'Off'}</span>
        <small>${esc(scheduleText(j.schedule))}${j.agentId ? ` · ${esc(j.agentId)}` : ''}${j.nextRunAtMs ? ` · next ${until(j.nextRunAtMs)}` : ''}${j.lastRunAtMs ? ` · last ${ago(j.lastRunAtMs)} (${esc(j.lastRunStatus || '')})` : ''}</small>
        ${j.description ? `<small>${esc(String(j.description).replace(/^\[[^\]]*\]\s*/, ''))}</small>` : ''}${j.lastRunError ? `<small class="op-err">${esc(j.lastRunError)}</small>` : ''}</span>
      <span class="op-acts"><button type="button" class="btn small" data-do="history">History</button>${managed.has(j.id) ? '<span class="tag" title="OpenClaw keeps this automation itself">Managed by OpenClaw</span>' : `<button type="button" class="btn small" data-do="toggle">${j.enabled ? 'Switch off' : 'Switch on'}</button>`}<button type="button" class="btn small" data-do="run">Run now</button>
        ${j.declarationKey ? '' : '<button type="button" class="btn small danger" data-do="remove">Remove</button>'}</span></div>`).join('') || '<p class="hint">No automations.</p>'}</div>
    <p class="hint">Automations made by OpenClaw itself (heartbeats, memory) can be switched off but not removed.</p>`;
  const job = b => jobs.find(j => j.id === b.closest('.op-row').dataset.id);
  wire(el, {
    prev: () => { ctx.jobPage = Math.max(0, ctx.jobPage - 100); render('automations', el, ctx); },
    more: () => { ctx.jobPage = r.nextOffset ?? (ctx.jobPage || 0) + jobs.length; render('automations', el, ctx); },
    history: async b => {
      const j = job(b), row = b.closest('.op-row');
      if (row.nextElementSibling?.classList.contains('oc-runs')) { row.nextElementSibling.remove(); b.setAttribute('aria-expanded', 'false'); return; }
      const panel = document.createElement('div');
      panel.className = 'oc-runs'; row.after(panel); b.setAttribute('aria-expanded', 'true');
      panel.textContent = 'Loading recent runs…';
      try {
        const result = await ctx.call('cron.runs', { scope: 'job', id: j.id, limit: 20 });
        panel.innerHTML = '<strong>Last 20 runs</strong>' + ((result.entries || []).map(x => `<div>${esc(new Date(x.runAtMs || x.ts).toLocaleString())} · ${esc(x.status || 'unknown')} · ${esc(x.deliveryStatus || 'No delivery status')} ${Number.isFinite(x.durationMs) ? ' · ' + Math.round(x.durationMs/1000) + ' s' : ''}</div>`).join('') || '<p class="hint">No runs yet.</p>');
      } catch (err) { panel.textContent = err.message; }
    },
    toggle: async b => {
      const j = job(b);
      if (!await ctx.confirm({ title: `${j.enabled ? 'Switch off' : 'Switch on'} an automation`, rows: [{ label: j.displayName || j.name, from: j.enabled ? 'on' : 'off', to: j.enabled ? 'off' : 'on' }] })) return;
      const ok = await act(ctx, b, async () => {
        const send = rev => ctx.call('cron.update', { id: j.id, patch: { enabled: !j.enabled }, ...(rev ? { expectedConfigRevision: rev } : {}) });
        try { await send(j.configRevision); }
        catch (e) {
          if (/system-owned|cannot be edited/i.test(e.message)) managed.add(j.id);
          // A revision mismatch requires the person to review the latest job first.
          throw e;
        }
      }, 'Saved');
      render('automations', el, ctx);
      void ok;
    },
    run: async b => {
      const j = job(b);
      if (!await ctx.confirm({ title: 'Run this job now?', rows: [{ label: j.displayName || j.name, from: scheduleText(j.schedule), to: 'Start immediately' }], note: 'This may deliver messages to the configured recipients.', yes: 'Run now' })) return;
      if (await act(ctx, b, async () => {
        const r = await ctx.call('cron.run', { id: j.id, mode: 'force' });
        if (r?.ok === false || r?.ran === false) throw new Error(r.reason || 'OpenClaw did not start this job.');
      }, 'Run requested')) setTimeout(() => { if (el.isConnected) render('automations', el, ctx); }, 1500);
    },
    remove: async b => {
      const j = job(b);
      if (!await ctx.confirm({ title: 'Remove an automation?', rows: [{ label: j.displayName || j.name, from: scheduleText(j.schedule), to: 'removed' }], danger: true })) return;
      if (await act(ctx, b, () => ctx.call('cron.remove', { id: j.id, ...(j.configRevision ? { expectedConfigRevision: j.configRevision } : {}) }), 'Removed')) render('automations', el, ctx);
    },
  });
}

// ------------------------------------------------------------------ Approvals
const POLICY = { security: { label: 'Commands allowed', options: { deny: 'None', allowlist: 'Only the allowed ones', full: 'All' } },
  ask: { label: 'Ask first', options: { off: 'Never', 'on-miss': 'When not on the allowed list', always: 'Every time' } },
  askFallback: { label: 'When nobody answers', options: { deny: 'Deny', allowlist: 'Allow only the allowed ones', full: 'Allow' } } };
async function approvals(el, ctx) {
  const read = method => ctx.call(method).catch(error => ({ failed: error.message }));
  const [pending, plugin, pol, grants, history] = await Promise.all([read('exec.approval.list'), read('plugin.approval.list'),
    ctx.access === 'chat' ? {} : read('exec.approvals.get'), read('exec.approval.grants.list'), read('approval.history')]);
  const requests = value => Array.isArray(value) ? value : value.approvals || value.pending || [];
  const list = [...requests(pending).map(x => ({ ...x, kind: 'exec' })), ...requests(plugin).map(x => ({ ...x, kind: 'plugin' }))];
  const decisions = Array.isArray(history) ? history : history.entries || history.items || history.history || [];
  const failures = [pending.failed && 'Command requests', plugin.failed && 'Plugin requests', grants.failed && 'Grants', history.failed && 'History'].filter(Boolean);
  const gl = Array.isArray(grants) ? grants : (grants && grants.grants) || [];
  const cur = { ...(pol.resolvedDefaults || {}), ...((pol.file && pol.file.defaults) || {}) };
  el.innerHTML = `${failures.length ? `<p class="oc-notice">Unavailable: ${failures.join(', ')}</p>` : ''}<h4 class="ap-h">Waiting now</h4><div class="op-list">${list.map(a => { const r = a.request || {};
    return `<div class="op-row" data-kind="${a.kind}" data-id="${esc(a.id)}"><span class="op-main"><b>${esc(r.agentId || 'An agent')} wants to run</b><code class="cw-appr-cmd">${esc(r.command || r.title || r.description || r.pluginId || a.kind)}</code><small>${esc(r.cwd || '')}${a.createdAtMs ? ` · ${ago(a.createdAtMs)}` : ''}</small></span>
      <span class="op-acts">${(r.allowedDecisions || a.allowedDecisions || ['allow-once', 'deny']).filter(d => ['allow-once','allow-always','deny'].includes(d)).map(d => `<button type="button" class="btn small${d === 'deny' ? ' danger' : d === 'allow-once' ? ' primary' : ''}" data-do="answer" data-d="${esc(d)}">${esc({ 'allow-once': 'Allow once', 'allow-always': 'Always allow', deny: 'Deny' }[d] || d)}</button>`).join('')}</span></div>`; }).join('') || (pending.failed || plugin.failed ? '<p class="hint">Could not check all requests.</p>' : '<p class="hint">Nothing is waiting.</p>')}</div>
    <h4 class="ap-h">Recent decisions</h4>
    <div class="op-list">${decisions.slice(0,30).map(d => `<div class="op-row"><span class="op-main"><b>${esc(d.presentation?.title || d.title || d.request?.title || d.presentation?.kind || d.kind || 'Request')}</b><small>${esc(d.agentId || d.request?.agentId || d.presentation?.kind || '')} · ${ago(d.resolvedAtMs || d.createdAtMs || d.ts)}</small></span><span class="tag">${esc(d.decision || d.status || 'Closed')}</span></div>`).join('') || '<p class="hint">No decisions to display.</p>'}</div>
    <h4 class="ap-h">Commands on the gateway's machine</h4>
    <form class="op-policy">${Object.entries(POLICY).map(([k, p]) => `<label>${esc(p.label)}<select class="input" data-k="${k}">${Object.entries(p.options).map(([v, l]) => `<option value="${v}"${cur[k] === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`).join('')}
      <div class="row"><button class="btn primary" type="submit">Save</button></div></form>
    <p class="hint">The gateway's own settings may ask more often (Settings → Tools → exec): the stricter one wins.</p>
    ${gl.length ? `<h4 class="ap-h">Always allowed</h4><div class="op-list">${gl.map(g => `<div class="op-row" data-id="${esc(g.id || g.grantId)}"><span class="op-main"><b>${esc(g.command || g.pattern || g.id)}</b><small>${esc(g.agentId || '')}${g.expiresAtMs ? ` · until ${new Date(g.expiresAtMs).toLocaleDateString()}` : ''}</small></span>
      <span class="op-acts"><button type="button" class="btn small danger" data-do="revoke">Revoke</button></span></div>`).join('')}</div>` : ''}`;
  wire(el, {
    answer: async b => {
      const { id, kind } = b.closest('.op-row').dataset, decision = b.dataset.d;
      if (decision === 'allow-always' && !await ctx.confirm({ title: 'Always allow this request?', rows: [{ label: kind, from: 'Ask first', to: 'Always allow' }] })) return;
      if (await act(ctx, b, () => ctx.call(kind === 'plugin' ? 'plugin.approval.resolve' : 'exec.approval.resolve', { id, decision }), 'Answered')) render('approvals', el, ctx);
    },
    revoke: async b => {
      const id = b.closest('.op-row').dataset.id;
      if (!await ctx.confirm({ title: 'Revoke a standing permission?', rows: [{ label: id, from: 'always allowed', to: 'asks again' }] })) return;
      if (await act(ctx, b, () => ctx.call('exec.approval.grants.revoke', { id }), 'Revoked')) render('approvals', el, ctx);
    },
  });
  // Never round-trip a truncated or masked allowlist when changing defaults.
  if (!pol.hash || !pol.file || ctx.access === 'chat' || JSON.stringify(pol.file).includes('"secret":true') ||
      Object.values(pol.file.agents || {}).some(a => a.allowlist?.length >= 500)) {
    el.querySelector('.op-policy').textContent = 'Policy editor unavailable for this connection.';
    return;
  }
  el.querySelector('.op-policy').onsubmit = async e => {
    e.preventDefault();
    const next = Object.fromEntries([...el.querySelectorAll('.op-policy select')].map(s => [s.dataset.k, s.value]));
    const rows = Object.entries(next).filter(([k, v]) => v !== cur[k]).map(([k, v]) => ({ label: POLICY[k].label, from: POLICY[k].options[cur[k]] || cur[k] || '(default)', to: POLICY[k].options[v] }));
    if (!rows.length) return ctx.toast('Nothing changed');
    if (!await ctx.confirm({ title: 'Change how commands are approved', rows })) return;
    const file = { ...(pol.file || { version: 1 }), version: 1, defaults: { ...((pol.file && pol.file.defaults) || {}), ...Object.fromEntries(Object.entries(next).filter(([k,v]) => v !== cur[k])) } };
    delete file.socket;
    if (await act(ctx, e.submitter, () => ctx.call('exec.approvals.set', { file, baseHash: pol.hash }), 'Saved')) render('approvals', el, ctx);
  };
}

// ------------------------------------------------------------------ Settings (drawn from OpenClaw's own description)
const at = (o, path) => path.split('.').reduce((v, k) => (v === undefined || v === null ? undefined : v[k]), o);
function nest(path, value) { return path.split('.').reduceRight((v, k) => ({ [k]: v }), value); }
const lookup = (ctx, path) => ctx.call('config.schema.lookup', { path });
const words = key => String(key).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^\w/, c => c.toUpperCase()).replace(/ (\w)/g, (m, c) => ` ${c.toLowerCase()}`);
import { settings } from './openclaw-settings.js';
export { h };
