// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import {test} from 'node:test';
import {randomUUID as id} from 'node:crypto';
import assert from 'node:assert/strict';
import {manage} from '../server/providers/paperclip/manage.js';
import {monitor,progress,stop} from '../server/providers/paperclip/activity.js';
import {BUILTIN_MANIFESTS} from '../server/providers/manifest.js';
const api=process.env.PAPERCLIP_TEST_SHARED?await import(process.env.PAPERCLIP_TEST_SHARED):null;
const companyId=id(),agentId=id(),path='/agents/'+agentId,company='/companies/'+companyId;
const secret=id(),revision='1'.repeat(64),user=id(),runId=id();
const link=(request,access='full')=>({request,allowed:new Set([agentId]),config:{companyId,access}});
const manageAs=(l,m,params={})=>manage(l,m,{agentId,...params});
const catalog='/adapters?companyId='+companyId;
const local={source:'builtin',type:'codex_local',loaded:true,disabled:false,supportedRunners:['legacy'],defaultRunner:'legacy'};
const clean=x=>assert(!JSON.stringify(x).includes(secret));

test('all destructive menu operations are audited and denied without an explicit full grant',async()=>{
  const keys=['agents.create','agents.update','agents.pause','agents.resume','runs.cancel','issues.create','issues.update','instructions.update','approvals.resolve','budgets.update'];
  const m=BUILTIN_MANIFESTS.find(x=>x.id==='paperclip');
  assert.deepEqual([...m.menuWrite].sort(),[...keys].sort());
  assert.equal(m.fields.find(f=>f.key==='access').default,'chat');
  for(const method of keys.concat(['agents.settings','runs.list','issues.list','instructions.read','approvals.list','budgets.read'])) {
    const l=link(()=>assert.fail('unexpected call'),'chat');
    await assert.rejects(manageAs(l,method),{code:'forbidden'});
    delete l.config.access;
    await assert.rejects(manageAs(l,method),{code:'forbidden'});
    l.config.access='full';l.config.agentId=agentId;
    await assert.rejects(manageAs(l,method,{agentId:id(),name:'A',role:'engineer',adapterType:'codex_local'}),{code:'bad_request'});
  }
});
test('model catalog, configuration guards and identity patch send only changed fields',async()=>{
  let c={id:agentId,companyId,name:'Ada',role:'ceo',status:'idle',budgetMonthlyCents:400,
    configurationRevision:revision,adapterType:'codex_local',adapterConfig:{model:'a',env:secret},runtimeConfig:{secret}};
  const changes={name:'Beta',role:'engineer',title:'Lead',model:'b'};
  let writes=0;
  const l=link(async(url,o)=>{
    if(url===path+'/configuration') return c;
    if(url===company+'/adapters/codex_local/models?agentId='+agentId) return [{id:'b',label:secret}];
    assert.equal(url,path);assert.equal(o.method,'PATCH');writes++;
    assert.deepEqual(o.body,{expectedConfigurationRevision:revision,name:'Beta',role:'engineer',title:'Lead',
      adapterConfig:{model:'b'}});
    api?.updateAgentSchema.parse(o.body);
    c={...c,...o.body};return c;
  });
  const view=await manageAs(l,'agents.settings');clean(view);assert.deepEqual(view.models,['b']);
  for(const bad of [{model:'nonexistent'},{budgetMonthlyCents:-1},{adapterConfig:{}},{env:'secret'},{permissions:{}},{}])
    await assert.rejects(manageAs(l,'agents.update',{revision,changes:bad}),{code:'bad_request'});
  await assert.rejects(manageAs(l,'agents.update',{revision:'stale',changes}),{code:'stale'});
  assert((await manageAs(l,'agents.update',{revision,changes})).ok);assert.equal(writes,1);
  c.companyId=id();await assert.rejects(manageAs(l,'agents.settings'),{code:'incompatible'});
});
test('agent creation, pause and resume require scoped identity, status and readback',async()=>{
  let row={companyId,id:id(),name:'Sam',role:'general',adapterType:'codex_local',reportsTo:agentId,status:'idle'};
  const l=link(async(url,o)=>{
    if(url===catalog) return [local];
    if(url===company+'/agent-hires') {
      assert.equal(o.method,'POST');api?.createAgentHireSchema.parse(o.body);assert(!o.body.adapterConfig);
      return {agent:row,approval:null};
    }
    if (url==='/agents/'+row.id) return row;
    if (url==='/agents/'+row.id+'/pause') row.status='paused';
    else if (url==='/agents/'+row.id+'/resume') row.status='idle';
    else assert.fail(url);
    return row;
  });
  const created=await manageAs(l,'agents.create',{...row,adapterConfig:{env:secret}});
  assert.equal(created.agentId,row.id);assert.equal(created.pendingApproval,false);
  l.allowed.add(row.id);
  await assert.rejects(manage(l,'agents.pause',{agentId:row.id,status:'running'}),{code:'stale'});
  for(const m of ['agents.pause','agents.resume']) assert((await manage(l,m,{agentId:row.id,status:row.status})).ok);
});
test('backlog issue creation, guarded promotion and chat/task separation',async()=>{
  let issue={companyId,id:id(),statusVersion:4,secret};
  const l=link(async(url,o)=>{
    if (url===company+'/issues') {api?.createIssueSchema.parse(o.body);Object.assign(issue,o.body);return issue;}
    if (url.startsWith(company+'/issues?scope=board&assigneeAgentId='+agentId)) return [issue];
    assert.equal(url,'/issues/'+issue.id);
    if(o?.method==='PATCH') {
      api?.updateIssueSchema.parse(o.body);
      assert.deepEqual(o.body,{status:'todo',expectedStatusVersion:4});issue.status='todo';
    }
    return issue;
  });
  assert((await manageAs(l,'issues.create',{title:'Confirm',description:'task',priority:'high'})).ok);
  const tasks=await manageAs(l,'issues.list');clean(tasks);
  const p={issueId:issue.id,version:4};
  await assert.rejects(manageAs(l,'issues.update',{...p,version:1}),{code:'stale'});
  assert((await manageAs(l,'issues.update',p)).ok);
  issue.scope='chat';await assert.rejects(manageAs(l,'issues.list'),{code:'incompatible'});
});
test('only a managed entry accepts a revision-bound edit, never a client-provided path',async()=>{
  let revisionId=id(),mode='managed';
  const file='AGENTS.md';
  const l=link(async(url,o)=>{
    if (url===path+'/instructions-bundle') return {companyId,agentId,mode,entryFile:file,editable:true,secret};
    let content='Original';
    if (o?.method==='PUT') {
      assert.equal(url,path+'/instructions-bundle/file');assert.equal(o.body.baseRevisionId,revisionId);
      api?.upsertAgentInstructionsFileSchema.parse(o.body);
      revisionId=id();content=o.body.content;
    } else assert.equal(url,path+'/instructions-bundle/file?path='+file);
    return {content,secret,path:file,isEntryFile:true,editable:true,revision:{id:revisionId,agentId,companyId,entryFile:file}};
  });
  const read=await manageAs(l,'instructions.read');clean(read);
  const params={...read,content:'Changed'};
  await assert.rejects(manageAs(l,'instructions.update',{...params,file:'../unsafe'}),{code:'stale'});
  assert((await manageAs(l,'instructions.update',params)).ok);
  await assert.rejects(manageAs(l,'instructions.update',params),{code:'stale'});
  mode='external';await assert.rejects(manageAs(l,'instructions.read'),{code:'unsupported'});
});
test('external activity, model/tool status and scoped history never expose logs or arbitrary labels',async()=>{
  const run={companyId,agentId,id:runId,status:'running',currentToolName:'bash',secret,currentStatusMessage:secret};
  let rows=[run,{...run,agentId:id()},{...run,redacted:true}];
  const l=link(async()=>rows);
  assert.deepEqual(await monitor(l),[{agentKey:agentId,task:'Running a command'}]);
  rows=[run];clean(await manageAs(l,'runs.list'));
  run.currentToolName=secret;clean(await monitor(l));
  run.execution={phase:'waiting_for_access'};
  assert.equal((await monitor(l))[0].task,'Waiting for access');
  run.status='succeeded';assert.deepEqual(await monitor(l),[]);
  run.companyId=id();await assert.rejects(monitor(l),{code:'incompatible'});
});
function sample() {
  const receipt=id(),issue={id:id(),companyId};
  const run={companyId,agentId,id:runId,status:'running',contextSnapshot:{issueId:issue.id,wakeCommentId:receipt},currentToolName:'bash',secret};
  const turn={agentId,issue,receipt,started:true,base:{runId:'office'}};
  const writes=[],events=[];
  const l=link(async(url,o)=>{
    if(url==='/issues/'+issue.id+'/live-runs') return [run];
    const heart='/heartbeat-runs/'+run.id;
    if(url===heart) return run;
    assert.equal(url,heart+'/cancel');assert.equal(o.method,'POST');writes.push(o.body);
    if (!run.noop) run.status='cancelled';
    return run;
  });
  const chat={link:l,current:new Map([[agentId,turn]]),comments:async()=>[],
    emit:(r,e)=>events.push(e),end:(r,e)=>{events.push(e);r.ended=true;}};
  return {l,chat,turn,run,writes,events};
}
test('chat progress, exact Stop, native cancellation evidence and terminal state',async()=>{
  const {chat,turn,events,writes}=sample();
  await progress(chat,turn);await progress(chat,turn);
  assert.deepEqual(events,[{type:'run.status',phase:'Running a command'}]);
  assert((await stop(chat,{runId:'office'})).aborted);
  assert.deepEqual(events.at(-1),{status:'stopped'});assert.equal(writes.length,1);
  await assert.rejects(stop(chat,{runId:'office'}),{code:'stale'});
});
test('Stop refuses other agents, wrong company, coalesced work, unverified results and superseded messages',async()=>{
  for(const bad of [x=>x.run.agentId=id(),x=>x.run.companyId=id(),x=>x.run.contextSnapshot.wakeCommentIds=[id()],
    x=>x.run.contextSnapshot.issueId=id(),x=>x.chat.comments=async()=>[{authorType:'user',user}],
    x=>x.run.execution={canStop:false}]) {
    const b=sample();bad(b);await assert.rejects(stop(b.chat,{runId:'office'}));assert.equal(b.writes.length,0);
  }
  const b=sample();b.run.noop=true;
  await assert.rejects(stop(b.chat,{runId:'office'}),{code:'unconfirmed'});
  assert.equal(b.events.length,0);
  assert.equal(b.writes.length,1);
});
test('board Stop refuses a mismatched desk, then cancels only the selected run',async()=>{
  const b=sample();
  await assert.rejects(manageAs(b.l,'runs.cancel',{runId:'../invalid'}),{code:'stale'});
  b.run.agentId=id();await assert.rejects(manageAs(b.l,'runs.cancel',{runId}),{code:'incompatible'});
  b.run.agentId=agentId;
  assert((await manageAs(b.l,'runs.cancel',{runId})).ok);assert.equal(b.writes.length,1);
});
test('board approvals are agent-specific and only complete reviewed text can be approved',async()=>{
  const a={id:id(),companyId,requestedByAgentId:agentId,status:'pending',type:'request_board_approval',
    payload:{title:'Review',summary:'Do this?',risks:['risk']}};
  const b={...a,id:id(),payload:{config:secret,summary:'hidden'}};
  let saved;
  const l=link(async(url,o)=>{
    if (url===company+'/approvals?status=pending') return [a,b,{...a,id:id(),requestedByAgentId:id()}];
    if (url==='/approvals/'+a.id) return saved||a;
    if (url==='/approvals/'+b.id) return b;
    assert.equal(url,'/approvals/'+a.id+'/approve');
    api?.resolveApprovalSchema.parse(o.body);
    return saved={...a,status:'approved',decidedByUserId:user,decisionNote:o.body.decisionNote,decidedAt:new Date().toISOString()};
  });
  l.userId=user;
  const {items}=await manageAs(l,'approvals.list');clean(items);assert.equal(items.length,2);
  assert.equal(items[1].fields,null);
  const resolve=i=>manageAs(l,'approvals.resolve',{approvalId:items[i].id,revision:items[i].revision,action:'approve',note:'Go'});
  await assert.rejects(resolve(1),{code:'stale'});
  a.payload.title='Changed';await assert.rejects(resolve(0),{code:'stale'});
  a.payload.title='Review';assert((await resolve(0)).ok);
});
test('spending policy targets only the selected agent and refuses stale or unverifiable writes',async()=>{
  const policy={policyId:id(),companyId,scopeId:agentId,scopeType:'agent',metric:'billed_cents',
    windowKind:'calendar_month_utc',amount:900,warnPercent:80,hardStopEnabled:true,notifyEnabled:true,isActive:true};
  const l=link(async(url,o)=>{
    if(url===company+'/budgets/overview') return {companyId,policies:[policy,{...policy,scopeType:'company',scopeName:secret}]};
    assert.equal(url,company+'/budgets/policies');assert.equal(o.body.scopeId,agentId);
    assert.equal(o.body.scopeType,'agent');api?.upsertBudgetPolicySchema.parse(o.body);
    return {...policy,...o.body};
  });
  const before=await manageAs(l,'budgets.read');clean(before);
  const p={...before,amount:700};
  await assert.rejects(manageAs(l,'budgets.update',{...p,amount:0}),{code:'bad_request'});
  policy.amount=100;await assert.rejects(manageAs(l,'budgets.update',p),{code:'stale'});
  policy.amount=900;assert((await manageAs(l,'budgets.update',p)).ok);
});
test('adapter model catalog uses the official AI router binding without revealing the pool',async()=>{
  const pool=id();
  const l=link(async url=>{
    if(url===path+'/configuration') return {id:agentId,companyId,name:'Ada',role:'general',budgetMonthlyCents:100,
      configurationRevision:revision,adapterType:'codex_local',runtimeConfig:{aiConnection:{mode:'router',connectionId:pool}}};
    assert.equal(url,company+'/adapters/codex_local/models?agentId='+agentId+'&poolId='+pool);
    return [{id:'pool-model'}];
  });
  const view=await manageAs(l,'agents.settings');
  assert.deepEqual(view.models,['pool-model']);
  assert(!JSON.stringify(view).includes(pool));
});

