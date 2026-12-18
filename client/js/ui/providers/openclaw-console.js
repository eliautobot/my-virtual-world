// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Manager-only, provider-scoped OpenClaw views. Never infer a native session from a title or an agent's latest chat.
import { canMove, movePanel, manager } from './openclaw-projects.js';
import { branchPanel } from './openclaw-branches.js';
import { publicationPanel } from './openclaw-publication.js';
import { leaveFile, workspace } from './openclaw-workspace.js';
import { esc } from '../../core/util.js';

const safe = v => esc(String(v ?? ''));
const count = n => Number.isFinite(n) ? n.toLocaleString() : '—';
const date = n => n ? new Date(n).toLocaleString() : '—';
const empty = text => `<p class="hint">${safe(text)}</p>`;
const error = e => `<p role="alert" class="op-err">${safe(e.message)}</p>`;
const item = (name, detail, status = '') => `<div class="op-row"><div class="op-main"><b>${safe(name)}</b><small>${safe(detail)}</small></div>${status ? `<span class="tag">${safe(status)}</span>` : ''}</div>`;
const block = (title, body) => `<h4 class="ap-h">${safe(title)}</h4><div class="op-list">${body}</div>`;
const button = (text, action, kind = '') => `<button type="button" class="btn small ${kind}" data-op="${action}">${safe(text)}</button>`;
const asName = s => s.label || s.title || s.displayName || s.derivedTitle || s.key;

