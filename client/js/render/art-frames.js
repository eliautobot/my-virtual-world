// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Art in its frames (docs/features/art.md; server/art/art.js says what each frame shows): the works hanging on the floor
// being looked at, each fitted on its frame's mat at its own shape (shared/art.js fitInFrame), with a small plaque — its
// title, artist and medium — beside it when one comes near. Tapping a work (or E, walked up to it) opens it
// (ui/art-panel.js): the picture large, its words, the artist's other works; whoever may hang art there changes it.
//
// Light on the network and the GPU (2026-12-03, the product owner: "performance, UI and experience is key"):
// - only the floors drawn ask what hangs there (GET /api/art/floor), once, then again only when the server says that
//   floor changed ({ t: 'art', lv: [[lv, version]] }) — nothing for floors nobody is on;
// - a picture is fetched once (the browser keeps it a day) and decoded small (TIER.low on its long side) for every frame,
//   sharp (TIER.high) only where it fills more of the screen than the small one has pixels for — the nearest few
//   (HIGH_MAX) — the rest given back as one walks on;
// - decoding is two at a time, nearest first, off the main thread (createImageBitmap);
// - plaques are drawn only near (PLAQUE_M) and given back far away.
// A frame takes the shape of the work in it (shared/art.js shownFrame: its placed size is the room a work may take, the
// frame drawn here round the work, the furniture's own frame hidden — a show's work reshapes it, the item never changes).
// A frame with nothing in it is not drawn at all (2026-12-03, the product owner: "only show the frames with actual images on
// them ... instead of a bunch of empty frames"), but while furnishing, where its owner hangs a work in it. The curator of a
// coming show sees its works in their frames while hanging them (curating(): ui/art-panel.js), before anyone else does.
import * as THREE from 'three';
import { S, bus, bld } from '../core/state.js';
import { getJSON } from '../core/net.js';
import { INDOOR_SIGNS, isArtFrame, indoorSignFaces, signGeoKey } from '/shared/signs.js';
import { shownFrame } from '/shared/art.js';
import { artOnOuterWall } from '/shared/edit.js';
import { furnitureGeometry } from './furniture.js';

const TIER = { low: 384, high: 1024 }, HIGH_MAX = 6, PLAQUE_M = 9, DECODES = 2;
const PLANE = new THREE.PlaneGeometry(1, 1);
const HIT = new THREE.MeshBasicMaterial({ visible: false });
const WAITING = new THREE.MeshStandardMaterial({ color: 0xd9d6cf, roughness: 0.95 });   // (a work being fetched: its shape, plain)
const rc = new THREE.Raycaster(), _v = new THREE.Vector3();

let app = null, group = null, frames = [], entriesRef = null, dirty = true, lastTier = 0, panelReady = false;
const floors = new Map();     // 'b:f' → { b, f, lv, v, data, loading, again }
const pics = new Map();       // url → { blob: Promise<Blob>|null, tex: { low?, high? }: { texture|null, loading, refs } , used }
let decoding = 0;
const queue = [];             // [{ url, tier, d }]

export function init(a) {
  app = a;
  group = new THREE.Group(); group.name = 'art'; a.stage.scene.add(group);
  bus.on('world', ev => { if (!ev || ev.levels?.size) dirty = true; });
  bus.on('auth', () => { for (const F of floors.values()) F.v = -1; dirty = true; });
  bus.on('hello', () => { for (const F of floors.values()) F.v = -1; dirty = true; });   // (connected again: what changed while away)
  bus.on('msg:art', m => {
    for (const [lv, v] of m.lv || []) for (const F of floors.values()) if (F.lv === lv && F.v !== v) load(F);
  });
  bus.on('frame', frame);
  bus.on('mode', () => { for (const x of frames) visible(x); });
  app.hooks.click.unshift(onClick);
  (app.playerTargets ||= []).push(playerTarget);
  let cur = null;   // the coming show being hung: { id, b, f }
  const curating = c => { cur = c || null; for (const x of frames) show(x); };
  app.art = { curating, curatingNow: () => cur, openShows: (b, f) => import('../ui/art-panel.js').then(m => m.openFloorShows(app, b, f)), open: (b, f, id) => openFrame(frames.find(x => x.b === b && x.f === f && x.id === id) || { b, f, id }), preview, floor: (b, f) => floors.get(`${b}:${f}`)?.data || null, refresh: (b, f) => { const F = floors.get(`${b}:${f}`); if (F) load(F); }, list: () => frames, failed: url => Object.values(pics.get(url)?.tex || {}).map(T => T.failed).filter(Boolean) };
}

