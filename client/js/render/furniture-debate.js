// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Debate Hall's furniture (shared/catalog.js debate_*; server/world/layouts.js debateChamber; the product owner,
// 2026-12-04: "classy, think harvard and british universities ... create new assets"): oak, leather and brass.
// - Hall benches: oak ends with a scroll, a leather seat and back in the bench's own colour (its tint: green by default),
//   a brass rail; tier k on its own riser 12 cm higher a tier.
// - Lecterns: a panelled oak lectern with a Gothic arch carved in its front, a sloped reading desk, a brass reading lamp
//   and a microphone on a gooseneck, turned to its speaker.
// - The moderator's dais: a stepped oak platform with a red runner, a long desk arcaded in front, a high-backed Gothic
//   chair with finials, a gavel and a lamp, crimson banners on brass standards either side.
// - The hall's screen: a dark screen in a carved oak frame with a pointed crest and finials (its picture is drawn on it by
//   render/debate-screen.js: DEB_SCREEN), hung on the wall over the dais.
// - Brass chandeliers: two rings of candle lamps on a chain from a truss's collar (lit after dark).
// - The porter's desk: oak, a green leather top, a brass lamp, a ledger, a bell; a chair behind it.
// - The hall's reception (2026-12-04, the product owner: "a way better reception area thats both more grandiose and more
//   welcoming"): a long curved counter of carved oak — blind Gothic arcading between pilasters, a brass foot rail, a
//   cream marble top — two chairs behind it, a banker's lamp, a bell, the visitors' book.
// - Its board of what is on, right behind the desk (as the Art Center's): a monumental screen of carved oak — linenfold
//   panels, two crocketed piers, an ogee canopy over the screen, the hall's crest, crimson banners — its picture drawn by
//   render/debate-room.js (DEB_BOARD_SCREEN).
// - Trophy cabinets: glazed oak cases, cups and shields on their shelves.
import { archCurve, solid, poly } from './geom-kit.js';
import { SURFACE } from './surface-codes.js';   // (not mats.js: furniture is built in node too)

const K = { oak: '#5a3a24', oakL: '#7a5232', oakD: '#3e2818', brass: '#b8913a', brassD: '#8a6a28', red: '#7a1f2b', leather: '#2f5a43', black: '#141518', cream: '#efe6cf', lamp: '#ffd89a' };
const TAU = Math.PI * 2;
/** The screen's face (local to the item: its middle y, its size, how far out from the wall). */
export const DEB_SCREEN = Object.freeze({ y: 6.1, w: 4.4, h: 2.5, z: 0.16 });
/** The reception board's screen (local to the item: its middle y, its size, how far out from its front). */
export const DEB_BOARD_SCREEN = Object.freeze({ y: 3.45, w: 3.6, h: 2.04, z: 0.32 });
/** How high a chandelier's chain reaches: the collars of the hall's roof trusses (render/debate-hall.js). */
const CHAIN_TOP = 19.4;

export function addDebateFurniture(D, { officeChair }) {
  for (let k = 0; k < 5; k++) D[k ? `debate_bench_r${k}` : 'debate_bench'] = f => bench(f, k * 0.12);
  D.debate_lectern = lectern;
  D.debate_dais = f => dais(f, officeChair);
  D.debate_screen = screen;
  D.chandelier = chandelier;
  D.debate_desk = f => desk(f, officeChair);
  D.debate_reception = f => reception(f, officeChair);
  D.debate_board = board;
  D.debate_cabinet = cabinet;
  D.debate_chesterfield = chesterfield;
  D.debate_wingchair = wingchair;
  D.debate_table = libraryTable;
  D.debate_lamp = standardLamp;
  D.debate_rug = persianRug;
}
const oakF = (f, c = K.oak) => f.col(c, 0, SURFACE.oak);