test('hire options follow enabled company runners and recheck before write; pending approval must name this hire',async()=>{
  const agent={companyId,id:id(),name:'Dev',role:'general',adapterType:'hermes_local',status:'pending_approval'};
  const approval={id:id(),companyId,type:'hire_agent',status:'pending',payload:{agentId:agent.id,secret}};
  const candidate={...local,type:agent.adapterType,defaultRunner:'paperclip',supportedRunners:['paperclip'],secret};
  let writes=0;
  const l=link(async(url,o)=>{
    if (url===catalog) return [candidate,{...local,source:'external'},{...local,type:'foo_local',disabled:true},
      {...local,type:'unknown_local',supportedRunners:[]},{...local,type:'process'},
      {...local,type:'plugin_local',overriddenBuiltin:true},{...local,type:'failed_local',loaded:false}];
    if (url==='/agents/'+agent.id) return agent;
    assert.equal(url,company+'/agent-hires');
    api?.createAgentHireSchema.parse(o.body);writes++;
    return {agent,approval};
  });
  const view=await manageAs(l,'agents.options');clean(view);
  assert.deepEqual(view.adapters,[agent.adapterType]);
  if(api) assert.deepEqual(view.roles,api.AGENT_ROLES);
  l.config.agentId=agentId;
  await assert.rejects(manageAs(l,'agents.options'),{code:'bad_request'});
  l.config.agentId='';
  candidate.disabled=true;
  await assert.rejects(manageAs(l,'agents.create',agent),{code:'bad_request'});
  candidate.disabled=false;
  assert.equal(writes,0);
  assert.deepEqual(await manageAs(l,'agents.create',agent),{ok:true,agentId:agent.id,pendingApproval:true});
  approval.payload.agentId=id();
  await assert.rejects(manageAs(l,'agents.create',agent),{code:'unconfirmed'});
});
test('fast terminal failures use native execution evidence, never a guess or a Stop target',async()=>{
  for (const mode of ['valid','wrong receipt','recovery','superseded','retry','older generation','redacted','other agent']) {
    const {chat,turn,events,writes,l,run}=sample();
    turn.issue.conversationSessionGeneration=1;
    run.status='failed';
    const latest={agentId,runId:run.id};
    if(mode==='wrong receipt') run.contextSnapshot.wakeCommentId=id();
    if(mode==='recovery') latest.recoveryAction={id:id()};
    if(mode==='superseded') run.execution={successorRunId:id()};
    if(mode==='retry') {run.status='cancelled';run.execution={phase:'retry_scheduled'};}
    if(mode==='older generation') run.contextSnapshot.conversationSessionGeneration=0;
    if(mode==='redacted') run.redacted=true;
    if(mode==='other agent') latest.agentId=id();
    let executionReads=0;
    const request=l.request;
    l.request=async(url,o)=>{
      if(url==='/issues/'+turn.issue.id+'/live-runs') return [];
      if(url==='/issues/'+turn.issue.id+'/execution') {executionReads++;return latest;}
      return request(url,o);
    };
    await assert.rejects(stop(chat,{runId:'office'}),{code:'stale'});
    assert.equal(executionReads,0);
    await progress(chat,turn);
    assert.equal(executionReads,1);assert.equal(writes.length,0);
    if(mode==='valid') {assert.equal(events[0].status,'error');assert.match(events[0].error,/failed/);}
    else assert.deepEqual(events,[],mode);
  }
});

