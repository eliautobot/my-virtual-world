// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import { randomUUID } from 'node:crypto';
import { endpoint, bootstrap, json, socket, safeError, fail, incompatible } from './transport.js';
import { Helpers } from './tasks.js';
import { NanoChat } from './chat.js';

const offline = () => fail('offline','The nanobot connection closed. Refresh before trying again.');
export class NanoLink {
  constructor({connectionId,config,secret,allowPrivate,label,emit}) {
    this.base = endpoint(config.url,allowPrivate);
    if (!/^[a-zA-Z0-9_.:-]{1,128}$/.test(config.clientId)) throw fail('bad_request','Use letters, numbers, dots, underscores, colons or dashes for the client ID.');
    Object.assign(this,{connectionId,config,secret,allowPrivate,label,emit});
    this.pending=new Set();
    this.chat=new NanoChat(this);
    this.helpers=new Helpers(this);
    this.failures=0;
  }
  matches(p) {
    return p.allowPrivate===this.allowPrivate && p.secret===this.secret &&
      ['url','access','clientId'].every(k=>p.config[k]===this.config[k]);
  }
  notify(status) {
    this.status=status;
    this.emit({type:'provider.status',kind:'nanobot',connectionId:this.connectionId,...status});
  }
  start() {
    if (this.closed) return;
    clearTimeout(this.retry);
    const controller=this.controller=new AbortController();
    this.notify({state:'connecting',detail:'Signing in to nanobot…'});
    this.opening=this.open(controller).catch(e=>this.drop(controller,safeError(e)));
  }
  async open(controller) {
    const b=await bootstrap(this.base,this.secret,controller.signal);
    const {ws,frame}=await socket(this.base,b,this.config.clientId,controller.signal,
      f=>this.receive(f),e=>this.drop(controller,e));
    if (controller.signal.aborted) return;
    this.ws=ws;
    this.readyFrame=frame;
    this.sawStream=false;
    this.accept(b);
    // Validate real API access as well, not just a socket that says "ready".
    if (!Array.isArray((await this.read('/api/sessions'))?.sessions)) throw incompatible();
    if (controller.signal.aborted) return;
    this.failures=0;
    this.send({type:'get_active_dialogues'});
    this.notify({state:'connected',version:this.version,detail:'WebUI connected · '+(this.config.access==='full'?'chat and management':'chat and history')});
  }
  accept(b) {
    this.apiToken=b.api_token;
    this.expires=Date.now()+Math.max(1,b.expires_in*.85)*1000;
    this.gateway=b.terminal.gatewayId;
    this.version=String(b.terminal.webui.version||'').slice(0,48);
    this.model=String(b.model_name||'').slice(0,200);
    this.caps=b.terminal.webui.capabilities;
    this.limits=b.limits;
  }
  drop(controller,e) {
    if (this.controller!==controller || controller.signal.aborted) return;
    this.activity([]);
    this.helpers.clear();
    this.readyFrame=null;
    this.ws=null;
    this.apiToken=null;
    this.renewal=null;
    controller.abort();
    for (const w of this.pending) w.done(e);
    this.chat.lost(e);
    if (this.closed) return;
    const retry=['unreachable','timeout','unavailable','rate_limit','conflict'].includes(e.code);
    this.notify({state:retry?'offline':'error',code:e.code,detail:e.message});
    if (retry) {
      const ms=e.code==='rate_limit'?60000:Math.min(60000,1500*2**Math.min(6,this.failures++));
      this.retry=setTimeout(()=>this.start(),ms);
      this.retry.unref?.();
    }
  }
  stop() {
    this.closed=true;
    clearTimeout(this.retry);
    this.drop(this.controller,offline());
    this.secret=null;
  }
  async ready() {
    await this.opening;
    if (!this.readyFrame || this.status.state!=='connected') throw fail(this.status.code||'offline',this.status.detail);
    return this;
  }
  http(path,opts={}) {
    const signal=this.controller.signal;
    return json(this.base,path,{...opts,signal:opts.signal?AbortSignal.any([signal,opts.signal]):signal});
  }
  // HTTP read credentials expire even while the socket is healthy. Renew them without
  // detaching from an in-progress turn. Never replay a mutation, send or upload.
  async read(path) {
    const controller=this.controller;
    if (!this.readyFrame) throw offline();
    if (this.expires<=Date.now()) {
      this.renewal ??= bootstrap(this.base,this.secret,controller.signal).then(b=>{
        if (controller.signal.aborted) throw offline();
        if (b.terminal.gatewayId!==this.gateway) throw fail('conflict','nanobot restarted. Reconnecting…');
        this.accept(b);
      }).catch(e=>{this.drop(controller,safeError(e));throw e;}).finally(()=>{
        if (this.controller===controller) this.renewal=null;
      });
      await this.renewal;
    }
    if (controller.signal.aborted) throw offline();
    try {
      const result=await this.http(path,{headers:{Authorization:'Bearer '+this.apiToken}});
      if (controller.signal.aborted) throw offline();
      return result;
    } catch (e) {
      if (e.code==='unauthorized') this.drop(controller,e);
      throw e;
    }
  }
  send(envelope) {
    if (this.ws?.readyState!==1) throw offline();
    this.ws.send(JSON.stringify(envelope));
  }
  request(envelope,match,timeout=10000) {
    if (this.pending.size>=64) return Promise.reject(fail('busy','Too many pending nanobot requests.'));
    return new Promise((resolve,reject)=>{
      const item={match,done:(error,f)=>{
        clearTimeout(timer);this.pending.delete(item);
        if (error) reject(error); else resolve(f);
      }};
      const timer=setTimeout(()=>item.done(fail('timeout','nanobot did not confirm that action. Check the native app before retrying.')),timeout);
      this.pending.add(item);
      try { this.send(envelope); } catch(e) { item.done(safeError(e)); }
    });
  }
  // Observe native activity even when the user starts a conversation in the WebUI.
  // Do not forward other channels, titles, workspace paths or the sidebar payload.
  activity(rows) {
    // Keep the WebUI-only flags, never channel identifiers, titles or excerpts.
    this.panel=new Map();
    for (const r of rows) if (typeof r?.key==='string' && /^websocket:[a-zA-Z0-9_:-]{1,64}$/.test(r.key))
      this.panel.set(r.key.slice(10),{running:r.running===true, queued:r.queued===true, recovery:r.recovery===true});
    const keys=[...this.panel.keys()].filter(k=>this.panel.get(k).running).sort();
    const signature=keys.join(',');
    if ((this.active||'')===signature) return;
    this.active=signature;
    this.emit({type:'agent.activity',kind:'nanobot',connectionId:this.connectionId,agentKey:'main',
      active:keys.length>0,sessions:keys.length,keys,waiting:[],task:''});
  }
  receive(f) {
    if (f.event==='subagent_task' && typeof f.chat_id==='string' && this.caps?.includes('webui.subagents.events.v1'))
      this.helpers.update(f.chat_id,[f.task]);
    if (f.event==='active_dialogues' && Array.isArray(f.rows)) this.activity(f.rows);
    if (f.event==='delta' && f.text) this.sawStream=true;
    for (const w of this.pending) if (w.match(f)) { w.done(null,f); break; }
    this.chat.frame(f);
  }
  async mutate(action,payload) {
    if (this.config.access!=='full' && action!=='sessions.archive') throw fail('forbidden','This action requires Chat and management.');
    const request_id=randomUUID();
    const f=await this.request({type:'webui_request',request_id,action,payload},
      e=>e.event==='webui_response' && e.request_id===request_id,15000);
    if (f.ok!==true) throw fail('rejected','nanobot refused the change. Check access and refresh the list.');
    return f.result;
  }
}
