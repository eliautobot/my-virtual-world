// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Home Base (docs/features/home-base.md; server/home-base/): a 🏠 on the floor control of a building its viewer owns opens
// the building's Home Base window (2026-11-30, the product owner: "a little home ... indicative of home base"; "its own
// UI window, and it applies for that building specifically"; "only should appear for actually owned property").
// Laid out as a window of its own (2026-11-30: "wider ... kind of like the settings menu"; "the building floors laid out
// in some kind of visual way ... see what agents are, what buildings, and can easily assign an agent"; "information
// details, statistics for the building ... on the top, almost like a top dashboard"; "income and rent ... a separate
// tab"; "users can name floors"; "make sure everything works well in mobile"):
//   - the head: the building, the way to play (Easy; Medium and Hard coming soon) and a dashboard of its numbers;
//   - Agents & floors: the building drawn floor by floor, top first — each floor's name, what it is, its ⚙ Settings
//     (ui/floor-settings.js: name, theme, flats, layout, floors added or taken out) and the viewer's agents on it — and
//     the viewer's own agents as cards. Tap an agent (or drag it onto a floor), then
//     a floor: have it stay on that floor, give it a desk there, or move it into a flat there. Keep one or all at Home
//     Base (all the time or on a schedule, on any floor of it or on one), let them out into the open world (2026-11-30,
//     the product owner: "i dont think we should call it go to home base ... Keep All at home base, individual Keep at
//     home base ... Allow open world ... remain/stay at floor will then keep them on that floor specified by the user");
//   - Pay & rent: the rent for agents living here, what their desk hours here pay, the floors that make it, bonuses
//     (coming soon).
// The rule that keeps them is the world's, not the page's. Also: the viewer's own agents whose needs have gone red, for
// the icons over their name tags (render/labels.js).
import { S, bus } from '../core/state.js';
import { esc, h } from '../core/util.js';
import { getJSON, post } from '../core/net.js';
import { auth } from '../core/auth.js';
import { hoursHtml, hoursInput, hoursBody, hoursOk, spanText } from './work-hours.js';
import { HB_ESSENTIALS, NEED_ICON, NEED_WORDS } from '/shared/home-base.js';
import { themeOf } from '/shared/floor-themes.js';

const LIVE_MS = 5000, NEEDS_MS = 15000, MINE_MS = 60000, WORLD_MS = 2000, ARM_MS = 3500;
let app = null, btn = null, win = null;
const st = { mine: new Set(), mineAt: 0, loading: null };
/** How keeps are made for all at once (and the times a layer starts with on a card): Keep in Building (b: when) and Keep
 *  on Floor (f: which floor of this building — -1 none chosen yet — and when). */
const form = { b: { mode: 'always', hrs: { start: 9, end: 17, days: 0b0011111 } }, f: { f: -1, mode: 'always', hrs: { start: 9, end: 17, days: 0b0011111 } } };

// ----------------------------------------------------------------------------------------------- the 🏠 on the floor control
/** The buildings the viewer may run a Home Base in (server/home-base/ buildings: a lot their account holds). */
async function loadMine(force = false) {
  if (!auth.account) { st.mine = new Set(); paintBtn(); return; }
  if (!force && performance.now() - st.mineAt < MINE_MS) return;
  if (st.loading) return st.loading;
  st.loading = (async () => {
    try { st.mine = new Set(((await getJSON('/api/home-base/buildings')).buildings || []).map(x => x.b)); }
    catch { st.mine = new Set(); }
    st.mineAt = performance.now();
    paintBtn();
  })().finally(() => { st.loading = null; });
  return st.loading;
}
function paintBtn() {
  const fw = document.getElementById('floorw');
  if (!fw) return;
  if (!btn || !btn.isConnected) {
    btn = h('<button type="button" class="btn icon hb-btn hidden" title="Building Manager: keep your agents in this building or on one of its floors, and see where they are" aria-label="Building Manager">🏢</button>');
    btn.onclick = () => { if (S.focus.b >= 0) openHomeBase(S.focus.b); };
    fw.insertBefore(btn, fw.querySelector('.sep2'));
  }
  const on = S.focus.b >= 0 && st.mine.has(S.focus.b) && S.mode !== 'play';
  btn.classList.toggle('hidden', !on);
}

// ----------------------------------------------------------------------------------------------- words
const vc = n => `${Number(n || 0).toLocaleString()} VC`;
const vcH = c => `${(c / 100).toFixed(c % 100 ? 2 : 0)} VC an hour`;
const VENUE = { cafe: ['☕', 'Café'], restaurant: ['🍽️', 'Restaurant'], shop: ['🛒', 'Shop'], gym: ['🏋️', 'Gym'], arcade: ['🕹️', 'Arcade'], lounge_bar: ['🍸', 'Lounge'], club: ['🎧', 'Club'], lounge: ['🛋️', 'Lounge'] };
const floorTitle = F => (F.named && F.name ? F.name : F.f === 0 ? 'Street floor' : `Floor ${F.f + 1}`);
function floorWhat(F) {
  const th = themeOf(F.theme);
  if (th && F.kind !== 'flats' && F.kind !== 'venue') return `${th.icon} ${th.name}`;
  if (F.kind === 'venue') { const [i, n] = VENUE[F.venue] || ['🏪', 'Venue']; return `${i} ${F.name && !F.named ? F.name : n}`; }
  if (F.kind === 'flats') return `🛏️ ${F.flats.count} flat${F.flats.count === 1 ? '' : 's'}${F.flats.freeBeds ? ` · ${F.flats.freeBeds} free bed${F.flats.freeBeds === 1 ? '' : 's'}` : ' · full'}`;
  if (F.kind === 'office') return `💻 ${F.desks.free} of ${F.desks.seats} desks free`;
  if (F.kind === 'lobby') return '🚪 The way in';
  return 'Open floor';
}
const floorLabel = (s, f) => (f < 0 ? 'any floor' : floorTitle(s.floors.find(x => x.f === f) || { f }));
/** One line on what agent r is doing now, as the owner reads it. */
function stateText(r) {
  if (!r.body) return 'No body in the city yet';
  const icon = r.doing?.icon && r.doing.icon !== '•' ? `${r.doing.icon} ` : '';
  const doing = r.doing?.label ? `${icon}${r.doing.label}${r.doing.place ? ` · ${r.doing.place}` : ''}` : '';
  const kept = r.keep || r.floorKeep, h = r.heldNow;
  if (kept && r.companion && !r.keptNow) return 'Out with you: back when you let it go';
  if (h && h.b !== win?.b) return `Kept in ${(h.layer === 'floor' ? r.floorKeep : r.keep)?.place || 'another building'} now${doing ? ` · ${doing}` : ''}`;
  if (h && !r.inside) return 'On its way in';
  if (h && h.f >= 0 && r.floor !== h.f) return 'On its way to its floor';
  if (h) return `${h.layer === 'floor' ? 'On its floor' : 'In the building'}${doing ? ` · ${doing}` : ''}`;
  if (kept) return `Off its hours: its own life${doing ? ` · ${doing}` : ''}`;
  return doing || 'Out in the world';
}
const needsHtml = r => (r.critical?.length ? `<span class="hb-needs">${r.critical.slice(0, 3).map(n => `<span title="${esc(NEED_WORDS[n] || n)}">${NEED_ICON[n] || '⚠'}</span>`).join('')}</span>` : '');
const lackWords = { bed: 'a bed', bathroom: 'a shower', food: 'food', desk: 'a desk' };

