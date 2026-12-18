// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Device API transport. Never follow redirects, accept arbitrary request origins, log remote response bodies,
// or reuse a socket after a change of address/trust. Resolve and check names on the socket actually used.
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import dns from 'node:dns';
import { privateAddress } from '../models.js';

class MausError extends Error {}
export const fail = (code, message, extra = {}) => Object.assign(new MausError(message), { code, ...extra });
const blocked = () => fail('address_not_public', 'Use HTTPS for a public MausBot server. Only administrators can connect to private addresses.');
const local = ip => net.isIPv4(ip) ? /^(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip)
  : ip === '::1' || /^f[cd]/i.test(ip);
const isPublic = ip => !privateAddress(ip) && (!net.isIPv6(ip) || /^[23][0-9a-f]{3}:/i.test(ip));

export function endpoint(value, allowPrivate) {
  let url;
  try { url = new URL(value); } catch { throw fail('bad_url', 'Enter the MausBot server address.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href !== url.origin + '/')
    throw fail('bad_url', 'Use the MausBot server address only, without credentials, paths or queries.');
  const plain = url.protocol === 'http:';
  const check = ip => plain ? allowPrivate && local(ip) : allowPrivate || isPublic(ip);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if ((plain && !allowPrivate) || (net.isIP(host) && !check(host))) throw blocked();
  const lookup = (name, opts, cb) => dns.lookup(name, { ...opts, all: true }, (err, list) => {
    if (err) return cb(err);
    if (!list?.length || !list.every(x => check(x.address))) return cb(blocked());
    if (opts.all) return cb(null, list);
    cb(null, list[0].address, list[0].family);
  });
  return { origin: url.origin, lib: plain ? http : https, lookup };
}

export function refusal(status, path) {
  const extra = { status };
  if (status === 429) return fail('rate_limit', 'MausBot is limiting requests. Wait before trying again.', extra);
  if (path === '/api/auth/pair' && [400,401,403,404,409,410,422].includes(status))
    return fail('pairing_failed', 'MausBot did not accept this pairing code.', { ...extra, fix: 'In Settings → Devices, get a new pairing code. Enter it under Edit.' });
  if (status === 401) return fail('pair_again', 'The MausBot session expired or was revoked. Edit this connection and pair again.', extra);
  if (status === 403) return fail('forbidden', 'MausBot did not allow that action. Check the device’s access in MausBot.', extra);
  if (status === 404) return fail('not_found', 'MausBot could not find this item.', extra);
  if (status === 409) return fail('conflict', 'MausBot is busy or the item changed. Refresh before trying again.', extra);
  if (status >= 300 && status < 400) return fail('bad_url', 'MausBot redirected the request. Use the direct server address.', extra);
  if (status >= 400 && status < 500) return fail('bad_request', 'MausBot rejected the request (' + status + '). Check the details.', extra);
  return fail('unavailable', 'The MausBot server is unavailable (' + status + ').', extra);
}
export const wireError = e => e instanceof MausError ? e :
  e?.name === 'AbortError' || e?.code === 'ETIMEDOUT' ? fail('timeout', 'The MausBot request ended before it answered.') :
  fail('unreachable', 'Could not reach MausBot. Check that it is running, the address is reachable from the world server and HTTPS is trusted.');

// Only routes constructed inside the adapter; never let a media path carry credentials off the server.
export async function request(base, token, method, path, body, options = {}) {
  const { stream = false, timeoutMs = 25000, bytes = false, signal, mime, cursor } = options;
  const url = new URL(path, base.origin);
  if (!path.startsWith('/') || path.startsWith('//') || url.origin !== base.origin || url.pathname !== path.split('?')[0] || url.hash)
    throw fail('bad_request', 'Invalid MausBot resource.');
  const data = body == null ? null : Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
  const headers = { Accept: stream ? 'text/event-stream' : bytes ? '*/*' : 'application/json' };
  if (data) Object.assign(headers, { 'Content-Type': mime || 'application/json', 'Content-Length': data.length });
  if (token) headers.Authorization = 'Bearer ' + token;
  if (stream && cursor) headers['Last-Event-ID'] = cursor;
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), timeoutMs);
  try {
    const res = await new Promise((resolve, reject) => {
      const req = base.lib.request(url, { method, headers, agent: false, lookup: base.lookup,
        signal: signal ? AbortSignal.any([deadline.signal, signal]) : deadline.signal }, resolve);
      req.once('error', e => reject(wireError(e)));
      req.end(data);
    });
    if (res.statusCode < 200 || res.statusCode >= 300) { res.destroy(); throw refusal(res.statusCode, path); }
    const type = String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (stream) {
      if (type !== 'text/event-stream') { res.destroy(); throw fail('incompatible', 'This address did not return the MausBot event stream.'); }
      res.setTimeout(60000, () => res.destroy());
      return res;
    }
    const chunks = [];
    let size = 0;
    try {
      for await (const c of res) {
        if ((size += c.length) > (bytes ? 40 : 24) * 1024 * 1024) throw fail('too_large', 'This MausBot response is too large.');
        chunks.push(c);
      }
    } catch (e) { if (e.code === 'too_large') throw e; throw wireError(e); }
    if (bytes) return { mime: type, data: Buffer.concat(chunks).toString('base64') };
    if (res.statusCode === 204) return {};
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch { throw fail('incompatible', 'The address did not return MausBot data. Use the direct server address.'); }
  } finally { clearTimeout(timer); }
}

// MausBot sends a hello followed by numbered JSON records, interleaved with SSE heartbeats.
export async function* events(res) {
  let pending = '';
  res.setEncoding('utf8');
  for await (const chunk of res) {
    pending += chunk;
    const frames = pending.split(/\r?\n\r?\n/);
    pending = frames.pop();
    if (pending.length > 16 * 1024 * 1024) throw fail('too_large', 'MausBot sent an oversized event.');
    for (const frame of frames) {
      const data = [], lines = frame.split(/\r?\n/);
      let id = '';
      for (const line of lines) {
        if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
        if (/^id: *[\w:.-]{1,180}$/.test(line)) id = line.slice(3).trim();
      }
      if (!data.length) continue;
      let event;
      try { event = JSON.parse(data.join('\n')); } catch { throw fail('incompatible', 'MausBot sent an unreadable event.'); }
      if (typeof event?.kind === 'string') yield { id, event };
    }
  }
}
