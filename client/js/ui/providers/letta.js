// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Only keep the last selected agent for this dialog and connection, never memory contents or chats.
import { esc } from '../../core/util.js';

export const TABS = Object.freeze([
  { id: 'agents', label: 'Agents', icon: '🤖' },
  { id: 'conversations', label: 'Conversations', icon: '💬' },
  { id: 'memory', label: 'Memory', icon: '🧠' },
  { id: 'runs', label: 'Runs', icon: '▶' },
]);
const selection = new WeakMap();
const button = (action, label, primary = false) =>
  `<button type="button" class="btn small${primary ? ' primary' : ''}" data-action="${action}">${esc(label)}</button>`;
const hint = text => `<p class="hint">${esc(text)}</p>`;
const name = a => a.name || a.id;
const validId = id => typeof id === 'string' && !!id.trim() && id !== '@new' && id.length <= 300;
function agentRow(agent, i, full) {
  return `<section class="ap-card" data-index="${i}">
    <h4>${esc(name(agent))}</h4>
    <small class="hint">${esc(agent.id)}</small>
    ${agent.model ? `<p><b>Model:</b> ${esc(agent.model)}</p>` : ''}
    ${agent.description ? hint(agent.description) : ''}
    <div class="ap-cmd">${button('chat', 'Open chat', true)}${button('conversations', 'Conversations')}${button('memory', 'Memory')}
      <button type="button" class="btn small" data-action="details" aria-expanded="false">Model &amp; tools</button>
      ${full?button('edit','Edit agent')+button('tools','Manage tools')+button('runs','Runs'):''}</div>
    <div class="letta-details" hidden></div>
  </section>`;
}
async function toggleDetails(b, id, ctx) {
  const box = b.closest('[data-index]').querySelector('.letta-details');
  box.hidden = !box.hidden;
  b.setAttribute('aria-expanded', String(!box.hidden));
  if (box.hidden) { box.replaceChildren(); return; }
  b.disabled = true;
  box.innerHTML = '<p class="hint" role="status">Reading model and tools…</p>';
  try {
    const data = await ctx.call('agents.details', { agentId:id });
    if (!b.isConnected) return;
    if (data?.id !== id || !Array.isArray(data.tools))
      throw new Error('Letta did not confirm the settings for this agent.');
    const fields = [
      ['Agent type',data.agentType], ['Model',data.model],
      ['Context window',data.contextWindow?.toLocaleString()], ['Max output tokens',data.maxTokens?.toLocaleString()],
      ['Temperature',data.temperature],
    ];
    const tools = data.toolCount == null ? 'Tools not reported' :
      data.toolCount === 0 ? 'No attached tools' :
      'Attached tools (' + data.toolCount + ')' + (data.tools.length < data.toolCount ? ' · showing ' + data.tools.length + ' names' : '');
    box.innerHTML = fields.filter(([,value]) => value != null && value !== '')
      .map(([label,value]) => `<div><b>${label}:</b> ${esc(String(value))}</div>`).join('') +
      `<p><b>${esc(tools)}</b></p>` + (data.tools.length ? '<ul>' + data.tools.map(t => '<li>'+esc(t)+'</li>').join('') + '</ul>' : '') +
      hint(ctx.access==='full'?'Edit agent to change the default model.':'Choose Chat and management to edit this agent.');
  } catch (e) {
    if (b.isConnected) box.innerHTML = `<p role="alert">${esc(e.message)} Close and reopen to retry.</p>`;
  } finally { b.disabled = false; }
}
function sessionRow(session, i, full) {
  const date = session.updatedAt > 0 ? new Date(session.updatedAt) : null;
  const when = date && Number.isFinite(date.getTime()) ? date.toLocaleString() : '';
  return `<div class="op-row" style="flex-wrap:wrap" data-index="${i}">
    <div class="op-main"><b>${esc(session.title || 'Untitled conversation')}</b>
      <small>${esc([session.archived?'Archived':'',when, session.key].filter(Boolean).join(' · '))}</small></div>
    <div class="ap-cmd">${button('resume', 'Open')}${full?button('session','Edit')+button('fork','Fork')+(session.archived?'':button('approval','Check approval')):''}</div>
  </div>`;
}
function blockRow(block, i, full) {
  // Explicit fields only: neither the block body nor the complete Letta response belongs in this view.
  const used = Number.isSafeInteger(block.length) && block.length >= 0 ? block.length : null;
  const limit = Number.isSafeInteger(block.limit) && block.limit > 0 ? block.limit : null;
  const size = used === null ? 'Size unavailable' : used.toLocaleString() +
    (limit ? ' of ' + limit.toLocaleString() : '') + ' characters';
  const meter = used !== null && limit ? `<div class="op-bar" aria-hidden="true"><i style="width:${Math.min(100, 100 * used / limit)}%"></i></div>` : '';
  return `<section class="ap-card" data-index="${i}">
    <h4>${esc(block.label || 'Unnamed block')}</h4>
    ${block.description ? hint(block.description) : ''}
    <div class="ap-cmd"><small>${esc(size)}</small>${block.readOnly ? '<span class="tag">Read-only in Letta</span>' : ''}</div>
    ${meter}
    ${full&&block.label&&!block.unavailable?button('block',block.readOnly?'View contents':'View or edit contents'):''}
  </section>`;
}

