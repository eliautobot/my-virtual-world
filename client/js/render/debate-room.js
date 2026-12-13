// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A Debate Hall in the browser (docs/features/debate.md, server/debate/): its rooms over the world's socket, its screen and
// its porter's desk.
//   Rooms     app.debate.join(id, { audio }) / leave(id): a debate's room (dbjoin / dbleave) — its state, its lines, its
//             microphones, its captions, its reactions — counted, so the live view (ui/debate-live.js) and the hall's
//             screen share one; joined again after a reconnect. Its sound — the hall's voiced lines (GET
//             /api/debate/clip/<id>) and the speaker's microphone, one after the other — plays while someone here wants it
//             (the live view, or being inside the hall), at the Voices volume (audio/mixer.js).
//   Screen    the screen over the dais (render/furniture-debate.js DEB_SCREEN): on now — the motion, both sides, whose
//             turn, its clock, what was just said; none on — what is coming up (GET /api/debate/list, each minute).
//   Desk      the porter's desk opens the hall's window (ui/debate-desk.js): tapped, or E in reach in player mode.
//   Index     what is on in the city (dbidx; GET /api/debate/index at the start): app.debate.liveAt(b).
import * as THREE from 'three';
import { S, bus } from '../core/state.js';
import { getJSON } from '../core/net.js';
import { DEB_SCREEN, DEB_BOARD_SCREEN } from './furniture-debate.js';
import { SIDE } from '/shared/debate.js';
import { pastRopes, ropeLines } from '/shared/debate-layout.js';
import { interiorBounds } from '/shared/edit.js';
import { toLocal } from '/shared/geom.js';
import { post } from '../core/net.js';
import { level, soundOn } from '../audio/mixer.js';
import { EVENT_APP } from './agents.js';
import { CLIP, CLIP_DUR } from './anim.js';
import { CATALOG } from '/shared/catalog.js';
import { sanitizeAppearance } from '/shared/appearance.js';

let app = null, group = null, desks = [], screens = [], daises = [], entriesRef = null, dirty = true;
const figures = new Map();   // hall b → its moderator at its dais: { extra, look }
const rooms = new Map();   // id → { refs, audio, d, lines, caption, reacts, fns: Set }
let index = [];            // [{ id, b, motion, status: 'live' | 'doors' }]: on now in the city, or about to be (its doors open)
const onAt = b => index.find(x => x.b === b && x.status !== 'doors') || null;   // (a debate on in hall b)
const sessionAt = b => index.find(x => x.b === b) || null;                       // (hall b's chamber the house's: on, or its doors open)
const roles = new Map();   // debate id → this account's part in it ('pro' | 'con' | 'mod' | null): a debater walks past the ropes
const halls = new Map();   // b → { data, at, busy } (GET /api/debate/list: what is coming up, for its screen)
const rc = new THREE.Raycaster(), _v = new THREE.Vector3();
const HIT = new THREE.MeshBasicMaterial({ visible: false });