// ------------------------------------------------------------------ the reception
/** Its curved front: z of the counter's face at x (it bows out towards the door). */
const bow = x => 0.88 - 0.058 * x * x;
function reception(f, officeChair) {
  const N = 10, X = 3.2, depth = 0.78;
  const seg = (i, fn) => { const x0 = -X + 2 * X * i / N, x1 = -X + 2 * X * (i + 1) / N, xm = (x0 + x1) / 2, z0 = bow(x0), z1 = bow(x1), zm = (z0 + z1) / 2, yaw = Math.atan2(z0 - z1, x1 - x0), w = Math.hypot(x1 - x0, z1 - z0); f.push(xm, 0, zm, -yaw); fn(w / 2, i); f.pop(); };
  // the body: a dark plinth, oak panels between pilasters, a blind arch carved in each, a brass rail at foot height
  for (let i = 0; i < N; i++) seg(i, (hw, k) => {
    oakF(f, K.oakD); f.box(-hw, 0, -depth, hw, 0.14, 0.04);
    oakF(f); f.box(-hw, 0.14, -depth, hw, 1.02, 0);
    oakF(f, K.oakL); f.box(-hw + 0.07, 0.24, 0.0, hw - 0.07, 0.94, 0.025);
    f.col(K.oakD); const a = archCurve(2 * hw - 0.26, 0.85, 5).map(([u, v]) => [u, 0.62 + v, 0.03]); for (let j = 0; j + 1 < a.length; j++) f.rod(a[j], a[j + 1], 0.014, 3);
    f.rod([-hw + 0.13, 0.3, 0.03], [-hw + 0.13, 0.62, 0.03], 0.014, 3); f.rod([hw - 0.13, 0.3, 0.03], [hw - 0.13, 0.62, 0.03], 0.014, 3);
    oakF(f, K.oakD); f.box(-hw - 0.02, 0.14, -0.02, -hw + 0.06, 1.02, 0.05);   // (a pilaster)
    f.col(K.brass); f.box(-hw, 0.2, 0.12, hw, 0.23, 0.15); if (k % 3 === 0) f.box(-hw + 0.02, 0.14, 0.04, -hw + 0.05, 0.22, 0.14);
    f.col('#d9cfbb'); f.box(-hw - 0.01, 1.02, -depth - 0.04, hw + 0.01, 1.1, 0.1);   // (its marble top)
    f.col(K.brassD); f.box(-hw, 1.02, 0.08, hw, 1.04, 0.11);
  });
  // its ends: oak returns with a carved finial
  for (const side of [-1, 1]) { const x = side * (X + 0.04), z = bow(X); oakF(f, K.oakD); f.box(x - 0.08, 0, z - depth - 0.05, x + 0.08, 1.2, z + 0.08); f.col(K.brass); f.sph(x, 1.28, z - depth / 2, 0.07, 0.09, 0.07, 6, 4); }
  // behind it: the working shelf, two chairs
  oakF(f, K.oakD); f.box(-X + 0.2, 0.72, -0.95, X - 0.2, 0.76, -0.25);
  officeChair(f, -1.2, -0.62, 0, '#5a1e1c'); officeChair(f, 1.2, -0.62, 0, '#5a1e1c');
  // on it: a banker's lamp (lit after dark), the bell, the visitors' book open, a pen in its stand
  f.col(K.brass); f.cyl(0.6, 0.45, 0.07, 1.1, 1.13, 10); f.rod([0.6, 1.13, 0.45], [0.6, 1.36, 0.45], 0.014, 4);
  f.col('#1f5a3a'); f.cyl(0.6, 0.45, 0.17, 1.33, 1.42, 12, 0.08); f.col(K.lamp, 0, 2); f.cyl(0.6, 0.45, 0.15, 1.325, 1.33, 12);
  f.col(K.brass); f.sph(-0.4, 1.14, 0.55, 0.08, 0.06, 0.08, 10, 5); f.cyl(-0.4, 0.55, 0.014, 1.18, 1.21, 6);
  f.col(K.red); f.box(-1.6, 1.1, 0.2, -0.95, 1.13, 0.62); f.col(K.cream); f.box(-1.58, 1.13, 0.22, -1.28, 1.135, 0.6); f.box(-1.27, 1.13, 0.22, -0.97, 1.135, 0.6);
  f.col(K.black); f.rod([-1.0, 1.15, 0.5], [-0.85, 1.32, 0.42], 0.008, 3);
}

