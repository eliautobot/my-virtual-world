// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Paperclip Agent Chat: one board user's conversation with each agent in a company.
// No "ensure", wake, or other write when someone is browsing Agent Providers.
import { esc } from '../../core/util.js';

export const TABS = Object.freeze([
  { id: 'team', label: 'Team', icon: '👥' },
  { id: 'chats', label: 'Chats', icon: '💬' },
  { id: 'runs', label: 'Runs', icon: '⚡' },
  { id: 'tasks', label: 'Tasks', icon: '📋' },
  { id: 'approvals', label: 'Approvals', icon: '🔔' },
  { id: 'budget', label: 'Budget', icon: '💳' },
  { id: 'settings', label: 'Agent settings', icon: '⚙️' },
  { id: 'instructions', label: 'Instructions', icon: '📝' },
  { id: 'create', label: 'Add agent', icon: '➕' },
]);
const selection = new WeakMap();
const valid = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
const name = a => a.name || a.id;
const button = (action, label, primary = false) =>
  `<button type="button" class="btn small${primary ? ' primary' : ''}" data-action="${action}">${esc(label)}</button>`;
const hint = text => `<p class="hint">${esc(text)}</p>`;
function status(agent) {
  const value = agent.lifecycleState && agent.lifecycleState!=='ready' ? agent.lifecycleState :
    agent.held ? 'on_hold' : typeof agent.status === 'string' && agent.status ? agent.status : 'unknown';
  const tone = ['idle','active','running'].includes(value) ? ' set' :
    ['paused','error','terminated','pending_approval','on_hold'].includes(value) ? ' warn' : '';
  return `<span class="tag${tone}" style="max-width:100%;white-space:normal">${esc(value.replaceAll('_',' '))}</span>`;
}

function team(body, agents, choose) {
  const people = new Map(agents.map(a => [a.id, name(a)]));
  const manager = a => a.reportsTo ? people.get(a.reportsTo) || 'Not visible' : '';
  body.innerHTML = `<div class="ap-cmd">
    <input type="search" class="input" style="min-width:0;flex:1 1 170px" aria-label="Search team" placeholder="Search by name, role, manager or ID">
    <small role="status"></small></div>
    <div class="op-list"></div>
    ${hint('Access follows the Paperclip board key, not an individual agent key. Choose Agent settings to manage roles, budgets and models. Permissions stay in Paperclip.')}`;
  const input = body.querySelector('input'), list = body.querySelector('.op-list');
  function paint() {
    const query = input.value.trim().toLowerCase();
    const rows = [];
    agents.forEach((agent, i) => {
      const lead = manager(agent);
      if (![agent.id,agent.name,agent.title,agent.role,agent.adapterType,agent.status,lead].join(' ').toLowerCase().includes(query)) return;
      const role = [...new Set([agent.title,agent.role,agent.adapterType].filter(Boolean))].join(' · ');
      rows.push(`<section class="op-row" data-index="${i}">
        <div class="op-main">
          <b>${esc(name(agent))}</b>
          ${role ? `<small>${esc(role)}</small>` : ''}
          ${lead ? `<small>Reports to ${esc(lead)}</small>` : ''}
          <small>${esc(agent.id)}</small>
          ${status(agent)}
        </div>${button('inspect', 'View chat')}
      </section>`);
    });
    body.querySelector('[role="status"]').textContent = rows.length + ' of ' + agents.length;
    list.innerHTML = rows.join('') || hint('No matching agents. Try another search.');
  }
  input.oninput = paint;
  list.onclick = ev => {
    const b = ev.target.closest('[data-action="inspect"]');
    if (b && body.isConnected) choose(agents[b.closest('[data-index]').dataset.index].id);
  };
  paint();
}

