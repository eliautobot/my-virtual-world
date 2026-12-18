// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Roads section of the edit dock (WP4.4, wp4-world-spec.md §3, DECISIONS E25): administrators draw roads beyond the
// city — straight legs joined by curves — of a chosen road type, snapping to existing roads, road ends and the city's
// street ends; they select a road to rename it, change its type, move its points or remove it. Every change goes
// through /api/edit (road.set / road.del): the server checks it and says why in words, journals it (undo/redo) and
// sends it to everyone. Roads are selected and changed only with Edit roads switched on (handles sized for fingers and kept
// the same size on screen; drag a '+' between two points to add one, tap a point to remove it). With a road selected,
// administrators make lots beside it in the Lots section (ui/lot-tools.js; all along it, both sides, to start with).
import * as THREE from 'three';
import { S, bus } from '../core/state.js';
import { h, esc, isTouch } from '../core/util.js';
import { auth } from '../core/auth.js';
import { post } from '../core/net.js';
import { RoadNetwork, alignmentGeometry, checkAlignment, samplePolyline, pointAt, project, DEFAULT_ROAD_PROFILES } from '/shared/roads.js';
import { mToUm, formatFt } from '/shared/units.js';
import { makeGrid } from '/shared/city.js';
import { gridLayout, gridLevel } from '/shared/road-grid.js';
import { cityFrontages } from '/shared/city-frontage.js';
import { cityProfileFor, cityRoads, worldRoads, protectedStreets, isCityRoad, cityJunction } from '/shared/city-roads.js';
import { normalizeStation, checkStation, KIOSK } from '/shared/stations.js';

import { fitRoad, simplifyStroke } from '/shared/road-sketch.js';
import { connectorPoints } from '/shared/lane-graph.js';
import { editable, controlAt } from '/shared/road-flow.js';
import { junctionInspector, settingsHtml, setupSettings } from './road-studio.js';

const CURVE = { country: 120, 'two-lane': 45, 'two-lane-shoulder': 60, 'avenue-4': 45, 'one-way': 45, 'highway-4': 220, 'highway-6': 240, ramp: 75 };
const SNAP = 14;            // m: snapping reach to roads, road ends and the city's street ends
const handlePx = () => (isTouch() ? 34 : 18);   // px: grabbing a point handle (a fingertip on touch screens)
const HANDLE_SCREEN = 0.014;                       // a handle's size against its distance from the camera
const FT = 0.3048;
const R = { tool: null, stroke: null, method: 'smooth', options: {}, junction: null, edit: false, profile: 'country', pts: [], cursor: null, sel: null, selPt: -1, drag: null, lastClick: { t: 0, x: 0, y: 0 }, busy: false, snapAng: localStorage.getItem('mvw.roadSnap') === '1' };
// The grid layout tool (2026-10-13, the product owner: "lay out the entire roadway system in a grid … leaving space for lots"):
// roads each way, the lots between them, the lot size, a turn; it follows the pointer until clicked in place.
// Its roads are flat, all at one level, and the land across the whole grid is levelled to it (2026-10-14: "make sure the
// terrain is adjusted so that the roadways are flat" — shared/island-build.js gridPads); it can make the lots too.
const GRID = { ns: 4, ew: 4, lotsX: 3, lotsZ: 2, lotFt: 100, rot: 0, name: 'Grid', lots: true, zoning: 'residential', at: null, pinned: null, why: null, plan: null };
const GRID_ZONES = ['residential', 'mixed', 'commercial', 'industrial', 'civic', 'agricultural'];
const PRESETS = { 'Small town': [3, 3, 3, 2], 'Town': [5, 4, 3, 2], 'City': [8, 7, 3, 2], 'Big city': [14, 12, 3, 2], 'Farmland': [4, 4, 6, 6] };
let app = null, cam = null, E = {}, net = null, ghost = null, ptr = { x: 0, y: 0, moved: false, shift: false };

