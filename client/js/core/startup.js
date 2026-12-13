// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Imported as the loading screen starts and again by main. The small account graph needn't wait for the entire
// renderer. Exactly one account check, followed by the same server-authorised reads, never persisted or retried here.
import { auth } from './auth.js';
import { getJSON } from './net.js';

export const accountReady = auth.refresh().then(() => {});
let pendingCity = accountReady.then(() => {
  const me = auth.me;
  if (me?.caps && !me.caps['world.view']) throw Object.assign(new Error('Sign in to watch'), { status: 401 });
  const world = getJSON('/api/world').then(w => {
    // Start fetching the island's dependency tree before the first streets are built. The real import in main
    // still reports a failure through the normal loading screen, and old worlds skip it altogether.
    if (w.world?.terrain) import('../render/terrain.js').catch(() => {});
    return w;
  });
  return Promise.all([world, getJSON('/api/people')]);
}).catch(error => ({ error })); // main may still be loading when an HTTP error arrives

export async function takeCity() {
  const result = await pendingCity;
  pendingCity = null; // don't keep a second reference to a world the player has left
  if (result.error) throw result.error;
  return result;
}
