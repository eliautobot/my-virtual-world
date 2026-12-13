// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Chef pads outside a Rush. Palm centres (or pressing fingertips) in station
// space. Follow the moving handles from furniture-cafe.js at the same phase:
// u for work strokes and t for the timed dispensers. The pose solver blends
// the character in/out; w below is only the travel of the moving part.
import { follow } from './gesture-part.js';

const TAU = 2 * Math.PI;
const reach = u => 0.5 - 0.5 * Math.cos(TAU * u);
const ramp = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
const beat = (t, a, b, c, d) => ramp((t - a) / (b - a)) * ramp((d - t) / (d - c));
function valve(t) {
  const phase = Math.min(1, Math.max(0, (t % 3.8 - 0.14) / 1.65));
  return Math.min(1, 4.5 * phase, 4.5 * (1 - phase));
}

// Read the exact mechanical transform even if the render buffer hasn't been
// uploaded yet. A missing part (e.g. a fill cut) leaves its arm relaxed.
function contact(s, ranges, name, x, y, z, mode = 'hold') {
  // A hidden active-only tool returns no transform. Continue its trajectory
  // during the character's blend, rather than snapping to the mesh origin.
  if (s.w < 1 && (name === 'scoop' || name === 'toast' || name === 'skewer')) s = { u: s.u, t: s.t, w: 1 };
  for (const r of ranges) {
    if (r.name === name && !r.glass) return follow(s, r, x, y, z, mode);
  }
}

