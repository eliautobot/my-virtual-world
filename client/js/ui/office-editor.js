// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Office Configurator's layout editor (2026-11-30, the product owner: "on the layout plan needs some tools to be able
// to move rooms around, change room type, and add rooms if layout actually fits, and resize rooms individually directly
// on the layout plan so its easy simple and powerful. and if a layout is modified it quickly creates a custom [layout] so
// that the default layouts can't be overwritten or modified"): the office plan in Floor Settings edited where it is drawn.
//   - a room tapped: chosen — its kind, its width, moved along the wall, split in two, taken out (the bar under the plan);
//   - the wall between two rooms dragged: one wider, the other narrower (each kept to its least);
//   - a room dragged: along its wall, to the other side of the lobby, or out to the open floor (a kind both take);
//   - the rooms' front and the hallway's front dragged: how deep the rooms are, how wide the hallway;
//   - a room added where it fits, else refused with what to do first.
// The geometry is the shared planner's (shared/office-plan.js editOffice, addable): a layout of one's own is the lists of
// rooms along each wall and of zones on the open floor, kept to the floor as it is. This module draws the editing layer
// and reads the pointer; ui/floor-settings.js keeps the draft, its history and Apply.
import { esc } from '../core/util.js';
import { OFFICE_ZONES, ROOM_KINDS, OPEN_KINDS, minWidth } from '/shared/office-plan.js';

/** What each kind is called along the walls, and on the open floor. */
export const ROOM_NAME = Object.freeze({ offices: 'Private office', meeting: 'Meeting room', board: 'Conference room', break: 'Break room', rec: 'Games room', gym: 'Gym', phones: 'Phone booths', work: 'Team room (desks)', space: 'Lounge' });
export const OPEN_NAME = Object.freeze({ work: 'Work area (desks)', rec: 'Games area', break: 'Break area', gym: 'Gym area', space: 'Lounge' });
export const kindName = (k, seg) => (seg === 'open' ? OPEN_NAME : ROOM_NAME)[k] || 'Room';

/** A point of the planner's frame from one on B's own (the drawing is on B's own; the frame may be a quarter turn). */
export const toFrame = (fr, x, z) => (fr.rot ? [-z, x] : [x, z]);
/** Where pointer event e is on drawing svg, on B's own ([x, z]), or null. */
export function svgPoint(svg, e) {
  const m = svg?.getScreenCTM?.();
  if (!m) return null;
  const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
  return [pt.x, pt.y];
}
/** The drawing's metres per screen pixel (for grips a finger can take), from the drawing shown, else the box's width. */
export function unitsPerPx(box, vbW, vbH) {
  const svg = box?.querySelector('svg'), r = svg?.getBoundingClientRect?.();
  if (r && r.width > 20 && r.height > 20) return Math.max(vbW / r.width, vbH / r.height);
  return vbW / Math.max(120, box?.clientWidth || 320);
}
/** Plan p's rooms and zones in their lists (frame rects, west to east): { west, east, front, open }. */
export function segLists(p) {
  const out = { west: [], east: [], front: [], open: [] };
  for (const r of [...p.rooms, ...p.areas]) if (r.seg && !r.empty) out[r.seg][r.i] = r;
  for (const k of Object.keys(out)) out[k] = out[k].filter(Boolean);
  return out;
}
/** The room or zone sel ({ seg, i }) of plan p (its frame rect), or null; a side without rooms: { empty }. */
export function selOf(p, sel) {
  if (!sel) return null;
  if (sel.i < 0) return [...p.areas].find(a => a.empty && a.seg === sel.seg) || null;
  return segLists(p)[sel.seg]?.[sel.i] || null;
}
/** Where a room dragged to (fx, fz) of the frame goes: { to: its list, at: its place there } (seg0, i0: where it was). */
export function dropAt(p, fx, fz, seg0, i0) {
  const L = segLists(p), back = fz < (p.zb + p.zh) / 2, w = p.segs.west, e = p.segs.east;
  const to = back ? (w && e ? (fx <= (w[1] + e[0]) / 2 ? 'west' : 'east') : w ? 'west' : e ? 'east' : null) : p.segs.front ? 'front' : p.segs.open ? 'open' : null;
  if (!to) return null;
  const at = L[to].filter((r, i) => !(to === seg0 && i === i0) && (r.x0 + r.x1) / 2 < fx).length;
  return { to, at };
}
/** The places one step either way along the walls for room sel: [-1 | +1] → { to, at } or null (none that way). */
export function stepOf(p, sel, dir) {
  const L = segLists(p), n = L[sel.seg]?.length || 0, i = sel.i;
  if (i < 0 || i >= n) return null;
  if (dir < 0) {
    if (i > 0) return { to: sel.seg, at: i - 1 };
    return sel.seg === 'east' && p.segs.west ? { to: 'west', at: L.west.length } : null;
  }
  if (i < n - 1) return { to: sel.seg, at: i + 1 };
  return sel.seg === 'west' && p.segs.east ? { to: 'east', at: 0 } : null;
}