function chats(body, agents, previous, remember, ctx, error) {
  body.innerHTML = `<label class="ap-cmd">Agent
      <select class="input" style="min-width:0;max-width:100%;flex:1 1 170px">
        ${agents.map((a,i) => `<option value="${i}">${esc(name(a))} · ${esc(a.id)}</option>`).join('')}
      </select></label>
    ${hint('Each agent has one ongoing chat with this board user. Other clients and colleagues can participate. This is not a new task or a private thread.')}
    <div class="pc-thread"></div>`;
  const select = body.querySelector('select'), result = body.querySelector('.pc-thread');
  let ticket = 0;
  async function read() {
    const agent = agents[select.selectedIndex], generation = ++ticket;
    const active = () => body.isConnected && generation === ticket;
    remember(agent.id);
    result.innerHTML = '<p class="hint" role="status">Checking Paperclip chat…</p>';
    try {
      const data = await ctx.call('chat.inspect', {agentId:agent.id});
      if (!active()) return;
      const s = data?.session;
      if (s !== null && !valid(s?.key)) throw new Error('Paperclip did not confirm this conversation.');
      const date = s?.updatedAt > 0 ? new Date(s.updatedAt) : null;
      const updated = date && Number.isFinite(date.getTime()) ? date.toLocaleString() : '';
      result.innerHTML = `<section class="ap-card">
          <div class="ap-cmd"><b>${esc(name(agent))}</b> ${status(agent)}</div>
          <h4>${esc(s ? s.title || 'Existing conversation' : 'No conversation yet')}</h4>
          ${updated ? hint('Last updated ' + updated) : ''}
          ${s ? `<small class="hint">${esc(s.key)}</small>` : hint('Your first message will create the chat in Paperclip.')}
          ${hint('Sending a message can wake the agent and incur usage charges. Opening the desk sends nothing.')}
          <div class="ap-cmd">${button('open', s ? 'Open conversation' : 'Open desk', true)}</div>
        </section>`;
      const open = result.querySelector('button');
      open.onclick = async () => {
        if (!active() || open.disabled) return;
        select.disabled = open.disabled = true;
        try { await ctx.openChat(agent.id, s?.key ?? null); }
        catch (e) { if (active()) ctx.toast(e.message, 'bad'); }
        finally { if (active()) select.disabled = open.disabled = false; }
      };
    } catch (e) { if (active()) error(result, e, read); }
  }
  select.selectedIndex = previous ? agents.findIndex(a => a.id === previous) : 0;
  select.onchange = read;
  // If a refresh removed the chosen desk, don't quietly inspect another person's chat.
  if (select.selectedIndex < 0) {
    result.innerHTML = hint('That agent is no longer visible. Choose another agent.');
    return;
  }
  return read();
}

export async function render(tab, el, ctx) {
  const root = document.createElement('div'), panel = el.closest('.ap') || el;
  root.className = 'paperclip-menu';
  root.style.overflowWrap = 'anywhere';
  const connection = el.dataset.for?.split(':')[0], selected = selection.get(panel);
  const reload = () => render(tab, el, ctx);
  const error = (target, e, retry) => {
    target.innerHTML = `<section class="ap-card bad" role="alert">
      <h4 data-i18n>Could not read Paperclip</h4>${hint(e.message)}${button('retry','Retry')}</section>`;
    target.querySelector('button').onclick = retry;
  };
  root.innerHTML = `<div class="ap-cmd">
      <h3 style="flex:1 1 130px;margin:0">${esc(TABS.find(t=>t.id===tab)?.label || 'Paperclip')}</h3>
      ${button('refresh', 'Refresh')}</div>
    <small class="hint"></small><div class="pc-body"><p class="hint" role="status">Loading team…</p></div>`;
  root.querySelector('button').onclick = reload;
  el.replaceChildren(root);
  const body = root.querySelector('.pc-body');
  try {
    const {companyId, agents} = await ctx.call('team.list', {});
    if (!root.isConnected) return;
    if (!valid(companyId) || !Array.isArray(agents) || agents.some(a => !valid(a?.id)) ||
        new Set(agents.map(a => a.id)).size !== agents.length)
      throw new Error('Paperclip did not confirm the company team.');
    root.querySelector('small').textContent = 'Company · ' + companyId;
    if (tab!=='team' && tab!=='chats') {
      if (ctx.access!=='full') {
        body.innerHTML = hint('This connection allows chat and history. To manage the shared board, edit the connection and choose Chat and management.');
        return;
      }
      if (tab==='create') return await addAgent(body,agents,ctx);
    }
    if (!agents.length) {
      body.innerHTML = hint('No agents found. Check the company ID and board key permissions or add agents in Paperclip, then refresh.');
      return;
    }
    const remember = id => selection.set(panel, {connection, companyId, id});
    if (tab === 'team') {
      team(body, agents, id => { remember(id); ctx.navigate('chats'); });
    } else {
      const previous = selected?.connection === connection && selected?.companyId === companyId ? selected.id : null;
      if (tab==='chats') await chats(body, agents, previous, remember, ctx, error);
      else await management(tab,body,agents,previous,remember,ctx,error);
    }
  } catch (e) { if (root.isConnected) error(body, e, reload); }
}

