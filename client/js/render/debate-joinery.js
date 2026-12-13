// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Seating and working furniture for the debating chamber. Keep saved floor plans, posts,
// navigation and the moderator's extra figure on the same catalogue slots.
import { CATALOG } from '/shared/catalog.js';
import { SEAT_REF } from './seat-fix.js';
import { solid, poly, archCurve } from './geom-kit.js';
import { wood, dark, honey, gold, bronze, crest, lancet, standard } from './debate-carving.js';

const sides = [-1, 1], leather = '#205a4c', wine = '#892839', ink = '#232128';
const top = .76;  // char-props.js DESK_TOP, relative to the sitter (char-props imports furniture)
const seat = SEAT_REF.contact;

function ring(w, y, a, b) {
  return [[-w, y, a], [w, y, a], [w, y, b], [-w, y, b]];
}

/** A frame chair, not a silhouette behind a desk. The cushion ends exactly at pose contact.
 *  The lumbar pad rakes back, so neither typing nor seated speech goes through the back. */
function chair(f, sl, high) {
  const w = high ? .343 : .285, h = high ? 1.68 : 1.045, c = high ? wine : leather;
  f.push(sl.x, sl.y || 0, sl.z, sl.yaw);
  for (const s of sides) {
    const x = s * (w - .041);
    for (const z of [-.217, .167]) {
      wood(f, dark);
      f.lathe(x, z, [[.027, 0], [.036, .052], [.022, .093], [.035, .29], [.045, .323], [.038, .39]], 7);
      f.col(bronze).cyl(x, z, .034, .016, .041, 7, .037, false);
    }
    wood(f, dark).box(x - .018, .135, -.21, x + .018, .166, .17);
  }
  wood(f, dark).box(-w, .338, -.267, w, .396, .218);
  wood(f, honey).box(-w - .005, .36, -.265, w + .005, .38, .22);
  f.col(c);
  solid(f, ring(w - .007, .396, -.252, .215), ring(w, .443, -.255, .22), 'b');
  solid(f, ring(w, .443, -.255, .22), ring(w - .022, seat, -.236, .197), 'b');
  const back = y => -.257 - (y - seat) * (high ? .048 : .093);
  wood(f, dark);
  solid(f, ring(w, .375, back(.375) - .055, back(.375)), ring(w, h, back(h) - .055, back(h)));
  f.col(c);
  solid(f, ring(w - .04, .49, back(.49), back(.49) + .052), ring(w - .04, h - .057, back(h), back(h) + .059));
  for (const s of sides) {
    const x = s * (w - .026);
    wood(f);
    f.box(x - .03, seat, back(h) - .044, x + .03, h, back(seat) + .018);
    f.col(bronze).box(x - .006, .52, back(seat) + .018, x + .006, h - .04, back(seat) + .024);
    if (high) {
      wood(f, dark).box(x - .024, seat, .085, x + .024, .672, .142);
      wood(f).box(x - .035, .654, -.249, x + .035, .696, .18);
      f.col(wine).box(x - .03, .696, -.23, x + .03, .716, .156);
      f.col(gold).lathe(x, back(h), [[.035, h], [.055, h + .074], [.027, h + .11], [.041, h + .16], [0, h + .225]], 8);
    }
  }
  wood(f).box(-w - .017, h - .048, back(h) - .067, w + .017, h + .015, back(h) + .063);
  f.col(gold).box(-w, h - .012, back(h) + .063, w, h, back(h) + .068);
  if (high) {
    wood(f, dark);
    let last;
    for (const [x, rise] of archCurve(.646, .58, 5)) {
      const z = back(h), y = h + .186 + rise;
      const section = [[x, h, z - .045], [x, h, z + .043], [x, y, z + .043], [x, y, z - .045]];
      if (last) solid(f, last, section);
      last = section;
    }
    lancet(f, 0, h + .027, back(h) + .043, .57, .47);
    crest(f, 0, h + .19, back(h) + .079, .252);
  }
  f.pop();
}