export function init(a) {
  app = a; cam = a.cam;
  const slot = a.docks && a.docks.slot('l:roads');
  if (!slot) return;
  slot.appendChild(h(`<div class="roads">
    <div class="rs-tools">
      <button type="button" class="btn draw">Draw</button><button type="button" class="btn redit">Edit</button>
      <button type="button" class="btn rtraffic">Traffic</button><button type="button" class="btn rgrid">Grid</button>
    </div>
    ${S.world?.roadStudio ? '' : '<p class="hint">Highways, speed limits and junction controls need the server update. Refresh after restart.</p>'}
    <div class="rs-builder">
      <div class="rs-spec">${settingsHtml(R)}</div>
      <div class="rs-shape">
        <div class="rs-methods">${['Straight','Smooth','Freehand'].map(m => `<button type="button" class="btn sm" data-method="${m.toLowerCase()}">${m}</button>`).join('')}</div>
        <label class="row rs-radius">Bend radius (ft) <input type="number" min="1" max="10000" step="1" class="rs-radius-val" placeholder="Auto"></label>
        <div class="row"><button type="button" class="btn sm rsnap" title="Hold Shift to switch angle snap">Snap 45° / 90°</button>
          <label class="rs-loop"><input type="checkbox"> Close loop</label></div>
      </div>
    </div>
    <label class="row namerow hidden">Name <input class="rname" maxlength="60" value="New Road"></label>
    <div class="row rs-actions"><button type="button" class="btn sm undo hidden">Undo point</button> <button type="button" class="btn finish hidden">Build</button> <button type="button" class="btn sm cancel hidden">Cancel</button></div>
    <button class="btn sm hidden rs-map" type="button">Show map</button>
    <p class="hint status" role="status" aria-live="polite"></p>
    <div class="inspector hidden"></div>
    <div class="gridbox hidden">
      <p class="hint">A grid of roads with room for lots between them. Pick a size, then move it over the map and click to put it there; ✔ Build makes it (one undo).</p>
      <div class="row gpresets">${Object.keys(PRESETS).map(k => `<button type="button" class="btn sm gpre" data-p="${esc(k)}">${esc(k)}</button>`).join(' ')}</div>
      <label class="row">Roads running north–south <input class="gin" data-k="ns" type="number" min="2" max="25" step="1"></label>
      <label class="row">Roads running east–west <input class="gin" data-k="ew" type="number" min="2" max="25" step="1"></label>
      <label class="row">Lots between roads, east–west <input class="gin" data-k="lotsX" type="number" min="1" max="20" step="1"></label>
      <label class="row">Lots between roads, north–south <input class="gin" data-k="lotsZ" type="number" min="1" max="20" step="1"></label>
      <label class="row">Lot size (ft) <input class="gin" data-k="lotFt" type="number" min="30" max="400" step="10"></label>
      <label class="row">Turn (°) <input class="gin" data-k="rot" type="number" min="-180" max="180" step="5"> <button type="button" class="btn sm grot" data-d="-15">↺</button> <button type="button" class="btn sm grot" data-d="15">↻</button></label>
      <label class="row">Name the roads <input class="gname" maxlength="40"></label>
      <label class="row"><input type="checkbox" class="glots"> Make the lots too, zoned <select class="gzone">${GRID_ZONES.map(z => `<option value="${z}">${z[0].toUpperCase() + z.slice(1)}</option>`).join('')}</select></label>
      <p class="hint gsum"></p>
      <div class="row"><button type="button" class="btn gbuild" disabled>✔ Build the grid</button> <button type="button" class="btn gcancel">✕ Close</button></div>
    </div>
    <details class="rs-rail"><summary>Subway stations</summary>
    <div class="row"><button type="button" class="btn placest">🚇 Place a subway station</button></div>
    <div class="stlist"></div></details></div>`));
  E = { root: slot.querySelector('.roads'), traffic: slot.querySelector('.rtraffic'),
    builder: slot.querySelector('.rs-builder'), radius: slot.querySelector('.rs-radius-val'), loop: slot.querySelector('.rs-loop input'), draw: slot.querySelector('.draw'), finish: slot.querySelector('.finish'), cancel: slot.querySelector('.cancel'),
    namerow: slot.querySelector('.namerow'), name: slot.querySelector('.rname'), insp: slot.querySelector('.inspector'), status: slot.querySelector('.status'),
    placest: slot.querySelector('.placest'), stlist: slot.querySelector('.stlist'), edit: slot.querySelector('.redit'), undo: slot.querySelector('.undo'),
    grid: slot.querySelector('.rgrid'), snap: slot.querySelector('.rsnap'), gbox: slot.querySelector('.gridbox'), gsum: slot.querySelector('.gsum'), gbuild: slot.querySelector('.gbuild'), gname: slot.querySelector('.gname') };
  E.map = E.root.querySelector('.rs-map');
  E.map.onclick = () => app.docks.open('left', false);
  E.traffic.disabled = !S.world?.roadStudio;
  E.traffic.onclick = () => { if (R.edit && R.traffic) setEdit(false); else { setEdit(true, true); } };
  E.read = setupSettings(E.builder, R, opts => { R.options = opts; setProfile(opts.profile); });
  E.radius.oninput = E.loop.onchange = () => { syncTools(); if (R.tool === 'draw') drawGhost(); };
  for (const b of E.builder.querySelectorAll('[data-method]')) b.onclick = () => {
    if (R.pts.length && !confirm('Discard this sketch and change drawing tools?')) return;
    R.method = b.dataset.method; R.stroke = null; R.pts = []; R.cursor = null;
    if (R.tool !== 'draw') startDraw(); else { clearGhost(); syncTools(); hintDraw(); }
  };
  E.snap.onclick = () => { R.snapAng = !R.snapAng; localStorage.setItem('mvw.roadSnap', R.snapAng ? '1' : '0'); E.snap.classList.toggle('on', R.snapAng); if (R.tool === 'draw') { ptr.moved = true; } };
  E.snap.classList.toggle('on', R.snapAng);
  E.grid.onclick = () => (R.tool === 'grid' ? stopGrid() : startGrid());
  for (const inp of slot.querySelectorAll('.gin')) { inp.value = GRID[inp.dataset.k]; inp.oninput = () => { const v = Number(inp.value); if (Number.isFinite(v)) { GRID[inp.dataset.k] = v; gridChanged(); } }; }
  for (const b of slot.querySelectorAll('.gpre')) b.onclick = () => { const [ns, ew, lx, lz] = PRESETS[b.dataset.p]; Object.assign(GRID, { ns, ew, lotsX: lx, lotsZ: lz }); syncGridInputs(); gridChanged(); };
  for (const b of slot.querySelectorAll('.grot')) b.onclick = () => turnGrid(Number(b.dataset.d));
  E.gname.value = GRID.name; E.gname.oninput = () => { GRID.name = E.gname.value; };
  { const c = slot.querySelector('.glots'), z = slot.querySelector('.gzone'); c.checked = GRID.lots; z.value = GRID.zoning; c.onchange = () => { GRID.lots = c.checked; gridChanged(); }; z.onchange = () => { GRID.zoning = z.value; }; }
  E.gbuild.onclick = () => buildGrid();
  slot.querySelector('.gcancel').onclick = () => stopGrid();
  E.edit.onclick = () => setEdit(!R.edit || R.traffic);
  E.undo.onclick = undoSketch;
  E.placest.onclick = () => (R.tool === 'station' ? stopDraw('') : startStation());
  bus.on('stations', listStations); listStations();

  E.draw.onclick = () => startDraw();
  E.finish.onclick = () => finishDraw();
  E.cancel.onclick = () => stopDraw('');
  setProfile(R.profile);
  say('Draw outside the original city grid. Snap to its street ends or to other island roads.');
  ghost = new THREE.Group(); ghost.name = 'road-ghost'; ghost.renderOrder = 5; a.stage.scene.add(ghost);
  // Road drawing comes before the building tools (which also listen in Build mode) while it is active.
  app.hooks.click.unshift(onClick); app.hooks.key.unshift(onKey); app.hooks.hover.unshift(() => R.tool === 'draw' || R.tool === 'station' || R.tool === 'grid' || R.edit || !!R.drag);
  app.roadsActive = () => R.tool === 'draw' || R.tool === 'station' || R.tool === 'grid' || R.edit || !!R.drag;
  const canvas = a.stage.renderer.domElement;
  canvas.addEventListener('pointerdown', beginStroke, true);
  canvas.addEventListener('pointermove', continueStroke, true);
  canvas.addEventListener('pointerup', endStroke, true);
  canvas.addEventListener('pointercancel', cancelStroke, true);
  canvas.addEventListener('lostpointercapture', cancelStroke, true);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', e => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.shift = e.shiftKey; ptr.moved = true; });
  window.addEventListener('keydown', e => { if (e.key === 'Shift' && !ptr.shift) { ptr.shift = true; ptr.moved = true; } });
  window.addEventListener('keyup', e => { if (e.key === 'Shift') { ptr.shift = false; ptr.moved = true; } });
  window.addEventListener('pointermove', onDragMove);
  window.addEventListener('pointerup', onUp);
  bus.on('roads', () => { net = null; streetNet = null; if (R.traffic) { trafficView(R.junction); return; } if (R.sel && !streets().get(R.sel)) select(null); else if (R.sel) select(R.sel); });
  bus.on('mode', m => { if (m === 'play' || m === 'furnish') { stopDraw(''); stopGrid(); setEdit(false); } });
  bus.on('frame', frame);
}
const can = () => !!auth.account && auth.can('world.edit') && !!S.world.terrain;
let streetNet = null;
// Keep freehand snapping, grading and drag handles on editable roads only.
function streets() {
  return S.world?.protectedStreets && protectedStreets(S.world.grid) ? (streetNet ||= worldRoads(S.world)) : network();
}
function network() { if (!net) { net = new RoadNetwork(); for (const r of S.world.roads || []) { try { net.set(r); } catch { /* skipped */ } } } return net; }
function say(text, bad = false) { E.status.textContent = text; E.status.classList.toggle('bad', bad); }
function setProfile(t) {
  R.profile = t;
  syncTools();
  if (R.tool === 'draw') drawGhost();
  if (R.tool === 'grid') gridChanged();
}

// ------------------------------------------------------------------ the ground under the pointer
/** Where a screen point's ray meets the island's ground (or the sea surface), or null. */
function groundAt(cx, cy) {
  const p = app.terrain?.rayHit(cam.rayAt(cx, cy));
  return p ? { x: p.x, z: p.z } : null;
}
/** Road ends a point may snap to: the city's street ends on its edge (on a widened city the centres of its edge
 *  junctions, shared/city-roads.js) and the ends of the roads beyond it. */
function endCands(skipId) {
  const g = makeGrid(S.world.grid), cands = [], wide = cityProfileFor(S.world.grid) === 'avenue-4';
  const [z0, z1, x0, x1] = wide ? [g.Z[0], g.Z.at(-1), g.X[0], g.X.at(-1)] : [g.minZ, g.maxZ, g.minX, g.maxX];
  for (const x of g.X) cands.push({ x, z: z0 }, { x, z: z1 });
  for (const z of g.Z) cands.push({ x: x0, z }, { x: x1, z });
  const N = network();
  for (const r of N.all()) { if (r.id === skipId || r.closed) continue; const G = N.geometry(r.id); cands.push(pointAt(G, 0, {}), pointAt(G, G.length, {})); }
  return cands;
}
/** Whether the 45°/90° snap applies now: the switch, turned over while Shift is held. */
const angleSnapOn = (shift = ptr.shift) => R.snapAng !== !!shift;
/**
 * Snap a ground point: the city's street ends on its edge, road ends, a point on a road's centreline, else whole feet.
 * guide: { from, prev } — with the angle snap on, the leg from `from` keeps to a multiple of 45° (to the map, or to the
 * leg prev → from), a whole number of feet long, and stops on a road or a road end it reaches along that line
 * (2026-10-13, the product owner: "a snap tool to activate snapping at 45 and 90 degrees").
 */