// ------------------------------------------------------------------ what each floor shows
async function load(F) {
  if (F.loading) { F.again = true; return; }
  F.loading = true;
  try {
    const d = await getJSON(`/api/art/floor?b=${F.b}&f=${F.f}`);
    F.data = d; F.lv = d.lv; F.v = d.v;
    for (const x of frames) if (x.b === F.b && x.f === F.f) show(x);
    bus.emit('art:floor', { b: F.b, f: F.f, data: d });
  } catch { F.v = -1; } finally {
    F.loading = false;
    if (F.again) { F.again = false; load(F); }
  }
}

// ------------------------------------------------------------------ the frames on the floors drawn
function rebuild() {
  dirty = false;
  const I = app.inter; if (!I) return;
  entriesRef = [I.foc.entries, I.park.entries];
  const keep = new Map(frames.map(x => [x.key, x])), next = [], want = new Set();
  for (const e of [...I.foc.entries, ...I.park.entries]) {
    if (!isArtFrame(e.t)) continue;
    const B = bld(e.b); if (!B) continue;
    const key = `${e.lv}:${e.id}`, old = keep.get(key);
    want.add(`${e.b}:${e.f}`);
    if (old && old.it === e.it && old.x === e.x && old.z === e.z && old.yaw === e.yaw) { keep.delete(key); old.e = e; next.push(old); visible(old); continue; }
    const g = new THREE.Group(); g.position.set(e.x, e.y, e.z); g.rotation.y = e.yaw; group.add(g);
    const F = indoorSignFaces(e.it)[0], hit = new THREE.Mesh(PLANE, HIT);
    hit.position.set(F.x, F.y, F.z + 0.002); hit.scale.set(F.w, F.h, 1); g.add(hit);
    const x = { key, e, lv: e.lv, id: e.id, b: e.b, f: e.f, t: e.t, it: e.it, x: e.x, z: e.z, yaw: e.yaw, g, hit, face: F, pic: null, plaque: null, work: null, url: null, tier: null, d: Infinity,
      outer: artOnOuterWall(B, e.it) };   // (on the building's own wall: no art there — shared/edit.js; seen only while furnishing)
    hit.userData.art = x;
    next.push(x);
    if (old) keep.delete(key);
  }
  for (const x of keep.values()) drop(x);
  frames = next;
  if (frames.length && !panelReady) { panelReady = true; import('../ui/art-panel.js').catch(() => { panelReady = false; }); }   // (a floor with art: its panel ready before the first tap)
  for (const k of [...floors.keys()]) if (!want.has(k)) floors.delete(k);
  for (const k of want) {
    let F = floors.get(k);
    if (!F) { const [b, f] = k.split(':').map(Number); F = { b, f, lv: null, v: -1, data: null, loading: false, again: false }; floors.set(k, F); }
    if (F.v === -1 || !F.data) load(F); else for (const x of frames) if (`${x.b}:${x.f}` === k) show(x);
  }
}
/** Whether frame x is one the show being hung may hang in: on its floor, on one of the walls it booked (none named: all). */
function curatable(x) {
  const cur = app.art?.curatingNow?.(); if (!cur || cur.b !== x.b || cur.f !== x.f) return false;
  const claim = floors.get(`${x.b}:${x.f}`)?.data?.preview?.[cur.id]?.claim;
  return !claim || claim.includes(x.id);
}
/** Frame x as its floor says: its work fitted on the mat (waiting plain while its picture comes), or empty. */
function show(x) {
  const d = floors.get(`${x.b}:${x.f}`)?.data;
  // (its curator: the show being hung, as it will hang, on its own walls — the rest of the floor as it is)
  const pv = curatable(x) ? d?.preview?.[app.art.curatingNow().id] : null;
  const s = x.outer ? null : pv ? (pv.hang?.[x.id] ? { work: pv.hang[x.id], from: 'preview' } : null) : d?.frames?.[x.id] || null, w = s?.work || null;
  const same = w && x.work && w.id === x.work.id && w.title === x.work.title && w.artist === x.work.artist && w.medium === x.work.medium && JSON.stringify(w.frame || null) === JSON.stringify(x.work.frame || null) && JSON.stringify(w.votes || null) === JSON.stringify(x.work.votes || null);
  x.from = s?.from || null;
  if (same) { place(x); visible(x); return; }
  clearPic(x); clearPlaque(x);
  x.work = w; x.url = w?.url || null;
  visible(x);
  if (!w) return;
  x.pic = new THREE.Mesh(PLANE, WAITING); x.pic.userData.art = x; x.g.add(x.pic);
  place(x);
  x.want = null; x.has = null;   // (the next look at the camera picks its tier)
}
/** The frame as the work shapes it within its space (it: the item, or its size while its handles drag), the picture on
 *  its mat, the plaque beside it. */