/** Three drawers with recessed fields and bridge pulls. Front toward the staff, not the guests. */
function pedestal(f, x, w, z, front) {
  f.push(x, 0, z);
  wood(f, dark).box(-w, 0, 0, w, top - .05, front - z, 'b');
  for (let k = 0; k < 3; k++) {
    const y = .167 + .204 * k;
    wood(f).box(-w + .024, y - .094, -.019, w - .024, y + .094, 0, 'f');
    wood(f, '#6d3a25').box(-w + .048, y - .064, -.025, w - .048, y + .064, -.019, 'f');
    f.col(bronze);
    for (const s of sides) f.box(s * .074 - .01, y, -.053, s * .074 + .01, y + .029, -.025);
    f.col(gold).box(-.085, y + .004, -.06, .085, y + .02, -.051);
  }
  f.pop();
}

/** A single swept shelf between two continuous edges. Neighbouring bays use identical
 *  endpoints, with end caps only at the returns. No rotated cuboids or cracks in the stone. */
function sweep(f, w, bottom, height, rear, face, bends = 24) {
  const at = x => [[x, bottom, rear(x)], [x, bottom, face(x)], [x, height, face(x)], [x, height, rear(x)]];
  let l = at(-w);
  f.quad(l, [-1, 0, 0]);
  for (let i = 1; i <= bends; i++) {
    const r = at(w * (2 * i / bends - 1));
    const dx = r[0][0] - l[0][0];
    f.quad([l[3], r[3], r[2], l[2]], [0, 1, 0]);
    f.quad([l[1], r[1], r[0], l[0]], [0, -1, 0]);
    f.quad([l[1], l[2], r[2], r[1]], [l[1][2] - r[1][2], 0, dx]);
    f.quad([l[3], l[0], r[0], r[3]], [r[0][2] - l[0][2], 0, -dx]);
    l = r;
  }
  f.quad(l, [1, 0, 0]);
}

