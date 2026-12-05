// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Build your own character, for yourself or a resident (2026-12-03, the product owner: "we already have the character
// editor, so ... the actual player that needs to have it too when editing their character"): the Agent Studio's builder
// (ui/studio-build.js, client/js/builder/) in a window of its own, opened from the Customize window (ui/customizer.js)
// where "Appearance options — Coming soon" stood. Saved, the character is baked into a model of its own (server/
// characters/, POST /api/characters/bake: any signed-in member, so many a day: characters.bakesPerDay) and worn:
// - by you: your look, kept in this browser and, signed in, with your account (player/player.js setLook → plook), so
//   everyone sees it;
// - by a resident: person.set (its look), or person.add for a new one (the Customize window's own ops).
// Its stage is the Studio's (css/studio.css: .studio, .st-stage, .st-builder, .bd-*), the controls beside it (below it on
// a phone). The builder's state is kept per who is built, so a window closed and opened again carries on.
import { S, bus, select } from '../core/state.js';
import { post } from '../core/net.js';
import { h, esc } from '../core/util.js';
import { sanitizeAppearance } from '/shared/appearance.js';
import { buildPanel, closeBuild } from './studio-build.js';
import { saveLook } from './customizer.js';

let app = null, W = null;
const states = new Map();   // who → the builder's state (studio-build.js st): 'player', 'person:<i>', 'new'

/**
 * o: { kind: 'player' | 'person' | 'new', i (a resident's index), name (yours, or the new resident's), look (the look it
 *      wears now: the builder carries on from a character built before) }.
 */
export function openCharBuild(a, o) {
  if (!app) {
    // while it is open: Escape closes it, and the world's shortcuts wait (typing in it never moves the camera)
    a.hooks.key.unshift(e => { if (!W) return false; if (e.key === 'Escape') close(); return true; });
  }
  app = a;
  if (W) close();
  const kind = o.kind === 'person' || o.kind === 'new' ? o.kind : 'player';
  const p = kind === 'person' ? S.people[o.i] : null;
  if (kind === 'person' && !p) return;
  const who = kind === 'person' ? `person:${o.i}` : kind;
  const title = kind === 'player' ? 'Your character' : kind === 'new' ? 'A new resident' : (p.n || 'A resident');
  const el = (document.getElementById('ui') || document.body).appendChild(h(`<div class="modal-back studio-back cb-back"><div class="studio panel cb-win" role="dialog" aria-modal="true" aria-label="Build your own character">
    <header class="st-head"><div class="st-id"><small class="st-kicker">✨ Build your own</small><h2>${esc(title)}</h2></div><span class="spacer"></span>
      <div class="st-acts"><button type="button" class="btn small icon" data-a="close" title="Close" aria-label="Close">✕</button></div></header>
    <div class="st-main">
      <aside class="st-stage"><div class="st-canvas"></div></aside>
      <section class="st-body"><div class="st-content"><div class="lk lk-build"><div class="lk-top"><div><h3>🎨 ${kind === 'player' ? 'Shape your own character' : `Shape ${esc(kind === 'new' ? 'the new resident' : p.n || 'this resident')}`}</h3>
        <p class="hint">Body, then the face, hair and clothes. Saved, it becomes a character of its own that walks, sits, eats, swims and dances like everyone in the city${kind === 'player' ? ' — and it is you in Play mode' : ''}.</p></div></div>
        <div class="lk-builder"></div></div></div><p class="st-say" role="status" aria-live="polite"></p></section>
    </div></div></div>`));
  const sayEl = el.querySelector('.st-say');
  const st = states.get(who) || { look: null };
  states.set(who, st);
  const C = { manage: true, el, say: (t, bad = false) => { sayEl.textContent = t || ''; sayEl.classList.toggle('bad', !!bad); } };
  W = { el, C, st, kind, keys: app.cam.keysEnabled };
  app.custOpen = true; app.cam.keysEnabled = false;
  const mine = W;
  const live = () => W === mine;
  el.querySelector('[data-a="close"]').onclick = () => close();
  el.addEventListener('pointerdown', e => { if (e.target === el) mine.downOut = true; });
  el.addEventListener('pointerup', e => { if (e.target === el && mine.downOut && live()) close(); mine.downOut = false; });
  const look = sanitizeAppearance(o.look || {});
  buildPanel(C, el.querySelector('.lk-builder'), live, { look, st, save: next => saveIt(kind, o, next, C) })
    .catch(e => C.say(e.message || 'The builder could not open', true));
}

/** The character built, worn: yours, a resident's, or a new resident's. → true when saved. */
async function saveIt(kind, o, look, C) {
  try {
    if (kind === 'player') {
      const L = { name: String(o.name || app.player?.look?.name || 'You').slice(0, 32), app: look };
      saveLook(L);
      app.player?.setLook?.(L);
      app.toast?.('Looking good! This is you now.', 'good', 2200);
      return true;
    }
    if (kind === 'person') {
      await post('/api/edit', { ops: [{ op: 'person.set', i: o.i, app: look }], who: 'web' });
      app.toast?.(`Saved ${S.people[o.i]?.n || ''}'s new character`, 'good', 2000);
      return true;
    }
    const r = await post('/api/edit', { ops: [{ op: 'person.add', name: o.name || '', app: look }], who: 'web' });
    const nm = r?.results?.[0]?.name;
    app.toast?.(`👋 Welcome to the city, ${nm || 'neighbour'}! They will find a home and a job.`, 'good', 3200);
    // (a new resident is made once: the window closes and the city shows them, as the Customize window does; the next
    //  new one starts afresh)
    close(); states.delete('new');
    if (nm) {
      const find = () => [...S.people].reverse().find(q => q && q.n === nm);
      const got = find();
      if (got) setTimeout(() => select(got.i, { fly: true }), 400);
      else { let tm = 0; const off = bus.on('people', () => { const q = find(); if (q) { off(); clearTimeout(tm); setTimeout(() => select(q.i, { fly: true }), 400); } }); tm = setTimeout(off, 10000); }
    }
    return true;
  } catch (e) {
    C.say(e.message || 'It could not be saved', true);
    return false;
  }
}

/** Closes the window (the builder's stage freed; its state kept for the next time). */
export function close() {
  if (!W) return;
  const w = W; W = null;
  closeBuild(w.C, w.st);
  w.el.remove();
  app.cam.keysEnabled = w.keys;
  app.custOpen = false;
}
/** Whether the window is open (the Customize window's key hook swallows world shortcuts meanwhile: Escape closes it). */
export const isOpen = () => !!W;