function snap(p, skipId = null, guide = null) {
  if (!p) return null;
  if (guide?.from && angleSnapOn()) { const q = angleSnap(p, guide.from, guide.prev, skipId); if (q) return q; }
  const cands = endCands(skipId), N = network();
  let best = null, bd = SNAP;
  for (const c of cands) { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < bd) { bd = d; best = { x: c.x, z: c.z, snapped: 'end' }; } }
  if (best) return best;
  let near = null;
  for (const id of N.candidates({ x0: p.x, z0: p.z, x1: p.x, z1: p.z }, SNAP)) {
    if (id === skipId) continue;
    const q = project(N.geometry(id), p.x, p.z);
    if (q && q.dist < SNAP && (!near || q.dist < near.dist)) near = q;
  }
  if (near) return { x: near.x, z: near.z, snapped: 'road' };
  const f = v => Math.round(v / FT) * FT;
  return { x: f(p.x), z: f(p.z) };
}
/** The point along the nearest 45° line from `from` (to the map or to the leg prev → from) — on a road end or a road's
 *  centreline when the line meets one near the pointer, else at a whole number of feet. */
function angleSnap(p, from, prev, skipId) {
  const dx = p.x - from.x, dz = p.z - from.z, L = Math.hypot(dx, dz);
  if (L < 1) return null;
  const want = Math.atan2(dz, dx), base = [0], step = Math.PI / 4, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  if (prev && Math.hypot(from.x - prev.x, from.z - prev.z) > 0.5) base.push(Math.atan2(from.z - prev.z, from.x - prev.x));
  let ang = want, bd = Infinity, rel = false;
  base.forEach((b0, bi) => { for (let k = 0; k < 8; k++) { const a = b0 + k * step, d = Math.abs(wrap(a - want)); if (d < bd - 1e-9) { bd = d; ang = a; rel = bi > 0; } } });
  const ux = Math.cos(ang), uz = Math.sin(ang), along = dx * ux + dz * uz;
  if (along < 1) return null;
  // a road end on the line near the pointer
  let hit = null;
  for (const c of endCands(skipId)) {
    const t = (c.x - from.x) * ux + (c.z - from.z) * uz, off = Math.abs(-(c.x - from.x) * uz + (c.z - from.z) * ux);
    if (t > 1 && off < 1.5 && Math.abs(t - along) < SNAP && (!hit || Math.abs(t - along) < Math.abs(hit.t - along))) hit = { t, x: c.x, z: c.z, snapped: 'end' };
  }
  // else where the line crosses a road's centreline near the pointer (a T junction square to it)
  if (!hit) {
    const N = network(), t0 = Math.max(1, along - SNAP), t1 = along + SNAP, P = t => ({ x: from.x + ux * t, z: from.z + uz * t });
    const a = P(t0), b = P(t1);
    for (const id of N.candidates({ x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z) }, 2)) {
      if (id === skipId) continue;
      const G = N.geometry(id), side = t => { const q = P(t), pr = project(G, q.x, q.z); if (!pr) return null; const tg = pointAt(G, pr.s, {}); return pr.dist < SNAP * 2 ? Math.sign((q.x - pr.x) * -tg.dz + (q.z - pr.z) * tg.dx) * pr.dist : null; };
      for (let t = t0; t < t1; t += 1) {
        const s0 = side(t), s1 = side(Math.min(t1, t + 1));
        if (s0 === null || s1 === null || s0 * s1 > 0) continue;
        let lo = t, hi = Math.min(t1, t + 1);
        for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2, sm = side(m); if (sm === null || sm * s0 > 0) lo = m; else hi = m; }
        const tt = (lo + hi) / 2;
        if (!hit || Math.abs(tt - along) < Math.abs(hit.t - along)) hit = { t: tt, ...P(tt), snapped: 'road' };
        break;
      }
    }
  }
  // what the status line says: the compass heading (north is −z), and the turn from the leg before
  const heading = Math.round((Math.atan2(ux, -uz) * 180 / Math.PI + 360) % 360) % 360, turn = base.length > 1 ? Math.round(Math.abs(wrap(ang - base[1])) * 180 / Math.PI) : null;
  if (hit) return { x: hit.x, z: hit.z, snapped: hit.snapped, heading, turn };
  const t = Math.max(FT, Math.round(along / FT) * FT);
  return { x: from.x + ux * t, z: from.z + uz * t, snapped: 'angle', heading, turn };
}
function syncTools() {
  const drawing = R.tool === 'draw', grid = R.tool === 'grid', free = R.method === 'freehand', straight = R.method === 'straight';
  E.builder.classList.toggle('hidden', R.edit || R.tool === 'station');
  E.builder.querySelector('.rs-shape').classList.toggle('hidden', grid);
  E.builder.querySelector('.rs-radius').classList.toggle('hidden', straight);
  E.builder.querySelector('.rs-loop').classList.toggle('hidden', straight || !!R.options.flyover);
  E.snap.classList.toggle('hidden', free);
  E.map.classList.toggle('hidden', !isTouch() || !(R.edit || drawing || grid));
  E.traffic.classList.toggle('on', !!R.traffic);
  E.edit.classList.toggle('on', R.edit && !R.traffic);
  E.traffic.classList.toggle('hidden', grid || drawing);
  E.grid.classList.toggle('hidden', drawing);
  for (const b of E.builder.querySelectorAll('[data-method]')) b.classList.toggle('on', R.method === b.dataset.method);
  E.radius.placeholder = 'Auto · ' + Math.round(CURVE[R.profile] / FT);
  E.undo.textContent = free ? 'Clear' : 'Undo point';
  E.finish.disabled = R.pts.length < (loopOn() ? 3 : 2);
  E.undo.disabled = !R.pts.length;
  E.root.querySelector('.rs-rail').classList.toggle('hidden', drawing || grid || R.edit);
}
function loopOn() { return E.loop.checked && !R.options.flyover && R.method !== 'straight'; }
function record(pts, base = {}) {
  const profile = base.profile || R.profile;
  const radius = !base.id && E.radius.value ? Math.max(.3, Math.min(10000, Number(E.radius.value))) * FT : CURVE[profile] || 60;
  return fitRoad(pts, { id: 'draft', profile, ...(!base.id ? { ...R.options, closed: loopOn() } : {}), ...base }, radius);
}
function hintDraw() {
  say(R.method === 'freehand' ? 'Drag on the map. Release to review the curve, then Build. Drag again to redraw.' :
    R.method === 'straight' ? 'Pick the start and end. Review, then Build.' :
    'Click the start, bends and end. Build or press Enter. Shift toggles angle snap.');
}
function undoSketch() {
  if (R.busy) return;
  if (R.method === 'freehand') R.pts = []; else R.pts.pop();
  R.cursor = null; drawGhost(); if (!R.pts.length) hintDraw();
}
function beginStroke(e) {
  if (R.tool !== 'draw' || R.method !== 'freehand' || e.button || e.ctrlKey || e.altKey || R.busy || !can()) return;
  if (R.stroke) { e.stopImmediatePropagation(); return; }
  const start = groundAt(e.clientX, e.clientY);
  if (!start) return;
  e.stopImmediatePropagation(); e.currentTarget.setPointerCapture(e.pointerId);
  R.stroke = { id: e.pointerId, samples: [snap(start)], prev: R.pts };
  R.pts = []; R.cursor = null; ptr.moved = true;
}
function continueStroke(e) {
  const d = R.stroke; if (!d || e.pointerId !== d.id) return;
  e.stopImmediatePropagation();
  const p = groundAt(e.clientX, e.clientY), last = d.samples.at(-1);
  if (!p || Math.hypot(p.x - last.x, p.z - last.z) < 1.5) return;
  if (d.samples.length >= 1500) d.samples = simplifyStroke(d.samples, 1, 500);
  d.samples.push(p); ptr.moved = true;
}
function strokePoints(samples) {
  const tolerance = Math.max(1.7, DEFAULT_ROAD_PROFILES[R.profile].outerHalf / 4e6);
  let points = simplifyStroke(samples, tolerance);
  // Relax just the small wobbles, never move the ends or erase a broad bend.
  if (!R.stroke && !loopOn()) for (const scale of [1.4, 2, 2.8]) {
    if (points.length < 3 || !checkAlignment(record(points)).length) break;
    points = simplifyStroke(samples, tolerance * scale);
  }
  return points;
}
function endStroke(e) {
  const d = R.stroke; if (!d || e.pointerId !== d.id) return;
  e.stopImmediatePropagation();
  const p = groundAt(e.clientX, e.clientY) || d.samples.at(-1);
  R.stroke = null;
  if (d.samples.length < 2 && Math.hypot(p.x - d.samples[0].x, p.z - d.samples[0].z) < 3) R.pts = d.prev;
  else {
    const end = snap(p);
    while (d.samples.length > 1 && Math.hypot(d.samples.at(-1).x - end.x, d.samples.at(-1).z - end.z) < SNAP) d.samples.pop();
    R.pts = strokePoints([...d.samples, end]);
    if (loopOn() && R.pts.length > 3 && Math.hypot(end.x - R.pts[0].x, end.z - R.pts[0].z) < SNAP) R.pts.pop();
  }
  drawGhost();
  if (isTouch()) app.docks.open('left');
}
function cancelStroke(e) {
  if (R.stroke?.id !== e.pointerId) return;
  R.pts = R.stroke.prev; R.stroke = null; drawGhost();
}