export function init(a) {
  app = a;
  group = new THREE.Group(); group.name = 'debate-room'; a.stage.scene.add(group);
  bus.on('world', () => { dirty = true; });
  bus.on('frame', frame);
  bus.on('hello', () => { for (const id of rooms.keys()) app.net.send({ t: 'dbjoin', id }); loadIndex(); for (const h of halls.values()) h.at = -Infinity; });
  bus.on('msg:dbs', m => room(m.id, r => {
    const you = r.d?.you, yours = r.d?.yours, can = r.d?.can, booked = r.d?.booked;
    r.d = m.d;
    if (!('yours' in m.d) && yours) r.d.yours = yours;
    // (the room's own updates go to all in it alike: who you are in it is kept from the first, your own)
    if (!('you' in m.d) && you) r.d.you = you;
    if (!m.d.can || !Object.keys(m.d.can).length) r.d.can = can || {};
    if (booked && !('booked' in m.d)) r.d.booked = booked;
    if (Array.isArray(m.lines)) r.lines = m.lines.slice(-200);
  }, 'state'));
  bus.on('msg:dbl', m => room(m.id, r => {
    r.lines.push(m.line); if (r.lines.length > 200) r.lines.splice(0, r.lines.length - 200);
    r.caption = null;
    if (m.line.clip) play(r, { url: `/api/debate/clip/${encodeURIComponent(m.line.clip)}`, role: m.line.role });
    if (m.line.role === 'mod') r.modTalk = performance.now() + (m.line.secs || Math.min(9, 1.2 + String(m.line.text || '').length / 25)) * 1000;   // (its moderator at the dais: speaking)
  }, 'line', m.line));
  bus.on('msg:dbm', m => room(m.id, r => { r.speaking = { role: m.role, at: performance.now() }; play(r, { data: m.data, mime: m.mime, role: m.role }); }, 'mic', m));
  bus.on('msg:dbc', m => room(m.id, r => { r.caption = { role: m.role, text: (r.caption && r.caption.role === m.role ? `${r.caption.text} ${m.text}` : m.text).slice(-400), at: performance.now() }; }, 'caption', m));
  bus.on('msg:dbr', m => room(m.id, r => { r.reacts = { counts: m.counts || {}, at: performance.now() }; }, 'react', m));
  bus.on('msg:dbe', m => room(m.id, () => {}, 'error', m));
  bus.on('msg:dbidx', m => { index = Array.isArray(m.live) ? m.live : []; for (const h of halls.values()) h.at = -Infinity; bus.emit('debate:index', index); });
  bus.on('sound', () => { for (const r of rooms.values()) if (r.el) r.el.volume = vol(); });
  app.hooks.click.unshift(onClick);
  (app.playerTargets ||= []).push(playerTarget);
  app.debate = { join, leave, room: id => rooms.get(id) || null, on, liveAt: onAt, sessionAt, roped, leaveSeat, takeSeat, index: () => index, open: b => openDesk(b), muted: () => muted, mute: v => { muted = !!v; for (const r of rooms.values()) if (muted) stop(r); bus.emit('debate:mute', muted); },
    desks: () => desks.map(d => ({ b: d.b, x: d.x, z: d.z, y: d.y, yaw: d.yaw })), screens: () => screens.map(x => ({ b: x.b, key: x.key })) };
  loadIndex();
}
async function loadIndex() { try { index = (await getJSON('/api/debate/index')).live || []; bus.emit('debate:index', index); } catch { /* the next hello */ } }

// ------------------------------------------------------------------ rooms
function join(id, { audio = false } = {}) {
  let r = rooms.get(id);
  if (!r) { r = { id, refs: 0, audio: 0, d: null, lines: [], caption: null, reacts: null, fns: new Set(), q: [], el: null }; rooms.set(id, r); app.net.send({ t: 'dbjoin', id }); }
  r.refs++; if (audio) r.audio++;
  return r;
}
function leave(id, { audio = false } = {}) {
  const r = rooms.get(id); if (!r) return;
  r.refs--; if (audio) r.audio = Math.max(0, r.audio - 1);
  if (!r.audio) stop(r);
  if (r.refs <= 0) { rooms.delete(id); stop(r); app.net.send({ t: 'dbleave', id }); }
}
/** fn(kind, room, payload) on everything that happens in room id; returns its off(). */
function on(id, fn) { const r = rooms.get(id); if (!r) return () => {}; r.fns.add(fn); return () => r.fns.delete(fn); }
function room(id, change, kind, payload) {
  const r = rooms.get(id); if (!r) return;
  change(r);
  for (const fn of r.fns) { try { fn(kind, r, payload); } catch (e) { console.warn('[debate]', e); } }
  if (r.d) for (const x of screens) if (x.b === r.d.b) x.dirty = true;
}

// ------------------------------------------------------------------ its sound: one thing at a time, in order
let muted = false;
const vol = () => (soundOn() && !muted ? level('voices') : 0);
function play(r, item) {
  if (!r.audio || muted || !soundOn()) return;
  if (r.q.length > 12) r.q.splice(0, r.q.length - 12);   // (far behind: the latest only)
  r.q.push(item);
  if (!r.el) next(r);
}
function next(r) {
  const it = r.q.shift(); if (!it) { r.el = null; return; }
  let url = it.url, own = null;
  if (it.data) {
    try { const bin = atob(it.data), u8 = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k); own = url = URL.createObjectURL(new Blob([u8], { type: it.mime || 'audio/webm' })); } catch { next(r); return; }
  }
  const el = new Audio(url); r.el = el; el.volume = vol();
  const done = () => { if (own) URL.revokeObjectURL(own); if (r.el === el) { r.el = null; next(r); } };
  el.onended = done; el.onerror = done;
  el.play().catch(done);
}
function stop(r) { r.q.length = 0; if (r.el) { try { r.el.pause(); } catch { /* gone */ } r.el = null; } }