const fieldStyle='display:block;width:100%;max-width:100%;min-width:0;box-sizing:border-box;margin:4px 0 12px';
const field=(label,k,v='',max=120)=>
  `<label>${esc(label)}<input style="${fieldStyle}" class="input" name="${k}" maxlength="${max}" value="${esc(String(v))}"></label>`;
const area=(label,k,v='',max=10000,rows=4)=>
  `<label>${esc(label)}<textarea style="${fieldStyle};resize:vertical" class="input" name="${k}" maxlength="${max}" rows="${rows}">${esc(v)}</textarea></label>`;
const choose=(label,k,values,current,labels={})=>
  `<label>${esc(label)}<select style="${fieldStyle}" class="input" name="${k}">${values.map(v=>
    `<option value="${esc(v)}" ${v===current?'selected':''}>${esc(Object.hasOwn(labels,v)?labels[v]:v)}</option>`).join('')}</select></label>`;
const value=(target,k)=>target.querySelector('[name="'+k+'"]').value;
const change=(label,from,to)=>({label,from,to});
function mutations(root,ctx,isCurrent,refresh) {
  let busy=false;
  return async (method,params,title,rows,note,danger=false)=>{
    if (busy || !isCurrent()) return;
    busy=true;
    root.inert=true;
    try {
      if (!await ctx.confirm({title,rows,note,danger,yes:'Confirm'}) || !isCurrent()) return;
      const result=await ctx.call(method,params);
      if (!result?.ok) throw new Error('Not confirmed. Check the board before retrying.');
      if (method==='approvals.resolve') {
        if (result.approvalId!==params.approvalId || result.status!==outcomes[params.action])
          throw new Error('Decision unconfirmed. Refresh Approvals and check Paperclip before retrying.');
        ctx.toast('Paperclip confirmed: '+statusLabels[result.status]+'.','good');
      } else ctx.toast(result.pendingApproval?'Hire submitted. Awaiting board approval in Paperclip.':'Confirmed in Paperclip.','good');
      if (isCurrent()) await refresh(result);
    } catch (err) {
      if (method==='approvals.resolve' && isCurrent()) {
        // Ambiguous acknowledgement: never leave one-click retry on a stale card.
        for (const button of root.querySelectorAll('.pc-detail section button')) button.disabled=true;
      }
      ctx.toast(err.message,'bad');
    } finally { root.inert=busy=false; }
  };
}