function place(x, it0 = x.it) {
  if (!x.pic || !x.work) return;
  // (the work's own frame, wherever it hangs: its style on a wall frame, its colour on either — shared/art.js normalizeFrame)
  const fr = x.work.frame, wall = INDOOR_SIGNS[it0.t]?.family === 'art', it = fr?.style && wall ? { ...it0, v: fr.style === 'gallery' ? undefined : fr.style } : it0;
  const S2 = shownFrame(it, x.work), F = indoorSignFaces({ ...it, fw: S2.face.w, fh: S2.face.h })[0];
  x.pic.position.set(0, F.y, F.z + 0.0015); x.pic.scale.set(S2.picture.w, S2.picture.h, 1);
  x.hit.position.set(F.x, F.y, F.z + 0.002); x.hit.scale.set(F.w, F.h, 1);
  frameMesh(x, signGeoKey({ t: it.t, v: it.v, fw: F.w, fh: F.h }) + (fr?.color ? `~${fr.color}` : ''));
  x.shownFace = F;
  if (x.plaque) placePlaque(x, F);
}
const ONE = new THREE.Matrix4(), WHITE = new THREE.Color('#ffffff');
/** The frame drawn round a work (the furniture's own geometry for that size, in the interiors' own material). */
function frameMesh(x, key) {
  if (x.fmKey === key && x.fm) return;
  dropFrameMesh(x);
  const G = furnitureGeometry(key), mat = app.inter?.furnMat; if (!G?.geo || !mat) return;
  const im = new THREE.InstancedMesh(G.geo, mat, 1);
  im.setMatrixAt(0, ONE); im.setColorAt(0, WHITE); im.computeBoundingSphere();
  im.castShadow = true; im.receiveShadow = true; im.userData.art = x;
  x.fm = im; x.fmKey = key; x.g.add(im);
}
function dropFrameMesh(x) { if (x.fm) { x.g.remove(x.fm); x.fm.dispose(); x.fm = null; x.fmKey = null; } }
/** The furniture's own frame: hidden under a work (drawn here at the work's shape: frameMesh); an empty one drawn only
 *  while furnishing, or while a show of this floor is being hung (where works go in it). */
