// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Native shops, mailroom and terminal. Contacts are in item space, not actor or world space.
// Read the operation's own transforms: cut shelves can have a different package or no stock at all.
import { follow } from './gesture-part.js';

const tau = 2 * Math.PI;
function ease(k) {
  k = Math.min(1, Math.max(0, k));
  return k * k * (3 - 2 * k);
}

// Relax between putting one item back and starting the next browse cycle.
function grip(u) {
  return 1 - ease((u - .75) / .085) + ease((u - .915) / .085);
}

function inspect(s, part) {
  const { u, slot } = s, side = Math.sign(slot.z), table = s.e.t === 'display';
  const hand = grip(u);
  const shoe = part.name === 'shoe', lure = part.name === 'lure', tub = part.name === 'tub';
  const dx = shoe ? .103 : lure ? .055 : tub ? .076 : .063;
  const dz = shoe ? .046 : lure ? .023 : tub ? .06 : .085;
  const R = follow(s, part, side * dx, 0, side * dz, 'hold', hand);
  const span = Math.abs(R[2] - slot.z);
  // Bend to the low gift display, then stand back up as the goods clear the lip.
  const far = ease((span - .19) / .36);
  const low = table ? ease((1.24 - R[1]) / .39) : 0;
  const lean = .085 + far * .31 + low * .21;
  const scan = Math.atan2((slot.x - R[0]) * side + dx, span + dz);
  const pose = {
    R, lean, drop: low * .18, twist: scan * .21,
    look: .48 - .22 * far + .055 * Math.sin(tau * u * 3),
    scan: .55 * scan + (1 - hand) * .22 * Math.sin(tau * u * 4)
  };
  // Support the other edge only once the item is fully clear of its neighbours.
  const support = ease((.314 - span) / .091) * ease((R[1] - 1.164) / .082);
  if (!lure && support > 0)
    pose.L = follow(s, part, -side * dx, shoe || table ? -.05 : -.088, side * .018, 'offer', support);
  return pose;
}

function checkout(s) {
  const phase = s.t % 3, belt = ease(phase / 1.6), scan = ease((phase - 1) / .56) * ease((2.2 - phase) / .6);
  const pay = ease((phase - 1.38) / .52) * ease((3 - phase) / .38);
  if (s.slot.use === 'staff') {
    // The screen faces the customer. Guide stock along the rear rail, leaving the scanner clear.
    const reach = ease(phase / .28) * ease((1.93 - phase) / .36);
    return {
      R: [-.13 + .33 * belt, 1.084 - .068 * reach, -.18 + .098 * reach, 'down', reach],
      L: [.48 + .06 * pay, 1.035 + .127 * pay, -.277, 'offer', .42 + .58 * pay],
      lean: .18 + .31 * reach, twist: -.12 * reach + .13 * pay,
      scan: -.26 * (1 - belt) * reach + .27 * pay, look: .25 + .1 * scan
    };
  }
  // Slide a purchase onto the near side, then turn a waiting palm toward the receipt.
  const load = ease(phase / .34) * ease((1.68 - phase) / .47);
  return {
    L: [-.15 + .29 * belt, 1.1 - .1 * load, .358 - .135 * load, 'down', load],
    R: [.43 + .12 * pay, 1.04 + .136 * pay, .428 - .19 * pay, 'offer', pay],
    lean: .15 + .17 * load + .082 * pay, twist: .1 * load - .19 * pay,
    scan: .24 * load * (1 - belt) - .32 * pay, look: .26 + .18 * scan - .13 * pay
  };
}

function fishCounter(s) {
  const load = ease(s.u / .21) * ease((1 - s.u) / .17);
  if (s.slot.use === 'staff') {
    // Indicate the selection on the ice and the readout, rather than reaching through the scale.
    return {
      R: [.074 - .156 * load, 1.022 + .05 * load, -.296, 'down'],
      L: [.485 + .09 * load, 1.076 + .118 * load, -.282 + .046 * load, 'hold', load],
      lean: .27, twist: -.16 + .29 * load, scan: -.23 + .42 * load, look: .34 - .23 * load
    };
  }
  return {
    R: [.505 + .09 * load, 1.118 - .081 * load, .375 - .168 * load, 'down'],
    L: [.102, 1.001, .343, 'down', .74], lean: .235 + .166 * load,
    twist: -.086 * load, scan: -.255 - .087 * load, look: .37 - .25 * load
  };
}

function baggage(s, ranges) {
  // Watch the actual nearest arrival glide past. Cases never leave the conveyor,
  // so do not play a pickup or put either hand inside the moving belt.
  const side = Math.sign(s.slot.z);
  let gaze = 0, sum = 0;
  for (const r of ranges) {
    if (!r.name.startsWith('case-')) continue;
    const pos = follow(s, r, 0, 0, 0);
    const x = (s.slot.x - pos[0]) * side, z = pos[2] * side;
    const w = ease((z - .24) / .34) * ease(1 - Math.abs(x - .11) / 1.37);
    gaze += w * Math.atan2(x, .9);
    sum += w;
  }
  const scan = gaze / Math.max(.36, sum);
  return { lean: .16 + .07 * Math.min(1, sum), scan: .68 * scan, twist: .3 * scan, look: .51 + .034 * Math.sin(2.3 * s.t) };
}

