// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Standard External Services or the explicitly enabled Agent Zero user API extension.
import { esc } from '../../core/util.js';

export const TABS = Object.freeze([
  { id: 'assistant', label: 'Assistant', icon: '🤖' },
  { id: 'contexts', label: 'Contexts', icon: '💬' },
]);
const button = (action, label, primary = false) =>
  `<button class="btn small${primary ? ' primary' : ''}" type="button" data-action="${action}">${label}</button>`;
const fact = (label, value) => `<div class="kv2"><span>${label}</span><b>${esc(value)}</b></div>`;

function assistant(ctx) {
  const { profile, project, lifetime = 24 } = ctx.defaults || {};
  return `<h3>${esc(ctx.connectionLabel || 'Agent Zero')}</h3>
    <section class="ap-card">
      <h4 data-i18n>Chat with Agent Zero</h4>
      <p class="hint">Open this desk to continue a conversation or start a new chat. Already have an Agent Zero context ID? Look it up to resume that chat here.</p>
      <div class="ap-cmd">${button('chat', 'Open chat', true)}${button('contexts', 'Find a context')}</div>
    </section>
    <section class="ap-card">
      <h4 data-i18n>Connection defaults</h4>
      ${fact('Agent profile', profile || 'Agent Zero default')}
      ${fact('Project', project || 'None selected')}
      ${fact('Context lifetime', lifetime + (Number(lifetime) === 1 ? ' hour' : ' hours'))}
      <p class="hint">Profile and project apply to new contexts only. Each message you send sets the context lifetime in Agent Zero, including in an existing chat.</p>
      <div class="ap-cmd">${button('connection', 'Connection settings')}</div>
    </section>
    ${ctx.defaults?.enhanced === 'on'
      ? `<section class="ap-card"><h4 data-i18n>Enhanced controls</h4><p class="hint">Live response updates and Stop are available in chat. Select a saved preset in the chat model picker. Presets can also switch utility, vision and embedding models for that chat.</p><div data-native>Checking Agent Zero…</div></section>`
      : `<p class="hint">Standard access: new chats return the reply when complete. Existing chats can also show live response updates when Agent Zero provides them. Use Agent Zero itself to stop a turn.</p>
        <details class="ap-card"><summary>Enable enhanced controls</summary><p class="hint">On a trusted, private Agent Zero v2.16 server, the operator can install the MVO extension (integrations/agent-zero/mvo.py → usr/api/mvo.py). This grants your External Services key access to user chat lists, profiles and presets. Then select Enhanced in Connection and test access.</p></details>`}`;
}

function summary(data) {
  const activity = data.items.slice().reverse().map(item => {
    const when = Number.isFinite(item.timestamp) ? new Date(item.timestamp * 1000) : null;
    const time = when && Number.isFinite(when.getTime()) ? when.toLocaleString() : '';
    return `<div class="op-row"><div class="op-main"><b>${esc(item.heading || item.type || 'Activity')}</b>
      <small>${esc([item.heading && item.type, time].filter(Boolean).join(' · '))}</small></div></div>`;
  }).join('');
  return `<section class="ap-card">
      <h4 data-i18n>Context found</h4>
      <div class="ap-cmd"><code>${esc(data.id)}</code></div>
      ${fact('Progress', data.active ? 'Active' : 'No active progress reported')}
      ${fact('Log entries', data.total)}
      <div class="ap-cmd">${button('open', 'Open this chat', true)}</div>
    </section>
    <h4 data-i18n>Recent activity</h4>
    <p class="hint">${activity ? 'Showing ' + esc(data.returned) + ' of ' + esc(data.total) + ' entries, newest first.' : 'No activity to show.'}</p>
    <div class="op-list">${activity}</div>`;
}