function visible(x) {
  const empty = S.mode === 'furnish' || (!x.outer && curatable(x)), hide = x.work ? true : !empty;
  if (!!x.e?._hid !== hide) app.inter?.setHidden?.(x.e, hide);
}
function clearPic(x) {
  if (x.pic) { x.g.remove(x.pic); x.pic = null; }
  dropFrameMesh(x); x.shownFace = null;
  x.hit.position.set(x.face.x, x.face.y, x.face.z + 0.002); x.hit.scale.set(x.face.w, x.face.h, 1);
  if (x.url && x.want) release(x.url, x.want);
  if (x.url && x.has && x.has !== x.want) release(x.url, x.has);
  x.want = null; x.has = null;
}
/** Frame x shows its picture at `tier` (decoded): the one it showed before is given back. */
function apply(x, tier) {
  const T = pics.get(x.url)?.tex[tier]; if (!T?.texture || !x.pic) return;
  x.pic.material = materialFor(T.texture);
  if (x.has && x.has !== tier) release(x.url, x.has);
  x.has = tier;
}
function drop(x) { clearPic(x); clearPlaque(x); group.remove(x.g); }
/** While a frame is resized by its handles (ui/editors.js): its work on the mat of that size (null: as it is). */
function preview(lv, id, size) {
  const x = frames.find(q => q.lv === lv && q.id === id); if (!x) return;
  const it = size ? { ...x.it, fw: size.w, fh: size.h } : x.it;
  if (x.work) { place(x, it); return; }
  const F = indoorSignFaces(it)[0];
  x.hit.position.set(F.x, F.y, F.z + 0.002); x.hit.scale.set(F.w, F.h, 1);
}

// ------------------------------------------------------------------ pictures: fetched once, decoded small or sharp
function pic(url) { let P = pics.get(url); if (!P) { P = { blob: null, tex: {}, used: 0 }; pics.set(url, P); } return P; }
function want(url, tier, d) {
  const P = pic(url), T = P.tex[tier] || (P.tex[tier] = { texture: null, loading: false, refs: 0 });
  T.refs++;
  if (!T.texture && !T.loading) { T.loading = true; queue.push({ url, tier, d }); pump(); }
  return T;
}
function release(url, tier) {
  const P = pics.get(url), T = P?.tex[tier]; if (!T) return;
  T.refs = Math.max(0, T.refs - 1);
  if (T.refs === 0 && T.texture) { T.texture.dispose(); delete P.tex[tier]; }
  if (P && !Object.keys(P.tex).length) { P.blob = null; pics.delete(url); }
}
function pump() {
  while (decoding < DECODES && queue.length) {
    queue.sort((a, b) => a.d - b.d);
    const job = queue.shift(), P = pics.get(job.url), T = P?.tex[job.tier];
    if (!T || T.refs === 0) { if (P && T && !T.refs) delete P.tex[job.tier]; continue; }   // (nobody wants it any more)
    decoding++;
    decode(job.url, job.tier).then(tex => {
      const T2 = pics.get(job.url)?.tex[job.tier];
      if (!T2 || T2.refs === 0) { tex?.dispose(); if (T2) delete pics.get(job.url).tex[job.tier]; return; }
      T2.texture = tex; T2.loading = false;
      for (const x of frames) if (x.url === job.url && x.want === job.tier) apply(x, job.tier);
    }).catch(e => { const T2 = pics.get(job.url)?.tex[job.tier]; if (T2) { T2.loading = false; T2.failed = String(e?.message || e).slice(0, 120); } })
      .finally(() => { decoding--; pump(); });
  }
}
async function decode(url, tier) {
  const P = pic(url);
  P.blob ||= fetch(url, { cache: 'default', credentials: 'same-origin' }).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); });
  const blob = await P.blob;
  const full = await createImageBitmap(blob);
  const k = Math.min(1, TIER[tier] / Math.max(full.width, full.height)), w = Math.max(1, Math.round(full.width * k)), h = Math.max(1, Math.round(full.height * k));
  let bmp = full;
  if (k < 1) { bmp = await createImageBitmap(full, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }); full.close(); }
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0); bmp.close();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}
const mats = new WeakMap();
/** A work's picture lit as a gallery lights it: its own colours, a little light of its own so a dim room doesn't drown it. */
function materialFor(tex) {
  let m = mats.get(tex);
  if (!m) { m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.28 }); mats.set(tex, m); tex.addEventListener('dispose', () => m.dispose()); }
  return m;
}