function searchable(el, label, items, fields, row) {
  el.innerHTML = `<div class="ap-cmd"><input class="input" type="search" aria-label="Search ${label}"
    style="flex:1 1 160px;min-width:0" placeholder="Search ${label}"><small role="status"></small></div>
    <div class="op-list"></div>`;
  const input = el.querySelector('input');
  function filter() {
    const query = input.value.trim().toLowerCase();
    let count = 0, html = '';
    items.forEach((item, i) => {
      if (!fields(item).join(' ').toLowerCase().includes(query)) return;
      html += row(item, i);
      count++;
    });
    el.querySelector('[role="status"]').textContent = count + ' of ' + items.length;
    el.querySelector('.op-list').innerHTML = html || hint('No matches. Try another search.');
  }
  input.oninput = filter;
  filter();
}

export async function render(tab, el, ctx) {
  const root = document.createElement('div');
  root.className = 'letta-menu';
  root.style.overflowWrap = 'anywhere';
  const panel = el.closest('.ap') || el;
  const connection = el.dataset.for?.split(':')[0];
  const selected = selection.get(panel);
  const previous = selected?.connection === connection ? selected.id : null;
  const remember = id => selection.set(panel, { connection, id });
  const more = tab !== 'agents', memory = tab === 'memory';
  const full=ctx.access==='full', runs=tab==='runs';
  const heading = TABS.find(t => t.id === tab).label;
  root.innerHTML = `<div class="ap-cmd"><h3 style="flex:1 1 140px;margin:0">${heading}</h3>
    ${button('refresh', 'Refresh')}</div><div class="letta-body"><p class="hint" role="status">Reading Letta agents…</p></div>`;
  el.replaceChildren(root);
  const body = root.querySelector('.letta-body');
  const reload = () => render(tab, el, ctx);
  root.querySelector('button').onclick = reload;
  const error = (target, message) => {
    target.innerHTML = `<div class="ap-card bad" role="alert"><h4>Could not load ${heading.toLowerCase()}</h4>
      <p>${esc(message)}</p>${button('retry','Retry')}</div>`;
    target.querySelector('button').onclick = reload;
  };
  try {
    const { agents } = await ctx.call('agents.list', {});
    if (!root.isConnected) return;
    if (!Array.isArray(agents) || agents.some(a => !validId(a?.id)))
      throw new Error('Letta did not return a valid agent list.');
    if(runs&&!full) {
      body.innerHTML=hint('Choose Chat and management on the Connection tab to inspect active and recent runs.');
      return;
    }
    const add=full && !more && !ctx.defaults?.agentId?button('create','Create agent',true):'';
    if (!agents.length) {
      body.innerHTML=hint('No agents found. Create an agent in Letta or check the API key’s access, then refresh.')+add;
      if (add) body.querySelector('button').onclick=()=>inspect(body,ctx,{action:'create',back:reload});
      return;
    }
    let sessions = [], blocks = [], current, generation = 0, opening = false;
    if (!more) {
      body.innerHTML = hint('Your Letta agents have their own desks. New chats start separate conversations but share the agent’s memory. MVW never approves tool requests automatically.') +
        (full?add:hint('Choose Chat and management under Connection to edit agents, tools and memory.'))+
        '<div class="letta-results"></div>';
      searchable(body.querySelector('.letta-results'), 'agents', agents, a => [a.name, a.id, a.model, a.description], (a,i)=>agentRow(a,i,full));
    } else {
      body.innerHTML = `<label class="ap-cmd">Agent<select class="input" style="min-width:0;max-width:100%;flex:1 1 170px">
        ${agents.map((a, i) => `<option value="${i}">${esc(name(a))} · ${esc(a.id)}</option>`).join('')}</select></label>
        ${hint(runs?'Latest 100 runs, including work started outside MVW. Refresh for current status.':
          memory ? 'Agent memory blocks in Letta. Contents stay private until explicitly opened with management access.' :
          'Open an existing conversation or use New chat on this desk. Separate conversations share the agent’s memory.')}
        <div class="letta-results"></div>`;
      const select = body.querySelector('select'), results = body.querySelector('.letta-results');
      async function read() {
        const id = agents[select.selectedIndex].id, ticket = ++generation;
        const active = () => root.isConnected && ticket === generation;
        remember(id);
        current = id;
        sessions = [];
        results.innerHTML = '<p class="hint" role="status">Reading Letta…</p>';
        try {
          const data = await ctx.call(runs?'runs.list':memory ? 'memory.list' : 'conversations.list', { agentId: id });
          if (!active()) return;
          const rows = runs?data?.runs:memory ? data?.blocks : data?.sessions;
          if (!Array.isArray(rows) || rows.some(r => !r || (!memory && !validId(runs?r.id:r.key))))
            throw new Error('Letta did not confirm this list.');
          if (runs) {
            sessions=rows.map(r=>({key:r.conversation,runId:r.id}));
            results.innerHTML=rows.map(runRow).join('')||hint('No recent Letta runs reported for this agent.');
          } else if (memory) {
            blocks=rows;
            results.innerHTML = rows.map((b,i)=>blockRow(b,i,full)).join('') || hint('No memory blocks reported for this agent.');
          } else if (rows.length) {
            sessions = rows;
            searchable(results, 'conversations', rows, s => [s.title, s.key], (s,i)=>sessionRow(s,i,full));
          } else results.innerHTML = hint('No conversations found for this agent.') + button('chat', 'Open chat', true);
        } catch (e) { if (active()) error(results, e.message); }
      }
      select.selectedIndex = Math.max(0, agents.findIndex(a => a.id === previous));
      select.onchange = read;
      void read();
    }
    body.onclick = async event => {
      const b = event.target.closest('button[data-action]');
      if (!b || !root.isConnected || opening || b.disabled) return;
      const action = b.dataset.action;
      if (action === 'retry') return;
      const i = b.closest('[data-index]')?.dataset.index;
      const id = more ? current : agents[i]?.id;
      if (full && action==='create') {
        body.onclick=null;
        return inspect(body,ctx,{action,back:reload});
      }
      if (!id) return;
      if (action === 'details') return toggleDetails(b, id, ctx);
      remember(id);
      if (['conversations','memory','runs'].includes(action)) return ctx.navigate(action);
      const key = sessions[i]?.key;
      if (full && key && action==='approval') {
        body.onclick=null;
        return reviewApproval(body,ctx,{agentId:id,key,...(runs?{runId:sessions[i].runId}:{})},reload);
      }
      if (full && ['block','edit','tools','session'].includes(action)) {
        body.onclick=null;
        return inspect(body,ctx,{id,key,label:blocks[i]?.label,action,back:reload});
      }
      if (full && key && ['fork','cancel'].includes(action)) {
        const stop=action==='cancel';
        opening=b.disabled=true;
        try {
          if (!await ctx.confirm({title:stop?'Stop every active run in this conversation?':'Fork this Letta conversation?',
              rows:[{label:key,from:'Current conversation',to:stop?'All active runs stopped':'New conversation'}],
              note:stop?'Includes runs from other clients, even if they started after this list loaded. Requires run tracking and Redis.':
                'Creates a separate thread from the in-context messages. Memory is shared with the original agent.',
              danger:stop,yes:stop?'Stop all runs':'Create fork'}) || !b.isConnected) return;
          const out=await ctx.call('conversations.'+action,{agentId:id,key,confirm:true,...(stop?{confirmConversation:true}:{})});
          if(stop) { ctx.toast('Letta confirmed '+out.count+' cancellation(s).'); if(b.isConnected) reload(); }
          else if (b.isConnected && out.key) await ctx.openChat(id,out.key);
        } catch(e) {ctx.toast(e.message,'bad');}
        finally { opening=b.disabled=false; }
        return;
      }
      if (!['chat','resume'].includes(action)) return;
      if (action === 'resume' && !key) return;
      opening = b.disabled = true;
      try { await ctx.openChat(id, key); }
      catch (e) { if (root.isConnected) ctx.toast(e.message, 'bad'); }
      finally { opening = b.disabled = false; }
    };
  } catch (e) { if (root.isConnected) error(body, e.message); }
}

