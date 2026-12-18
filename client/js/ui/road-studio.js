// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Road cross-section and junction editor. The diagram is north-up and is
// built from the same directed lane identifiers used by the traffic graph.
import { S } from '../core/state.js';
import { esc } from '../core/util.js';
import { DEFAULT_ROAD_PROFILES as profiles } from '/shared/roads.js';
import { cityJunction } from '/shared/city-roads.js';
import { isThrough } from '/shared/city-control.js';
import { junctionLanes, defaultExits, controlAt, layoutKey } from '/shared/road-flow.js';

export const TYPES = ['country', 'two-lane', 'two-lane-shoulder', 'avenue-4', 'one-way', 'ramp', 'highway-4', 'highway-6'];
export const typeOptions = id => TYPES.filter(t => S.world?.roadStudio || !(profiles[t].oneWay || profiles[t].highway)).map(t => `<option value="${t}"${id === t ? ' selected' : ''}>${esc(profiles[t].label)}</option>`).join('');
export function settingsHtml(rec) {
  return `<div class="rs-settings">
    <label class="row">Road type <select class="itype">${typeOptions(rec.profile)}</select></label>
    <div class="rs-xsec"></div>
    <div class="row"><label class="rs-mph">Speed <input class="rs-speed" type="number" min="10" max="80" step="1" value="${rec.speedMph ?? ''}"> mph</label>
    <button type="button" class="btn sm rs-reverse" aria-pressed="${!!rec.reverse}">⇄ Reverse</button></div>
    <label class="row rs-elev">Crossings <select class="rs-level"><option value="ground">Ground · connect</option><option value="flyover"${rec.flyover ? ' selected' : ''}>Flyover · cross above</option></select></label>
    <p class="hint rs-note"></p></div>`;
}
export function setupSettings(root, rec, changed) {
  const find = s => root.querySelector(s), type = find('.itype'), rev = find('.rs-reverse'), speed = find('.rs-speed'), level = find('.rs-level');
  // A browser can refresh against an older, still-running world process.
  if (!S.world?.roadStudio) find('.rs-mph').closest('.row').classList.add('hidden');
  const read = () => {
    const profile = type.value, p = profiles[profile];
    return { profile, reverse: !!p.oneWay && rev.getAttribute('aria-pressed') === 'true',
      speedMph: speed.value === '' ? null : Number(speed.value),
      flyover: !!p.highway && level.value === 'flyover' };
  };
  function update() {
    const { profile, reverse, flyover } = read(), p = profiles[profile];
    if (!p.highway) level.value = 'ground';
    rev.classList.toggle('hidden', !p.oneWay);
    rev.classList.toggle('on', reverse);
    rev.textContent = reverse ? '← Reversed' : '→ Forward';
    rev.title = 'Reverse the direction of traffic';
    find('.rs-elev').classList.toggle('hidden', !p.highway || rec.level != null || !!rec.closed);
    speed.placeholder = Math.round(p.speedLimit / .44704);
    const n = p.oneWay || p.lanes.length * 2;
    const arrows = Array.from({ length: n }, (_, i) => `<span${!p.oneWay && i === n/2 ? ' class="divide"' : ''}>${(p.oneWay ? reverse : i < n / 2) ? '↓' : '↑'}</span>`).join('');
    find('.rs-xsec').innerHTML = `<div class="rs-lanes" aria-hidden="true">${arrows}</div><div>${n} lane${n > 1 ? 's' : ''} · ${Math.round(2 * p.outerHalf / 304800)} ft wide</div>`;
    find('.rs-note').textContent = flyover ? 'Ends connect at ground level. Leave a long run-up on each side of the lower road.' :
      p.oneWay ? (reverse ? 'Traffic runs from the last point to the first.' : 'Traffic runs from the first point to the last.') : p.description;
  }
  rev.onclick = () => { rev.setAttribute('aria-pressed', rev.getAttribute('aria-pressed') !== 'true'); update(); changed(read()); };
  type.onchange = () => { rev.setAttribute('aria-pressed', 'false'); update(); changed(read()); };
  level.onchange = speed.onchange = () => { update(); changed(read()); };
  update();
  return () => {
    if (!speed.reportValidity()) return null;
    return read();
  };
}