function contexts(root, ctx) {
  root.innerHTML = `<h3 data-i18n>Find a context</h3>
    <form class="ap-card" novalidate>
      <label for="a0-context"><b>Agent Zero context ID</b></label>
      <p class="hint" id="a0-how">Paste the exact context_id from Agent Zero. ${ctx.defaults?.enhanced === 'on' ? 'Or select a recent user chat below.' : 'Standard access cannot list all chats.'} If the first reply was interrupted, check Agent Zero before sending again. Open the original ID here to resume it, or choose New chat at the desk to start separately.</p>
      <div class="ap-cmd">
        <input id="a0-context" class="input" style="flex:1 1 170px;min-width:0;max-width:100%" autocomplete="off"
          autocapitalize="none" autocorrect="off" spellcheck="false" aria-describedby="a0-how" required>
        <button type="submit" class="btn small primary">Look up</button>
      </div>
    </form>
    <div role="status" aria-live="polite"></div>
    ${ctx.defaults?.enhanced === 'on' ? '<section class="ap-card"><h4 data-i18n>Recent user chats</h4><div data-native></div></section>' : ''}`;
  const input = root.querySelector('input'), submit = root.querySelector('button');
  const result = root.querySelector('[role="status"]');
  let generation = 0;
  input.oninput = () => {
    generation++;
    submit.textContent = 'Look up';
    submit.disabled = false;
    result.replaceChildren();
    input.removeAttribute('aria-invalid');
  };
  root.querySelector('form').onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const id = input.value.trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
      input.setAttribute('aria-invalid', 'true');
      result.textContent = 'Use 1–128 letters, numbers, hyphens or underscores. Paste just the ID, not a URL.';
      input.focus();
      return;
    }
    const request = ++generation;
    const current = () => root.isConnected && generation === request && input.value.trim() === id;
    submit.disabled = true;
    result.textContent = 'Checking Agent Zero…';
    try {
      const data = await ctx.call('context.inspect', { id });
      if (!current()) return;
      if (data?.id !== id || !Array.isArray(data.items) || typeof data.active !== 'boolean' ||
          !Number.isSafeInteger(data.total) || data.total < data.items.length || data.returned !== data.items.length)
        throw new Error('Agent Zero did not confirm the requested context.');
      result.innerHTML = summary(data);
      if (ctx.defaults?.enhanced === 'on') {
        const controls = document.createElement('div');
        controls.className = 'ap-card';
        result.querySelector('section').after(controls);
        void profileEditor(controls,ctx,id);
      }
      submit.textContent = 'Refresh';
      const open = result.querySelector('[data-action=open]');
      open.onclick = async () => {
        if (!current() || open.disabled) return;
        open.disabled = submit.disabled = true;
        try { await ctx.openChat('main', id); }
        catch (e) { if (current()) ctx.toast(e.message, 'bad'); }
        finally { if (current()) open.disabled = submit.disabled = false; }
      };
    } catch (e) {
      if (!current()) return;
      result.innerHTML = `<div class="ap-card bad" role="alert"><h4 data-i18n>Could not verify this context</h4><p>${esc(e.message)}</p></div>`;
      submit.textContent = 'Retry';
    } finally { if (current()) submit.disabled = false; }
  };
  if (ctx.defaults?.enhanced === 'on') void catalog(root,ctx,true,id => {
    input.value = id;
    input.oninput();
    input.form.requestSubmit();
    input.scrollIntoView({block:'nearest'});
  });
}

async function catalog(root,ctx,list,choose) {
  const panel = root.querySelector('[data-native]');
  panel.textContent = 'Checking Agent Zero…';
  try {
    const info = await ctx.call(list ? 'context.list' : 'native.info');
    if (!panel.isConnected) return;
    if (list) {
      panel.innerHTML = '<div class="op-list">' + (info.sessions.map((r,i) =>
        `<div class="op-row"><div class="op-main"><b>${esc(r.title)}</b>
          <small>${esc([r.key,r.project,r.profile,r.running ? 'Working' : ''].filter(Boolean).join(' · '))}</small></div>
          <button type="button" class="btn small" data-chat="${i}">Inspect</button></div>`).join('')
          || '<p class="hint">No user chats found.</p>') + '</div>';
      for (const b of panel.querySelectorAll('button')) b.onclick = () => choose(info.sessions[b.dataset.chat].key);
    } else {
      panel.innerHTML = fact('Configured preset',info.configured || 'Default') +
        [['Model presets',info.models.map(x=>x.label)],['Available profiles',info.profiles],['Projects',info.projects]]
        .map(([label,items])=>`<details><summary>${label} · ${items.length}</summary><p class="hint">${esc(items.join(', ') || 'None')}</p></details>`).join('');
    }
  } catch (e) { panel.textContent = e.message; }
  if (!panel.isConnected) return;
  const refresh = document.createElement('button');
  refresh.type='button'; refresh.className='btn small'; refresh.textContent='Refresh';
  refresh.onclick = () => catalog(root,ctx,list,choose);
  panel.append(refresh);
}