export async function sessions(el, ctx) {
  const agents = await ctx.call('agents.list').catch(() => ({}));
  el.innerHTML = `<form class="oc-search">
    <input type="search" class="input" maxlength="200" placeholder="Search titles and keys" aria-label="Search sessions">
    <select class="input" name="agent" aria-label="Agent"><option value="">All agents</option>${(agents.agents || []).map(a => `<option value="${safe(a.id)}">${safe(a.identity?.name || a.name || a.id)}</option>`).join('')}</select>
    <select name="archive" class="input" aria-label="Show sessions"><option value="Active">Active</option><option value="Archived">Archived</option><option value="All">All</option></select>
    <select class="input" name="pinned" aria-label="Pin filter"><option value="">All pins</option><option value="yes">Pinned</option><option value="no">Not pinned</option></select>
    <button class="btn small primary" type="submit">Search</button></form>
    <div class="oc-catalog"></div>`;
  const form = el.querySelector('form'), box = el.querySelector('.oc-catalog');
  // A slow or unavailable project registry must not block the chat list.
  if (manager(ctx) && ctx.supports('projects.list')) {
    ctx.call('project.catalog').then(({projects})=>{
      if (!form.isConnected || !projects?.length) return;
      form.querySelector('button').insertAdjacentHTML('beforebegin',`<select class="input" name="project" aria-label="Filter by project" data-applied="">
        <option value="">All projects</option>${projects.map(p=>`<option value="${safe(p.id)}">${safe(p.name)} · ${safe(p.id)}</option>`).join('')}</select>`);
    }).catch(()=>{ /* Sessions are still available without this optional filter. */ });
  }
  let seq = 0, offset = 0;
  const limit = 25;
  async function draw(page = 0) {
    if (!leaveFile(box)) {
      for (const field of form.querySelectorAll('select')) field.value = field.dataset.applied;
      return;
    }
    for (const field of form.querySelectorAll('select')) field.dataset.applied = field.value;
    const n = ++seq, search = form.querySelector('input').value.trim(), agentId = form.elements.agent.value;
    const projectId = form.elements.project?.value, pin = form.elements.pinned.value;
    const archived = [false, true, 'all'][form.elements.archive.selectedIndex];
    box.innerHTML = empty('Reading sessions…');
    try {
      const result = await ctx.call('sessions.list', { limit, offset: page, archived, includeDerivedTitles: true,
        ...(projectId ? {projectId} : {}), ...(pin ? {pinned:pin === 'yes'} : {}),
        ...(search ? { search } : {}), ...(agentId ? { agentId } : {}) });
      if (n !== seq) return;
      const rows = result.sessions || [];
      offset = page;
      const next = result.nextOffset ?? (page + rows.length);
      const more = next > page && (result.hasMore ?? next < result.totalCount);
      const can = ctx.access !== 'chat' && ctx.supports('sessions.patch');
      box.innerHTML = `<div class="oc-pager"><span>${rows.length ? `${page + 1}–${page + rows.length}${result.totalCount != null ? ' of ' + count(result.totalCount) : ''}` : 'No matching sessions'}</span>
        ${page ? button('Previous','prev') : ''}${more ? button('Next','next') : ''}</div>
        <div class="op-list">${rows.map((s,i) => {
          const main = s.isMain || /^(?:agent:[^:]+:)?(?:main|global|unknown)$/i.test(s.key);
          const busy = s.hasActiveRun || s.inFlightRun || s.activeRunIds?.length || ['running','queued'].includes(s.status);
          const edit = can && s.agentId && s.sessionId && !busy;
          const top = edit && !s.archived && (!s.spawnedBy || s.sidebarRoot);
          const asleep = Number.isSafeInteger(s.snoozedUntil) && s.snoozedUntil > Date.now();
          const badges = [asleep && 'Snoozed', main && 'Main', busy && 'Working', s.archived && 'Archived', s.pinned && 'Pinned', s.unread && 'Unread'].filter(Boolean);
          return `<div class="oc-entry" data-row="${i}"><div class="op-row"><span class="op-main"><b>${safe(asName(s))}</b>
            ${badges.map(v => `<span class="tag">${v}</span>`).join(' ')}
            <small>${safe([s.agentId, s.model, s.thinkingLevel, s.updatedAt && date(s.updatedAt)].filter(Boolean).join(' · '))}</small></span>
            <span class="op-acts">${s.agentId && !s.archived ? button('Open','open','primary') : ''}
            ${button('Details','detail')}${edit && !main ? button(s.archived ? 'Restore' : 'Archive','archive') : ''}</span></div>
            <div class="oc-detail" hidden>
              <code>${safe(s.key)}</code>
              ${asleep ? empty('Snoozed until ' + date(s.snoozedUntil)) : ''}
              ${s.projectId ? empty('OpenClaw project: ' + s.projectId) : ''}
              <p class="hint">${safe(s.classification || s.kind)} · ${count(s.totalTokens)} tokens · ${count(s.contextTokens)} context</p>
              <div class="oc-buttons">${edit && !s.archived && ctx.supports('models.list') ? button('Runtime…', 'runtime') : ''}${top ? button(s.pinned ? 'Unpin' : 'Pin', 'pin') + button(asleep ? 'Wake' : 'Snooze…','snooze') : ''}${edit ? button(s.unread ? 'Mark read' : 'Mark unread','unread') : ''}
              ${!main && canMove(ctx,s) ? button('Move to project…','move') : ''}
              ${ctx.access === 'full' && s.agentId && s.sessionId && !main && !busy && ctx.supports('sessions.delete') ? button('Delete…','del','danger') : ''}</div>
              ${s.agentId ? `<div class="oc-buttons">${[['files','Files','sessions.files.list'],['changes','Changes','sessions.diff'],['processes','Processes','sessions.processes.list'],['branches','Branches','sessions.branches.list'],['publication','GitHub','sessions.github.readiness']].filter(([, ,m])=>ctx.supports(m)).map(([id,label])=>button(label,id)).join('')}</div><div class="oc-results"></div>` : ''}
            </div></div>`;
        }).join('')}</div>${more ? `<div class="oc-pager">${button('Next page','next')}</div>` : ''}`;
      box.onclick = async e => {
        const b = e.target.closest('[data-op]'), action = b?.dataset.op;
        if (!action || n !== seq) return;
        if (action === 'prev' || action === 'next') return draw(action === 'prev' ? Math.max(0, page - limit) : next);
        const entry = b.closest('.oc-entry'), s = rows[Number(entry.dataset.row)], details = entry.querySelector('.oc-detail');
        if (action === 'open') { if (leaveFile(box)) return ctx.openChat(s.agentId, s.key); return; }
        if (action === 'detail') { details.hidden = !details.hidden; b.setAttribute('aria-expanded', String(!details.hidden)); return; }
        const target = { key: s.key, agentId: s.agentId };
        if (['files','changes','processes','branches','publication','move'].includes(action)) {
          if (!leaveFile(details)) return;
          const panel = details.querySelector('.oc-results');
          if (action === 'move') {
            if (!canMove(ctx,s)) return ctx.toast('Refresh Sessions to see the current project.');
            return movePanel(panel,ctx,s,()=>{ b.hidden=true; });
          }
          if (action === 'branches' && manager(ctx) && s.sessionId) return branchPanel(panel,ctx,s);
          if (action === 'publication') return publicationPanel(panel,ctx,s);
          return workspace(panel,ctx,s,action);
        }
        if (action === 'runtime' && !leaveFile(details)) return;
        if (action !== 'runtime' && box.querySelector('.oc-editor[data-dirty="true"]')) return ctx.toast('Save or discard your file edits first.');
        if (ctx.access === 'chat' || !s.sessionId) return;
        const guards = { ...target, expectedSessionId: s.sessionId, ...(typeof s.lifecycleRevision === 'string' ? { expectedLifecycleRevision: s.lifecycleRevision } : {}) };
        if (action === 'snooze') {
          const sleeping = s.snoozedUntil > Date.now();
          const view = details.querySelector('.oc-results');
          const apply = async minutes=>{
            const wake = minutes ? Date.now() + minutes * 60000 : null;
            const changed = 'OpenClaw did not confirm the wake time. Refresh Sessions before retrying.';
            if (!await ctx.confirm({title:sleeping ? 'Wake this chat?' : 'Snooze this chat?',yes:sleeping ? 'Wake' : 'Snooze',
              rows:[{label:asName(s),from:sleeping ? date(s.snoozedUntil) : 'Active',to:wake ? date(wake) : 'Active'}],
              note:'This changes visibility in OpenClaw. It does not stop work or schedule a message.'}) || n!==seq || !b.isConnected) return;
            b.disabled=true;
            try {
              const r=await ctx.call('sessions.patch',{...guards,snoozedUntil:wake});
              if (!r.ok || r.key!==s.key || r.entry?.sessionId!==s.sessionId || (r.entry.snoozedUntil ?? null)!==wake) throw new Error(changed);
              ctx.toast(sleeping ? 'Chat awake' : 'Chat snoozed','good');
              if (n===seq) await draw(offset);
            } catch (err) { ctx.toast(err.message,'bad'); }
            finally { b.disabled=false; }
          };
          if (sleeping) return apply(null);
          view.innerHTML='<form class="oc-runtime"><label>Snooze for<select name="minutes" class="input"><option value="60">1 hour</option><option value="240">4 hours</option><option value="1440">1 day</option><option value="10080">1 week</option></select></label><button class="btn small primary" type="submit">Review snooze</button></form>';
          view.firstElementChild.onsubmit=e=>{ e.preventDefault(); if (!b.disabled) apply(Number(e.target.elements.minutes.value)); };
          return;
        }
        if (action === 'runtime') {
          const host = details.querySelector('.oc-results');
          host.innerHTML = '<div></div>';
          const view = host.firstElementChild;
          view.onclick = ev => ev.stopPropagation();
          view.textContent = 'Reading model options…';
          try {
            const catalog = await ctx.call('models.list', { agentId: s.agentId, sessionKey: s.key });
            const model = (catalog.models || []).find(m => m.id === s.model && m.provider === s.modelProvider && m.available !== false);
            const opts = [ ['responseUsage', 'Usage in replies', [['off','Off'],['tokens','Token counts'],['full','Full usage']]] ];
            if (model?.supportsFastMode) opts.push(['fastMode', 'Fast mode', [[true,'On'],[false,'Off']]]);
            if (model?.contextWindows?.length) opts.push(['contextWindow','Context window',model.contextWindows.map(x=>[x.id,x.label || x.id])]);
            view.innerHTML = `<form class="oc-runtime"><h4 data-i18n>Session runtime</h4>${opts.map(([prop,label,values]) =>
              `<label>${label}<select name="${prop}" class="input"><option value="">Keep current${s[prop] != null ? ' · ' + safe(s[prop]) : ''}</option>
              <option value="-1">Inherit default</option>${values.map(([,name],i)=>`<option value="${i}">${safe(name)}</option>`).join('')}</select></label>`).join('')}
              <button type="submit" class="btn small primary">Review changes</button></form>`;
            view.querySelector('form').onsubmit = async ev => {
              ev.preventDefault();
              const patch = {}, rows = [];
              for (const [prop,label,values] of opts) {
                const v = ev.target.elements[prop].value;
                if (v === '') continue;
                patch[prop] = v === '-1' ? null : values[Number(v)][0];
                rows.push({ label, from:String(s[prop] ?? 'current'), to:v === '-1' ? 'Inherit default' : values[Number(v)][1] });
              }
              if (!rows.length) return ctx.toast('Select a change first.');
              if (!await ctx.confirm({ title:'Change this session only?', rows, note:asName(s) }) || n !== seq || !view.isConnected) return;
              const submit = ev.target.querySelector('button');
              submit.disabled = true;
              try {
                const r = await ctx.call('sessions.patch', { ...guards, ...patch });
                if (!r.ok || !r.entry || r.key !== s.key) throw new Error('No matching session confirmation. Refresh and check its settings.');
                ctx.toast('Session updated','good');
                if (n === seq) await draw(offset);
              } catch (err) { ctx.toast(err.message,'bad'); }
              finally { submit.disabled = false; }
            };
          } catch (err) { view.innerHTML = error(err); }
          return;
        }
        const del = action === 'del', field = { pin: 'pinned', unread: 'unread', archive: 'archived' }[action];
        if (!del && !field) return;
        const label = b.textContent.replace('…','');
        if (!await ctx.confirm({ title: label + ' in OpenClaw?', danger: del, yes: label,
          rows: [{ label: asName(s), from: s.agentId, to: del ? 'Delete session and transcript' : label }],
          note: del ? 'This cannot be undone.' : 'Changes also appear in the native OpenClaw UI.' }) || n !== seq) return;
        b.disabled = true;
        try {
          const result = await ctx.call(del ? 'sessions.delete' : 'sessions.patch', del ? { ...guards, deleteTranscript: true } : { ...guards, [field]: !s[field] });
          if (result.key !== s.key || (del ? result.deleted !== true : !result.ok || !result.entry)) throw new Error('OpenClaw did not confirm the change. Refresh and check this session.');
          ctx.toast(del ? 'Session deleted' : 'Session updated','good');
          if (n === seq) await draw(rows.length === 1 && (del || field === 'archived') ? Math.max(0, offset - limit) : offset);
        } catch (err) { ctx.toast(err.message, 'bad'); }
        finally { b.disabled = false; }
      };
    } catch (err) { if (n === seq) box.innerHTML = error(err); }
  }
  form.onsubmit = e => { e.preventDefault(); draw(); };
  form.onchange = e => { if (e.target.matches('select')) draw(); };
  await draw();
}

