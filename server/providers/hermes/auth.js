// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Password login is a PKCE transaction, not a general-purpose redirecting HTTP client. Only GETs to the native
// authorize route may move, within the origin the operator explicitly chose. Passwords, codes, verifiers and refresh
// tokens are never replayed by HTTP redirect handling. The transport URL and the trusted login URL may differ.
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const MAX_HOPS = 5;
const AUTHORIZE = '/auth/native/authorize';
const fail = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra });

export function loginBase(value) {
  let u;
  try { u = new URL(value); } catch { throw fail('bad_login_url', 'The Hermes login address is not a web address.'); }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash || /%2f|%5c|%00/i.test(u.pathname)) {
    throw fail('bad_login_url', 'The Hermes login address must be an http(s) address without credentials, a query or a fragment.');
  }
  return u.origin + u.pathname.replace(/\/+$/, '');
}

/** A persisted auth route is usable only under the explicitly configured login origin. */
export function savedLoginBase(value, trusted) {
  const base = loginBase(value);
  if (new URL(base).origin !== new URL(trusted).origin) throw fail('signin_redirect_untrusted', 'The saved Hermes login address is not trusted.');
  return base;
}

/** Never include query strings (PKCE state/code) or an upstream response body in a diagnostic. */
function endpoint(value) { const u = new URL(value); return u.origin + u.pathname; }

async function discard(res) { try { await res.body?.cancel(); } catch { /* already read or closed */ } }

/** Distinguish an intermediary refusal from a password refusal, without reflecting upstream prose or secrets. */
export async function authError(res, url, step) {
  let identity = false;
  // Hermes' own structured authentication refusal, unlike e.g. a proxy's HTML/plain-text deny page. Read bounded once.
  if (/application\/json/i.test(res.headers.get('content-type') || '')) {
    let raw = '';
    try {
      for await (const part of res.body || []) {
        raw += new TextDecoder().decode(part);
        if (raw.length > 8192) { raw = ''; break; }
      }
      const j = JSON.parse(raw);
      identity = !!(j && (typeof j.error === 'string' || typeof j.detail === 'string' || j.error?.code || j.error?.type));
    } catch { /* not a provider identity */ }
  } else await discard(res);
  const where = endpoint(url);
  const extra = { httpStatus: res.status, providerRefusal: identity || !!res.headers.get('www-authenticate') };
  if (res.status === 503) return fail('unreachable', 'The Hermes sign-in service is temporarily unavailable.', { fix: 'Check Hermes and its proxy; the connection retries without discarding stored tokens.' });
  if (res.status === 429) return fail('rate_limited', 'Too many Hermes sign-in attempts.', { fix: 'Wait before trying again; Hermes or its proxy limits sign-ins.' });
  if (res.status === 403 && !identity && !res.headers.get('www-authenticate')) return fail('signin_proxy_blocked',
    'A proxy blocked the Hermes login route (403).', { fix: 'Allow this server to reach ' + where + ' through the proxy, or configure a reachable trusted login address. Keep authentication enabled.' });
  if (step === 'password' && res.status === 401 && (identity || res.headers.get('www-authenticate'))) return fail('bad_credentials',
    'Hermes refused the username or password.', { fix: 'Check the username and password of Hermes’ sign-in (Edit).' });
  if (res.status === 404 || res.status === 405) return fail('signin_route_missing', 'The Hermes login route is not available (' + res.status + ').',
    { fix: 'Check that ' + where + ' reaches the Hermes backend and that the proxy permits its native sign-in routes.' });
  if (REDIRECTS.has(res.status)) return fail('signin_post_redirect', 'The Hermes login service redirected a credential-bearing request.',
    { fix: 'Configure its final login address (Trusted login address). Passwords and tokens are not forwarded through redirects.' });
  return fail('signin_refused', 'Hermes did not complete ' + step + ' (' + res.status + ').', { ...extra, fix: 'Check the Hermes login service at ' + where + '.' });
}

/** Cookies are used only at the origin which set them, for the password route under that authorize route's prefix.
 *  Domain, Path, Secure and expiry are enforced; unrelated/proxy cookies are not sent to other origins or paths. */
