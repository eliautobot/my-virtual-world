// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Apartment Unit Configurator's preview on the floor itself (2026-11-30, the product owner: "I want the preview drawn
// in the actual floor that's activated/in view, that way each floor could have its own individual layout"): the plan
// being chosen in Floor Settings (ui/floor-settings.js; shared/flat-plan.js planFlats) laid over the floor as a coloured
// blueprint — the hallway, the elevator and each flat in its own colour with its number and kind — drawn over the
// furniture there now, so what the floor will become reads at a glance. Shown only while that floor is the one being
// looked inside (its walls are cut, so the floor shows); nothing else of the world changes until the plan is applied.
import * as THREE from 'three';
import { S, bus } from '../core/state.js';
import { floorAt } from '/shared/constants.js';
import { bRot } from '/shared/geom.js';
import { esc } from '../core/util.js';

/** The flats' colours, in order (the panel's plan draws them the same: flat n is FLAT_COLORS[(n - 1) % length]). */
export const FLAT_COLORS = ['#4f9dff', '#ff8a4c', '#3cc68a', '#c77dff', '#ffc53d', '#ff5f8f', '#2ec4d6', '#a3c94a', '#ff7a6b', '#7c8cff', '#e0a56a', '#5fd3b4'];
export const HALL_COLOR = '#d7dde6', CORE_COLOR = '#56606e';
const KIND = { studio: 'Studio', one: '1 bedroom', two: '2 bedrooms' };
/** Where plan p's hallway is named: in its largest hallway, beside the elevator where that stands in it — { x, z, horiz
 *  (the hallway runs along x), room (m along it), thick (m across it) }. */
export function hallLabel(p) {
  const area = h => (h.x1 - h.x0) * (h.z1 - h.z0), H0 = p.halls.reduce((a, h) => (area(h) > area(a) ? h : a));
  const horiz = H0.x1 - H0.x0 >= H0.z1 - H0.z0, c = p.core;
  let lo = horiz ? H0.x0 : H0.z0, hi = horiz ? H0.x1 : H0.z1;
  if (c && (horiz ? c.z1 > H0.z0 && c.z0 < H0.z1 : c.x1 > H0.x0 && c.x0 < H0.x1)) {
    const c0 = horiz ? c.x0 : c.z0, c1 = horiz ? c.x1 : c.z1;
    if (c1 > lo && c0 < hi) { if (hi - c1 >= c0 - lo) lo = c1; else hi = c0; }
  }
  const across = horiz ? (H0.z0 + H0.z1) / 2 : (H0.x0 + H0.x1) / 2, along = (lo + hi) / 2;
  return { x: horiz ? along : across, z: horiz ? across : along, horiz, room: hi - lo, thick: horiz ? H0.z1 - H0.z0 : H0.x1 - H0.x0 };
}
const EDGE = 0.12;   // the outlines' width (m)