// ----------------------------------------------------------------------------------------------- the window's parts
/**
 * The building's numbers across the top: the shared rooms' and its flats' together (2026-11-30, the product owner, of a
 * red "0 showers" in a building of flats: "are building details being accounted for properly?"). A tile goes red only
 * when something is really missing: none at all, or one of the agents kept here lacks it (server: missing()); its tip
 * says where they are.
 */
function dashHtml(s) {
  const e = s.essentials, here = s.agents.filter(r => r.here), mine = s.agents.filter(r => r.body), inside = mine.filter(r => r.inside);
  const desks = s.floors.reduce((t, F) => [t[0] + F.desks.free, t[1] + F.desks.seats], [0, 0]);
  const lack = id => here.filter(r => (r.missing || []).includes(id)).map(r => r.name);
  const nm = n => n.slice(0, 3).join(', ') + (n.length > 3 ? ` and ${n.length - 3} more` : '');
  const tile = (icon, value, label, title, warn = false) => `<div class="hb-tile${warn ? ' warn' : ''}" title="${esc(title)}"><span class="hb-ti">${icon}</span><b>${value}</b><small>${label}</small></div>`;
  const beds = e.bed + e.flatBeds, freeBeds = s.flats.reduce((t, x) => t + x.free, 0) + e.bedFree, showers = e.bathroom + e.flatShowers;
  const food = e.food > 0 || e.flatKitchens > 0 || e.foodPlaces.length > 0;
  const where = (flat, shared, what) => [flat ? `${flat} in its flats (each for whoever lives there)` : '', shared ? `${shared} in shared rooms` : '', !flat && !shared ? `no ${what}` : ''].filter(Boolean).join(', ');
  const lb = lack('bed'), ls = lack('bathroom'), lf = lack('food'), ld = lack('desk');
  return `<div class="hb-dash">${[
    tile('🏠', `${here.length}<i>/${mine.length}</i>`, 'kept here', 'Your agents kept here, of all your agents'),
    tile('🟢', inside.length, 'inside now', `Your agents in the building right now${inside.length ? `: ${nm(inside.map(r => r.name))}` : ''} (${here.filter(r => r.inside).length} of them kept here)`),
    tile('🏢', s.floors.length, s.floors.length === 1 ? 'floor' : 'floors', 'Floors of the building'),
    tile('🛏️', `${freeBeds}<i>/${beds}</i>`, 'free beds', `Free beds you can give your agents, of all ${beds}: ${where(e.flatBeds, e.bed, 'beds')}${lb.length ? `. No bed here for ${nm(lb)}` : ''}`, !beds || lb.length > 0),
    tile('🚿', showers, showers === 1 ? 'shower' : 'showers', `Showers and baths: ${where(e.flatShowers, e.bathroom, 'showers')}. An agent living here uses its flat's; one without a flat here needs a shared one${ls.length ? `. None for ${nm(ls)}` : ''}`, !showers || ls.length > 0),
    tile('🍽️', food ? 'Yes' : 'No', 'food', `${[e.flatKitchens ? `Kitchens in ${e.flatKitchens} flat${e.flatKitchens === 1 ? '' : 's'}` : '', e.food ? 'a kitchen, a fridge or a snack bar in shared rooms' : '', e.foodPlaces.length ? `eating out at ${e.foodPlaces.join(', ')}` : ''].filter(Boolean).join('; ') || 'Nowhere to eat: no kitchen, fridge, snack bar, café or restaurant'}${lf.length ? `. Nothing to eat for ${nm(lf)}` : ''}`, !food || lf.length > 0),
    tile('💻', `${desks[0]}<i>/${desks[1]}</i>`, 'desks free', `Desk seats free, of all of them${ld.length ? `. No desk here yet for ${nm(ld)}` : ''}`, !desks[1]),
    tile('💰', s.rent ? vc(s.rent) : 'Free', 'rent / month', 'What your agents living here pay a month'),
  ].join('')}</div>`;
}
function chipHtml(s, r, F) {
  const marks = [];
  if (r.floorKeep?.here && r.floorKeep.f === F.f) marks.push(`<i title="Kept on this floor (${esc(r.floorKeep.mode === 'hours' ? spanText(r.floorKeep) : '24/7')})">📌</i>`);
  if (r.home?.here && r.home.f === F.f) marks.push('<i title="Lives here">🛏️</i>');
  if (r.work?.here && r.work.f === F.f) marks.push('<i title="Works here">💻</i>');
  const now = r.inside && r.floor === F.f;
  return `<button type="button" class="hb-chip${win.sel === r.id ? ' on' : ''}${now ? ' now' : ''}" data-a="sel" data-id="${r.id}" draggable="true" title="${esc(r.name)}${now ? ' (here now)' : ''}"><span>${esc(r.emoji || '🤖')}</span>${esc(r.name)}${marks.join('')}${needsHtml(r)}</button>`;
}
/** A floor's ⚙: its Floor Settings (ui/floor-settings.js — its name, theme, flats and layout, a floor added above or
 *  below it or taken out; the same panel as the building editor's and the Furnish panel's). */
function floorOps(s, F) {
  return `<button type="button" class="btn small hb-fset" data-a="fset" data-f="${F.f}" title="Floor settings: its name, theme, flats and layout; add a floor or take it out" aria-label="Settings of floor ${F.f + 1}">⚙ Settings</button>`;
}
function floorHtml(s, F) {
  const on = s.agents.filter(r => r.body && ((r.floorKeep?.here && r.floorKeep.f === F.f) || (r.home?.here && r.home.f === F.f) || (r.work?.here && r.work.f === F.f) || (r.inside && r.floor === F.f)));
  const sel = win.sel ? s.agents.find(r => r.id === win.sel && r.body) : null;
  let acts = '';
  if (sel) {
    const desk = s.desks.find(d => d.f === F.f && d.free > 0), flat = s.flats.find(x => x.f === F.f && x.free > 0);
    const keptHere = !!(sel.floorKeep?.here && sel.floorKeep.f === F.f);
    acts = `<div class="hb-facts">
      <button type="button" class="btn small${keptHere ? '' : ' primary'}" data-a="keep-floor" data-f="${F.f}"${keptHere ? ' disabled' : ''} title="${esc(`Keep on Floor: ${sel.name} stays on this floor (${sel.floorKeep ? 'at the times it has' : 'at the times chosen for floors above'}); off them, its Keep in Building holds it, else its own life`)}">📌 ${keptHere ? 'Kept on this floor' : 'Keep on this floor'}</button>
      ${desk && !(sel.work?.here && sel.work.f === F.f) ? `<button type="button" class="btn small" data-a="desk" data-f="${F.f}" data-item="${desk.item}" title="${esc(`${sel.name} works at a free desk on this floor: its desk hours here are paid`)}">💻 Desk here</button>` : ''}
      ${flat && !(sel.home?.here && sel.home.f === F.f) ? `<button type="button" class="btn small" data-a="flat" data-f="${F.f}" data-u="${flat.u}" title="${esc(`${sel.name} moves into a flat with a free bed on this floor: its home is here now`)}">🛏️ Live here</button>` : ''}</div>`;
  }
  const title = `<span class="hb-fname"><b>${esc(floorTitle(F))}</b><small>${esc(floorWhat(F))}</small></span>${floorOps(s, F)}`;
  return `<div class="hb-floor hb-k-${F.kind}${sel ? ' pick' : ''}" data-f="${F.f}">
    <span class="hb-fnum">${F.f + 1}</span>
    <div class="hb-fmain"><div class="hb-ftop">${title}</div>
      <div class="hb-fppl">${on.map(r => chipHtml(s, r, F)).join('') || '<span class="hb-empty">—</span>'}</div>${acts}</div></div>`;
}
/** The floors of this building for a floor select: none (the layer off), the one kept on elsewhere (another building's),
 *  then this building's top first. k: the layer as it is. */
function floorOpts(s, k, none = 'Off', pick = -1) {
  const opt = (v, label, on) => `<option value="${v}"${on ? ' selected' : ''}>${esc(label)}</option>`;
  return opt('off', none, !k && pick < 0) + (k && !k.here ? opt('x', `${k.place}${k.floorName ? `, ${k.floorName}` : ''}`, true) : '')
    + [...s.floors].reverse().map(F => opt(F.f, `${F.f + 1} · ${floorTitle(F)}`, k ? !!(k.here && k.f === F.f) : F.f === pick)).join('');
}
/**
 * One keep layer of agent r on its card: 🏢 Building (Off · 24/7 · Schedule) or 📌 Floor (which floor, Off · 24/7 ·
 * Schedule), its hours (✎ to change them), and — while it is being changed — the hours chooser.
 */
function layerHtml(s, r, layer) {
  const k = layer === 'building' ? r.keep : r.floorKeep, ed = win.edit && win.edit.id === r.id && win.edit.layer === layer ? win.edit : null;
  const mode = ed ? 'hours' : k ? k.mode : 'off';
  const seg = (v, label, title) => `<button type="button" class="hb-seg${mode === v ? ' on' : ''}" data-a="lay" data-id="${r.id}" data-layer="${layer}" data-v="${v}" aria-pressed="${mode === v}" title="${esc(title)}">${label}</button>`;
  const what = layer === 'building' ? `Keep in Building: ${r.name} stays in ${k && !k.here ? k.place : 'this building'}, on any floor` : `Keep on Floor: ${r.name} stays on the floor chosen; off its hours its Keep in Building holds it, else its own life`;
  const segs = layer === 'building'
    ? [seg('off', 'Off', `${r.name} is not kept in a building`), seg('always', '24/7', `${what}, all the time`), seg('hours', 'Schedule', `${what}, on a schedule`)]
    : k || ed ? [seg('always', '24/7', `${what}, all the time`), seg('hours', 'Schedule', `${what}, on a schedule`)] : [];
  const where = layer === 'building'
    ? (k && !k.here ? `<small class="hb-lw" title="${esc(`Kept in ${k.place}`)}">${esc(k.place)}</small>` : '')
    : `<select class="hb-fsel" data-in="lfloor" data-id="${r.id}" aria-label="${esc(`The floor ${r.name} is kept on`)}">${floorOpts(s, k)}</select>`;
  const hrs = !ed && k && k.mode === 'hours' ? `<button type="button" class="hb-hrs" data-a="ledit" data-id="${r.id}" data-layer="${layer}" title="Change its hours">🕒 ${esc(spanText(k))} ✎</button>` : '';
  const editor = ed ? `<div class="hb-edit" data-id="${r.id}" data-layer="${layer}">${hoursHtml(ed.hrs)}<div class="hb-row"><button type="button" class="btn small primary" data-a="ledit-save"${hoursOk(ed.hrs) ? '' : ' disabled'}>Save hours</button><button type="button" class="btn small" data-a="ledit-x">Cancel</button></div></div>` : '';
  return `<div class="hb-lay${k ? ' on' : ''}" role="group" aria-label="${layer === 'building' ? 'Keep in Building' : 'Keep on Floor'}"><span class="hb-li">${layer === 'building' ? '🏢 Building' : '📌 Floor'}</span>${where}<span class="hb-segs">${segs.join('')}</span>${hrs}</div>${editor}`;
}
function cardHtml(s, r) {
  const lacks = (r.missing || []).map(id => `<span class="hb-lack" title="${esc(HB_ESSENTIALS[id]?.label || id)}">${HB_ESSENTIALS[id]?.icon || '⚠'} needs ${lackWords[id] || id}</span>`).join('');
  const life = r.body ? [r.home ? (r.home.here ? `🛏️ ${esc(floorLabel(s, r.home.f))}` : `🛏️ ${esc(r.home.place)}`) : '🛏️ no home', r.work ? (r.work.here ? `💻 ${esc(floorLabel(s, r.work.f ?? 0))}` : `💻 ${esc(r.work.place)}`) : '💻 no work'].join(' · ') : '';
  const kept = !!(r.keep || r.floorKeep);
  return `<div class="hb-card${r.here ? ' kept' : ''}${win.sel === r.id ? ' on' : ''}" data-id="${r.id}" draggable="${r.body ? 'true' : 'false'}">
    <div class="hb-ctop"><button type="button" class="hb-pick" data-a="sel" data-id="${r.id}" aria-pressed="${win.sel === r.id}" title="Choose ${esc(r.name)}, then a floor"><span class="hb-av">${esc(r.emoji || '🤖')}</span><span class="hb-cn"><b>${esc(r.name)}</b>${needsHtml(r)}</span></button>
      ${r.body && kept ? `<button type="button" class="btn small hb-free" data-a="release" data-id="${r.id}" title="${esc(`Allow Open World: both keeps off — ${r.name} lives its own life again`)}">🌍 Allow Open World</button>` : ''}</div>
    ${r.body ? `${layerHtml(s, r, 'building')}${layerHtml(s, r, 'floor')}` : ''}
    <small class="hb-cs dim">${esc(stateText(r))}</small>
    ${life ? `<small class="hb-cs dim">${life}${r.rentShort ? ` · <span class="bad">rent short ${vc(r.rentShort.vc)}</span>` : ''}</small>` : ''}
    ${lacks ? `<div class="hb-lacks">${lacks}</div>` : ''}</div>`;
}
/** Every one of the viewer's agents at once: Keep in Building (24/7 or a schedule), Keep on Floor (a floor, 24/7 or a
 *  schedule), Allow Open World — folded away to leave room for the cards (open when it was left open). */
function bulkHtml(s, mine, kept) {
  const seg = (layer, v, label) => `<button type="button" class="hb-seg${form[layer].mode === v ? ' on' : ''}" data-a="bmode" data-layer="${layer}" data-v="${v}" aria-pressed="${form[layer].mode === v}">${label}</button>`;
  const okB = form.b.mode !== 'hours' || hoursOk(form.b.hrs), okF = form.f.f >= 0 && (form.f.mode !== 'hours' || hoursOk(form.f.hrs));
  return `<details class="hb-how"${win.howOpen ? ' open' : ''}><summary><b>All your agents at once</b><small class="dim">Keep in Building · Keep on Floor · Allow Open World</small></summary>
    <div class="hb-bulk" data-layer="b"><span class="hb-li">🏢 Building</span><span class="hb-segs">${seg('b', 'always', '24/7')}${seg('b', 'hours', 'Schedule')}</span>
      <button type="button" class="btn small primary" data-a="keep-all-b"${okB && mine ? '' : ' disabled'} title="Keep in Building: every one of your agents stays in this building, on any floor (24/7 or the schedule chosen); those out in town are brought in at once">🏢 Keep All in Building</button></div>
    ${form.b.mode === 'hours' ? `<div class="hb-bulk" data-layer="b">${hoursHtml(form.b.hrs)}</div>` : ''}
    <div class="hb-bulk" data-layer="f"><span class="hb-li">📌 Floor</span><select class="hb-fsel" data-in="bfloor" aria-label="The floor to keep them on">${floorOpts(s, null, 'Choose a floor…', form.f.f)}</select><span class="hb-segs">${seg('f', 'always', '24/7')}${seg('f', 'hours', 'Schedule')}</span>
      <button type="button" class="btn small primary" data-a="keep-all-f"${okF && mine ? '' : ' disabled'} title="Keep on Floor: every one of your agents stays on the floor chosen (24/7 or the schedule chosen); off its hours their Keep in Building holds them, else their own life">📌 Keep All on Floor</button></div>
    ${form.f.mode === 'hours' ? `<div class="hb-bulk" data-layer="f">${hoursHtml(form.f.hrs)}</div>` : ''}
    <div class="hb-row"><button type="button" class="btn small${armed('release-all') ? ' danger' : ''}" data-a="release-all"${kept ? '' : ' disabled'} title="Allow Open World for every agent kept here: both keeps off, they live their own lives again">${armed('release-all') ? `Tap again: let ${kept === 1 ? 'it' : `all ${kept}`} out` : '🌍 Allow All Open World'}</button></div>
    <small class="dim hb-rule">On its floor while its floor's hours are on; else in its building while those are; else its own life. Out in town, a kept agent is brought in at once. Nothing sends it out, not even your commands, except you taking it along in person ("follow me").</small></details>`;
}
function agentsTab(s) {
  const mine = s.agents.filter(r => r.body), kept = mine.filter(r => r.here).length;
  const list = s.agents.filter(r => win.filter === 'here' ? r.here : win.filter === 'out' ? !r.here : true);
  const sel = win.sel ? s.agents.find(r => r.id === win.sel) : null;
  return `<div class="hb-grid" style="--hb-left:${win.split}%">
    <section class="hb-bldg" aria-label="The building, floor by floor"><div class="hb-sh"><b>The building</b><small>${sel ? `Now tap a floor for <b>${esc(sel.name)}</b>` : 'Tap an agent, then a floor (or drag it onto one)'}</small><button type="button" class="btn small hb-ontop" data-a="ftop"${s.floors.length >= (s.maxFloors || 99) ? ' disabled' : ''} title="Add a floor on top of the building">＋ Floor on top</button></div>
      <div class="hb-floors">${[...s.floors].reverse().map(F => floorHtml(s, F)).join('')}</div></section>
    <div class="hb-split" role="separator" aria-orientation="vertical" aria-label="Drag to give the building or your agents more room" tabindex="0" title="Drag to give the building or your agents more room"></div>
    <section class="hb-agents" aria-label="Your agents"><div class="hb-sh"><b>Your agents</b><small>${kept} of ${mine.length} kept here</small>
        <span class="hb-filter" role="group" aria-label="Show">${[['all', 'All'], ['here', 'Kept here'], ['out', 'Not kept']].map(([k, n]) => `<button type="button" class="chip${win.filter === k ? ' on' : ''}" data-a="filter" data-v="${k}">${n}</button>`).join('')}</span></div>
      ${bulkHtml(s, mine.length, kept)}
      <div class="hb-cards">${list.map(r => cardHtml(s, r)).join('') || '<p class="hint">No agents here.</p>'}</div></section></div>
    ${sel ? `<div class="hb-selbar"><span>${esc(sel.emoji || '🤖')} <b>${esc(sel.name)}</b> chosen: tap a floor of the building</span><button type="button" class="btn small" data-a="unsel">Done</button></div>` : ''}`;
}
function payTab(s) {
  const kinds = s.floors.reduce((t, F) => { t[F.kind] = (t[F.kind] || 0) + 1; return t; }, {});
  const kept = s.agents.filter(r => r.here && r.body), w = s.wage;
  const row = r => `<tr><td>${esc(r.emoji || '🤖')} ${esc(r.name)}</td><td>${r.work ? (r.work.here ? `💻 ${esc(floorLabel(s, r.work.f ?? 0))}` : `💻 ${esc(r.work.place)} <small class="dim">(waits while kept)</small>`) : '<span class="dim">no desk here yet</span>'}</td><td>${r.work?.here ? (w ? `about ${vcH(w.office)}` : 'the usual wage') : '—'}</td><td>${r.home?.here ? (s.rent ? `${vc(s.rent)} a month` : 'free') : '<span class="dim">lives elsewhere</span>'}</td></tr>`;
  return `<div class="hb-pay">
    <section class="hb-box"><b>Rent for your agents living here</b>
      <div class="hb-rent"><input type="number" min="0" max="${s.maxRent}" step="1" value="${esc(win.rentDraft ?? s.rent)}" data-in="rent" aria-label="Rent a month"><span>VC a month each · 0 is free</span><button type="button" class="btn small primary" data-a="rent">Save</button></div>
      <small class="dim">Your own agents living in a flat here pay this instead of the flat's usual rent. One that can't pay isn't evicted and owes nothing: you get a note.</small></section>
    <section class="hb-box"><b>What they earn here</b>
      <small class="dim">Kept here, an agent earns the usual wage for its hours at a desk or a counter in this building${w ? ` (an office desk about ${vcH(w.office)}, a reception desk about ${vcH(w.receptionist)})` : ''}, one shift a day at most. A business in the building pays its own staff; a seat you set the pay of pays that.</small>
      <table class="hb-table"><thead><tr><th>Agent</th><th>Works</th><th>Earns</th><th>Rent</th></tr></thead><tbody>${kept.map(row).join('') || '<tr><td colspan="4" class="dim">No agents kept here yet.</td></tr>'}</tbody></table></section>
    <section class="hb-box"><b>The building's floors</b><div class="hb-kinds">${[['office', '💻 Office'], ['flats', '🛏️ Flats'], ['venue', '🏪 Venues'], ['lobby', '🚪 Way in'], ['floor', '🏢 Open']].filter(([k]) => kinds[k]).map(([k, n]) => `<span class="hb-kind">${n} <b>${kinds[k]}</b></span>`).join('')}</div>
      <small class="dim">Office floors are where they earn; flats are where they live and pay rent.</small></section>
    <section class="hb-box soon"><b>Bonuses from your wallet</b> <span class="hb-soon">Coming soon</span><small class="dim">Reward an agent for good work with coins from your own wallet.</small></section></div>`;
}
function paint() {
  if (!win) return;
  const s = win.s, box = win.box;
  if (!s) { win.html = ''; box.innerHTML = `<div class="hb-head"><div class="hb-title">🏢 Building Manager</div><button type="button" class="btn small" data-a="close" aria-label="Close">✕</button></div><p class="hint">${esc(win.err || 'Loading…')}</p>`; return; }
  const keep = { f: box.querySelector('.hb-floors')?.scrollTop || 0, c: box.querySelector('.hb-cards')?.scrollTop || 0, b: box.querySelector('.hb-body')?.scrollTop || 0 };
  const title = win.bren
    ? `<span class="hb-fren"><input type="text" maxlength="40" value="${esc(s.name)}" data-in="bname" aria-label="The building's name"><button type="button" class="btn small primary" data-a="bname-save">Save</button><button type="button" class="btn small" data-a="bname-x">✕</button></span>`
    : `<span>Building Manager · <b>${esc(s.name)}</b></span><button type="button" class="hb-ren" data-a="bname" title="Rename the building" aria-label="Rename the building">✏️</button>`;
  const html = `<div class="hb-head"><div class="hb-title">🏢 ${title}</div>
      <div class="hb-levels" role="group" aria-label="Way to play">${s.levels.map(l => `<button type="button" class="hb-level${l.id === s.level ? ' on' : ''}" ${l.ready ? '' : 'disabled'} title="${esc(l.blurb)}">${esc(l.label)}${l.ready ? '' : '<small>soon</small>'}</button>`).join('')}</div>
      <button type="button" class="btn small" data-a="close" aria-label="Close">✕</button></div>
    ${dashHtml(s)}
    <div class="hb-tabs" role="tablist">${[['agents', '🏢 Agents & floors'], ['pay', '💰 Pay & rent']].map(([k, n]) => `<button type="button" role="tab" class="hb-tab${win.tab === k ? ' on' : ''}" aria-selected="${win.tab === k}" data-a="tab" data-v="${k}">${n}</button>`).join('')}</div>
    <div class="hb-body">${win.tab === 'pay' ? payTab(s) : agentsTab(s)}</div>
    <div class="hb-grip" aria-hidden="true" title="Drag to make the window bigger or smaller"></div>`;
  // (nothing that shows changed: the window stays as it is — its buttons under the pointer, a choice half made)
  if (html === win.html && box.querySelector('.hb-head')) return;
  win.html = html;
  box.innerHTML = html;
  const q = sel => box.querySelector(sel);
  if (q('.hb-floors')) q('.hb-floors').scrollTop = keep.f;
  if (q('.hb-cards')) q('.hb-cards').scrollTop = keep.c;
  if (q('.hb-body')) q('.hb-body').scrollTop = keep.b;
  if (win.bren) { const i = q('[data-in="bname"]'); if (i && document.activeElement !== i) { i.focus(); i.select(); } }
}
async function refresh(force = false) {
  const w = win;
  if (!w) return;
  const gen = w.gen || 0;
  let s = null, err = null;
  try { s = await getJSON(`/api/home-base?b=${w.b}`); }
  catch (e) { err = e.status === 403 ? 'The Building Manager is only for buildings you own.' : e.message; }
  if (win !== w) return;   // (closed, or another building's opened, meanwhile)
  // (asked before a change made in the window, answered after it: older than the change's own answer — dropped, so a
  //  choice just made is not shown undone until the next look)
  if ((w.gen || 0) !== gen || (w.busy && !force)) return;
  w.s = s; w.err = err;
  if (w.sel && s && !s.agents.some(r => r.id === w.sel && r.body)) w.sel = null;
  paintSoon(force);
}
/** Whether the button for a (a change of many at once) was tapped once already, ARM_MS ago at most. */
const armed = a => !!(win?.arm && win.arm.a === a && performance.now() - win.arm.at < ARM_MS);
/** USE_MS after the last touch, move or key in the window it is left alone: the live numbers wait (2026-12-01, the
 *  product owner: "i was just selecting which agents stay on building and floor when all the sudden they changed" — the
 *  window was painted anew under the pointer every few hundred ms while the city was busy). */
