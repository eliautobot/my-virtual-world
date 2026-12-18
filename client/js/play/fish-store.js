// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The dock store's counter (docs/features/fishing.md §The loop 6–7): walk into a marina's Dock Store or a lake dock's
// Bait Shack in Play mode and E opens it —
//   · Sell: rod fish, finds, dive catches and harvests, at the current dock offer
//     (server/play/fish-market.js), paid in Virtual Coin from the economy's Fish market;
//   · Tackle: rods, reels, lines and the leader — bought into your inventory, the one you fish with chosen here;
//   · Bait: bait and lures by the pack (bait is used up when a fish takes it; a lure is lost only to a snapped line);
//   · Boat: your boat's upgrades (yours on every boat);
//   · Skills: a point a fishing level, and a fresh start for a price (server/play/angler.js).
// Away from a store it opens too (the trips panel's 🎣 Gear & skills): choosing your tackle and spending skill points work
// anywhere; buying waits for a store.
import { S, bus } from '../core/state.js';
import { auth } from '../core/auth.js';
import { h, esc } from '../core/util.js';
import { getJSON, post } from '../core/net.js';
import { fmtVc } from '/shared/play.js';
import { dockCards, quoteAll, catalog } from './dock-catalog.js';
import { speciesOf } from '/shared/fish-species.js';
import { diveLocker, KITS } from '../player/dive-kit.js';
import { segCross } from '/shared/navgrid.js';
import { displayAt } from '/shared/tackle-displays.js';
import { toLocal, bRot } from '/shared/geom.js';
import { GEAR } from '/shared/fishing-gear.js';

let app = null, E = {}, view = null, ang = null, askedAt = 0, asking = false, storeAt = -1, tab = 'sell', busy = false;
let rack = null, selected = null, offer = { count: 0, paid: 0 };
const TABS = [['sell', '💰 Sell'], ['tackle', '🎣 Tackle'], ['bait', '🪱 Bait'], ['boat', '🚤 Boat'], ['dive','Dive'], ['skills', '⭐ Skills']];
const vc = n => fmtVc(Math.round(n * 100));   // (the gear's prices are in whole VC)

