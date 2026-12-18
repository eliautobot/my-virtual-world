// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import { esc } from '../../core/util.js';

const safe = v=>esc(String(v ?? ''));
export const manager = ctx=>ctx.access === 'full' && ctx.gateway?.scopes?.includes('operator.admin');
const notify = (el,text,bad=false)=>{
  el.className = bad ? 'op-err' : 'hint';
  el.setAttribute('role',bad ? 'alert' : 'status');
  el.textContent = text;
};
const label = project=>project.name+' ('+project.id+')';
export async function projects(el,ctx) {
  if (!manager(ctx)) {
    el.innerHTML = '<p class="hint">Project management requires a Full connection with gateway admin access.</p>';
    return;
  }
  const data = await ctx.call('project.catalog');
  const items = data.projects;
  const register = ctx.supports('projects.register'), rename = ctx.supports('projects.rename');
  el.innerHTML = `<p class="hint">These Git projects belong to OpenClaw, not your world folders. Start a project chat from the chat’s Projects menu, or move an existing chat under Sessions → Details.</p>
    <div class="oc-buttons"><button class="btn small" data-sessions>Sessions</button>
    ${register ? '<button type="button" class="btn small primary" data-register>Register a folder…</button>' : ''}</div>
    <div class="oc-project-edit"></div>
    <h4 class="ap-h">Registered and cloned · ${items.length}</h4>
    ${items.length>5 ? '<input class="input oc-filter" type="search" aria-label="Filter projects" placeholder="Filter projects">' : ''}
    <div class="op-list">${items.map((p,i)=>`<div class="op-row"><div class="op-main"><b>${safe(p.name)}</b>
      <small>${safe(p.id)} · ${p.source === 'cloned' ? 'Cloned' : 'Registered'}</small></div>
      ${rename ? `<button type="button" class="btn small" data-rename="${i}">Rename…</button>` : ''}</div>`).join('') ||
      '<p class="hint">No Git projects registered. Default agent workspaces are available from chat.</p>'}</div>`;
  el.querySelector('[data-sessions]').onclick = ()=>ctx.navigate('sessions');
  el.querySelector('.oc-filter')?.addEventListener('input',e=>{
    el.querySelectorAll('.op-row').forEach(row=>{ row.hidden = !row.textContent.toLowerCase().includes(e.target.value.toLowerCase().trim()); });
  });
  const editor = el.querySelector('.oc-project-edit');
  let busy = false;
  function edit(project) {
    if (busy) return;
    editor.innerHTML = `<form class="ap-card oc-runtime" autocomplete="off"><h4>${project ? 'Rename '+safe(project.id) : 'Register a Git checkout'}</h4>
      ${project ? '' : `<label>Absolute folder path on the gateway<input class="input" name="path" required maxlength="1024" spellcheck="false" placeholder="/projects/example"></label>
      <small>Choose a trusted Git repository with at least one commit. OpenClaw registers the repository root, even if you enter a subfolder. It does not upload files from this browser.</small>`}
      <label>Display name<input class="input" name="display" maxlength="128" required value="${safe(project?.name)}"></label>
      <div class="oc-buttons"><button type="submit" class="btn small primary">Review</button><button type="button" class="btn small">Cancel</button></div>
      <div role="status"></div></form>`;
    const form = editor.querySelector('form'), status = form.lastElementChild;
    form.querySelector('input').focus();
    form.querySelector('[type=button]').onclick = ()=>{ if (!busy) editor.replaceChildren(); };
    form.onsubmit = async e=>{
      e.preventDefault();
      if (busy) return;
      const name = form.elements.display.value.trim(), path = form.elements.path?.value.trim();
      const rows = [{label:'Display name',from:project?.name || 'New project',to:name}];
      if (!project) rows.unshift({label:'Git checkout',from:'Gateway folder',to:path});
      busy = true;
      try {
        if (!await ctx.confirm({title:project ? 'Rename this OpenClaw project?' : 'Register this checkout?',rows,
          note:project ? 'The name changes for everyone who can see this project. The folder is not renamed.' :
            'Agents with project access may use this repository. Only register code you trust.',yes:project ? 'Rename' : 'Register'}) || !form.isConnected) return;
        notify(status,'Waiting for OpenClaw…');
        const result = await ctx.call(project ? 'project.rename' : 'project.register',
          project ? {projectId:project.id,revision:project.revision,name} : {path,name});
        if (!result.verified) throw new Error('Change not verified. Refresh Projects before retrying.');
        if (!form.isConnected) return;
        editor.textContent = 'Project saved. Refreshing…';
        ctx.toast(project ? 'Project renamed' : 'Project registered','good');
        try { await projects(el,ctx); }
        catch { editor.textContent = 'Project saved. Refresh to load the updated list.'; }
      } catch (err) { notify(status,err.message,true); }
      finally { busy=false; }
    };
  }
  el.querySelector('[data-register]')?.addEventListener('click',()=>edit());
  for (const b of el.querySelectorAll('[data-rename]')) b.onclick=()=>edit(items[Number(b.dataset.rename)]);
}

