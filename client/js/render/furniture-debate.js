// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Debate Hall's furniture (shared/catalog.js debate_*; server/world/layouts.js debateChamber; the product owner,
// 2026-12-04: "classy, think harvard and british universities ... create new assets"): oak, leather and brass.
// - Seats, desks, lecterns and the dais: debate-joinery.js (built on the same slots as the agents).
// - Screen frames for the two live pictures from debate-room.js; crests and hangings: debate-carving.js.
// - Brass chandeliers: two rings of candle lamps on a chain from a truss's collar (lit after dark).
// - Trophy cabinets: glazed oak cases, cups and shields on their shelves.
import { reception, porter, bench, lectern, dais } from './debate-joinery.js';
import { crest, lancet, standard, honey, gold, bronze, dark } from './debate-carving.js';
import { solid } from './geom-kit.js';
import { SURFACE } from './surface-codes.js';   // (not mats.js: furniture is built in node too)

const K = { oak: '#5a3a24', oakL: '#7a5232', oakD: '#3e2818', brass: '#b8913a', brassD: '#8a6a28', red: '#7a1f2b', leather: '#2f5a43', black: '#141518', cream: '#efe6cf', lamp: '#ffd89a' };
const TAU = Math.PI * 2;
/** The screen's face (local to the item: its middle y, its size, how far out from the wall). */
export const DEB_SCREEN = Object.freeze({ y: 6.1, w: 4.4, h: 2.5, z: 0.16 });
/** The reception board's screen (local to the item: its middle y, its size, how far out from its front). */
export const DEB_BOARD_SCREEN = Object.freeze({ y: 3.45, w: 3.6, h: 2.04, z: 0.32 });
/** How high a chandelier's chain reaches: the collars of the hall's roof trusses (render/debate-hall.js). */
const CHAIN_TOP = 19.4;

export function addDebateFurniture(D) {
  for (let k = 0; k < 5; k++) {
    const key = k ? `debate_bench_r${k}` : 'debate_bench';
    D[key] = f => bench(f, key);
  }
  D.debate_lectern = lectern;
  D.debate_dais = dais;
  D.debate_screen = screen;
  D.chandelier = chandelier;
  D.debate_desk = porter;
  D.debate_reception = reception;
  D.debate_board = board;
  D.debate_cabinet = cabinet;
  D.debate_chesterfield = chesterfield;
  D.debate_wingchair = wingchair;
  D.debate_table = libraryTable;
  D.debate_lamp = standardLamp;
  D.debate_rug = persianRug;
}
const oakF = (f, c = K.oak) => f.col(c, 0, SURFACE.oak);

// The two live screens share a moulded surround. Keep the frame outside the exact picture
// rectangle; debate-room.js places the canvas just 4 mm ahead of its nominal surface.
function picture(f, S, foyer) {
  const w = S.w / 2, low = S.y - S.h / 2, high = S.y + S.h / 2, z = S.z;
  const back = foyer ? -.29 : -.029;
  f.col('#10151a').box(-w, low, back, w, high, z - .003);
  for (const [offset, width, depth, colour] of [
    [0, .032, .024, gold], [.032, .102, .049, dark], [.134, .021, .074, honey], [.155, .023, .071, bronze],
  ]) {
    const x = w + offset, t = high + offset, b = low - offset;
    if (colour === gold || colour === bronze) f.col(colour); else oakF(f, colour);
    for (const s of [-1, 1]) f.box(s * x, b, back, s * (x + width), t, z + depth);
    f.box(-x - width, t, back, x + width, t + width, z + depth);
    f.box(-x - width, b - width, back, x + width, b, z + depth);
  }
  oakF(f, honey); f.box(-w - .275, low - .268, back, w + .275, low - .178, z + .104);
  oakF(f, dark); f.box(-w - .238, low - .316, back, w + .238, low - .268, z + .068);
  for (const side of [-1, 1]) {
    const x = side * (w + .214);
    oakF(f); f.box(x - .036, low - .178, back, x + .036, high + .22, z + .102);
    f.col(gold).lathe(x, z + .042, [[.051, high + .214], [.047, high + .308], [.027, high + .345], [.048, high + .423], [0, high + .585]], 8);
  }

  // A continuous, backed pediment (including the crest viewed from the opposite aisle).
  const base = high + .178, span = w + .178, rise = foyer ? 1.16 : .881;
  let last;
  for (let i = -10; i <= 10; i++) {
    const u = i / 10, t = 1 - Math.abs(u), x = u * span;
    const y = base + .071 + rise * (.79 * Math.sin(t * Math.PI / 2) + .21 * t ** 5);
    const slice = (a, b) => [[x, a, back], [x, a, z + .035], [x, b, z + .035], [x, b, back]];
    const row = slice(base, y);
    if (last) {
      oakF(f, '#643420'); solid(f, last, row, 'bt');
      oakF(f, dark); solid(f, lip(last), lip(row), 'bt');
      f.col(gold);
      const seam = q => [q[2][0], q[2][1] - .041, z + .041];
      const lower = q => [q[2][0], q[2][1] - .068, z + .041];
      f.quad([seam(last), lower(last), lower(row), seam(row)], [0, 0, 1]);
    }
    last = row;
  }
  function lip(q) {
    const [x, y] = q[2];
    return [[x, y, back], [x, y, z + .093], [x, y + .085, z + .093], [x, y + .085, back]];
  }
  crest(f, 0, base + rise * .487, z + .035, rise * .823);
  f.col(gold).lathe(0, z, [[.067, base + rise + .121], [.06, base + rise + .195], [0, base + rise + (foyer ? .405 : .28)]], 8);
}

