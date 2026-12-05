// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// An Art Center's lobby (server/world/layouts.js artLobby; 2026-12-03, the product owner: "art shows ... through the
// reception desk ... a dashboard with the shows going on now, and future shows and their information"): its reception desk
// opens the reception's window (ui/art-desk.js) — tapped, or E in reach in player mode — and the screen behind it shows
// what is on in its halls now and what comes next (GET /api/art/center: drawn when one is in sight, again every minute and
// at once when a show changes anywhere).
import * as THREE from 'three';
import { S, bus } from '../core/state.js';
import { getJSON } from '../core/net.js';
import { SHOW_SCREEN } from './furniture.js';

let app = null, group = null, desks = [], boards = [], entriesRef = null, dirty = true;
const centers = new Map();   // b → { data, at, busy }
const rc = new THREE.Raycaster(), _v = new THREE.Vector3();
const HIT = new THREE.MeshBasicMaterial({ visible: false });

export function init(a) {
  app = a;
  group = new THREE.Group(); group.name = 'art-lobby'; a.stage.scene.add(group);
  bus.on('world', () => { dirty = true; });
  // (due again at once: -Infinity, not 0 — performance.now() starts at 0 with the page, so "0" waited out its first minute)
  bus.on('msg:art', () => { for (const c of centers.values()) c.at = -Infinity; });
  bus.on('hello', () => { for (const c of centers.values()) c.at = -Infinity; });
  bus.on('frame', frame);
  app.hooks.click.unshift(onClick);
  (app.playerTargets ||= []).push(playerTarget);
  app.artLobby = { open: b => openDesk(b), desks: () => desks.map(d => ({ b: d.b, f: d.f, x: d.x, z: d.z, y: d.y, yaw: d.yaw })), boards: () => boards.map(x => ({ b: x.b, key: x.key })) };
}

// ------------------------------------------------------------------ the desks and screens on the floors drawn
function rebuild() {
  dirty = false;
  const I = app.inter; if (!I) return;
  entriesRef = [I.foc.entries, I.park.entries];
  const was = new Map([...desks, ...boards].map(x => [x.id, x])), nd = [], nb = [];
  for (const e of [...I.foc.entries, ...I.park.entries]) {
    if (e.t !== 'art_reception' && e.t !== 'show_board') continue;
    const id = `${e.lv}:${e.id}`, old = was.get(id);
    if (old && old.x === e.x && old.z === e.z && old.yaw === e.yaw && old.y === e.y) { was.delete(id); (e.t === 'show_board' ? nb : nd).push(old); continue; }
    const g = new THREE.Group(); g.position.set(e.x, e.y, e.z); g.rotation.y = e.yaw; group.add(g);
    const x = { id, b: e.b, f: e.f, x: e.x, y: e.y, z: e.z, yaw: e.yaw, g };
    if (e.t === 'art_reception') {
      const hit = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.3, 1.6), HIT); hit.position.set(0, 0.65, 0.05); g.add(hit);
      hit.userData.desk = x; x.hit = hit; nd.push(x);
    } else {
      const c = document.createElement('canvas'); c.width = 1280; c.height = 720;
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(SHOW_SCREEN.w, SHOW_SCREEN.h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      screen.position.set(0, SHOW_SCREEN.y, SHOW_SCREEN.z + 0.004); g.add(screen);
      Object.assign(x, { canvas: c, tex, screen, key: '' }); nb.push(x);
    }
    if (old) was.delete(id);
  }
  for (const x of was.values()) { group.remove(x.g); x.g.traverse(o => { o.geometry?.dispose(); if (o.material && o.material !== HIT) { o.material.map?.dispose(); o.material.dispose(); } }); }
  desks = nd; boards = nb;
  for (const x of boards) paint(x);
}
function frame() {
  if (!S.world) return;
  const I = app.inter;
  if (dirty || (I && (!entriesRef || entriesRef[0] !== I.foc.entries || entriesRef[1] !== I.park.entries))) rebuild();
  if (!boards.length) return;
  const now = performance.now();
  for (const b of new Set(boards.map(x => x.b))) {
    let c = centers.get(b); if (!c) centers.set(b, c = { data: null, at: -Infinity, busy: false });   // (its first look: at once)
    if (!c.busy && now - c.at > 60000) load(b, c);
  }
}
async function load(b, c) {
  c.busy = true; c.at = performance.now();
  try { c.data = await getJSON(`/api/art/center?b=${b}`); for (const x of boards) if (x.b === b) paint(x); } catch { /* the next minute */ } finally { c.busy = false; }
}

