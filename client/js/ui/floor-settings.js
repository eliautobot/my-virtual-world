// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Floor Settings (2026-11-30, the product owner: "we need all 3 'edit' locations ... to contain the same settings and
// controls ... or maybe we should unify them into 1 ... it's a bit of a mess right now"): one panel for one floor, the
// same wherever it is opened — the ⚙ on the floor control, the Furnish panel's floor bar, the building editor's floors,
// Home Base's floors, the building card and a flat's window. Its tabs:
//   - Name & theme: the floor's own name, its Floor Theme (the Floor Themes window), what a shop floor sells;
//   - Flats: the Apartment Unit Configurator ("say I want 6 flats, and see like a colored layout of the floor plan ...
//     preview ... before applying ... # of flats self adjust based on the available space and minimum flat unit size";
//     "hallways to have size settings so that there's a minimum size ... changing the hallway size can also affect the
//     layout"; "at least 3 distinct floor layout options ... configurations that can maximize space"): a layout (each
//     that fits drawn small, the one with the most flats marked), how many flats and how wide the hallway is — kept to
//     what fits (shared/flat-plan.js
//     planFlats, the plan the server builds: server/world/edit.js lvl.flats), drawn as a plan here and in colour on the
//     floor itself (render/flat-preview.js: "the preview drawn in the actual floor that's activated/in view"), with who
//     keeps their flat and who moves out before anything changes; then the flats there now, who lives in each, moving
//     one of one's own agents into a chosen flat, and each flat's own window (its deal, lock and visitors);
//   - Layout: the floor laid out anew, back to its generated layout, cleared, kept in one's layouts or one of them laid
//     out here; furnishing by hand is the Furnish panel's;
//   - Floor: a floor added above or below this one (the floors above move up), this one taken out.
// The panel stands at the side (a sheet at the bottom of a phone) and the camera keeps the floor in the part of the
// screen it leaves, so the floor and its preview stay in view. Every change is one edit and one undo, refused with its
// reason where the server would refuse it.
import { S, bus, bld, levelOf } from '../core/state.js';
import { post } from '../core/net.js';
import { h, esc } from '../core/util.js';
import { mayOn, whyNot } from '../core/rights.js';
import { inset } from './docks.js';
import { floorsName, levelMode, floorUse, USE_NAME, artOnOuterWall } from '/shared/edit.js';
import { floorAt } from '/shared/constants.js';
import { themeOf, themeWhy, FLOOR_THEMES, MAX_FLOOR_NAME } from '/shared/floor-themes.js';
import { isArtFrame } from '/shared/signs.js';
import { planFlats, flatsNow, flatsWhy, FLAT_MIN_W, FLAT_MIN_D, FLAT_LAYOUTS } from '/shared/flat-plan.js';
import { CATALOG } from '/shared/catalog.js';
import { planOffice, officeWhy, officeDefaults, officeNow, sameOffice, editOffice, addable, OFFICE_LAYOUTS, LAYOUT_ORDER, OFFICE_ZONES, ZONE_ORDER, SIZES, WORK_STYLES, OFFICE_SIZES, MEETING_MIN, CUSTOM } from '/shared/office-plan.js';
import { editLayer, editBar, cellAttrs, svgPoint, toFrame, unitsPerPx, dropAt, stepOf, selOf, segLists, kindName } from './office-editor.js';
import { storeDefault } from '/shared/dress.js';
import { STORE_KINDS } from '/shared/store-goods.js';
import { FlatPreview, FLAT_COLORS, HALL_COLOR, CORE_COLOR, hallLabel } from '../render/flat-preview.js';
import { openThemes } from './floor-themes.js';
import { saveLayout, openLibrary } from './floor-library.js';
import { openFlat, flatRecord } from './flats.js';
import { floorsCap } from './editors.js';

// (the floor plan's tab keeps its first key, 'flats': its Office or Homes configurator, win.kind)
const TABS = [['general', '🏷️', 'Name & theme'], ['flats', '📐', 'Floor plan'], ['layout', '🛋️', 'Furniture'], ['floor', '🏢', 'Floor']];
const KIND = { studio: 'Studio', one: 'One-bedroom', two: 'Two-bedroom' };
const KIND_SHORT = { studio: 'Studio', one: '1 bed', two: '2 bed' };
const KIND_N = { studio: ['studio', 'studios'], one: ['one-bedroom', 'one-bedrooms'], two: ['two-bedroom', 'two-bedrooms'] };
const RANK = { studio: 0, one: 1, two: 2 };
const MODE = { auto: ['Auto', 'Laid out for you: it rearranges itself when the building is resized'], custom: ['Custom', 'Changed by hand: kept when the building is resized'], empty: ['Empty', 'Cleared: it stays empty when the building is resized'] };
const ARM_MS = 3500;
let app = null, preview = null, win = null;

const phone = () => window.matchMedia('(max-width: 760px)').matches;
const cap1 = s => s.replace(/^./, c => c.toUpperCase());
const m1 = v => `${(Math.round(v * 10) / 10).toFixed(1)} m`;
const an = s => (/^[aeiou]/i.test(s) ? 'an' : 'a');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
function floorLabel(B, f) {
  const L = levelOf(B.idx, f), nm = String(L?.name || '').trim();
  return `${f === 0 ? 'Street floor' : `Floor ${f + 1}`}${nm ? ` · ${nm}` : ''}`;
}
/** What floor f of B is: its theme, flats, a venue, an office floor… */
function floorKind(B, f, L) {
  const th = themeOf(L?.theme);
  if (f > 0 && L?.units?.length) return `🛏️ ${plural(L.units.length, 'flat')}`;   // (a Residential floor too: its flats say more)
  if (B.officeCfg?.[f]?.layout && L?.theme === 'office') return `💼 ${layoutName(B.officeCfg[f])}`;   // (planned in the Office Configurator)
  if (th) return `${th.icon} ${th.name}`;
  return cap1(USE_NAME[floorUse(B, f, L)] || 'floor');
}
/** The floors sharing floor f's layout (one change lays them all out when asked to). */
const sharing = (B, f) => B.lv.filter(x => x === B.lv[f]).length;
/** Each flat's seed ("side:k") as the server follows residents by it (server/world/edit.js followFlats). */
function seedsOf(L) {
  const units = L?.units || [], sideOf = U => (U.z0 + U.z1 > 0 ? 0 : 1);
  return units.map((U, i) => U.s || `${sideOf(U)}:${units.slice(0, i).filter(x => sideOf(x) === sideOf(U)).length}`);
}
/** Who lives on floor f of b, flat by flat: Map u → [person index]. */
function residents(b, f) {
  const out = new Map();
  S.people.forEach((p, i) => { if (p && !p.x && p.hb === b && p.hf === f && p.hu >= 0) { if (!out.has(p.hu)) out.set(p.hu, []); out.get(p.hu).push(i); } });
  return out;
}
const personName = i => `${S.people[i]?.n || 'A resident'}`;
/** The beds of flat U on layout L: its pieces' sleeping places (a double bed sleeps two), as the server counts them. */
function bedsIn(L, U) {
  let n = 0;
  for (const it of L?.items || []) if (it.x >= U.x0 && it.x <= U.x1 && it.z >= U.z0 && it.z <= U.z1) n += (CATALOG[it.t]?.slots || []).filter(sl => sl.use === 'sleep').length;
  return n;
}

// ------------------------------------------------------------------------------------------------ edits
async function edit(ops) {
  try {
    const r = await post('/api/edit', { ops, who: 'web' });
    if (r && r.ok === false) throw new Error(r.error || 'That change did not work');
    if (win) win.err = '';
    return r;
  } catch (err) {
    const msg = String(err.message || err).replace(/^floors_unpaid: /, '');
    if (win) { win.err = msg; paintErr(); }
    if (!err.quiet) app.toast(msg, 'bad', 3600);
    return null;
  }
}
/** Resolves once the world's patches make pred() true (an edit's answer can come before its patch), or after ms. */
function until(pred, ms = 4000) {
  if (pred()) return Promise.resolve(true);
  return new Promise(res => {
    const off = bus.on('world', () => { if (pred()) { off(); clearTimeout(t); res(true); } });
    const t = setTimeout(() => { off(); res(false); }, ms);
  });
}
/** A button that asks for a second tap before something is lost (its text says what); true on the second tap. */
function armed(btn, text) {
  const now = performance.now(), k = `${btn.dataset.a}:${btn.dataset.v || ''}:${btn.dataset.u || ''}`;
  if (win.arm?.k === k && now - win.arm.at < ARM_MS) { win.arm = null; return true; }
  win.arm = { k, at: now };
  btn.dataset.label ||= btn.innerHTML;
  btn.textContent = text; btn.classList.add('danger');
  setTimeout(() => { if (btn.isConnected && win?.arm?.at === now) { win.arm = null; btn.innerHTML = btn.dataset.label; btn.classList.remove('danger'); } }, ARM_MS);
  return false;
}