// Explicit manager actions only. Replace the inspector when leaving the page so
// a memory block or system prompt does not survive in a hidden form.
async function inspect(view,ctx,{id,key,label,action,back}) {
  const editor=document.createElement('section');
  const creating=action==='create', memory=action==='block', session=action==='session';
  const where=creating?'Letta project':key||id;
  const titles={create:'Create agent',edit:'Edit agent',block:'Core memory: '+label,session:'Conversation settings',tools:'Manage tools'};
  editor.className='ap-card';
  editor.innerHTML='<div class="ap-cmd">'+button('back','‹ Back')+'<b>'+esc(titles[action])+'</b></div>'+
    hint(where)+'<div class="editor">'+hint('Reading Letta…')+'</div>';
  view.replaceChildren(editor);
  editor.querySelector('button').onclick=back;
  const main=editor.querySelector('.editor'), params=creating?{}:{agentId:id,...(session?{key}:{}),...(memory?{label}:{})};
  const call=(method,extra={})=>ctx.call(method,{...params,...extra});
  const update=async (b,title,note,rows,method,values,danger=false)=>{
    if (b.disabled || !b.isConnected) return;
    b.disabled=true;
    try {
      if (!await ctx.confirm({title,rows,note:where+' · '+note,danger,yes:'Apply in Letta'}) || !b.isConnected) return;
      await call(method,{...values,confirm:true});
      ctx.toast('Saved and verified in Letta.');
      if (b.isConnected) back();
    } catch(e) { ctx.toast(e.message+' Check Letta before resending.','bad'); }
    finally { b.disabled=false; }
  };
  try {
    if (action==='tools') {
      const {tools,revision,capped,partial}=await call('tools.list');
      if (!editor.isConnected) return;
      main.innerHTML=hint('Changes affect every conversation with this agent. Review tool code in Letta before granting access.')+
        (partial||capped?hint('First 100 tools per list. Manage additional tools in Letta.'):'')+'<div class="choices"></div>';
      searchable(main.querySelector('.choices'),'tools',tools,t=>[t.name,t.id,t.description],(t,i)=>
        '<section class="ap-card" data-index="'+i+'"><b>'+esc(t.name)+'</b>'+hint(t.id)+hint(t.description)+
        (t.attached ? typeof t.requiresApproval==='boolean'
          ? hint(t.requiresApproval?'Agent approval rule: required':'No agent approval rule')+
            button('rule',t.requiresApproval?'Remove approval rule…':'Require approval…')
          : hint('Manage approval rules in Letta.') : '')+
        (t.attached?button('detach','Detach'):partial?'':button('attach','Attach',true))+'</section>');
      main.onclick=e=>{
        const b=e.target.closest('button[data-action]');
        if (!b) return;
        const t=tools[b.closest('[data-index]').dataset.index], attach=!t.attached;
        if (b.dataset.action==='rule') {
          const required=!t.requiresApproval;
          return update(b,required?'Require tool approval?':'Remove the approval rule?',
            required?'Letta will require human approval for this tool on this agent.':
              'This agent may execute the tool without asking in every client. This affects all of its conversations.',
            [{label:t.name+' · '+t.id,from:required?'No rule':'Approval required',to:required?'Approval required':'No rule'}],
            'tools.approval',{toolId:t.id,revision,required,...(!required?{confirmRemoval:true}:{})},!required);
        }
        const title=attach?'Attach tool?':'Detach tool?';
        void update(b,title,'This changes which tools this agent can execute.',
          [{label:t.name+' · '+t.id,from:attach?'Not attached':'Attached',to:attach?'Attached':'Not attached'}],
          attach?'tools.attach':'tools.detach',{toolId:t.id,revision},true);
      };
      return;
    }
    const data=await call(creating?'agents.options':session?'conversations.edit':memory?'memory.read':'agents.edit');
    if (!editor.isConnected) return;
    const fields=new Map(), form=document.createElement('div');
    const note=memory?'A memory block can be shared across agents. Editing it changes their live memory.':
      session?'Used in Letta and all clients. Your MVW chat model choice takes precedence.':
      creating?'Creates one Letta agent in this project. Its model usage may incur costs.':
      'Applies to all conversations with this agent. Changes to its system prompt can affect behavior and tool use.';
    main.innerHTML=hint(note);
    main.append(form);
    const field=(name,title,type='input',limit=256)=>{
      const box=document.createElement('label'), el=document.createElement(type);
      box.style.cssText='display:block;margin:12px 0';
      box.textContent=title;
      el.className='input';
      el.style.cssText='display:block;width:100%;min-width:0;max-width:100%;margin-top:5px';
      if (type==='textarea') { el.rows=name==='description'?3:9; el.style.resize='vertical'; }
      if (type!=='select') {
        el.maxLength=limit;
        el.value=data[name]||'';
        el.autocomplete='off'; el.spellcheck=false;
      }
      box.append(el); form.append(box);
      fields.set(name,{el,title});
      return el;
    };
    if (memory) {
      const value=field('value','Block contents','textarea',Math.min(100000,data.limit??100000));
      if (data.readOnly) { value.readOnly=true; form.insertAdjacentHTML('beforeend',hint('Read-only in Letta.')); return; }
    } else {
      if (session) {
        field('summary','Summary','textarea',4096);
        if (typeof data.archived==='boolean') {
          const status=field('archived','Archive status','select');
          status.add(new Option('Active','false')); status.add(new Option('Archived','true'));
          status.value=String(data.archived);
        }
        if (typeof data.context_window_limit==='number') {
          const context=field('context_window_limit','Context window limit');
          context.type='number'; context.min='1'; context.step='1';
        }
      } else {
        field('name','Name');
        field('description','Description','textarea',4096);
        field('system',creating?'System prompt (optional)':'System prompt','textarea',100000);
      }
      const model=field('model','Model','select');
      if (session || !data.model) model.add(new Option(creating?'Choose a model':session?'Use agent default':'Keep current model',''));
      if (data.model) model.add(new Option(data.model,data.model));
      if (!creating && !session) {
        for (const [name,title] of [['temperature','Temperature'],['max_output_tokens','Maximum output tokens'],
            ['parallel_tool_calls','Parallel tool calls'],['strict','Strict tool schemas']]) {
          if (typeof data[name]==='boolean') {
            const pick=field(name,title,'select');
            pick.add(new Option('On','true')); pick.add(new Option('Off','false'));
            pick.value=String(data[name]);
          } else if (typeof data[name]==='number') {
            const number=field(name,title);
            number.type='number';
            number.step=name==='temperature'?'any':'1';
            number.min=name==='temperature'?'0':'1';
            if (name==='temperature') number.max='2';
            number.value=String(data[name]);
          }
        }
      }
      if (creating) {
        const embedding=field('embedding','Embedding model','select');
        embedding.add(new Option('Choose an embedding model',''));
        for(const m of data.embeddings) embedding.add(new Option(m.id,m.id));
      }
      try {
        const choices=creating?data.models:(await call('models.list')).models;
        for (const m of choices) if (m.id!==data.model) model.add(new Option(m.id,m.id));
        model.value=data.model||'';
      } catch(e) {
        model.disabled=true;
        form.insertAdjacentHTML('beforeend',hint('Model catalog unavailable. Other fields are still editable.'));
      }
    }
    if (!editor.isConnected) return;
    form.insertAdjacentHTML('beforeend',button('review','Review changes',true));
    const save=form.querySelector('button');
    save.onclick=()=>{
      const rows=[],changes={};
      for(const [name,{el,title}] of fields) {
        const was=data[name]??'';
        if (typeof was==='number' && (!el.value || !el.reportValidity())) return ctx.toast('Check '+title+'.','bad');
        const to=typeof was==='number'?el.valueAsNumber:typeof was==='boolean'?el.value==='true':el.value;
        if (was===to || el.disabled) continue;
        const describe=x=>(name==='value'||name==='system')?x.length+' characters':
          name==='archived'?(x?'Archived':'Active'):typeof x==='boolean'?(x?'On':'Off'):x;
        rows.push({label:title,from:describe(was),to:describe(to)});
        changes[name]=to;
      }
      if (creating && (!changes.name?.trim() || !changes.model || !changes.embedding))
        return ctx.toast('Enter a name, model and embedding model.','bad');
      if (!rows.length) return ctx.toast('No changes to save.');
      const params=creating?changes:memory?{value:changes.value,revision:data.revision}:{changes,revision:data.revision};
      return update(save,titles[action]+'?',note,rows,
        creating?'agents.create':memory?'memory.update':session?'conversations.update':'agents.update',params,memory);
    };
  } catch(e) { if(editor.isConnected) main.innerHTML='<p role="alert">'+esc(e.message)+'</p>'; }
}

