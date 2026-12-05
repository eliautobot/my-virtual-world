// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// An Art Center's reception (render/art-lobby.js opens it from its desk; the building card's Exhibitions too — 2026-12-03,
// the product owner: "art shows ... should be through the reception desk ... ui specifically for shows, with even like a
// dashboard with the shows going on now, and future shows and their information"; "not only should a show be by floor but
// also by wall segments"; "only the agent or the player/user who schedule a show is allowed to edit/delete or modify their
// show"; "admin should have full control"):
//   On now      every hall's open shows: their works, who shows them, on which walls, until when; go and see one
//   Coming up   the shows booked, soonest first
//   Book a show a hall, the time (real dates), its walls picked on the hall's plan — free, taken (and by what) or yours —
//               within the booking rules; who it is by (you, or an agent of yours); its works hung at once if you like
//   My shows    the ones you booked: hang their works (tap the frames on their walls), change them, call them off
// Whoever booked a show changes it; an administrator changes or calls off any (and hides one that breaks the rules).
import { h, esc } from '../core/util.js';
import { auth } from '../core/auth.js';
import { S, bld } from '../core/state.js';
import { getJSON, post } from '../core/net.js';

const DAY = 86400e3;
const localInput = ms => { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };
const fromInput = v => { const t = new Date(v).getTime(); return Number.isFinite(t) ? t : NaN; };
const when = ms => new Date(ms).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const inTime = ms => { const m = Math.max(0, Math.round((ms - Date.now()) / 60000)); return m < 60 ? `${m || 1} min` : m < 48 * 60 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} days`; };
let current = null;

/** The reception of the Art Center whose museum is building b: { b, tab: 'now' | 'next' | 'book' | 'mine' }. */
export function openArtDesk(app, o = {}) {
  current?.close();
  const b = o.b;
  const el = document.body.appendChild(h('<div class="modal-back lib-back art-back"><div class="panel libdlg art-dlg ad-dlg" role="dialog" aria-modal="true" aria-label="Exhibitions"></div></div>'));
  const box = el.querySelector('.ad-dlg');
  const V = { tab: o.tab || 'now', data: null, mine: null, works: null, agents: [], busy: false, err: '', plan: null, planKey: '', book: null };
  const toast = (m, k = 'good', ms = 2600) => app.toast?.(m, k, ms);
  const close = () => { el.remove(); document.removeEventListener('keydown', onKey, true); if (current?.el === el) current = null; };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  el.addEventListener('click', e => { if (e.target === el) close(); });

  async function load() {
    try { V.data = await getJSON(`/api/art/center?b=${b}`); } catch (e) { V.err = e.message; }
    if (auth.account) { try { V.mine = ((await getJSON(`/api/art/shows?b=${b}`)).shows || []).filter(s => s.mine && s.status !== 'over'); } catch { V.mine = []; } }
    paint();
  }
  async function loadWorks() {
    if (V.works || !auth.account) return;
    try { const r = await getJSON('/api/art/works'); V.works = r.works || []; V.agents = r.agents || []; } catch { V.works = []; }
    if (V.tab === 'book') paint();
  }
  // the hall's walls for the time chosen (again as the hall or the times change)
  async function loadPlan() {
    const B = V.book; if (!B) return;
    const starts = fromInput(B.opens), ends = fromInput(B.closes);
    const key = `${B.f}:${starts}:${ends}:${B.edit?.id || ''}`; if (key === V.planKey && V.plan) return;
    V.planKey = key;
    try {
      const q = new URLSearchParams({ b, f: B.f, ...(Number.isFinite(starts) ? { starts } : {}), ...(Number.isFinite(ends) ? { ends } : {}), ...(B.edit ? { skip: B.edit.id } : {}) });
      const p = await getJSON(`/api/art/walls?${q}`);
      if (V.planKey !== key) return;
      V.plan = p;
      for (const k of [...B.walls]) { const w = p.walls.find(x => x.key === k); if (!w || !w.free) B.walls.delete(k); }   // (one taken meanwhile is let go)
    } catch (e) { V.plan = null; V.err = e.message; }
    if (V.tab === 'book') paint();
  }
  async function act(fn) { if (V.busy) return; V.busy = true; V.err = ''; try { await fn(); } catch (e) { V.err = e.message || 'That didn\'t work'; toast(V.err, 'bad', 4200); paint(); } finally { V.busy = false; } }
  const refresh = () => { V.data = null; V.mine = null; load(); };

  // ------------------------------------------------------------------ cards
  const hostWords = s => `${s.hostBy?.kind === 'agent' ? '🤖 ' : ''}${esc(s.host)}`;
  const wallWords = s => (s.whole ? 'the whole hall' : `wall${s.walls?.length === 1 ? '' : 's'} ${esc((s.walls || []).join(', '))}`);
  function card(s, hall) {
    const on = s.status === 'open', can = s.mine || s.admin;
    return `<div class="ad-card${on ? ' on' : ''}">
      <div class="ad-covers">${s.covers?.length ? s.covers.map(c => `<img src="${esc(c.url)}" alt="${esc(c.title)}" loading="lazy">`).join('') : '<span class="ad-nocover">🖼️</span>'}</div>
      <div class="ad-body">
        <div class="ad-title"><b>${esc(s.title)}</b> <span class="chip small${on ? ' on' : ''}">${on ? 'On now' : 'Coming'}</span>${s.mine ? ' <span class="chip small">Yours</span>' : ''}</div>
        <div class="dim">by ${hostWords(s)} · ${esc(hall || s.place)} · ${wallWords(s)}</div>
        <div class="dim">${when(s.starts)} – ${when(s.ends)} · ${on ? `ends in ${inTime(s.ends)}` : `opens in ${inTime(s.starts)}`} · ${s.works} work${s.works === 1 ? '' : 's'}</div>
        ${s.blurb ? `<div class="ad-blurb">${esc(s.blurb)}</div>` : ''}
        <div class="row">${on || s.works ? `<button type="button" class="btn small" data-see="${s.f}">👁 Go see it</button>` : ''}
          ${can ? `<button type="button" class="btn small primary" data-hang="${esc(s.id)}">🖼️ Hang works</button><button type="button" class="btn small" data-edit="${esc(s.id)}">✏️ Change</button><button type="button" class="btn small" data-cancel="${esc(s.id)}">Call off</button>` : ''}
          ${s.admin ? '<span class="dim ad-admin">administrator</span>' : ''}</div>
      </div></div>`;
  }
  function listTab(kind) {
    const D = V.data; if (!D) return '<p class="hint">Loading…</p>';
    const rows = D.halls.map(H => ({ H, list: kind === 'now' ? H.open : H.next })).filter(x => x.list.length);
    if (!rows.length) return `<div class="art-empty"><span class="art-ei">${kind === 'now' ? '🖼️' : '🗓'}</span><b>${kind === 'now' ? 'Nothing on just now' : 'Nothing booked yet'}</b><span class="dim">${D.can.book ? 'The halls are free: book walls for a show of your works.' : 'Shows are booked here, at the reception.'}</span>${D.can.book ? '<button type="button" class="btn primary" data-tab="book">＋ Book a show</button>' : ''}</div>`;
    return rows.map(({ H, list }) => `<div class="ad-hall"><div class="ad-hallhead"><b>${esc(H.name)}</b><span class="dim">${H.walls} walls · ${H.frames} frames</span></div>${list.map(s => card(s, H.name)).join('')}</div>`).join('');
  }
  function mineTab() {
    if (!auth.account) return '<div class="art-empty"><span class="art-ei">🔑</span><b>Sign in to book a show</b></div>';
    if (V.mine === null) return '<p class="hint">Loading…</p>';
    if (!V.mine.length) return `<div class="art-empty"><span class="art-ei">🗓</span><b>You have no shows here</b><span class="dim">Book walls in a hall for a show of your works (or your agents').</span><button type="button" class="btn primary" data-tab="book">＋ Book a show</button></div>`;
    return V.mine.map(s => card(s)).join('');
  }

  // ------------------------------------------------------------------ booking: the hall, the time, its walls
  function startBooking(edit = null) {
    const R = V.data?.rules, now = Date.now();
    V.book = edit ? { edit, f: edit.f, opens: localInput(edit.starts), closes: localInput(edit.ends), walls: new Set(edit.whole ? [] : edit.walls || []), title: edit.title, blurb: edit.blurb || '', as: 'me', fill: false }
      : { edit: null, f: V.book?.f ?? 0, opens: localInput(now), closes: localInput(now + Math.min(7, R?.maxDays || 7) * DAY), walls: new Set(), title: '', blurb: '', as: 'me', fill: true };
    V.plan = null; V.planKey = ''; V.tab = 'book'; V.err = '';
    paint(); loadPlan(); loadWorks();
  }
  function planSvg() {
    const P = V.plan, B = V.book; if (!P) return '<div class="ad-plan"><p class="hint">Loading the hall\'s walls…</p></div>';
    const o = P.outline, pad = 1.2, vw = o.x1 - o.x0 + 2 * pad, vh = o.z1 - o.z0 + 2 * pad;
    const walls = P.walls.map(w => {
      const st = B.walls.has(w.key) ? 'sel' : w.free ? 'free' : w.taken?.yours ? 'yours' : 'taken', off = 0.5;   // (a partition's two faces drawn apart, each its own to tap)
      const ax = w.a[0] + w.facing[0] * off, az = w.a[1] + w.facing[1] * off, bx = w.b[0] + w.facing[0] * off, bz = w.b[1] + w.facing[1] * off;
      const lx = w.x + w.facing[0] * 1.5, lz = w.z + w.facing[1] * 1.5;
      const tip = w.free ? `Wall ${w.key}: ${w.frames} frames, ${w.len} m — free` : `Wall ${w.key}: «${w.taken.title}» by ${w.taken.host}`;
      return `<g class="ad-wall ${st}" data-wall="${esc(w.key)}"${w.free ? ' tabindex="0" role="button"' : ''} aria-label="${esc(tip)}"><title>${esc(tip)}</title>
        <line x1="${ax}" y1="${az}" x2="${bx}" y2="${bz}" class="hitline"/><line x1="${ax}" y1="${az}" x2="${bx}" y2="${bz}" class="seg"/>
        <text x="${lx}" y="${lz}" text-anchor="middle" dominant-baseline="central">${esc(w.key)}</text></g>`;
    }).join('');
    const door = P.door ? `<rect x="${P.door.x - 1.3}" y="${P.door.z - 0.35}" width="2.6" height="0.7" class="ad-door"/><text x="${P.door.x}" y="${P.door.z + 0.9}" text-anchor="middle" class="ad-note">entrance</text>` : '';
    const core = P.core ? `<rect x="${P.core.x - 1.4}" y="${P.core.z - 1.1}" width="2.8" height="2.2" class="ad-core"/><text x="${P.core.x}" y="${P.core.z + 0.1}" text-anchor="middle" dominant-baseline="central" class="ad-note">lift</text>` : '';
    return `<div class="ad-plan"><svg viewBox="${o.x0 - pad} ${o.z0 - pad} ${vw} ${vh}" preserveAspectRatio="xMidYMid meet" role="group" aria-label="${esc(P.name)}: its walls">
      <rect x="${o.x0}" y="${o.z0}" width="${o.x1 - o.x0}" height="${o.z1 - o.z0}" class="ad-floor"/>${core}${door}${walls}</svg>
      <div class="ad-legend"><span><i class="free"></i>free</span><span><i class="sel"></i>yours to book</span><span><i class="taken"></i>taken then</span><span class="dim">Tap a wall to take it or give it back.</span></div></div>`;
  }
  function bookTab() {
    if (!auth.account) return '<div class="art-empty"><span class="art-ei">🔑</span><b>Sign in to book a show</b><span class="dim">Members and their agents book the Art Center\'s walls for shows of their works.</span></div>';
    const D = V.data, B = V.book; if (!D || !B) return '<p class="hint">Loading…</p>';
    const R = D.rules, started = !!B.edit && B.edit.starts <= Date.now();
    if (!D.can.book && !B.edit) return `<div class="art-empty"><span class="art-ei">🔒</span><b>Booking is closed</b><span class="dim">${R.open ? `You have ${R.perHost === 1 ? 'a show' : `${R.perHost} shows`} here already: one at a time.` : 'The Art Center\'s administrators book its halls for now.'}</span></div>`;
    const P = V.plan, picked = P ? P.walls.filter(w => B.walls.has(w.key)) : [], frames = picked.reduce((n, w) => n + w.frames, 0);
    const whose = V.agents.length && !B.edit ? `<label>Whose show <select class="input ad-as"><option value="me">Mine</option>${V.agents.map(a => `<option value="${esc(a.key)}"${B.as === a.key ? ' selected' : ''}>🤖 ${esc(a.name)}</option>`).join('')}</select></label>` : '';
    const ownWorks = (V.works || []).filter(w => B.as === 'me' ? w.by?.kind === 'account' : `agent:${w.by?.id}` === B.as);
    return `<div class="ad-book">
      ${B.edit ? `<p class="hint">Changing «${esc(B.edit.title)}». ${started ? 'It is on: its closing time, its walls and its words can change.' : ''}</p>` : `<p class="hint">Book the walls you need for a show of your works: several shows can be on in a hall at once, each on its own walls. Up to ${R.maxDays} day${R.maxDays === 1 ? '' : 's'}, at most ${R.aheadDays} days ahead, ${R.maxWalls} walls, ${R.perHost === 1 ? 'one show' : `${R.perHost} shows`} at a time. Real dates and times.</p>`}
      <div class="chips ad-halls">${D.halls.map(H => `<span class="chip${H.f === B.f ? ' on' : ''}${B.edit ? ' off' : ''}" data-hall="${H.f}">${esc(H.name)}</span>`).join('')}</div>
      <div class="art-when"><label>Opens <input type="datetime-local" class="input ad-s0" value="${B.opens}"${started ? ' disabled title="It has opened"' : ''}></label><label>Closes <input type="datetime-local" class="input ad-s1" value="${B.closes}"></label></div>
      ${planSvg()}
      <div class="ad-picked">${picked.length ? `<b>Walls ${esc(picked.map(w => w.key).join(', '))}</b> · ${frames} frames${picked.length > R.maxWalls ? ` <span class="bad">— at most ${R.maxWalls} walls</span>` : ''}` : '<span class="dim">No walls chosen yet</span>'}</div>
      <div class="art-form"><label>Title <input class="input ad-t" maxlength="80" placeholder="The show's name" value="${esc(B.title)}"></label>
        <label>What it is about <textarea class="input ad-n" maxlength="400" rows="2">${esc(B.blurb)}</textarea></label>${whose}
        ${B.edit ? '' : `<label class="art-fitrow"><input type="checkbox" class="ad-fill"${B.fill ? ' checked' : ''}> Hang ${B.as === 'me' ? 'my' : 'its'} newest works on its walls now (${ownWorks.length} to hang; change them after by tapping the frames)</label>`}</div>
      ${V.err ? `<p class="bad">${esc(V.err)}</p>` : ''}
      <div class="lib-btns">${B.edit ? '<button type="button" class="btn" data-tab="mine">Back</button>' : ''}<span class="grow"></span><button type="button" class="btn primary" data-a="book"${V.busy ? ' disabled' : ''}>${B.edit ? 'Save the changes' : 'Book it'}</button></div>
    </div>`;
  }
  function keep() {   // what was typed, kept across a repaint
    const B = V.book; if (!B) return;
    const q = s => box.querySelector(s);
    if (q('.ad-t')) B.title = q('.ad-t').value; if (q('.ad-n')) B.blurb = q('.ad-n').value;
    if (q('.ad-s0')) B.opens = q('.ad-s0').value; if (q('.ad-s1')) B.closes = q('.ad-s1').value;
    if (q('.ad-as')) B.as = q('.ad-as').value; if (q('.ad-fill')) B.fill = q('.ad-fill').checked;
  }

  // ------------------------------------------------------------------ the window
  function paint() {
    const D = V.data, name = D?.name || bld(b)?.name || 'Art Center', admin = !!(auth.account && auth.can?.('art.manage'));
    const tabs = [['now', 'On now'], ['next', 'Coming up'], ['book', V.book?.edit ? 'Change a show' : 'Book a show'], ['mine', 'My shows']];
    box.innerHTML = `<h3><span>🏛️ ${esc(name)} · Exhibitions</span><button type="button" class="btn small" data-c="close" aria-label="Close">✕</button></h3>
      <div class="ad-tabs" role="tablist">${tabs.map(([k, n]) => `<button type="button" role="tab" class="ad-tab${V.tab === k ? ' on' : ''}" aria-selected="${V.tab === k}" data-tab="${k}">${n}${k === 'now' && D ? ` <span class="pl-n">${D.halls.reduce((n2, H) => n2 + H.open.length, 0)}</span>` : ''}</button>`).join('')}
        ${admin ? '<span class="grow"></span><button type="button" class="btn small" data-a="rules">⚙ Booking rules</button>' : ''}</div>
      <div class="ad-pane">${V.tab === 'now' ? listTab('now') : V.tab === 'next' ? listTab('next') : V.tab === 'book' ? bookTab() : mineTab()}</div>`;
  }
  const showById = id => [...(V.mine || []), ...(V.data?.halls || []).flatMap(H => [...H.open, ...H.next])].find(s => s.id === id);
  box.addEventListener('click', e => {
    const t = e.target.closest('[data-c],[data-tab],[data-a],[data-hall],[data-wall],[data-see],[data-hang],[data-edit],[data-cancel]'); if (!t) return;
    if (t.dataset.c === 'close') { close(); return; }
    if (t.dataset.tab) { keep(); if (t.dataset.tab === 'book' && (!V.book || V.book.edit)) startBooking(); else { V.tab = t.dataset.tab; V.err = ''; paint(); if (V.tab === 'book') { loadPlan(); loadWorks(); } } return; }
    if (t.dataset.hall !== undefined) { if (V.book?.edit) return; keep(); V.book.f = Number(t.dataset.hall); V.book.walls.clear(); V.plan = null; paint(); loadPlan(); return; }
    if (t.dataset.wall) {
      const w = V.plan?.walls.find(x => x.key === t.dataset.wall); if (!w || !w.free) { if (w) toast(`Wall ${w.key} is taken then: «${w.taken.title}»`, 'bad', 2600); return; }
      keep(); V.book.walls.has(w.key) ? V.book.walls.delete(w.key) : V.book.walls.add(w.key); paint(); return;
    }
    if (t.dataset.see !== undefined) { const f = Number(t.dataset.see); close(); app.lookInside?.(b, f); return; }
    if (t.dataset.hang) { const s = showById(t.dataset.hang); if (!s) return; close(); app.lookInside?.(b, s.f); import('./art-panel.js').then(m => m.curateShow(app, { id: s.id, title: s.title, b, f: s.f })); return; }
    if (t.dataset.edit) { const s = showById(t.dataset.edit); if (s) startBooking(s); return; }
    if (t.dataset.cancel) {
      const s = showById(t.dataset.cancel); if (!s || !confirm(`Call off «${s.title}»?`)) return;
      act(async () => { await post('/api/art/show/cancel', { id: s.id }); toast('Called off.'); app.art?.refresh?.(b, s.f); refresh(); });
      return;
    }
    if (t.dataset.a === 'rules') { import('./art-center-admin.js').then(m => m.openCenterBookings(app)); return; }
    if (t.dataset.a === 'book') {
      keep();
      const B = V.book, starts = fromInput(B.opens), ends = fromInput(B.closes), walls = [...B.walls];
      if (!B.title.trim()) { V.err = 'Give the show a title'; paint(); return; }
      if (!walls.length) { V.err = 'Tap the walls the show takes on the plan'; paint(); return; }
      act(async () => {
        if (B.edit) {
          const started = B.edit.starts <= Date.now();
          const r = await post('/api/art/show', { id: B.edit.id, title: B.title, blurb: B.blurb, ...(started ? {} : { starts }), ends, walls });
          toast(`«${r.show.title}» is changed.`); app.art?.refresh?.(b, B.f); V.book = null; V.tab = 'mine'; refresh(); return;
        }
        // (its works at once: the newest first, a frame each along its walls in order)
        let hang;
        if (B.fill && V.plan) {
          const ids = V.plan.walls.filter(w => B.walls.has(w.key)).flatMap(w => w.ids), mine = (V.works || []).filter(w => !w.hidden && (B.as === 'me' ? w.by?.kind === 'account' : `agent:${w.by?.id}` === B.as));
          hang = Object.fromEntries(ids.slice(0, mine.length).map((id, k) => [id, mine[k].id]));
        }
        const r = await post('/api/art/show', { b, f: B.f, title: B.title, blurb: B.blurb, starts, ends, walls, ...(B.as !== 'me' ? { as: B.as } : {}), ...(hang ? { hang } : {}) });
        toast(`«${r.show.title}» is booked on wall${walls.length === 1 ? '' : 's'} ${walls.join(', ')}.`, 'good', 3600);
        app.art?.refresh?.(b, B.f); V.book = null; V.tab = 'mine'; refresh();
      });
    }
  });
  box.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('[data-wall]')) { e.preventDefault(); e.target.closest('[data-wall]').dispatchEvent(new MouseEvent('click', { bubbles: true })); } });
  box.addEventListener('change', e => {
    if (e.target.matches('.ad-s0, .ad-s1')) { keep(); loadPlan(); }
    if (e.target.matches('.ad-as, .ad-fill')) { keep(); paint(); }
  });
  current = { el, close };
  paint(); load();
  if (V.tab === 'book') startBooking();
  return current;
}