/**
 * The editing layer over plan p's drawing (B's own coordinates): the chosen room outlined, a grip on each wall between two
 * rooms or zones (data-h="w": dragged, a resize), on the back rooms' front (data-h="depth") and the hallway's front
 * (data-h="hall"). upp: metres per pixel; sel: { seg, i }; moving: the room being dragged ({ seg, i }).
 */
export function editLayer(p, { sel = null, moving = null, upp = 0.08 } = {}) {
  const fr = p.frame, r = n => Math.round(n * 100) / 100, L = segLists(p), hitW = r(22 * upp), out = [], turned = fr.rot ? ' turned' : '';
  const seg = (ax, az, bx, bz, cls, attrs, grip) => {
    const [x1, y1] = fr.toB(ax, az), [x2, y2] = fr.toB(bx, bz), xy = `x1="${r(x1)}" y1="${r(y1)}" x2="${r(x2)}" y2="${r(y2)}"`;
    let g = '';
    if (grip) {   // a short bar in the middle, for the eye (the hit line is the whole length)
      const [cx, cz] = [(ax + bx) / 2, (az + bz) / 2], hx = (bx - ax) / 2, hz = (bz - az) / 2, l = Math.hypot(hx, hz) || 1, k = Math.min(1, grip / l);
      const [g1x, g1y] = fr.toB(cx - hx * k, cz - hz * k), [g2x, g2y] = fr.toB(cx + hx * k, cz + hz * k), gxy = `x1="${r(g1x)}" y1="${r(g1y)}" x2="${r(g2x)}" y2="${r(g2y)}"`;
      g = `<line class="fs-grip-b" ${gxy} stroke-width="${r(8 * upp)}"/><line class="fs-grip" ${gxy} stroke-width="${r(4.5 * upp)}"/>`;
    }
    return `<g class="fs-h">${g}<line class="fs-hit ${cls}${turned}" ${xy} stroke-width="${hitW}" ${attrs}/></g>`;
  };
  // the chosen room (or the side chosen to add to)
  const s = selOf(p, sel);
  if (s) { const c = p.view.cells.find(x => x.seg === s.seg && (s.empty ? x.empty : x.i === s.i)); if (c) out.push(`<rect class="fs-osel" x="${r(c.x0)}" y="${r(c.z0)}" width="${r(c.x1 - c.x0)}" height="${r(c.z1 - c.z0)}" stroke-width="${r(3 * upp)}"/>`); }
  if (moving) { const c = p.view.cells.find(x => x.seg === moving.seg && x.i === moving.i && !x.empty); if (c) out.push(`<rect class="fs-omove" x="${r(c.x0)}" y="${r(c.z0)}" width="${r(c.x1 - c.x0)}" height="${r(c.z1 - c.z0)}" stroke-width="${r(3 * upp)}"/>`); }
  if (moving) return out.join('');
  // the rooms' front (their depth) and the hallway's front (its width): the whole width, a grip on each side of the lobby
  const { x0, x1 } = fr;
  out.push(seg(x0, p.zb, x1, p.zb, 'fs-hz', 'data-h="depth"', 0));
  for (const sg of ['west', 'east']) if (p.segs[sg]) out.push(`<g class="fs-h">${gripOnly(fr, p.segs[sg][0], p.zb, p.segs[sg][1], p.zb, upp, r)}</g>`);
  if (p.zh < fr.z1 - 0.3) out.push(seg(x0, p.zh, x1, p.zh, 'fs-hz', 'data-h="hall"', Math.min(1.4, (x1 - x0) * 0.08)));
  // the walls between two rooms (or zones) of a list
  for (const [sg, list] of Object.entries(L)) for (let i = 0; i < list.length - 1; i++) {
    const a = list[i], len = a.z1 - a.z0;
    out.push(seg(a.x1, a.z0, a.x1, a.z1, 'fs-hx', `data-h="w" data-seg="${sg}" data-i="${i}"`, Math.min(1.3, len * 0.3)));
  }
  return out.join('');
}
function gripOnly(fr, ax, az, bx, bz, upp, r) {
  const cx = (ax + bx) / 2, half = Math.min(1.3, Math.abs(bx - ax) * 0.25);
  const [g1x, g1y] = fr.toB(cx - half, az), [g2x, g2y] = fr.toB(cx + half, bz), gxy = `x1="${r(g1x)}" y1="${r(g1y)}" x2="${r(g2x)}" y2="${r(g2y)}"`;
  return `<line class="fs-grip-b" ${gxy} stroke-width="${r(8 * upp)}"/><line class="fs-grip" ${gxy} stroke-width="${r(4.5 * upp)}"/>`;
}