const USE_MS = 2500, HOLD_MS = 20000;
function inUse() {
  if (!win) return false;
  const a = document.activeElement;
  if (a && win.box.contains(a) && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) return true;   // (typing or choosing)
  // (the pointer on it: held while it was moved in the last HOLD_MS — resting there longer, the numbers come again)
  return performance.now() - (win.usedAt || 0) < (win.inside ? HOLD_MS : USE_MS);
}
function paintSoon(force = false) {
  const w = win;
  if (!w) return;
  clearTimeout(w.later);
  if (force || !w.html || !inUse()) { paint(); return; }   // (nothing drawn yet — just opened, still loading: drawn at once)
  w.later = setTimeout(() => { if (win === w) paintSoon(); }, Math.max(300, USE_MS - (performance.now() - (w.usedAt || 0))));
}
/** One change asked for in the window: done after the ones before it (a quick second choice waits its turn rather
 *  than being lost), what it changed shown at once. */
function act(fn, after = null) {
  const w = win;
  if (!w) return;
  w.queue = (w.queue || Promise.resolve()).then(async () => {
    if (win !== w) return;
    w.busy = true;
    w.gen = (w.gen || 0) + 1;   // (a look already on its way is older than this change)
    try {
      const r = await fn();
      w.gen++;   // (and one asked while it was being made)
      if (win !== w) return;
      after?.();
      if (w.box.contains(document.activeElement)) document.activeElement.blur?.();   // (done: what it changed shows at once)
      if (r?.status) { w.s = r.status; paint(); } else await refresh(true);
      if (r?.ended?.length) app.toast?.(`${r.ended.join(', ')}: its post elsewhere ended`, '', 4200);
    } catch (err) { if (!err.quiet) app.toast?.(err.message, 'bad', 3600); }
    finally { w.busy = false; }
  });
  return w.queue;
}
/** A keep of one layer for agents (ids or 'all') of building b: { layer, mode, hours, f (a floor's) }. */
const layerBody = (b, agents, layer, mode, hrs, f = -1) => ({ b, agents, layer, mode, ...(mode === 'hours' ? hoursBody(hrs) : {}), ...(layer === 'floor' ? { f } : {}) });
/** Which hours an hours chooser's control el changes: a card's layer being edited, or all's (building, floor). */
function hrsFor(el) {
  if (el.closest?.('.hb-edit')) return win?.edit?.hrs || null;
  const bulk = el.closest?.('.hb-bulk');
  return bulk ? form[bulk.dataset.layer].hrs : null;
}
/** A layer row k (as the window shows it) back as a keep of agent id: its building, floor and times as they were. */
const layerBack = (id, layer, k) => layerBody(k.b, [id], layer, k.mode, { start: k.start, end: (k.end ?? 17) % 24, days: k.days }, k.f ?? -1);
/** The hours a layer's editor starts with: its own, else those chosen for all. */
const hrsOf = (k, fallback) => (k && k.mode === 'hours' ? { start: k.start, end: k.end % 24, days: k.days } : { ...fallback });
/** After letting agents out into the open world: a note with ↶ Undo, keeping each again as it was (both layers: their
 *  buildings, floor and times). */