// ------------------------------------------------------------------ the desks and screens on the floors drawn
function rebuild() {
  dirty = false;
  const I = app.inter; if (!I) return;
  entriesRef = [I.foc.entries, I.park.entries];
  const was = new Map([...desks, ...screens].map(x => [x.id, x])), nd = [], ns = [];
  daises = [...I.foc.entries, ...I.park.entries].filter(e => e.t === 'debate_dais');
  for (const e of [...I.foc.entries, ...I.park.entries]) {
    const desk = e.t === 'debate_desk' || e.t === 'debate_reception', board = e.t === 'debate_screen' || e.t === 'debate_board';
    if (!desk && !board) continue;
    const id = `${e.lv}:${e.id}`, old = was.get(id);
    if (old && old.x === e.x && old.z === e.z && old.yaw === e.yaw && old.y === e.y) { was.delete(id); (board ? ns : nd).push(old); continue; }
    const g = new THREE.Group(); g.position.set(e.x, e.y, e.z); g.rotation.y = e.yaw; group.add(g);
    const x = { id, b: e.b, f: e.f, x: e.x, y: e.y, z: e.z, yaw: e.yaw, g };
    if (desk) {
      // (the porter's desk, or the hall's long reception counter)
      const big = e.t === 'debate_reception', hit = new THREE.Mesh(new THREE.BoxGeometry(big ? 6.8 : 3.4, 1.3, big ? 1.9 : 1.3), HIT); hit.position.set(0, 0.65, big ? 0.0 : 0.02); g.add(hit);
      hit.userData.desk = x; x.hit = hit; nd.push(x);
    } else {
      const c = document.createElement('canvas'); c.width = 1280; c.height = 720;
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const SC = e.t === 'debate_board' ? DEB_BOARD_SCREEN : DEB_SCREEN;   // (the board behind the reception, or the screen over the dais)
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(SC.w, SC.h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      screen.position.set(0, SC.y, SC.z + 0.004); g.add(screen);
      Object.assign(x, { canvas: c, tex, screen, key: '', dirty: true, room: null }); ns.push(x);
      if (e.t === 'debate_board') { x.ropes = ropes(); g.add(x.ropes); }   // (behind it, the two ways into the chamber: roped off in session)
    }
    if (old) was.delete(id);
  }
  for (const x of was.values()) { if (x.room) leave(x.room, { audio: x.audio }); group.remove(x.g); x.g.traverse(o => { o.geometry?.dispose(); if (o.material && o.material !== HIT && o.material !== BRASS && o.material !== VELVET) { o.material.map?.dispose(); o.material.dispose(); } }); }
  desks = nd; screens = ns;
}
/**
 * The hall's own moderator at its dais while a debate is on there (the product owner, 2026-12-04: "should the moderator
 * appear in that middle seating and not just a voice?"): a figure of the city's library (Hall settings: its look) in the
 * dais's chair, talking with its hands while its words are heard — a figure of the page's own, as the hall's screen is,
 * drawn with the city's people (render/agents.js extra).
 */
function moderators() {
  const extra = app.agents?.extra; if (!extra) return;
  const want = new Set();
  for (const e of daises) {
    const on = onAt(e.b), look = on?.mod?.look; if (!look) continue;
    want.add(e.b);
    let f = figures.get(e.b);
    if (!f) { f = { extra: { x: 0, y: 0, z: 0, yaw: 0, clip: CLIP.sit, ph: 0, pclip: CLIP.sit, pph: 0, w: 0, app: EVENT_APP + figures.size, prop: 0, flags: 4 }, look: '' }; figures.set(e.b, f); }
    if (f.look !== look) { f.look = look; app.agents.setAppearance(f.extra.app, sanitizeAppearance({ char: look, body: look[0] === 'f' ? 1 : 0, height: 1, build: 1 })); }
    const sl = CATALOG.debate_dais.slots[0], c = Math.cos(e.yaw), s = Math.sin(e.yaw);
    const r = rooms.get(on.id), talk = !!(r && r.modTalk > performance.now()), clip = talk ? CLIP.sit_talk : CLIP.sit, t = performance.now() / 1000;
    Object.assign(f.extra, { x: e.x + sl.x * c + sl.z * s, z: e.z - sl.x * s + sl.z * c, y: e.y + (sl.y || 0), yaw: e.yaw + (sl.yaw || 0), clip, pclip: clip, ph: (t / (CLIP_DUR[clip] || 2)) % 1, pph: 0 });
    if (!extra.includes(f.extra)) extra.push(f.extra);
  }
  for (const [b, f] of figures) if (!want.has(b)) { const k = extra.indexOf(f.extra); if (k >= 0) extra.splice(k, 1); }
}
/** Brass stanchions with a crimson velvet rope across each way round the board into the chamber (shared/debate-layout.js
 *  ropeLines: the board stands DEB_FOYER from the front; the ropes 1.2 m behind it, 4.6 m either side), hidden until a
 *  debate has the chamber. */
const BRASS = new THREE.MeshStandardMaterial({ color: '#b8913f', metalness: 0.85, roughness: 0.32 });
const VELVET = new THREE.MeshStandardMaterial({ color: '#7d1020', roughness: 0.78, metalness: 0.0 });
function ropes() {
  const g = new THREE.Group(); g.visible = false; g.name = 'debate-ropes';
  const post = new THREE.CylinderGeometry(0.032, 0.045, 0.9, 14), base = new THREE.CylinderGeometry(0.15, 0.17, 0.045, 24), top = new THREE.SphereGeometry(0.058, 16, 12);
  for (const side of [-1, 1]) {
    const cx = side * 4.6, z = -1.2, x0 = cx - 0.95, x1 = cx + 0.95;
    for (const px of [x0, x1]) {
      const p = new THREE.Mesh(post, BRASS); p.position.set(px, 0.47, z); g.add(p);
      const b = new THREE.Mesh(base, BRASS); b.position.set(px, 0.022, z); g.add(b);
      const t = new THREE.Mesh(top, BRASS); t.position.set(px, 0.95, z); g.add(t);
    }
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(x0, 0.88, z), new THREE.Vector3(cx, 0.72, z), new THREE.Vector3(x1, 0.88, z)]);
    const rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.024, 8, false), VELVET); rope.castShadow = true; g.add(rope);
  }
  return g;
}
let lastPaint = 0;
function frame() {
  if (!S.world) return;
  const I = app.inter;
  if (dirty || (I && (!entriesRef || entriesRef[0] !== I.foc.entries || entriesRef[1] !== I.park.entries))) rebuild();
  moderators();
  if (!screens.length) return;
  const now = performance.now();
  for (const x of screens) {
    // (a hall drawn with a debate on: in its room — its sound only from inside it)
    const live = onAt(x.b)?.id || null, audio = !!live && S.focus?.b === x.b;
    if (x.ropes) x.ropes.visible = !!sessionAt(x.b);   // (its ropes up while its chamber is the house's)
    if (x.room !== live || x.audio !== audio) {
      if (x.room) leave(x.room, { audio: x.audio });
      x.room = live; x.audio = audio; x.dirty = true;
      if (live) join(live, { audio });
    }
    if (!live) { let h = halls.get(x.b); if (!h) halls.set(x.b, h = { data: null, at: -Infinity, busy: false }); if (!h.busy && now - h.at > 60000) loadHall(x.b, h); }   // (-Infinity: due at once — performance.now() starts at 0 with the page)
  }
  if (now - lastPaint < 250) return;   // (its clocks: four times a second)
  lastPaint = now;
  for (const x of screens) paint(x);
}
async function loadHall(b, h) {
  h.busy = true; h.at = performance.now();
  try { h.data = await getJSON(`/api/debate/list?b=${b}`); for (const x of screens) if (x.b === b) x.dirty = true; } catch { /* the next minute */ } finally { h.busy = false; }
}