export async function channels(el, ctx) {
  const r = await ctx.call('channels.status', { probe: false });
  const keys = [...new Set([...(r.channelOrder || []), ...Object.keys(r.channelAccounts || {}), ...Object.keys(r.channels || {})])];
  el.innerHTML = empty('Last known state. Refresh reads the gateway without sending test messages.') +
    keys.map(k => {
      const accounts = r.channelAccounts?.[k] || [], names = r.channelLabels || {};
      return block(names[k] || k, (accounts.length ? accounts : [r.channels?.[k] || {}]).map(a => item(a.name || a.accountId || k,
        [a.enabled === false ? 'Disabled' : a.configured === false ? 'Not configured' : 'Configured', a.lastInboundAt && 'Last inbound: ' + date(a.lastInboundAt), a.lastError && 'Channel reported an error'].filter(Boolean).join(' · '),
        a.connected === true ? 'Connected' : a.connected === false ? 'Disconnected' : a.running === true ? 'Running' : a.running === false ? 'Stopped' : 'Unknown')).join(''));
    }).join('') + (!keys.length ? empty('No channels reported.') : '');
}

export async function devices(el, ctx) {
  const [nodes, devices] = await Promise.allSettled([ctx.call('node.list'), ctx.call('device.pair.list')]);
  const rows = (list, label) => (list || []).map(a => item(a.displayName || a.clientId || a.deviceId || a.nodeId,
    [a.platform, (a.roles || []).join(', ') || a.role, a.version].filter(Boolean).join(' · '),
    label || (a.connected ? 'Online' : 'Offline'))).join('') || empty('None reported.');
  el.innerHTML = block('Nodes', nodes.status === 'fulfilled' ? rows(nodes.value.nodes) : error(nodes.reason)) +
    (devices.status === 'fulfilled' ? block('Pairing requests', rows(devices.value.pending, 'Pending')) + block('Paired devices', rows(devices.value.paired, 'Paired')) : block('Pairing inventory', error(devices.reason)));
}