function undoable(rows) {
  const b = win?.b, list = rows.filter(r => r.keep || r.floorKeep);
  if (!list.length || !app.toast) return;
  const names = list.length === 1 ? list[0].name : `${list.length} agents`;
  const again = async () => {
    for (const r of list) {
      if (r.keep) await post('/api/home-base/keep', layerBack(r.id, 'building', r.keep));
      if (r.floorKeep) await post('/api/home-base/keep', layerBack(r.id, 'floor', r.floorKeep));
    }
    app.toast(`${names} kept again, as before`, 'good', 2600);
  };
  app.toast(`🌍 ${names} may go anywhere now`, '', 6000, '', '', { label: '↶ Undo', run: async () => {
    // (its window open: done in the window's turn, like a change made in it — a look on its way meanwhile is not shown)
    if (win?.b === b) return act(async () => { await again(); return null; });
    try { await again(); } catch (e) { app.toast(e.message, 'bad', 3600); }
  } });
}
const editOps = async ops => { const x = await post('/api/edit', { ops, who: 'web' }); if (x && x.ok === false) throw new Error(x.error); return x; };

// ---- the window's own size and the line between the building and the agents (2026-12-01, the product owner: "the UI
// window is a little bit too small ... I can see up to four agents listed at once ... Can that window be resizable? ...
// the building tab ... can that part be resizable as well, so that users can see more agents on screen ... on mobile ...
// keep it as is"): a desk screen only, remembered on this device
const LAYOUT_KEY = 'mvw.buildingManager.layout', SPLIT = [22, 70];
const desk = () => !matchMedia('(max-width: 760px)').matches;
function layoutSaved() {
  try { const v = JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}'); return { split: Number.isFinite(v.split) ? Math.min(SPLIT[1], Math.max(SPLIT[0], v.split)) : 40, how: !!v.how, size: v.size && v.size.w > 0 && v.size.h > 0 ? v.size : null }; }
  catch { return { split: 40, how: false, size: null }; }
}
function layoutSave() { if (!win) return; try { localStorage.setItem(LAYOUT_KEY, JSON.stringify({ split: win.split, how: win.howOpen, size: win.size })); } catch { /* (private mode) */ } }
/** The window at the size chosen (a desk screen; kept inside the screen), else as the page lays it out. */
function applySize() {
  const box = win?.box;
  if (!box) return;
  if (!desk() || !win.size) { box.style.width = ''; box.style.height = ''; return; }
  box.style.width = `${Math.round(Math.min(win.size.w, innerWidth - 12))}px`;
  box.style.height = `${Math.round(Math.min(win.size.h, innerHeight - 70))}px`;
}
function setSplit(v) {
  win.split = Math.round(Math.min(SPLIT[1], Math.max(SPLIT[0], v)) * 10) / 10;
  win.box.querySelector('.hb-grid')?.style.setProperty('--hb-left', `${win.split}%`);
}
function onSizeDown(e) {
  if (!win || !desk() || (e.button ?? 0) > 0) return;
  const grip = e.target.closest?.('.hb-grip'), split = e.target.closest?.('.hb-split');
  if (!grip && !split) return;
  e.preventDefault();
  const r = win.box.getBoundingClientRect(), g = win.box.querySelector('.hb-grid')?.getBoundingClientRect();
  win.sizing = { id: e.pointerId, kind: grip ? 'size' : 'split', x: e.clientX, y: e.clientY, w: r.width, h: r.height, g };
  try { win.box.setPointerCapture(e.pointerId); } catch { /* (gone) */ }
  win.box.classList.add(grip ? 'sizing' : 'splitting');
}
function onSizeMove(e) {
  const d = win?.sizing;
  if (!d || e.pointerId !== d.id) return;
  if (d.kind === 'size') {   // (centred across the screen: the corner follows the pointer when it grows on both sides)
    win.size = { w: Math.max(780, d.w + 2 * (e.clientX - d.x)), h: Math.max(520, d.h + (e.clientY - d.y)) };
    applySize();
  } else if (d.g) setSplit(((e.clientX - d.g.left) / d.g.width) * 100);
}
function onSizeUp(e) {
  const d = win?.sizing;
  if (!d || e.pointerId !== d.id) return;
  win.sizing = null;
  win.box.classList.remove('sizing', 'splitting');
  layoutSave();
}