// ------------------------------------------------------------------ the screen
const clock = s => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const serverNow = () => app.net.realNow() * 1000;
/** A side's chess clock now: what it had when the state was sent, less the time its running turn has taken since. */
export function bankNow(L, s, now = serverNow()) {
  const t = L.turn, run = t && t.side === s && now > Math.max(L.now, t.at) ? (Math.min(now, t.end) - Math.max(L.now, t.at)) / 1000 : 0;
  return Math.max(0, (L.banks?.[s] || 0) - run);
}
/** No fixture to list yet. Use the existing screen texture for a legible welcome sign
 *  instead of leaving most of the foyer and chamber boards blank between debates. */
function welcome(g, W, H, available, lastResult) {
  g.save();
  const bg = g.createRadialGradient(W / 2, H / 3, 12, W / 2, H / 3, W * .65);
  bg.addColorStop(0, '#22504a'); bg.addColorStop(1, '#081e20');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const gold = '#ebc67b', ivory = '#fff4d5';
  g.translate(W / 2, 0);
  g.strokeStyle = gold;
  for (const inset of [26, 38]) {
    g.lineWidth = inset === 26 ? 4 : 1.5;
    g.strokeRect(inset - W / 2, inset, W - 2 * inset, H - 2 * inset);
  }
  const line = (...pts) => {
    g.beginPath(); g.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) g.lineTo(...pts[i]); g.stroke();
  };
  // An open book with a central spine, flanked by two sprays of laurel.
  g.translate(0, lastResult ? 154 : 185);
  for (const side of [-1, 1]) {
    g.save(); g.scale(side, 1); g.strokeStyle = gold; g.lineWidth = 5;
    line([0, 49], [0, -32], [32, -49], [84, -49], [84, 26], [35, 28], [0, 44]);
    line([0, 51], [38, 40], [98, 40], [98, -31]);
    g.lineWidth = 3;
    for (let i = -27; i <= 9; i += 18) line([16, i + 12], [36, i + 2], [67, i]);
    g.beginPath(); g.moveTo(41, 83); g.quadraticCurveTo(156, 80, 151, -66); g.stroke();
    g.fillStyle = gold;
    for (let k = 0; k < 7; k++) {
      const t = k / 7;
      const x = 41 + 230 * t - 120 * t * t, y = 83 - 6 * t - 143 * t * t;
      g.save(); g.translate(x, y); g.rotate(Math.atan2(-6 - 286 * t, 230 - 240 * t));
      for (const s of [-1, 1]) {
        g.beginPath(); g.ellipse(12, s * 10, 16, 5, s * .73, 0, Math.PI * 2); g.fill();
      }
      g.restore();
    }
    line([223, 0], [432, 0]);
    g.restore();
  }
  g.textAlign = 'center'; g.fillStyle = ivory;
  g.font = 'bold 74px Georgia, serif'; g.fillText('The Debating Chamber', 0, 194, W - 154);
  g.fillStyle = gold; g.font = 'italic 45px Georgia, serif';
  g.fillText(available ? 'No debates scheduled' : 'Welcome to the hall', 0, 279);
  g.fillStyle = ivory; g.font = '600 31px system-ui, sans-serif';
  g.fillText("BOOK AT THE PORTER’S DESK", 0, 387);
  g.restore();
}