export function shopGesture(s, ranges = []) {
  const { u, t, slot } = s, [part] = ranges;
  switch (s.e.t) {
    case 'checkout': return checkout(s);
    case 'fish_counter': return fishCounter(s);
    case 'baggage_belt': return baggage(s, ranges);
    case 'flight_board': {
      // Read the highlighted row from time to gate, then glance back to the next one.
      const row = t * 1.18, step = row % 1;
      const shift = part ? follow(s, part, 0, 0, 0)[1] - part.pivot[1] : 0;
      const across = ease(step / .67) - ease((step - .67) / .33);
      return { look: -Math.atan2(.66 + shift, 1.46), scan: .32 - .68 * across, twist: .092 - .184 * across };
    }
    case 'shoe_plinth': {
      // Both viewing pads are outside the vitrine, including the one to its right.
      const yaw = t * .93 - .36 - (slot.x ? Math.PI / 2 : 0);
      return { lean: .16 - .047 * Math.cos(yaw), scan: -.135 * Math.cos(yaw), look: .36 - .06 * Math.sin(yaw) };
    }
    case 'prize_case': {
      const up = ease(t / .65);
      return {
        R: [.19, 1.125, .305, 'down'], L: [-.2, 1.125, .305, 'down', .84],
        lean: .295 - .09 * up, look: .535 - .064 * up, scan: -.09 * up * Math.sin(2.4 * t)
      };
    }
    case 'shop_shelf': case 'display': case 'shoe_wall': case 'lure_wall': case 'bait_fridge':
      return part ? inspect(s, part) : { lean: .13, look: .32, scan: .29 * Math.sin(tau * u) };
    case 'clothes_rack': {
      if (!part || !ranges[1]) return null;
      const side = Math.sign(slot.z), hand = grip(u);
      // Pull the facing sleeve edges apart; on the far side the two pairs swap hands.
      const R = follow(s, ranges[side > 0 ? 1 : 0], side * .082, -.30, side * .23, 'hold', hand);
      const L = follow(s, ranges[side > 0 ? 0 : 1], -side * .045, -.30, side * .23, 'hold', hand);
      return { R, L, lean: .2 + .054 * hand, look: .24 + .09 * Math.sin(tau * u), scan: .19 * Math.sin(2 * tau * u) };
    }
    case 'rod_rack': {
      if (!part) return null;
      const R = follow(s, part, .022, .065, .019, 'hold', grip(u));
      return {
        R, lean: .405, back: -.056, look: -.23 + .26 * Math.cos(tau * u), scan: -.06 * Math.sign(slot.x),
        L: [slot.x - .197, 1.166, .087, 'down', .81]
      };
    }
    case 'prize_wall': {
      if (!part) return null;
      const R = follow(s, part, .086, .14, .046, 'hold', grip(u));
      const L = follow(s, part, -.086, .14, .046, 'hold', grip(u));
      const near = ease((R[2] - .067) / .33);
      return { R, L, lean: .43 - .36 * near, drop: .065 * (1 - near), look: .16 + .36 * near, scan: -.16 * near };
    }
    case 'lockers': {
      if (!part) return null;
      const R = follow(s, part, .31, 1.015, .054, 'hold');
      const open = ease(t / .52);
      return {
        R, lean: .155 - .126 * open, twist: .07 * open,
        scan: Math.sign(slot.x) * .16 - .245 + .097 * open, look: .34 + open * (.148 + .16 * Math.sin(2.8 * t))
      };
    }
    case 'mailboxes': {
      if (!part || !ranges[1]) return null;
      // The left hand keeps the hinged flap clear while the right takes the envelope by its edge.
      const read = ease((t - .4) / .67);
      return {
        L: follow(s, part, .16, .076, .04, 'hold'),
        R: follow(s, ranges[1], .074, 0, .031, 'hold', ease((t - .2) / .23)),
        lean: .37 - .245 * read, twist: -.082 * (1 - read), scan: -.175, look: .318 + .162 * read
      };
    }
    case 'token_machine': {
      if (!part) return null;
      const press = Math.max(0, Math.sin(2 * tau * u)) ** 2;
      const tray = ease((t - .36) / .53) * (1 - press);
      return {
        R: follow(s, part, 0, 0, .02 + .068 * (1 - press), 'press'),
        lean: .146 + .084 * tray, scan: -.172 * (1 - tray), look: .32 + .32 * tray
      };
    }
    case 'snack_bar': {
      const tray = ranges.find(r => r.name === 'snack-tray');
      if (!tray) return null;
      const served = ease((t - .54) / .58);
      const R = follow(s, tray, .153, .097, .047, 'hold', served);
      const L = follow(s, tray, -.17, .05, .115, 'down', served);
      // Wait for the tray to come within reach instead of reaching across the whole counter.
      R[2] = Math.max(.48, R[2]); L[2] = Math.max(.495, L[2]);
      return { R, L, lean: .1 + .175 * served, look: .17 + .219 * served, scan: -.14 * served + .118 * Math.sin(3.1 * t) };
    }
    default: return null;
  }
}
