// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// WebUI protocol 1. Only the bootstrap request carries the saved secret. Never trust the
// gateway-supplied absolute ws_url: credentials, uploads and upgrades stay on one origin.
import dns from 'node:dns';
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import WebSocket from 'ws';
import { privateAddress } from '../models.js';

class NanoError extends Error {}
export const fail = (code, message, extra = {}) => Object.assign(new NanoError(message), {code, ...extra});
export const safeError = e => e instanceof NanoError ? e :
  fail('unreachable', 'Cannot reach nanobot. Check the gateway address, TLS certificate and network access from the world server.');
export const incompatible = () => fail('incompatible', 'Expected a nanobot WebUI protocol 1 gateway. Check the address and gateway version.');
const blocked = () => fail('address_not_public', 'Use HTTPS for public gateways. Only installation administrators can connect to a private gateway.');
const privateHost = ip => net.isIPv4(ip) ? /^(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip)
  : ip === '::1' || /^f[cd]/i.test(ip);

export function endpoint(value, allowPrivate) {
  let u;
  try { u = new URL(value); } catch { throw fail('bad_url', 'Enter the direct nanobot WebUI address.'); }
  if (!['http:', 'https:'].includes(u.protocol) || u.href !== u.origin + '/')
    throw fail('bad_url', 'Use the WebUI address without a path, password or query.');
  const tls = u.protocol === 'https:';
  const check = ip => (allowPrivate === true && privateHost(ip)) ||
    (tls && !privateAddress(ip) && (!net.isIPv6(ip) || /^[23][0-9a-f]{3}:/i.test(ip)));
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if ((!tls && !allowPrivate) || (net.isIP(host) && !check(host))) throw blocked();
  // Do this at connection time, for both HTTP and WS and every reconnect. Reject mixed DNS.
  const lookup = (name, opts, cb) => dns.lookup(name, {...opts, all:true}, (err, list) => {
    if (err) return cb(err);
    if (!list?.length || !list.every(a => check(a.address))) return cb(blocked());
    if (opts.all) return cb(null, list);
    cb(null, list[0].address, list[0].family);
  });
  return {origin:u.origin, lib:tls ? https : http, lookup};
}

function sameOrigin(base, path) {
  if (typeof path !== 'string' || !/^\/(?!\/)/.test(path) || /[\\#\s]/.test(path)) throw incompatible();
  const u = new URL(path, base.origin);
  if (u.origin !== base.origin || u.username || u.password || u.pathname + u.search !== path) throw incompatible();
  return u;
}
function refusal(status) {
  if (status === 401 || status === 403)
    return fail('unauthorized','nanobot denied access. Check the WebUI password and the allowed client IDs.',{status});
  if (status === 429) return fail('rate_limit','nanobot is busy. Wait before trying again.',{status});
  if (status >= 300 && status < 400) return fail('bad_url','Redirect refused. Enter the direct nanobot address.',{status});
  if (status === 409) return fail('conflict','nanobot changed or is busy. Refresh before trying again.',{status});
  if (status === 413) return fail('too_large','This file exceeds the nanobot upload limit.',{status});
  if (status === 404) return fail('not_found','nanobot could not find the requested item or endpoint.',{status});
  return fail(status >= 500 ? 'unavailable':'bad_request','nanobot refused this request ('+status+').',{status});
}

export async function json(base, path, {method='GET', headers={}, body, signal, timeout=15000}={}) {
  const u = sameOrigin(base, path);
  const deadline = AbortSignal.timeout(timeout);
  const abort = signal ? AbortSignal.any([deadline,signal]) : deadline;
  try {
    const res = await new Promise((resolve,reject) => {
      const req = base.lib.request(u, {method, agent:false, lookup:base.lookup,
        headers:{Accept:'application/json',...headers},signal:abort},resolve);
      req.once('error',reject);
      req.end(body);
    });
    const status = res.statusCode;
    if (status !== (method === 'POST' ? 201 : 200)) { res.destroy(); throw refusal(status); }
    const parts = [];
    let n = 0;
    for await (const chunk of res) {
      if ((n += chunk.length) > 16*1024*1024) throw fail('too_large','This nanobot response exceeds the world limit.');
      parts.push(chunk);
    }
    try { return JSON.parse(Buffer.concat(parts).toString()); } catch { throw incompatible(); }
  } catch (e) {
    if (deadline.aborted) throw fail('timeout','nanobot took too long to respond.');
    throw safeError(e);
  }
}

export async function bootstrap(base, secret, signal) {
  if (typeof secret !== 'string' || !secret.trim() || /[\r\n]/.test(secret)) throw fail('unauthorized','Enter the nanobot WebUI password.');
  const b = await json(base,'/webui/bootstrap',{signal, headers:{Authorization:'Bearer '+secret.trim()}});
  const ui = b?.terminal?.webui;
  if (b?.terminal?.protocolVersion !== 1 || !ui || !(ui.min_protocol <= 1 && ui.max_protocol >= 1) ||
      !Array.isArray(ui.capabilities) || !ui.capabilities.includes('webui.core.v1') ||
      ![b.terminal.gatewayId,b.api_token,b.token].every(t => typeof t === 'string' && /^[a-zA-Z0-9_-]{1,512}$/.test(t)) ||
      !/^\/[a-z0-9_./~-]*$/i.test(b.ws_path) || !Number.isFinite(b.expires_in) || b.expires_in < 1) throw incompatible();
  return b;
}

export function socket(base, b, client, signal, receive, lost) {
  const u = sameOrigin(base,b.ws_path);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  u.search = new URLSearchParams({client_id:client,token:b.token,terminal_protocol:'1',terminal_instance:b.terminal.gatewayId});
  return new Promise((resolve,reject) => {
    signal.throwIfAborted();
    const ws = new WebSocket(u,{agent:false,lookup:base.lookup,handshakeTimeout:12000,
      followRedirects:false,perMessageDeflate:false,maxPayload:16*1024*1024});
    let ready=false, done=false, heartbeat;
    const timer=setTimeout(()=>end(fail('timeout','No nanobot ready event.')),15000);
    function cancel(){ end(fail('offline','The nanobot connection closed.')); }
    function end(e) {
      if (done) return;
      done=true;
      clearTimeout(timer); clearInterval(heartbeat);
      signal.removeEventListener('abort',cancel);
      ws.terminate();
      if (!ready) reject(safeError(e));
      else lost(safeError(e));
    }
    signal.addEventListener('abort',cancel,{once:true});
    ws.on('error',end);
    ws.once('unexpected-response', (req,res)=>{res.destroy();end(refusal(res.statusCode));});
    ws.once('close',()=>end(fail('unreachable','nanobot disconnected. Check your chat before resending.')));
    ws.on('message',(raw,binary)=>{
      if (done) return;
      try {
        if (binary) throw incompatible();
        const f=JSON.parse(raw.toString());
        if (typeof f?.event !== 'string') throw incompatible();
        if (ready) return receive(f);
        if (f.event !== 'ready' || f.client_id !== client || f.terminal?.gatewayId !== b.terminal.gatewayId ||
            f.terminal?.protocolVersion !== 1 || !f.chat_id) throw incompatible();
        clearTimeout(timer);
        let alive=true;
        ws.on('pong',()=>{alive=true;});
        heartbeat=setInterval(()=>{
          if (!alive || ws.readyState !== WebSocket.OPEN) return end();
          alive=false;
          ws.ping();
        },30000);
        ready=true;
        resolve({ws,frame:f});
      } catch (e) { end(safeError(e)); }
    });
  });
}
