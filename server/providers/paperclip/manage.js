// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Typed operations, not an HTTP proxy. Full management is a separate, explicit grant.
// Never relay an adapter config, environment, runner command, key, raw run or entire issue.
import {fail,incompatible} from '../remote.js';
import {approvals,resolve,budget,changeBudget} from './governance.js';
import {uuid,cancelSelected,listRuns} from './activity.js';

const roles=['ceo','cto','cmo','cfo','security','engineer','designer','pm','qa','devops','researcher','general'];
const priorities=['critical','high','medium','low'];
const invalid=()=>fail('bad_request','Check the selected Paperclip agent and fields.');
const stale=()=>fail('stale','This item changed. Refresh before trying again.');
const unverified=()=>fail('unconfirmed','Could not verify the change. Check Paperclip before submitting again.');
const safeLabel=(x,max=120)=>typeof x==='string'?x.slice(0,max):'';
const string=(x,n)=>typeof x==='string' && x.trim() && x.length<=n && !/[\x00-\x1f]/.test(x);
const token=x=>typeof x==='string' && /^[a-zA-Z0-9_:+./@-]{1,512}$/.test(x);
const within=(x,options)=>{ if (!options.includes(x)) throw invalid(); return x; };
const revision=x=>typeof x==='string' && /^[a-f0-9]{64}$/.test(x);
const company=l=>'/companies/'+l.config.companyId;
const guard=(l,id,row)=>{ if (row?.id!==id || row.companyId!==l.config.companyId) throw incompatible(); return row; };
async function write(l,path,body,method='POST') {
  try { return await l.request(path,{method,body,timeoutMs:11000}); }
  catch (e) { if (e.status>=400 && e.status<500) throw e; throw unverified(); }
}
async function configuration(l,id) {
  const c=guard(l,id,await l.request('/agents/'+id+'/configuration',{timeoutMs:5000}));
  if (!revision(c.configurationRevision) || !string(c.name,500) || !roles.includes(c.role) ||
      !Number.isSafeInteger(c.budgetMonthlyCents) || c.budgetMonthlyCents<0) throw incompatible();
  return c;
}
async function catalog(l,c) {
  if (!/^[a-z0-9_-]{1,64}$/.test(c.adapterType)) return [];
  const q=new URLSearchParams({agentId:c.id});
  const cfg=c.adapterConfig || {};
  if (uuid(c.defaultEnvironmentId)) q.set('environmentId',c.defaultEnvironmentId);
  for (const k of ['provider','acpxAgent']) if (typeof cfg[k]==='string' && /^[a-z0-9_-]{1,64}$/.test(cfg[k])) q.set(k,cfg[k]);
  const binding=c.runtimeConfig?.aiConnection;
  if (binding?.mode==='router') {
    if (!uuid(binding.connectionId)) return [];
    q.set('poolId',binding.connectionId);
  }
  const rows=await l.request(company(l)+'/adapters/'+c.adapterType+'/models?'+q,{timeoutMs:6500});
  if (!Array.isArray(rows)) throw incompatible();
  return rows.filter(x=>token(x?.id)).slice(0,1000).map(x=>x.id);
}
async function settings(l,id) {
  const c=await configuration(l,id);
  let models=[],modelError='';
  try { models=await catalog(l,c); }
  catch { modelError='Model catalog unavailable. Check adapter permissions in Paperclip.'; }
  return {agentId:id,name:c.name,role:c.role,title:safeLabel(c.title,500),status:safeLabel(c.status,32),
    budgetMonthlyCents:c.budgetMonthlyCents,adapterType:safeLabel(c.adapterType,64),revision:c.configurationRevision,
    model:token(c.adapterConfig?.model)?c.adapterConfig.model:'',roles,models,modelError};
}
async function update(l,p) {
  const {agentId:id,changes}=p,c=await configuration(l,id);
  if (p.revision!==c.configurationRevision) throw stale();
  if (!changes || typeof changes!=='object' || Array.isArray(changes) || !Object.keys(changes).length) throw invalid();
  const body={expectedConfigurationRevision:p.revision};
  for (const [k,v] of Object.entries(changes)) {
    if (k==='model' && token(v) && (await catalog(l,c)).includes(v)) body.adapterConfig={model:v};
    else if (k==='role') body.role=within(v,roles);
    else if (k==='name' && string(v,120)) body.name=v;
    else if (k==='title' && (v==='' || string(v,200))) body.title=v||null;
    else throw invalid();
  }
  // Paperclip merges adapterConfig; never replace the object or echo redacted values.
  await write(l,'/agents/'+id,body,'PATCH');
  const after=await configuration(l,id);
  for (const k of Object.keys(changes)) {
    if (k==='model' ? after.adapterConfig?.model!==changes.model : after[k]!==body[k]) throw unverified();
  }
  return {ok:true,agentId:id};
}
async function lifecycle(l,p,pause) {
  const id=p.agentId,path='/agents/'+id;
  const before=guard(l,id,await l.request(path,{timeoutMs:5000}));
  if (before.status!==p.status || !(pause?['idle','running','active','error']:['paused']).includes(before.status)) throw stale();
  await write(l,path+(pause?'/pause':'/resume'),{});
  const after=guard(l,id,await l.request(path,{timeoutMs:5000}));
  if (pause?after.status!=='paused':!['idle','active','running'].includes(after.status)) throw unverified();
  return {ok:true,agentId:id};
}
// Paperclip resolves runner availability per company/environment. Only offer its
// enabled built-in local defaults; plugin installation and secrets belong on the board.
async function discover(l) {
  if (l.config.agentId) throw invalid();
  const rows=await l.request('/adapters?companyId='+l.config.companyId,{timeoutMs:5000});
  if (!Array.isArray(rows)) throw incompatible();
  const adapters=[],seen=new Set();
  for (const a of rows) {
    if (typeof a?.type!=='string' || a.type.length>64 || !/^[a-z0-9_]+_local$/.test(a.type)) continue;
    if (seen.has(a.type)) throw incompatible();
    seen.add(a.type);
    if (a.source==='builtin' && a.loaded===true && a.disabled===false && !a.overriddenBuiltin && !a.overridePaused &&
        Array.isArray(a.supportedRunners) && ['legacy','paperclip'].includes(a.defaultRunner) &&
        a.supportedRunners.includes(a.defaultRunner)) adapters.push(a.type);
  }
  return {roles,adapters};
}
async function create(l,p) {
  if (l.config.agentId || !string(p.name,120) || (p.reportsTo && !l.allowed.has(p.reportsTo))) throw invalid();
  const {adapters}=await discover(l);
  const body={name:p.name,role:within(p.role,roles),adapterType:within(p.adapterType,adapters),reportsTo:p.reportsTo||null};
  // The native hire endpoint enforces company approval policy; direct creation does not support pending hires.
  const receipt=await write(l,company(l)+'/agent-hires',body);
  const emitted=receipt?.agent,approval=receipt?.approval;
  if (!uuid(emitted?.id) || emitted.companyId!==l.config.companyId || l.allowed.has(emitted.id)) throw unverified();
  const pendingApproval=approval!==null;
  if (pendingApproval && (!uuid(approval?.id) || approval.companyId!==l.config.companyId ||
      approval.type!=='hire_agent' || approval.status!=='pending' || approval.payload?.agentId!==emitted.id))
    throw unverified();
  let row;
  try { row=guard(l,emitted.id,await l.request('/agents/'+emitted.id,{timeoutMs:5000})); }
  catch { throw unverified(); }
  if (row.name!==p.name || row.role!==p.role || (row.reportsTo||null)!==body.reportsTo ||
      !row.status || pendingApproval!==(row.status==='pending_approval' || row.lifecycleState==='pending_approval')) throw unverified();
  return {ok:true,agentId:row.id,pendingApproval};
}
async function entry(l,id) {
  const path='/agents/'+id+'/instructions-bundle';
  const bundle=await l.request(path,{timeoutMs:5000});
  if (bundle?.agentId!==id || bundle.companyId!==l.config.companyId) throw incompatible();
  if (bundle.mode!=='managed' || !/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,200}\.md$/i.test(bundle.entryFile))
    throw fail('unsupported','Only managed, versioned Markdown entry instructions can be edited here.');
  const file=await l.request(path+'/file?path='+encodeURIComponent(bundle.entryFile),{timeoutMs:5000});
  const r=file?.revision;
  if (!uuid(r?.id) || r.agentId!==id || r.companyId!==l.config.companyId || r.entryFile!==bundle.entryFile ||
      file.path!==bundle.entryFile || !file.isEntryFile || typeof file.content!=='string' || file.content.length>100000)
    throw fail('unsupported','No verifiable instruction revision under 100,000 characters. Open the entry in Paperclip.');
  return {file:file.path,content:file.content,revision:r.id,editable:bundle.editable===true && file.editable===true};
}
async function instructions(l,p) {
  const before=await entry(l,p.agentId);
  if (!before.editable || p.revision!==before.revision || p.file!==before.file) throw stale();
  if (typeof p.content!=='string' || !p.content.trim() || p.content.length>100000 || p.content===before.content) throw invalid();
  const written=await write(l,'/agents/'+p.agentId+'/instructions-bundle/file',
    {baseRevisionId:before.revision,path:before.file,content:p.content},'PUT');
  if (written?.content!==p.content || !uuid(written.revision?.id) || written.revision.id===before.revision ||
      written.revision.agentId!==p.agentId || written.revision.companyId!==l.config.companyId || written.path!==p.file) throw unverified();
  return {ok:true};
}
function task(l,id,row) {
  if (!uuid(row?.id) || row.companyId!==l.config.companyId || row.assigneeAgentId!==id ||
      row.scope!=='board' || row.conversationAgentId || row.conversationUserId) throw incompatible();
  return {id:row.id,title:safeLabel(row.title,240),status:safeLabel(row.status,40),priority:safeLabel(row.priority,20),
    identifier:safeLabel(row.identifier,60),version:Number.isSafeInteger(row.statusVersion)?row.statusVersion:null};
}
async function taskList(l,id) {
  const rows=await l.request(company(l)+'/issues?scope=board&assigneeAgentId='+id+'&limit=50');
  if (!Array.isArray(rows)) throw incompatible();
  return {tasks:rows.slice(0,50).map(row=>task(l,id,row))};
}
async function createTask(l,p) {
  if (!string(p.title,240) || typeof p.description!=='string' || p.description.length>10000) throw invalid();
  const body={title:p.title,description:p.description,status:'backlog',scope:'board',assigneeAgentId:p.agentId,
    priority:within(p.priority,priorities)};
  const issue=await write(l,company(l)+'/issues',body);
  if (!uuid(issue?.id) || issue.companyId!==l.config.companyId || issue.assigneeAgentId!==p.agentId) throw unverified();
  const row=task(l,p.agentId,guard(l,issue.id,await l.request('/issues/'+issue.id)));
  if (row.title!==p.title || row.status!=='backlog' || row.priority!==body.priority) throw unverified();
  return {ok:true,issueId:issue.id};
}
async function startTask(l,p) {
  if (!uuid(p.issueId) || !Number.isSafeInteger(p.version) || p.version<0) throw invalid();
  const path='/issues/'+p.issueId;
  const existing=task(l,p.agentId,guard(l,p.issueId,await l.request(path,{timeoutMs:5000})));
  if (existing.status!=='backlog' || existing.version!==p.version) throw stale();
  // This narrow action is guarded by Paperclip's status/assignment version in the transaction.
  const result=task(l,p.agentId,await write(l,path,{status:'todo',expectedStatusVersion:p.version},'PATCH'));
  if (result.id!==p.issueId || !['todo','in_progress'].includes(result.status)) throw unverified();
  return {ok:true};
}
export async function manage(l,method,p) {
  if (l.config.access!=='full') throw fail('forbidden','Choose Chat and management on the Paperclip connection.');
  const id=p?.agentId;
  if (method!=='agents.create' && method!=='agents.options' && !l.allowed.has(id)) throw invalid();
  switch (method) {
    case 'agents.options': return discover(l);
    case 'agents.create': return create(l,p);
    case 'agents.settings': return settings(l,id);
    case 'agents.update': return update(l,p);
    case 'agents.pause': return lifecycle(l,p,true);
    case 'agents.resume': return lifecycle(l,p,false);
    case 'approvals.list': return approvals(l,id,p);
    case 'approvals.resolve': return resolve(l,p,write);
    case 'budgets.read': return budget(l,id);
    case 'budgets.update': return changeBudget(l,p,write);
    case 'runs.list': return listRuns(l,id);
    case 'runs.cancel': return cancelSelected(l,id,p.runId);
    case 'instructions.read': return entry(l,id);
    case 'instructions.update': return instructions(l,p);
    case 'issues.list': return taskList(l,id);
    case 'issues.create': return createTask(l,p);
    case 'issues.update': return startTask(l,p);
    default: throw fail('unsupported','Unknown Paperclip operation.');
  }
}
