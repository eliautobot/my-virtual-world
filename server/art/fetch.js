// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A picture an agent names by its address (docs/features/art.md: an AI app whose image tool gives it a link, not bytes),
// fetched by the world for it — and only a picture on the public internet:
// - https only, on its usual port, no user name or password in the address;
// - every connection's address checked as it is made (server/providers/models.js guardedLookup: no loopback, private,
//   link-local, cloud metadata or other internal address — a name that turns private later is refused then too); an
//   address written as a number is checked here;
// - at most 3 redirects, each checked the same way; 15 seconds in all; at most ART.maxBytes (cut off past it);
// - what comes back is a work only if its own header says it is a picture (server/art/art.js addWork), whatever it is called.
import https from 'node:https';
import net from 'node:net';
import { guardedLookup, privateAddress } from '../providers/models.js';
import { ART } from '../../shared/art.js';

const fail = (status, code, message) => Object.assign(new Error(message), { status, code });

/** Why an address can't be fetched, or null. */
export function urlWhy(raw) {
  let u;
  try { u = new URL(String(raw || '')); } catch { return 'url is not an address'; }
  if (u.protocol !== 'https:') return 'Only https addresses';
  if (u.username || u.password) return 'No user name or password in the address';
  if (u.port && u.port !== '443') return 'Only the usual https port';
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || /\.(local|internal|localhost)$/i.test(host)) return 'That server is not on the public internet';
  if (net.isIP(host) && privateAddress(host)) return 'That server is not on the public internet';
  return null;
}

/** The bytes at a public https address: Buffer, or an error with status and code. */
export function fetchPicture(raw, { timeoutMs = 15000, maxBytes = ART.maxBytes, hops = 3 } = {}) {
  const t0 = Date.now();
  const one = (addr, left) => new Promise((resolve, reject) => {
    const why = urlWhy(addr); if (why) return reject(fail(400, 'bad_url', why));
    const ms = timeoutMs - (Date.now() - t0); if (ms <= 0) return reject(fail(504, 'timeout', 'The picture took too long'));
    const req = https.get(addr, { lookup: guardedLookup, autoSelectFamily: false, timeout: ms, headers: { accept: 'image/png,image/jpeg,image/webp;q=0.9,*/*;q=0.1', 'user-agent': 'MyVirtualWorld-Art/1' } }, res => {
      const code = res.statusCode || 0;
      if (code >= 300 && code < 400 && res.headers.location) {
        res.resume();
        if (left <= 0) return reject(fail(400, 'too_many_redirects', 'The address sent it on too many times'));
        let next; try { next = new URL(res.headers.location, addr).toString(); } catch { return reject(fail(400, 'bad_url', 'The address sent it on somewhere that is not an address')); }
        return resolve(one(next, left - 1));
      }
      if (code !== 200) { res.resume(); return reject(fail(400, 'not_found', `The address answered ${code}`)); }
      if (Number(res.headers['content-length']) > maxBytes) { res.destroy(); return reject(fail(413, 'too_big', `A work is at most ${maxBytes / 1048576} MB`)); }
      const chunks = []; let n = 0;
      res.on('data', c => { n += c.length; if (n > maxBytes) { res.destroy(); reject(fail(413, 'too_big', `A work is at most ${maxBytes / 1048576} MB`)); return; } chunks.push(c); });
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', () => reject(fail(400, 'fetch_failed', 'The picture could not be read')));
    });
    req.on('timeout', () => req.destroy(fail(504, 'timeout', 'The picture took too long')));
    req.on('error', e => reject(e.status ? e : e.code === 'blocked' ? fail(400, 'bad_url', 'That server is not on the public internet') : fail(400, 'fetch_failed', 'The picture could not be fetched')));
  });
  return one(raw, hops);
}