async function addAgent(body,agents,ctx) {
  if (ctx.defaults?.agentId) {
    body.innerHTML=hint('This connection is limited to one agent. Use a company connection to add agents.');
    return;
  }
  const {roles,adapters}=await ctx.call('agents.options');
  if (!body.isConnected) return;
  if (!adapters.length) {
    body.innerHTML=hint('No enabled built-in local adapter with an available default runner. Check adapter setup in Paperclip.');
    return;
  }
  body.innerHTML=`<section class="ap-card">
    ${hint('Hire with a local adapter available to this company. Paperclip applies its approval policy. Configure custom runners and credentials on the board.')}
    ${field('Name','name')}${choose('Role','role',roles,'general')}
    ${choose('Adapter','adapterType',adapters,adapters[0])}
    ${choose('Reports to','reportsTo',['',...agents.map(a=>a.id)],'',{'':'None',...Object.fromEntries(agents.map(a=>[a.id,name(a)+' · '+a.id]))})}
    ${button('create','Add agent',true)}</section>`;
  const save=mutations(body,ctx,()=>body.isConnected,()=>ctx.navigate('team'));
  body.querySelector('button').onclick=()=>{
    const params=Object.fromEntries(['name','role','adapterType','reportsTo'].map(k=>[k,value(body,k).trim()]));
    if (!params.name) return ctx.toast('Enter a name.','bad');
    return save('agents.create',params,'Add an agent to this company?',
      Object.entries(params).map(([k,v])=>change(k,'—',v||'None')),
      'This creates an agent or a pending hire, depending on board policy. It inherits the adapter defaults and may incur charges.',true);
  };
}

function settings(root,agent,data,save,ctx) {
  const {models,model,status:state,revision}=data;
  const canPause=['idle','active','running','error'].includes(state);
  const canResume=state==='paused';
  root.innerHTML=`<section class="ap-card">
    <div class="ap-cmd"><b>${esc(data.name)}</b> ${status({status:state})}
    ${canPause || canResume ? button('lifecycle',canPause?'Pause agent':'Resume agent') : ''}</div>
    ${hint('Changes affect this agent across the entire company, not just the current chat.')}
    ${field('Name','name',data.name)}${field('Job title','title',data.title,200)}
    ${choose('Role','role',data.roles,data.role)}
    ${hint('For spending limits and alerts, use Budget.')}
    ${hint('Adapter: '+data.adapterType)}
    ${models.length ? choose('Default model','model',[...new Set([model,...models])],model,{'':'Adapter default (unchanged)'}) :
      hint('Model: '+(model||'Adapter default')+'. '+(data.modelError||'No selectable models reported by this adapter.'))}
    ${button('save','Review changes',true)}</section>`;
  const lifecycle=root.querySelector('[data-action="lifecycle"]');
  if (lifecycle) lifecycle.onclick=()=>save(canPause?'agents.pause':'agents.resume',{agentId:agent.id,status:state},
    (canPause?'Pause ':'Resume ')+name(agent)+'?', [change('Status',state,canPause?'Paused':'Enabled')],
    canPause?'Pausing cancels ALL active runs for this agent, including work started outside MVW. Use Runs to stop only one.':
      'Resuming can restart scheduled work and incur charges.',true);
  root.querySelector('[data-action="save"]').onclick=()=>{
    const changes={},rows=[];
    for (const [k,label] of Object.entries({name:'Name',title:'Title',role:'Role',model:'Default model'})) {
      if (k==='model' && !models.length) continue;
      let next=value(root,k).trim();
      if (next===data[k]) continue;
      if (k==='name' && !next) return ctx.toast('Enter a name.','bad');
      changes[k]=next;
      rows.push(change(label,data[k],next));
    }
    if (!rows.length) return ctx.toast('No changes.');
    return save('agents.update',{agentId:agent.id,revision,changes},'Update '+name(agent)+'?',rows,
      'This affects every user and future run of this agent.',true);
  };
}