/** The cell's attributes for the editor: which room it is, a tap or Enter chooses it. */
export function cellAttrs(c) {
  if (!c.seg) return '';
  const name = c.empty ? 'An empty side: choose it to add a room here' : `${kindName(c.k, c.seg)}${c.sub ? `, ${c.sub}` : ''}: choose it`;
  return ` data-c="1" data-seg="${c.seg}" data-i="${c.empty ? -1 : c.i}" tabindex="0" role="button" aria-label="${esc(name)}"`;
}

/**
 * The editor's bar (under the plan): undo; add a room or zone (what doesn't fit greyed, its least said); for the chosen
 * one its kind, its width (− / +, against the room beside it), moved one place either way, split, taken out.
 * A: addable(p); hist: how many steps undo goes back.
 */
export function editBar(p, sel, A, hist) {
  const s = selOf(p, sel), office = p.cfg.office, turned = !!p.frame.rot, L = segLists(p);
  const opt = (k, seg, where) => {
    const ok = !!where, need = minWidth(k, office, seg === 'open');
    return `<option value="${seg === 'open' ? 'open' : 'room'}:${k}"${ok ? '' : ' disabled'}>${OFFICE_ZONES[k]?.icon || ''} ${esc(kindName(k, seg))}${ok ? '' : ` · no room (${need} m wide)`}</option>`;
  };
  const add = `<select class="input fs-oadd" data-in="oadd" aria-label="Add a room or zone (what doesn't fit is greyed out)"><option value="">＋ Add a room…</option>
    <optgroup label="Along the walls">${ROOM_KINDS.map(k => opt(k, 'west', A.room[k])).join('')}</optgroup>
    ${p.segs.open ? `<optgroup label="On the open floor">${OPEN_KINDS.map(k => opt(k, 'open', A.open[k])).join('')}</optgroup>` : ''}</select>`;
  const top = `<div class="fs-obar"><button type="button" class="btn small" data-a="oundo"${hist ? '' : ' disabled'} title="Back one change">↶ Undo</button>${add}</div>`;
  if (!s) return `${top}<p class="fs-ohelp dim">Tap a room to change it · drag the walls between rooms to resize them · drag a room to move it · drag the <b>white bars</b> on the hallway for how deep the rooms are and how wide the hallway is.</p>`;
  if (s.empty) return `${top}<div class="fs-osb"><span class="fs-osk"><b>An empty side</b><small class="dim">Pick a room in ＋ Add: it goes here.</small></span><button type="button" class="btn small" data-a="odesel" aria-label="Done">✕</button></div>`;
  const kinds = sel.seg === 'open' ? OPEN_KINDS : ROOM_KINDS, n = L[sel.seg].length, w = s.x1 - s.x0, d = s.z1 - s.z0;
  const desks = s.k === 'work' ? p.desks.filter(dk => dk.x >= s.x0 && dk.x <= s.x1 && dk.z >= s.z0 && dk.z <= s.z1).length : 0;
  const [lt, rt] = turned ? ['▼', '▲'] : ['◀', '▶'];
  const back = stepOf(p, sel, -1), fwd = stepOf(p, sel, 1);
  return `${top}<div class="fs-osb" role="group" aria-label="The chosen room">
    <span class="fs-osk"><select class="input fs-zsel" data-in="okind" aria-label="What this room is">${kinds.map(k => `<option value="${k}"${k === s.k ? ' selected' : ''}>${OFFICE_ZONES[k]?.icon || ''} ${esc(kindName(k, sel.seg))}</option>`).join('')}</select>
      <small class="dim">${w.toFixed(1)} × ${d.toFixed(1)} m${s.k === 'work' ? ` · ${desks} ${p.cfg.style === 'cubicles' ? 'cubicle' : 'desk'}${desks === 1 ? '' : 's'}` : ''}</small></span>
    <span class="fs-ow" role="group" aria-label="Its width"><button type="button" class="btn small" data-a="ow-"${n > 1 ? '' : ' disabled'} aria-label="Narrower" title="Narrower: the room beside it gets the room">−</button><i class="fs-val">${w.toFixed(1)} m</i><button type="button" class="btn small" data-a="ow+"${n > 1 ? '' : ' disabled'} aria-label="Wider" title="Wider: from the room beside it">＋</button></span>
    <span class="fs-omv"><button type="button" class="btn small" data-a="omv" data-v="-1"${back ? '' : ' disabled'} aria-label="Move it one place back along the wall" title="Move it one place along">${lt}</button><button type="button" class="btn small" data-a="omv" data-v="1"${fwd ? '' : ' disabled'} aria-label="Move it one place on along the wall" title="Move it one place along">${rt}</button></span>
    <button type="button" class="btn small" data-a="osplit" title="Make two of it, side by side">✂ Split</button>
    <button type="button" class="btn small danger-o" data-a="orem" title="Take it out: the rooms beside it get the room">🗑</button>
    <button type="button" class="btn small" data-a="odesel" aria-label="Done with this room" title="Done (Esc)">✕</button></div>`;
}
