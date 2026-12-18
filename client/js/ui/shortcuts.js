// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Text and focused controls own their events. Then remaps and activity handlers
// (map, elevator, fishing, vehicle, player...) get first refusal in priority order.
// An unassigned Play key is *not* a simulation command, even outside holdView.
export function routeShortcut(e, app, state, simulation) {
  if (e.defaultPrevented || e.isComposing) return;
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  // Leave keyboard activation of focused controls to the browser.
  if ((e.key === 'Enter' || e.key === ' ') && t?.closest?.('.chatwin, .modal-back, [role="dialog"]') && t.closest('button, summary, a[href], [role="button"]')) return;
  if (e.repeat && e.key === 'Escape') { e.preventDefault(); return; }
  if (state.mode === 'play' && app.player?.boundKey?.(e)) { e.preventDefault(); return; }
  for (const fn of app.hooks.key) if (fn(e)) { e.preventDefault(); return; }
  if (state.hold || state.mode === 'play' || e.repeat) return;
  simulation(e);
}