export function canMove(ctx,s) {
  return manager(ctx) && s.sessionId && s.agentId && s.lifecycleRevision &&
    !(s.isMain || s.isBackground || s.isDock || s.archived || s.hasActiveRun || s.inFlightRun || s.activeRunIds?.length || ['running','queued'].includes(s.status) || s.workspaceWriteDisabledReason ||
      s.sendDisabledReason || (s.projectId && s.projectId !== 'workspace:'+s.agentId)) &&
    ['projects.list','sessions.describe','projects.moveSessionOptions','projects.moveSession'].every(ctx.supports);
}

export async function movePanel(host,ctx,s,onMoved) {
  const target = {key:s.key,agentId:s.agentId,sessionId:s.sessionId,revision:s.lifecycleRevision};
  host.innerHTML = '<div class="oc-runtime">Reading project options…</div>';
  const node = host.firstElementChild;
  node.onclick = e=>e.stopPropagation();
  try {
    const {available,projects} = await ctx.call('project.destinations',target);
    if (!available || !projects.length) {
      node.textContent = available ? 'No matching projects. Register a repository under Projects first.' :
        'Only an idle chat in the general workspace can move. Check workspace access and any running work.';
      return;
    }
    node.innerHTML = `<h4 data-i18n>Move into a project</h4>
      <p class="hint">This chat can move once. Its history stays here. Future work uses a new checkout in the selected project.</p>
      <label>Project<select class="input" name="destination"><option value="">Choose a project…</option>
      ${projects.map((p,i)=>`<option value="${i}">${safe(label(p))}</option>`).join('')}</select></label>
      <label hidden>Starting point<select class="input" name="checkout"></select></label>
      <div class="oc-buttons"><button class="btn small primary" type="button" disabled>Review move</button></div>
      <div role="status"></div>`;
    const [folder,source]=node.querySelectorAll('select'), submit=node.querySelector('button'), status=node.lastElementChild;
    folder.onchange = ()=>{
      const project = projects[folder.value];
      source.parentElement.hidden = !project;
      source.innerHTML = project ? project.options.map((x,i)=>`<option value="${i}">${safe(x.label)}</option>`).join('') : '';
      submit.disabled = !project;
    };
    submit.onclick = async ()=>{
      const project=projects[folder.value], option=project?.options[source.value];
      if (!option || submit.disabled) return;
      submit.disabled = source.disabled = folder.disabled = true;
      let sent=false;
      try {
        if (!await ctx.confirm({title:'Move this chat permanently?',danger:true,yes:'Move chat',
          rows:[{label:'Chat',from:s.label || s.title || s.key,to:label(project)},{label:'Starting point',from:'General workspace',to:option.label}],
          note:'This cannot be undone. Project setup scripts may run. '+(source.value==='0' ?
            'Original files stay in place and are not copied.' : 'Copies the current commit and unsaved files at move time. Check for private changes before continuing. The original checkout stays in place.')}) || !node.isConnected) return;
        sent=true;
        notify(status,'Moving chat…');
        const result=await ctx.call('project.move',{...target,projectId:project.id,choice:option.choice});
        if (!result.verified || result.projectId!==project.id) throw new Error('Move not confirmed. Refresh before retrying.');
        s.projectId=project.id;
        onMoved();
        node.replaceChildren();
        node.textContent='Moved into '+label(project)+'. Refresh Sessions before making further changes.';
        ctx.toast('Project move verified','good');
      } catch (err) { notify(status,err.message,true); }
      finally { if (!sent) submit.disabled=source.disabled=folder.disabled=false; }
    };
  } catch (err) { notify(node,err.message,true); }
}