function tasks(root,agent,rows,save,ctx) {
  root.innerHTML=`<section class="ap-card">
    <h4 data-i18n>Add to this agent’s backlog</h4>
    ${field('Task title','title','',240)}${area('Description','description')}
    ${choose('Priority','priority',['critical','high','medium','low'],'medium')}
    ${button('add','Add to backlog',true)}</section>
    ${hint('Up to 50 assigned board tasks. Start is available on versioned backlog tasks only.')}
    <div class="op-list">${rows.map((t,i)=>`<section class="op-row" data-index="${i}">
      <div class="op-main"><b>${esc(t.title)}</b>
      <small>${esc([t.identifier,t.priority,t.status].filter(Boolean).join(' · '))}</small></div>
      ${t.status==='backlog' && Number.isSafeInteger(t.version)?button('start','Start'):''}</section>`).join('')||hint('No assigned tasks.')}</div>`;
  root.querySelector('[data-action="add"]').onclick=()=>{
    const title=value(root,'title').trim(),priority=value(root,'priority'),description=value(root,'description').trim();
    if (!title) return ctx.toast('Enter a task title.','bad');
    return save('issues.create',{agentId:agent.id,title,priority,description},'Create a board task?',
      [change('Assigned to','—',name(agent)),change('Title','—',title),change('Priority','—',priority)],
      'The task and its description will be visible to people with access to this board.');
  };
  root.querySelectorAll('[data-action="start"]').forEach(b=>b.onclick=()=>{
    const t=rows[b.closest('[data-index]').dataset.index];
    return save('issues.update',{agentId:agent.id,issueId:t.id,version:t.version},'Start this task?',
      [change(t.title,'Backlog','To do')],'This can wake '+name(agent)+' and incur usage charges.',true);
  });
}
function runs(root,agent,rows,save) {
  root.innerHTML=hint('Latest 25 runs, including work outside MVW. Refresh to check their current state. Raw logs and prompts stay in Paperclip.')+
    `<div class="op-list">${rows.map((r,i)=>`<section class="op-row" data-index="${i}">
      <div class="op-main"><b>${esc(r.phase)}</b>
      <small>${esc(r.createdAt?new Date(r.createdAt).toLocaleString():'')} · ${esc(r.status)}</small>
      <small>${esc(r.id)}</small></div>${r.canStop?button('stop','Stop run'):''}</section>`).join('')||hint('No visible runs.')}</div>`;
  root.querySelectorAll('button').forEach(b=>b.onclick=()=>{
    const r=rows[b.closest('[data-index]').dataset.index];
    return save('runs.cancel',{agentId:agent.id,runId:r.id},'Stop this run of '+name(agent)+'?',
      [change(r.id,r.status,'Cancelled')],'This may stop work started by someone else. Previous effects will not be undone.',true);
  });
}
function instructions(root,agent,data,save) {
  root.innerHTML=`<section class="ap-card">
    ${hint('Managed entry file. Changes affect this agent across the company. Never paste credentials here.')}
    ${area(data.file,'content',data.content,100000,14)}
    ${data.editable ? button('write','Review update',true) : hint('Read only')}</section>`;
  if (!data.editable) { root.querySelector('textarea').readOnly=true; return; }
  root.querySelector('button').onclick=()=>{
    const content=value(root,'content');
    if (content===data.content) return;
    return save('instructions.update',{agentId:agent.id,file:data.file,revision:data.revision,content},
      'Replace instructions for '+name(agent)+'?',[change(data.file,data.content.length+' characters',content.length+' characters')],
      'The entire entry will be saved as a new Paperclip revision. Review the text before confirming.',true);
  };
}
async function management(tab,body,agents,previous,remember,ctx,error) {
  const selected=previous||agents[0].id;
  body.innerHTML=choose('Agent','agent',agents.map(a=>a.id),selected,Object.fromEntries(agents.map(a=>[a.id,name(a)+' · '+a.id])))+
    '<div class="pc-detail"></div>';
  const picker=body.querySelector('select'),target=body.querySelector('.pc-detail');
  let ticket=0,view='pending',page=0;
  const select=(status,index)=>{view=status;page=index;return read();};
  async function read() {
    const seq=++ticket,active=()=>body.isConnected && seq===ticket;
    const agent=agents.find(a=>a.id===picker.value);
    if (!agent) { target.innerHTML=hint('That agent is no longer visible. Choose another agent.'); return; }
    remember(agent.id);
    target.innerHTML=hint('Checking Paperclip…');
    try {
      const method={approvals:'approvals.list',budget:'budgets.read',settings:'agents.settings',tasks:'issues.list',runs:'runs.list',instructions:'instructions.read'}[tab];
      const data=await ctx.call(method,{agentId:agent.id,...(tab==='approvals'?{status:view,page}:{})});
      if (!active()) return;
      const save=mutations(body,ctx,active,read);
      if (tab==='approvals') approvals(target,agent,data,save,ctx,select);
      if (tab==='budget') budget(target,agent,data,save,ctx);
      if (tab==='settings') settings(target,agent,data,save,ctx);
      if (tab==='instructions') instructions(target,agent,data,save);
      if (tab==='tasks') tasks(target,agent,data.tasks,save,ctx);
      if (tab==='runs') runs(target,agent,data.runs,save);
    } catch (e) { if (active()) error(target,e,read); }
  }
  picker.value=selected;
  picker.onchange=()=>select('pending',0);
  return read();
}