// A continuous bow with tangent bays of carved oak. The pilasters cover the joins of
// the relief, not the surface of the top. Neither the working bay nor the footwell is solid.
function casework(f, type) {
  const high = type === 'debate_dais', long = type === 'debate_reception';
  const slots = CATALOG[type].slots.filter(s => s.anim === 'sit_type');
  const w = long ? 3.2 : high ? 1.78 : 1.51, bays = long ? 9 : 5;
  const bend = long ? .027 : .016, face = x => (long ? .765 : high ? .475 : .39) - bend * x * x;
  const edge = off => x => face(x) + off, n = 2 * bays;
  const lip = high ? top : .987, cap = lip - .082, rear = slots[0].z + .293;
  const strip = (width, y, to, a, b) => sweep(f, width, y, to, edge(a), edge(b), n);
  wood(f, dark); strip(w, 0, cap, -.168, 0);
  wood(f, '#71391f'); strip(w + .035, .014, .108, -.192, .068);
  wood(f, honey); strip(w + .045, .108, .141, -.19, .081);
  f.col(gold); strip(w + .046, .141, .153, -.18, .084);
  wood(f); strip(w + .024, cap - .066, cap - .022, -.178, .064);
  f.col(bronze); strip(w + .057, cap - .022, cap, -.192, .091);

  const pitch = 2 * (w - .055) / bays, room = cap - .22;
  function mount(x) { f.push(x, 0, face(x), Math.atan(2 * bend * x)); }
  for (let k = 0; k <= bays; k++) {
    mount(pitch * (k - bays / 2));
    wood(f).box(-.049, .153, -.013, .049, cap - .066, .065);
    wood(f, honey);
    for (const y of [.153, cap - .12]) f.box(-.071, y, -.012, .071, y + .054, .086);
    f.col(bronze).box(-.009, .216, .065, .009, cap - .131, .073);
    f.pop();
    if (k === bays) continue;
    const i = k - (bays - 1) / 2, mid = i === 0;
    mount(pitch * i);
    const hw = pitch / 2 - .063;
    wood(f, honey).box(-hw, .172, -.012, hw, cap - .084, .017);
    wood(f, mid ? '#4a2120' : '#78402a').box(.018 - hw, .19, .017, hw - .018, cap - .102, .025);
    if (mid) {
      crest(f, 0, .151 + room * .52, .025, Math.min(.47, room * .83), '#17473e');
    } else {
      for (const s of sides) lancet(f, s * hw * .45, .207, .025, hw * .82, room - .11);
    }
    f.pop();
  }
  for (const s of sides) {
    pedestal(f, s * (w - .356), .315, rear + .071, face(w) - .117);
    wood(f).box(s * w, 0, rear + .025, s * (w - .057), top - .05, face(w) - .085);
    wood(f, honey).box(s * w, .09, rear + .064, s * (w + .012), top - .125, face(w) - .135);
  }
  if (long) pedestal(f, 0, .367, rear + .071, face(0) - .131);

  // A typing prop's rear edge is .35 ahead of the slot, the open lid up to .753.
  // Keep that entire interval over the writing surface and clear of the high shelf.
  wood(f, dark);
  sweep(f, high ? w + .064 : w, top - .05, top - .005, () => rear, edge(high ? .109 : -.13), n);
  wood(f);
  sweep(f, high ? w + .064 : w, top - .005, top, () => rear, edge(high ? .109 : -.13), n);
  if (high) {
    f.col(gold); strip(w + .065, top - .028, top - .014, .099, .113);
    wood(f, honey); strip(w + .042, cap, top - .05, -.169, .081);
  } else {
    // Warm limestone nosing with a shadow line, a brass fillet and a low, rounded lip.
    f.col('#b5916c'); strip(w + .071, cap, lip - .057, -.356, .111);
    f.col(gold); strip(w + .084, lip - .057, lip - .044, -.373, .123);
    f.col('#e1c79f'); strip(w + .092, lip - .044, lip - .009, -.388, .133);
    f.col('#d1b994'); strip(w + .085, lip - .009, lip, -.381, .126);
  }
  for (const sl of slots) {
    const x = sl.x, a = sl.z + .324;
    f.col(bronze).box(x - .435, top, a, x + .435, top + .0012, a + .519, 'b');
    f.col(leather).box(x - .425, top + .0012, a + .01, x + .425, top + .002, a + .509, 'b');
  }
  return lip;
}

// Emerald rolled glass, brass yoke, warm diffuser and pull chain, on a turned foot.
function banker(f, x, y, z, yaw = 0) {
  f.push(x, y, z, yaw);
  f.col(bronze).lathe(0, 0, [[.104, 0], [.104, .013], [.089, .025], [.048, .03], [.023, .064], [.013, .077], [.013, .258], [.026, .279], [0, .292]], 12);
  f.col(gold).lathe(0, 0, [[.098, .011], [.099, .016], [.088, .023]], 12);
  for (const s of sides) {
    f.rod([0, .27, 0], [s * .169, .29, 0], .01, 5);
    f.rod([s * .169, .29, 0], [s * .169, .414, 0], .009, 5);
    f.sph(s * .17, .402, 0, .014, .018, .018, 7, 4);
  }
  f.rod([.097, .36, 0], [.097, .227, 0], .003, 4);
  f.sph(.097, .221, 0, .009, .012, .009, 6, 3);
  const arc = Array.from({ length: 9 }, (_, i) => [.087 * Math.cos(i * Math.PI / 8), .371 + .092 * Math.sin(i * Math.PI / 8)]);
  for (const s of sides) {
    f.col('#155d46');
    poly(f, arc.map(([a, b]) => [s * .166, b, a]), [s, 0, 0]);
    f.col(gold).box(-.167, .362, s * .088 - .005, .167, .372, s * .088 + .005);
  }
  for (let i = 1; i < arc.length; i++) {
    const [a, b] = arc[i - 1], [c, d] = arc[i];
    f.col(i < 3 || i > 6 ? '#187657' : '#218661');
    f.quad([[-.166, b, a], [.166, b, a], [.166, d, c], [-.166, d, c]], [0, a - c, d - b]);
  }
  f.col('#ffe3a6', 0, 2).box(-.157, .35, -.082, .157, .371, .082);
  f.pop();
}