function paint(x) {
  const r = x.room ? rooms.get(x.room) : null, d = r?.d, L = d?.live;
  const g = x.canvas.getContext('2d'), W = x.canvas.width, H = x.canvas.height;
  const fit = (t, max) => { let s = String(t || ''); while (s.length > 2 && g.measureText(s).width > max) s = s.slice(0, -2) + '…'; return s; };
  if (d && d.status === 'live' && L) {
    const t = L.turn, left = t ? (t.end - serverNow()) / 1000 : L.end ? (L.end - serverNow()) / 1000 : null;
    const last = r.caption ? { role: r.caption.role, text: r.caption.text } : r.lines.at(-1);
    const key = JSON.stringify([d.id, L.step?.label, L.floor, t?.side, t?.said, left === null ? null : Math.ceil(left), L.banks, L.votes, L.voters, last?.text?.slice(-160), r.reacts?.at, L.watching]);
    if (key === x.key && !x.dirty) return;
    x.key = key; x.dirty = false;
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#120d0b'); bg.addColorStop(1, '#22150f');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = '#b8923a'; g.fillRect(48, 96, W - 96, 3);
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#e23b3b'; g.beginPath(); g.arc(70, 58, 12, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.font = '700 30px Georgia, serif'; g.fillText('LIVE', 92, 69);
    g.font = 'italic 600 36px Georgia, serif'; g.fillText(fit(`«${d.motion}»`, W - 420), 180, 70);
    g.textAlign = 'right'; g.fillStyle = 'rgba(255,255,255,0.7)'; g.font = '500 24px system-ui, sans-serif'; g.fillText(`${L.watching} watching`, W - 48, 66); g.textAlign = 'left';
    // the two sides, the one with the floor lit
    const side = (s, x0) => {
      const p = d[s], on = t?.side === s || L.floor === s, col = SIDE[s].color;
      g.fillStyle = on ? col : 'rgba(255,255,255,0.06)'; g.fillRect(x0, 128, 420, 150);
      g.fillStyle = on ? '#ffffff' : col; g.font = '700 22px system-ui, sans-serif'; g.fillText(SIDE[s].name.toUpperCase(), x0 + 24, 164);
      g.fillStyle = '#ffffff'; g.font = '700 42px Georgia, serif'; g.fillText(fit(`${p?.kind === 'agent' ? '🤖 ' : ''}${p?.name || '—'}`, 372), x0 + 24, 218);
      if (L.banks) { g.font = '600 28px ui-monospace, monospace'; g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillText(`⏱ ${clock(bankNow(L, s))}`, x0 + 24, 260); }
      else if (on && left !== null) { g.font = '600 28px ui-monospace, monospace'; g.fillStyle = '#ffffff'; g.fillText(`speaking · ${clock(left)}`, x0 + 24, 260); }
    };
    side('pro', 48); side('con', W - 468);
    g.textAlign = 'center'; g.fillStyle = '#e0b23c'; g.font = '700 24px system-ui, sans-serif'; g.fillText(fit((L.step?.label || 'Starting').toUpperCase(), 330), W / 2, 176);
    if (left !== null && left >= 0) { g.fillStyle = '#ffffff'; g.font = '700 64px ui-monospace, monospace'; g.fillText(clock(left), W / 2, 248); }
    if (L.floor === 'mod') { g.fillStyle = 'rgba(255,255,255,0.75)'; g.font = '500 24px system-ui, sans-serif'; g.fillText(`${L.names?.mod || 'The moderator'} has the floor`, W / 2, 278); }
    if (L.votes) { g.fillStyle = '#e0b23c'; g.font = '700 30px system-ui, sans-serif'; g.fillText(`THE HOUSE VOTES ${L.votes === 'before' ? 'BEFORE' : 'AFTER'} · ${L.voters || 0} so far`, W / 2, 330); }
    g.textAlign = 'left';
    // what was just said
    if (last) {
      g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(48, 360, W - 96, 300);
      g.fillStyle = last.role === 'pro' ? '#8fb0ea' : last.role === 'con' ? '#eba19f' : '#e0b23c'; g.font = '700 24px system-ui, sans-serif';
      g.fillText(last.role === 'mod' ? (L.names?.mod || 'The Moderator') : (last.name || d[last.role]?.name || ''), 76, 400);
      g.fillStyle = '#ffffff'; g.font = '500 34px Georgia, serif';
      const words = String(last.text || '').split(/\s+/), rows = []; let row = '';
      for (const w of words) { const tryRow = row ? `${row} ${w}` : w; if (g.measureText(tryRow).width > W - 160) { rows.push(row); row = w; } else row = tryRow; }
      if (row) rows.push(row);
      rows.slice(-6).forEach((t2, k) => g.fillText(t2, 76, 448 + k * 42));
    }
    if (r.reacts && performance.now() - r.reacts.at < 2500) {
      const words = { clap: 'Applause', laugh: 'Laughter', hear: 'Hear, hear!', boo: 'Boos' }, s = Object.entries(r.reacts.counts).map(([k, n]) => `${words[k] || k} ×${n}`).join('   ·   ');
      g.textAlign = 'right'; g.font = '600 30px system-ui, sans-serif'; g.fillStyle = '#ffffff'; g.fillText(s, W - 64, 690); g.textAlign = 'left';
    }
    x.tex.needsUpdate = true;
    return;
  }
  // none on: what is coming up
  const h = halls.get(x.b)?.data, next = (h?.upcoming || []).slice(0, 3), past = (h?.past || []).find(p => p.status === 'done');
  const key = JSON.stringify(['idle', !!h, next.map(p => [p.id, p.motion, p.starts, p.pro?.name, p.con?.name, !!p.doors]), past?.id]);
  if (key === x.key && !x.dirty) return;
  x.key = key; x.dirty = false;
  if (!next.length) welcome(g, W, H, !!h, !!past?.result);
  else {
    const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#16100d'); bg.addColorStop(1, '#2a1a12');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = '#b8923a'; g.fillRect(56, 104, W - 112, 3);
    g.fillStyle = '#ffffff'; g.font = '700 46px Georgia, serif'; g.fillText('THE DEBATING CHAMBER', 56, 82);
    g.textAlign = 'right'; g.fillStyle = 'rgba(255,255,255,0.65)'; g.font = '500 24px system-ui, sans-serif'; g.fillText('BOOK AT THE PORTER\'S DESK', W - 56, 80); g.textAlign = 'left';
    g.fillStyle = '#e0b23c'; g.font = '700 24px system-ui, sans-serif'; g.fillText('COMING UP', 56, 160);
    next.forEach((p, k) => {
      const y = 214 + k * 120;
      g.fillStyle = '#ffffff'; g.font = 'italic 600 36px Georgia, serif'; g.fillText(fit(`«${p.motion}»`, W - 112), 56, y);
      g.fillStyle = 'rgba(255,255,255,0.75)'; g.font = '500 26px system-ui, sans-serif';
      g.fillText(fit(`${p.pro?.name || 'open seat'} for · ${p.con?.name || 'open seat'} against · ${new Date(p.starts).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}${p.doors ? ' · doors open: take your seats' : ''}`, W - 112), 56, y + 40);
    });
  }
  if (past?.result) {
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.font = '500 24px system-ui, sans-serif';
    g.fillText(fit(`Last: «${past.motion}» — ${past.result.winner === 'tie' ? 'a tie' : `${past[past.result.winner]?.name || ''} won`}${past.result.conceded ? ` (${past[past.result.conceded]?.name || 'the other side'} conceded)` : `, ${past.result.pro}–${past.result.con}`}`, W - 112), 56, H - (next.length ? 40 : 76));
  }
  x.tex.needsUpdate = true;
}

