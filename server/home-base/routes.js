// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Home Base over HTTP (server/home-base/home-base.js, docs/features/home-base.md): the buildings an account may keep its
// agents in, a building's Home Base (its owner's agents, where they are, what they lack, its flats and desks, its rent),
// keeping agents there and letting them out, the rent, and the viewer's own agents whose needs have gone red (the icons
// over their name tags). Only the building's owner, only their own agents (anyone else: 403 / 404).
import { HomeBaseError } from './home-base.js';

/**
 * @param {object} router
 * @param {() => import('./home-base.js').HomeBase | null} hb
 */
export function addHomeBaseRoutes(router, hb) {
  const ok = (json, status = 200) => ({ status, json });
  const run = fn => async ctx => {
    try {
      const H = hb();
      if (!H) return ok({ error: 'Home Base is starting', code: 'starting' }, 503);
      return ok(await fn(H, ctx));
    } catch (e) { if (e instanceof HomeBaseError) return ok({ error: e.message, code: e.code }, e.status); throw e; }
  };
  const num = v => (typeof v === 'number' ? v : typeof v === 'string' && /^\d{1,9}$/.test(v) ? Number(v) : NaN);
  const R = (method, path, fn) => router.add({ method, path, cap: 'agents.profile', handler: run(fn) });
  R('GET', '/api/home-base/buildings', (H, { P }) => ({ buildings: H.buildings(P) }));
  R('GET', '/api/home-base', (H, { P, url }) => H.status(P, num(url.searchParams.get('b'))));
  R('POST', '/api/home-base/keep', (H, { P, body }) => H.keep(P, num(body?.b), body || {}));
  R('POST', '/api/home-base/release', (H, { P, body }) => H.release(P, num(body?.b), body || {}));
  R('POST', '/api/home-base/settings', (H, { P, body }) => H.settings(P, num(body?.b), body || {}));
  R('GET', '/api/home-base/needs', (H, { P }) => ({ list: H.needs(P) }));
}