export class FlatPreview {
  constructor(app) {
    this.app = app; this.cur = null; this.tags = [];
    this.group = new THREE.Group(); this.group.name = 'flat-preview'; this.group.visible = false;
    app.stage.scene.add(this.group);
    // drawn over what stands on the floor now (furniture, inner walls): a plan on top, not a carpet under them
    const mat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false });
    this.mats = { hall: mat(HALL_COLOR, 0.72), core: mat(CORE_COLOR, 0.85), edge: mat('#ffffff', 0.95) };
    this.matsBy = {};   // (a cell's colour's)
    this.box = document.createElement('div');
    this.box.className = 'fp-tags hidden';
    (document.getElementById('ui') || document.body).appendChild(this.box);
    this.v = new THREE.Vector3();
    bus.on('frame', () => this.update());
  }
  /** Draws plan p (shared/flat-plan.js planFlats, ok) over floor f of building b: each flat in its colour, its number and kind. */
  show(b, f, p) {
    if (!p?.ok) { this.clear(); return false; }
    return this.showView(b, f, { halls: p.halls, core: p.core, hall: p.hall,
      cells: p.flats.map((u, n) => ({ x0: u.x0, z0: u.z0, x1: u.x1, z1: u.z1, color: FLAT_COLORS[n % FLAT_COLORS.length], badge: String(n + 1), label: KIND[u.kind] || 'Flat' })) });
  }
  /** Draws a plan's picture over floor f of building b: { halls, core, hall (m, named on the largest hallway), cells: [{ x0,
   *  z0, x1, z1, color, badge (a number in a dot), label }] } — the Office Configurator's zones as the flats. */
  showView(b, f, view) {
    this.clear();
    const B = S.world?.buildings?.[b];
    if (!B || !view) return false;
    const rect = (x0, z0, x1, z1, m, y, order) => {
      const w = x1 - x0, d = z1 - z0;
      if (w <= 0.01 || d <= 0.01) return null;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), m);
      mesh.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); mesh.renderOrder = order;
      this.group.add(mesh); return mesh;
    };
    const outline = (x0, z0, x1, z1) => {
      const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      for (const [len, x, z, along] of [[w, cx, z0, 'x'], [w, cx, z1, 'x'], [d, x0, cz, 'z'], [d, x1, cz, 'z']]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(along === 'x' ? len + EDGE : EDGE, 0.04, along === 'x' ? EDGE : len + EDGE), this.mats.edge);
        m.position.set(x, 0.05, z); m.renderOrder = 23; this.group.add(m);
      }
    };
    const mat = c => (this.matsBy[c] ||= new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.62, depthTest: false, depthWrite: false }));
    for (const h of view.halls || []) rect(h.x0, h.z0, h.x1, h.z1, this.mats.hall, 0.02, 21);
    for (const c of view.cells) { rect(c.x0, c.z0, c.x1, c.z1, mat(c.color), 0.03, 22); outline(c.x0, c.z0, c.x1, c.z1); }
    if (view.core) rect(view.core.x0, view.core.z0, view.core.x1, view.core.z1, this.mats.core, 0.04, 24);
    this.group.position.set(B.x, floorAt(B, f) + 0.07, B.z);
    this.group.rotation.y = bRot(B);
    this.group.updateMatrixWorld(true);
    // a tag over each: its number or name; one over the hallway
    const tag = (cls, html, x, z) => { const el = document.createElement('div'); el.className = `fp-tag ${cls}`; el.innerHTML = html; this.box.appendChild(el); this.tags.push({ el, p: new THREE.Vector3(x, 0.2, z) }); };
    for (const c of view.cells) tag('', `${c.badge ? `<b style="--c:${c.color}">${esc(c.badge)}</b>` : ''}<small>${esc(c.label || '')}</small>`, (c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2);
    if (view.halls?.length) { const hl = hallLabel(view); tag('fp-hall', `<small>Hallway ${view.hall} m</small>`, hl.x, hl.z); }
    this.cur = { b, f };
    this.update();
    return true;
  }
  clear() {
    for (const m of [...this.group.children]) { this.group.remove(m); m.geometry.dispose(); }
    for (const t of this.tags) t.el.remove();
    this.tags = []; this.cur = null; this.group.visible = false; this.box.classList.add('hidden');
  }
  /** Whether the plan is on screen now (its floor is the one being looked inside). */
  get visible() { return this.group.visible; }
  update() {
    const c = this.cur;
    const on = !!c && S.focus.b === c.b && S.focus.f === c.f && S.mode !== 'play' && !S.world?.buildings?.[c.b]?.gone;
    this.group.visible = on;
    this.box.classList.toggle('hidden', !on);
    if (!on) return;
    const cam = this.app.stage.camera, W = innerWidth, H = innerHeight;
    for (const t of this.tags) {
      const p = this.v.copy(t.p).applyMatrix4(this.group.matrixWorld).project(cam);
      const out = p.z > 1 || p.z < -1;
      t.el.classList.toggle('hidden', out);
      if (!out) t.el.style.transform = `translate3d(${Math.round((p.x + 1) / 2 * W)}px, ${Math.round((1 - p.y) / 2 * H)}px, 0) translate(-50%, -50%)`;
    }
  }
}