function microphone(f, x, y, z) {
  f.push(x, y, z);
  const s = Math.sign(x);
  f.col(ink).lathe(0, 0, [[.047, 0], [.047, .015], [.026, .024], [.011, .098]], 9);
  f.rod([0, .09, 0], [-s * .085, .242, -.126], .009, 5);
  f.rod([-s * .085, .242, -.126], [-s * .153, .273, -.264], .008, 5);
  f.col(bronze).rod([-s * .14, .266, -.237], [-s * .156, .273, -.27], .013, 6);
  f.col(ink).sph(-s * .167, .279, -.286, .022, .024, .043, 8, 4);
  f.pop();
}

/** An open register with a rolled spine, ruled leaves and ribbon. */
function register(f, x, y, z, yaw) {
  f.push(x, y, z, yaw);
  f.col(wine).box(-.221, 0, -.135, .221, .011, .135);
  for (const s of sides) {
    const u = s * .21, v = s * .006;
    f.col('#dfc899').box(u, .011, -.127, v, .029, .127);
    const page = (a, b, l, r, dy) => {
      const p = (q, t) => [s * q, .048 - .08 * q + dy, t];
      f.quad([p(a, l), p(a, r), p(b, r), p(b, l)], [s * .08, 1, 0]);
    };
    f.col('#fff0cb');
    const edge = (a, b) => [[v, a, -.127], [u, b, -.127], [u, b, .127], [v, a, .127]];
    solid(f, edge(.029, .029), edge(.04752, .0312), 'b');
    f.col('#b29b75');
    for (let j = 0; j < 7; j++) page(.03, .176, -.081 + j * .027, -.078 + j * .027, .0008);
    f.col(bronze); page(.03, .177, .094, .102, .001);
  }
  f.col(wine).box(-.007, .029, -.145, .007, .047, .117);
  f.pop();
}

// An agent posted here uses sit_type without a carried prop. Fit a small house terminal
// behind the possible open laptop and recess its key strip flush into the leather.
function terminal(f, sl) {
  f.push(sl.x, top, sl.z);
  f.col(ink).box(-.151, .002, .472, .151, .003, .617, 'b');
  f.col('#827b72');
  for (let k = 0; k < 4; k++) {
    const z = .501 + .029 * k;
    for (let i = -5; i <= 5; i++) {
      const x = i * .025 + .007 * (k % 2);
      f.quad([[x - .01, .004, z], [x + .01, .004, z], [x + .01, .004, z + .023], [x - .01, .004, z + .023]], [0, 1, 0]);
    }
  }
  f.col('#bcb5a6').box(-.064, .003, .481, .064, .004, .5, 'b');
  f.col(bronze).box(-.098, .002, .801, .098, .012, .89);
  f.col(ink).box(-.029, .012, .844, .029, .116, .863);
  f.box(-.164, .041, .806, .164, .237, .847);
  f.col('#205451', 0, 1).box(-.151, .056, .803, .151, .225, .806, 'f');
  f.col(gold).box(-.129, .183, .802, .131, .192, .803, 'f');
  for (let j = 0; j < 3; j++) {
    const y = .082 + .034 * j;
    f.col('#b5e1d0').box(-.129 + .025 * j, y, .802, .057, y + .008, .803, 'f');
    f.col(gold).box(.092, y, .802, .126, y + .011, .803, 'f');
  }
  f.pop();
}