export function initStore(a) {
  app = a;
  app.dives=diveLocker(S.world?.worldId||'world');
  E.panel = document.getElementById('ui').appendChild(h('<div id="fishmarket" class="panel hidden" role="dialog" aria-label="Dock store"><div class="rp-head"><h3>🎣 Dock store</h3><button type="button" class="btn small" data-dex="1">📖 Fishdex</button><button type="button" class="btn small rp-x" aria-label="Close dock store">✕</button></div><div class="fm-top"></div><div class="seg fm-tabs"></div><div class="fm-body"></div></div>'));
  E.panel.querySelector('.rp-x').onclick = close;
  E.panel.addEventListener('click', onClick);
  (app.playerTargets ||= []).push(target);
  app.fishStore = {
    open, close, refresh: () => ask(true), boatKit: () => ang?.boatKit || {},
    get spear() { return !!(auth.account && ang?.dive?.have); },
    get handReady() { return ang==null || Array.isArray(ang.knives); },
    get knives() { return auth.account ? (ang?.knives || []).filter(g => g.have).map(g => g.id) : []; },
  };
  bus.on('auth',(me,last)=>{
    if (me?.account?.id!==last?.account?.id) { ang=view=selected=null; close(); }
    if (auth.account) loadAngler().catch(()=>{});
  });
  bus.on('msg:inv',()=>{if(auth.account)ask(true);});
  // what the boat takes when you board (its engine and anchor: server/play/angler.js boatKit)
  setTimeout(() => { if (auth.account) loadAngler().catch(() => {}); }, 4000);
}
/** The dock store the player is inside, or null. */
function storeOf(P) {
  if (!P || P.ctx < 0) return null;
  const B = S.world?.buildings?.[P.ctx >> 6];
  return B && B.tackle && !B.gone ? B : null;
}
async function loadAngler() {
  const owner = auth.account?.id, result = await getJSON('/api/fishing/angler');
  if (owner===auth.account?.id) ang = result;
  return ang;
}
let refreshPending = false;
async function ask(force = false) {
  if (force && asking) refreshPending = true;
  if (asking || (!force && performance.now() - askedAt < 8000)) return;
  asking = true; askedAt = performance.now();
  const owner = auth.account?.id;
  try {
    const result = await Promise.all([getJSON('/api/fishing/market'), getJSON('/api/fishing/angler')]);
    if (owner===auth.account?.id && !refreshPending) {
      [view, ang] = result;
      offer = quoteAll(catalog('sell',ang,view), view.terms.left);
    }
  } catch { view = view || null; }

  asking = false;
  if (refreshPending) { refreshPending=false; if (auth.account) return ask(true); }
  if (!E.panel.classList.contains('hidden')) render();
}
function target(P) {
  const B = storeOf(P);
  if (!B) { storeAt = -1; return null; }
  if (auth.account) {
    if (storeAt !== P.ctx >> 6) { storeAt = P.ctx >> 6; ask(true); } else ask();
  }
  const floor = S.world.levels?.[B.lv?.[P.ctx & 63]], items = floor?.items;
  if (items) {
    const p = toLocal(B,P.x,P.z);
    const current = app.inter?.foc;
    const e = displayAt(items, p.x, p.z, P.yaw-bRot(B), current?.displayItems===items ? current.displays : undefined);
    if (e && !floor.walls?.some(w=>segCross(p.x,p.z,e.it.x,e.it.z,w[0],w[1],w[2],w[3]))) {
      const section = e.section;
      const page = section==='lure' ? 'bait' : ['sell','bait','boat','dive'].includes(section) ? section : 'tackle';
      return { d: .12 + .35*e.d, html: esc(e.name) + ' <span class="dim">· ' + (section==='sell'?'sell catch':'shop display') + '</span>',
        act: () => open(page,e) };
    }
  }
  const n = view?.items.length, total = offer.paid;
  return { d: 1.2, html: n && total ? `Dock store <span class="dim">· sell your catch, ${fmtVc(total)}</span>` : 'Dock store <span class="dim">· tackle, bait, upgrades</span>', act: () => open(auth.account ? 'counter' : 'tackle') };
}
function open(t, display=null) {
  if (t!==tab || display || rack) selected=null;
  rack=display;
  if (t) tab=t;
  E.panel.querySelector('h3').textContent = rack?.name || '🎣 Dock store';
  E.panel.querySelector('.inv-grid')?.scrollTo(0,0);
  E.panel.querySelector('.fm-body').scrollTo(0,0);
  E.panel.classList.remove('hidden');
  render();
  E.panel.scrollTop=0;
  if (auth.account && !(t === 'counter' && asking)) ask(true);
}
function close() { E.panel.classList.add('hidden'); }