// ------------------------------------------------------------------ the desk: tapped, or E in reach
function openDesk(b) { import('../ui/debate-desk.js').then(m => m.openDebateDesk(app, { b, tab: onAt(b) ? 'now' : 'next' })).catch(() => {}); }
function onClick(e) {
  if (!desks.length || S.mode === 'furnish') return false;
  if (app.hooks.hover.some(fn => { try { return fn({ x: e.clientX, y: e.clientY }); } catch { return false; } })) return false;
  rc.ray.copy(app.cam.rayAt(e.clientX, e.clientY)); rc.far = 140; rc.camera = app.stage.camera;
  const hit = rc.intersectObjects(desks.map(x => x.hit), false)[0];
  if (!hit) return false;
  const bh = app.blds?.pick?.(rc.ray, S.focus?.b, app.inter?.cutY);
  if (bh && bh.b !== S.focus?.b && bh.d < hit.distance - 0.5) return false;   // another building stands in front of it
  openDesk(hit.object.userData.desk.b);
  return true;
}
function playerTarget(P) {
  let best = null;
  const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
  for (const x of desks) {
    x.hit.getWorldPosition(_v);
    const dx = _v.x - P.x, dz = _v.z - P.z, d = Math.hypot(dx, dz);
    if (d > (x.hit.geometry.parameters.width > 4 ? 4.2 : 3.2) || Math.abs(x.y - P.y) > 1.5 || (best && d >= best.d)) continue;
    best = { d, x, faced: d > 0.01 && (dx * fx + dz * fz) / d > 0.8 };
  }
  // (at its ropes, in a session: the same way in — a seat)
  const at = P.ctx >= 0 && (P.ctx & 63) === 0 ? ropesNear(P.ctx >> 6, P) : null;
  if (at && (!best || at.d < best.d)) best = { d: at.d, x: { b: P.ctx >> 6 } };
  if (!best) return null;
  const b = best.x.b, sess = sessionAt(b);
  if (sess && P.state !== 'use' && !mayPass(sess)) {
    // (in a session its reception is what everyone at it comes for: looked at, it comes before talking to whoever
    // stands there too — the queue at its counter, someone waiting by it — as a bartender does, player.js findTarget)
    return { d: best.faced ? 0.01 : best.d, html: `🎟 Take a seat <span class="dim">· ${sess.status === 'live' ? 'a debate is on' : 'its doors are open'}: «${esc(clip(sess.motion, 48))}»</span>`, act: () => takeSeat(b) };
  }
  if (!desks.some(x => x === best.x)) return null;
  return { d: best.d, html: onAt(b) ? '🎙️ The porter <span class="dim">· a debate is on: watch it, or book one</span>' : '🎙️ The porter <span class="dim">· debates coming up, book one</span>', act: () => openDesk(b) };
}
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clip = (t, n) => (String(t).length > n ? `${String(t).slice(0, n - 1)}…` : String(t));