function counter(f, compact) {
  const key = compact ? 'debate_desk' : 'debate_reception';
  const lip = casework(f, key);
  for (const sl of CATALOG[key].slots) if (sl.use === 'staff') { chair(f, sl, false); terminal(f, sl); }
  for (const s of sides) banker(f, s * (compact ? 1.16 : 2.23), top, compact ? -.334 : .016, -.23 * s);
  const z = compact ? .25 : .619;
  register(f, compact ? -.345 : -.428, lip, z, -.113);
  const x = compact ? .343 : .423;
  f.col(dark).lathe(x, z, [[.094, lip], [.096, lip + .013], [.08, lip + .023], [0, lip + .023]], 14);
  f.col(gold).lathe(x, z, [[.081, lip + .022], [.081, lip + .035], [.071, lip + .037], [.066, lip + .065],
    [.044, lip + .084], [.011, lip + .089], [.009, lip + .108], [.023, lip + .114], [0, lip + .12]], 14);
  f.col(bronze).cyl(-.098, z, .036, lip, lip + .023, 8, .022);
  f.col(ink).rod([-.098, lip + .02, z], [-.063, lip + .153, z + .068], .007, 6);
}

export const reception = f => counter(f, false);
export const porter = f => counter(f, true);

export function dais(f) {
  const sl = CATALOG.debate_dais.slots[0], h = sl.y, step = h / 3;
  // Three treads and a bound runner. The central landing finishes at the moderator's foot level.
  for (let i = 0; i < 3; i++) {
    const w = 2.8 - i * .235, z = .818 + i * .31, y = h - i * step;
    const back = i ? z - .31 : -1.6;
    wood(f, dark).box(-w, 0, back, w, y - .014, z, 'b');
    wood(f).box(-w, y - .091, z, w, y - .036, z + .012);
    f.col(gold).box(-w, y - .036, z, w, y - .014, z + .012);
    const carpet = i ? 1.22 : 2.14;
    f.col('#811b33').box(-carpet, y - .014, back, carpet, y, z, 'b');
    for (const s of sides) {
      f.col('#d29b56').box(s * (carpet - .088), y, back, s * (carpet - .052), y + .002, z);
      wood(f, '#75422b').box(s * carpet, y - .014, back, s * w, y, z, 'b');
    }
  }
  chair(f, sl, true);
  f.push(0, h);
  casework(f, 'debate_dais');
  for (const s of sides) {
    const x = s * 2.302;
    f.col(bronze).lathe(x, -1.342, [[.174, -.014], [.167, .028], [.098, .069], [.038, .117], [.019, .269], [.019, 2.47], [.047, 2.52], [0, 2.62]], 10);
    standard(f, x, 2.415, -1.298, .836, 1.57);
    banker(f, s * 1.283, top, .103, -s * .22);
  }
  register(f, -.844, top, -.01, Math.PI + .195);
  microphone(f, -.465, top, .313);
  // Gavel on the sounding block, handle resting toward the chair.
  f.push(.804, top, .015, .722);
  wood(f, dark).lathe(0, 0, [[.12, 0], [.119, .018], [.102, .026], [.099, .035], [0, .035]], 16);
  wood(f, '#a65e2e').rod([0, .071, 0], [0, .019, -.317], .015, 8);
  wood(f, dark).rod([-.08, .071, 0], [.08, .071, 0], .036, 10);
  f.col(gold).rod([-.025, .071, 0], [.025, .071, 0], .037, 10);
  f.pop(); f.pop();
}