// ------------------------------------------------------------------ drawing
function startDraw() {
  if (!can()) { say('Only administrators change roads (on an island world).', true); return; }
  if (S.mode === 'play' || S.mode === 'furnish') app.setMode('explore');
  stopGrid(); stopDraw(); setEdit(false);
  R.tool = 'draw'; R.pts = []; R.cursor = null;
  E.draw.classList.add('hidden'); E.edit.classList.add('hidden'); for (const b of [E.finish, E.cancel, E.namerow, E.undo]) b.classList.remove('hidden');
  syncTools(); hintDraw();
}
/** The leg being drawn: from the last point, turning from the leg before it. */
function drawGuide() { const n = R.pts.length; return n ? { from: R.pts[n - 1], prev: n > 1 ? R.pts[n - 2] : null } : null; }
function stopDraw(text) {
  if (R.tool === 'grid') { stopGrid(); return; }
  R.stroke = null;
  if (R.tool === 'station' && E.placest) E.placest.textContent = '🚇 Place a subway station';
  R.tool = null; R.pts = []; R.cursor = null; clearGhost();
  E.draw.classList.remove('hidden'); E.edit.classList.remove('hidden'); for (const b of [E.finish, E.cancel, E.namerow, E.undo]) b.classList.add('hidden');
  syncTools();
  if (text !== undefined) say(text);
}
async function finishDraw() {
  if (R.busy) return;
  if (R.pts.length < 2) { say('A road needs at least two points.', true); return; }
  if (R.stroke || !can() || (R.method !== 'straight' && !E.radius.reportValidity())) return;
  const options = E.read(); if (!options) return;
  const rec = record(R.pts, { name: E.name.value.trim() || 'New Road', ...options });
  const why = checkAlignment(rec)[0]?.message;
  if (why) { say(why, true); return; }
  const { id: draft, ...road } = rec;
  R.busy = true; say('Building…');
  try {
    const r = await post('/api/edit', { ops: [{ op: 'road.set', road }] });
    const id = r.results?.[0]?.id;
    stopDraw(`Built ${rec.name}.`);
    if (id) {
      setEdit(true); select(id);
      say('Built ' + rec.name + '. Select a handle or use Traffic to edit a junction.');
    }
  } catch (e) { say(e.message, true); }
  finally { R.busy = false; }
}
function onClick(e) {
  if (R.picked && performance.now() - R.picked < 700) { R.picked = 0; return true; }   // the click that selected a road
  if (R.tool === 'station' && S.mode !== 'play') { placeStation(); return true; }
  if (R.tool === 'grid' && S.mode !== 'play') { const p = groundAt(e.clientX, e.clientY); if (p) { GRID.at = p; GRID.pinned = p; gridGhost(true); } return true; }
  if (R.traffic) { pickJunction(e); return true; }
  if (R.edit && R.tool !== 'draw' && S.mode !== 'play') { if (!roadAt(e.clientX, e.clientY)) select(null); return true; }   // editing roads: clicks are the tool's
  if (R.tool !== 'draw' || S.mode === 'play') return false;
  if (R.busy || R.method === 'freehand') return true;
  const now = performance.now(), dbl = now - R.lastClick.t < 350 && Math.hypot(e.clientX - R.lastClick.x, e.clientY - R.lastClick.y) < 8;
  R.lastClick = { t: now, x: e.clientX, y: e.clientY };
  if (dbl) { finishDraw(); return true; }
  ptr.shift = e.shiftKey;
  const p = snap(groundAt(e.clientX, e.clientY), null, drawGuide());
  if (p) {
    if (R.method === 'straight' && R.pts.length === 2) R.pts.pop();
    if (R.pts.length >= 64) { say('Build this stretch first (64 points).', true); return true; }
    if (loopOn() && R.pts.length >= 3 && Math.hypot(p.x - R.pts[0].x, p.z - R.pts[0].z) < SNAP) {
      R.cursor = null; ptr.moved = false; drawGhost(); return true;
    }
    R.pts.push(p); R.cursor = null; ptr.moved = false; drawGhost();
    if (isTouch() && R.method === 'straight' && R.pts.length === 2) app.docks.open('left');
  }
  return true;
}
function onKey(e) {
  if (R.tool === 'grid') {
    if (e.key === 'Escape') { if (GRID.pinned) { GRID.pinned = null; ptr.moved = true; } else stopGrid(); return true; }
    if (e.key === 'Enter') { buildGrid(); return true; }
    if (e.key === 'r' || e.key === 'R') { turnGrid(e.shiftKey ? -15 : 15); return true; }
    return false;
  }
  if (R.tool === 'station') { if (e.key === 'Escape') { stopDraw(''); return true; } return false; }
  if (R.tool !== 'draw') {
    if (!R.edit) return false;
    if (e.key === 'Escape') { if (R.junction) trafficView(null); else if (R.sel) select(null); else setEdit(false); return true; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && R.selPt >= 0) { removePoint(); return true; }
    return false;
  }
  if (e.key === 'Escape') { stopDraw(''); return true; }
  if (e.key === 'Enter') { finishDraw(); return true; }
  if (e.key === 'Backspace' || ((e.ctrlKey || e.metaKey) && e.key === 'z')) { undoSketch(); return true; }
  return false;
}
function frame() {
  if ((R.edit || R.tool) && !app.docks?.isOpen?.('l:roads')) { stopDraw(); setEdit(false); }   // the section closed: editing ends with it
  if (ghost.children.length) {   // handles keep their size on screen at any distance
    const c = app.stage.camera.position;
    for (const m of ghost.children) if (m.userData.handle) { const s = Math.max(1, m.position.distanceTo(c) * HANDLE_SCREEN); m.scale.set(s, 1, s); }
  }
  if (R.tool === 'draw' && ptr.moved) {
    ptr.moved = false;
    if (R.stroke) { R.pts = strokePoints(R.stroke.samples); drawGhost(); }
    else if (R.method !== 'freehand' && !(R.method === 'straight' && R.pts.length >= 2)) {
      R.cursor = snap(groundAt(ptr.x, ptr.y), null, drawGuide()); drawGhost();
    }
  }
  if (R.tool === 'grid' && ptr.moved) { ptr.moved = false; if (!GRID.pinned) { GRID.at = groundAt(ptr.x, ptr.y); gridGhost(); } }
  if (R.tool === 'station' && ptr.moved) { ptr.moved = false; stationGhost(); }
}