async function profileEditor(el,ctx,id) {
  el.textContent = 'Checking chat settings…';
  try {
    const {context:c,profiles,projects,effective,usage} = await ctx.call('context.details',{id});
    if (!el.isConnected) return;
    if (c?.key !== id) throw new Error('Agent Zero returned a different context.');
    el.innerHTML = '<h4 data-i18n>Chat settings</h4>' + fact('Project',c.project || 'None') +
      fact('Model preset',effective || 'Default') + fact('Current profile',c.profile) +
      (usage ? fact('Context tokens',usage.used+' / '+usage.size) : '');
    if (c.running || ctx.access === 'chat') return;
    const save = async (method,data,row,note) => {
      if (!await ctx.confirm({title:'Change Agent Zero chat?',note,rows:[{label:'Context',from:id,to:id},row]}) ||
          !el.isConnected) return;
      const out = await ctx.call(method,{id,...data});
      if (out?.ok !== true) throw new Error('Agent Zero did not confirm the change.');
      if (el.isConnected) {
        ctx.toast('Agent Zero settings updated.');
        await profileEditor(el,ctx,id);
      }
    };
    const bind = (b,fn) => {
      b.onclick = async () => {
        if (b.disabled) return;
        const controls = [...el.querySelectorAll('button,select')].filter(x=>!x.disabled);
        controls.forEach(x=>{x.disabled=true;});
        try { await fn(); }
        catch (e) { if (el.isConnected) ctx.toast(e.message,'bad'); }
        finally { controls.forEach(x=>{x.disabled=false;}); }
      };
    };
    const picker = (field,items,note) => {
      if (!items?.length) return;
      const holder = document.createElement('div');
      holder.className = 'ap-cmd';
      const expected = c[field] || '';
      holder.innerHTML = `<select aria-label="Change ${field}" class="input" style="max-width:100%">
        ${items.map(p=>`<option value="${esc(p)}"${p===expected?' selected':''}>${esc(p || 'No project')}</option>`).join('')}</select>
        ${button('apply-'+field,'Change '+field)}`;
      el.append(holder);
      const b = holder.querySelector('button'), select = holder.querySelector('select');
      select.onchange = () => { b.disabled = select.value === expected; };
      select.onchange();
      bind(b,()=>save('context.'+field,{expected,[field]:select.value},
        {label:field,from:expected||'None',to:select.value||'None'},note));
    };
    picker('profile',profiles,'Only this native conversation will change.');
    picker('project',['',...(projects || [])],'This changes project access for the entire conversation, including tools, files and project instructions. Agent Zero may choose a different profile.');
    const holder = document.createElement('div');
    holder.innerHTML = button('skills','Show chat skills');
    el.append(holder);
    bind(holder.firstChild,async()=>{
      const {skills} = await ctx.call('context.skills',{id});
      if (!holder.isConnected) return;
      holder.innerHTML = '<h4 data-i18n>Chat skills</h4><p class="hint">Visible skills only. Inherited or ambiguous entries are read-only.</p>' +
        (skills.map((r,i)=>`<div class="op-row"><div class="op-main"><b>${esc(r.name)}</b><small>${r.active?'Active':'Available'}</small></div>
          ${r.locked?'':`<button class="btn small" data-skill="${i}" type="button">${r.active?'Deactivate':'Activate'}</button>`}</div>`).join('') ||
          '<p class="hint">No available skills.</p>');
      for (const b of holder.querySelectorAll('[data-skill]')) {
        const r = skills[b.dataset.skill];
        bind(b,()=>save('context.skill',{skill:r.id,active:!r.active},
          {label:r.name,from:r.active?'Active':'Inactive',to:r.active?'Inactive':'Active'},
          'This changes skill instructions for future turns of this conversation.'));
      }
    });
  } catch (e) { el.textContent = e.message; }
}

export function render(tab, el, ctx) {
  const root = document.createElement('div');
  root.className = 'a0-menu';
  root.style.overflowWrap = 'anywhere';
  el.replaceChildren(root);
  if (tab === 'contexts') return contexts(root, ctx);
  root.innerHTML = assistant(ctx);
  if (ctx.defaults?.enhanced === 'on') void catalog(root,ctx,false);
  root.onclick = async event => {
    const b = event.target.closest('button[data-action]');
    if (!b || b.disabled) return;
    if (b.dataset.action !== 'chat') return ctx.navigate(b.dataset.action);
    b.disabled = true;
    try { await ctx.openChat('main'); }
    catch (e) { if (root.isConnected) ctx.toast(e.message, 'bad'); }
    finally { b.disabled = false; }
  };
}