// ------------------------------------------------------------------ the screen: on now, coming next
const when = ms => new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' });
function paint(x) {
  const d = centers.get(x.b)?.data;
  const open = d ? d.halls.flatMap(h => h.open.map(s => ({ ...s, hall: h.name }))) : [], next = d ? d.halls.flatMap(h => h.next.map(s => ({ ...s, hall: h.name }))).sort((p, q) => p.starts - q.starts) : [];
  const key = d ? JSON.stringify([d.name, open.map(s => [s.id, s.title, s.host, s.walls, s.ends]), next.slice(0, 3).map(s => [s.id, s.title, s.host, s.starts])]) : 'loading';
  if (x.key === key) return;
  x.key = key;
  const g = x.canvas.getContext('2d'), W = x.canvas.width, H = x.canvas.height;
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#0f1622'); bg.addColorStop(1, '#1d1420');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.fillStyle = '#a8802f'; g.fillRect(56, 104, W - 112, 3);
  const fit = (t, max) => { let s = String(t || ''); while (s.length > 2 && g.measureText(s).width > max) s = s.slice(0, -2) + '…'; return s; };
  g.textBaseline = 'alphabetic'; g.fillStyle = '#ffffff'; g.font = '700 46px system-ui, sans-serif';
  g.fillText(fit((d?.name || 'Art Center').toUpperCase(), W - 420), 56, 82);
  g.fillStyle = 'rgba(255,255,255,0.65)'; g.font = '500 26px system-ui, sans-serif'; g.textAlign = 'right';
  g.fillText('EXHIBITIONS · BOOK AT THE DESK', W - 56, 80); g.textAlign = 'left';
  const section = (y, label, list, max, line) => {
    g.fillStyle = '#e0b23c'; g.font = '700 24px system-ui, sans-serif'; g.fillText(label, 56, y);
    y += 16;
    if (!list.length) { g.fillStyle = 'rgba(255,255,255,0.55)'; g.font = 'italic 500 28px system-ui, sans-serif'; g.fillText(!d ? '…' : label === 'NOW SHOWING' ? 'Nothing on just now — the halls are free to book' : 'Nothing booked yet', 56, y + 42); return y + 70; }   // (not yet heard: no claim either way)
    for (const s of list.slice(0, max)) {
      g.fillStyle = '#ffffff'; g.font = '700 38px system-ui, sans-serif'; g.fillText(fit(s.title, W - 520), 56, y + 46);
      g.fillStyle = 'rgba(255,255,255,0.72)'; g.font = '500 26px system-ui, sans-serif'; g.fillText(fit(`${s.hostBy?.kind === 'agent' ? '🤖 ' : ''}${s.host}`, W - 520), 56, y + 82);
      g.textAlign = 'right'; g.fillStyle = 'rgba(255,255,255,0.85)'; g.font = '600 26px system-ui, sans-serif';
      g.fillText(fit(line(s), 420), W - 56, y + 46);
      g.fillStyle = 'rgba(255,255,255,0.55)'; g.font = '500 24px system-ui, sans-serif';
      g.fillText(fit(`${s.hall}${s.whole ? '' : ` · wall${s.walls?.length === 1 ? '' : 's'} ${(s.walls || []).join(', ')}`}`, 420), W - 56, y + 82);
      g.textAlign = 'left';
      y += 104;
    }
    return y;
  };
  let y = section(160, 'NOW SHOWING', open, 3, s => `until ${when(s.ends)}`);
  section(Math.max(y + 24, 420), 'COMING UP', next, Math.max(1, Math.min(3, Math.floor((H - Math.max(y + 24, 420) - 30) / 104))), s => `from ${when(s.starts)}`);
  x.tex.needsUpdate = true;
}

// ------------------------------------------------------------------ the desk: tapped, or E in reach
function openDesk(b) { import('../ui/art-desk.js').then(m => m.openArtDesk(app, { b })).catch(() => {}); }
function onClick(e) {
  if (!desks.length || S.mode === 'furnish') return false;
  if (app.hooks.hover.some(fn => { try { return fn({ x: e.clientX, y: e.clientY }); } catch { return false; } })) return false;
  rc.ray.copy(app.cam.rayAt(e.clientX, e.clientY)); rc.far = 120; rc.camera = app.stage.camera;
  const hit = rc.intersectObjects(desks.map(x => x.hit), false)[0];
  if (!hit) return false;
  const bh = app.blds?.pick?.(rc.ray, S.focus?.b, app.inter?.cutY);
  if (bh && bh.b !== S.focus?.b && bh.d < hit.distance - 0.5) return false;   // another building stands in front of it
  openDesk(hit.object.userData.desk.b);
  return true;
}
function playerTarget(P) {
  let best = null;
  for (const x of desks) {
    x.hit.getWorldPosition(_v);
    const d = Math.hypot(_v.x - P.x, _v.z - P.z);
    if (d > 3.4 || Math.abs(x.y - P.y) > 1.5 || (best && d >= best.d)) continue;
    best = { d, x };
  }
  if (!best) return null;
  return { d: best.d, html: '🛎️ Exhibitions <span class="dim">· see what is on, book a show</span>', act: () => openDesk(best.x.b) };
}
