// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PasswordFlow, loginBase, savedLoginBase, loginCookies, authError } from '../server/providers/hermes/auth.js';
import { HermesLink, bases } from '../server/providers/hermes/link.js';
import adapter from '../server/providers/hermes/adapter.js';

const params = { provider: 'basic', code_challenge: 'challenge-value', code_challenge_method: 'S256', redirect_uri: 'http://127.0.0.1:9/my-virtual-world/signed-in', state: 'private-state' };
const redirect = (location, extra = {}) => new Response(null, { status: 302, headers: { location, ...extra } });
const cookieResponse = (cookie = 'pkce=value; Path=/; HttpOnly', location = '/login') => redirect(location, { 'set-cookie': cookie });
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const codeIs = code => e => { assert.equal(e.code, code, e.message); return true; };

function linkWith(fetchImpl, config = {}, secrets = {}) {
  const persisted = new Map(), l = new HermesLink({ connectionId: 'test', emit() {}, persist: (k, v) => persisted.set(k, v), fetchImpl });
  l.open = () => {}; // test sign-in itself without opening a websocket
  l.configure({ url: 'https://hermes.example', auth: 'password', username: 'member', ...config }, { password: 'private-password', ...secrets });
  return { l, persisted };
}

for (const status of [301, 302, 303, 307, 308]) test('authorize follows a same-origin ' + status + ' redirect, preserves PKCE and proxy prefix', async () => {
  const calls = [];
  const f = new PasswordFlow({ base: 'https://hermes.example/alias', fetchImpl: async (url, o) => {
    calls.push({ url, o });
    if (calls.length === 1) return new Response(null, { status, headers: { location: '/canonical/auth/native/authorize?' + new URL(url).searchParams + '&public_host_hop=1' } });
    return cookieResponse('pkce=value; Path=/canonical; Secure; HttpOnly', '/canonical/login');
  } });
  const r = await f.authorize(params);
  assert.deepEqual(r, { base: 'https://hermes.example/canonical', cookie: 'pkce=value' });
  assert.equal(calls.length, 2);
  for (const { url, o } of calls) {
    assert.equal(o.redirect, 'manual'); assert.equal(o.body, undefined); assert.equal(o.headers, undefined);
    for (const [k, v] of Object.entries(params)) assert.equal(new URL(url).searchParams.get(k), v);
  }
});

test('an older direct-login cookie stops at once; /login is never fetched', async () => {
  let n = 0;
  const f = new PasswordFlow({ base: 'http://127.0.0.1:8570', fetchImpl: async () => { n++; return cookieResponse(); } });
  assert.equal((await f.authorize(params)).cookie, 'pkce=value'); assert.equal(n, 1);
});

for (const target of ['https://elsewhere.example/auth/native/authorize', 'https://hermes.example:9443/auth/native/authorize', 'http://169.254.169.254/auth/native/authorize']) test('a different origin is not fetched or given credentials: ' + target, async () => {
  let n = 0;
  const f = new PasswordFlow({ base: 'http://hermes.example', fetchImpl: async url => { n++; return redirect(target + '?' + new URL(url).searchParams); } });
  await assert.rejects(f.authorize(params), codeIs('signin_redirect_untrusted')); assert.equal(n, 1);
});

test('TLS downgrade is refused before dialing', async () => {
  const f = new PasswordFlow({ base: 'https://hermes.example', fetchImpl: async url => redirect('http://hermes.example/auth/native/authorize?' + new URL(url).searchParams) });
  await assert.rejects(f.authorize(params), codeIs('signin_redirect_downgrade'));
});

for (const location of ['file:///secret', 'https://user:password@hermes.example/auth/native/authorize', '/wrong-route', '/auth/native/authorize#fragment']) test('invalid redirect rejected: ' + location, async () => {
  const f = new PasswordFlow({ base: 'https://hermes.example', fetchImpl: async () => redirect(location) });
  await assert.rejects(f.authorize(params), codeIs('signin_redirect_invalid'));
});

for (const key of Object.keys(params)) test('redirect cannot change or duplicate PKCE field ' + key, async () => {
  for (const duplicate of [false, true]) {
    const f = new PasswordFlow({ base: 'https://hermes.example', fetchImpl: async url => {
      const u = new URL(url); u.pathname = '/new/auth/native/authorize';
      if (duplicate) u.searchParams.append(key, params[key]); else u.searchParams.set(key, 'changed');
      return redirect(u.href);
    } });
    await assert.rejects(f.authorize(params), codeIs('signin_redirect_invalid'));
  }
});