const compass = a => ['E','SE','S','SW','W','NW','N','NE'][(8 + Math.round(a.angle / (Math.PI / 4))) % 8];
const label = a => `${compass(a.arm)} · ${esc(a.name)} · ${a.i + 1}`;
const position = (lane, r) => {
  const a = lane.arm, o = lane.offset;
  return [r * a.dirX - o * a.dirZ, r * a.dirZ + o * a.dirX];
};
export function junctionInspector(el, net, j, show, save, done) {
  const { incoming, outgoing } = junctionLanes(net, j);
  if (!incoming.length || !outgoing.length) {
    el.innerHTML = '<p class="hint">This junction needs both incoming and outgoing traffic. Reverse a one-way road in Edit.</p>';
    return;
  }
  const rule = controlAt(net, j), links = new Map((rule?.links || []).map(l => [l.from, l.to.slice()]));
  const city = cityJunction(j);
  let src = incoming[0];
  const title = [...new Set(j.arms.map(a => net.get(a.id).name || a.id))].map(esc).join(' × ');
  el.innerHTML = `<h4>${title}</h4>
    ${city ? '<p class="rs-protected">Protected city junction · crosswalks and lots locked</p>' : ''}
    <label class="row">Control <select class="rs-control">
    <option value="auto">Automatic</option><option value="signal">Traffic lights</option>
    <option value="stop">All-way stop</option><option value="priority">Stop on side roads</option></select></label>
    ${city ? `<label class="row rs-bias-row">Timing <select class="rs-bias"><option value="balanced">Balanced</option><option value="streets">Longer E–W green</option><option value="avenues">Longer N–S green</option><option value="left">Longer left arrows</option></select></label>
    <p class="hint rs-cycle"></p>` : ''}
    <div class="rs-diagram"></div>
    <label class="row">From <select class="rs-in">${incoming.map(a => `<option value="${esc(a.key)}">${label(a)}</option>`).join('')}</select></label>
    <p class="hint">Choose an incoming lane, then toggle its exits. Lanes count from the driver’s left. North is up.</p>
    <div class="rs-outs"></div>
    <div class="row"><button class="btn sm rs-reset">Reset lane</button><button class="btn sm rs-auto">Reset all</button></div>
    <div class="row"><button class="btn rs-save">Apply traffic</button><button class="btn rs-done">Done</button></div>`;
  const q = s => el.querySelector(s), control = q('.rs-control'), from = q('.rs-in'), box = q('.rs-outs'), graph = q('.rs-diagram');
  control.value = rule?.mode || 'auto';
  const bias = q('.rs-bias');
  if (city) {
    bias.value = rule?.bias || 'balanced';
    control.onchange = () => {
      q('.rs-bias-row').classList.toggle('hidden',control.value!=='signal');
      q('.rs-cycle').textContent = ['stop','priority'].includes(control.value) ?
        'Phased stops: stop first, then go on flashing red when clear. Solid red protects crossing traffic and walkers.' :
        'The walk phase stays fixed. Through lanes stay open; you can change turns.';
    };
    control.onchange();
  }
  function render() {
    const exits = links.get(src.key) || defaultExits(src, outgoing);
    const candidates = outgoing.filter(d => src.arm !== d.arm);
    const valid = [...links.values()].every(to => to.length);
    q('.rs-save').disabled = !valid;
    q('.rs-reset').disabled = !links.has(src.key);
    box.innerHTML = candidates.map(b => `<button class="btn sm ${exits.includes(b.key) ? 'on' : ''}" data-out="${esc(b.key)}" ${city && isThrough(src,b) && exits.includes(b.key) && defaultExits(src,outgoing).includes(b.key) ? 'disabled title="Protected through lane"' : ''} aria-pressed="${exits.includes(b.key)}">${exits.includes(b.key) ? '✓' : '＋'} ${label(b)}</button>`).join('') +
      (valid ? '' : '<p class="hint bad">Keep an exit for each edited lane.</p>');
    const arm = a => {
      const w = net.profileOf(a.id).carriageHalf / 1e6;
      return `<path d="M0 0L${a.dirX * 39} ${a.dirZ * 39}" stroke="#394961" stroke-width="${2*w}"/>`;
    };
    const route = b => `<path d="M${position(src,31)} C${position(src,9)} ${position(b,9)} ${position(b,31)}" stroke="#50e4c8" stroke-width="1.2" fill="none"/>`;
    const dot = (l, isIn) => {
      const color = isIn ? l === src ? '#ffc367' : '#a4b9d3' : exits.includes(l.key) ? '#50e4c8' : '#66768b';
      const [x,z] = position(l, 31);
      return `<g data-${isIn ? 'in' : 'out'}="${esc(l.key)}"><title>${isIn ? 'From' : 'To'} ${label(l)}</title><circle cx="${x}" cy="${z}" r="1.68" stroke="#101f33" stroke-width=".35" fill="${color}"/><path d="M-1.1 .6L0 -.6L1.1 .6" transform="translate(${x} ${z}) rotate(${l.arm.angle*180/Math.PI+(isIn ? -90 : 90)})" stroke="#0c192c" fill="none" stroke-width=".5"/></g>`;
    };
    graph.innerHTML = `<svg viewBox="-40 -39 80 78" aria-label="Lane connections, north up">${j.arms.map(arm).join('')}${candidates.filter(b => exits.includes(b.key)).map(route).join('')}${incoming.map(a => dot(a,true)).join('')}${candidates.map(b => dot(b,false)).join('')}<text x="-37" y="-32" fill="white" font-size="4">N ↑</text></svg>`;
    show(src, candidates.filter(b => exits.includes(b.key)));
  }
  const choose = key => { src = incoming.find(l => l.key === key); from.value = key; render(); };
  function toggle(key) {
    const exits = new Set(links.get(src.key) || defaultExits(src, outgoing));
    if (city && exits.has(key) && defaultExits(src,outgoing).includes(key) && isThrough(src,outgoing.find(b=>b.key===key))) return;
    if (exits.has(key)) exits.delete(key); else exits.add(key);
    links.set(src.key, [...exits]); render();
  }
  graph.onclick = box.onclick = e => {
    const data = e.target.closest('[data-in],[data-out]')?.dataset;
    if (data?.in) choose(data.in);
    if (data?.out) toggle(data.out);
  };
  from.onchange = () => choose(from.value);
  q('.rs-reset').onclick = () => { links.delete(src.key); render(); };
  q('.rs-auto').onclick = () => { links.clear(); control.value = 'auto'; if (city) { bias.value='balanced'; control.onchange(); } render(); };
  q('.rs-done').onclick = done;
  q('.rs-save').onclick = () => save({ op: 'road.control', key: j.key, layout: layoutKey(net,j), mode: control.value,
    ...(city && control.value==='signal' ? {bias:bias.value} : {}),
    links: [...links].map(([from, to]) => ({ from, to })) });
  render();
}