// ------------------------------------------------------------------------------------------------ the window
/** Opens Floor Settings for floor f of building b (opts: { tab, back: a function going back where it was opened }). */
export function openFloorSettings(b, f, opts = {}) {
  const B = bld(b);
  if (!B || B.gone) return;
  if (B.type === 'park') { app.toast('A park has no floors to set', 'bad'); return; }
  if (!mayOn(B, 'furnish')) { app.toast(whyNot(B, 'furnish') || 'Only its owner can change this building', 'bad', 3200); return; }
  f = Math.max(0, Math.min(B.floors - 1, Number(f) | 0));
  closeFloorSettings();
  const el = (document.getElementById('ui') || document.body).appendChild(h(`<div class="panel fs-win" role="dialog" aria-label="Floor settings"></div>`));
  const L = levelOf(b, f);
  const tab = opts.tab === 'office' ? 'flats' : TABS.some(t => t[0] === opts.tab) ? opts.tab : (f > 0 ? 'flats' : 'general');
  win = { b, f, el, tab, kind: opts.tab === 'office' ? 'office' : opts.tab === 'flats' ? 'homes' : kindOf(bld(b), f, L), back: opts.back || null,
    cfg: null, ocfg: null, show: true, min: false, err: '', arm: null, scopeAll: false, dirty: false, drag: false, soon: 0, nameDraft: null,
    osel: null, ohist: [], ocustom: null, pd: null };
  el.addEventListener('click', onClick);
  el.addEventListener('input', onInput);
  el.addEventListener('change', onChange);
  el.addEventListener('keydown', onKeyIn);
  el.addEventListener('pointerdown', e => { if (e.target.type === 'range') win.drag = true; });
  el.addEventListener('pointerdown', onPlanDown);
  el.addEventListener('pointermove', onPlanMove);
  el.addEventListener('pointerup', onPlanUp);
  el.addEventListener('pointercancel', onPlanCancel);
  el.addEventListener('focusout', () => { setTimeout(() => { if (win?.dirty && !win.el.contains(document.activeElement)) soon(); }, 0); });
  addEventListener('pointerup', onUp);
  document.addEventListener('keydown', onKey, true);
  paint();
  goToFloor(true);
}
export function closeFloorSettings() {
  if (!win) return;
  clearTimeout(win.soon);
  win.el.remove();
  removeEventListener('pointerup', onUp);
  document.removeEventListener('keydown', onKey, true);
  win = null;
  preview?.clear();
  if (app.cam) { app.cam.lensYGoal = 0; app.cam.lensGoal = phone() ? 0 : Math.round((inset.r - inset.l) / 2); }   // (as the docks keep it: ui/docks.js)
}
function onUp() { if (win?.drag) { win.drag = false; if (win.dirty) soon(); } }
function onKey(e) {
  if (!win || e.key !== 'Escape' || document.querySelector('.modal-back')) return;   // (a window over it closes first)
  e.stopPropagation(); e.preventDefault();
  if (win.el.contains(document.activeElement) && document.activeElement.matches('input[type=text], select')) { document.activeElement.blur(); return; }
  if (win.osel && win.kind === 'office' && win.tab === 'flats') { win.osel = null; refreshOffice(); return; }   // (the room chosen on the plan first)
  closeFloorSettings();
}
function onKeyIn(e) {
  if (e.target.dataset.in === 'name' && e.key === 'Enter') { e.preventDefault(); win.el.querySelector('[data-a="name-save"]')?.click(); }
  // a room on the office plan, from the keyboard: chosen, its bar's first control in reach
  if (e.target.dataset?.c && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault(); win.osel = { seg: e.target.dataset.seg, i: Number(e.target.dataset.i) }; refreshOffice();
    win.el.querySelector('.fs-oedit select, .fs-oedit button')?.focus();
  }
}
/** Looks inside the floor (when another is in view) and keeps it in the part of the screen the panel leaves. */
function goToFloor(fly = false) {
  if (!win) return;
  const B = bld(win.b);
  if (!B) return;
  if (S.focus.b !== win.b || S.focus.f !== win.f) { app.lookInside(win.b, win.f); fly = true; }
  frameLens();
  if (!fly || !app.cam || S.focus.b !== win.b) return;
  // the whole floor in the room the panel (and the docks) leave, by the lens' own angle of view, looking down enough to
  // read the plan: a phone's tall narrow screen with the sheet under it needs the camera further back than a desktop's
  const ph = phone(), cover = ph ? 0 : Math.max(inset.r, win.el.offsetWidth + 20), visW = Math.max(240, innerWidth - inset.l - cover);
  const visH = Math.max(160, innerHeight - (ph ? (win.min ? 60 : win.el.offsetHeight) : 0) - 60);
  const cam = app.stage?.camera, tan = Math.tan(((cam?.fov || 50) * Math.PI) / 360), aspect = innerWidth / Math.max(1, innerHeight);
  const fit = Math.min(aspect * (visW / innerWidth), visH / innerHeight), size = Math.max(B.w, B.d) * 1.2;
  app.cam.flyTo(B.x, floorAt(B, win.f), B.z, Math.max(16, Math.min(180, size / (2 * tan * fit))), null, Math.max(app.cam.goalPitch, win.tab === 'flats' ? 1.05 : 0.82));
}
/** The camera's lens shift: the floor in the middle of what the panel (and the docks) leave visible. */
function frameLens() {
  if (!win || !app.cam) return;
  if (phone()) { app.cam.lensGoal = 0; app.cam.lensYGoal = Math.round((win.min ? win.el.querySelector('.fs-head')?.offsetHeight || 50 : win.el.offsetHeight) / 2); return; }
  const cover = Math.max(inset.r, win.el.offsetWidth + 20);
  app.cam.lensGoal = Math.round((cover - inset.l) / 2); app.cam.lensYGoal = 0;
}
/** A change in the world: painted again shortly (not while a slider is held or a name is being typed). */
function soon() {
  if (!win) return;
  win.dirty = true;
  clearTimeout(win.soon);
  win.soon = setTimeout(() => {
    if (!win || win.drag) return;
    const a = document.activeElement;
    if (a && win.el.contains(a) && a.matches('input[type=text], select')) return;   // (painted when it is left: focusout)
    win.dirty = false; paint();
  }, 220);
}

// ------------------------------------------------------------------------------------------------ painting
function paint() {
  if (!win) return;
  const B = bld(win.b);
  if (!B || B.gone) { closeFloorSettings(); return; }
  if (win.f > B.floors - 1) { win.f = B.floors - 1; win.cfg = null; }
  const f = win.f, L = levelOf(win.b, f);
  const opts = Array.from({ length: B.floors }, (_, i) => B.floors - 1 - i).map(i => `<option value="${i}"${i === f ? ' selected' : ''}>${esc(floorLabel(B, i))}</option>`).join('');
  const body = win.el.querySelector('.fs-body'), top = body ? body.scrollTop : 0;
  win.el.classList.toggle('min', win.min);
  win.el.innerHTML = `<div class="fs-head">
      <span class="fs-ic" aria-hidden="true">⚙</span>
      <div class="fs-id"><b>Floor settings</b><small>${esc(B.name)} · ${esc(floorKind(B, f, L))}</small></div>
      ${win.back ? '<button type="button" class="btn small" data-a="back" title="Back to where you opened it">↶ Back</button>' : ''}
      <button type="button" class="btn small fs-minb" data-a="min" aria-label="${win.min ? 'Show the panel' : 'Make the panel smaller'}" title="${win.min ? 'Show the panel' : 'Make the panel smaller: more of the floor shows'}">${win.min ? '▴' : '▾'}</button>
      <button type="button" class="btn small" data-a="close" aria-label="Close" title="Close (Esc)">✕</button></div>
    <div class="fs-floor"><button type="button" class="btn small" data-a="fdown"${f <= 0 ? ' disabled' : ''} title="The floor below" aria-label="The floor below">▼</button>
      <label class="fs-fsel"><span class="sr">Floor</span><select data-in="floor" aria-label="Which floor">${opts}</select></label>
      <button type="button" class="btn small" data-a="fup"${f >= B.floors - 1 ? ' disabled' : ''} title="The floor above" aria-label="The floor above">▲</button></div>
    <div class="fs-tabs" role="tablist">${TABS.map(([k, ic, t]) => `<button type="button" role="tab" class="fs-tab${win.tab === k ? ' on' : ''}" data-a="tab" data-v="${k}" aria-selected="${win.tab === k}"><span aria-hidden="true">${ic}</span> ${t}</button>`).join('')}</div>
    <div class="fs-err${win.err ? '' : ' hidden'}" role="alert">${esc(win.err)}</div>
    <div class="fs-body">${win.tab === 'general' ? generalHtml(B, f, L) : win.tab === 'flats' ? planHtml(B, f, L) : win.tab === 'layout' ? layoutHtml(B, f, L) : floorHtml(B, f)}</div>`;
  const nb = win.el.querySelector('.fs-body'); if (nb) nb.scrollTop = top;
  win.sig = residentsSig();
  if (win.tab === 'flats') { if (win.kind === 'office') refreshOffice(); else refreshPlan(); } else preview?.clear();
  frameLens();
}
/** Who lives where on the floor shown, in a line: the Flats tab is painted again when it changes. */
function residentsSig() { return win ? [...residents(win.b, win.f)].map(([u, l]) => `${u}:${l.join(',')}`).join(';') : ''; }
function paintErr() {
  const e = win?.el.querySelector('.fs-err');
  if (e) { e.textContent = win.err; e.classList.toggle('hidden', !win.err); }
}
const sec = (title, html, cls = '') => `<section class="fs-sec ${cls}"><h5>${title}</h5>${html}</section>`;
const why = text => `<p class="fs-why">${esc(text)}</p>`;