// ------------------------------------------------------------------ what it shows
function render() {
  const A = ang;
  // Pressing E can beat the arrival quote. Choose once it arrives, unless
  // the player has explicitly selected another tab in the meantime.
  if (tab === 'counter' && !asking) tab = view?.items.length ? 'sell' : 'tackle';
  E.panel.querySelector('.fm-tabs').innerHTML = TABS.map(([k, t]) => {
    const badge = k === 'sell' ? view?.items.length : k === 'skills' ? A?.points?.free : 0;
    return `<button type="button" class="btn small${tab === k ? ' on' : ''}" data-tab="${k}">${t}${badge ? ` <b class="fm-dot">${badge}</b>` : ''}</button>`;
  }).join('');
  E.panel.querySelector('.fm-top').innerHTML = A ? `<span>🎣 Fishing level <b>${A.level}</b></span>${A.vc != null ? `<span>🪙 <b>${fmtVc(A.vc)}</b></span>` : ''}${A.atStore ? `<span class="dim">at ${esc(A.atStore.name)}</span>` : '<span class="fm-away">Away from a store: buying waits for one</span>'}` : '';
  const body = E.panel.querySelector('.fm-body');
  const scroll = body.querySelector('.inv-grid')?.scrollTop || 0;
  const active = E.panel.contains(document.activeElement) ? document.activeElement?.dataset.product : null;
  if (tab==='dive') { body.innerHTML=diveView();return; }
  if (!auth.account) { body.innerHTML = '<p class="hint">Sign in to buy fishing gear or sell your catch.</p>'; return; }
  if (tab === 'counter' || (!view && !A)) { body.innerHTML = '<p class="hint">Loading…</p>'; return; }
  if (A && !A.open && tab !== 'sell') { body.innerHTML = '<p class="hint">The dock store is closed (the economy is off): everyone fishes with the starter kit.</p>'; return; }
  body.innerHTML = tab === 'skills' ? skills(A) : dockCards(tab,A,view,selected,rack?.section);
  const grid = body.querySelector('.inv-grid');
  if (grid) {
    grid.scrollTop = scroll;
    if (active) [...grid.children].find(b=>b.dataset.product===active)?.focus({preventScroll:true});
  }
}
function diveView() {
  // Only list animals already sighted; leave the other species as discoveries.
  const locker=app.dives;
  const guide=app.oceanLife?.fieldGuide().map(g=>
    `<div class="fm-row"><div class="fm-l"><b>${esc(g.title)} · ${g.seen.length}/${g.count}</b>
      <small>${esc(g.seen.join(' · '))}</small>${g.seen.length<g.count?'<small>'+esc(g.clue)+'</small>':''}</div></div>`).join('')||'';
  const rows=Object.entries(KITS).map(([id,k])=>`<div class="fm-row"><div class="fm-l"><b>${k.name}</b><small>${k.info}</small></div>
    <button class="btn small" data-loan="${id}" ${app.player?.diving || id===locker.id?'disabled':''}>${id===locker.id?'Equipped':id==='free'?'Return kit':'Borrow'}</button></div>`).join('');
  const records=Object.entries(locker.book).map(([id,c])=>speciesOf(id) && Number.isFinite(c?.best)?
    `<div class="fm-row"><b>${esc(speciesOf(id).name)}</b><span>${Number(c.n)} released · best ${c.best} cm</span></div>`:'').join('');
  const landed=Object.values(locker.landed).filter(r=>r&&Number.isFinite(r.best)).map(r=>
    `<div class="fm-row"><b>${esc((r.who?r.who+' · ':'')+r.label)}</b><span>${Number(r.n)} landed · best ${r.best} cm</span></div>`).join('');
  return `<h4>Dive fishing · Permanent gear</h4>
    <p class="hint">Scroll or hold <b>Q</b> for Weapons. Click, press a number, or use the arrow keys and Enter. Left click to attack · Right click to zoom or aim · <b>X</b> to cut the line · <b>B</b> to change view.</p>
    ${dockCards('dive',ang)}
    <p class="hint">Buy each piece separately at the dive display or dock counter. Buddies use their own wallets and gear.</p>${landed}
    <h4>Marina · Free loaners</h4><p class="hint">Choose on land or at the surface. The suit returns you to the surface at its pressure limit.</p>${rows}
    <h4>Free · Hands &amp; net</h4><p class="hint">Face a small fish and press <b>E</b> up close to catch it by hand with fists selected. Farther away, use the net. Swim slowly and avoid large predators.</p>
    ${records||'<p class="hint">No catches yet.</p>'}<p class="hint">Signed-in catches and parts go to the catcher’s inventory. Use Sell at a dock store. Rare, dangerous and deep-water catches pay more. Your personal length log stays on this device.</p>
    <h4>Dive buddies</h4><p class="hint">Bring a follower into the water from shore, or stop a boat and jump in together. Select their portrait → Dive buddy, or try “buy a Reef knife” at the counter, then “dive with me”, “draw your Reef knife”, “use your fists”, “arm”, “use your net”, “cut the line”, “surface” or “get back on the boat”. Each keeps their own catch.</p>
    <h4>Dive log</h4><p class="hint">Keep an animal in view to log a sighting. Follow the vault arrow at the surface to find the entrance below.</p>${guide}`;
}
function skills(A) {
  if (!A) return '<p class="hint">Loading…</p>';
  const P = A.points;
  return `<p class="hint">One skill point a fishing level. <b>${P.free}</b> to spend (${P.spent} of ${P.total} spent).</p>
    ${A.skills.map(s => `<div class="fm-row"><div class="fm-l"><b>${s.icon} ${esc(s.name)} <span class="fm-pips">${Array.from({ length: A.skillMax }, (_, k) => `<i class="${k < s.rank ? 'on' : ''}"></i>`).join('')}</span></b><small class="dim">${esc(s.blurb)}</small></div>
      <div class="fm-r">${s.rank >= A.skillMax ? '<span class="fm-on">✔ Top rank</span>' : `<button type="button" class="btn small${P.free ? ' primary' : ''}" data-skill="${s.id}"${P.free ? '' : ' disabled'}>+1</button>`}</div></div>`).join('')}
    ${P.spent ? `<div class="rr-acts"><button type="button" class="btn small" data-respec="1"${A.atStore ? '' : ' disabled'}>↺ Fresh start · ${vc(A.respec)}</button></div><p class="hint">A fresh start gives every point back to spend again (at a dock store).</p>` : ''}`;
}