function runRow(r,i) {
  const when=r.at?new Date(r.at).toLocaleString():'';
  return '<section class="ap-card" data-index="'+i+'"><h4 data-i18n>'+esc(r.status)+(r.background?' · background':'')+'</h4>'+
    hint([when,r.id,r.conversation||'Default conversation'].filter(Boolean).join(' · '))+
    (r.needsApproval && r.conversation?button('approval','Review approval'):
      r.needsApproval?hint('Review this default conversation in Letta.'):'')+
    (r.conversation?'<div class="ap-cmd">'+button('resume','Open conversation')+
      (['created','running'].includes(r.status)?button('cancel','Stop conversation…'):'')+'</div>':'')+'</section>';
}


// Read on explicit manager action only. No approval is preselected, not even
// when another conversation on the same desk was just reviewed.
async function reviewApproval(view,ctx,target,back) {
  const editor=document.createElement('section');
  editor.className='ap-card';
  editor.innerHTML=button('back','Back')+'<h4 data-i18n>Tool approval</h4>'+hint(target.agentId+' · '+target.key)+
    '<div class="editor">'+hint('Checking the latest request…')+'</div>';
  view.replaceChildren(editor);
  editor.querySelector('button').onclick=back;
  const body=editor.querySelector('.editor');
  const alert=msg=>{ body.innerHTML='<p role="alert">'+esc(msg)+'</p>'; };
  try {
    const state=await ctx.call('approvals.review',target);
    if (!editor.isConnected) return;
    if (state.pending===false) {
      body.innerHTML=hint('The latest message is not a pending tool request.');
      return;
    }
    const {requestId,revision,calls}=state;
    if (!requestId || !revision || !Array.isArray(calls) || !calls.length)
      return alert('Letta did not confirm a reviewable request.');
    body.innerHTML=hint(requestId)+hint('Check every argument. Allow once can execute a tool immediately. A decision resumes this conversation in Letta.')+
      calls.map((c,i)=>'<section class="ap-card"><b>'+esc(c.name)+'</b>'+
        '<pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(c.args)+'</pre>'+
        '<label>Call '+(i+1)+' <select class="input"><option value="">Choose…</option>'+
        '<option value="deny">Deny</option><option value="allow">Allow once</option></select></label></section>').join('')+
      button('decide','Review decisions',true);
    const selects=[...body.querySelectorAll('select')], submit=body.querySelector('button');
    submit.disabled=true;
    body.onchange=()=>{ submit.disabled=selects.some(s=>!s.value); };
    submit.onclick=async()=>{
      if (submit.disabled || !submit.isConnected || selects.some(s=>!s.value)) return;
      const choices=selects.map(s=>s.value==='allow');
      submit.disabled=true;
      selects.forEach(s=>{s.disabled=true;});
      try {
        const yes=await ctx.confirm({title:'Send these decisions to Letta?',danger:choices.some(Boolean),
          rows:calls.map((c,i)=>({label:(i+1)+'. '+c.name,from:c.args,to:choices[i]?'Allow once':'Deny'})),
          note:target.agentId+' · '+target.key+' · '+requestId+' · This can resume the agent and run tools.',yes:'Send decisions'});
        if (!yes || !editor.isConnected) {
          selects.forEach(s=>{s.disabled=false;});
          submit.disabled=false;
          return;
        }
        const receipt=await ctx.call('approvals.resolve',{...target,requestId,revision,choices,confirm:true});
        if (!editor.isConnected) return;
        if (receipt?.ok!==true || receipt.requestId!==requestId || receipt.count!==choices.length)
          return alert('No matching receipt. Check Letta before acting again.');
        body.innerHTML=hint('Letta recorded all '+choices.length+' decision(s). This does not confirm tool completion.')+
          button('resume','Open conversation');
        body.querySelector('button').onclick=()=>ctx.openChat(target.agentId,target.key).catch(e=>ctx.toast(e.message,'bad'));
      } catch(e) { if (editor.isConnected) alert(e.message); }
    };
  } catch(e) { if (editor.isConnected) alert(e.message); }
}