// ------------------------------------------------------------------ its house in session: the ropes, a seat
/** Whether this page's player may walk past hall b's ropes now: one of its debaters or its moderator (its part, asked once). */
function mayPass(sess) {
  if (!roles.has(sess.id)) { roles.set(sess.id, null); getJSON(`/api/debate/get?id=${encodeURIComponent(sess.id)}`).then(g => roles.set(sess.id, g.debate?.you || null)).catch(() => roles.delete(sess.id)); }
  return !!roles.get(sess.id);
}
/** Whether (building b's own x, z on its floor 0) is past its ropes for this page's player while it is in session
 *  (player/player.js: walls to it) — its debaters pass. */
function roped(b, lx, lz) {
  const sess = sessionAt(b); if (!sess) return false;
  const B = S.world.buildings[b]; if (!B?.debate) return false;
  return pastRopes(interiorBounds(B), lz) && !mayPass(sess);
}
/** The player near hall b's ropes (in its entrance hall): { d } or null. */
function ropesNear(b, P) {
  const B = S.world.buildings[b]; if (!B?.debate || !sessionAt(b)) return null;
  const { x: lx, z: lz } = toLocal(B, P.x, P.z);
  let best = null;
  for (const [x0, x1, z] of ropeLines(interiorBounds(B), B.door?.x || 0)) { const d = Math.hypot(lx - (x0 + x1) / 2, lz - z); if (d < 2.6 && (!best || d < best.d)) best = { d }; }
  return best;
}
/** Play mode, in hall b's entrance hall while it is in session: the reception shows the player to a free seat. */
async function takeSeat(b) {
  try {
    const r = await post('/api/debate/seat', { b });
    const e = app.inter?.foc?.entries?.find(x => x.b === r.b && x.id === r.item);
    if (!e || !app.player?.sitAt?.(e, r.slot)) throw new Error('That seat could not be reached');
    app.toast?.('You take your seat in the house', 'good', 2200);
  } catch (x) { if (!x.quiet) app.toast?.(x.message || 'No seat now', 'bad', 3000); }
}
/** Standing up in a hall's house while it is in session: back to its entrance hall (the server shows the way). → whether
 *  that is what happens (then the player stays seated until the server moves it). */
function leaveSeat(P) {
  if (!(P.ctx >= 0) || (P.ctx & 63) !== 0) return false;
  const b = P.ctx >> 6, sess = sessionAt(b); if (!sess || P.slot?.use !== 'debate' || mayPass(sess)) return false;
  post('/api/debate/unseat', { b }).catch(x => { if (!x.quiet) app.toast?.(x.message || 'You could not leave just now', 'bad', 2600); });
  return true;
}