const statusLabels={pending:'Pending',revision_requested:'Revision requested',approved:'Approved',rejected:'Rejected',cancelled:'Withdrawn'};
const outcomes={approve:'approved',reject:'rejected','request-revision':'revision_requested',cancel:'cancelled',
  keep_paused:'rejected',raise_budget_and_resume:'approved'};
function approvals(root,agent,{items,status,page,total},save,ctx,select) {
  const isOpen=status==='pending' || status==='revision_requested';
  function handoff(a) {
    if (!a.link) return '';
    try {
      const u=new URL(a.link);
      if (!['http:','https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash ||
          !/^\/[A-Za-z0-9_-]+\/approvals\/[a-f0-9-]{36}$/.test(u.pathname) || !u.pathname.endsWith('/'+a.id)) return '';
      return `<p><a target="_blank" rel="noopener noreferrer" href="${esc(u.href)}">Review in Paperclip · ${esc(u.host)} ↗</a></p>`;
    } catch { return ''; }
  }
  function controls(a) {
    if (!isOpen) return '';
    const note=area('Decision note','note','',1000,2);
    if (a.incident) return hint('Hard stop · '+a.incident.spent+' cents spent · '+a.incident.amount+
        ' cents monthly limit · period ends '+a.incident.end)+
      hint('This is an agent policy. Raising it can resume previously stopped work and incur new charges.')+
      field('New monthly limit for a raise (USD cents)','amount','',10)+note+
      `<div class="ap-cmd">${button('keep_paused','Keep paused')}${button('raise_budget_and_resume','Raise limit and resume')}</div>`;
    if (a.fields) return note+hint('A note is required to request changes or withdraw. Withdrawal closes an outdated request without approving it.')+
      `<div class="ap-cmd">${status==='pending'?button('request-revision','Request revision'):''}
      ${button('cancel','Withdraw')}${button('reject','Reject')}${button('approve','Approve',true)}</div>`;
    return hint(a.type==='hire_agent' ? 'Review runner configuration and permission grants in Paperclip before deciding this hire.' :
      a.type==='budget_override_required' ? 'Open the incident on the board. A single paused, fully priced agent policy could not be verified.' :
      'This request cannot be shown in full. Review it in Paperclip.');
  }
  root.innerHTML=choose('Approval status','status',Object.keys(statusLabels),status,statusLabels)+
    hint('Requests from this agent, its budget stops and hires you requested for this desk. Confirming acts as the board operator. Review the whole request.')+
    (items.map((a,i)=>`<section class="ap-card" data-index="${i}">
      <h4>${esc(a.type.replaceAll('_',' '))}</h4><small>${esc(a.id)}</small>
      ${hint(statusLabels[status]+(a.byYou?' · by this board user':'')+(a.decidedAt?' · '+new Date(a.decidedAt).toLocaleString():''))}
      ${a.fields ? a.fields.map(([k,v])=>`<p><b>${esc(k)}</b></p><div style="white-space:pre-wrap">${esc(Array.isArray(v)?v.join('\n'):v)}</div>`).join('') : ''}
      ${a.note?hint('Recorded note: '+a.note):''}
      ${controls(a)}${handoff(a)}
    </section>`).join('') || hint('No requests on this page.'))+
    `<div class="ap-cmd">${page?button('previous','Previous'):''}${total>(page+1)*20?button('next','Next'):''}</div>`;
  const filter=root.querySelector('select');
  filter.onchange=()=>select(filter.value,0);
  root.querySelectorAll('button').forEach(b=>b.onclick=()=>{
    const action=b.dataset.action;
    if (action==='previous' || action==='next') return select(status,page+(action==='next'?1:-1));
    const card=b.closest('[data-index]'),a=items[card.dataset.index];
    const note=value(card,'note').trim();
    if (!note && ['request-revision','cancel'].includes(action)) return ctx.toast('Add a decision note first.','bad');
    const params={agentId:agent.id,approvalId:a.id,revision:a.revision,action,note};
    const rows=[change(a.id,statusLabels[status],statusLabels[outcomes[action]])];
    let warning='Acting as board operator. The requester and linked tasks may resume and incur costs. This is not a one-time chat permission.';
    if (action==='raise_budget_and_resume') {
      const input=value(card,'amount').trim();
      if (!/^\d+$/.test(input) || Number(input)<=Math.max(a.incident.amount,a.incident.spent) || Number(input)>2147483647)
        return ctx.toast('Use whole cents above both the current limit and recorded spending.','bad');
      params.amount=Number(input);
      rows.push(change('Monthly limit (USD cents)',a.incident.amount,params.amount));
      warning='This raises the monthly spending limit and requests resumption of work, including cancelled runs. New charges may begin immediately.';
    } else if (action==='keep_paused') {
      warning='This dismisses the incident without resuming the agent or changing the spending limit.';
    }
    if (note) rows.push(change('Decision note',a.note||'—',note));
    return save('approvals.resolve',params,b.textContent+' for '+name(agent)+'?',rows,warning,true);
  });
}
function budget(root,agent,b,save,ctx) {
  const toggle=(label,k)=>choose(label,k,['on','off'],b[k]?'on':'off');
  root.innerHTML=`<section class="ap-card"><h4 data-i18n>Monthly spending policy</h4>
    ${hint((b.isActive?'Active':'Not active')+' · UTC calendar month'+(b.spent==null?'':' · '+b.spent+' cents recorded'))}
    ${b.paused?hint('Agent paused. Make sure you understand the cause before changing the policy.'):''}
    ${b.blocked?hint('Unpriced usage is blocking work. Review costs in Paperclip.'):''}
    ${field('Monthly amount (USD cents)','amount',b.amount||'',10)}
    ${field('Warning threshold (%)','warnPercent',b.warnPercent,2)}
    ${toggle('Notifications','notifyEnabled')}${toggle('Stop work at the limit','hardStopEnabled')}
    ${hint('With stop disabled, the agent can spend beyond the amount. Other policies may still restrict work.')}
    ${button('budget','Review budget',true)}</section>`;
  root.querySelector('button').onclick=()=>{
    const data={};
    for (const k of ['amount','warnPercent']) {
      const v=value(root,k).trim();
      if (!/^\d+$/.test(v) || Number(v)<1 || Number(v)>(k==='amount'?2147483647:99)) return ctx.toast('Use positive whole cents and a warning threshold from 1 to 99.','bad');
      data[k]=Number(v);
    }
    for (const k of ['notifyEnabled','hardStopEnabled']) data[k]=value(root,k)==='on';
    const rows=[change('Policy',b.isActive?'Active':'Off','Active'),change('Monthly cents',b.amount,data.amount),
      change('Warn at (%)',b.warnPercent,data.warnPercent),change('Notifications',b.notifyEnabled,data.notifyEnabled),
      change('Hard stop',b.hardStopEnabled,data.hardStopEnabled)];
    if (rows.every(r=>r.from===r.to)) return ctx.toast('No changes.');
    return save('budgets.update',{agentId:agent.id,revision:b.revision,...data},'Set the monthly policy for '+name(agent)+'?',rows,
      'This can stop or resume work immediately. Turning hard stop off allows spending above the limit. Avoid simultaneous edits on the board.',true);
  };
}