function screen(f) { picture(f, DEB_SCREEN, false); }

function board(f) {
  oakF(f, dark); f.box(-3.6, 0, -.482, 3.6, .212, .482, 'b');
  oakF(f, honey); f.box(-3.576, .212, -.463, 3.576, .307, .463);
  oakF(f); f.box(-3.19, .307, -.295, 3.19, 5.13, .295);
  // The chamber side is seen behind the rear benches. Finish both sides of the screen.
  for (const sign of [0, Math.PI]) {
    f.push(0, 0, 0, sign);
    for (const y of [.344, 1.986, 5.068]) {
      const ranges = !sign && y > 5 ? [[-3.19, -2.04], [2.04, 3.19]] : [[-3.19, 3.19]];
      for (const [a, b] of ranges) {
        oakF(f, dark); f.box(a, y, .295, b, y + .112, .383);
        f.col(bronze).box(a, y + .065, .383, b, y + .089, .391);
      }
    }
    for (let i = -4; i <= 4; i++) {
      const x = i * .686;
      oakF(f, dark); f.box(x - .309, .516, .295, x + .309, 1.923, .319);
      oakF(f, '#784527'); f.box(x - .28, .544, .319, x + .28, 1.895, .337);
      for (const s of [-1, 1]) {
        oakF(f, honey); f.box(x + s * .181 - .016, .606, .337, x + s * .181 + .016, 1.829, .355);
      }
    }
    for (const s of [-1, 1]) {
      lancet(f, s * 2.563, 2.26, .295, .784, 2.636);
      if (sign) for (const x of [.57, 1.69]) lancet(f, s * x, 2.26, .295, .937, 2.636);
    }
    f.pop();
  }
  for (const s of [-1, 1]) {
    const x = s * 3.315;
    oakF(f, dark); f.box(x - .275, .307, -.413, x + .275, 5.53, .413);
    oakF(f); f.box(x - .195, .307, -.46, x + .195, 5.305, .46);
    for (const y of [.44, 1.873, 4.929, 5.343]) {
      oakF(f, honey); f.box(x - .279, y, -.483, x + .279, y + .118, .483);
      f.col(bronze).box(x - .28, y + .118, -.49, x + .28, y + .164, .49);
    }
    oakF(f, dark); f.lathe(x, 0, [[.299, 5.529], [.246, 5.643], [.187, 5.68], [.226, 5.737], [.051, 6.372]], 8);
    f.col(gold).lathe(x, 0, [[.051, 6.372], [.093, 6.453], [.051, 6.516], [.077, 6.586], [0, 6.749]], 8);
    f.col(bronze).box(x - .038, 4.544, .46, x + .038, 4.717, .556);
    standard(f, x - s * .108, 4.611, .55, .661, 2.41);
  }
  picture(f, DEB_BOARD_SCREEN, true);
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
  // One central trophy per shelf, flanked by championship shields. Keep the glass
  // mullions between the awards, rather than a vertical bar through the middle cup.
  f.col('#183a33').box(-.88, .98, -.26, .88, 2.22, -.251);
  for (const [j, y] of [1, 1.42, 1.84].entries()) {
    oakF(f, K.oakL); f.box(-.88, y - .02, -.251, .88, y, .262);
    f.col(gold).box(-.88, y - .02, .262, .88, y - .006, .27);
    for (const s of [-1, 1]) {
      const x = s * .568;
      oakF(f, dark); f.box(x - .154, y, -.095, x + .154, y + .325, -.036);
      crest(f, x, y + .177, -.036, .256, j === 1 ? '#244851' : K.red);
    }
    f.col('#292024').box(-.106, y, -.088, .106, y + .059, .116);
    f.col(gold).box(-.071, y + .014, .116, .071, y + .045, .12);
    f.col([gold, '#e7e2d4', '#d69356'][j]);
    f.lathe(0, .014, [[.067, y + .059], [.027, y + .084], [.019, y + .131], [.101, y + .191],
      [.127, y + .306], [.135, y + .328], [.116, y + .327], [.083, y + .205], [0, y + .16]], 10);
    for (const s of [-1, 1]) {
      const at = (x, dy) => [s * x, y + dy, .014];
      f.rod(at(.122, .305), at(.205, .31), .012, 4);
      f.rod(at(.205, .31), at(.17, .23), .012, 4);
      f.rod(at(.17, .23), at(.094, .189), .012, 4);
    }
  }
  f.glass('#dfeaf0'); f.box(-0.88, 0.98, 0.27, 0.88, 2.2, 0.29);
  for (const x of [-.289, .289]) {
    oakF(f, K.oakD); f.box(x - .019, .98, .269, x + .019, 2.22, .311);
    f.col(bronze).box(x - .01, .985, .311, x + .01, 2.214, .317);
  }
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
