// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The catalog is read-only; only fish-store.js handles the actual transactions. Server market prices are
// in hundredths, but the gear catalog lists whole coins. Normalize once before displaying any quote.
import { itemImage } from '../ui/item-art.js';
import { esc } from '../core/util.js';
import { saleQty, zoneLabel } from '../../../shared/catch-prices.js';
import { itemOf, pieceLabel, CAT_BY_ID } from '../../../shared/items.js';
import { GEAR, DIVE_GEAR, LURE_BY_ID } from '../../../shared/fishing-gear.js';
import { fmtVc } from '../../../shared/play.js';

const kindName = { rod:'Rod', reel:'Reel', line:'Line', hook:'Hook', leader:'Leader' };
const niceWater = { sea:'Sea', lake:'Lake', both:'Lake & sea' };
function stats(g, type) {
  switch (type) {
    case 'rod': return `${g.reach} m cast · lifts up to ${g.maxKg} kg · ${g.win} s to set the hook`;
    case 'reel': return `${g.speed} m/s · ${g.drag} kg drag · ${g.cap} m of line`;
    case 'line': return `Breaks at ${Math.round(g.kgf*2.2046)} lb (${g.kgf} kg)`;
    case 'hook': return `${g.sharp>1?'+'+Math.round((g.sharp-1)*100)+'% time to set · ':''}${g.hold<1?'Thrown easily':g.hold>=1.2?'Holds very well':'Holds well'} · straightens at ${g.strength} kg`;
    default: return 'Fish see the line less: more bites';
  }
}
function tackle(g) {
  const type = g.id.split('_')[0];
  return { ...g, type, key:'gear:'+g.id, label:kindName[type], info:stats(GEAR[g.id] || g, type), price:100*g.price,
    status:g.using?'Equipped':g.have?'Owned':'' };
}
function bait(g) {
  const def = LURE_BY_ID[g.id];
  return { ...g, type:'lure', key:'lure:'+g.id, label:def?.bait?'Bait':'Lure', price:100*g.price,
    info:`${niceWater[g.water]} · ${def?.depth?.join('–')} m · ${g.pack} per pack · ${g.have} in bag` };
}
function upgrade(g) {
  return { ...g, type:'boat', key:'boat:'+g.id, label:'Boat upgrade', price:g.next ? g.next.price*100 : 0,
    level:g.next?.level, locked:g.next?.locked, status:g.next?'':'Max level',
    info:`Now: ${g.value} ${g.unit}${g.next?' → '+g.next.value+' '+g.unit:''}` };
}
export function catalog(tab, a, view) {
  if (tab==='dive') return DIVE_GEAR.map(g => {
    const quote = [a?.dive, ...(a?.knives || [])].find(x => x?.id === g.id);
    return { ...g, type:'dive', key:'gear:'+g.id, price:100*(quote?.price ?? g.price),
      status:quote?.have ? 'Owned' : '', locked:quote?.locked, available:!!(quote && a.open) };
  });
  if (tab==='sell') return (view?.items || []).map(x=>{
    const d=itemOf(x.item);
    const detail = d && x.attrs?.cm ? pieceLabel(d,x.attrs).replace(d.name+' — ','') : '';
    const qty = x.qty > 1 ? x.qty + ' × ' + fmtVc(x.price) : '';
    const origin = zoneLabel(x.attrs?.zone);
    const label = d ? CAT_BY_ID[d.cat].label + ' · ' + d.rarity : 'Your catch';
    return { key:x.item, id:String(x.stack), name:d?.name || x.item, label, type:'sell', qty:x.qty, unit:x.price, price:x.price*x.qty,
      info:[detail,qty,origin,x.limited && 'Offer capped at the daily limit'].filter(Boolean).join(' · '), blurb:d?.desc };
  });
  if (!a) return [];
  if (tab==='bait') return a.lures.map(bait);
  if (tab==='boat') return a.boat.map(upgrade);
  return [...a.rods, ...a.reels, ...a.lines, ...(a.hooks||[]), a.leader].map(tackle);
}
// Follow server order; never round a piece down to fit the allowance.
export function quoteAll(products, left) {
  let paid=0, count=0;
  for (const p of products) {
    const n=saleQty(p.qty,p.unit,left-paid);
    if (n) { paid+=n*p.unit; count++; }
  }
  return {paid,count};
}
function action(p,a,view) {
  if (p.type==='sell') {
    if (!view.atStore) return '<span class="dim">Visit a dock store to sell.</span>';
    if (!p.unit) return '<span class="dim">No current offer</span>';
    const n=saleQty(p.qty,p.unit,view.terms.left);
    if (!n) return '<span class="dim">Over today’s remaining sales limit</span>';
    const what=n<p.qty ? n+' of '+p.qty : p.qty>1 ? 'stack' : 'this';
    return `<button type="button" class="btn primary" data-stack="${esc(p.id)}">Sell ${what} · ${fmtVc(n*p.unit)}</button>`;
  }
  if (p.type==='leader' && p.have) return `<button type="button" class="btn" data-leader="${p.using?0:1}">${p.using?'Turn off':'Turn on'}</button>`;
  if (p.status) return p.using || p.type==='boat' || p.type==='dive' ? `<span class="fm-on">${p.status}</span>` : `<button type="button" class="btn primary" data-use="${esc(p.id)}">Equip</button>`;
  if (p.locked) return `<span class="dim">🔒 Requires fishing level ${p.level}</span>`;
  const kind = p.type==='boat'?'boat':p.type==='lure'?'lure':'gear';
  const enough = n=>a.vc==null || a.vc>=n*p.price;
  const buy = n=>`<button type="button" class="btn ${n===1?'primary':''}" data-buy="${kind}" data-id="${esc(p.id)}" data-packs="${n}"${a.atStore && p.available!==false && enough(n)?'':' disabled'}>${n===5?'Five packs':kind==='boat'?'Upgrade':'Buy'} · ${fmtVc(p.price*n)}</button>`;
  return (a.vc==null || !a.atStore?'':`<small>${enough(1)?'After purchase':'Short by'} <b>${fmtVc(Math.abs(a.vc-p.price))}</b></small>`)+buy(1)+(kind==='lure'?buy(5):'');
}
// Reuse prices, locks, owned/equipped state and payment controls from the full catalog.
export function onDisplay(products, section) {
  if (section==='lure') return products.filter(g=>!LURE_BY_ID[g.id]?.bait);
  if (['rod','reel','line','hook'].includes(section))
    return products.filter(g=>g.type===section || (section==='line' && g.type==='leader'));
  return products;
}
export function dockCards(tab,a,view,id,section) {
  if (tab==='dive') {
    // All three permanent pieces have independent actions; none equips a rod.
    return `<div class="fm-dive">${catalog(tab,a).map(g=>`<div class="inv-card" data-gear="${g.id}">
      ${itemImage(g.key)}<h4>${esc(g.name)}</h4><p class="inv-desc">${esc(g.blurb)}</p>
      <div class="fm-purchase">${action(g,a||{},view)}</div></div>`).join('')}</div>`;
  }
  const sell=tab==='sell';
  if (sell ? !view : !a) return '<p class="hint">Loading…</p>';
  if (sell && !view.terms?.on) return '<p class="hint">The fish market is closed.</p>';
  const products=onDisplay(catalog(tab,a,view),section);
  const p=products.find(g=>g.id===id) || (section && !sell && products.find(g=>!g.status && !g.locked)) || products[0];
  if (!p) return '<p class="hint">Nothing to sell. Bring fish, finds or harvested parts from a trip or dive.</p>';
  const cards=products.map(g=>`<button type="button" class="inv-tile${p===g?' on':''}" data-product="${esc(g.id)}" aria-pressed="${p===g}">
    ${itemImage(g.key)}<b>${esc(g.name)}</b>
    <small>${g.status || (g.locked?'🔒 Lv '+g.level+' · ':'') + fmtVc(g.price)}</small>
    ${sell&&g.info?`<small class="dim">${esc(g.info)}</small>`:''}</button>`).join('');
  const info={tackle:'Select a rod, reel, line or hook to compare. Equip owned gear before your trip. A leader can be switched on or off.',
    bait:'Bait is consumed on a bite. Lures last until the line snaps.',boat:'Upgrades apply to every boat you take out, at any dock.'};
  let footer=`<p class="hint">${info[tab] || ''}</p>`;
  if (tab==='tackle' && section) footer='<p class="hint">Select a piece to buy or equip. Choose Tackle to see all gear.</p>';
  if (sell) {
    const {paid,count}=quoteAll(products,view.terms.left);
    const all=products.every(p=>p.unit>0) && paid===products.reduce((n,p)=>n+p.price,0);
    footer=`<div class="fm-summary"><span>Market rate ${view.terms.pct}% · Today’s remaining limit ${fmtVc(view.terms.left)}</span>
      ${view.atStore&&products.length>1&&count?`<button type="button" class="btn" data-sell="1">Sell ${all?'all':count===products.length?'to limit':count+' of '+products.length} · ${fmtVc(paid)}</button>`:''}</div>`;
  }
  return `<div class="inv-main"><div class="inv-grid">${cards}</div><div class="inv-card" tabindex="-1">
    <small class="item-kicker">${p.label}${p.level?' · Level '+p.level:''}${p.tier?' · Tier '+p.tier:''}</small>
    ${itemImage(p.key)}<h4>${esc(p.name)}</h4>
    <p class="inv-desc">${esc(p.blurb)}</p>
    ${p.info?`<p class="fm-spec">${esc(p.info)}</p>`:''}
    <div class="fm-purchase">${action(p,a,view)}</div></div></div>${footer}`;
}