export async function usage(el, ctx) {
  const [status, cost] = await Promise.allSettled([ctx.call('usage.status'), ctx.call('usage.cost', { days: 30 })]);
  const totals = cost.value?.totals;
  const money = x => Number.isFinite(x) ? '$' + x.toFixed(2) : 'Not reported';
  el.innerHTML = block('Last 30 days', cost.status === 'rejected' ? error(cost.reason) : !totals ? empty('No estimate available.') :
    item('Estimated cost', 'Usage reported by this gateway, not an invoice.', money(totals.totalCost)) +
    item('Tokens', count(totals.input) + ' input · ' + count(totals.output) + ' output', count(totals.totalTokens))) +
    block('Provider limits', status.status === 'rejected' ? error(status.reason) : (status.value.providers || []).map(p =>
      item(p.displayName || p.provider, (p.windows || []).map(w => [w.label, Number.isFinite(w.usedPercent) ? w.usedPercent + '% used' : '', w.resetAt && 'resets ' + date(w.resetAt)].filter(Boolean).join(' ')).join(' · ') || (p.error ? 'Usage unavailable' : 'No limit reported'), p.plan)).join('') || empty('No providers reported.'));
}

export async function maintenance(el, ctx) {
  const { stability:s, backups:b, updates:u } = await ctx.call('system.maintenance');
  const size = n => Number.isFinite(n) ? Math.round(n / 1048576).toLocaleString() + ' MiB' : 'Not reported';
  const group = (heading, data, body) => block(heading, data && !data.unavailable ? body() : empty(data?.unavailable || 'Unavailable.'));
  el.innerHTML = empty('Read only. Refresh to get a new report. No backup, restart or update is triggered here.') +
    group('Gateway stability', s, () =>
      item('Diagnostic events retained', 'These events cover the gateway’s recent history, not its entire lifetime.', count(s.retained)) +
      item('Memory pressure', 'Peak reported process memory: ' + size(s.maxMemory), count(s.pressure) + ' events') +
      item('Large payloads', count(s.rejected) + ' rejected · ' + count(s.truncated) + ' truncated', count(s.large))) +
    group('Backups', b, () =>
      item('Schedules', b.next ? 'Next scheduled backup: ' + date(b.next) : 'No upcoming time reported.', count(b.enabled) + ' / ' + count(b.total) + ' enabled') +
      (b.targets.map((x,i) => item(x.kind + ' · Target ' + (i+1),
        'Last attempt: ' + date(x.latest) + ' · Last success: ' + date(x.lastOK) + ' · ' + size(x.bytes),
        x.pushFailed ? 'Upload failed' : x.status)).join('') || empty('No backup results recorded.'))) +
    group('Last 10 update runs', u, () => u.runs.map(r => item(date(r.date),r.trigger + ' · ' + r.phase,r.status)).join('') || empty('No update runs recorded.'));
}

