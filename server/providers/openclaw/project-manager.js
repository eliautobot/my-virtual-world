// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Manager-only registry. Absolute paths are accepted only from a person registering a checkout.
// Existing roots, remotes and checkout paths are never forwarded to the browser or used as commands.
import { createHmac, randomBytes } from 'node:crypto';
import { describeTarget, safePath, validId } from './workspace.js';

export const PROJECT_WRITES = Object.freeze(['project.register','project.rename','project.move']);
export const PROJECT_CALLS = Object.freeze(['project.catalog','project.destinations', ...PROJECT_WRITES]);
const secrets = new WeakMap(), locks = new Set();
class ProjectError extends Error {}
const fail = (code, message) => { throw Object.assign(new ProjectError(message), { code }); };
const stale = () => fail('conflict','The project, checkout or chat changed. Refresh before trying again.');
const projectId = id => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(id);
const nameOK = s => typeof s === 'string' && !!s && s.length <= 128 && s.trim() === s &&
  !/[\x00-\x1f\x7f\\/@<>\u202a-\u202e\u2066-\u2069]/u.test(s);
function stamp(link,...values) {
  if (!secrets.has(link)) secrets.set(link, randomBytes(32));
  return createHmac('sha256',secrets.get(link)).update(JSON.stringify([link.connectionId,link.hellos,...values])).digest('hex');
}
function requireMethods(link,...methods) {
  if (!methods.every(m => link.offers(m))) fail('unsupported','This gateway does not support the requested project action.');
}
async function catalog(link) {
  const result = await link.request('projects.list',{includeObserved:false});
  if (!Array.isArray(result?.projects)) fail('unavailable','OpenClaw did not return a project list.');
  const seen = new Set(), projects = [];
  for (const item of result.projects) {
    if (!projectId(item?.id) || !['registered','cloned'].includes(item.source)) continue;
    const {id,displayName,source,repoRoot,originUrl} = item;
    if (seen.has(id)) stale();
    seen.add(id);
    projects.push({ id, name:nameOK(displayName) ? displayName : id, source,
      revision:stamp(link,id,displayName,source,repoRoot,originUrl) });
  }
  return projects;
}
function cleanRoot(path) {
  if (typeof path !== 'string' || path.length > 1024 || /[\x00-\x1f\x7f]/.test(path)) return false;
  const win = /^[a-z]:[\\/]/i.test(path);
  if (!win && (!path.startsWith('/') || path.includes('\\'))) return false;
  const relative = (win ? path.slice(3).replaceAll('\\','/') : path.slice(1));
  return safePath(relative) && !/[?*<>|"]/.test(relative);
}
async function saveProject(link, method, p) {
  const register = method === 'project.register', rpc = register ? 'projects.register' : 'projects.rename';
  requireMethods(link, rpc);
  if (!nameOK(p.name)) fail('bad_request','Enter a project name without paths, addresses or control characters.');
  let params;
  if (register) {
    if (!cleanRoot(p.path)) fail('bad_request','Use an absolute path to a Git checkout on the gateway, not a URL, hidden folder or network share.');
    params = { path:p.path, name:p.name };
  } else {
    const current = (await catalog(link)).find(item=>item.id===p.projectId);
    if (!current || current.revision !== p.revision) stale();
    if (current.name === p.name) return { verified:true, project:current };
    params = { projectId:current.id, name:p.name };
  }
  try {
    const r = await link.request(rpc,params,{againMs:0,timeoutMs:18000});
    if (projectId(r?.id) && (register || r.id === p.projectId) && r.displayName === p.name) {
      const project = (await catalog(link)).find(x=>x.id===r.id && x.name===p.name);
      if (project) return { verified:true, project };
    }
  } catch { /* Never relay a filesystem path, or replay a write after losing the response. */ }
  fail('unconfirmed',register ? 'Registration not verified. Refresh Projects before retrying. Check the Git root, at least one commit and any existing registration.' :
    'Rename not verified. Refresh Projects before retrying.');
}

function eligible(s) {
  return s.key.startsWith('agent:'+s.agentId+':') && !/^(main|unknown|global)$/i.test(s.key.split(':').slice(2).join(':')) &&
    validId(s.lifecycleRevision) && !(s.archived || s.archivedAt || s.isMain || s.isDock || s.isBackground ||
      s.hasActiveRun || s.inFlightRun || s.activeRunIds?.length || ['running','queued'].includes(s.status) ||
      s.workspaceWriteDisabledReason || s.sendDisabledReason || s.initializationPending || s.worktree ||
      (s.projectId && s.projectId !== 'workspace:'+s.agentId));
}
async function destinations(link,p) {
  requireMethods(link,'projects.moveSessionOptions','projects.moveSession','sessions.describe');
  const s = await describeTarget(link,p,true);
  const blocked = { available:false, projects:[] };
  if (!eligible(s)) return blocked;
  const result = await link.request('projects.moveSessionOptions',{sessionKey:s.key,agentId:s.agentId});
  if (result?.available !== true || !Array.isArray(result.projects)) return blocked;
  const targets = await catalog(link), projects = [], seen = new Set();
  for (const item of result.projects) {
    const project = targets.find(t=>t.id===item?.id);
    if (!project) continue;
    if (seen.has(project.id)) stale();
    seen.add(project.id);
    const options = [];
    const sign = (...args)=>stamp(link,s.key,s.agentId,s.sessionId,s.lifecycleRevision,project.revision,...args);
    options.push({ choice:sign('default'), label:'Default branch · no files copied' });
    for (const c of (Array.isArray(item.checkouts) ? item.checkouts : []).slice(0,32)) {
      if (!safePath(c?.path) || typeof c.commit!=='string' || !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/i.test(c.commit) || !Number.isSafeInteger(c.unsavedFiles) || c.unsavedFiles < 0) continue;
      options.push({ choice:sign(c.path,c.commit,c.unsavedFiles), path:c.path, commit:c.commit, unsavedFiles:c.unsavedFiles,
        label:'Copy '+c.path.split('/').pop()+' · '+c.commit.slice(0,10)+' · '+c.unsavedFiles+' unsaved' });
    }
    // Avoid offering a choice the person cannot distinguish from another checkout.
    const unique = options.filter(x=>options.filter(y=>y.label===x.label).length===1);
    projects.push({id:project.id, name:project.name, options:unique});
  }
  return {available:true,projects,revision:s.lifecycleRevision};
}
async function move(link,p) {
  if (typeof p.choice !== 'string' || !/^[a-f0-9]{64}$/.test(p.choice)) stale();
  const generation = link.hellos;
  const state = await destinations(link,p);
  const project = state.projects.find(t=>t.id===p.projectId);
  const matches = project?.options.filter(v=>v.choice===p.choice);
  if (matches?.length !== 1) stale();
  const selected = matches[0];
  // The Gateway does not accept revision fields for this operation. Recheck immediately
  // before handing over to its own session mutation guard. Do not start a run.
  const s = await describeTarget(link,{...p,revision:state.revision},true);
  if (link.hellos!==generation || !eligible(s) || !link.grants('operator.admin')) stale();
  try {
    const result = await link.request('projects.moveSession',{sessionKey:s.key,agentId:s.agentId,projectId:project.id,
      ...(selected.path ? {checkout:selected.path} : {})},{againMs:0,timeoutMs:22000});
    if (result?.status === 'moved' && result.projectId === project.id &&
        (selected.path ? result.carried?.commit === selected.commit && result.carried.unsavedFiles === selected.unsavedFiles : !result.carried)) {
      const after = await describeTarget(link,{key:s.key,agentId:s.agentId,sessionId:s.sessionId},true);
      if (after.projectId === project.id) return {verified:true,projectId:project.id};
    }
  } catch { /* May already have moved. */ }
  fail('unconfirmed','Move not verified. Check the project in OpenClaw before retrying. Background work or a running terminal can prevent a move.');
}
export async function projectCall(link,method,p,access) {
  if (access !== 'full' || !link.grants('operator.admin')) fail('forbidden','Full gateway access is required for project management.');
  if (!PROJECT_CALLS.includes(method)) fail('unsupported','Unknown project action.');
  requireMethods(link,'projects.list');
  try {
    if (method==='project.catalog') return {projects:await catalog(link)};
    if (method==='project.destinations') {
      const {available,projects} = await destinations(link,p);
      return {available,projects:projects.map(x=>({...x,options:x.options.map(({choice,label})=>({choice,label}))}))};
    }
    const lock = String(link.connectionId);
    if (locks.has(lock)) fail('conflict','A project change is already in progress.');
    locks.add(lock);
    try { return await (method==='project.move' ? move(link,p) : saveProject(link,method,p)); }
    finally { locks.delete(lock); }
  } catch (e) {
    if (e instanceof ProjectError) throw e;
    if (e?.code === 'conflict') stale();
    fail('unavailable','Project information is unavailable. Check your access and refresh.');
  }
}
