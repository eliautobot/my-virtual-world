// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Timelines use the operation clock (seconds since arrival) or its clip phase.
// Targets are metres in the furniture's frame; only the solver knows about
// avatar proportions. An empty hand is free to hang naturally.
import { shopGesture } from './gesture-shops.js';
import { kitchenGesture } from './gesture-kitchen.js';

const tau = Math.PI * 2;
const smooth = x => x >= 1 ? 1 : x <= 0 ? 0 : x * x * (3 - 2 * x);
const ease = (t, a, b) => smooth((t - a) / (b - a));
const beat = (t, a, b, c, d) => ease(t, a, b) * (1 - ease(t, c, d));
const mix = (a, b, u) => a + (b - a) * u;

function vending(t) {
  const key = beat(t, 0, .23, .4, .82), squat = beat(t, .58, 1.34, 1.58, 2.48);
  const lift = ease(t, 1.52, 2.46), hand = ease(t, .64, 1.3);
  // Select first; follow the falling can with the eyes, then sit back on
  // the heels. Pull it clear of the lip before bringing it to waist height.
  return {
    R: [.291, 1.223, .41, 'press', key],
    L: [-.2 + lift * .05, .278 + .796 * lift, .46 + .092 * ease(t, 1.44, 1.8) - .014 * lift, 'can', hand],
    take: ease(t, 1.37, 1.55), drop: .455 * squat, lean: .06 + .935 * squat,
    twist: -.26 * key + .1 * squat, look: .225 + .38 * beat(t, .37, .88, 1.9, 2.52),
    scan: -.31 * key + .16 * hand, back: .105,
  };
}

function copier(t) {
  t %= 2.65;
  const tap = beat(t, 0, .27, .48, .92);
  const collect = beat(t, 1.27, 1.94, 2.19, 2.61);
  const out = ease(t, 1.92, 2.39);
  return {
    R: [.156, .852, .288, 'press', tap],
    L: [-.151, .732 - .044 * out, .297 - .086 * out, 'tap', collect],
    drop: .102 * tap + .245 * collect, lean: .18 + .21 * tap + .34 * collect,
    look: .35 + .15 * collect, scan: -.29 * tap + .23 * collect, twist: .12 * collect
  };
}

function coffee(t) {
  t %= 3.6;
  const start = beat(t, 0, .305, .424, .802), pickup = beat(t, 1.48, 2.16, 2.86, 3.51);
  return {
    R: t < 1 ? [.072, 1.28, .177, 'press', start] :
      [.082, 1.029, .113 + .083 * ease(t, 1.7, 2.19), 'hold', pickup],
    lean: .1 + .23 * pickup, look: .19 + .21 * ease(t, .33, .83) * (1 - ease(t, 2.8, 3.59)),
    scan: -.09 + .09 * Math.sin(tau * t / 3.6)
  };
}

function music(u) {
  // Map the outer two notes of each moving chord to both hands. Change
  // position between downbeats, not while a key is depressed.
  const n = (u * 6 + 2.25) % 3, i = Math.floor(n), f = n - i;
  const notes = [17, 20, 19];
  const x = (mix(notes[i], notes[(i + 1) % 3], ease(f, .12, .88)) - 25.5) * .0264;
  const down = Math.max(0, Math.cos(Math.min(f, 1 - f) * tau / 3)) ** 2;
  const y = .797 - .052 * down;
  return { L: [x, y, .248, 'tap'], R: [x + .3696, y, .244, 'tap'],
    lean: .062 + .035 * down, twist: .068 * Math.sin(tau * u), look: .12 + .09 * Math.sin(tau * u * 2),
    scan: .137 * Math.cos(tau * u) };
}

function counter(s) {
  const { slot, t } = s, x = slot.x;
  const ticket = s.e.t === 'cafe_counter', zinc = s.e.t === 'zinc_bar';
  const top = zinc ? 1.12 : 1.08;
  if (slot.use === 'order') {
    // Take a ticket or reach towards the cup once it's at the service edge.
    // The brass rail and stools at the long bar keep the guest further away.
    if (zinc) {
      const order = beat(t, 1.26, 1.66, 2.32, 2.9);
      return { speech: true, scan: .26 * order, look: .23 * order, lean: .1 * order,
        L: [-.186, 1.23, .74, 'offer', order] };
    }
    const take = ticket ? beat(t, .52, 1.03, 1.42, 1.97) : beat(t, 1.86, 2.38, 2.78, 3.32);
    return { speech: true, L: ticket ? [-.126, 1.178, .137, 'hold', take] : [-.285, 1.13, .363, 'hold', take],
      lean: .27 * take, scan: .28 * take, look: .24 * take };
  }
  if (slot.use !== 'staff') return null;
  const u = (t + (x > 0 ? .7 : 0)) % 6.2;
  const serve = beat(u, .65, 1.38, 2.42, 3.1), rest = beat(u, 3.34, 4.08, 5.36, 6.08);
  // The machine and the pastry case are on opposite sides of the bar.
  // A quiet shift isn't an endless series of handovers to nobody.
  return {
    R: [x - .165, top + .041, -.374, 'down', .62 + .38 * rest],
    L: x < 0 ? [x + .14, top + .186 + .03 * Math.sin(6 * u), -.403, 'press', serve] :
      [x + .108 * Math.cos(3 * u), top + .04, -.268, 'down', serve],
    lean: .09 + .207 * serve + .1 * rest, look: .08 + .26 * serve,
    scan: .22 * serve - .25 * rest, twist: .085 * serve
  };
}