// ------------------------------------------------------------------ plaques
function plaqueTexture(w) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160;
  const x = c.getContext('2d');
  x.fillStyle = '#f7f5f0'; x.fillRect(0, 0, 512, 160);
  x.fillStyle = '#1b1c1f'; x.textBaseline = 'top';
  const fit = (t, font, max) => { x.font = font; let s = String(t || ''); while (s.length > 1 && x.measureText(s).width > max) s = s.slice(0, -2) + '…'; return s; };
  x.fillText(fit(w.title, '600 34px system-ui, sans-serif', 470), 22, 20);
  x.fillStyle = '#3d4046'; x.fillText(fit(w.artist, '400 27px system-ui, sans-serif', 470), 22, 66);
  // (its likes and dislikes when its artist shows them: docs/features/art.md)
  const v = w.votes && (w.mine ? w.showVotes : true) ? w.votes : null;
  if (w.medium) { x.fillStyle = '#7a7d84'; x.fillText(fit(w.medium, 'italic 400 23px system-ui, sans-serif', v ? 300 : 470), 22, 106); }
  if (v) { x.fillStyle = '#3d4046'; x.font = '600 24px system-ui, sans-serif'; x.textAlign = 'right'; x.fillText(`♥ ${v.up}   ✕ ${v.down}`, 490, 106); x.textAlign = 'left'; }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function addPlaque(x) {
  if (x.plaque || !x.work) return;
  const tex = plaqueTexture(x.work), m = new THREE.Mesh(PLANE, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.18 }));
  x.plaque = m; m.userData.art = x; x.g.add(m);
  placePlaque(x, x.shownFace || x.face);
}
/** Below the frame's right edge on the wall (beside it when the frame hangs low); on an easel, on its ledge's front. */
function placePlaque(x, F) {
  const easel = INDOOR_SIGNS[x.t]?.family === 'easel', W = easel ? 0.2 : 0.26, H = W * 160 / 512;
  const bottom = F.y - F.h / 2;
  if (easel) x.plaque.position.set(0, bottom - 0.05, 0.115);
  else if (bottom - 0.16 - H > 0.55) x.plaque.position.set(F.w / 2 - W / 2, bottom - 0.12 - H / 2, -0.024);
  else x.plaque.position.set(F.w / 2 + 0.16 + W / 2, bottom + H / 2, -0.024);
  x.plaque.scale.set(W, H, 1);
}
function clearPlaque(x) {
  if (!x.plaque) return;
  x.g.remove(x.plaque); x.plaque.material.map?.dispose(); x.plaque.material.dispose(); x.plaque = null;
}

// ------------------------------------------------------------------ each frame (the camera picks the tiers)
function frame() {
  if (!S.world) return;
  const I = app.inter;
  if (dirty || (I && (!entriesRef || entriesRef[0] !== I.foc.entries || entriesRef[1] !== I.park.entries))) rebuild();
  if (!frames.length) return;
  // a wall's frame seen from behind (over a cut-down wall, from its other side) isn't drawn: a work is seen from the front
  const cam0 = app.stage?.camera;
  if (cam0) {
    cam0.getWorldPosition(_v);
    for (const x of frames) {
      if (!x.work || INDOOR_SIGNS[x.t]?.mount !== 'wall') { if (!x.g.visible) x.g.visible = true; continue; }
      const front = (_v.x - x.x) * Math.sin(x.yaw) + (_v.z - x.z) * Math.cos(x.yaw) > -0.05;
      if (x.g.visible !== front) x.g.visible = front;
    }
  }
  const now = performance.now(); if (now - lastTier < 250) return;
  lastTier = now;
  const cam = app.stage?.camera; if (!cam) return;
  cam.getWorldPosition(_v);
  const hung = frames.filter(x => x.work && x.pic);
  for (const x of frames) visible(x);   // (the editor shows a piece again after dragging its handles: ours stays hidden under a work)
  for (const x of hung) { x.d = Math.hypot(_v.x - x.x, _v.y - (x.e.y + (x.shownFace || x.face).y), _v.z - x.z); }
  hung.sort((a, b) => a.d - b.d);
  // how many screen pixels its long side covers (device pixels, at most 2 a CSS pixel): sharp once the small one is short
  const k = (app.stage.renderer?.domElement?.clientHeight || innerHeight) * Math.min(2, devicePixelRatio || 1) / (2 * Math.tan(((cam.fov || 60) * Math.PI) / 360));
  let highs = 0;
  for (const x of hung) {
    x.px = (Math.max(x.pic.scale.x, x.pic.scale.y) / Math.max(0.3, x.d)) * k;
    const near = x.px > TIER.low * 0.9 && highs < HIGH_MAX, tier = near ? 'high' : 'low';
    if (near) highs++;
    if (x.want !== tier) {   // (the picture it shows stays until the one wanted is decoded)
      if (x.want && x.want !== x.has) release(x.url, x.want);
      x.want = tier;
      if (x.has !== tier) { const T = want(x.url, tier, x.d); if (T.texture) apply(x, tier); }
    }
    if (x.d < PLAQUE_M && !x.plaque) addPlaque(x); else if (x.d > PLAQUE_M * 1.6 && x.plaque) clearPlaque(x);
  }
  for (const q of queue) { const x = frames.find(f => f.url === q.url); if (x) q.d = x.d; }
}