test('native decisions require a current preview, matching actor, note and persisted board status',async()=>{
  for (const [action,status] of Object.entries({approve:'approved',reject:'rejected',cancel:'cancelled','request-revision':'revision_requested'})) {
    const row={companyId,id:id(),type:'approve_ceo_strategy',payload:{strategy:'Review me'},requestedByAgentId:agentId,
      requestedByUserId:null,status:action==='cancel'?'revision_requested':'pending'};
    const path='/approvals/'+row.id;
    let post=0,stored,change={};
    const l=link(async(url,o)=>{
      if (url===company+'/approvals?status='+row.status) return [row];
      if (url===path) return stored?{...stored,...change}:row;
      assert.equal(url,path+'/'+action);assert.equal(o.method,'POST');
      assert.deepEqual(o.body,action==='cancel'?{reason:'Reviewed'}:{decisionNote:'Reviewed'});
      const schema=action==='cancel'?'cancelApprovalSchema':action==='request-revision'?'requestApprovalRevisionSchema':'resolveApprovalSchema';
      if(api) api[schema].parse(o.body);
      post++;
      return stored={...row,status,decidedByUserId:user,decisionNote:'Reviewed',decidedAt:new Date().toISOString()};
    });
    l.userId=user;
    const {items}=await manageAs(l,'approvals.list',{status:row.status});
    const submit=()=>manageAs(l,'approvals.resolve',{action,note:'Reviewed',approvalId:row.id,revision:items[0].revision});
    for (const bad of [{status:'pending'},{decidedByUserId:id()},{requestedByAgentId:id()},{id:id()},
      {decisionNote:'Another decision'},{payload:{strategy:'changed'}},{decidedAt:null}]) {
      stored=null;change=bad;
      const previous=post;
      await assert.rejects(submit(),{code:'unconfirmed'});assert.equal(post,previous+1);
    }
    stored=null;change={};
    const [a,b]=await Promise.allSettled([submit(),submit()]);
    assert.deepEqual(a.value,{ok:true,status,approvalId:row.id});assert.equal(b.reason.code,'busy');
    await assert.rejects(submit(),{code:'stale'});
  }
});