export function actionGesture(s, ranges) {
  const { e, slot, t, u, w } = s;
  switch (e.t) {
    case 'printer': return copier(t);
    case 'vending': return vending(t);
    case 'coffee_machine': return coffee(t);
    case 'piano': return music(u);
    case 'filing': {
      const d = smooth(w), browse = ease(t, .72, 1.19), fan = Math.sin(4 * t);
      return { R: [.044, .907, .332 + .19 * d, 'hold'],
        L: [-.095 + .049 * fan, .957 + .019 * Math.cos(8 * t), .363 + .031 * fan, 'tap', browse],
        lean: .23 + .057 * browse, drop: .096, back: .095, look: .45, scan: .134 * browse };
    }
    case 'fridge': {
      const theta = w * (1.208 + .014 * Math.sin(3 * t)), c = Math.cos(theta), i = Math.sin(theta);
      // The right hand stays on the swinging door. Look into the opening,
      // not at the control panel of the closed left door.
      return { R: [.382 - .329 * c + .059 * i, 1.19, .307 + .329 * i + .059 * c, 'hold'],
        back: .098, lean: .074 + .101 * w, scan: -.25 * w, twist: -.165 * w, look: .23 + .18 * w * Math.sin(2.43 * t) };
    }
    case 'wardrobe': {
      const open = Math.max(0, (w - .24) / .76), browse = ease(t, .76, 1.4);
      return { L: [.085 - .603 * open, 1.135, .37 - .098 * Math.min(1, w / .24), 'hold', 1 - ease(t, .58, .99)],
        R: [.192 - .053 * Math.max(0, Math.sin(2 * tau * u)) ** 2 * w, 1.216, .127, 'hold', browse],
        lean: .121 + .142 * browse, look: .23 - .13 * browse, scan: .292 * w - .71 * browse };
    }
    case 'whiteboard': {
      // The diagram is on the presenter's right after the turn. Bring that
      // arm up outside the ribs, then lower it before facing the audience.
      const v = t % 7, turn = beat(v, .08, .75, 5.66, 6.37);
      const y = 1.43 - .155 * beat(v, 1.25, 1.65, 2.5, 2.97) - .324 * ease(v, 4, 4.55);
      const x = .19 - .045 * Math.sin(tau * v / 1.4);
      return { align: turn, turn: -1.79 * turn, twist: -.23 * turn, gaze: [-.19, y + .04, 0, beat(v, .44, .95, 5.33, 5.95)],
        R: [x, y, .19, 'indicate', beat(v, .65, 1.19, 5.03, 5.68)] };
    }
    case 'shower': case 'bathtub':
      return { rinse: true, lean: .082, look: .14 + .12 * Math.sin(3.4 * t), scan: .14 * Math.cos(2.4 * t) };
    case 'reception': case 'art_reception': {
      if (slot.use !== 'reception') return null;
      // The gallery has a much deeper shelf. Indicate the pass to the
      // receptionist rather than trying to pick it up through the desk.
      if (e.t === 'art_reception') {
        const show = beat(t, .54, 1.05, 1.6, 2.32);
        return { speech: true, R: [slot.x + .084, 1.195, .804, 'point', show],
          lean: .21 * show, look: .262 * show, scan: -.081 * show };
      }
      const take = beat(t, .48, .97, 1.29, 1.84);
      return { speech: true, R: [slot.x + .064, 1.215, .462, 'down', take], lean: .15 * take, look: .39 * take };
    }
    case 'cafe_counter': case 'counter_bistro': case 'counter_loft': case 'counter_library':
    case 'counter_nordic': case 'counter_garden': case 'zinc_bar': return counter(s);
    default: return e.t.startsWith('ou_') ? kitchenGesture(s, ranges) : shopGesture(s, ranges);
  }
}
