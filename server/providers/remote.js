// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Native JSON providers. One direct origin, no redirects, ambient cookies, proxies or automatic retries.
// Only provider modules supply request paths & metadata. Never return upstream error bodies to a client.
import { observeActivity } from './activity.js';
import dns from 'node:dns';
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import { privateAddress } from './models.js';
import { BUILTIN_MANIFESTS } from './manifest.js';

class RemoteError extends Error {}
export const fail = (code,message,extra={}) => Object.assign(new RemoteError(message),{code,...extra});
export const incompatible = () => fail('incompatible','Unexpected API response. Check the server address, API version and access.');
const safe = err => err instanceof RemoteError ? err :
  fail('unreachable','Cannot reach this provider. Check its address, network access from MVW and TLS certificate.');
const blocked = () => fail('address_not_public','Use HTTPS for public servers. Only installation administrators can connect to private servers.');
const privateHost = ip => net.isIPv4(ip) ? /^(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip)
  : ip === '::1' || /^f[cd]/i.test(ip);

export function endpoint(value,allowPrivate) {
  let u;
  try { u=new URL(value); } catch { throw fail('bad_url','Enter the direct server address.'); }
  if (!['http:','https:'].includes(u.protocol) || u.href!==u.origin+'/')
    throw fail('bad_url','Use the server address without a path, password or query.');
  const tls=u.protocol==='https:';
  const check=ip=>(allowPrivate===true && privateHost(ip)) ||
    (tls && !privateAddress(ip) && (!net.isIPv6(ip) || /^[23][0-9a-f]{3}:/i.test(ip)));
  const host=u.hostname.replace(/^\[|\]$/g,'');
  if ((!tls && !allowPrivate) || (net.isIP(host) && !check(host))) throw blocked();
  // Check the actual lookup used to open each socket, including reconnects and dual-stack hosts.
  const lookup=(name,opts,cb)=>dns.lookup(name,{...opts,all:true},(err,list)=>{
    if (err) return cb(err);
    if (!list?.length || !list.every(a=>check(a.address))) return cb(blocked());
    if (opts.all) return cb(null,list);
    cb(null,list[0].address,list[0].family);
  });
  return {origin:u.origin,lib:tls?https:http,lookup};
}

function refusal(status) {
  const [code,msg]=({
    401:['unauthorized','Check the API key.'],403:['forbidden','The API key does not grant this access.'],
    404:['not_found','The requested item or API endpoint was not found.'],
    409:['conflict','This item changed or is busy. Refresh before trying again.'],
    413:['too_large','The request exceeds the server’s upload limit.'],
    429:['rate_limit','The provider is busy. Wait before trying again.'],
  })[status] || (status>=300 && status<400 ? ['bad_url','Redirect refused. Enter the direct server address.'] :
    [status>=500?'unavailable':'bad_request','The provider refused this request ('+status+').']);
  return fail(code,msg,{status});
}

// Bounded incremental SSE, including CRLF, multiline data and split UTF-8. Only the
// requesting adapter interprets a data frame. EOF by itself is not a successful run.
function readEvents(res,onEvent,resolve,reject) {
  let pending='',parts=[],bytes=0;
  res.setEncoding('utf8');
  res.on('data',chunk=>{
    try {
      bytes+=Buffer.byteLength(chunk);
      if (bytes>16*1024*1024) throw fail('too_large','The provider stream exceeded the response limit.');
      const lines=(pending+chunk).split('\n');
      pending=lines.pop();
      for (let line of lines) {
        if (line.endsWith('\r')) line=line.slice(0,-1);
        if (line==='') {
          if (parts.length) onEvent(parts.join('\n'));
          parts=[];
        } else if (line.startsWith('data:')) parts.push(line.slice(5).replace(/^ /,''));
      }
    } catch (e) { reject(e); res.destroy(); }
  });
  res.on('end',()=>{
    if (pending.trim() || parts.length) reject(incompatible());
    else resolve(null);
  });
}