export function loginCookies(res, source, target) {
  const from = new URL(source), to = new URL(target);
  if (from.origin !== to.origin) return '';
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
  const cookies = new Map();
  for (const line of list) {
    const parts = String(line).split(';'), pair = parts.shift().trim(), at = pair.indexOf('=');
    if (at <= 0 || !/^[!#$%&'*+.^_\x60|~0-9A-Za-z-]+$/.test(pair.slice(0, at)) || /[\r\n]/.test(pair)) continue;
    const attrs = new Map(parts.map(p => { const at = p.indexOf('='); return at < 0 ? [p.trim().toLowerCase(), ''] : [p.slice(0, at).trim().toLowerCase(), p.slice(at + 1).trim()]; }));
    const host = from.hostname.toLowerCase(), domain = attrs.get('domain')?.toLowerCase().replace(/^\./, '');
    if (domain && host !== domain && !host.endsWith('.' + domain)) continue;
    if (attrs.has('secure') && to.protocol !== 'https:') continue;
    const path = attrs.get('path')?.startsWith('/') ? attrs.get('path') : from.pathname.slice(0, from.pathname.lastIndexOf('/')) || '/';
    if (to.pathname !== path && !(to.pathname.startsWith(path) && (path.endsWith('/') || to.pathname[path.length] === '/'))) continue;
    const age = attrs.get('max-age'), expires = attrs.get('expires');
    const expired = age !== undefined && /^-?\d+$/.test(age) ? Number(age) <= 0 : expires && Date.parse(expires) <= Date.now();
    if (expired) continue;
    const name = pair.slice(0, at);
    if (name.startsWith('__Secure-') && (!attrs.has('secure') || from.protocol !== 'https:')) continue;
    if (name.startsWith('__Host-') && (!attrs.has('secure') || from.protocol !== 'https:' || domain || path !== '/')) continue;
    cookies.set(name, pair);
  }
  return [...cookies.values()].join('; ');
}

/** A single bounded/cancellable PKCE flow; no fetch in it follows a redirect implicitly. */
export class PasswordFlow {
  constructor({ base, fetchImpl = fetch, signal = undefined, check = () => {}, timeoutMs = 15000 }) {
    this.base = loginBase(base); this.fetch = fetchImpl; this.check = check;
    this.cancelSignal = signal;
    const deadline = AbortSignal.timeout(timeoutMs);
    this.signal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  }
  async request(url, options = {}) {
    try {
      this.check(); this.signal.throwIfAborted();
      const res = await this.fetch(url, { ...options, redirect: 'manual', signal: this.signal });
      this.check(); this.signal.throwIfAborted();
      return res;
    } catch (e) {
      if (this.cancelSignal?.aborted || e.code === 'signin_cancelled') throw fail('signin_cancelled', 'The Hermes sign-in was cancelled.');
      if (this.signal.aborted) throw fail('timeout', 'The Hermes sign-in took too long.');
      throw fail('unreachable', 'The Hermes login service is not answering.', { fix: 'Check the trusted login address and its proxy.' });
    }
  }
  async authorize(params) {
    const expected = new URLSearchParams(params), visited = new Set();
    let url = this.base + AUTHORIZE + '?' + expected;
    for (let hop = 0; ; hop++) {
      if (visited.has(url)) throw fail('signin_redirect_loop', 'The Hermes login service keeps redirecting to the same address.');
      visited.add(url);
      const res = await this.request(url);
      if (res.status >= 400) throw await authError(res, url, 'authorization');
      const at = new URL(url), base = at.origin + at.pathname.slice(0, -AUTHORIZE.length);
      const cookie = loginCookies(res, url, base + '/auth/password-login');
      const location = res.headers.get('location');
      let landing; try { landing = location ? new URL(location, url) : null; } catch { /* checked below */ }
      const isLogin = landing && !landing.username && !landing.password && !landing.hash && landing.origin === at.origin && (landing.pathname === '/login' || landing.pathname === new URL(base).pathname.replace(/\/+$/, '') + '/login');
      // A proxy may set its own cookie on an intermediate redirect; that is not yet Hermes' password form.
      if (cookie && (res.ok || (REDIRECTS.has(res.status) && isLogin))) {
        await discard(res);
        return { base, cookie };
      }
      await discard(res);
      if (!REDIRECTS.has(res.status) || !location) throw fail('signin_cookie_missing', 'Hermes did not set the native sign-in cookie.',
        { fix: 'Check that the login proxy preserves Set-Cookie and the configured URL prefix.' });
      if (location.length > 8192) throw fail('signin_redirect_invalid', 'The Hermes login redirect is too long.');
      if (hop >= MAX_HOPS) throw fail('signin_redirect_limit', 'The Hermes login service redirected too many times.');
      let next;
      try { next = new URL(location, url); } catch { throw fail('signin_redirect_invalid', 'Hermes sent an invalid login redirect.'); }
      if (next.username || next.password || next.hash || !['http:', 'https:'].includes(next.protocol)) throw fail('signin_redirect_invalid', 'Hermes sent an unsafe login redirect.');
      if (at.protocol === 'https:' && next.protocol !== 'https:') throw fail('signin_redirect_downgrade', 'Hermes tried to move its login from HTTPS to HTTP.');
      if (next.origin !== new URL(this.base).origin) {
        throw fail('signin_redirect_untrusted', 'Hermes redirected sign-in to another origin. No password was sent.',
          { fix: 'Verify ' + endpoint(next) + ' is your Hermes service, then enter its base address as Trusted login address (Edit). This server must be allowed to reach it.' });
      }
      if (!next.pathname.endsWith(AUTHORIZE) || /%2f|%5c|%00/i.test(next.pathname)) throw fail('signin_redirect_invalid', 'The redirect is not a Hermes native sign-in route.');
      for (const [key, value] of expected) if (next.searchParams.getAll(key).length !== 1 || next.searchParams.get(key) !== value) throw fail('signin_redirect_invalid', 'The Hermes login redirect changed its PKCE transaction.');
      url = next.href;
    }
  }
  async post(base, path, body, step, cookie = undefined) {
    savedLoginBase(base, this.base);
    const url = base + path;
    const res = await this.request(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
    if (!res.ok) throw await authError(res, url, step);
    return res.json().catch(() => null);
  }
}