// ------------------------------------------------------------------ the board of what is on
function board(f) {
  const hw = 3.6, S = DEB_BOARD_SCREEN;
  // its base and the linenfold panels under the screen, front and back
  oakF(f, K.oakD); f.box(-hw, 0, -0.42, hw, 0.32, 0.42);
  oakF(f); f.box(-hw + 0.5, 0.32, -0.3, hw - 0.5, 5.2, 0.3);
  for (const side of [-1, 1]) {
    oakF(f, K.oakL);
    for (let x = -hw + 0.7; x < hw - 0.6; x += 0.62) {
      f.box(x, 0.5, side * 0.3, x + 0.5, 2.2, side * 0.31 + side * 0.01);
      f.col(K.oakD); for (let q = 0; q < 4; q++) f.box(x + 0.07 + q * 0.11, 0.62, side * 0.31, x + 0.1 + q * 0.11, 2.08, side * 0.33); oakF(f, K.oakL);
    }
  }
  // the piers either side: buttressed, a crocketed pinnacle on each
  for (const side of [-1, 1]) {
    const x = side * (hw - 0.25);
    oakF(f, K.oakD); f.box(x - 0.25, 0.32, -0.42, x + 0.25, 5.6, 0.42);
    oakF(f); f.box(x - 0.18, 0.32, 0.42, x + 0.18, 4.6, 0.52); f.box(x - 0.18, 0.32, -0.52, x + 0.18, 4.6, -0.42);
    oakF(f, K.oakD); f.cyl(x, 0, 0.26, 5.6, 6.6, 4, 0.02);
    f.col(K.brass); f.sph(x, 6.66, 0, 0.07, 0.11, 0.07, 6, 4);
    for (let k = 1; k <= 3; k++) { const y = 5.6 + k * 0.24, r = 0.26 * (1 - k / 4.2); oakF(f, K.oakD); for (const [cx, cz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) f.sph(x + cx * r * 0.7, y, cz * r * 0.7, 0.05, 0.06, 0.05, 4, 3); }
    // a crimson banner hung on its front, gold-fringed, a gold roundel
    f.col(K.brass); f.rod([x - 0.45, 4.42, 0.58], [x + 0.45, 4.42, 0.58], 0.02, 4);
    f.col(K.red); f.box(x - 0.4, 2.3, 0.56, x + 0.4, 4.4, 0.58);
    const tip = [[x - 0.4, 2.3, 0.57], [x + 0.4, 2.3, 0.57], [x, 2.0, 0.57]]; f.quad([tip[0], tip[1], tip[2], tip[2]], [0, 0, 1]);
    f.col('#d9b14a'); f.box(x - 0.4, 2.28, 0.585, x + 0.4, 2.33, 0.59); poly(f, Array.from({ length: 12 }, (_, k) => [x + Math.cos(k / 12 * TAU) * 0.17, 3.4 + Math.sin(k / 12 * TAU) * 0.17, 0.588]), [0, 0, 1]);
    f.col('#d9b14a'); f.box(x - 0.15, 3.25, 0.585, x + 0.15, 3.55, 0.592);
  }
  // the screen in a moulded oak frame
  f.col(K.oakD); f.box(-S.w / 2 - 0.16, S.y - S.h / 2 - 0.16, 0.28, S.w / 2 + 0.16, S.y + S.h / 2 + 0.16, 0.32);
  f.col('#07080a'); f.box(-S.w / 2, S.y - S.h / 2, 0.3, S.w / 2, S.y + S.h / 2, S.z - 0.002);
  f.col(K.brass); f.box(-S.w / 2 - 0.16, S.y - S.h / 2 - 0.2, 0.3, S.w / 2 + 0.16, S.y - S.h / 2 - 0.16, 0.34);
  // an ogee canopy over it, crocketed, the hall's crest in it: a shield of crimson and gold
  const top = S.y + S.h / 2 + 0.16, cw = S.w / 2 + 0.25;
  const ogee = Array.from({ length: 13 }, (_, k) => { const t = k / 12, u = -cw + 2 * cw * t, v = 1.15 * (t < 0.5 ? Math.sin(t * Math.PI) * 0.55 + Math.pow(t * 2, 3) * 0.45 : Math.sin((1 - t) * Math.PI) * 0.55 + Math.pow((1 - t) * 2, 3) * 0.45); return [u, top + v, 0.33]; });
  f.col(K.oakD); for (let k = 0; k + 1 < ogee.length; k++) f.rod(ogee[k], ogee[k + 1], 0.06, 4);
  for (let k = 1; k < 12; k += 2) f.sph(ogee[k][0], ogee[k][1] + 0.08, 0.33, 0.05, 0.07, 0.05, 4, 3);
  oakF(f); f.box(-0.12, top + 1.15, 0.2, 0.12, top + 1.65, 0.36); f.col(K.brass); f.sph(0, top + 1.72, 0.28, 0.07, 0.1, 0.07, 6, 4);
  const sh = [[-0.36, top + 0.95, 0.35], [0.36, top + 0.95, 0.35], [0.36, top + 0.45, 0.35], [0, top + 0.2, 0.35], [-0.36, top + 0.45, 0.35]];
  f.col('#d9b14a'); f.quad([sh[0], sh[1], sh[2], sh[4]], [0, 0, 1]); f.quad([sh[4], sh[2], sh[3], sh[3]], [0, 0, 1]);
  f.col(K.red); const sh2 = sh.map(([x, y]) => [x * 0.8, top + 0.2 + (y - top - 0.2) * 0.85 + 0.03, 0.36]); f.quad([sh2[0], sh2[1], sh2[2], sh2[4]], [0, 0, 1]); f.quad([sh2[4], sh2[2], sh2[3], sh2[3]], [0, 0, 1]);
  // its charge: a gold balance (the hall's sign: the arguments weighed)
  f.col('#d9b14a');
  f.box(-0.02, top + 0.36, 0.365, 0.02, top + 0.86, 0.37); f.box(-0.1, top + 0.33, 0.365, 0.1, top + 0.37, 0.37);
  f.rod([-0.24, top + 0.8, 0.368], [0.24, top + 0.8, 0.368], 0.012, 3);
  for (const x of [-0.2, 0.2]) { f.rod([x, top + 0.8, 0.368], [x - 0.07, top + 0.6, 0.368], 0.006, 3); f.rod([x, top + 0.8, 0.368], [x + 0.07, top + 0.6, 0.368], 0.006, 3); f.box(x - 0.09, top + 0.57, 0.365, x + 0.09, top + 0.6, 0.37); }
  f.sph(0, top + 0.89, 0.368, 0.03, 0.03, 0.01, 6, 3);
  // its crest rail and its back: plain fielded panels and the crest again in oak
  oakF(f, K.oakD); f.box(-hw + 0.5, 5.2, -0.34, hw - 0.5, 5.34, 0.34);
  oakF(f, K.oakL); for (let x = -hw + 0.7; x < hw - 0.6; x += 1.2) f.box(x, 2.5, -0.31, x + 1.0, 4.9, -0.3);
}

// ------------------------------------------------------------------ trophy cabinets
function cabinet(f) {
  oakF(f, K.oakD); f.box(-0.95, 0, -0.32, 0.95, 0.1, 0.32);
  oakF(f); f.box(-0.92, 0.1, -0.3, 0.92, 0.92, 0.3);
  oakF(f, K.oakL); for (const x of [-0.46, 0.46]) f.box(x - 0.4, 0.18, 0.3, x + 0.4, 0.84, 0.315);
  f.col(K.brass); for (const x of [-0.08, 0.08]) f.sph(x, 0.55, 0.33, 0.025, 0.025, 0.025, 6, 4);
  oakF(f, K.oakD); f.box(-0.92, 0.92, -0.3, 0.92, 0.98, 0.3);
  for (const x of [-0.92, 0.92]) f.box(x - 0.04, 0.98, -0.3, x + 0.04, 2.22, 0.3);
  f.box(-0.92, 0.98, -0.3, 0.92, 2.22, -0.26);
  f.box(-0.96, 2.22, -0.34, 0.96, 2.34, 0.34); f.box(-0.9, 2.34, -0.28, 0.9, 2.42, 0.28);
  // its shelves and what is on them: cups, a shield, a plate
  for (const [k, y] of [1.0, 1.42, 1.84].entries()) {
    f.col('#cfc6b6'); f.box(-0.88, y - 0.02, -0.26, 0.88, y, 0.28);
    for (const [j, x] of [-0.55, 0, 0.55].entries()) {
      const gold = (j + k) % 2 === 0, c = gold ? '#d9b14a' : '#c8ccd2';
      if ((j + k) % 3 === 2) { f.col('#4a2c1c'); f.box(x - 0.14, y, -0.1, x + 0.14, y + 0.3, -0.06); f.col(c); f.cyl(x, -0.05, 0.1, y + 0.08, y + 0.08, 10); f.box(x - 0.08, y + 0.1, -0.06, x + 0.08, y + 0.22, -0.04); continue; }
      f.col('#2a221c'); f.box(x - 0.08, y, -0.06, x + 0.08, y + 0.06, 0.1);
      f.col(c); f.cyl(x, 0.02, 0.03, y + 0.06, y + 0.14, 8); f.lathe(x, 0.02, [[0.03, y + 0.14], [0.11, y + 0.24], [0.1, y + 0.32]], 10);
      f.rod([x - 0.1, y + 0.29, 0.02], [x - 0.15, y + 0.22, 0.02], 0.012, 3); f.rod([x + 0.1, y + 0.29, 0.02], [x + 0.15, y + 0.22, 0.02], 0.012, 3);
    }
  }
  f.glass('#dfeaf0'); f.box(-0.88, 0.98, 0.27, 0.88, 2.2, 0.29);
  oakF(f, K.oakD); f.box(-0.02, 0.98, 0.27, 0.02, 2.22, 0.31);
}

// ------------------------------------------------------------------ benches
function bench(f, r) {
  if (r > 0) { f.col(K.oakD); f.box(-1.8, 0, -0.42, 1.8, r, 0.42, 'b'); f.col(K.brass); f.box(-1.8, r - 0.025, 0.42, 1.8, r, 0.435); }
  const y = r;
  // oak ends, a scroll at the top of each
  f.col(K.oak);
  for (const x of [-1.78, 1.78]) { f.box(x - 0.035, y, -0.4, x + 0.035, y + 0.62, 0.36); f.box(x - 0.035, y + 0.62, -0.4, x + 0.035, y + 0.9, -0.22); f.cyl(x, 0.3, 0.07, y + 0.6, y + 0.66, 10); }
  // the seat: an oak board under a leather cushion
  f.box(-1.75, y + 0.36, -0.28, 1.75, y + 0.42, 0.3);
  f.tint(); f.box(-1.74, y + 0.42, -0.27, 1.74, y + 0.47, 0.27);
  // the back: leather in an oak frame, leaning back a little
  solid(f, [[-1.74, y + 0.5, -0.33], [1.74, y + 0.5, -0.33], [1.74, y + 0.5, -0.27], [-1.74, y + 0.5, -0.27]], [[-1.74, y + 0.95, -0.4], [1.74, y + 0.95, -0.4], [1.74, y + 0.95, -0.34], [-1.74, y + 0.95, -0.34]]);
  f.col(K.oak); f.box(-1.76, y + 0.95, -0.42, 1.76, y + 1.0, -0.3);
  f.col(K.brass); f.box(-1.74, y + 0.47, 0.27, 1.74, y + 0.49, 0.29);   // (a brass rail along the seat's front)
}

// ------------------------------------------------------------------ lecterns
function lectern(f) {
  f.col(K.oakD); f.box(-0.46, 0, -0.34, 0.46, 0.07, 0.36);
  f.col(K.oak); f.box(-0.38, 0.07, -0.26, 0.38, 1.0, 0.3);
  // its front: a panel with a pointed arch carved in it, brass edged
  f.col(K.oakL); f.box(-0.3, 0.16, 0.3, 0.3, 0.92, 0.32);
  const arch = archCurve(0.42, 0.9, 6).map(([u, v]) => [u, 0.42 + v, 0.33]);
  f.col(K.oakD); for (let i = 0; i + 1 < arch.length; i++) f.rod(arch[i], arch[i + 1], 0.012, 4);
  f.rod([-0.21, 0.22, 0.33], [-0.21, 0.42, 0.33], 0.012, 4); f.rod([0.21, 0.22, 0.33], [0.21, 0.42, 0.33], 0.012, 4);
  f.col(K.brass); f.box(-0.39, 0.98, -0.27, 0.39, 1.0, 0.31);
  // the sloped reading desk, its lip, its speaker's side lower
  f.col(K.oak); solid(f, [[-0.44, 1.0, -0.36], [0.44, 1.0, -0.36], [0.44, 1.0, 0.34], [-0.44, 1.0, 0.34]], [[-0.44, 1.06, -0.36], [0.44, 1.06, -0.36], [0.44, 1.2, 0.34], [-0.44, 1.2, 0.34]]);
  f.col(K.oakD); f.box(-0.44, 1.04, -0.4, 0.44, 1.1, -0.36);
  // a brass reading lamp and a microphone on a gooseneck, turned to its speaker
  f.col(K.brass); f.cyl(0.3, 0.2, 0.04, 1.16, 1.2, 10); f.rod([0.3, 1.2, 0.2], [0.26, 1.38, 0.06], 0.01, 4); f.rod([0.26, 1.38, 0.06], [0.2, 1.4, -0.06], 0.01, 4);
  f.col('#2f5a43'); f.cyl(0.2, -0.06, 0.07, 1.34, 1.42, 12, 0.04);
  f.col(K.lamp, 0, 2); f.cyl(0.2, -0.06, 0.06, 1.335, 1.34, 12);
  f.col(K.black); f.cyl(-0.22, 0.24, 0.035, 1.18, 1.21, 10); f.rod([-0.22, 1.21, 0.24], [-0.18, 1.42, 0.02], 0.008, 4); f.rod([-0.18, 1.42, 0.02], [-0.14, 1.46, -0.14], 0.008, 4);
  f.sph(-0.14, 1.47, -0.17, 0.028, 0.034, 0.028, 8, 5);
}

// ------------------------------------------------------------------ the moderator's dais
function dais(f, officeChair) {
  void officeChair;
  // a stepped oak platform, brass nosings, a red runner
  f.col(K.oakD); f.box(-2.8, 0, -1.6, 2.8, 0.45, 1.0, 'b'); f.box(-2.2, 0, 1.0, 2.2, 0.22, 1.45, 'b');
  f.col(K.brass); f.box(-2.8, 0.43, 1.0, 2.8, 0.45, 1.02); f.box(-2.2, 0.2, 1.45, 2.2, 0.22, 1.47);
  f.col(K.red); f.box(-2.4, 0.45, -1.3, 2.4, 0.46, 0.95); f.box(-1.2, 0.22, 1.02, 1.2, 0.225, 1.44);
  // the long desk: arcaded oak front, a green leather top
  const y0 = 0.45;
  f.col(K.oak); f.box(-1.7, y0, 0.1, 1.7, y0 + 0.76, 0.62);
  f.col(K.oakL); f.box(-1.66, y0 + 0.08, 0.62, 1.66, y0 + 0.7, 0.64);
  f.col(K.oakD);
  for (let i = 0; i < 7; i++) {
    const cx = -1.43 + i * 0.476, a = archCurve(0.34, 0.85, 5).map(([u, v]) => [cx + u, y0 + 0.4 + v, 0.65]);
    for (let j = 0; j + 1 < a.length; j++) f.rod(a[j], a[j + 1], 0.01, 4);
    f.rod([cx - 0.17, y0 + 0.14, 0.65], [cx - 0.17, y0 + 0.4, 0.65], 0.01, 4); f.rod([cx + 0.17, y0 + 0.14, 0.65], [cx + 0.17, y0 + 0.4, 0.65], 0.01, 4);
  }
  f.col(K.oak); f.box(-1.76, y0 + 0.76, 0.04, 1.76, y0 + 0.8, 0.68);
  f.col(K.leather); f.box(-1.6, y0 + 0.8, 0.12, 1.6, y0 + 0.805, 0.6);
  // the gavel on its block, a brass lamp
  f.col(K.oakD); f.cyl(0.5, 0.4, 0.07, y0 + 0.805, y0 + 0.84, 14); f.rod([0.32, y0 + 0.86, 0.32], [0.52, y0 + 0.86, 0.46], 0.012, 5); f.cyl(0.33, 0.33, 0.035, y0 + 0.83, y0 + 0.9, 10);
  f.col(K.brass); f.cyl(-0.9, 0.32, 0.06, y0 + 0.805, y0 + 0.83, 10); f.rod([-0.9, y0 + 0.83, 0.32], [-0.9, y0 + 1.12, 0.32], 0.012, 4);
  f.col(K.leather); f.cyl(-0.9, 0.32, 0.14, y0 + 1.06, y0 + 1.16, 12, 0.07); f.col(K.lamp, 0, 2); f.cyl(-0.9, 0.32, 0.12, y0 + 1.055, y0 + 1.06, 12);
  // the high-backed chair, its back a pointed panel with finials
  const cz = -0.62;
  f.col(K.oakD); f.box(-0.36, y0, cz - 0.34, 0.36, y0 + 0.45, cz + 0.3);
  f.col(K.red); f.box(-0.33, y0 + 0.45, cz - 0.3, 0.33, y0 + 0.52, cz + 0.28);
  f.col(K.oakD); f.box(-0.38, y0 + 0.45, cz - 0.42, 0.38, y0 + 2.1, cz - 0.32); f.box(-0.4, y0 + 0.45, cz - 0.3, -0.34, y0 + 0.78, cz + 0.28); f.box(0.34, y0 + 0.45, cz - 0.3, 0.4, y0 + 0.78, cz + 0.28);
  const top = archCurve(0.76, 0.6, 6).map(([u, v]) => [u, y0 + 2.1 + v, cz - 0.37]);
  for (let j = 0; j + 1 < top.length; j++) { const a = top[j], b = top[j + 1]; solid(f, [[a[0], y0 + 2.1, cz - 0.42], [b[0], y0 + 2.1, cz - 0.42], [b[0], y0 + 2.1, cz - 0.32], [a[0], y0 + 2.1, cz - 0.32]], [[a[0], a[1], cz - 0.42], [b[0], b[1], cz - 0.42], [b[0], b[1], cz - 0.32], [a[0], a[1], cz - 0.32]], 'b'); }
  f.col(K.red); f.box(-0.3, y0 + 0.62, cz - 0.32, 0.3, y0 + 1.85, cz - 0.3);
  f.col(K.brass); for (const x of [-0.38, 0.38]) f.cyl(x, cz - 0.37, 0.04, y0 + 2.1, y0 + 2.32, 8, 0.005); f.cyl(0, cz - 0.37, 0.05, y0 + 2.55, y0 + 2.85, 8, 0.005);
  // crimson banners on brass standards either side
  for (const x of [-2.5, 2.5]) {
    f.col(K.brass); f.cyl(x, -1.3, 0.15, y0, y0 + 0.06, 12); f.cyl(x, -1.3, 0.025, y0 + 0.06, y0 + 2.6, 8); f.sph(x, y0 + 2.64, -1.3, 0.05, 0.05, 0.05, 8, 5);
    f.rod([x - 0.45, y0 + 2.5, -1.3], [x + 0.45, y0 + 2.5, -1.3], 0.015, 5);
    f.col(K.red); f.box(x - 0.42, y0 + 1.25, -1.31, x + 0.42, y0 + 2.48, -1.29);
    f.col(K.brass); f.box(x - 0.42, y0 + 1.25, -1.315, x + 0.42, y0 + 1.29, -1.285); f.box(x - 0.08, y0 + 1.7, -1.32, x + 0.08, y0 + 2.0, -1.28);
  }
}

// ------------------------------------------------------------------ the hall's screen
function screen(f) {
  const S = DEB_SCREEN, hw = S.w / 2 + 0.28, y0 = S.y - S.h / 2 - 0.3, y1 = S.y + S.h / 2 + 0.3;
  f.col(K.oakD); f.box(-hw, y0, -0.03, hw, y1, S.z - 0.03);
  f.col(K.oak); f.box(-hw - 0.06, y0 - 0.12, -0.03, hw + 0.06, y0, S.z + 0.04); f.box(-hw - 0.06, y1, -0.03, hw + 0.06, y1 + 0.12, S.z + 0.04);
  for (const x of [-hw, hw]) f.box(x - 0.08, y0 - 0.12, -0.03, x + 0.08, y1 + 0.12, S.z + 0.05);
  // a pointed crest over it, finials at its corners and peak
  const crest = archCurve(2 * hw, 0.32, 8).map(([u, v]) => [u, y1 + 0.12 + v]);
  for (let j = 0; j + 1 < crest.length; j++) { const [u0, v0] = crest[j], [u1, v1] = crest[j + 1]; solid(f, [[u0, y1 + 0.12, -0.03], [u1, y1 + 0.12, -0.03], [u1, y1 + 0.12, S.z], [u0, y1 + 0.12, S.z]], [[u0, v0, -0.03], [u1, v1, -0.03], [u1, v1, S.z], [u0, v0, S.z]], 'b'); }
  f.col(K.brass);
  for (const x of [-hw, hw]) f.cyl(x, S.z / 2, 0.07, y1 + 0.12, y1 + 0.55, 8, 0.005);
  f.cyl(0, S.z / 2, 0.09, y1 + 0.12 + 0.32 * 2 * hw, y1 + 0.12 + 0.32 * 2 * hw + 0.5, 8, 0.005);
  f.col('#07080a'); f.box(-S.w / 2, S.y - S.h / 2, S.z - 0.03, S.w / 2, S.y + S.h / 2, S.z - 0.002);
  f.col(K.brass); f.box(-0.9, y0 - 0.1, S.z + 0.04, 0.9, y0 + 0.08, S.z + 0.06);   // (its plate)
}

// ------------------------------------------------------------------ chandeliers
function chandelier(f) {
  const yc = 7.4;
  f.col(K.brassD); f.rod([0, yc + 0.35, 0], [0, CHAIN_TOP, 0], 0.025, 5);   // its chain up to the collar of the truss over it
  f.col(K.brass);
  f.cyl(0, 0, 0.09, yc - 0.2, yc + 0.35, 10, 0.05); f.sph(0, yc - 0.28, 0, 0.11, 0.13, 0.11, 10, 6);
  const ring = (R, y, n) => {
    for (let i = 0; i < n; i++) { const a0 = i / n * TAU, a1 = (i + 1) / n * TAU; f.rod([Math.sin(a0) * R, y, Math.cos(a0) * R], [Math.sin(a1) * R, y, Math.cos(a1) * R], 0.028, 4); }
    for (let i = 0; i < n; i += 2) { const a = i / n * TAU; f.rod([0, y + 0.18, 0], [Math.sin(a) * R, y, Math.cos(a) * R], 0.014, 4); }
  };
  ring(1.0, yc, 16); ring(0.55, yc + 0.42, 10);
  // candle lamps round each ring
  for (const [R, y, n] of [[1.0, yc, 12], [0.55, yc + 0.42, 6]]) for (let i = 0; i < n; i++) {
    const a = i / n * TAU, x = Math.sin(a) * R, z = Math.cos(a) * R;
    f.col(K.brass); f.cyl(x, z, 0.045, y, y + 0.05, 8);
    f.col(K.cream); f.cyl(x, z, 0.022, y + 0.05, y + 0.2, 6);
    f.col(K.lamp, 0, 2); f.sph(x, y + 0.25, z, 0.03, 0.05, 0.03, 6, 4);
  }
}

// ------------------------------------------------------------------ the porter's desk
function desk(f, officeChair) {
  f.col(K.oak); f.box(-1.6, 0, 0.1, 1.6, 1.0, 0.55); f.box(-1.6, 0, -0.5, -1.45, 1.0, 0.1); f.box(1.45, 0, -0.5, 1.6, 1.0, 0.1);
  f.col(K.oakL);
  for (let i = 0; i < 4; i++) { const x0 = -1.5 + i * 0.75; f.box(x0 + 0.06, 0.12, 0.55, x0 + 0.69, 0.88, 0.57); }
  f.col(K.oakD); f.box(-1.66, 1.0, -0.52, 1.66, 1.05, 0.6);
  f.col(K.leather); f.box(-1.5, 1.05, -0.42, 1.5, 1.055, 0.5);
  f.col(K.oak); f.box(-1.45, 0.72, -0.5, 1.45, 0.76, 0.1);
  // a brass lamp, a ledger, a bell
  f.col(K.brass); f.cyl(1.1, 0.3, 0.06, 1.055, 1.08, 10); f.rod([1.1, 1.08, 0.3], [1.1, 1.36, 0.3], 0.012, 4);
  f.col(K.leather); f.cyl(1.1, 0.3, 0.15, 1.3, 1.4, 12, 0.07); f.col(K.lamp, 0, 2); f.cyl(1.1, 0.3, 0.13, 1.295, 1.3, 12);
  f.col(K.red); f.box(-0.5, 1.055, 0.05, 0.1, 1.09, 0.42); f.col(K.cream); f.box(-0.48, 1.09, 0.07, 0.08, 1.095, 0.4);
  f.col(K.brass); f.sph(-1.0, 1.1, 0.3, 0.07, 0.05, 0.07, 10, 5); f.cyl(-1.0, 0.3, 0.012, 1.14, 1.17, 6);
  officeChair(f, 0, -0.9, 0, '#2f5a43');
}

// ------------------------------------------------------------------ the lounges: leather, oak, brass, a Persian rug
const LEATHER = '#5a1e1c', GREEN_LEATHER = '#2f4a36';
/** A chesterfield: deep-buttoned oxblood leather, rolled arms the height of its back, turned oak feet. */
function chesterfield(f) {
  f.col(K.oakD); for (const x of [-1.05, 1.05]) for (const z of [-0.36, 0.32]) f.cyl(x, z, 0.05, 0, 0.12, 8, 0.035);
  f.col(LEATHER);
  f.box(-1.15, 0.12, -0.44, 1.15, 0.42, 0.38);                              // (its base)
  for (const x of [-0.72, 0, 0.72]) f.box(x - 0.35, 0.42, -0.2, x + 0.35, 0.5, 0.36);   // (its three cushions)
  f.box(-1.15, 0.42, -0.46, 1.15, 0.82, -0.2);                              // (its back)
  for (const side of [-1, 1]) {                                             // (its rolled arms)
    f.box(side * 1.0 - 0.15, 0.42, -0.44, side * 1.0 + 0.15, 0.74, 0.38);
    f.push(side * 1.0, 0.76, -0.03, 0); f.rod([0, 0, -0.42], [0, 0, 0.42], 0.17, 10); f.pop();
  }
  f.push(0, 0.82, -0.33, 0); f.rod([-1.15, 0, 0], [1.15, 0, 0], 0.13, 10); f.pop();   // (the back's roll)
  f.col('#3e1412');                                                        // (its buttons, deep in the leather)
  for (let x = -0.95; x <= 0.96; x += 0.19) for (const y of [0.55, 0.68]) f.sph(x + (y > 0.6 ? 0.095 : 0), y, -0.2, 0.015, 0.015, 0.01, 4, 2);
  f.col(K.brass); for (let x = -1.1; x <= 1.1; x += 0.11) f.sph(x, 0.16, 0.385, 0.012, 0.012, 0.008, 4, 2);   // (brass studs along its front)
}
/** A wing chair: green leather, high wings, a buttoned back, cabriole legs. */
function wingchair(f) {
  f.col(K.oakD); for (const [x, z] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.34], [0.36, 0.34]]) f.rod([x, 0, z], [x * 0.92, 0.18, z * 0.92], 0.03, 5);
  f.col(GREEN_LEATHER);
  f.box(-0.44, 0.18, -0.42, 0.44, 0.44, 0.4);
  f.box(-0.36, 0.44, -0.2, 0.36, 0.52, 0.38);
  solid(f, [[-0.44, 0.44, -0.46], [0.44, 0.44, -0.46], [0.44, 0.44, -0.3], [-0.44, 0.44, -0.3]], [[-0.44, 1.12, -0.5], [0.44, 1.12, -0.5], [0.44, 1.12, -0.36], [-0.44, 1.12, -0.36]]);
  for (const side of [-1, 1]) {
    f.box(side * 0.4 - 0.06, 0.44, -0.4, side * 0.4 + 0.06, 0.68, 0.36);                     // (its arms)
    f.push(side * 0.4, 0.7, -0.02, 0); f.rod([0, 0, -0.38], [0, 0, 0.38], 0.07, 8); f.pop();
    solid(f, [[side * 0.38, 0.68, -0.46], [side * 0.46, 0.68, -0.46], [side * 0.46, 0.68, -0.12], [side * 0.38, 0.68, -0.12]], [[side * 0.38, 1.08, -0.5], [side * 0.48, 1.08, -0.5], [side * 0.48, 1.08, -0.26], [side * 0.38, 1.08, -0.26]]);   // (its wings)
  }
  f.col('#1f3326'); for (const y of [0.7, 0.88]) for (const x of [-0.18, 0, 0.18]) f.sph(x, y, -0.36, 0.012, 0.012, 0.008, 4, 2);
}
/** A low library table: oak, turned legs, a green leather top, books and a decanter on it. */
function libraryTable(f) {
  f.col(K.oakD); for (const x of [-0.62, 0.62]) for (const z of [-0.32, 0.32]) { f.cyl(x, z, 0.045, 0, 0.42, 8, 0.04); f.sph(x, 0.2, z, 0.06, 0.05, 0.06, 6, 4); }
  f.col(K.oak, 0, SURFACE.oak); f.box(-0.7, 0.36, -0.4, 0.7, 0.46, 0.4);
  f.col('#24442f'); f.box(-0.6, 0.46, -0.3, 0.6, 0.462, 0.3);
  // a stack of books, a decanter and two glasses
  for (const [k, c] of ['#6c1b24', '#22314d', '#2f4a36'].entries()) { f.col(c); f.box(-0.45, 0.462 + k * 0.05, -0.12, -0.15, 0.462 + (k + 1) * 0.05, 0.1); }
  f.glass('#b98a4a'); f.cyl(0.25, 0.05, 0.07, 0.462, 0.62, 10, 0.05); f.cyl(0.25, 0.05, 0.025, 0.62, 0.7, 6);
  f.glass('#dfeaf0'); f.cyl(0.42, 0.15, 0.03, 0.462, 0.54, 8); f.cyl(0.42, -0.08, 0.03, 0.462, 0.54, 8);
}
/** A brass standard lamp: a weighted foot, a turned column, a pleated silk shade lit from within after dark. */
function standardLamp(f) {
  f.col(K.brass); f.cyl(0, 0, 0.18, 0, 0.05, 12, 0.14); f.cyl(0, 0, 0.03, 0.05, 1.45, 8);
  for (const y of [0.3, 0.8, 1.2]) f.sph(0, y, 0, 0.045, 0.03, 0.045, 8, 4);
  f.col('#e9dcc0', 0, 2); f.cyl(0, 0, 0.27, 1.38, 1.62, 12, 0.16);
  f.col(K.brass); f.cyl(0, 0, 0.28, 1.37, 1.39, 12); f.cyl(0, 0, 0.17, 1.61, 1.63, 12);
}
/** A Persian rug: a crimson field, a dark blue border between cream lines, a medallion in its middle. */
function persianRug(f) {
  const y = 0.012;
  f.col('#1f2a4a'); f.box(-1.6, 0, -1.15, 1.6, y, 1.15);
  f.col('#ecdcb8'); f.box(-1.42, 0, -0.97, 1.42, y + 0.001, 0.97);
  f.col('#6e1c24'); f.box(-1.38, 0, -0.93, 1.38, y + 0.002, 0.93);
  f.col('#c99a42'); f.box(-0.62, 0, -0.42, 0.62, y + 0.003, 0.42);
  f.col('#8a2a2e'); f.box(-0.5, 0, -0.33, 0.5, y + 0.004, 0.33);
  f.col('#1f2a4a'); f.box(-0.22, 0, -0.15, 0.22, y + 0.005, 0.15);
  f.col('#ecdcb8'); for (const x of [-1.6, 1.6]) for (let z = -1.1; z <= 1.11; z += 0.08) f.box(x + (x < 0 ? -0.05 : 0), 0, z - 0.012, x + (x < 0 ? 0 : 0.05), 0.006, z + 0.012);   // (its fringes)
}
