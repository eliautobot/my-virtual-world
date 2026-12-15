// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The catalogue is also the wire allow-list. Monetary values in hundredths of VC.
// A private id is divisible into 80-slot blocks (LCM of the coupe and truck cycles).
import { partPrice, vehiclePrices } from './garage-prices.js';
import { ctxB } from './constants.js';
import { toFrame } from './airport-layout.js';
import { gtModel } from './gt-fleet.js';
import { vehicleSeats } from './vehicle-specs.js';
export const PERSONAL_BASE = 0x60000000 - 16;
export const inventory = [
  ['compact', 'Pico', 1, 1, 'Hatchback', '#56d8bc'],
  ['sedan', 'Meridian GT', 0, 5, 'Grand tourer', '#5083bb'],
  ['taxi', 'Regent', 4, 4, 'Sedan', '#913b50'],
  ['z32', '1992 300ZX Twin Turbo', 0, 3, 'Sports coupe', '#eeede8'],
  ['apex', 'Apex GT', 0, 1, 'Track coupe', '#fb6331'],
  ['veloce', 'Veloce', 0, 2, 'Supercar', '#d82132'],
  ['suv', 'Atlas', 2, 0, 'SUV', '#507375'],
  ['pickup', 'Summit', 2, 2, 'Pickup', '#bf4938'],
  ['ridgeback', 'Ridgeback', 2, 4, '4×4', '#c79248'],
  ['monarch', 'Monarch', 2, 6, 'Luxury 4×4', '#334055'],
  ['cybertruck', 'Cybertruck', 2, 10, 'Electric pickup', '#ffffff'],
  ['nsx', '1997 Acura NSX', 0, gtModel.nsx.slot, 'Sports coupe', '#cc0e1a'],
  ['gtr', '2017 Nissan GT-R NISMO', 0, gtModel.gtr.slot, 'Track coupe', '#edeff1'],
  ['f40', '1987 Ferrari F40', 0, gtModel.f40.slot, 'Supercar', '#d70e09'],
  ['gt3', '2022 Porsche 911 GT3', 0, gtModel.gt3.slot, 'Track coupe', '#2389de'],
  ['f8', '2020 Ferrari F8 Tributo', 0, gtModel.f8.slot, 'Supercar', '#1f4668'],
  ['p930', '1982 Porsche 911 Turbo', 0, gtModel.p930.slot, 'Classic coupe', '#b9c2c6'],
  ['rx7', '1993 Mazda RX-7', 0, gtModel.rx7.slot, 'Sports coupe', '#f2b008'],
].map(([model, name, k, slot, category, paint]) => ({
  model,
  name,
  k,
  slot,
  ...vehiclePrices[model],
  category,
  paint,
  seats: vehicleSeats({ k, id: slot }),
  truck: k === 2,
  ev: model === 'cybertruck',
}));
export const carSpec = (model) => inventory.find((s) => s.model === model);
export function onLot(m, p) {
  if (!p || !m || !['dealership', 'bodyshop', 'mechanic'].includes(m.kind)) return false;
  if (p.ctx >= 0) return ctxB(p.ctx) === m.terminal;
  if (p.ctx !== -1 || Math.abs(p.y - m.y) > 3) return false;
  const { s, f } = toFrame(m, p.x, p.z);
  return s >= -18 && s <= 32 && Math.abs(f) <= 37;
}
export const finishes = ['#e8eef3', '#30343a', '#bf873e', '#93512d', '#e53242', '#193e65', '#eeeecc', '#8d91a0'];
export const glows = ['#00efff', '#ff2cae', '#8cff19', '#9a45ff', '#ff341d', '#ffb015', '#3370ff', '#edffff'];
// Name, primary spokes, split branches, sweep (fractions of a segment),
// spoke width, hub, outer lip, fasteners. Each design uses its own profile.
export const roadRims = [
  ['Circuit', 5, 1, 0, 1, 0.31, 1, 0],
  ['Kestrel', 6, 1, -0.31, 0.66, 0.23, 1, 0],
  ['Vortex', 5, 2, 0.1, 0.42, 0.34, 1, 0],
  ['Alpine', 10, 1, 0, 0.38, 0.26, 1, 0],
  ['Crown', 9, 2, 0, 0.31, 0.37, 2, 18],
  ['Orbit', 3, 1, 0.1, 1.8, 0.42, 2, 0],
  ['Rally', 8, 1, 0, 0.86, 0.24, 2, 16],
  ['Turbine', 18, 1, 0.63, 0.37, 0.38, 1, 0],
  ['Solstice', 7, 1, 0.14, 0.68, 0.28, 1, 0],
  ['Lattice', 12, 2, -0.21, 0.24, 0.26, 2, 24],
  ['Duet', 4, 2, 0.08, 0.6, 0.34, 2, 8],
  ['Fathom', 5, 1, -0.22, 1.32, 0.3, 2, 15],
  ['Vector', 6, 2, 0.27, 0.35, 0.33, 1, 0],
  ['Halo', 16, 1, 0, 0.25, 0.27, 2, 0],
  ['Decade', 10, 1, -0.38, 0.48, 0.33, 2, 20],
  ['Flare', 3, 2, -0.16, 0.81, 0.34, 1, 0],
  ['Venom', 7, 2, -0.26, 0.35, 0.3, 1, 14],
  ['Arrow', 4, 1, 0.25, 1.16, 0.26, 1, 0],
  ['Pearl', 20, 1, -0.21, 0.27, 0.44, 2, 20],
  ['Aster', 8, 2, 0.21, 0.28, 0.36, 1, 0],
];
export const trailRims = [
  ['Boulder', 6, 1, 0, 1.03, 0.43, 2, 18],
  ['Winch', 8, 2, 0, 0.37, 0.36, 2, 16],
  ['Canyon', 5, 1, 0.1, 1.29, 0.33, 1, 10],
  ['Arctic', 6, 2, -0.19, 0.44, 0.37, 1, 0],
  ['Dune', 12, 1, 0.33, 0.48, 0.35, 2, 24],
  ['Anvil', 8, 1, 0.06, 0.87, 0.45, 1, 0],
  ['Crater', 4, 2, 0.14, 0.69, 0.38, 2, 16],
  ['Kodiak', 7, 1, -0.18, 0.92, 0.37, 2, 14],
  ['Delta', 3, 2, 0, 0.93, 0.44, 2, 12],
  ['Patrol', 10, 1, 0, 0.63, 0.3, 2, 10],
];
export const rimsFor = (s) => (s.truck ? trailRims : roadRims);
const kits = {
  compact: 'Pop',
  sedan: 'Grand',
  taxi: 'Regal',
  z32: 'Zeta',
  nsx: 'NA2', gtr: 'R35', f40: 'Tipo', gt3: '992',
  f8: 'Tributo', p930: '930', rx7: 'FD',
  apex: 'Rush',
  veloce: 'Strada',
  suv: 'Peak',
  pickup: 'Crest',
  ridgeback: 'Baja',
  monarch: 'Alpine',
  cybertruck: 'Vector',
};
const series = (s, names) => names.map((n) => kits[s.model] + ' ' + n);
export function choices(s) {
  const pickup = ['pickup', 'cybertruck'].includes(s.model);
  const opt = (label, items) => ({ label, items });
  return {
    finish: opt('Clear coat', ['Satin', 'High gloss']),
    nose: opt(
      'Front aero',
      series(s, s.truck ? ['skid plate', 'brush bar', 'prerunner'] : ['lip', 'splitter', 'time attack'])
    ),
    sill: opt(
      s.truck ? 'Steps' : 'Side skirts',
      series(s, s.truck ? ['sliders', 'running boards', 'tube steps'] : ['sills', 'side blades', 'finned skirts'])
    ),
    tail: opt(
      'Rear valance',
      series(s, s.truck ? ['underguard', 'step bumper', 'recovery bar'] : ['apron', 'diffuser', 'vortex fins'])
    ),
    wing: opt(
      pickup ? 'Bed accessories' : 'Spoilers & wings',
      series(s, pickup ? ['tailgate cap', 'sport bar', 'utility rack'] : ['lip spoiler', 'sport wing', 'GT wing'])
    ),
    hood: opt('Bonnet', series(s, s.ev ? ['satin shield', 'twin ribs'] : ['power bulge', 'twin vents'])),
    rim: opt(
      'Wheel design',
      rimsFor(s).map((r) => r[0])
    ),
    alloy: opt('Rim finish', ['Silver', 'Graphite', 'Gold', 'Copper', 'Scarlet', 'Midnight', 'Pearl', 'Titanium']),
    glow: opt('Underglow', ['Ice', 'Fuchsia', 'Lime', 'Ultraviolet', 'Lava', 'Amber', 'Cobalt', 'Pure']),
    trim: opt('Aero finish', ['Body colour', 'Satin bronze', 'Ice white', 'Racing red']),
    ...(s.ev
      ? {
          motor: opt('Motor', ['High torque', 'Track winding']),
          inverter: opt('Inverter', ['Performance', 'Maximum current']),
          battery: opt('Battery', ['High discharge', 'Competition pack']),
        }
      : {
          induction: opt(
            'Forced induction',
            s.model === 'z32' ? ['Hybrid twins', 'Big twins'] : ['Street turbo', 'Race turbo', 'Supercharger']
          ),
          engine: opt('Engine', ['Sport cams', 'Forged internals']),
          intake: opt('Intake', ['Cold air', 'Velocity stacks']),
          exhaust: opt('Exhaust', ['Touring', 'Sport', 'Race']),
          gearbox: opt('Transmission', ['Close ratio', 'Race sequential']),
        }),
    map: opt(s.ev ? 'Controller' : 'ECU', ['Sport map', 'Track map']),
    suspension: opt('Suspension', ['Sport springs', 'Coilovers', ...(s.truck ? ['Trail travel'] : [])]),
    brakes: opt('Brakes', ['Sport discs', 'Carbon ceramic']),
    tires: opt('Tyres', ['Performance', 'Track slicks', ...(s.truck ? ['All terrain'] : [])]),
    handling: opt('Steering', ['Quick rack', 'Direct rack']),
    diff: opt('Differential', ['Limited slip', 'Torque vectoring']),
    light: opt('Weight reduction', ['Light panels', 'Composite shell']),
    bias: opt('Final drive', ['Short · launch', 'Long · speed']),
  };
}
export const stock = (s) => ({ paint: s.paint, ...Object.fromEntries(Object.keys(choices(s)).map((k) => [k, 0])) });
export function order(s, build, owned = []) {
  const opts = choices(s);
  if (
    !build ||
    Array.isArray(build) ||
    typeof build !== 'object' ||
    Object.keys(build).length !== Object.keys(opts).length + 1 ||
    !Object.hasOwn(build, 'paint') ||
    typeof build.paint !== 'string' ||
    !/^#[0-9a-f]{6}$/.test(build.paint)
  )
    return null;
  const unlocked = new Set(owned),
    lines = [];
  const add = (id, label, cost) => {
    if (!unlocked.has(id)) {
      lines.push({ label, cost });
      unlocked.add(id);
    }
  };
  if (build.paint !== s.paint) add('paint', 'Paint booth · all colours', partPrice(s, 'paint'));
  for (const [key, { items }] of Object.entries(opts)) {
    if (!Object.hasOwn(build, key)) return null;
    const n = build[key];
    if (!Number.isInteger(n) || n < 0 || n > items.length) return null;
    if (!n) continue;
    if (key === 'alloy' && !build.rim) return null;
    if (key === 'trim' && !['nose', 'tail', 'sill', 'wing', 'hood'].some((k) => build[k])) return null;
    add(key + ':' + n, items[n - 1], partPrice(s, key, n));
  }
  return { owned: [...unlocked], lines, total: lines.reduce((a, x) => a + x.cost, 0) };
}