// ------------------------------------------------------------------ what the buttons do
async function onClick(e) {
  const t = e.target.closest('button'); if (!t || busy || t.disabled) return;
  if(t.dataset.loan){
    if(app.dives.select(t.dataset.loan,app.player)){
      app.toast(app.dives.gear.name+' · '+app.dives.gear.limit+' m', 'good',2000);
      close();
    }
    return;
  }
  if (t.dataset.product) {
    selected=t.dataset.product; render();
    if (matchMedia('(max-width:719px)').matches) E.panel.querySelector('.inv-card')?.scrollIntoView({block:'nearest'});
    return;
  }
  if (t.dataset.tab) { open(t.dataset.tab); return; }
  if (t.dataset.dex) { close(); app.fishdex?.open(); return; }
  if (t.dataset.sell || t.dataset.stack) {
    const stack = t.dataset.stack;
    if (t.dataset.sell) {
      if (view.items.some(s=>!s.price)) { app.toast('Select a priced stack to sell separately.'); return; }
      if (!confirm(`Sell fish, finds and harvested parts for ${fmtVc(offer.paid)}? Unsold pieces stay in your inventory.`)) return;
    }
    busy=true;
    try { await sell(stack); } finally { busy=false; }
    return;
  }
  const call = async (path, body, said) => {
    const owner = auth.account?.id;
    busy = true;
    try {
      const r = await post(path, body);
      if (owner===auth.account?.id) {
        ang = r.view || (r.points ? r : ang);
        if (said) app.toast(said(r), 'good', 2600);
        app.inventory?.refresh?.(); app.econ?.refresh?.();
      }
    }
    catch (err) { app.toast(err.message, 'bad', 3500); }
    busy = false; render();
  };
  if (t.dataset.buy) await call('/api/fishing/buy', { kind: t.dataset.buy, id: t.dataset.id, packs: Number(t.dataset.packs || 1) }, r => `🛒 ${r.bought} — in your inventory`);
  else if (t.dataset.use) await call('/api/fishing/use', { [GEAR[t.dataset.use]?.id?.split('_')[0] || 'rod']: t.dataset.use }, () => `🎣 Fishing with the ${GEAR[t.dataset.use]?.name || 'new tackle'} now`);
  else if (t.dataset.leader) await call('/api/fishing/use', { leader: t.dataset.leader === '1' });
  else if (t.dataset.skill) await call('/api/fishing/skill', { id: t.dataset.skill });
  else if (t.dataset.respec) { if (confirm(`A fresh start for your skills costs ${vc(ang?.respec || 0)}. Every point comes back to spend again.`)) await call('/api/fishing/respec', {}, () => '↺ Your skill points are back to spend'); }
}
async function sell(stack) {
  let r;
  const owner = auth.account?.id;
  try { r = await post('/api/fishing/sell', stack ? {stacks:[Number(stack)]} : {}); }
  catch (err) { app.toast(err.message, 'bad', 3500); return; }
  if (auth.account?.id!==owner) return;
  app.toast(`💰 +${fmtVc(r.paid)} from the fish market${r.capped ? ' · Unsold pieces kept' : ''}`, 'good', 3500);
  app.econ?.refresh?.(); app.profile?.refresh?.();
  await ask(true);
  app.inventory?.refresh?.();
}