test('redirect loops and ever-growing redirect chains are bounded', async () => {
  const loop = new PasswordFlow({ base: 'https://hermes.example', fetchImpl: async url => redirect(url) });
  await assert.rejects(loop.authorize(params), codeIs('signin_redirect_loop'));
  let n = 0;
  const chain = new PasswordFlow({ base: 'https://hermes.example', fetchImpl: async url => { const u = new URL(url); u.searchParams.set('hop', String(++n)); return redirect(u.href); } });
  await assert.rejects(chain.authorize(params), codeIs('signin_redirect_limit')); assert.equal(n, 6);
});

test('a missing or unusable cookie gives a configuration diagnosis', async () => {
  for (const res of [new Response('ok'), cookieResponse('pkce=v; Path=/different'), cookieResponse('pkce=v; Domain=evil.example')]) {
    const f = new PasswordFlow({ base: 'https://hermes.example', fetchImpl: async () => res });
    // The fake /login redirect with no usable cookie is not an authorize route, and must not be followed.
    await assert.rejects(f.authorize(params), e => ['signin_cookie_missing', 'signin_redirect_invalid'].includes(e.code));
  }
});

test('cookie scope, expiry and secure prefixes are honored', () => {
  const r = new Response(null, { headers: [
    ['set-cookie', 'good=v; Path=/prefix; Secure; Domain=.hermes.example'],
    ['set-cookie', 'other=v; Domain=elsewhere.example; Path=/'],
    ['set-cookie', 'wrongpath=v; Path=/prefix-other'],
    ['set-cookie', 'expired=v; Path=/; Max-Age=0'],
    ['set-cookie', 'alive=v; Path=/; Max-Age=60; Expires=Thu, 01 Jan 1970 00:00:00 GMT'],
    ['set-cookie', '__Host-invalid=v; Path=/prefix; Secure'],
    ['set-cookie', '__Host-valid=v; Path=/; Secure'],
  ] });
  const got = loginCookies(r, 'https://hermes.example/prefix/auth/native/authorize', 'https://hermes.example/prefix/auth/password-login');
  assert.equal(got, 'good=v; alive=v; __Host-valid=v');
  assert.equal(loginCookies(r, 'https://hermes.example/', 'https://different.example/'), '');
  assert.equal(loginCookies(cookieResponse('p=v; Secure; Path=/'), 'http://hermes.example/', 'http://hermes.example/'), '');
});

for (const step of ['password', 'token exchange', 'renewal']) test(step + ' POST never follows a redirect or reflects secret response text', async () => {
  let n = 0;
  const flow = new PasswordFlow({ base: 'https://hermes.example', fetchImpl: async (url, o) => {
    n++; assert.equal(o.redirect, 'manual'); assert.equal(o.method, 'POST');
    return redirect('https://evil.example/steal?token=secret');
  } });
  await assert.rejects(flow.post(flow.base, '/auth/native/token', { secret: 'secret' }, step), codeIs('signin_post_redirect'));
  assert.equal(n, 1);
});

test('proxy block, missing routes, bad passwords and rate limits are separate and sanitized', async () => {
  for (const [response, step, code] of [
    [new Response('<html>secret</html>', { status: 403 }), 'authorization', 'signin_proxy_blocked'],
    [new Response('secret', { status: 404 }), 'authorization', 'signin_route_missing'],
    [json({ detail: 'Invalid credentials secret' }, 401), 'password', 'bad_credentials'],
    [json({ detail: 'Too many secret' }, 429), 'password', 'rate_limited'],
  ]) {
    const e = await authError(response, 'https://hermes.example/auth/native/authorize?state=secret', step);
    assert.equal(e.code, code); assert.ok(!(e.message + e.fix).includes('secret'));
  }
});

test('login addresses reject credentials, query strings, fragments and unsupported schemes', () => {
  assert.equal(loginBase('https://hermes.example/prefix///'), 'https://hermes.example/prefix');
  for (const u of ['file:///tmp', 'https://x:p@hermes.example', 'https://hermes.example/?token=x', 'https://hermes.example/#x', 'https://hermes.example/a%2fb']) assert.throws(() => loginBase(u), codeIs('bad_login_url'));
  assert.throws(() => savedLoginBase('https://evil.example', 'https://hermes.example'), codeIs('signin_redirect_untrusted'));
});