export function openHomeBase(b) {
  closeHomeBase();
  const el = document.body.appendChild(h('<div class="modal-back lib-back hb-back"><div class="panel hbwin" role="dialog" aria-modal="true" aria-label="Building Manager"></div></div>'));
  const box = el.querySelector('.hbwin'), saved = layoutSaved();
  win = { b, el, box, s: null, err: null, busy: false, timer: null, tab: 'agents', sel: null, filter: 'all', rentDraft: null, bren: false, html: '', usedAt: 0, later: 0, soon: 0, arm: null,
    edit: null, split: saved.split, howOpen: saved.how, size: saved.size };
  applySize();
  // (its parts sized by hand on a desk screen: the window's corner, the line between the building and the agents)
  box.addEventListener('pointerdown', onSizeDown);
  box.addEventListener('pointermove', onSizeMove);
  box.addEventListener('pointerup', onSizeUp);
  box.addEventListener('pointercancel', onSizeUp);
  box.addEventListener('toggle', e => { if (e.target.matches?.('.hb-how')) { win.howOpen = e.target.open; layoutSave(); } }, true);
  box.addEventListener('keydown', e => {
    if (!e.target.matches?.('.hb-split') || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault(); setSplit(win.split + (e.key === 'ArrowLeft' ? -3 : 3)); layoutSave();
  });
  for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'focusin']) box.addEventListener(ev, () => { if (win) win.usedAt = performance.now(); }, { passive: true });
  box.addEventListener('pointerenter', () => { if (win) { win.inside = true; win.usedAt = performance.now(); } });
  box.addEventListener('pointerleave', () => { if (win) { win.inside = false; paintSoon(); } });
  paint();
  refresh();
  win.timer = setInterval(() => { if (!document.hidden) refresh(); }, LIVE_MS);
  el.addEventListener('pointerdown', e => { if (e.target === el) closeHomeBase(); });
  box.addEventListener('input', e => { if (e.target.dataset.in === 'rent') win.rentDraft = e.target.value; });   // (kept over the window's refreshes until saved)
  box.addEventListener('keydown', e => {
    const k = e.target.dataset.in;
    if (k !== 'bname') return;
    if (e.key === 'Enter') { e.preventDefault(); box.querySelector(`[data-a="${k}-save"]`)?.click(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); win.bren = false; paint(); }
  });
  box.addEventListener('change', e => {
    const t = e.target, s0 = win.s;
    if (t.dataset.in === 'bfloor') { form.f.f = t.value === 'off' ? -1 : Number(t.value); paint(); return; }
    if (t.dataset.in === 'lfloor') {   // (a card's 📌 Floor: Off, or a floor of this building — at once)
      const r = s0?.agents.find(x => x.id === Number(t.dataset.id)), v = t.value;
      if (!r || v === 'x') return;
      if (v === 'off') { act(() => post('/api/home-base/release', { b: win.b, agents: [r.id], layer: 'floor' })); return; }
      const f = Number(v), k = r.floorKeep, mode = k ? k.mode : form.f.mode, hrs = hrsOf(k, form.f.hrs);
      act(async () => { const x = await post('/api/home-base/keep', layerBody(win.b, [r.id], 'floor', mode, hrs, f)); app.toast?.(`${r.name} kept on ${floorLabel(s0, f)} (${mode === 'hours' ? spanText(hrs) : '24/7'})`, '', 2600); return x; });
      return;
    }
    if (t.dataset.in === 'rent') { win.rentDraft = t.value; return; }
    const hrs = hrsFor(t);
    if (hrs && hoursInput(hrs, t)) paint();
  });
  // (drag an agent onto a floor: it is chosen, and that floor's choices show)
  box.addEventListener('dragstart', e => { const c = e.target.closest?.('[data-id][draggable="true"]'); if (c) { e.dataTransfer.setData('text/plain', c.dataset.id); e.dataTransfer.effectAllowed = 'move'; } });
  box.addEventListener('dragover', e => { const F = e.target.closest?.('.hb-floor'); if (F) { e.preventDefault(); F.classList.add('drop'); } });
  box.addEventListener('dragleave', e => { e.target.closest?.('.hb-floor')?.classList.remove('drop'); });
  box.addEventListener('drop', e => {
    const F = e.target.closest?.('.hb-floor'); if (!F) return;
    e.preventDefault();
    const id = Number(e.dataTransfer.getData('text/plain'));
    if (id) { win.sel = id; paint(); box.querySelector(`.hb-floor[data-f="${F.dataset.f}"]`)?.scrollIntoView({ block: 'nearest' }); }
  });
  box.addEventListener('click', e => {
    const pp = e.target.closest('[data-pp]'), hrs = pp && hrsFor(pp);
    if (hrs && hoursInput(hrs, pp)) { paint(); return; }   // (an hours chooser's day and shift buttons: a card's, or all's)
    const t = e.target.closest('[data-a]'), a = t?.dataset.a; if (!a) return;
    const id = Number(t.dataset.id), f = Number(t.dataset.f), s = win.s;
    if (a === 'close') return closeHomeBase();
    if (a === 'tab') { win.tab = t.dataset.v; win.sel = null; paint(); return; }
    if (a === 'filter') { win.filter = t.dataset.v; paint(); return; }
    if (a === 'sel') { win.sel = win.sel === id ? null : id; paint(); return; }
    if (a === 'unsel') { win.sel = null; paint(); return; }
    if (a === 'bmode') { form[t.dataset.layer].mode = t.dataset.v; paint(); return; }
    if (a === 'bname') { win.bren = true; paint(); return; }
    if (a === 'bname-x') { win.bren = false; paint(); return; }
    if (a === 'bname-save') {
      const name = String(box.querySelector('[data-in="bname"]')?.value || '').trim();
      if (!name || name === s.name) { win.bren = false; paint(); return; }
      return act(async () => { await editOps([{ op: 'bld.set', b: win.b, name }]); app.toast?.(`Renamed it “${name}”`, '', 2400); }, () => { win.bren = false; });
    }
    if (a === 'fset') { const b = win.b; closeHomeBase(); app.floorSettings?.open(b, f, { back: () => openHomeBase(b) }); return; }
    if (a === 'ftop') return act(async () => { await editOps([{ op: 'bld.floorAdd', b: win.b, at: s.floors.length }]); app.toast?.('Added a floor on top', '', 2400); });
    // a card's layer: 🏢 Building Off · 24/7 · Schedule, 📌 Floor 24/7 · Schedule; its hours changed (✎), saved, let be
    if (a === 'lay' || a === 'ledit') {
      const r0 = s?.agents.find(x => x.id === id), layer = t.dataset.layer, v = a === 'ledit' ? 'hours' : t.dataset.v;
      if (!r0) return;
      const k = layer === 'building' ? r0.keep : r0.floorKeep;
      if (v === 'off') { win.edit = null; return act(() => post('/api/home-base/release', { b: win.b, agents: [id], layer })); }
      if (v === 'hours') { win.edit = { id, layer, hrs: hrsOf(k, form[layer === 'building' ? 'b' : 'f'].hrs) }; paint(); return; }
      win.edit = null;
      if (layer === 'floor' && !k) return;   // (a floor is chosen first: its select)
      return act(() => post('/api/home-base/keep', layer === 'building' && !(k && !k.here) ? layerBody(win.b, [id], 'building', 'always') : layerBack(id, layer, { ...k, mode: 'always' })));
    }
    if (a === 'ledit-x') { win.edit = null; paint(); return; }
    if (a === 'ledit-save' && win.edit) {
      const E = win.edit, r0 = s?.agents.find(x => x.id === E.id), k = E.layer === 'building' ? r0?.keep : r0?.floorKeep;
      if (!r0 || !hoursOk(E.hrs)) { app.toast?.('Choose hours of 1 to 16 and at least one day', 'bad'); return; }
      if (E.layer === 'floor' && !k) { app.toast?.('Choose its floor first', 'bad'); return; }
      win.edit = null;
      const body = k ? layerBody(k.b, [E.id], E.layer, 'hours', E.hrs, k.f ?? -1) : layerBody(win.b, [E.id], 'building', 'hours', E.hrs);
      return act(() => post('/api/home-base/keep', body));
    }
    // all at once
    if (a === 'keep-all-b') { if (form.b.mode === 'hours' && !hoursOk(form.b.hrs)) { app.toast?.('Choose hours of 1 to 16 and at least one day', 'bad'); return; } return act(() => post('/api/home-base/keep', layerBody(win.b, 'all', 'building', form.b.mode, form.b.hrs))); }
    if (a === 'keep-all-f') {
      if (form.f.f < 0) { app.toast?.('Choose the floor first', 'bad'); return; }
      if (form.f.mode === 'hours' && !hoursOk(form.f.hrs)) { app.toast?.('Choose hours of 1 to 16 and at least one day', 'bad'); return; }
      return act(() => post('/api/home-base/keep', layerBody(win.b, 'all', 'floor', form.f.mode, form.f.hrs, form.f.f)));
    }
    if (a === 'release') { const r0 = s?.agents.find(x => x.id === id); return act(() => post('/api/home-base/release', { b: win.b, agents: [id] }), () => undoable(r0 ? [r0] : [])); }
    if (a === 'release-all') {
      const kept = (s?.agents || []).filter(x => x.here && x.body);   // (either layer here)
      if (!kept.length) return;
      // (every agent at once: a second tap, the button saying what it does — then ↶ in its note brings them back)
      if (!armed(a)) {
        win.arm = { a, at: performance.now() };
        paint();   // (the button says so: drawn with the window, so a fresh drawing keeps it)
        const w = win;
        setTimeout(() => { if (win === w && w.arm?.a === a && !armed(a)) { w.arm = null; paint(); } }, ARM_MS + 50);
        return;
      }
      win.arm = null;
      return act(() => post('/api/home-base/release', { b: win.b, agents: 'all' }), () => undoable(kept));
    }
    const r = s?.agents.find(x => x.id === win.sel);
    if (a === 'keep-floor' && r) {   // (an agent chosen, then a floor: Keep on Floor there — its own floor times, else those chosen for all)
      const k = r.floorKeep, mode = k ? k.mode : form.f.mode, hrs = hrsOf(k, form.f.hrs);
      return act(async () => { const x = await post('/api/home-base/keep', layerBody(win.b, [r.id], 'floor', mode, hrs, f)); app.toast?.(`${r.name} kept on ${floorLabel(s, f)} (${mode === 'hours' ? spanText(hrs) : '24/7'})`, '', 2600); return x; });
    }
    if (a === 'desk' && r) return act(async () => { await post('/api/agent-posts/work', { agent: r.id, b: win.b, f, item: Number(t.dataset.item) }); app.toast?.(`${r.name} works on ${floorLabel(s, f)} now`, '', 2800); });
    if (a === 'flat' && r) {
      const F = s.flats.find(x => x.f === f && x.u === Number(t.dataset.u));
      if (!F) return;
      return act(async () => { await editOps([{ op: 'flat.set', b: win.b, f, u: F.u, tenants: [...F.tenants, { kind: 'person', id: r.i }] }]); app.toast?.(`${r.name} moved into ${F.name}`, '', 2800); });
    }
    if (a === 'rent') {
      const v = Number(box.querySelector('[data-in="rent"]')?.value);
      if (!Number.isInteger(v) || v < 0) { app.toast?.('Rent is a whole number of VC a month (0 is free)', 'bad'); return; }
      return act(async () => { const x = await post('/api/home-base/settings', { b: win.b, rent: v }); app.toast?.(v ? `Rent here: ${vc(v)} a month` : 'Rent here: free', '', 2600); return x; }, () => { win.rentDraft = null; });
    }
  });
  addEventListener('keydown', onKey);
}
function onKey(e) { if (e.key === 'Escape' && win && !win.bren) { e.stopPropagation(); if (win.sel) { win.sel = null; paint(); } else closeHomeBase(); } }
export function closeHomeBase() {
  if (!win) return;
  clearInterval(win.timer); clearTimeout(win.later); clearTimeout(win.soon);
  win.el.remove();
  win = null;
  removeEventListener('keydown', onKey);
}