// ------------------------------------------------------------------ tapping, and E in reach
async function openFrame(x) {
  let F = floors.get(`${x.b}:${x.f}`)?.data;
  if (!F) { try { F = await getJSON(`/api/art/floor?b=${x.b}&f=${x.f}`); } catch { F = null; } }
  if (!x.work && F?.frames?.[x.id]) { x = { ...x, work: F.frames[x.id].work, from: F.frames[x.id].from }; }
  const sid = F?.frames?.[x.id]?.show, show = (sid && F?.shows?.find(q => q.id === sid)) || null;   // (the show this frame is in, of those on the floor)
  import('../ui/art-panel.js').then(m => m.openArtFrame(app, { b: x.b, f: x.f, id: x.id, t: x.t ?? null, work: x.work || null, from: x.from || null, show, can: F?.can || {} })).catch(() => {});
}
function onClick(e) {
  // (furnishing: a frame is selected to change it — but while a show of its floor is being hung, a tap hangs in it, in
  //  whichever mode: 2026-12-03, the product owner: "it says tap a frame on this floor, but it doesn't do anything")
  const cur = app.art?.curatingNow?.(), hanging = x => curatable(x);
  if (!frames.length || (S.mode === 'furnish' && !cur)) return false;
  if (app.hooks.hover.some(fn => { try { return fn({ x: e.clientX, y: e.clientY }); } catch { return false; } })) return false;
  rc.ray.copy(app.cam.rayAt(e.clientX, e.clientY)); rc.far = 120; rc.camera = app.stage.camera;
  const hit = rc.intersectObjects(frames.filter(x => x.g.visible && !x.outer).map(x => x.hit), false)[0];
  if (!hit) return false;
  const x = hit.object.userData.art;
  if (S.mode === 'furnish' && !hanging(x)) return false;
  const bh = app.blds?.pick?.(rc.ray, S.focus?.b, app.inter?.cutY);
  if (bh && bh.b !== S.focus?.b && bh.d < hit.distance - 0.5) return false;   // another building stands in front of it (not the one looked into)
  if (!x.work && !hanging(x)) return false;   // (an empty frame isn't there; hanging a show, it is)
  openFrame(x);
  return true;
}
function playerTarget(P) {
  let best = null;
  for (const x of frames) {
    if (!x.work) continue;
    x.hit.getWorldPosition(_v);
    const d = Math.hypot(_v.x - P.x, _v.z - P.z);
    if (d > 2.8 || Math.abs(_v.y - (P.y + 1.4)) > 2.2 || (best && d >= best.d)) continue;
    // in front of it (not behind its wall)
    const nx = Math.sin(x.yaw), nz = Math.cos(x.yaw);
    if ((P.x - _v.x) * nx + (P.z - _v.z) * nz < 0.2) continue;
    best = { d, x };
  }
  if (!best) return null;
  const w = best.x.work;
  return { d: best.d, html: `Look at «${esc(w.title)}» <span class="dim">· ${esc(w.artist)}</span>`, act: () => openFrame(best.x) };
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