test('an account-owned secondary login URL cannot reach private networks', async () => {
  await assert.rejects(adapter.connect({ connectionId: 'ssrf-login', config: { url: 'https://192.0.2.1', loginUrl: 'http://127.0.0.1:8570', auth: 'password' }, secrets: { password: 'secret' } }), codeIs('address_not_public'));
  await adapter.disconnect({ connectionId: 'ssrf-login' });
});

function signInFixture({ redirectPrefix = '/canonical', callback = undefined, refresh = undefined } = {}) {
  const calls = []; let started;
  const fetchImpl = async (url, o) => {
    calls.push({ url, o });
    const u = new URL(url), p = u.pathname;
    if (p.endsWith('/api/auth/providers')) return json([{ name: 'basic', supports_password: true }]);
    if (p === '/auth/native/authorize' && redirectPrefix) return redirect(redirectPrefix + '/auth/native/authorize?' + u.searchParams);
    if (p.endsWith('/auth/native/authorize')) { started = u; return cookieResponse('pkce=value; Path=/; Secure', u.pathname.slice(0, -'/auth/native/authorize'.length) + '/login'); }
    if (p.endsWith('/auth/password-login')) {
      const body = JSON.parse(o.body); assert.equal(body.password, 'private-password'); assert.equal(o.headers.cookie, 'pkce=value');
      return json({ next: callback ? callback(started) : params.redirect_uri + '?code=one-time-code&state=' + started.searchParams.get('state') });
    }
    if (p.endsWith('/auth/native/token')) return json({ access_token: 'issued-access', refresh_token: 'issued-refresh', expires_at: Date.now() / 1000 + 3600, provider: 'basic' });
    if (p.endsWith('/auth/native/refresh')) return refresh ? refresh(url, o) : json({ access_token: 'renewed-access', refresh_token: 'renewed-refresh', expires_at: Date.now() / 1000 + 3600, provider: 'basic' });
    assert.fail('unexpected request: ' + url);
  };
  return { fetchImpl, calls };
}

test('redirected sign-in posts password and code at the canonical prefix; token renewal survives reload', async () => {
  const f = signInFixture(), { l, persisted } = linkWith(f.fetchImpl);
  assert.equal(await l.credential(), 'issued-access'); assert.equal(l.password, ''); assert.equal(persisted.get('password'), null);
  assert.ok(f.calls.some(c => c.url === 'https://hermes.example/canonical/auth/native/token'));
  const stored = JSON.parse(persisted.get('tokens')); assert.equal(stored.authUrl, 'https://hermes.example/canonical');
  stored.expiresAt = 1;
  const { l: reloaded } = linkWith(f.fetchImpl, {}, { password: '', tokens: JSON.stringify(stored) });
  assert.equal(await reloaded.credential(), 'renewed-access');
  assert.equal(f.calls.at(-1).url, 'https://hermes.example/canonical/auth/native/refresh');
  await l.stop(); await reloaded.stop();
});

test('explicit trusted login origin is separate from the transport; old tokens cannot cross changed trust', async () => {
  const f = signInFixture({ redirectPrefix: '' });
  const { l, persisted } = linkWith(f.fetchImpl, { loginUrl: 'https://login.example/service' });
  assert.equal(await l.credential(), 'issued-access');
  assert.ok(f.calls.every(c => new URL(c.url).origin === 'https://login.example'));
  assert.equal(l.base.http, 'https://hermes.example');
  const { l: changed } = linkWith(f.fetchImpl, { loginUrl: 'https://different.example' }, { password: '', tokens: persisted.get('tokens') });
  assert.equal(changed.tokens, null); assert.equal(changed.status.state, 'error');
  await l.stop(); await changed.stop();
});

for (const bad of [u => 'https://evil.example/callback?code=c&state=' + u.searchParams.get('state'), u => params.redirect_uri + '?code=c&state=wrong']) test('callback authority and state are checked before exchanging a code', async () => {
  const f = signInFixture({ callback: bad }), { l } = linkWith(f.fetchImpl);
  await assert.rejects(l.credential(), codeIs('signin_refused'));
  assert.ok(!f.calls.some(c => c.url.endsWith('/auth/native/token'))); await l.stop();
});