// ------------------------------------------------------------------ subway stations beyond the city (WP4.5)
function startStation() {
  if (!can()) { say('Only administrators place subway stations (on an island world).', true); return; }
  setEdit(false); stopDraw(); stopGrid();
  R.tool = 'station'; syncTools(); R.st = null; E.placest.textContent = '✕ Stop placing';
  say('Point beside a road beyond the city: the station faces the road. Click to open it, Esc to stop.');
}
/** The station the pointer would place: beside the nearest road, its entrance towards it. */
function stationAt(p) {
  const N = network(), near = N.nearest(p.x, p.z, 80);
  if (!near) return normalizeStation({ x: p.x, z: p.z, rot: 0 });
  const G = N.geometry(near.id), half = N.profiles[N.get(near.id).profile].outerHalf / 1e6, q = pointAt(G, near.s, {});
  const side = near.offset >= 0 ? 1 : -1, nx = -q.dz * side, nz = q.dx * side, r = half + 1.6 + KIOSK.hd;
  return normalizeStation({ x: near.x + nx * r, z: near.z + nz * r, rot: Math.atan2(-nx, -nz) });
}
function stationGhost() {
  clearGhost();
  const p = groundAt(ptr.x, ptr.y), T = app.terrain; if (!p || !T?.ground) return;
  const st = R.st = stationAt(p);
  const why = st instanceof Error ? st.message : checkStation(S.world, st, { heightAt: (x, z) => T.heightAt(x, z), isWater: (x, z) => T.isWater(x, z), roads: T.roadNet });
  R.stWhy = why;
  const col = why ? 0xf87171 : 0x4ade80, y = T.heightAt(st.x, st.z);
  const m = new THREE.Mesh(new THREE.BoxGeometry(KIOSK.hw * 2, 2.6, KIOSK.hd * 2).translate(0, 1.3, 0), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.45, depthWrite: false }));
  m.position.set(st.x, y, st.z); m.rotation.y = st.rot; m.renderOrder = 7; ghost.add(m);
  marker(st.entry, col);
  if (performance.now() < (R.keepMsg || 0)) return;   // the last result stays readable for a moment
  say(why ? `⚠️ ${why}` : '✅ Click to open a station here (Esc to stop)', !!why);
}
async function placeStation() {
  if (!R.st || R.stWhy || R.busy) { if (R.stWhy) app.toast?.(R.stWhy, 'bad', 2000); return; }
  R.busy = true;
  try {
    const r = await post('/api/edit', { ops: [{ op: 'station.add', station: { x: R.st.x, z: R.st.z, rot: R.st.rot } }] });
    say(`🚇 Opened ${r.results?.[0]?.name || 'a station'} station. Residents nearby can now take the subway.`); R.keepMsg = performance.now() + 3500;
  } catch (e) { say(e.message, true); R.keepMsg = performance.now() + 3500; }
  finally { R.busy = false; ptr.moved = true; }
}
function listStations() {
  if (!E.stlist) return;
  const list = (S.world.stations || []).filter(s => !Number.isInteger(s.block));
  E.stlist.innerHTML = list.length ? `<p class="hint">Stations beyond the city:</p>${list.map(s => `<div class="row"><span>🚇 ${esc(s.name)}</span> <button type="button" class="btn sm" data-go="${s.id}">Go</button> <button type="button" class="btn sm" data-ren="${s.id}">Rename</button> <button type="button" class="btn sm danger" data-del="${s.id}">Close</button></div>`).join('')}` : '';
  E.stlist.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    const s = (S.world.stations || []).find(x => x.id === (b.dataset.go || b.dataset.ren || b.dataset.del)); if (!s) return;
    if (b.dataset.go) { app.cam.flyTo(s.x, app.terrain ? app.terrain.heightAt(s.x, s.z) : 0, s.z, 60); return; }
    try {
      if (b.dataset.ren) { const n = prompt('Station name', s.name); if (n && n.trim()) await post('/api/edit', { ops: [{ op: 'station.set', id: s.id, name: n.trim() }] }); }
      if (b.dataset.del && confirm(`Close ${s.name} station? Residents stop using it; you can undo.`)) await post('/api/edit', { ops: [{ op: 'station.del', id: s.id }] });
    } catch (err) { say(err.message, true); }
  };
}

// ------------------------------------------------------------------ the grid layout tool
function startGrid() {
  if (!can()) { say('Only administrators change roads (on an island world).', true); return; }
  if (S.mode === 'play' || S.mode === 'furnish') app.setMode('explore');
  setEdit(false); stopDraw();
  R.tool = 'grid'; GRID.pinned = null; GRID.at = null; GRID.plan = null;
  E.grid.classList.add('on'); E.gbox.classList.remove('hidden'); E.draw.classList.add('hidden'); E.edit.classList.add('hidden');
  syncTools(); syncGridInputs(); gridChanged();
  say(`Move over the map: the grid follows. ${isTouch() ? 'Tap' : 'Click'} to put it there, then ✔ Build. R turns it 15°, Esc lets it follow again.`);
}
function stopGrid() {
  if (R.tool !== 'grid') return;
  R.tool = null; GRID.pinned = null; GRID.plan = null; clearGhost();
  E.grid.classList.remove('on'); E.gbox.classList.add('hidden'); E.draw.classList.remove('hidden'); E.edit.classList.remove('hidden');
  syncTools(); say('');
}
function syncGridInputs() { for (const inp of E.gbox.querySelectorAll('.gin')) inp.value = GRID[inp.dataset.k]; }
function turnGrid(d) { GRID.rot = ((Math.round(GRID.rot + d) + 540) % 360) - 180; syncGridInputs(); gridChanged(); }
function gridChanged() { if (R.tool === 'grid') gridGhost(true); }
/**
 * The grid's roads around centre c (m): `ns` roads running north–south and `ew` east–west, as far apart as `lotsX` ×
 * `lotsZ` lots of `lotFt` feet need between their sidewalks (lots begin at the back of the sidewalk), turned `rot`°.
 * Every road runs the whole way across, so they meet as crossings inside, T junctions round the edge and corners.
 */