export function kitchenGesture(s, ranges = []) {
  const { u, t, w = 1 } = s;
  switch (s.e.t) {
    case 'ou_prep': {
      // Stay on the black handle. The other hand steadies the leafy greens,
      // well to the left of the cutting edge through all three strokes.
      const lift = reach(3 * u);
      return {
        R: contact(s, ranges, 'chop', 0.328, -0.016 + 0.044 * (1 - w), 0.054),
        L: [-0.308, 1.083, 0.159 + 0.013 * reach(u), 'down'],
        back: -0.058, lean: 0.553 - 0.026 * lift, twist: 0.065, look: 0.29, scan: 0.062 * Math.sin(TAU * u),
      };
    }
    case 'ou_espresso': {
      // Thumb the selector above the active group, then watch the crema.
      const press = beat((t + 0.25) % 3.8, 0, 0.24, 0.47, 0.78);
      return {
        L: [-0.181, 1.115, 0.365, 'hold'],
        R: [0.04 - 0.165 * press, 1.195 + 0.05 * press, 0.363 - 0.24 * press, 'press'],
        back: -0.026, lean: 0.258 + 0.083 * press, twist: 0.108, look: 0.39 - 0.23 * press, scan: 0.091,
      };
    }
    case 'ou_steamer': {
      const adjust = reach(u);
      return {
        L: [-0.03, 1.35 + 0.044 * adjust, 0.051 + 0.078 * adjust, 'press'],
        R: [0.153, 1.017 + 0.009 * adjust, 0.195, 'hold'],
        back: -0.058, lean: 0.481, twist: -0.041, look: 0.203 - 0.24 * adjust, scan: -0.09 + 0.217 * adjust,
      };
    }
    case 'ou_kettle': {
      // The spout is the pivot; the grip goes up and across as tea pours.
      const tilt = w * valve(t);
      return {
        R: contact(s, ranges, 'tilt', 0.225, -0.02, 0.041),
        L: [-0.198, 0.978, 0.257, 'hold'],
        back: -0.062, lean: 0.542 - 0.04 * tilt, twist: 0.096, look: 0.192, scan: -0.24 + 0.147 * tilt,
      };
    }
    case 'ou_juicer': {
      const pour = valve(t);
      return {
        L: [-0.221, 0.981, 0.12 + 0.032 * (1 - pour), 'hold'],
        R: [0.125, 1.042 + 0.028 * pour, 0.161, 'hold'],
        back: -0.064, lean: 0.56, drop: 0.042, look: 0.237, scan: 0.247 * pour - 0.046,
      };
    }
    case 'ou_soda': {
      // Reach to the short lever first, then collect the capped cup to its left.
      const pour = valve(t), collect = beat(t % 3.8, 1.21, 1.77, 2.89, 3.43);
      return {
        R: [0.034 - 0.074 * pour, 1.131 - 0.056 * pour, 0.265 - 0.188 * pour, 'press'],
        L: [-0.188, 1.055, 0.263 - 0.131 * collect, 'hold'],
        back: -0.043, lean: 0.511 + 0.028 * collect, twist: 0.073, look: 0.201, scan: 0.058 + 0.167 * collect,
      };
    }
    case 'ou_taps': {
      // Hook the short end of the lever with one finger while holding the glass.
      const pull = 0.535 * w * valve(t);
      return {
        R: contact(s, ranges, 'pull', 0.019, 0.054, 0.023, 'press'),
        L: [0.006, 1.051, 0.125, 'hold'],
        back: -0.064, lean: 0.649 - 0.028 * pull, twist: 0.197, look: -0.073 + 0.39 * pull, scan: -0.181,
      };
    }
    case 'ou_wine': {
      const open = reach(u);
      return {
        R: contact(s, ranges, 'wineDoor', 0.65, 0.672, 0.067),
        L: [-0.211, 0.962, 0.315, 'down'],
        drop: 0.232 + 0.047 * open, lean: 0.434, look: 0.375, scan: -0.23 + 0.235 * open,
      };
    }
    case 'ou_cocktail': {
      // Two contacts on one rigid shaker: base and cap, never the middle.
      const approach = 0.084 * (1 - w);
      return {
        R: contact(s, ranges, 'shaker', 0.058, -0.063, 0.025 + approach),
        L: contact(s, ranges, 'shaker', -0.038, 0.089, 0.022 + approach),
        back: -0.058, lean: 0.405, twist: 0.049 * Math.sin(TAU * 3 * u), look: 0.103, scan: -0.048 * Math.sin(TAU * u),
      };
    }
    case 'ou_oven': {
      // Both hands stay on the cold bar as the lower deck hinges out.
      const check = reach(u);
      return {
        R: contact(s, ranges, 'ovenDoor', 0.161, 0.397, 0.094, 'down'),
        L: contact(s, ranges, 'ovenDoor', -0.161, 0.397, 0.094, 'down'),
        drop: 0.083 + 0.081 * check, lean: 0.276 - 0.097 * check, look: 0.427 + 0.108 * check,
      };
    }
    case 'ou_toaster': {
      // Wait until the conveyor has actually dropped the toast on its tray.
      const pick = beat(t % 3.2, 1.31, 1.79, 2.26, 2.99);
      const crust = contact(s, ranges, 'toast', -0.037, 0.032, 0.034, 'down');
      return {
        L: crust && [-0.166 + (crust[0] + 0.166) * pick, 1.069 + (crust[1] - 1.069) * pick,
          0.374 + (crust[2] - 0.374) * pick, 'down'],
        R: [0.282, 1.001, 0.248, 'hold'],
        back: -0.062, lean: 0.474 + 0.06 * pick, look: 0.257 + 0.048 * pick, scan: 0.063 - 0.242 * pick,
      };
    }
    case 'ou_fryer': {
      const lift = w * Math.max(0, Math.sin(TAU * u));
      const dial = Math.max(0, -Math.sin(TAU * u)) ** 2;
      return {
        L: contact(s, ranges, 'drain', 0, 0.084, 0.176),
        R: [0.164 - 0.064 * dial, 1.041 - 0.241 * dial, 0.511 - 0.131 * dial * dial, 'press'],
        lean: 0.323 - 0.058 * lift, drop: 0.092 * dial, look: 0.41 + 0.12 * dial, scan: 0.268 - 0.356 * dial,
      };
    }
    case 'ou_griddle': {
      const scrape = w * reach(2 * u);
      return {
        R: contact(s, ranges, 'scrape', 0, 0.062, 0.228),
        back: -0.058, lean: 0.342 + 0.173 * scrape, twist: 0.093, look: 0.331 - 0.084 * scrape, scan: -0.163,
      };
    }
    case 'ou_grill': {
      return {
        R: contact(s, ranges, 'turner', 0.054, 0.079, 0.246),
        lean: 0.296 + 0.077 * reach(u), look: 0.345 - 0.127 * reach(u), scan: -0.05,
      };
    }
    case 'ou_stove': {
      const dial = reach(u);
      return {
        L: [-0.152 + 0.032 * dial, 0.964 - 0.104 * dial, 0.511 - 0.111 * dial * dial, 'press'],
        lean: 0.325 + 0.092 * dial, drop: 0.064 * dial, look: 0.284 + 0.152 * dial, scan: 0.321 - 0.095 * dial,
      };
    }
    case 'ou_wok': {
      const toss = w * Math.max(0, Math.sin(2 * TAU * u));
      return {
        R: contact(s, ranges, 'wok', 0.383, 0.126, 0.092),
        back: -0.064, lean: 0.648 - 0.063 * toss, twist: 0.083, look: 0.102 - 0.095 * toss, scan: 0.019,
      };
    }
    case 'ou_tandoor': {
      return {
        L: contact(s, ranges, 'skewer', 0, 0.028, 0.287),
        R: [0.306, 0.988, 0.236, 'down'],
        back: -0.041, lean: 0.442, look: 0.285, scan: 0.058 + 0.091 * Math.sin(TAU * u),
      };
    }
    case 'ou_pizza_oven': {
      // Inspect the fire from outside the arch. Brace on the cold stone
      // shoulders, never reach inside the mouth or through the dome.
      const check = reach(u);
      return {
        R: [0.363, 0.951, 0.409, 'down'], L: [-0.363, 0.951, 0.409, 'down'],
        drop: 0.079 + 0.098 * check, lean: 0.289 + 0.105 * check, look: 0.239 - 0.092 * check,
        twist: 0.073 * Math.sin(TAU * u), scan: -0.173 * Math.sin(TAU * u),
      };
    }
    case 'ou_rice': {
      const scoop = reach(u);
      return {
        L: contact(s, ranges, 'paddle', 0, 0.022, 0.174),
        R: [0.285, 1.019, 0.217, 'hold'],
        back: -0.064, lean: 0.513 + 0.119 * scoop, twist: -0.1, look: 0.156, scan: 0.188 + 0.115 * scoop,
      };
    }
    case 'ou_bamboo': {
      const lift = reach(u) * w;
      return {
        R: contact(s, ranges, 'upperTray', 0.147, 0.034, 0.111),
        L: contact(s, ranges, 'upperTray', -0.147, 0.034, 0.111),
        back: -0.064, lean: 0.603 - 0.064 * lift, twist: -0.052, look: 0.073 - 0.051 * lift, scan: 0.148,
      };
    }
    case 'ou_freezer': {
      const lift = reach(u);
      return {
        R: contact(s, ranges, 'scoop', 0.112, 0.128, 0.189),
        L: [-0.373, 0.987, 0.273, 'hold'],
        back: -0.061, lean: 0.583 - 0.048 * lift, twist: -0.142, look: 0.275, scan: 0.052 + 0.185 * lift,
      };
    }
    case 'ou_popcorn': {
      // Ready the paper bag while watching the falling kernels. Do not
      // put hands through the glass to reach the popcorn.
      const bag = reach(u);
      return {
        R: [0.285 + 0.019 * bag, 1.09 - 0.099 * bag, 0.372 - 0.054 * bag, 'hold'],
        L: [-0.289, 1.091, 0.254, 'hold'],
        back: -0.038, lean: 0.297 + 0.058 * bag, look: 0.157 + 0.245 * bag, scan: -0.35 * bag,
      };
    }
    case 'ou_pass': {
      // This pad is behind the counter (yaw 0), so the right hand is -X.
      const push = w * reach(u);
      return {
        R: contact(s, ranges, 'serve', -0.017, 0.048, -0.154),
        L: [0.185, 1.096, -0.284, 'down'],
        back: -0.062, lean: 0.358 + 0.219 * push, twist: 0.122, look: 0.192, scan: -0.264 + 0.096 * push,
      };
    }
    default: return null;
  }
}
