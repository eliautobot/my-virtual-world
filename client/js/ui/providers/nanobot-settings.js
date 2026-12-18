// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import {esc} from '../../core/util.js';
const btn=(action,label,disabled=false)=>`<button class="btn small" type="button" data-op="${action}" ${disabled?'disabled':''}>${esc(label)}</button>`;
const options=(items,value)=>items.map(x=>`<option value="${esc(x)}" ${x===value?'selected':''}>${esc(x||'Default')}</option>`).join('');
const show=v=>Array.isArray(v)?v.join(' → '):v===true?'On':v===false?'Off':String(v|| (v===0?'0':'Default'));
function input(f,i) {
  const attr=`class="input" data-field="${i}"`;
  if (f.type==='order') return '<h4 data-i18n>'+esc(f.label)+'</h4><div data-order></div>';
  const control=f.type==='select'?`<select ${attr}>${options(f.options,f.value)}</select>`:
    f.type==='boolean'?`<select ${attr} data-bool>${options(['On','Off'],show(f.value))}</select>`:
    `<input ${attr} required type="${f.type==='number'?'number':'text'}" value="${esc(String(f.value))}" ${f.type==='number'?`min="${f.min}" max="${f.max}" step="${f.step}"`:'maxlength="200"'}>`;
  return `<label class="nb-field"><span>${esc(f.label)}</span>${control}</label>`;
}
function editor(root,d,remember,commit) {
  const host=root.querySelector('.nb-body');
  let index=Math.max(0,d.sections.findIndex(s=>s.key===remember));
  host.innerHTML=`<p class="hint">Changes apply to the entire gateway. Review one section at a time. ${d.restart?'Restart pending in nanobot.':''}</p>
    <label>Section <select class="input nb-section">${d.sections.map((s,i)=>`<option value="${i}" ${index===i?'selected':''}>${esc(s.key.startsWith('model:')?'Preset · '+s.label:s.label)}</option>`).join('')}</select></label>
    <form class="ap-card"></form>
    <details class="ap-card"><summary>Model providers · ${d.providers.filter(p=>p.configured).length} configured</summary>
    <p class="hint">Configure credentials in nanobot. MVW never copies provider keys into this page.</p>
    ${d.providers.map(p=>`<div class="kv2"><span>${esc(p.label||p.name)}</span><b>${p.configured?'Configured':'Not set'}</b></div>`).join('')}</details>`;
  const form=host.querySelector('form'), select=host.querySelector('.nb-section');
  function paint() {
    const s=d.sections[index];
    if (!s) {form.textContent='No editable settings reported.';return;}
    const create=s.key==='create';
    form.innerHTML=`<h4${s.key.startsWith('model:') ? '' : ' data-i18n'}>${esc(s.label)}</h4>${s.detail?`<small>${esc(s.detail)}</small>`:''}
      ${s.fields.map(input).join('')}<div class="nb-actions">${btn('reset','Undo')}<button type="submit" class="btn small primary">Review changes</button></div>`;
    const order=form.querySelector('[data-order]'), field=s.fields[0];
    let rank=order?[...field.value]:null;
    function sort() {
      const rest=field.options.filter(v=>!rank.includes(v));
      order.innerHTML=rank.map((v,i)=>`<div class="nb-actions" data-i="${i}"><b>${esc((!i?'Primary · ':'Fallback '+i+' · ')+v)}</b>
        ${btn('up','Move up',!i)}${btn('down','Move down',i===rank.length-1)}${btn('remove','Remove',rank.length===1)}</div>`).join('')+
        (rest.length?`<div class="nb-actions"><select class="input" aria-label="Available presets">${options(rest)}</select>${btn('add','Add fallback')}</div>`:'');
    }
    if (order) sort();
    form.onclick=e=>{
      const b=e.target.closest('[data-op]'); if (!b) return;
      if (b.dataset.op==='reset') return paint();
      if (!order) return;
      const i=Number(b.parentElement.dataset.i);
      switch (b.dataset.op) {
        case 'add':rank.push(order.querySelector('select').value);break;
        case 'remove':rank.splice(i,1);break;
        case 'up':rank.splice(i-1,0,rank.splice(i,1)[0]);break;
        case 'down':rank.splice(i+1,0,rank.splice(i,1)[0]);break;
      }
      sort();
    };
    form.onsubmit=e=>{
      e.preventDefault();
      const values={},rows=[];
      s.fields.forEach((f,i)=>{
        const str=form.querySelector('[data-field="'+i+'"]')?.value.trim();
        const v=f.type==='order'?rank:f.type==='number'?Number(str):f.type==='boolean'?str==='On':str;
        if (!create && JSON.stringify(f.value)===JSON.stringify(v)) return;
        values[f.id]=v;
        rows.push({label:f.label,from:create?'—':show(f.value),to:show(v)});
      });
      if (!rows.length) { root.querySelector('[role=status]').textContent='Nothing changed.';return; }
      commit('settings.update',{key:s.key,revision:s.revision,values},rows,'Save '+s.label+'?','This changes nanobot for everyone on the gateway. A restart may be required.' +
        (s.key==='image' && values.provider ? ' Changing the image provider resets its request overrides.' : ''),s.key);
    };
  }
  select.onchange=()=>{index=Number(select.value);paint();};
  paint();
}
function services(host,d,commit) {
  const usage=d.usage;
  host.innerHTML=`<section class="ap-card"><h4 data-i18n>Usage · 30 days</h4><b>${usage?.month?.toLocaleString()??'Unavailable'} tokens</b>
    <p class="hint">Cached reads: ${usage?.cached?.toLocaleString()??'—'} · All time: ${usage?.total?.toLocaleString()??'—'}</p></section>
    <p class="hint">Manage channel credentials, pairing, installations and executable commands in nanobot.</p>`;
  for (const [key,label] of [['channels','Channels and features'],['mcp','MCP servers']]) {
    const rows=d[key];
    const card=document.createElement('section');card.className='ap-card';host.append(card);
    card.innerHTML=`<h4>${label}</h4>`;
    if (!rows?.length) {card.append(rows?'None reported':'Unavailable');continue;}
    const sorted=rows.slice().sort((a,b)=>Number(b.enabled||b.configured)-Number(a.enabled||a.configured));
    card.innerHTML+=`<input type="search" class="input" placeholder="Filter ${label}" aria-label="Filter ${label}"><div class="op-list"></div>`;
    const q=card.querySelector('input');
    q.oninput=()=>{card.querySelector('.op-list').innerHTML=sorted.map((x,i)=>
      [x.name,x.label,x.category].join(' ').toLowerCase().includes(q.value.toLowerCase())?`<div class="op-row" data-n="${i}">
        <div class="op-main"><b>${esc(x.label)}</b><small>${esc([x.category,x.status|| (x.enabled?'Enabled':'Not active')].filter(Boolean).join(' · '))}</small></div>
        ${key==='mcp'&&x.configured&&x.installed?btn('retry','Reconnect'):''}</div>`:'').join('')||'No matches.';};
    q.oninput();
    card.onclick=e=>{
      const b=e.target.closest('[data-op=retry]'); if (!b) return;
      const x=sorted[b.parentElement.dataset.n];
      commit('mcp.reconnect',{name:x.name},[{label:x.label,from:x.status,to:'Retry'}],'Reconnect MCP server?','This asks nanobot to reload the configured service. Verify the resulting state in nanobot.');
    };
  }
}
function jobs(host,d,commit) {
  host.innerHTML=d.jobs.map((x,i)=>`<section class="ap-card" data-n="${i}"><h4>${esc(x.name)}</h4>
    <p>${x.enabled?'Enabled':'Paused'} · ${esc(x.schedule||'Schedule not reported')}</p>
    <small>Next run: ${x.next?esc(new Date(x.next).toLocaleString()):'—'}</small>
    <div class="nb-actions">${x.locked?'Managed by nanobot':btn('toggle',x.enabled?'Pause':'Enable')}</div></section>`).join('')||'No scheduled jobs.';
  host.onclick=e=>{
    const b=e.target.closest('button'); if (!b) return;
    const j=d.jobs[b.closest('[data-n]').dataset.n];
    commit('jobs.toggle',{id:j.id,revision:j.revision,enabled:!j.enabled},[{label:j.name,from:show(j.enabled),to:show(!j.enabled)}],
      j.enabled?'Pause automation?':'Enable automation?',j.enabled?'This affects future runs.':'This job may use tools and incur costs.');
  };
}
export async function manage(tab,root,ctx,remember) {
  const [label,method]={settings:['Gateway settings','settings.read'],services:['Services','integrations.list'],automations:['Automations','jobs.list']}[tab];
  if (ctx.access!=='full') { root.textContent='Choose Chat and management in Connection to use '+label+'.';return; }
  let busy=false;
  async function commit(method,params,rows,title,note,key) {
    if (busy || !root.isConnected) return;
    busy=true;
    const status=root.querySelector('[role=status]');
    try {
      if (!await ctx.confirm({title,rows,note}) || !root.isConnected) return;
      status.textContent='Waiting for nanobot…';
      const out=await ctx.call(method,params);
      if (!out?.ok) throw Error('Not confirmed. Refresh before retrying.');
      ctx.toast((method==='mcp.reconnect'?'Reconnect requested.':'Saved and verified.')+(out.restart?' Restart pending in nanobot.':''),'good');
      if (root.isConnected) await manage(tab,root,ctx,key);
    } catch(e) {status.textContent=e.message;ctx.toast(e.message,'bad');}
    finally {busy=false;}
  }
  root.innerHTML=`<div class="nb-heading"><h3>${label}</h3>${btn('refresh','Refresh')}</div>
    <p role="status" class="hint">Reading nanobot…</p><div class="nb-body"></div>`;
  const host=root.querySelector('.nb-body');
  const refresh=root.querySelector('button');
  refresh.disabled=true;
  refresh.onclick=()=>{if (!busy) manage(tab,root,ctx);};
  try {
    const d=await ctx.call(method);
    if (!host.isConnected) return;
    root.querySelector('[role=status]').textContent='';
    if (tab==='settings') editor(root,d,remember,commit);
    else if (tab==='services') services(host,d,commit);
    else jobs(host,d,commit);
  } catch(e) {if (host.isConnected) root.querySelector('[role=status]').textContent=e.message;}
  finally {refresh.disabled=false;}
}