function gridPlan(c) {
  const T = app.terrain, o = { c, ns: GRID.ns, ew: GRID.ew, lotsX: GRID.lotsX, lotsZ: GRID.lotsZ, lotFt: GRID.lotFt, rot: GRID.rot, profile: R.profile, name: GRID.name };
  const lv = T ? gridLevel(gridLayout(o), (x, z) => T.heightAt(x, z), (x, z) => T.isWater(x, z), T.params.seaLevel) : { level: null, cut: 0, fill: 0, wet: 0 };
  const L = gridLayout({ ...o, level: lv.level, grid: GRID.gid || (GRID.gid = `g${Date.now().toString(36)}`) });
  if (R.options.speedMph) for (const r of L.roads) r.speedMph = R.options.speedMph;
  return { ...L, ...lv };
}
/** What stops the grid being built, as far as the browser can tell (the server checks water, lots and buildings too). */
function gridWhy(plan) {
  if (DEFAULT_ROAD_PROFILES[R.profile].oneWay || DEFAULT_ROAD_PROFILES[R.profile].highway) return 'Choose a two-way street or avenue for a grid';
  if (plan.roads.length > 50) return 'At most 50 roads in one grid: fewer roads each way';
  if (plan.wet) return 'There is water inside the grid: move it onto dry land (its land is levelled)';
  const g = makeGrid(S.world.grid), ix0 = g.X[0] + 0.5, ix1 = g.X.at(-1) - 0.5, iz0 = g.Z[0] + 0.5, iz1 = g.Z.at(-1) - 0.5;
  const N = new RoadNetwork();
  try { for (const r of cityRoads(S.world.grid)) N.set(r); } catch { /* no city */ }
  for (const r of S.world.roads || []) { try { N.set(r); } catch { /* skipped */ } }
  for (const rec of plan.roads) {
    const probs = checkAlignment(rec); if (probs.length) return probs[0].message;
    const G = alignmentGeometry(rec);
    if (samplePolyline(G, 0, { maxChord: 8 }).some(p => p.x > ix0 && p.x < ix1 && p.z > iz0 && p.z < iz1)) return 'The grid covers the city: move it beyond the city\'s edge';
    try { N.set(rec); } catch (e) { return e.message; }
  }
  const mine = id => id.startsWith('grid-draft-');
  const bad = N.validate().find(p => (p.roads || []).some(mine) || (p.junctions || []).some(k => k.split('@')[0].split('+').some(mine)));
  return bad ? bad.message.replace(/grid-draft-[as]\d+/g, 'the grid') : null;
}
function gridGhost(force = false) {
  const now = performance.now();
  if (!force && now - (GRID.t || 0) < 90) { ptr.moved = true; return; }   // (follows the pointer a few times a second)
  GRID.t = now;
  clearGhost();
  const c = GRID.pinned || GRID.at, T = app.terrain;
  if (!c || !T) { gridSummary(null); return; }
  const plan = GRID.plan = gridPlan(c), why = GRID.why = gridWhy(plan), col = why ? 0xf87171 : GRID.pinned ? 0x4ade80 : 0x93c5fd;
  const y = plan.level !== null ? () => plan.level + 0.6 : (x, z) => Math.max(T.params.seaLevel, T.heightAt(x, z)) + 0.6, road = [], lots = [];   // (flat: where the grid will stand)
  const seg = (out, a, b, step = 12) => { const L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / step)); let p = a; for (let k = 1; k <= n; k++) { const q = { x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n }; out.push(p.x, y(p.x, p.z), p.z, q.x, y(q.x, q.z), q.z); p = q; } };
  for (const rec of plan.roads) { const a = { x: rec.pts[0].x / 1e6, z: rec.pts[0].z / 1e6 }, b = { x: rec.pts[1].x / 1e6, z: rec.pts[1].z / 1e6 }, dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1, nx = -dz / L * plan.oh, nz = dx / L * plan.oh; seg(road, a, b); seg(road, { x: a.x + nx, z: a.z + nz }, { x: b.x + nx, z: b.z + nz }); seg(road, { x: a.x - nx, z: a.z - nz }, { x: b.x - nx, z: b.z - nz }); }
  for (const B of plan.blocks) { for (let k = 0; k < 4; k++) seg(lots, B.ring[k], B.ring[(k + 1) % 4], 16); for (const [a, b] of B.lines) seg(lots, a, b, 16); }
  for (const [list, colr, op] of [[road, col, 1], [lots, 0xfde68a, 0.7]]) {
    if (!list.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
    const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: colr, transparent: true, opacity: op, depthTest: false, fog: false }));
    m.renderOrder = 6; ghost.add(m);
  }
  gridSummary(plan, why);
}
function gridSummary(plan, why = null) {
  E.gbuild.disabled = !plan || !GRID.pinned || !!why || R.busy;
  if (!plan) { E.gsum.textContent = 'Move over the map to see the grid.'; E.gsum.classList.remove('bad'); return; }
  const blocks = (plan.ns - 1) * (plan.ew - 1);
  const flat = plan.level === null ? '' : ` · flat at ${formatFt(Math.round(plan.level * 1e6))}${plan.cut > 0.3 || plan.fill > 0.3 ? ` (land cut up to ${formatFt(Math.round(plan.cut * 1e6))}, filled up to ${formatFt(Math.round(plan.fill * 1e6))})` : ''}`;
  const made = GRID.lots ? ` · makes ${plan.lots - plan.inner} lots${plan.inner ? ` (${plan.inner} inside big blocks have no road and are left out)` : ''}` : ` · room for ${plan.lots} lots`;
  E.gsum.textContent = `${plan.ns} × ${plan.ew} roads · ${blocks} block${blocks === 1 ? '' : 's'}${made} · ${formatFt(Math.round((plan.W + 2 * plan.oh) * 1e6))} × ${formatFt(Math.round((plan.D + 2 * plan.oh) * 1e6))} · ${DEFAULT_ROAD_PROFILES[R.profile].label || R.profile}${flat}${why ? ` — ⚠️ ${why}` : GRID.pinned ? ' — ready: ✔ Build' : ` — ${isTouch() ? 'tap' : 'click'} to put it here`}`;
  E.gsum.classList.toggle('bad', !!why);
}
async function buildGrid() {
  if (R.busy || R.tool !== 'grid') return;
  const plan = GRID.pinned && GRID.plan;
  if (!plan) { say(`${isTouch() ? 'Tap' : 'Click'} the map to put the grid there first.`, true); return; }
  if (GRID.why) { say(GRID.why, true); return; }
  const withLots = GRID.lots && auth.can('property.admin');
  if (!confirm(`Build ${plan.roads.length} flat roads (${(plan.ns - 1) * (plan.ew - 1)} blocks${withLots ? ` and ${plan.lots - plan.inner} ${GRID.zoning} lots` : `, room for ${plan.lots} lots`}), levelling the land under the grid?${withLots ? ' To take the grid away later, retire its lots first, then undo.' : ' One undo takes it all away again.'}`)) return;
  R.busy = true; E.gbuild.disabled = true; say('Building the grid…');
  try {
    // all or nothing: if the server refuses any road (water, a lot, a building in the way), none is built
    const r = await post('/api/edit', { atomic: true, ops: plan.roads.map(({ id, ...road }) => (void id, { op: 'road.set', road })) });
    const n = plan.roads.length, ids = plan.roads.map((_, k) => r.results?.[k]?.id);
    GRID.gid = null; stopGrid();
    if (!withLots) { say(`Built the grid: ${n} flat roads, room for ${plan.lots} lots. Ctrl+Z takes it away. To make the lots, select a road in 🛠 Edit roads → 🏘️ Make lots beside this road.`); return; }
    say(`Built ${n} roads; making the lots…`);
    try {
      const runs = plan.runs.map(x => ({ ...x, road: ids[x.road] })).filter(x => x.road);
      const L = await post('/api/property/plat-grid', { runs, width: plan.lot.w, depth: plan.lot.d, zoning: GRID.zoning, key: `grid-${Date.now().toString(36)}` });
      const sk = Object.values(L.skipped || {}).reduce((a, b) => a + b, 0);
      say(`Built the grid: ${n} flat roads and ${L.ids.length} lots${sk ? ` (${sk} didn't fit: water, a junction, a building or a lot in the way)` : ''}. Price or sell them from the 🗺️ Lot map.`);
    } catch (e) { say(`Built the grid's ${n} roads, but not its lots: ${e.message}. Make them from 🛠 Edit roads → 🏘️ Make lots beside this road.`, true); }
  } catch (e) { say(`The grid wasn't built: ${e.message}`, true); }
  finally { R.busy = false; if (R.tool === 'grid') gridSummary(GRID.plan, GRID.why); }
}

// ------------------------------------------------------------------ the ghost (centreline and both edges)
function clearGhost() { for (const m of [...ghost.children]) { ghost.remove(m); m.geometry.dispose(); m.material.dispose(); } }
// A translucent, full-width ribbon keeps curvature and direction visible on
// top of trees. Use one mesh for the whole stroke, even on a long freehand road.
function ribbon(line, color, opacity) {
  const pos = [], idx = [];
  for (const [a,b] of line) {
    const k = pos.length / 3;
    pos.push(...a,...b);
    if (k) idx.push(k-2,k-1,k,k-1,k+1,k);
  }
  if (!idx.length) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity, depthTest: false, depthWrite: false, fog: false }));
  m.renderOrder = 5; ghost.add(m);
}
function drawGhost(pts = null, base = {}) {
  clearGhost();
  const last = R.pts.at(-1), cursor = R.cursor;
  const extra = cursor && (!last || Math.hypot(cursor.x - last.x, cursor.z - last.z) > .5);
  const list = pts || (extra ? [...R.pts, cursor] : R.pts);
  if (!pts) { E.finish.disabled = R.pts.length < (loopOn() ? 3 : 2) || !!R.stroke; E.undo.disabled = !R.pts.length; }
  if (list.length < 2) { if (list.length) marker(list[0]); return; }
  const rec = record(list, base), probs = checkAlignment(rec), P = DEFAULT_ROAD_PROFILES[rec.profile], half = P.outerHalf / 1e6;
  if (probs.length) {
    for (const q of list) marker(q, 0xf87171);
    if (R.tool === 'draw' || R.drag) say(probs[0].message, true);
    return;
  }
  const G = alignmentGeometry(rec), T = app.terrain, col = pts ? 0x53e29a : 0x47e4ff;
  const coord = (s, off) => {
    const q = pointAt(G, s), x = q.x - q.dz * off, z = q.z + q.dx * off;
    return [x, Math.max(T.params.seaLevel, T.pointHeight(x,z)) + .65, z];
  };
  const count = Math.min(1200, Math.max(2, Math.ceil(G.length / 3)));
  const rows = Array.from({ length: count + 1 }, (_, i) => [coord(i * G.length / count, -half), coord(i * G.length / count, half)]);
  ribbon(rows, col, pts ? .14 : .32);
  for (const side of [0,1]) {
    const line = rows.map(row => new THREE.Vector3(...row[side]));
    const m = new THREE.Line(new THREE.BufferGeometry().setFromPoints(line), new THREE.LineBasicMaterial({ color: col, transparent: true, depthTest: false, depthWrite: false, fog: false }));
    m.renderOrder = 6; ghost.add(m);
  }
  if (P.oneWay && G.length > 6) {
    const d = rec.reverse ? -1 : 1, n = Math.min(60, Math.ceil(G.length / 55));
    for (let k = 0; k < n; k++) {
      const s = (k + .5) * G.length / n;
      ribbon([[coord(s-2*d,-2),coord(s-2*d,2)],[coord(s+3*d,0),coord(s+3*d,0)]],0xffdd86,1);
    }
  }
  for (const q of list) marker(q, q.snapped === 'road' || q.snapped === 'end' ? 0xffcd5e : col, pts ? 1.1 : .65);
  const c = R.tool === 'draw' ? R.cursor : R.drag ? R.drag.pts[R.drag.k] : null;
  const angle = c?.heading !== undefined ? ' · ' + c.heading + '°' : '';
  const end = list.at(-1), connected = ['end','road'].includes(end.snapped) ? ' · snapped' : '';
  if (R.tool === 'draw') say(formatFt(mToUm(G.length)) + ' · ' + list.length + ' points' + angle + connected +
    (R.stroke ? ' · release to preview' : rec.flyover ? ' · flyover (height set on build)' : ' · Build to confirm'));
  else if (R.drag) say('Moving point ' + (R.drag.k + 1) + angle + connected);
}
function marker(q, col = 0x4ade80, r = 1.2, data = {}) {
  const T = app.terrain, y = (T ? Math.max(T.params.seaLevel, T.heightAt(q.x, q.z)) : 0) + 0.6;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.3, 20), new THREE.MeshBasicMaterial({ color: col, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  m.position.set(q.x, y, q.z); m.renderOrder = 7; m.userData = { handle: true, ...data }; ghost.add(m);
  return m;
}

// ------------------------------------------------------------------ selecting, inspecting, editing
function roadAt(cx, cy) {
  const p = groundAt(cx, cy); if (!p) return null;
  const q = streets().nearest(p.x, p.z, 16);
  return q ? q.id : null;
}
// The touch event that picked the road can also send a compatibility
// click to a just-opened phone scrim. Open only after that gesture.
function revealInspector() {
  if (!isTouch() && !matchMedia('(max-width: 760px)').matches) return;
  setTimeout(() => { if (R.edit && (R.junction || R.sel)) app.docks.open('left'); }, 80);
}
function onDown(e) {
  if (e.button !== 0 || R.traffic || R.busy || !R.edit || S.mode === 'play' || S.mode === 'furnish' || R.tool === 'draw' || R.tool === 'station' || !can()) return;
  if (R.sel) {
    const rec = (S.world.roads || []).find(r => r.id === R.sel);
    if (rec) {
      const pts = rec.pts.map(q => ({ x: q.x / 1e6, z: q.z / 1e6, r: q.r ? q.r / 1e6 : 0 }));
      const near = (x, z) => { const s = project3(x, z); return s ? Math.hypot(s.x - e.clientX, s.y - e.clientY) : Infinity; }, px = handlePx();
      let k = -1, bd = px;
      pts.forEach((q, i) => { const d = near(q.x, q.z); if (d < bd) { bd = d; k = i; } });
      let insert = false;
      if (k < 0) for (let i = 0; i < pts.length - (rec.closed ? 0 : 1); i++) {   // a '+' between two points: a new point there
        const b = pts[(i + 1) % pts.length], mx = (pts[i].x + b.x) / 2, mz = (pts[i].z + b.z) / 2, d = near(mx, mz);
        if (d < bd) { bd = d; k = i + 1; insert = true; }
      }
      if (k >= 0) {
        if (cam.drag) cam.drag.kind = null;   // move the point instead of panning the camera
        if (insert) {
          const a = pts[k - 1], b = pts[k % pts.length];
          pts.splice(k, 0, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
        }
        R.drag = { k, rec, pts, insert, moved: false, sx: e.clientX, sy: e.clientY };
        return;
      }
    }
  }
  const id = roadAt(e.clientX, e.clientY);
  if (id) { select(id); revealInspector(); R.picked = performance.now(); }
}
/** Edit roads on or off: off, nothing can be selected or moved (the world's clicks go to people and buildings). */
function pickJunction(e) {
  const p = groundAt(e.clientX, e.clientY);
  if (!p) return;
  const dist = j => Math.hypot(j.x-p.x, j.z-p.z);
  const j = streets().junctions().filter(editable).sort((a,b) => dist(a) - dist(b))[0];
  if (!j || dist(j) > Math.max(27, .025 * cam.dist)) { trafficView(null); return; }
  trafficView(j.key);
  revealInspector();
}
function trafficView(key) {
  clearGhost();
  const N = streets(), list = N.junctions().filter(editable), j = list.find(v => v.key === key);
  R.junction = j?.key || null;
  E.insp.classList.toggle('hidden', !j);
  E.insp.innerHTML = '';
  if (!j) {
    for (const q of list) marker(q, controlAt(N,q) ? 0xffbf63 : cityJunction(q) ? 0x79b8ff : 0x55dccf, 1.4);
    say(list.length ? 'Select a junction. Blue: protected city streets · teal: other roads · gold: custom rules.' : 'Build intersecting roads outside the original grid first.');
    return;
  }
  const show = (src, dest) => {
    clearGhost();
    const y = app.terrain.heightAt(j.x,j.z) + .8;
    const pose = (l, sign) => {
      const a = l.arm, r = Math.max(23, j.outerHalf / 1e6 + 12);
      return { x: j.x + a.dirX * r - a.dirZ * l.offset, z: j.z + a.dirZ * r + a.dirX * l.offset,
        dx: sign * a.dirX, dz: sign * a.dirZ, y };
    };
    const start = pose(src,-1);
    marker(start,0xffbf63,.65);
    for (const b of dest) {
      const end = pose(b,1), path = connectorPoints(start,end);
      ribbon(path.map((p,k) => {
        const a = path[k-1] || p, b = path[k+1] || p, l = Math.hypot(b.x-a.x,b.z-a.z) || 1;
        const offset = d => [p.x - d*(b.z-a.z)/l, p.y, p.z + d*(b.x-a.x)/l];
        return [offset(-.58),offset(.58)];
      }),0x50e4c8,.95);
      marker(end,0x50e4c8,.55);
    }
  };
  const save = async op => {
    if (R.busy || !can()) return;
    R.busy = true;
    try { await post('/api/edit', { ops: [op] }); say('Traffic rules saved. New routes use these exits.'); }
    catch (e) { say(e.message,true); }
    finally { R.busy = false; }
  };
  say('Gold enters · teal exits. Select another junction on the map to switch.');
  junctionInspector(E.insp, N, j, show, save, () => trafficView(null));
}
function setEdit(on, traffic = false) {
  on = !!on && can();
  if (on) { stopGrid(); stopDraw(); }
  R.edit = on; R.traffic = on && traffic; R.junction = null; R.drag = null; R.picked = null;
  select(null); syncTools();
  if (R.traffic) { trafficView(null); return; }
  if (on) say('Select a road. City streets show protected entrances and traffic controls. On other roads, drag handles to reshape.');
  else say('');
}
function removePoint() {
  const rec = (S.world.roads || []).find(r => r.id === R.sel), k = R.selPt;
  if (!rec || k < 0) return;
  if (rec.pts.length <= (rec.closed ? 3 : 2)) { say('A road keeps at least two points; remove the road instead.', true); return; }
  const pts = rec.pts.map(q => ({ x: q.x / 1e6, z: q.z / 1e6, r: q.r ? q.r / 1e6 : 0 }));
  pts.splice(k, 1); R.selPt = -1;
  const out = record(pts, rec);
  post('/api/edit', { ops: [{ op: 'road.set', road: { ...rec, pts: out.pts } }] }).then(() => say('Point removed. Ctrl+Z puts it back.')).catch(err => say(err.message, true));
}
function project3(x, z) {
  const T = app.terrain, v = new THREE.Vector3(x, (T ? T.heightAt(x, z) : 0) + 0.6, z).project(app.stage.camera), r = app.stage.renderer.domElement.getBoundingClientRect();
  return v.z < 1 ? { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height } : null;
}
function onDragMove(e) {
  const d = R.drag; if (!d) return;
  if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 4) d.moved = true;
  if (!d.moved) return;
  ptr.shift = e.shiftKey;
  // with the angle snap: the moved point keeps 45° to its neighbour (the one before it, or after it for the first point)
  const k = d.k, P = d.pts, guide = k > 0 ? { from: P[k - 1], prev: P[k - 2] || null } : P[1] ? { from: P[1], prev: P[2] || null } : null;
  const p = snap(groundAt(e.clientX, e.clientY), d.rec.id, guide); if (!p) return;
  d.pts[d.k] = { ...p, r: d.pts[d.k].r };
  drawGhost(d.pts, d.rec);
}
async function onUp() {
  const d = R.drag; if (!d) return;
  R.drag = null;
  if (!d.moved) {   // a tap on a point selects it (to remove it); a tap on a '+' does nothing
    if (!d.insert) { R.selPt = d.k; select(d.rec.id); say(`Point ${d.k + 1} selected.${d.rec.pts.length > 2 ? ' Remove it with the button below, or press Delete.' : ''}`); }
    return;
  }
  const rec = record(d.pts, d.rec);
  say('Moving the point…');
  try { await post('/api/edit', { ops: [{ op: 'road.set', road: { ...d.rec, pts: rec.pts } }] }); say(`Changed ${d.rec.name || 'the road'}.`); }
  catch (err) { say(err.message, true); }
  select(d.rec.id);
}
function inspectStreet(id) {
  const N=streets(), r=N.get(id), g=makeGrid(S.world.grid);
  if (!r) return;
  const links=S.world.buildings.flatMap(b=>cityFrontages(g,b)).filter(f=>f.road===id);
  const js=N.junctions().filter(j => editable(j) && j.arms.some(a=>a.id===id));
  js.sort((a,b)=>a.x-b.x || a.z-b.z);
  E.insp.classList.remove('hidden');
  const line=(a,b,color,w) => {
    // Entrances run across the street axis. Give each ribbon its own
    // normal so those walks don't collapse into zero-area triangles.
    const dx=b.x-a.x, dz=b.z-a.z, len=Math.hypot(dx,dz);
    if (len<.01) return;
    ribbon([a,b].map(p=>[-w,w].map(v=>[p.x+dz*v/len,.6,p.z-dx*v/len])),color,.84);
  };
  const G=N.geometry(id);
  line(pointAt(G,0,{}),pointAt(G,G.length,{}),0x79b8ff,1.3);
  for (const f of links) {
    line(f.sill || f.access, f.band,0x55dccf,.65);
    marker(f.band,0x55dccf,.42);
  }
  for(const j of js)marker(j,controlAt(N,j)?0xffbf63:0x79b8ff,.78);
  E.insp.innerHTML = `<h4>${esc(r.name || r.id)}</h4>
    <p class="rs-protected">Protected city street · 4 lanes</p>
    <p class="hint">${links.length} sidewalk connections · ${js.length} junctions<br>Street width, curbs, addresses and lot lines are locked.</p>
    <div class="rs-outs">${js.map((j,i) => '<button class="btn sm" data-j="'+i+'">'+(controlAt(N,j)?'★ ':'')+esc([...new Set(j.arms.filter(a=>a.id!==id).map(a=>N.get(a.id).name||a.id))].join(' / '))+'</button>').join('')}</div>`;
  E.insp.querySelectorAll('[data-j]').forEach(b => b.onclick=()=>{
    const j=js[+b.dataset.j]; setEdit(true,true); trafficView(j.key);
    app.cam.flyTo(j.x,0,j.z,145,0,1.3);
  });
  say('Teal marks doors and gates. Choose a cross street to control its junction.');
}
function select(id) {
  if (id !== R.sel) R.selPt = -1;
  R.sel = id; clearGhost();
  if (isCityRoad(id)) { inspectStreet(id); return; }
  const rec = id ? (S.world.roads || []).find(r => r.id === id) : null;
  E.insp.classList.toggle('hidden', !rec);
  if (!rec) { E.insp.innerHTML = ''; return; }
  let G = null; try { G = alignmentGeometry(rec); } catch { G = null; }
  const radii = rec.pts.filter(q => q.r).map(q => q.r), prof = app.terrain?.roadLayer?.roads?.prof?.get(rec.id);
  let grade = 0; if (prof) for (let i = 1; i < prof.y.length; i++) grade = Math.max(grade, Math.abs(prof.y[i] - prof.y[i - 1]) / prof.d);
  E.insp.innerHTML = `<h4>${esc(rec.name || rec.id)}</h4>
    <label class="row">Name <input class="iname" maxlength="60" value="${esc(rec.name || '')}"></label>
    ${settingsHtml(rec)}
    ${R.selPt >= 0 && (rec.closed || (R.selPt > 0 && R.selPt < rec.pts.length-1)) ?
      `<label class="row">Bend ${R.selPt + 1} (ft) <input class="bend" type="number" min="0" max="10000" step="any" value="${+((rec.pts[R.selPt].r || 0)/304800).toFixed(2)}"></label>` : ''}
    <p class="hint">${G ? formatFt(Math.round(G.length * 1e6)) : '?'} long · ${rec.pts.length} points${radii.length ? ` · tightest curve ${formatFt(Math.min(...radii))} radius` : ''}${prof ? ` · steepest ${(grade * 100).toFixed(1)}%` : ''}. Drag a point's handle to move it.</p>
    <div class="row"><button type="button" class="btn sm save">Save</button>${R.selPt >= 0 && rec.pts.length > 2 ? ` <button type="button" class="btn sm rmpt">✕ Remove point ${R.selPt + 1}</button>` : ''} <button type="button" class="btn sm danger del">🗑 Remove road</button> <button type="button" class="btn sm done">Done</button></div>
    ${G && auth.can('property.admin') && app.lotTools ? '<div class="platbox"><button type="button" class="btn sm plots">🏘️ Make lots beside this road…</button></div>' : ''}`;
  const read = setupSettings(E.insp, rec, opts => {
    const changed = { ...rec, ...opts };
    if (!checkAlignment(changed).length) drawGhost(pts, changed);
  });
  const bend = E.insp.querySelector('.bend');
  E.insp.querySelector('.save').onclick = async () => {
    if (R.busy || !can()) return;
    const opts = read(); if (!opts || (bend && !bend.reportValidity())) return;
    const road = { ...rec, ...opts, name: E.insp.querySelector('.iname').value.trim() || rec.name };
    if (bend && bend.value !== bend.defaultValue) {
      road.pts = structuredClone(rec.pts);
      road.pts[R.selPt].r = mToUm(+bend.value * FT);
    }
    const issue = checkAlignment(road)[0]; if (issue) { say(issue.message,true); return; }
    R.busy = true;
    try { await post('/api/edit', { ops: [{ op: 'road.set', road }] }); say('Road saved.'); }
    catch (err) { say(err.message, true); }
    finally { R.busy = false; }
  };
  E.insp.querySelector('.del').onclick = async () => {
    if (!confirm(`Remove ${rec.name || 'this road'}? Traffic on it disappears; you can undo.`)) return;
    try { await post('/api/edit', { ops: [{ op: 'road.del', id: rec.id }] }); say(`Removed ${rec.name || 'the road'}.`); }
    catch (err) { if (err.code !== 'reauth_required') say(err.message, true); }
  };
  E.insp.querySelector('.done').onclick = () => select(null);
  const rm = E.insp.querySelector('.rmpt'); if (rm) rm.onclick = removePoint;
  const pl = E.insp.querySelector('.plots'); if (pl) pl.onclick = () => { setEdit(false); app.lotTools.forRoad(rec.id); };
  // the road highlighted, with a handle at each point (the selected one in yellow) and a '+' between each two
  const pts = rec.pts.map(q => ({ x: q.x / 1e6, z: q.z / 1e6, r: q.r ? q.r / 1e6 : 0 }));
  drawGhost(pts, rec);
  if (R.selPt >= 0 && pts[R.selPt]) marker(pts[R.selPt], 0xffd166, 1.5);
  for (let i = 0; i < pts.length - (rec.closed ? 0 : 1); i++) {
    const b = pts[(i + 1) % pts.length];
    marker({ x: (pts[i].x + b.x) / 2, z: (pts[i].z + b.z) / 2 }, 0xffffff, .7, { mid: i + 1 });
  }
}