export function lectern(f) {
  wood(f, dark).box(-.449, 0, -.332, .449, .087, .343, 'b');
  wood(f, honey).box(-.422, .087, -.313, .422, .132, .321);
  wood(f).box(-.362, .132, .127, .362, 1.027, .277);
  for (const s of sides) {
    wood(f, dark).box(s * .307, .132, -.254, s * .374, 1.033, .284);
    wood(f, honey).box(s * .327, .132, -.256, s * .36, 1.035, .309);
    f.col(gold).box(s * .337, .154, .309, s * .351, .979, .315);
    f.push(.374 * s, 0, .009, Math.PI / 2 * s);
    lancet(f, 0, .168, 0, .404, .79);
    f.pop();
  }
  wood(f, dark).box(-.302, .171, .277, .302, .97, .292);
  lancet(f, 0, .212, .292, .541, .716, '#184036');
  crest(f, 0, .53, .326, .323);
  wood(f).box(-.368, .558, -.239, .368, .597, .156);
  f.col(gold).box(-.425, .986, -.309, .425, 1.011, .32);
  wood(f, dark).box(-.426, 1.011, -.332, .426, 1.049, .329);
  // The manuscript, leather, stop and lamp all share the slope of the reading surface.
  const plane = z => 1.16 + .217 * z;
  function slab(w, a, b, y, t) {
    const row = d => ring(w, 0, a, b).map(([x, , z]) => [x, y + d * plane(z), z]);
    const upper = row(1), lower = t ? upper.map(([x, v, z]) => [x, v - t, z]) : ring(w, 1.049, a, b);
    solid(f, lower, upper);
  }
  wood(f); slab(.456, -.34, .35, 0, 0);
  f.col(leather); slab(.393, -.29, .31, .006, .006);
  wood(f, dark); slab(.413, -.319, -.29, .046, .046);
  f.col('#fff2cb'); slab(.155, -.283, .117, .019, .013);
  f.col('#988369');
  for (let i = 0; i < 8; i++) slab(i % 4 ? .12 : .094, .069 - i * .04, .075 - i * .04, .0199, .0009);
  microphone(f, -.306, plane(.153) + .006, .153);
  f.col(gold);
  for (const x of [-.175, .175]) f.rod([x, plane(.25), .25], [x, 1.34, .218], .009, 5);
  f.rod([-.213, 1.34, .218], [.213, 1.34, .218], .026, 8);
  f.col('#ffdd94', 0, 2).box(-.191, 1.31, .193, .191, 1.328, .224);
}

// Eighty copies in a full house: make the five places legible using the profile of the
// upholstery itself. One tinted mesh per tier, no studs or individually modelled piping.
export function bench(f, type) {
  const places = CATALOG[type].slots, y = places[0].y, r = y + .03;
  if (r > .001) {
    wood(f, dark).box(-1.8, 0, -.42, 1.8, r, .42, 'b');
    f.col(bronze).box(-1.8, r - .032, .42, 1.8, r, .431, 'bk');
  }
  f.push(0, y, places[0].z);
  for (const s of sides) {
    const x = 1.758 * s;
    wood(f).box(x - .041, .03, -.369, x + .041, .649, .219, 'b');
    wood(f, dark).box(x - .041, .649, -.393, x + .041, 1.01, -.22);
    wood(f, honey).box(x - .042, .635, -.226, x + .042, .676, .228);
    f.col(bronze).box(x - .031, .136, .219, x + .031, .59, .232, 'k');
  }
  wood(f, dark).box(-1.72, .327, -.367, 1.72, .398, .238, 'lrt');
  wood(f, honey).box(-.035, .03, -.334, .035, .327, .179, 'bt');
  wood(f).box(-1.719, .398, -.385, 1.719, 1, -.307, 'lrt');
  wood(f, dark).box(-1.799, .985, -.414, 1.799, 1.04, -.242);
  f.col(gold).box(-1.72, .991, -.242, 1.72, 1.004, -.237, 'k');
  for (const sl of places) {
    const left = Math.max(-1.715, sl.x - .354), right = Math.min(1.715, sl.x + .354);
    const w = (right - left) / 2;
    f.push((left + right) / 2);
    f.tint('#eddacf');
    solid(f, ring(w, .398, -.311, .237), ring(w - .02, seat, -.294, .224), 'b');
    f.tint();
    solid(f, ring(w, seat - .009, -.317, -.194), ring(w - .009, .983, -.337, -.258), 'b');
    f.pop();
  }
  f.pop();
}