// ----------------------------------------------------------------------------------------------- needs over name tags
async function loadNeeds() {
  if (!auth.account || document.hidden) { if (!auth.account) app.needIcons = new Map(); return; }
  try { app.needIcons = new Map(((await getJSON('/api/home-base/needs')).list || []).map(x => [x.i, x.n])); }
  catch { /* keep the last */ }
}

export function init(a) {
  app = a;
  app.needIcons = new Map();
  app.homeBase = { open: openHomeBase, close: closeHomeBase };
  bus.on('focus', () => { paintBtn(); if (S.focus.b >= 0) loadMine(); });
  bus.on('mode', () => paintBtn());
  addEventListener('resize', () => { if (win) applySize(); });   // (a window sized by hand stays inside the screen)
  bus.on('auth', () => { loadMine(true); loadNeeds(); });
  // (a busy city sends changes many times a second: the window looks again at most every WORLD_MS)
  bus.on('world', () => { st.mineAt = 0; if (S.focus.b >= 0) loadMine(); if (win && !win.busy && !win.soon) { const w = win; w.soon = setTimeout(() => { w.soon = 0; if (win === w) refresh(); }, WORLD_MS); } });
  loadMine(true);
  loadNeeds();
  setInterval(loadNeeds, NEEDS_MS);
}