test('concurrent callers share one single-use refresh; proxy failure keeps stored credentials', async () => {
  let renewals = 0;
  const f = signInFixture({ refresh: async () => { renewals++; await new Promise(r => setTimeout(r, 10)); return json({ access_token: 'new', refresh_token: 'next', expires_at: Date.now() / 1000 + 3600 }); } });
  const { l } = linkWith(f.fetchImpl); await l.credential(); l.tokens.expiresAt = 1;
  assert.deepEqual(await Promise.all([l.credential(), l.credential(), l.credential()]), ['new', 'new', 'new']); assert.equal(renewals, 1); await l.stop();
  const broken = signInFixture({ refresh: () => new Response('Forbidden', { status: 403 }) });
  const { l: b, persisted } = linkWith(broken.fetchImpl); await b.credential(); b.tokens.expiresAt = 1;
  await assert.rejects(b.credential(), codeIs('signin_proxy_blocked')); assert.ok(b.tokens.refresh); assert.notEqual(persisted.get('tokens'), null); await b.stop();
});

test('stopping a connection during sign-in never posts its password or persists late tokens', async () => {
  let release;
  const waiting = new Promise(r => { release = r; });
  const f = signInFixture();
  const { l, persisted } = linkWith(async (url, o) => {
    if (url.includes('/auth/native/authorize')) { await waiting; return cookieResponse(); }
    return f.fetchImpl(url, o);
  });
  const pending = l.credential(); await new Promise(r => setTimeout(r, 5)); await l.stop(); release();
  await assert.rejects(pending, codeIs('signin_cancelled'));
  assert.ok(!f.calls.some(c => c.o.method === 'POST')); assert.equal(persisted.size, 0);
});

test('a proxy cookie on an intermediate authorize redirect is not mistaken for the completed login step', async () => {
  let n = 0;
  const f = new PasswordFlow({ base: 'https://hermes.example', fetchImpl: async url => ++n === 1 ? redirect('/canonical/auth/native/authorize?' + new URL(url).searchParams, { 'set-cookie': 'proxy=sticky; Path=/' }) : cookieResponse('pkce=actual; Path=/') });
  assert.equal((await f.authorize(params)).cookie, 'pkce=actual'); assert.equal(n, 2);
});

test('legacy stored tokens still renew at the original address; only a real provider refusal discards them', async () => {
  const old = { user: 'member', access: 'old', refresh: 'old-refresh', expiresAt: 1, provider: 'basic' };
  const f = signInFixture();
  const { l } = linkWith(f.fetchImpl, {}, { password: '', tokens: JSON.stringify(old) });
  assert.equal(await l.credential(), 'renewed-access'); assert.equal(f.calls.at(-1).url, 'https://hermes.example/auth/native/refresh'); await l.stop();
  const { l: proxy, persisted } = linkWith(async () => new Response('proxy login required', { status: 401 }), {}, { password: '', tokens: JSON.stringify(old) });
  await assert.rejects(proxy.credential()); assert.ok(proxy.tokens); assert.notEqual(persisted.get('tokens'), null); await proxy.stop();
  const { l: refused, persisted: lost } = linkWith(async () => json({ error: 'session_expired' }, 401), {}, { password: '', tokens: JSON.stringify(old) });
  await assert.rejects(refused.credential(), codeIs('signin_needed')); assert.equal(refused.tokens, null); assert.equal(lost.get('tokens'), null); await refused.stop();
});

test('a total authorization deadline aborts a slow server instead of hanging', async () => {
  const keepAlive = setTimeout(() => {}, 200);
  try {
    const flow = new PasswordFlow({ base: 'https://hermes.example', timeoutMs: 5, fetchImpl: async (_, o) => new Promise((resolve, reject) => o.signal.addEventListener('abort', () => reject(o.signal.reason), { once: true })) });
    await assert.rejects(flow.authorize(params), codeIs('timeout'));
  } finally { clearTimeout(keepAlive); }
});

test('a temporary renewal outage stays retryable and does not erase the sign-in', async () => {
  const old = { user: 'member', access: 'old', refresh: 'old-refresh', expiresAt: 1, provider: 'basic' };
  const { l, persisted } = linkWith(async () => new Response('Unavailable', { status: 503 }), {}, { password: '', tokens: JSON.stringify(old) });
  await assert.rejects(l.credential(), codeIs('unreachable')); assert.ok(l.tokens.refresh); assert.notEqual(persisted.get('tokens'), null); await l.stop();
});