test('board history is paginated and exposes neither hidden configurations nor unscoped hires',async()=>{
  const rows=Array.from({length:21},()=>({id:id(),companyId,status:'pending',type:'request_board_approval',
    requestedByAgentId:agentId,payload:{summary:'***REDACTED***'}}));
  const hire={id:id(),companyId,type:'hire_agent',status:'pending',requestedByAgentId:null,requestedByUserId:user,
    payload:{agentId,adapterConfig:{key:secret}}};
  const l=link(async url=>{
    if (url==='/approvals/'+hire.id) return hire;
    assert.equal(url,company+'/approvals?status=pending');
    return [...rows,hire,{...hire,id:id(),requestedByUserId:id()},{...hire,id:id(),payload:{agentId:id()}}];
  });
  l.userId=user;
  const first=await manageAs(l,'approvals.list');clean(first);
  assert.equal(first.items.length,20);assert.equal(first.total,22);assert(first.items.every(x=>!x.fields));
  const last=await manageAs(l,'approvals.list',{page:1});clean(last);assert.equal(last.items.length,2);
  const card=last.items[1];assert.equal(card.id,hire.id);assert.equal(card.fields,null);
  await assert.rejects(manageAs(l,'approvals.resolve',{approvalId:hire.id,revision:card.revision,action:'approve',note:''}),{code:'stale'});
  for(const params of [{status:'all'},{status:'approved&view=all'},{page:-1}])
    await assert.rejects(manageAs(l,'approvals.list',params),{code:'bad_request'});
});