// ---- Name & theme
function generalHtml(B, f, L) {
  const furnish = mayOn(B, 'furnish'), build = mayOn(B, 'build'), th = themeOf(L?.theme);
  const name = win.nameDraft ?? String(L?.named ? L.name : '');
  const n = sharing(B, f), allWhy = FLOOR_THEMES.every(t => themeWhy(B, f, L, t.id)) ? themeWhy(B, f, L) || themeWhy(B, f, L, 'residential') : null;
  let html = sec('Name', furnish ? `<div class="fs-row"><input type="text" class="input" data-in="name" maxlength="${MAX_FLOOR_NAME}" value="${esc(name)}" placeholder="IT floor, Sky Lounge, Studio 5…" aria-label="The floor's name">
      <button type="button" class="btn small primary" data-a="name-save">Save</button>${L?.named ? '<button type="button" class="btn small" data-a="name-clear" title="Take the name off">✕</button>' : ''}</div>
      <small class="dim">Shown on the floor buttons and when you point at the floor. Your agents understand it ("go to the IT floor").</small>` : why(whyNot(B, 'furnish')));
  html += sec('Floor theme', `<div class="fs-theme"><span class="fs-thic" aria-hidden="true">${th ? th.icon : '🏢'}</span><div><b>${esc(th ? th.name : cap1(USE_NAME[floorUse(B, f, L)] || 'floor'))}</b><small>${esc(th ? th.blurb : 'Laid out for this building')}</small></div></div>
    ${!build ? why(whyNot(B, 'build')) : allWhy ? why(allWhy) : `<button type="button" class="btn wide" data-a="themes" title="Lay this floor out as an arcade, a lounge, a café, flats (Residential)…">🎨 Choose a theme…</button>`}
    ${build && !allWhy && n > 1 ? scopeHtml(n) : ''}`);
  // (a floor with art frames: its shows — docs/features/art.md; planned, edited and hung from here too)
  if (L?.items?.some(it => isArtFrame(it.t))) {
    // (frames left on the building's own walls — its windows — take no art: taken down here at once, one undo)
    const outer = L.items.filter(it => artOnOuterWall(B, it)).length;
    html += sec('Art shows', `<button type="button" class="btn wide" data-a="art-shows" title="Exhibitions on this floor: plan one, edit it, hang its works">🗓 Shows on this floor…</button>
      <small class="dim">A show hangs its works in this floor's frames while it is on. Frames with nothing in them aren't shown to visitors.</small>
      ${outer && furnish ? `<p class="fs-why">${outer} frame${outer === 1 ? ' is' : 's are'} on the building's outer walls, where its windows are: no art hangs there.</p><button type="button" class="btn wide" data-a="art-outer">🧹 Take down the ${outer} frame${outer === 1 ? '' : 's'} on outer walls</button>` : ''}`);
  }
  if (L?.venue === 'shop' && furnish) {
    const cur = L.goods || '';
    html += sec('What the shop sells', `<select class="input" data-in="goods" aria-label="What this shop sells"><option value=""${cur ? '' : ' selected'}>${esc(STORE_KINDS[storeDefault(B)] || 'General store')} (its name says so)</option>${Object.entries(STORE_KINDS).map(([k, v]) => `<option value="${k}"${cur === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>
      <small class="dim">Its shelves are stocked again with it.</small>`);
  }
  return html;
}
const scopeHtml = n => `<label class="fs-check"><input type="checkbox" data-in="scope"${win.scopeAll ? ' checked' : ''}> All ${n} floors with this same layout change together</label>`;
const scopeOp = B => (win.scopeAll && sharing(B, win.f) > 1 ? { scope: 'all' } : {});

// ---- Flats: the Apartment Unit Configurator
/** Why the configurator can't lay flats out on floor f (null: it can). */
function flatsNo(B, f, L) {
  if (f === 0) return 'The street floor has the way in: flats go on the floors above it.';
  const w = flatsWhy(B);
  if (w) return `${w}.`;
  if (!L?.units?.length) { const t = themeWhy(B, f, L, 'residential'); if (t) return `${t}.`; }
  return null;
}
/** The configuration being looked at: the one chosen, else the floor's own, else what fits by itself. */
function draftOf(B, f, L) {
  return win.cfg || flatsNow(B, L, f) || {};
}
/** Whether plan p is the floor's flats as they are now (each flat where it is, by its seed). */
function sameAsNow(L, p) {
  const units = L?.units || [], seeds = seedsOf(L);
  if (units.length !== p.flats.length) return false;
  return p.flats.every(u => { const i = seeds.indexOf(u.s), U = units[i]; return U && Math.abs(U.x0 - u.x0) < 0.1 && Math.abs(U.x1 - u.x1) < 0.1 && Math.abs(U.z0 - u.z0) < 0.1 && Math.abs(U.z1 - u.z1) < 0.1; });
}
function flatsHtml(B, f, L) {
  const no = flatsNo(B, f, L), build = mayOn(B, 'build'), has = !!L?.units?.length;
  let html = '';
  if (no) html += sec('Flats on this floor', why(no));
  else if (!build) html += sec('Flats on this floor', why(`${whyNot(B, 'build')}: only the lot's holder lays its flats out.`));
  else {
    const p = planFlats(B, draftOf(B, f, L)), keys = Object.keys(FLAT_LAYOUTS).filter(k => p.options[k]);
    const most = Math.max(...keys.map(k => p.options[k].max));
    // the layouts that fit, each drawn as this floor would be with as many flats as it takes
    const lays = keys.length > 1 ? `<div class="fs-f"><span class="fs-lbl">Layout</span><div class="fs-lays" role="radiogroup" aria-label="Layout">${keys.map(k => `<button type="button" role="radio" class="fs-lay${p.layout === k ? ' on' : ''}" data-a="layout" data-v="${k}" aria-checked="${p.layout === k}" title="${esc(FLAT_LAYOUTS[k].blurb)}">
          ${planSvg(B, planFlats(B, { layout: k }), true)}<b>${esc(FLAT_LAYOUTS[k].name)}</b><small>up to ${p.options[k].max} flats</small>${p.options[k].max === most ? '<i class="fs-best">most flats</i>' : ''}</button>`).join('')}</div>
        <small class="dim">${esc(FLAT_LAYOUTS[p.layout].blurb)}.</small></div>`
      : `<p class="fs-lead"><b>${esc(FLAT_LAYOUTS[p.layout].name)}</b>: ${esc(FLAT_LAYOUTS[p.layout].blurb.replace(/^./, c => c.toLowerCase()))}. It is the only layout that fits this floor.</p>`;
    html += sec('Lay out the flats', `<p class="fs-lead">${has ? 'Choose a layout, how many flats and how wide the hallway is.' : 'This floor has no flats yet. Choose them here: applying makes it a Residential floor (what is on it now goes; ↶ undo brings it back).'} The plan shows in colour on the floor itself; nothing changes until you apply it.</p>
      ${lays}
      <div class="fs-f"><span class="fs-lbl">Flats <i class="fs-val" data-v="count">${p.count}</i><small class="dim">of ${p.max} that fit</small></span>
        <div class="fs-step"><button type="button" class="btn small" data-a="count-" aria-label="One flat fewer"${p.count <= p.min ? ' disabled' : ''}>−</button>
          <input type="range" data-in="count" min="${p.min}" max="${p.max}" step="1" value="${p.count}" aria-label="How many flats"${p.max === p.min ? ' disabled' : ''}>
          <button type="button" class="btn small" data-a="count+" aria-label="One flat more"${p.count >= p.max ? ' disabled' : ''}>＋</button></div>
        <small class="dim">A flat is ${FLAT_MIN_W} m wide at least: the most that fit follows the floor's length.</small></div>
      <div class="fs-f"><span class="fs-lbl">Hallway <i class="fs-val" data-v="hall">${m1(p.hall)}</i><small class="dim">${m1(p.hallMin)} to ${m1(p.hallMax)}</small></span>
        <div class="fs-step"><button type="button" class="btn small" data-a="hall-" aria-label="A narrower hallway"${p.hall <= p.hallMin ? ' disabled' : ''}>−</button>
          <input type="range" data-in="hall" min="${p.hallMin}" max="${p.hallMax}" step="0.1" value="${p.hall}" aria-label="How wide the hallway is"${p.hallMax <= p.hallMin ? ' disabled' : ''}>
          <button type="button" class="btn small" data-a="hall+" aria-label="A wider hallway"${p.hall >= p.hallMax ? ' disabled' : ''}>＋</button></div>
        <small class="dim">A wider hallway makes the flats shallower (${FLAT_MIN_D} m deep at least, with a bed, a bathroom and a kitchen).</small></div>
      <div class="fs-notes"></div>
      <div class="fs-plan"></div>
      <div class="fs-sum"></div>
      <div class="fs-impact"></div>
      <div class="fs-row fs-showrow"><label class="fs-check"><input type="checkbox" data-in="show"${win.show ? ' checked' : ''}> Show the plan on the floor</label>
        <button type="button" class="btn small" data-a="look" title="Look inside this floor, from above">🔍 Look at this floor</button></div>
      <div class="fs-acts"><button type="button" class="btn" data-a="flats-reset" title="Back to the floor as it is now">Undo choices</button><button type="button" class="btn primary" data-a="flats-apply"></button></div>`, 'fs-conf');
  }
  if (has) html += sec(`Flats now · ${L.units.length}`, nowListHtml(B, f, L), 'fs-now');
  return html;
}
/** The plan of p for B as a drawing: the floor from above, its entrance side at the bottom (mini: a small picture of it,
 *  no words — a layout's button). */
function planSvg(B, p, mini = false) {
  const pad = mini ? 0.6 : 1.4, x0 = -B.w / 2, z0 = -B.d / 2, fs = Math.max(0.75, Math.min(1.5, Math.min(B.w, B.d) * 0.07)), r = v => Math.round(v * 100) / 100;
  const rect = (a, cls, fill) => `<rect class="${cls}" x="${r(a.x0)}" y="${r(a.z0)}" width="${r(a.x1 - a.x0)}" height="${r(a.z1 - a.z0)}"${fill ? ` fill="${fill}"` : ''}/>`;
  const halls = p.halls.map(h => rect(h, 'fs-hall', HALL_COLOR)).join('');
  const core = p.core ? rect(p.core, 'fs-core', CORE_COLOR) : '';
  if (mini) {
    return `<svg class="fs-svg fs-mini" viewBox="${r(x0 - pad)} ${r(z0 - pad)} ${r(B.w + 2 * pad)} ${r(B.d + 2 * pad)}" aria-hidden="true">
      <rect class="fs-out" x="${r(x0)}" y="${r(z0)}" width="${r(B.w)}" height="${r(B.d)}"/>${halls}${p.flats.map((u, n) => rect(u, 'fs-uf', FLAT_COLORS[n % FLAT_COLORS.length])).join('')}${core}</svg>`;
  }
  const flats = p.flats.map((u, n) => {
    const cx = (u.x0 + u.x1) / 2, cz = (u.z0 + u.z1) / 2, w = u.x1 - u.x0, d = u.z1 - u.z0, big = Math.min(w * 0.36, d * 0.3, 2.6), small = Math.min(fs, w * 0.15, d * 0.16);
    return `<g class="fs-u">${rect(u, 'fs-uf', FLAT_COLORS[n % FLAT_COLORS.length])}<text class="fs-un" x="${r(cx)}" y="${r(cz - small * 0.4)}" font-size="${r(big)}">${n + 1}</text>
      <text class="fs-uk" x="${r(cx)}" y="${r(cz + big * 0.42 + small * 0.2)}" font-size="${r(small)}">${KIND_SHORT[u.kind]}</text>
      <text class="fs-ud" x="${r(cx)}" y="${r(cz + big * 0.42 + small * 1.25)}" font-size="${r(small * 0.82)}">${u.w.toFixed(1)}×${u.d.toFixed(1)}</text></g>`;
  }).join('');
  // the hallway's name in its largest piece, beside the elevator where that stands in it, as large as fits; along it
  const hl = hallLabel(p), words = `Hallway ${p.hall} m`, hf = Math.min(fs, hl.thick * 0.45, hl.room * 0.9 / (words.length * 0.56));
  const label = hl.horiz ? `<text class="fs-ht" x="${r(hl.x)}" y="${r(hl.z + hf * 0.35)}" font-size="${r(hf)}">${words}</text>`
    : `<text class="fs-ht" transform="translate(${r(hl.x + hf * 0.35)} ${r(hl.z)}) rotate(-90)" x="0" y="0" font-size="${r(hf)}">${words}</text>`;
  return `<svg class="fs-svg" viewBox="${r(x0 - pad)} ${r(z0 - pad)} ${r(B.w + 2 * pad)} ${r(B.d + 2 * pad + fs * 1.3)}" role="img" aria-label="${esc(`The plan: ${plural(p.count, 'flat')}, ${FLAT_LAYOUTS[p.layout].name.toLowerCase()} ${p.hall} m wide`)}">
    <rect class="fs-out" x="${r(x0)}" y="${r(z0)}" width="${r(B.w)}" height="${r(B.d)}"/>
    ${halls}${flats}${label}
    ${p.core ? `${core}<text class="fs-ct" x="${r((p.core.x0 + p.core.x1) / 2)}" y="${r((p.core.z0 + p.core.z1) / 2 + fs * 0.3)}" font-size="${r(Math.min(fs * 0.85, (p.core.x1 - p.core.x0) * 0.3))}">Lift</text>` : ''}
    <text class="fs-entr" x="0" y="${r(B.d / 2 + pad * 0.55 + fs * 0.9)}" font-size="${r(fs * 0.9)}">Entrance side · ${r(B.w).toFixed(1)} × ${r(B.d).toFixed(1)} m</text></svg>`;
}
/** What the draft does to the floor's flats and the people in them. */
function impactOf(B, f, L, p) {
  const units = L?.units || [], seeds = seedsOf(L), keep = new Set(p.flats.map(u => u.s)), who = residents(B.idx, f);
  const out = { stay: [], leave: [], gone: [], deals: [], tight: [], vc: [] };
  units.forEach((U, u) => {
    const stays = keep.has(seeds[u]), ppl = who.get(u) || [], next = stays ? p.flats.find(x => x.s === seeds[u]) : null;
    (stays ? out.stay : out.leave).push(...ppl);
    if (next && ppl.length > 1 && RANK[next.kind] < RANK[U.kind]) out.tight.push(u);   // (smaller: maybe not a bed for everyone)
    if (flatRecord(B.idx, f, u)?.vc) out.vc.push(u);
    if (!stays) { out.gone.push(u); const rec = flatRecord(B.idx, f, u); if (rec?.deal && rec.deal !== 'own') out.deals.push(u); }
  });
  return out;
}
/** The draft's plan, its drawing, notes, what it changes and the Apply button — painted again as the choices change. */
function refreshPlan() {
  if (!win || win.tab !== 'flats' || win.kind === 'office') return;
  const B = bld(win.b), f = win.f, L = levelOf(win.b, f), box = win.el.querySelector('.fs-conf');
  if (!B || !box) { preview?.clear(); return; }
  const p = planFlats(B, draftOf(B, f, L));
  if (!p.ok) { preview?.clear(); return; }
  const set = (sel, v) => { const x = box.querySelector(sel); if (x && x.innerHTML !== v) x.innerHTML = v; };
  set('[data-v="count"]', String(p.count)); set('[data-v="hall"]', m1(p.hall));
  for (const [k, v, lo, hi] of [['count', p.count, p.min, p.max], ['hall', p.hall, p.hallMin, p.hallMax]]) {
    const inp = box.querySelector(`input[data-in="${k}"]`); if (inp && !win.drag && Number(inp.value) !== v) inp.value = v;
    const dn = box.querySelector(`[data-a="${k}-"]`), up = box.querySelector(`[data-a="${k}+"]`);
    if (dn) dn.disabled = v <= lo; if (up) up.disabled = v >= hi;
  }
  const has = !!L?.units?.length;
  set('.fs-notes', (win.cfg ? win.notes || [] : []).map(n => `<p class="fs-note">⚠ ${esc(n)}</p>`).join(''));
  set('.fs-plan', planSvg(B, p));
  const kinds = ['two', 'one', 'studio'].map(k => [k, p.flats.filter(u => u.kind === k).length]).filter(([, n]) => n);
  const span = vs => { const lo = Math.min(...vs), hi = Math.max(...vs); return hi - lo < 0.05 ? lo.toFixed(1) : `${lo.toFixed(1)}–${hi.toFixed(1)}`; };
  set('.fs-sum', `<b>${plural(p.count, 'flat')}</b>: ${kinds.map(([k, n]) => `${n} ${KIND_N[k][n === 1 ? 0 : 1]}`).join(', ')} · ${span(p.flats.map(u => u.w))} m wide, ${span(p.flats.map(u => u.d))} m deep · ${FLAT_LAYOUTS[p.layout].name.toLowerCase()}, ${p.hall} m wide`);
  const same = has && sameAsNow(L, p), im = impactOf(B, f, L, p);
  let imp = '';
  if (same) imp = '<p class="fs-ok">✓ This is the floor\'s layout now.</p>';
  else if (!has) imp = `<p class="fs-warn">⚠ ${esc(cap1(floorsName(B, [f])))} becomes a Residential floor: what stands on it now goes (↶ undo brings it back).</p>`;
  else {
    const names = list => list.slice(0, 6).map(i => `<span class="chip">${S.people[i]?.v ? '🤖 ' : ''}${esc(personName(i))}</span>`).join('') + (list.length > 6 ? `<span class="dim">and ${list.length - 6} more</span>` : '');
    imp += im.stay.length ? `<p class="fs-ok">✓ ${plural(im.stay.length, 'resident')} keep${im.stay.length === 1 ? 's' : ''} their flat (it may change size).</p>` : '';
    imp += im.leave.length ? `<div class="fs-warn">⚠ ${plural(im.leave.length, 'resident')} move${im.leave.length === 1 ? 's' : ''} out: their flat goes. They find homes elsewhere.<div class="lib-who">${names(im.leave)}</div></div>` : '';
    imp += im.tight.length ? `<p class="fs-warn">⚠ Flat${im.tight.length === 1 ? '' : 's'} ${im.tight.map(u => u + 1).join(', ')} get${im.tight.length === 1 ? 's' : ''} smaller: if there aren't beds for everyone living there, some find homes elsewhere.</p>` : '';
    imp += im.deals.length ? `<p class="fs-warn">⚠ The deal on flat${im.deals.length === 1 ? '' : 's'} ${im.deals.map(u => u + 1).join(', ')} ends with ${im.deals.length === 1 ? 'it' : 'them'}.</p>` : '';
    if (!imp) imp = '<p class="fs-ok">✓ Nobody lives in the flats that change.</p>';
  }
  // a flat let for Virtual Coin: the floor stays as it is while the lease runs (server/economy/realty.js guardOp)
  const vc = has && !same && im.vc.length ? `<p class="fs-warn bad">⚠ Flat${im.vc.length === 1 ? '' : 's'} ${im.vc.map(u => u + 1).join(', ')} ${im.vc.length === 1 ? 'is' : 'are'} let or sold for Virtual Coin: this floor's flats can't change while ${im.vc.length === 1 ? 'that deal runs' : 'those deals run'}.</p>` : '';
  set('.fs-impact', vc + imp);
  const btn = box.querySelector('[data-a="flats-apply"]');
  if (btn && !btn.classList.contains('danger')) { btn.disabled = same || !!vc; btn.textContent = same ? 'Applied' : `Apply: ${plural(p.count, 'flat')}`; delete btn.dataset.label; }
  const rs = box.querySelector('[data-a="flats-reset"]'); if (rs) rs.disabled = !win.cfg;
  if (win.show) preview?.show(win.b, f, p); else preview?.clear();
}
/** The flats there now: who lives in each, moving one's own agent in, each flat's own window. */
function nowListHtml(B, f, L) {
  const who = residents(B.idx, f), power = mayOn(B, 'build');
  const mine = (S.agentList || []).filter(a => a.mine && a.i >= 0 && S.people[a.i] && !S.people[a.i].x);
  return `<div class="fs-flats">${L.units.map((U, u) => {
    const rec = flatRecord(B.idx, f, u), ppl = who.get(u) || [], w = U.x1 - U.x0, d = U.z1 - U.z0, beds = bedsIn(L, U), free = Math.max(0, beds - ppl.length);
    const deal = rec?.deal === 'sold' ? 'sold' : rec?.deal === 'rented' ? 'let' : rec?.deal === 'assigned' ? 'assigned' : '';
    const pick = win.movers?.[u] ?? '', opts = mine.filter(a => !ppl.includes(a.i)).map(a => `<option value="${a.i}"${String(a.i) === pick ? ' selected' : ''}>${esc(a.emoji || '🤖')} ${esc(a.name)}</option>`).join('');
    return `<div class="fs-flat"><span class="fs-fno">${u + 1}</span><div class="fs-fmain">
        <div class="fs-ftop"><b>${esc(KIND[U.kind] || 'Flat')}</b><small class="dim">${w.toFixed(1)} × ${d.toFixed(1)} m · ${plural(beds, 'bed')}${beds ? (free ? `, ${free} free` : ', full') : ''}${deal ? ` · ${deal}` : ''}${rec?.locked ? ' · 🔒' : ''}</small>
          <button type="button" class="btn small" data-a="flat-open" data-u="${u}" title="Its deal, its lock and its visitors">Open</button></div>
        <div class="lib-who">${ppl.length ? ppl.map(i => `<span class="chip">${S.people[i]?.v ? '🤖 ' : ''}${esc(personName(i))}</span>`).join('') : '<span class="dim">Nobody lives here</span>'}</div>
        ${power && opts && (rec?.deal || 'own') !== 'sold' && !rec?.vc ? (free ? `<div class="fs-row"><select class="input" data-in="mover" data-u="${u}" aria-label="One of your agents to move into flat ${u + 1}"><option value="">Move one of your agents in…</option>${opts}</select><button type="button" class="btn small" data-a="move-in" data-u="${u}">Move in</button></div>`
          : '<small class="dim">No free bed: move someone out in its window (Open) first.</small>') : ''}
      </div></div>`;
  }).join('')}</div>${power && !mine.length ? '<small class="dim">Anyone can be moved in from a flat\'s own window (Open).</small>' : ''}`;
}

// ---- The floor plan: Office or Homes
/** Which configurator a floor opens on: homes where it has flats, an office anywhere else. */
function kindOf(B, f, L) { return f > 0 && L?.units?.length && !B?.officeCfg?.[f] ? 'homes' : 'office'; }
function planHtml(B, f, L) {
  const seg = `<div class="seg fs-kind" role="radiogroup" aria-label="What the floor is planned as">
    <button type="button" role="radio" class="btn small${win.kind === 'office' ? ' on' : ''}" data-a="kind" data-v="office" aria-checked="${win.kind === 'office'}">💼 Office</button>
    <button type="button" role="radio" class="btn small${win.kind === 'homes' ? ' on' : ''}" data-a="kind" data-v="homes" aria-checked="${win.kind === 'homes'}">🛏️ Homes (flats)</button></div>`;
  return seg + (win.kind === 'office' ? officeHtml(B, f, L) : flatsHtml(B, f, L));
}

// ---- Office: the Office Configurator (shared/office-plan.js; server/world/edit.js lvl.office) and its layout editor
// (ui/office-editor.js: the plan edited where it is drawn; any change of a room makes the draft a layout of one's own,
// 'custom', made from the layout it was — the ten stay as they are)
const ZONE_GRAY = '#9aa3ad';
/** The office plan being looked at: the one chosen here, else the floor's own, else the Open Plan as it fits. */
function officeDraft(B, f) { return win.ocfg || officeNow(B, f) || officeDefaults(B, 'open'); }
/** What an office configuration is called: one of the ten's name, or a layout of one's own. */
function layoutName(c) { return c?.layout === CUSTOM ? 'Custom layout' : OFFICE_LAYOUTS[c?.layout]?.name || 'Office'; }
function officeNo(B, f) {
  if (f === 0) return 'The street floor has the way in: plan offices on the floors above it.';
  const w = officeWhy(B);
  return w ? `${w}.` : null;
}
/** The plan's picture for the floor itself (render/flat-preview.js showView): each zone in its colour and name. */
function officeView(p) {
  return { halls: p.view.halls, core: p.view.core, hall: p.cfg.hall,
    cells: p.view.cells.map(c => ({ ...c, color: OFFICE_ZONES[c.k]?.color || ZONE_GRAY, label: c.k === 'work' ? `${c.label} · ${c.sub}` : c.label })) };
}
/** The layout of one's own to offer as a card: the draft's, the last made here, or the floor's own. */
function ownLayout(B, f, c) {
  if (c.layout === CUSTOM) return c;
  if (win.ocustom) return win.ocustom;
  const now = officeNow(B, f);
  return now?.layout === CUSTOM ? now : null;
}
const styleSel = c => `<select class="input fs-zsel" data-in="ostyle" aria-label="What the work areas have">${Object.entries(WORK_STYLES).map(([s2, n]) => `<option value="${s2}"${c.style === s2 ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
const officeSel = c => `<select class="input fs-zsel" data-in="ooffice" aria-label="How big the offices are">${Object.entries(OFFICE_SIZES).map(([s2, n]) => `<option value="${s2}"${c.office === s2 ? ' selected' : ''}>${esc(n)} offices</option>`).join('')}</select>`;
function officeHtml(B, f, L) {
  const no = officeNo(B, f), build = mayOn(B, 'build');
  if (no) return sec('Office plan', why(no));
  if (!build) return sec('Office plan', why(`${whyNot(B, 'build')}: only the lot's holder plans its floors.`));
  const p = planOffice(B, officeDraft(B, f)), c = p.cfg, lim = p.limits, has = !!L?.units?.length, mine = !!officeNow(B, f), custom = c.layout === CUSTOM;
  const own = ownLayout(B, f, c), q0 = own && planOffice(B, own);
  const ownCard = q0?.ok ? `<button type="button" role="radio" class="fs-lay fs-olay fs-ocust${custom ? ' on' : ''}" data-a="ocustom" aria-checked="${custom}" title="Your own layout: change it on the plan">
      ${officeSvg(B, q0, true)}<b>✏️ Custom</b><small>from ${esc(OFFICE_LAYOUTS[q0.cfg.base]?.name || 'a layout')}</small></button>` : '';
  const cards = ownCard + LAYOUT_ORDER.map(k => {
    const q = planOffice(B, officeDefaults(B, k));
    return `<button type="button" role="radio" class="fs-lay fs-olay${c.layout === k ? ' on' : ''}" data-a="olayout" data-v="${k}" aria-checked="${c.layout === k}" title="${esc(OFFICE_LAYOUTS[k].blurb)}">
      ${q.ok ? officeSvg(B, q, true) : ''}<b>${esc(OFFICE_LAYOUTS[k].name)}</b><small>${q.ok ? [q.counts.desks ? plural(q.counts.desks, 'desk') : '', q.counts.offices ? plural(q.counts.offices, 'office') : ''].filter(Boolean).join(' · ') || 'rooms' : ''}</small></button>`;
  }).join('');
  const zone = k => {
    const Z = OFFICE_ZONES[k], v = c.sizes[k];
    const extra = k === 'work' ? styleSel(c) : k === 'offices' ? officeSel(c)
      : k === 'meeting' || k === 'board' ? `<small class="fs-zhint">${k === 'meeting' ? 'An 8-seat meeting table each' : 'One or two 8-seat tables'}: rooms ${MEETING_MIN.w} × ${MEETING_MIN.d} m at least</small>` : '';
    return `<div class="fs-zone${v ? '' : ' off'}"><span class="fs-zdot" style="--c:${Z.color}" aria-hidden="true"></span><span class="fs-zic" aria-hidden="true">${Z.icon}</span><b>${esc(Z.name)}</b>
      <div class="fs-sz" role="radiogroup" aria-label="${esc(Z.name)}: how much of the floor">${SIZES.map((t, i) => `<button type="button" role="radio" class="${v === i ? 'on' : ''}" data-a="osize" data-k="${k}" data-v="${i}" aria-checked="${v === i}">${t}</button>`).join('')}</div>${extra}</div>`;
  };
  const zones = custom
    ? `<div class="fs-f"><span class="fs-lbl">Desks and offices</span><div class="fs-orow">${styleSel(c)}${officeSel(c)}</div>
        <small class="dim">Your rooms are on the plan below: change, move, resize or add them there. Meeting and conference rooms are ${MEETING_MIN.w} × ${MEETING_MIN.d} m at least (an 8-seat table).</small></div>`
    : `<div class="fs-f"><span class="fs-lbl">Zones <small class="dim">Off · S · M · L</small></span><div class="fs-zones">${ZONE_ORDER.map(zone).join('')}</div></div>`;
  return sec('Plan the office', `<p class="fs-lead">${mine ? 'Choose a layout, then how much of the floor each zone takes, or change the rooms on the plan itself.' : has ? 'This floor has flats: applying makes it an office, and the people living in them move out.' : 'Applying lays this floor out as an office (what is on it now goes; ↶ undo brings it back).'} Sizes are shares of the floor: a bigger building gets more desks, offices and games with them. The plan shows in colour on the floor itself; nothing changes until you apply it.</p>
    <div class="fs-f"><span class="fs-lbl">Layout</span><div class="fs-lays fs-olays" role="radiogroup" aria-label="Office layout">${cards}</div>
      <small class="dim">${custom ? `Your own layout, made from ${esc(OFFICE_LAYOUTS[c.base].name)}: the ten layouts stay as they are.` : `${esc(OFFICE_LAYOUTS[c.layout].blurb)}.`}</small></div>
    ${zones}
    <div class="fs-f"><span class="fs-lbl">Hallway <i class="fs-val" data-v="ohall">${m1(c.hall)}</i><small class="dim">${m1(lim.hallMin)} to ${m1(lim.hallMax)}</small></span>
      <div class="fs-step"><button type="button" class="btn small" data-a="ohall-" aria-label="A narrower hallway">−</button>
        <input type="range" data-in="ohall" min="${lim.hallMin}" max="${lim.hallMax}" step="0.1" value="${c.hall}" aria-label="How wide the hallway is"${lim.hallMax <= lim.hallMin ? ' disabled' : ''}>
        <button type="button" class="btn small" data-a="ohall+" aria-label="A wider hallway">＋</button></div></div>
    <div class="fs-f"><span class="fs-lbl">${p.shape === 'corridor' ? 'Back rooms' : 'Rooms'} <i class="fs-val" data-v="odepth">${m1(c.depth)}</i><small class="dim">deep · ${m1(lim.depthMin)} to ${m1(lim.depthMax)}</small></span>
      <div class="fs-step"><button type="button" class="btn small" data-a="odepth-" aria-label="Shallower rooms">−</button>
        <input type="range" data-in="odepth" min="${lim.depthMin}" max="${lim.depthMax}" step="0.1" value="${c.depth}" aria-label="How deep the rooms along the walls are"${lim.depthMax <= lim.depthMin ? ' disabled' : ''}>
        <button type="button" class="btn small" data-a="odepth+" aria-label="Deeper rooms">＋</button></div>
      <small class="dim">${p.shape === 'corridor' ? 'The rooms on the windows take the rest of the floor.' : 'Deeper rooms leave less of the open floor.'}</small></div>
    <div class="fs-notes fs-onotes"></div>
    <div class="fs-f fs-oedf"><span class="fs-lbl">Plan <small class="dim">${custom ? 'your own layout' : `change a room here and it becomes your own layout (${esc(OFFICE_LAYOUTS[c.layout].name)} stays as it is)`}</small></span>
      <div class="fs-plan fs-oplan ed"></div><p class="fs-ohint" role="status" aria-live="polite"></p><div class="fs-oedit"></div></div>
    <div class="fs-sum fs-osum"></div>
    <div class="fs-impact fs-oimpact"></div>
    <div class="fs-row fs-showrow"><label class="fs-check"><input type="checkbox" data-in="show"${win.show ? ' checked' : ''}> Show the plan on the floor</label>
      <button type="button" class="btn small" data-a="look" title="Look inside this floor, from above">🔍 Look at this floor</button></div>
    <div class="fs-acts"><button type="button" class="btn" data-a="oreset" title="Back to the floor's own plan">Undo choices</button><button type="button" class="btn primary" data-a="oapply"></button></div>`, 'fs-oconf');
}
/**
 * The office plan p for B as a drawing (mini: a layout card's small picture, no words). ed: the plan being edited —
 * { sel, moving, box } (the room chosen, the one being dragged, the box it is drawn in): its rooms to tap and its grips.
 */
function officeSvg(B, p, mini = false, ed = null) {
  const v = p.view, pad = mini ? 0.6 : 1.4, x0 = -B.w / 2, z0 = -B.d / 2, fs = Math.max(0.75, Math.min(1.4, Math.min(B.w, B.d) * 0.06)), r = n => Math.round(n * 100) / 100;
  const rect = (a, cls, fill, at = '') => `<rect class="${cls}" x="${r(a.x0)}" y="${r(a.z0)}" width="${r(a.x1 - a.x0)}" height="${r(a.z1 - a.z0)}"${fill ? ` fill="${fill}"` : ''}${at}/>`;
  const halls = v.halls.map(h => rect(h, 'fs-hall', HALL_COLOR)).join(''), core = v.core ? rect(v.core, 'fs-core', CORE_COLOR) : '';
  const cells = v.cells.map(c => rect(c, ed && c.seg ? `fs-uf fs-ec${c.empty ? ' fs-empty' : ''}` : 'fs-uf', OFFICE_ZONES[c.k]?.color || ZONE_GRAY, ed ? cellAttrs(c) : '')).join('');
  if (mini) return `<svg class="fs-svg fs-mini" viewBox="${r(x0 - pad)} ${r(z0 - pad)} ${r(B.w + 2 * pad)} ${r(B.d + 2 * pad)}" aria-hidden="true"><rect class="fs-out" x="${r(x0)}" y="${r(z0)}" width="${r(B.w)}" height="${r(B.d)}"/>${halls}${cells}${core}</svg>`;
  const marks = v.marks.map(m => rect(m, 'fs-desk')).join('');
  const words = v.cells.map(c => {
    const label = c.empty && ed ? '＋ Empty' : c.label;   // (its words as big as fit the room's width)
    const w = c.x1 - c.x0, d = c.z1 - c.z0, cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2, big = Math.min(fs * 1.05, w * 0.17, (w - 0.4) / (label.length * 0.62), d * 0.3), small = Math.min(big * 0.78, (w - 0.3) / ((c.sub || '').length * 0.55 || 1));
    if (big < 0.35) return '';
    return `<text class="fs-zl" x="${r(cx)}" y="${r(cz - (c.sub ? small * 0.2 : -big * 0.35))}" font-size="${r(big)}">${esc(label)}</text>${c.sub ? `<text class="fs-zs" x="${r(cx)}" y="${r(cz + small * 1.05)}" font-size="${r(small)}">${esc(c.sub)}</text>` : ''}`;
  }).join('');
  const vbW = B.w + 2 * pad, vbH = B.d + 2 * pad + fs * 1.3, upp = ed ? unitsPerPx(ed.box, vbW, vbH) : 0;
  const label = `The office plan: ${layoutName(p.cfg)}${ed ? '. Choose a room to change it; drag the walls between rooms to resize them, a room to move it' : ''}`;
  return `<svg class="fs-svg${ed ? ' fs-esvg' : ''}" viewBox="${r(x0 - pad)} ${r(z0 - pad)} ${r(vbW)} ${r(vbH)}" role="${ed ? 'group' : 'img'}" aria-label="${esc(label)}">
    <rect class="fs-out" x="${r(x0)}" y="${r(z0)}" width="${r(B.w)}" height="${r(B.d)}"/>${halls}${cells}${marks}${words}
    ${v.core ? `${core}<text class="fs-ct" x="${r((v.core.x0 + v.core.x1) / 2)}" y="${r((v.core.z0 + v.core.z1) / 2 + fs * 0.3)}" font-size="${r(Math.min(fs * 0.85, (v.core.x1 - v.core.x0) * 0.3))}">Lift</text>` : ''}
    <text class="fs-entr" x="0" y="${r(B.d / 2 + pad * 0.55 + fs * 0.9)}" font-size="${r(fs * 0.9)}">Entrance side · ${r(B.w).toFixed(1)} × ${r(B.d).toFixed(1)} m</text>
    ${ed ? `<g class="fs-ed">${editLayer(p, { sel: ed.sel, moving: ed.moving, upp })}</g>` : ''}</svg>`;
}
/** The draft as it is kept for ↶ Undo (null: the floor's own plan), a run of one slider's changes as one step (tag). */
function pushHist(tag = '') {
  const now = Date.now();
  if (tag && win.htag === tag && now - win.hat < 1500) { win.hat = now; return; }
  win.htag = tag; win.hat = now;
  win.ohist.push(win.ocfg ? structuredClone(win.ocfg) : null);
  if (win.ohist.length > 60) win.ohist.shift();
}
/** One office choice changed: the draft kept to what fits, and why where it was cut (win.onotes). */
function setODraft(change, tag = '') {
  const B = bld(win.b), d = officeDraft(B, win.f), want = { ...d, ...change, sizes: { ...d.sizes, ...(change.sizes || {}) } };
  const p = planOffice(B, want);
  if (!p.ok) return;
  pushHist(tag);
  win.ocfg = p.cfg; win.onotes = p.notes;
  if (p.cfg.layout === CUSTOM) win.ocustom = p.cfg;
}
/** An edit made (r: editOffice's { cfg, p }): the draft, its step kept for ↶ Undo, the room chosen after it (sel). */
function commitOffice(r, sel) {
  const was = win.ocfg?.layout === CUSTOM || officeDraft(bld(win.b), win.f).layout === CUSTOM;
  pushHist();
  win.ocfg = r.cfg; win.onotes = r.p.notes; win.arm = null;
  if (r.cfg.layout === CUSTOM) win.ocustom = r.cfg;
  if (sel !== undefined) win.osel = sel;
  if (was !== (r.cfg.layout === CUSTOM)) paint(); else refreshOffice();   // (a layout of one's own now: its card and its controls)
}
/** One change of a room on the plan (shared/office-plan.js editOffice: the room it leaves chosen), or why not (said). */
function officeEdit(op) {
  const B = bld(win.b), r = editOffice(B, officeDraft(B, win.f), op);
  if (r.why) { app.toast(r.why, 'bad', 4200); return false; }
  commitOffice(r, r.sel);
  return true;
}

// the plan's pointer: a grip dragged (the wall between two rooms, the rooms' front, the hallway's front), a room tapped
// (chosen) or dragged (moved: along its wall, across the lobby, out to the open floor); each drag one step of ↶ Undo
function onPlanDown(e) {
  if (!win || win.kind !== 'office' || (e.button ?? 0) > 0) return;
  const box = e.target.closest?.('.fs-oplan.ed');
  if (!box) return;
  const hEl = e.target.closest('[data-h]'), cEl = e.target.closest('[data-c]'), B = bld(win.b);
  if (!hEl && !cEl) { if (win.osel) { win.osel = null; refreshOffice(); } return; }   // (a tap beside the rooms: none chosen)
  const p = B && planOffice(B, officeDraft(B, win.f)), pt = p?.ok && svgPoint(box.querySelector('svg'), e);
  if (!pt) return;
  e.preventDefault();
  try { box.setPointerCapture(e.pointerId); } catch { /* (a pointer already gone) */ }
  const el = hEl || cEl;
  win.drag = true;
  win.pd = { id: e.pointerId, x: e.clientX, y: e.clientY, e, f0: toFrame(p.frame, ...pt), cfg: structuredClone(p.cfg), p0: p,
    h: hEl?.dataset.h || '', seg: el.dataset.seg || '', i: Number(el.dataset.i ?? -1), moved: false, res: null, raf: 0 };
}
function onPlanMove(e) {
  const d = win?.pd;
  if (!d || e.pointerId !== d.id) return;
  if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
  if (!d.moved && !d.h && d.i < 0) return;   // (an empty side: chosen, not moved)
  d.moved = true; d.e = { clientX: e.clientX, clientY: e.clientY };
  if (!d.raf) d.raf = requestAnimationFrame(() => { d.raf = 0; planDrag(d); });
}
/** The drag d where the pointer is now: the plan it makes drawn (not yet the draft), or why it can't be. */
function planDrag(d) {
  if (!win || win.pd !== d) return;
  const B = bld(win.b), box = win.el.querySelector('.fs-oplan'), svg = box?.querySelector('svg'), pt = B && svgPoint(svg, d.e);
  if (!pt) return;
  const [fx, fz] = toFrame(d.p0.frame, ...pt), dx = fx - d.f0[0], dz = fz - d.f0[1];
  let r = null;
  d.to = null;
  if (d.h === 'w') r = editOffice(B, d.cfg, { do: 'resize', seg: d.seg, i: d.i, d: Math.round(dx * 20) / 20 }, d.p0);
  else if (d.h === 'depth' || d.h === 'hall') {
    const q = planOffice(B, { ...d.cfg, [d.h]: Math.round((d.cfg[d.h] + dz) * 10) / 10 });
    r = q.ok ? { cfg: q.cfg, p: q } : { why: q.why };
  } else {
    d.to = dropAt(d.p0, fx, fz, d.seg, d.i);
    r = d.to ? editOffice(B, d.cfg, { do: 'move', seg: d.seg, i: d.i, to: d.to.to, at: d.to.at }, d.p0) : { why: 'No room there' };
  }
  d.res = r?.cfg ? r : null; d.why = r?.why || '';
  const p = d.res?.p || d.p0, moving = d.h ? null : d.res ? d.res.sel : { seg: d.seg, i: d.i };
  box.innerHTML = officeSvg(B, p, false, { sel: d.h ? win.osel : null, moving, box });
  const hint = win.el.querySelector('.fs-ohint');
  if (hint) {
    const s = d.h === 'w' && d.res ? segLists(p)[d.seg] : null;
    hint.textContent = d.why ? `✋ ${d.why}` : s ? `${kindName(s[d.i].k, d.seg)} ${(s[d.i].x1 - s[d.i].x0).toFixed(1)} m · ${kindName(s[d.i + 1].k, d.seg)} ${(s[d.i + 1].x1 - s[d.i + 1].x0).toFixed(1)} m`
      : d.h === 'depth' && d.res ? `Rooms ${m1(d.res.cfg.depth)} deep` : d.h === 'hall' && d.res ? `Hallway ${m1(d.res.cfg.hall)} wide` : '';
  }
}
function onPlanUp(e) {
  const d = win?.pd;
  if (!d || e.pointerId !== d.id) return;
  win.pd = null;
  if (d.raf) { cancelAnimationFrame(d.raf); d.raf = 0; if (d.moved) { win.pd = d; planDrag(d); win.pd = null; } }
  win.drag = false;   // (before painting: the sliders follow a grip dragged on the plan)
  if (win.dirty) soon();
  const hint = win.el.querySelector('.fs-ohint'); if (hint) hint.textContent = '';
  if (!d.moved) {   // a tap: the room (or the empty side) chosen, its bar in view
    if (!d.h) win.osel = { seg: d.seg, i: d.i };
    refreshOffice();
    if (!d.h) win.el.querySelector('.fs-osb')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return;
  }
  const same = d.res && sameOffice(d.res.cfg, d.cfg);
  if (d.res && !same) commitOffice(d.res, d.h ? win.osel : d.res.sel);
  else { if (d.why) app.toast(d.why, 'bad', 3600); refreshOffice(); }
}
function onPlanCancel(e) {
  const d = win?.pd;
  if (!d || e.pointerId !== d.id) return;
  if (d.raf) cancelAnimationFrame(d.raf);
  win.pd = null; win.drag = false;
  if (win.dirty) soon();
  const hint = win.el.querySelector('.fs-ohint'); if (hint) hint.textContent = '';
  refreshOffice();
}
/** The office draft's plan, drawing, words and Apply — painted again as the choices change. */
function refreshOffice() {
  if (!win || win.tab !== 'flats' || win.kind !== 'office') return;
  const B = bld(win.b), f = win.f, L = levelOf(win.b, f), box = win.el.querySelector('.fs-oconf');
  if (!B || !box) { preview?.clear(); return; }
  const p = planOffice(B, officeDraft(B, f));
  if (!p.ok) { preview?.clear(); return; }
  const c = p.cfg, lim = p.limits, set = (sel, v) => { const x = box.querySelector(sel); if (x && x.innerHTML !== v) x.innerHTML = v; };
  set('[data-v="ohall"]', m1(c.hall)); set('[data-v="odepth"]', m1(c.depth));
  for (const [k, v, lo, hi] of [['ohall', c.hall, lim.hallMin, lim.hallMax], ['odepth', c.depth, lim.depthMin, lim.depthMax]]) {
    const inp = box.querySelector(`input[data-in="${k}"]`); if (inp && !win.drag && Number(inp.value) !== v) inp.value = v;
    const dn = box.querySelector(`[data-a="${k}-"]`), up = box.querySelector(`[data-a="${k}+"]`);
    if (dn) dn.disabled = v <= lo + 1e-6; if (up) up.disabled = v >= hi - 1e-6;
  }
  set('.fs-onotes', (win.ocfg ? win.onotes || [] : []).map(n => `<p class="fs-note">⚠ ${esc(n)}</p>`).join(''));
  if (win.osel && !selOf(p, win.osel)) win.osel = null;   // (a room gone: none chosen)
  const plan = box.querySelector('.fs-oplan');
  if (plan && !win.pd) plan.innerHTML = officeSvg(B, p, false, { sel: win.osel, box: plan });
  if (!win.pd) set('.fs-oedit', editBar(p, win.osel, addable(p), win.ohist.length));
  const n = p.counts, words = [];
  if (n.desks) words.push(`<b>${n.desks}</b> ${c.style === 'cubicles' ? 'cubicle' : c.style === 'standing' ? 'standing desk' : 'desk'}${n.desks === 1 ? '' : 's'}`);
  if (n.offices) words.push(`${n.offices} ${c.office} office${n.offices === 1 ? '' : 's'}`);
  if (n.meeting) words.push(`${n.meeting} meeting room${n.meeting === 1 ? '' : 's'}`);
  if (n.board) words.push(n.board === 1 ? 'a conference room' : `${n.board} conference rooms`);
  if (n.break) words.push(n.break === 1 ? 'a break room' : `${n.break} break rooms`);
  if (n.rec) words.push(n.rec === 1 ? 'a games area' : `${n.rec} games areas`);
  if (n.gym) words.push(n.gym === 1 ? 'a gym' : `${n.gym} gyms`);
  if (n.phones) words.push('phone booths');
  set('.fs-osum', `${words.join(' · ') || 'An open floor'} · ${layoutName(c)}, a ${c.hall} m hallway`);
  const now = officeNow(B, f), same = !!now && L?.theme === 'office' && sameOffice(c, planOffice(B, now).cfg);
  const has = !!L?.units?.length, who = has ? [...residents(B.idx, f).values()].flat() : [];
  let imp = '';
  if (same) imp = `<p class="fs-ok">✓ This is the floor's office plan now${levelMode(L) === 'custom' ? ' (changed by hand since: Furniture → ↺ Reset to auto lays it out again)' : ''}.</p>`;
  else {
    if (!now) imp += `<p class="fs-warn">⚠ ${esc(cap1(floorsName(B, [f])))} is laid out anew as an office: what stands on it now goes (↶ undo brings it back).</p>`;
    if (has) imp += `<div class="fs-warn">⚠ Its ${plural(L.units.length, 'flat')} go${L.units.length === 1 ? 'es' : ''}${who.length ? `: ${plural(who.length, 'resident')} move${who.length === 1 ? 's' : ''} out and find homes elsewhere.<div class="lib-who">${who.slice(0, 6).map(i => `<span class="chip">${S.people[i]?.v ? '🤖 ' : ''}${esc(personName(i))}</span>`).join('')}${who.length > 6 ? `<span class="dim">and ${who.length - 6} more</span>` : ''}</div>` : '.'}</div>`;
    if (L?.units?.some((U, u) => flatRecord(B.idx, f, u)?.vc)) imp += '<p class="fs-warn bad">⚠ A flat here is let or sold for Virtual Coin: this floor can\'t change while that deal runs.</p>';
  }
  set('.fs-oimpact', imp);
  const btn = box.querySelector('[data-a="oapply"]'), vc = /Virtual Coin/.test(imp);
  if (btn && !btn.classList.contains('danger')) { btn.disabled = same || vc; btn.textContent = same ? 'Applied' : `Apply: ${layoutName(c)}`; delete btn.dataset.label; }
  const rs = box.querySelector('[data-a="oreset"]'); if (rs) rs.disabled = !win.ocfg;
  if (win.show) preview?.showView(win.b, f, officeView(p)); else preview?.clear();
}

// ---- Layout
function layoutHtml(B, f, L) {
  const build = mayOn(B, 'build'), m = levelMode(L), [mn, mt] = MODE[m] || MODE.auto, n = sharing(B, f);
  let html = sec('This floor\'s layout', `<p class="fs-lead"><span class="fs-mode fs-m-${m}">${mn}</span> ${esc(mt)}.</p>
    ${build ? `<div class="fs-grid">
      <button type="button" class="btn" data-a="lvl" data-v="regen" title="A new arrangement of the same kind of floor">🎲 Regenerate</button>
      <button type="button" class="btn" data-a="lvl" data-v="reset"${m === 'auto' ? ' disabled title="It is laid out for you already"' : ' title="Back to the layout made for this building"'}>↺ Reset to auto</button>
      <button type="button" class="btn" data-a="lvl" data-v="clear"${m === 'empty' ? ' disabled' : ''} title="Take out all furniture and inner walls (the elevator stays)">🧹 Clear floor</button></div>
      ${n > 1 ? scopeHtml(n) : ''}` : why(whyNot(B, 'build'))}`);
  html += sec('Saved layouts', `<div class="fs-grid">
      <button type="button" class="btn" data-a="save" title="Keep this floor's layout in your layouts">💾 Save this layout</button>
      <button type="button" class="btn" data-a="lib" title="Your saved layouts and the ones shared with you, laid out here">📂 Use a saved layout</button></div>`);
  html += sec('By hand', `<button type="button" class="btn wide" data-a="furnish" title="Place, move and remove furniture on this floor yourself">🛋️ Furnish this floor by hand</button>`);
  return html;
}

// ---- Floor
function floorHtml(B, f) {
  const build = mayOn(B, 'build'), cap = floorsCap(B.type), full = B.floors >= cap;
  if (!build) return sec('This floor', why(whyNot(B, 'build')));
  return sec(`${cap1(floorsName(B, [f]))} of ${B.floors}`, `<div class="fs-grid">
      <button type="button" class="btn" data-a="fadd" data-v="above"${full ? ` disabled title="${esc(`At most ${cap} floors`)}"` : ' title="A new floor right above this one: the floors above move up"'}>＋ Add a floor above</button>
      ${f > 0 ? `<button type="button" class="btn" data-a="fadd" data-v="below"${full ? ` disabled title="${esc(`At most ${cap} floors`)}"` : ' title="A new floor right below this one: this floor and those above move up"'}>＋ Add a floor below</button>` : ''}</div>
      <small class="dim">The floors above move and are numbered again, with everyone's homes, desks and flats on them.</small>
    ${f > 0 ? `<div class="fs-danger"><button type="button" class="btn danger-o" data-a="fdel" title="What is on it goes; the floors above move down">🗑 Take this floor out</button><small class="dim">What is on it goes (↶ undo brings it back); the floors above move down.</small></div>` : '<small class="dim">The street floor has the way in: it stays.</small>'}`);
}

// ------------------------------------------------------------------------------------------------ actions
/** One choice changed (k: layout | count | hall): the draft kept to what fits, and why where it was cut (win.notes). */
function setDraft(k, v) {
  const B = bld(win.b), L = levelOf(win.b, win.f), d = draftOf(B, win.f, L);
  // another layout: its own usual hallway and as many flats as it takes (its button says how many); the count and the
  // hallway kept to what fits
  const want = k === 'layout' ? { layout: String(v) } : { ...d, [k]: Number(v) };
  const p = planFlats(B, want);
  win.cfg = { layout: p.layout, hall: p.hall, count: p.count };
  win.notes = p.notes.filter(n => !/doesn't fit this floor$/.test(n));
}
function switchFloor(nf) {
  const B = bld(win.b); if (!B) return;
  nf = Math.max(0, Math.min(B.floors - 1, nf));
  if (nf === win.f) return;
  win.f = nf; win.cfg = null; win.ocfg = null; win.notes = null; win.onotes = null; win.err = ''; win.nameDraft = null; win.arm = null; win.movers = null;
  win.osel = null; win.ohist = []; win.ocustom = null;
  win.kind = kindOf(B, nf, levelOf(win.b, nf));
  paint();
  if (S.focus.b === win.b && app.changeFloor) app.changeFloor(nf - S.focus.f); else goToFloor(true);
  frameLens();
}
async function onClick(e) {
  const t = e.target.closest('[data-a]'); if (!t || t.disabled || !win) return;
  const a = t.dataset.a, B = bld(win.b), f = win.f; if (!B) return;
  const where = floorsName(B, [f]);
  if (a === 'close') return closeFloorSettings();
  if (a === 'back') { const back = win.back; closeFloorSettings(); back?.(); return; }
  if (a === 'min') { win.min = !win.min; paint(); return; }
  if (a === 'tab') { win.tab = t.dataset.v; win.err = ''; win.arm = null; paint(); if (win.tab === 'flats') goToFloor(); return; }
  if (a === 'look') { if (S.focus.b === win.b && S.focus.f === f) goToFloor(true); else goToFloor(); return; }
  if (a === 'fup') return switchFloor(f + 1);
  if (a === 'fdown') return switchFloor(f - 1);
  // Name & theme
  if (a === 'name-save' || a === 'name-clear') {
    const name = a === 'name-clear' ? '' : String(win.el.querySelector('[data-in="name"]')?.value || '').trim();
    const r = await edit([{ op: 'lvl.name', b: win.b, f, name, ...scopeOp(B) }]);
    if (r && win) { win.nameDraft = null; app.toast(name ? `Named ${where} “${name}”` : `Took the name off ${where}`, 'good', 2400); }
    return;
  }
  if (a === 'themes') return openThemes({ B, b: win.b, f }, scopeOp(B), scopeOp(B).scope ? sharing(B, f) : 1);
  if (a === 'art-shows') return app.art?.openShows?.(win.b, f);
  if (a === 'art-outer') {
    const L = levelOf(win.b, f), ids = (L?.items || []).filter(it => artOnOuterWall(B, it)).map(it => it.id);
    if (!ids.length) return;
    let done = 0;
    for (let k = 0; k < ids.length; k += 50) { const r = await edit(ids.slice(k, k + 50).map(id => ({ op: 'item.del', b: win.b, f, id, ...scopeOp(B) }))); if (!r) break; done += Math.min(50, ids.length - k); }
    if (done) app.toast(`Took down ${done} frame${done === 1 ? '' : 's'} from the outer walls · undo with ↶`, 'good', 3200);
    return;
  }
  // Flats
  if (a === 'layout') { setDraft('layout', t.dataset.v); paint(); return; }
  if (a === 'count-' || a === 'count+') { const d = draftOf(B, f, levelOf(win.b, f)), p = planFlats(B, d); setDraft('count', p.count + (a === 'count+' ? 1 : -1)); refreshPlan(); return; }
  if (a === 'hall-' || a === 'hall+') { const d = draftOf(B, f, levelOf(win.b, f)), p = planFlats(B, d); setDraft('hall', Math.round((p.hall + (a === 'hall+' ? 0.1 : -0.1)) * 100) / 100); refreshPlan(); return; }
  if (a === 'flats-reset') { win.cfg = null; win.notes = null; win.arm = null; paint(); return; }
  // the floor plan: office or homes
  if (a === 'kind') { win.kind = t.dataset.v; win.arm = null; paint(); return; }
  if (a === 'olayout') { pushHist(); win.ocfg = officeDefaults(B, t.dataset.v); win.onotes = null; win.arm = null; win.osel = null; paint(); return; }
  if (a === 'ocustom') {   // back to the layout of one's own (kept while another is looked at)
    const own = ownLayout(B, f, officeDraft(B, f)); if (!own) return;
    pushHist(); const p = planOffice(B, own); win.ocfg = p.cfg; win.onotes = p.notes; win.arm = null; win.osel = null; paint(); return;
  }
  if (a === 'osize') { setODraft({ sizes: { [t.dataset.k]: Number(t.dataset.v) } }); paint(); return; }
  // the layout editor's bar (ui/office-editor.js editBar): the room chosen on the plan
  if (a === 'oundo') {
    if (!win.ohist.length) return;
    const was = officeDraft(B, f).layout === CUSTOM, prev = win.ohist.pop();
    win.ocfg = prev; win.onotes = prev ? planOffice(B, prev).notes : null; win.arm = null; win.htag = '';
    if (was !== (officeDraft(B, f).layout === CUSTOM)) paint(); else refreshOffice();
    return;
  }
  if (a === 'odesel') { win.osel = null; refreshOffice(); return; }
  if (win.osel && (a === 'ow-' || a === 'ow+' || a === 'omv' || a === 'osplit' || a === 'orem')) {
    const { seg, i } = win.osel, p = planOffice(B, officeDraft(B, f)), n = segLists(p)[seg]?.length || 0;
    if (a === 'ow-' || a === 'ow+') {   // wider or narrower against the room beside it (the next along, else the one before)
      const d = a === 'ow+' ? 0.2 : -0.2;
      if (i < n - 1) officeEdit({ do: 'resize', seg, i, d }); else if (i > 0) officeEdit({ do: 'resize', seg, i: i - 1, d: -d });
      return;
    }
    if (a === 'omv') { const to = stepOf(p, win.osel, Number(t.dataset.v)); if (to) officeEdit({ do: 'move', seg, i, to: to.to, at: to.at }); return; }
    if (a === 'osplit') { officeEdit({ do: 'split', seg, i }); return; }
    if (a === 'orem') { officeEdit({ do: 'remove', seg, i }); return; }
  }
  if (a === 'ohall-' || a === 'ohall+' || a === 'odepth-' || a === 'odepth+') {
    const d = officeDraft(B, f), k = a.startsWith('ohall') ? 'hall' : 'depth';
    setODraft({ [k]: Math.round((d[k] + (a.endsWith('+') ? 0.1 : -0.1)) * 100) / 100 }); refreshOffice(); return;
  }
  if (a === 'oreset') { win.ocfg = null; win.onotes = null; win.arm = null; paint(); return; }
  if (a === 'oapply') {
    const L = levelOf(win.b, f), c = planOffice(B, officeDraft(B, f)).cfg, has = !!L?.units?.length, who = has ? [...residents(win.b, f).values()].flat().length : 0;
    const warn = has ? `Tap again: ${who ? `${plural(who, 'resident')} move${who === 1 ? 's' : ''} out` : 'its flats go'}` : !officeNow(B, f) || levelMode(L) === 'custom' ? `Tap again: lay ${where} out anew` : '';
    if (warn && !armed(t, warn)) return;
    t.disabled = true; t.textContent = 'Applying…';
    const r = await edit([{ op: 'lvl.office', b: win.b, f, ...c }]);
    if (!win) return;
    if (r) { win.ocfg = c; if (c.layout === CUSTOM) win.ocustom = c; app.toast(`${cap1(where)}: ${layoutName(c)} · undo with ↶`, 'good', 3600); }
    paint();
    return;
  }
  if (a === 'flats-apply') {
    const L = levelOf(win.b, f), p = planFlats(B, draftOf(B, f, L));
    if (!p.ok) return;
    const im = impactOf(B, f, L, p), has = !!L?.units?.length;
    const warn = !has ? `Tap again: make ${where} flats` : im.leave.length ? `Tap again: ${plural(im.leave.length, 'resident')} move${im.leave.length === 1 ? 's' : ''} out` : '';
    if (warn && !armed(t, warn)) return;
    t.disabled = true; t.textContent = 'Applying…';
    const r = await edit([{ op: 'lvl.flats', b: win.b, f, layout: p.layout, hall: p.hall, count: p.count }]);
    if (!win) return;
    if (r) { win.cfg = { layout: p.layout, hall: p.hall, count: p.count }; app.toast(`${cap1(where)}: ${plural(p.count, 'flat')}, ${FLAT_LAYOUTS[p.layout].name.toLowerCase()} · undo with ↶`, 'good', 3600); }
    paint();
    return;
  }
  if (a === 'flat-open') return openFlat(win.b, f, Number(t.dataset.u));
  if (a === 'move-in') {
    const u = Number(t.dataset.u), sel = win.el.querySelector(`select[data-in="mover"][data-u="${u}"]`), i = Number(sel?.value);
    if (!sel?.value || !S.people[i]) { app.toast('Choose one of your agents first', 'bad'); sel?.focus(); return; }
    const rec = flatRecord(win.b, f, u), living = residents(win.b, f).get(u) || [];
    const list = (rec?.tenants?.length ? rec.tenants : living.map(id => ({ kind: 'person', id }))).map(x => (x.kind === 'account' ? { kind: 'account', id: x.id } : x));
    const r = await edit([{ op: 'flat.set', b: win.b, f, u, tenants: [...list, { kind: 'person', id: i }] }]);
    if (r) { if (win?.movers) delete win.movers[u]; app.toast(`${personName(i)} lives in flat ${u + 1} on ${where} now`, 'good', 2800); }
    return;
  }
  // Layout
  if (a === 'lvl') {
    const op = t.dataset.v, L = levelOf(win.b, f), n = scopeOp(B).scope ? sharing(B, f) : 1;
    if (levelMode(L) === 'custom' && !armed(t, op === 'clear' ? 'Tap again: clear your changes' : op === 'regen' ? 'Tap again: replace your changes' : 'Tap again: undo your changes')) return;
    const r = await edit([{ op: `lvl.${op}`, b: win.b, f, ...scopeOp(B) }]);
    if (r) app.toast(`${n > 1 ? `All ${n} floors with this layout` : cap1(where)} ${op === 'clear' ? (n > 1 ? 'were cleared' : 'was cleared') : op === 'regen' ? (n > 1 ? 'were laid out anew' : 'was laid out anew') : (n > 1 ? 'are back to their generated layout' : 'is back to its generated layout')} · undo with ↶`, 'good', 3200);
    return;
  }
  if (a === 'save') return saveLayout({ B, b: win.b, f });
  if (a === 'lib') return openLibrary({ B, b: win.b, f }, scopeOp(B));
  if (a === 'furnish') { const b = win.b; closeFloorSettings(); if (S.focus.b !== b || S.focus.f !== f) app.lookInside(b, f); app.setMode('furnish'); return; }
  // Floor
  if (a === 'fadd') {
    const below = t.dataset.v === 'below', at = below ? f : f + 1, b = win.b, n = B.floors;
    const r = await edit([{ op: 'bld.floorAdd', b, at }]);
    if (!r) return;
    await until(() => (bld(b)?.floors || 0) > n);
    if (!win || win.b !== b) return;
    if (below) { win.f = f + 1; app.lookInside(b, win.f); }   // (this floor is one up now)
    paint();
    app.toast(below ? `Added a floor below: this floor is floor ${f + 2} now` : at >= n ? `${B.name} has a new top floor` : `Added floor ${at + 1}: the floors above moved up`, 'good', 2800);
    return;
  }
  if (a === 'fdel') {
    if (!armed(t, `Tap again: take ${where} out`)) return;
    const b = win.b, n = B.floors, r = await edit([{ op: 'bld.floorDel', b, f }]);
    if (!r) return;
    await until(() => (bld(b)?.floors ?? n) < n);
    app.toast(`Took ${where} out of ${B.name}: the floors above moved down · undo with ↶`, '', 3200);
    if (!win || win.b !== b) return;
    win.f = Math.max(0, f - 1); win.cfg = null; win.notes = null;
    app.lookInside(b, win.f); paint();
  }
}
function onInput(e) {
  const t = e.target, k = t.dataset.in;
  if (!win) return;
  if (k === 'name') { win.nameDraft = t.value; return; }
  if (k === 'count' || k === 'hall') { setDraft(k, Number(t.value)); refreshPlan(); }
  if (k === 'ohall' || k === 'odepth') { setODraft({ [k.slice(1)]: Number(t.value) }, k); refreshOffice(); }
}
async function onChange(e) {
  const t = e.target, k = t.dataset.in;
  if (!win) return;
  const B = bld(win.b); if (!B) return;
  if (k === 'floor') return switchFloor(Number(t.value));
  if (k === 'scope') { win.scopeAll = t.checked; return; }
  if (k === 'show') { win.show = t.checked; if (win.kind === 'office') refreshOffice(); else refreshPlan(); return; }
  if (k === 'ostyle' || k === 'ooffice') { setODraft({ [k === 'ostyle' ? 'style' : 'office']: t.value }); refreshOffice(); return; }
  // the layout editor: the chosen room's kind; a room or zone added (beside the chosen one where it fits there, else
  // where there is most room)
  if (k === 'okind' && win.osel) { officeEdit({ do: 'kind', seg: win.osel.seg, i: win.osel.i, k: t.value }); return; }
  if (k === 'oadd') {
    const [where, kind] = String(t.value).split(':'); t.value = '';
    if (!kind) return;
    const s = win.osel, open = where === 'open', here = s && (s.seg === 'open') === open ? { seg: s.seg, at: s.i < 0 ? 0 : s.i + 1 } : null;
    const p = planOffice(B, officeDraft(B, win.f));
    let r = here ? editOffice(B, p.cfg, { do: 'add', k: kind, seg: here.seg, at: here.at }, p) : null;
    if (!r?.cfg) r = editOffice(B, p.cfg, { do: 'add', k: kind, open }, p);
    if (r.why) { app.toast(r.why, 'bad', 4200); return; }
    commitOffice(r, r.sel);   // (the new one chosen)
    return;
  }
  if (k === 'mover') { win.movers = { ...(win.movers || {}), [t.dataset.u]: t.value }; return; }   // (kept over a repaint until moved in)
  if (k === 'goods') {
    const v = t.value || null, r = await edit([{ op: 'lvl.goods', b: win.b, f: win.f, goods: v, ...scopeOp(B) }]);
    if (r) app.toast(`🛍️ This shop sells ${(STORE_KINDS[v || storeDefault(B)] || 'goods').toLowerCase()} now: its shelves are stocked again`, 'good', 2600);
  }
}

// ------------------------------------------------------------------------------------------------ the ⚙ on the floor control
let gear = null;
function paintGear() {
  const fw = document.getElementById('floorw');
  if (!fw) return;
  if (!gear || !gear.isConnected) {
    gear = h('<button type="button" class="btn icon fs-gear hidden" title="Floor settings: its name, theme, flats, layout" aria-label="Floor settings">⚙</button>');
    gear.onclick = () => { if (S.focus.b >= 0) { if (win && win.b === S.focus.b && win.f === S.focus.f) closeFloorSettings(); else openFloorSettings(S.focus.b, S.focus.f); } };
    fw.insertBefore(gear, fw.querySelector('.sep2'));
  }
  const B = S.focus.b >= 0 ? bld(S.focus.b) : null;
  gear.classList.toggle('hidden', !B || B.type === 'park' || S.mode === 'play' || !mayOn(B, 'furnish'));
}

export function init(a) {
  app = a;
  preview = app.flatPreview = new FlatPreview(app);
  app.floorSettings = { open: openFloorSettings, close: closeFloorSettings, get cur() { return win ? { b: win.b, f: win.f, tab: win.tab, kind: win.kind, draft: win.ocfg ? structuredClone(win.ocfg) : null, sel: win.osel ? { ...win.osel } : null, steps: win.ohist.length } : null; } };
  bus.on('focus', () => {
    paintGear();
    if (!win) return;
    if (S.focus.b !== win.b) { if (S.focus.b >= 0) closeFloorSettings(); return; }   // (another building looked into: this one's settings close)
    if (S.focus.f !== win.f) { win.f = S.focus.f; win.cfg = null; win.ocfg = null; win.notes = null; win.onotes = null; win.err = ''; win.nameDraft = null; win.movers = null; win.osel = null; win.ohist = []; win.ocustom = null; win.kind = kindOf(bld(win.b), win.f, levelOf(win.b, win.f)); paint(); }
  });
  bus.on('mode', m => { paintGear(); if (m === 'play') closeFloorSettings(); });
  bus.on('auth', () => { paintGear(); if (win && !mayOn(bld(win.b), 'furnish')) closeFloorSettings(); });
  bus.on('world', ev => {
    paintGear();
    if (!win) return;
    const B = bld(win.b);
    if (!B || B.gone) { closeFloorSettings(); return; }
    if (!ev || !ev.blds || !ev.levels || ev.blds.has(win.b) || B.lv.some(lv => ev.levels.has(lv))) soon();
  });
  bus.on('people', () => { if (win?.tab === 'flats' && residentsSig() !== win.sig) soon(); });
  bus.on('flats', () => { if (win?.tab === 'flats') soon(); });
  bus.on('agentlist', () => { if (win?.tab === 'flats') soon(); });
  bus.on('docks', () => frameLens());
  addEventListener('resize', () => { if (win) frameLens(); });
  paintGear();
}