export async function json(base,path,auth,{method='GET',body,signal,timeoutMs=16000,expectError,onEvent,multipart}={}) {
  if (typeof path!=='string' || !/^\/(?!\/)/.test(path) || /[\\#\s]/.test(path)) throw incompatible();
  const u=new URL(path,base.origin);
  if (u.origin!==base.origin || u.username || u.password || u.pathname+u.search!==path) throw incompatible();
  if (multipart && (body!==undefined || method!=='POST' || !Buffer.isBuffer(multipart.bytes) ||
      !/^[A-Za-z0-9_-]{8,70}$/.test(multipart.boundary))) throw incompatible();
  const payload=multipart?multipart.bytes:body===undefined ? null : JSON.stringify(body);
  const headers={Accept:onEvent?'text/event-stream, application/json':'application/json',...auth};
  if (payload!=null) {
    headers['Content-Type']=multipart?'multipart/form-data; boundary='+multipart.boundary:'application/json';
    headers['Content-Length']=String(Buffer.byteLength(payload));
  }
  const deadline=AbortSignal.timeout(timeoutMs);
  try {
    return await new Promise((resolve,reject)=>{
      const req=base.lib.request(u,{method,headers,lookup:base.lookup,agent:false,
        signal:signal?AbortSignal.any([signal,deadline]):deadline},res=>{
        const status=res.statusCode;
        res.on('error',reject);
        if (status!==expectError?.status && (status<200 || status>=300)) {
          reject(refusal(status)); res.destroy(); return;
        }
        if (onEvent && res.headers['content-type']?.split(';')[0].trim().toLowerCase()==='text/event-stream') {
          readEvents(res,onEvent,resolve,reject);
          return;
        }
        let bytes=0;
        const chunks=[];
        res.on('data',chunk=>{
          bytes+=chunk.length;
          if (bytes>16*1024*1024) { reject(fail('too_large','API response too large. Narrow the request.')); res.destroy(); }
          else chunks.push(chunk);
        });
        res.on('end',()=>{
          try {
            const data=status===204?null:JSON.parse(Buffer.concat(chunks).toString('utf8'));
            if (expectError && (status!==expectError.status || data?.error!==expectError.message)) throw incompatible();
            resolve(data);
          } catch { reject(incompatible()); }
        });
      });
      req.on('error',reject);
      req.end(payload);
    });
  } catch (err) {
    if (deadline.aborted) throw fail('timeout','Provider did not respond in time. Check its activity before resending.');
    if (signal?.aborted) throw fail('offline','The connection was closed. Remote work may continue.');
    throw safe(err);
  }
}

// Per-connection isolation also applies to managers who connected the same server twice.
// The provider supplies its own discovery, session identity, lifecycle and native operations.
export function remoteAdapter(kind,{validate,auth,probe,prefix='',create,agents,operations,monitor}) {
  const manifest=BUILTIN_MANIFESTS.find(m=>m.id===kind);
  const defaults=Object.fromEntries(manifest.fields.filter(f=>f.default!==undefined).map(f=>[f.key,f.default]));
  const links=new Map();
  let host={emit(){}};
  function close(id) {
    const l=links.get(String(id));
    if (l) {
      links.delete(String(id));
      l.controller.abort();
      l.chat?.close?.();
    }
    return {ok:true};
  }
  function link(p) {
    if (!p.connectionId) throw fail('bad_request','Choose a connection.');
    const id=String(p.connectionId),config={...defaults,...p.config},key=p.secrets?.secret;
    const old=links.get(id);
    const same=old && old.key===key && old.allowPrivate===(p.allowPrivate===true) &&
      manifest.fields.every(f=>old.config[f.key]===config[f.key]);
    if (same) {
      if (p.label && !p.sessionKey) old.label=p.label;
      return old;
    }
    close(id);
    const base=endpoint(config.url,p.allowPrivate);
    if (typeof key!=='string' || !/^[!-~]{1,8192}$/.test(key)) throw fail('unauthorized','Enter a valid API key without spaces.');
    validate?.(config);
    const controller=new AbortController();
    const l={connectionId:id,config,controller,key,allowPrivate:p.allowPrivate===true,label:p.label||manifest.label,
      emit:e=>host.emit({...e,kind,connectionId:id}),
      notify(status) {
        if (controller.signal.aborted) return;
        if (status.state!=='connected') l.clearActivity?.();
        l.status=status;
        l.emit({type:'provider.status',...status});
      },
      async request(path,opts={}) {
        const signal=opts.signal?AbortSignal.any([controller.signal,opts.signal]):controller.signal;
        try { return await json(base,prefix+path,auth(key),{...opts,signal}); }
        catch (e) {
          if (e.status===401 || ['unreachable','address_not_public','bad_url'].includes(e.code))
            l.notify({state:'error',code:e.code,detail:e.message});
          throw e;
        }
      },
    };
    l.chat=create?.(l);
    links.set(id,l);
    return l;
  }
  async function ready(l,force=false) {
    if (l.checking) return l.checking;
    if (!force && l.status?.state==='connected' && Date.now()-l.checkedAt<60000) return l;
    l.checking=(async()=>{
      if (l.status?.state!=='connected') l.notify({state:'connecting',detail:'Checking API access…'});
      try {
        const detail=await probe(l);
        if (l.controller.signal.aborted) throw fail('offline','Connection closed.');
        l.checkedAt=Date.now();
        l.notify({state:'connected',detail});
        return l;
      } catch (err) {
        const e=safe(err);
        l.notify({state:'error',code:e.code,detail:e.message});
        throw e;
      } finally { l.checking=null; }
    })();
    return l.checking;
  }
  const adapter={
    manifest,attach(h){host=h;},
    async shutdown(){for (const id of links.keys()) close(id);},
    async connect(p){return (await ready(link(p))).status;},
    async status(p){return links.get(String(p.connectionId))?.status||{state:'offline'};},
    async disconnect(p){return close(p.connectionId);},
    async forget(p){return close(p.connectionId);},
    async test(p){
      try { return {ok:true,...(await ready(link(p),true)).status}; }
      catch (err) { const e=safe(err); return {ok:false,state:'error',code:e.code,error:e.message}; }
    },
    async refresh(p){return adapter.test(p);},
    async agents(p){
      const l=await ready(link(p)), result=await agents(l,p);
      if (monitor && !l.controller.signal.aborted && (kind!=='agent-zero' || l.config.enhanced==='on')) {
        l.desks=new Set(result.agents.map(a=>a.id));
        // A failed optional monitor must not tear down an unrelated in-flight response.
        if (!l.clearActivity) {
          const observer=Object.create(l);
          observer.request=(path,opts={})=>json(endpoint(l.config.url,l.allowPrivate),prefix+path,auth(l.key),
            {...opts,signal:l.controller.signal,timeoutMs:10000});
          l.clearActivity=observeActivity(l,()=>monitor(observer));
        }
      }
      return result;
    },
    async discover(p){
      const {agents}=await adapter.agents(p);
      return {ok:true,agents:agents.map(a=>({nativeId:a.id,name:a.name}))};
    },
  };
  for (const [op,fn] of Object.entries(operations)) adapter[op]=async p=>fn(await ready(link(p)),p);
  return adapter;
}