test('agent-only budget incidents: verify current hard stop, native decision and actual policy readback',async()=>{
  for (const raise of [false,true]) {
    const policyId=id(),incidentId=id(),approvalId=id(),status=raise?'approved':'rejected';
    const scope={scopeType:'agent',scopeId:agentId,policyId,metric:'billed_cents',windowKind:'calendar_month_utc',
      windowStart:new Date(Date.now()-100000).toISOString(),windowEnd:new Date(Date.now()+100000).toISOString()};
    const alert={...scope,thresholdType:'hard'};
    const row={id:approvalId,companyId,type:'budget_override_required',status:'pending',requestedByAgentId:null,
      requestedByUserId:null,payload:{...alert,budgetAmount:500}};
    const incident={...alert,companyId,id:incidentId,status:'open',amountLimit:500,approvalId,approvalStatus:'pending'};
    const policy={...scope,companyId,status:'hard_stop',amount:500,warnPercent:80,observedAmount:520,observedAmountExact:'520',
      paused:true,pauseReason:'budget',isActive:true,notifyEnabled:true,hardStopEnabled:true,unpricedEventCount:0,pendingRunCount:0};
    let posts=0,done=false,failReadback=true;
    const d={companyId,policies:[policy],activeIncidents:[incident]};
    const l=link(async(url,o)=>{
      if (url===company+'/approvals?status=pending') return [row,{...row,id:id(),payload:{...row.payload,scopeType:'company'}}];
      if (url==='/approvals/'+approvalId) return done?{...row,status,decidedByUserId:user,decisionNote:null,decidedAt:new Date().toISOString()}:row;
      if (url===company+'/budgets/overview') return done && !failReadback?
        {...d,activeIncidents:[],policies:[{...policy,amount:raise?800:500,paused:!raise}]}:d;
      assert.equal(url,company+'/budget-incidents/'+incidentId+'/resolve');
      assert.deepEqual(o.body,raise?{action:'raise_budget_and_resume',amount:800,decisionNote:null}:{action:'keep_paused',decisionNote:null});
      api?.resolveBudgetIncidentSchema.parse(o.body);
      posts++;done=true;return {...incident,status:raise?'resolved':'dismissed',approvalStatus:status};
    });
    l.userId=user;
    const {items}=await manageAs(l,'approvals.list');
    assert.equal(items.length,1);assert.equal(items[0].incident.id,incidentId);
    const action=raise?'raise_budget_and_resume':'keep_paused';
    const submit=(options={})=>manageAs(l,'approvals.resolve',{approvalId,revision:items[0].revision,action,note:'',
      ...(raise?{amount:800}:{}),...options});
    await assert.rejects(submit({action:'approve'}),{code:'stale'});
    if (raise) await assert.rejects(submit({amount:519}),{code:'bad_request'});
    policy.unpricedEventCount=1;
    await assert.rejects(submit(),{code:'stale'});
    policy.unpricedEventCount=0;
    d.activeIncidents.push({...incident,id:id()});
    await assert.rejects(submit(),{code:'stale'});
    d.activeIncidents.pop();
    assert.equal(posts,0);
    await assert.rejects(submit(),{code:'unconfirmed'});assert.equal(posts,1);
    done=false;failReadback=false;
    assert.deepEqual(await submit(),{ok:true,status,approvalId});assert.equal(posts,2);
  }
});

test('sensitive requests link to the verified company on the configured board only',async()=>{
  const blocked={id:id(),companyId,requestedByAgentId:agentId,status:'pending',type:'hire_agent',
    payload:{adapterConfig:{accessToken:secret},link:'https://not-the-board.invalid/'}};
  let board={id:companyId,issuePrefix:'BRD'};
  const l=link(async url=>{
    if(url===company) return board;
    assert.equal(url,company+'/approvals?status=pending');
    return [blocked];
  });
  l.config.url='https://board.invalid';
  const lookup=async()=>{const out=await manageAs(l,'approvals.list');clean(out);return out.items[0];};
  assert.equal((await lookup()).link,'https://board.invalid/BRD/approvals/'+blocked.id);
  board.issuePrefix='../';assert.equal((await lookup()).link,undefined);
  board={id:id(),issuePrefix:'BRD'};assert.equal((await lookup()).link,undefined);
});