export async function profiles(el,ctx) {
  if (!manager(ctx)) {
    el.innerHTML=empty('Only Full connections with gateway admin access can view profiles.');
    return;
  }
  const {profiles:rows}=await ctx.call('profile.list');
  const source = {assigned:'Assigned role',githubLogin:'GitHub assignment',default:'Gateway default'};
  el.innerHTML=empty('OpenClaw profiles are separate from world accounts. Roles are read-only. Unnamed, private or duplicate names must be managed in OpenClaw.') +
    block('Gateway profiles',rows.map((p,i)=>`<div class="op-row"><div class="op-main">
      <b>${safe(p.name || 'Name unavailable')}</b><small>${safe(p.role || 'No effective role reported')} · ${safe(source[p.source] || 'Source not reported')}</small>
      </div>${p.choice && ctx.supports('users.setDisplayName') ? `<button type="button" data-profile="${i}" class="btn small">Edit name…</button>` : ''}</div>`).join('') || empty('No profiles reported.'));
  for (const b of el.querySelectorAll('[data-profile]')) b.onclick=()=>{
    const p=rows[Number(b.dataset.profile)], row=b.parentElement;
    if (row.querySelector('form')) return;
    if (el.querySelector('form')) return ctx.toast('Finish editing the current profile first.');
    row.insertAdjacentHTML('beforeend',`<form class="oc-runtime"><label>Display name<input class="input" maxlength="128" required value="${safe(p.name)}"></label>
      <div class="oc-buttons"><button type="submit" class="btn small primary">Review</button><button type="button" class="btn small">Cancel</button></div>
      <small role="status"></small></form>`);
    const form=row.querySelector('form'), input=form.querySelector('input'), status=form.querySelector('small');
    form.querySelector('[type=button]').onclick=()=>form.remove();
    input.select();
    form.onsubmit=async e=>{
      e.preventDefault();
      const name=input.value.trim();
      if (!name || name===p.name || input.disabled) return;
      input.disabled=form.querySelector('[type=button]').disabled=true;
      try {
        if (!await ctx.confirm({title:'Change the OpenClaw display name?',rows:[{label:'Profile',from:p.name,to:name}],
          note:'Other OpenClaw users may see this name. Permissions and sign-in details are unchanged.',yes:'Change name'}) || !form.isConnected) return;
        status.textContent='Saving…';
        const r=await ctx.call('profile.rename',{choice:p.choice,name});
        if (!r.verified) throw new Error('Name not verified. Refresh Profiles before retrying.');
        status.textContent='Name verified. Refresh to see the new name.';
        ctx.toast('Display name verified','good');
        if (form.isConnected) await profiles(el,ctx).catch(()=>{});
      } catch (err) { status.textContent=err.message; }
      finally { input.disabled=form.querySelector('[type=button]').disabled=false; }
    };
  };
}
