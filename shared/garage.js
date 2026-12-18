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
export const finishes = ['#e8eef3', '#30343a', '#bf873e', '#93512d', '#e53242', '#193e65', '#eeeecc', '#8d91a0',
  '#0f1116', '#555337', '#42655e', '#5ba3c6', '#65374a', '#c9af89', '#e56625', '#9a77bf'];
export const glows = ['#00efff', '#ff2cae', '#8cff19', '#9a45ff', '#ff341d', '#ffb015', '#3370ff', '#edffff',
  '#00ffb1', '#fff02a', '#ff7b44', '#802dff', '#ff1949', '#29beff', '#ff90cb', '#ffe6b6'];
// Slot one follows the selected body colour.
export const accents = [null, '#b88a54', '#dee6ed', '#db302c', '#101318', '#606774', '#e19c39', '#ac512b',
  '#186c61', '#134d95', '#f45b29', '#773b77'];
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
  // Blender sets carry their geometry in the client, indexed by design name.
  ['Archer'],
  ['Mercury'],
  ['Spindle'],
  ['Monza'],
  ['Chicane'],
  ['Talon'],
  ['Helix'],
  ['Vector Z'],
  ['Louvre'],
  ['Mistral'],
  ['Prism'],
  ['Empire'],
  ['Nord'],
  ['Halberd'],
  ['Trackline'],
  ['Aerostat'],
  // Racing collection (Blender)
  ['Sextant'],
  ['Relay'],
  ['Kumo'],
  ['Decima'],
  ['Mulsanne'],
  ['Crest RS'],
  ['Truss'],
  ['Gravel'],
  ['Tarmac'],
  ['Stratos'],
  ['Daito'],
  ['Holeshot'],
  // Select collection (Blender)
  ['Boulevard'],
  ['Gilt V'],
  ['Nightfall'],
  ['Axis 05'],
  ['Axis 06'],
  ['Sector GT'],
  ['Halo V'],
  ['Shinobi'],
  ['Pulsar'],
  ['Copper V'],
  ['Thunder'],
  ['Heritage 92'],
  ['Launch 71'],
  ['Apex H'],
  ['Shadow 63'],
  ['Noir Split'],
  ['Rosé MJ'],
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
  // Blender sets carry their geometry in the client, indexed by design name.
  ['Outpost'],
  ['Basalt'],
  ['Hammer'],
  ['Tundra'],
  ['Traverse'],
  ['Forge'],
  ['Backcountry'],
  ['Vanguard'],
  ['Granite'],
  ['Raptor'],
  ['Talus'],
  ['Driftwood'],
  // Racing collection (Blender)
  ['Baja'],
  ['Dry Lake'],
  ['Granite R'],
  ['Sahel'],
  ['Traverse R'],
  ['Atacama'],
  // Select collection (Blender)
  ['Outrider'],
];
// Fixed boundaries: display new releases first without changing saved IDs.
export const wheelSections = (s) => s.truck ? { original: 10, atelier: 22, racing: 28 } : { original: 20, atelier: 36, racing: 48 };
export const raceWheels = {
  'Sextant': { type: 'Time attack', finish: '#a66b39', detail: 'Six tapered arms, chamfered edges and a concave bronze centre.' },
  'Relay': { type: 'Circuit', finish: '#c0c8ce', detail: 'Six close pairs of narrow ribs from the lug pockets to a stepped rim.' },
  'Kumo': { type: 'Time attack', finish: '#484f55', detail: 'Five broad concave blades with relieved sides and a deep lip.' },
  'Decima': { type: 'Circuit', finish: '#a38154', detail: 'Ten tapered spokes and a compact lightened hub.' },
  'Mulsanne': { type: 'Endurance', finish: '#c39b46', detail: 'Gold split mesh, a single centre lock and a polished modular rim.' },
  'Crest RS': { type: 'GT sprint', finish: '#818891', detail: 'Five milled Y-spokes with a late fork and a pronounced concave face.' },
  'Truss': { type: 'Circuit', finish: '#9da1aa', detail: 'Twelve narrow beams joined by a raised perimeter brace.' },
  'Gravel': { type: 'Rally', finish: '#e1e5e5', detail: 'Shielded dish with a stepped outer row of cooling windows.' },
  'Tarmac': { type: 'Rally', finish: '#edf0f1', detail: 'Sixteen slim radial spokes, a white rim and a red centre collar.' },
  'Stratos': { type: 'Rally', finish: '#f0eada', detail: 'Two tiers of narrow cooling windows with a broad bridge ring.' },
  'Daito': { type: 'Drift', finish: '#f0eeea', detail: 'Five rounded arms framed by a recessed fastener row and polished dish.' },
  'Holeshot': { type: 'Drag', finish: '#28282e', detail: 'Five scalloped star blades with machined edges inside a deep lock ring.' },
  'Baja': { type: 'Desert', finish: '#abb1b5', detail: 'Twelve tapered webs, open lug hub and an outer clamping ring.' },
  'Dry Lake': { type: 'Desert', finish: '#b4b9bf', detail: 'Short round windows in a solid face with a machined outer ring.' },
  'Granite R': { type: 'Rock race', finish: '#363e43', detail: 'Eight heavy relieved spokes in a bright bolted beadlock.' },
  'Sahel': { type: 'Rally raid', finish: '#eeeae1', detail: 'Short flared spokes around a wide dished six-lug centre.' },
  'Traverse R': { type: 'Rally raid', finish: '#e5e6e8', detail: 'Twelve stout webs with a contrasting red clamping ring.' },
  'Atacama': { type: 'Rally raid', finish: '#484e54', detail: 'Twelve straight ribs, scalloped shoulders and a recessed lug bowl.' },
  'Boulevard': { type: 'Muscle', finish: '#212127', sheen: 'gloss', detail: 'Five rounded gloss-black petals and a bright, deep machined lip.' },
  'Gilt V': { type: 'Street', finish: '#bf975c', sheen: 'matte', detail: 'Matte gold lattice with paired tips, open diamonds and a recessed lug bowl.' },
  'Nightfall': { type: 'Muscle', finish: '#26252e', sheen: 'gloss', detail: 'Five sharply creased black blades taper into the hub inside a dark turned lip.' },
  'Axis 05': { type: 'Circuit', finish: '#898b92', sheen: 'satin', detail: 'Five softly flared dark silver paddles with raised ends and a rolled outer edge.' },
  'Axis 06': { type: 'Club sport', finish: '#676873', sheen: 'satin', detail: 'Six fine curved roots radiate around a bright red inset cap and a stepped dish.' },
  'Sector GT': { type: 'Super GT', finish: '#c4c8d1', sheen: 'satin', detail: 'Six close pairs of slender relieved arms over a deep silver lug bowl.' },
  'Halo V': { type: 'Street', finish: '#d4d8dc', sheen: 'satin', detail: 'Long satin silver spokes bridge the rim edge, leaving a small five-lug centre.' },
  'Shinobi': { type: 'Drift', finish: '#24262b', sheen: 'gloss', detail: 'Six gloss-black tapered arms rise from a deep hub onto a squared shoulder.' },
  'Pulsar': { type: 'Street', finish: '#76624b', sheen: 'satin', detail: 'Five flat bronze spars with raised borders, a black cap and a turned outer lip.' },
  'Copper V': { type: 'Tuning', finish: '#a57a53', sheen: 'satin', detail: 'Five bronze trapezoids, a drilled dual-pattern hub and a polished rim.' },
  'Thunder': { type: 'Tuning', finish: '#a3a7b1', sheen: 'satin', detail: 'Seven silver wishbones with long, fine forks reaching a slim outer hoop.' },
  'Heritage 92': { type: 'Classic', finish: '#cf9f47', sheen: 'satin', detail: 'Gold basketweave, four deep lug recesses, a black cap and a wide polished step.' },
  'Launch 71': { type: 'Drag', finish: '#23232a', sheen: 'satin', detail: 'Black five-point star with bright cut shoulders, oversized lug seats and a tall sidewall.' },
  'Apex H': { type: 'Circuit', finish: '#505158', sheen: 'satin', detail: 'Five narrow-waisted anthracite paddles and a mirror-cut stepped lip.' },
  'Shadow 63': { type: 'Street', finish: '#303238', sheen: 'matte', detail: 'Flat black five-spoke face framed by a plain lip and eight machined lug seats.' },
  'Noir Split': { type: 'Show', finish: '#c0c5cc', sheen: 'gloss', detail: 'Polished split arms over piano black, recessed black fasteners and a deep step.' },
  'Rosé MJ': { type: 'Forged', finish: '#d49180', sheen: 'gloss', detail: 'Rose-metal centre, five swept shoulders, flush disc cap and a contrasting black rim.' },
  'Outrider': { type: 'Trail', finish: '#2c2c31', sheen: 'matte', detail: 'Matte black truck dish, five radiused windows, eight lug seats and a raised centre cap.' },
};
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
// The installed brake kit supplies defaults; changing just the enamel never
// changes pad area or affects the brake model. Paint code 17 unlocks the mixer.
export const caliperPaints = [
  '#e32623', '#ff751f', '#ffcf16', '#bbed34', '#009b63', '#00cbb4', '#18aee9', '#2259db',
  '#7f43c9', '#ed478f', '#8f1933', '#b5854e', '#d2d8dc', '#404653', '#15181d',
];
export const CUSTOM_CALIPER = 17;
export function brakeColour(model, b) {
  if (b.caliperPaint === CUSTOM_CALIPER) return b.caliperHex || '#ea5036';
  if (b.caliperPaint === 16) return b.paint;
  if (b.caliperPaint) return caliperPaints[b.caliperPaint - 1];
  const base = {gt3:'#f0b21a',p930:'#b3894d',gtr:'#f29426',pickup:'#f29426',z32:'#353c4b',nsx:'#505865'};
  return [base[model] || '#bf2821','#d5331c','#e19821','#245694','#242932','#b8622c','#e8f3a1'][b.brakes || 0];
}
export const castingSize = b => b.caliper || [0, 2, 5, 1, 3, 4, 6][b.brakes || 0];
// Read old titles without changing their version, paint, debits or ownership.
// Do not use this at the network boundary: orders must have the exact schema.
export function storedBuild(b) {
  if (Object.hasOwn(b, 'caliper') || Object.hasOwn(b, 'caliperPaint')) return b;
  return { ...b, caliper: 0, caliperPaint: 0 };
}
export function choices(s) {
  const pickup = ['pickup', 'cybertruck'].includes(s.model);
  const opt = (label, items) => ({ label, items });
  return {
    finish: opt('Clear coat', ['Satin', 'High gloss', 'Velvet matte', 'Metallic', 'Ceramic', 'Pearl']),
    nose: opt(
      'Front aero',
      series(s, s.truck ? ['skid plate', 'brush bar', 'prerunner', 'Bash guard', 'Sling bar', 'Twin rail'] : ['lip', 'splitter', 'time attack', 'Scimitar', 'Dive planes', 'Double deck'])
    ),
    sill: opt(
      s.truck ? 'Steps' : 'Side skirts',
      series(s, s.truck ? ['sliders', 'running boards', 'tube steps', 'Trail tread', 'Ridge step', 'Double tubes'] : ['sills', 'side blades', 'finned skirts', 'Hourglass', 'Split fins', 'Knife edge'])
    ),
    tail: opt(
      'Rear valance',
      series(s, s.truck ? ['underguard', 'step bumper', 'recovery bar', 'Tread guard', 'Ridgeline', 'Twin tube'] : ['apron', 'diffuser', 'vortex fins', 'Corner lips', 'Twin keel', 'Canted fins'])
    ),
    wing: opt(
      pickup ? 'Bed accessories' : 'Spoilers & wings',
      series(s, pickup ? ['tailgate cap', 'sport bar', 'utility rack', 'Bed rails', 'Cargo basket', 'Expedition rack'] : ['lip spoiler', 'sport wing', 'GT wing', 'Ducktail', 'Wave wing', 'Bi-plane'])
    ),
    hood: opt('Bonnet', series(s, s.ev ? ['satin shield', 'twin ribs', 'Fluted shield', 'Dome', 'Triple bridge', 'Seven ribs'] : ['power bulge', 'twin vents', 'Flutes', 'Centre dome', 'Triple bridge', 'Louvres'])),
    rim: opt(
      'Wheel design',
      rimsFor(s).map((r) => r[0])
    ),
    alloy: opt('Rim finish', ['Silver', 'Graphite', 'Gold', 'Copper', 'Scarlet', 'Midnight', 'Pearl', 'Titanium', 'Obsidian', 'Olive', 'Pine', 'Glacier', 'Merlot', 'Champagne', 'Tangerine', 'Iris']),
    glow: opt('Underglow', ['Ice', 'Fuchsia', 'Lime', 'Ultraviolet', 'Lava', 'Amber', 'Cobalt', 'Pure', 'Mint', 'Lemon', 'Sunset', 'Indigo', 'Cherry', 'Sky', 'Orchid', 'Candlelight']),
    trim: opt('Aero finish', ['Body colour', 'Satin bronze', 'Ice white', 'Racing red', 'Onyx', 'Gunmetal', 'Honey', 'Burnt copper', 'Jade', 'Marine', 'Signal orange', 'Mulberry']),
    ...(s.ev
      ? {
          motor: opt('Motor', ['High torque', 'Track winding', 'City torque', 'Sport rotor', 'Sprint motor', 'Endurance']),
          inverter: opt('Inverter', ['Performance', 'Maximum current', 'Soft start', 'Rapid pulse', 'Smooth current', 'Circuit drive']),
          battery: opt('Battery', ['High discharge', 'Competition pack', 'Urban pack', 'High output', 'Pulse pack', 'Grand touring']),
        }
      : {
          induction: opt(
            'Forced induction',
            s.model === 'z32' ? ['Hybrid twins', 'Big twins', 'E-assist twins', 'Micro twins', 'Enduro twins', 'Fast-response twins'] : ['Street turbo', 'Race turbo', 'Supercharger', 'Quick spool', 'Enduro turbo', 'Twin screw']
          ),
          engine: opt('Engine', ['Sport cams', 'Forged internals', 'Street port', 'High lift', 'Light pistons', 'Race pistons']),
          intake: opt('Intake', ['Cold air', 'Velocity stacks', 'Panel filter', 'Ram air', 'Short runner', 'Race plenum']),
          exhaust: opt('Exhaust', ['Touring', 'Sport', 'Race', 'Resonated', 'Rally', 'Open pipe']),
          gearbox: opt('Transmission', ['Close ratio', 'Race sequential', 'Touring set', 'Sport shift', 'Sprint box', 'Dog box']),
        }),
    map: opt(s.ev ? 'Controller' : 'ECU', ['Sport map', 'Track map', 'Daily map', 'Response map', 'Endurance map', 'Qualifying map']),
    suspension: opt('Suspension', ['Sport springs', 'Coilovers', s.truck ? 'Trail travel' : 'Rough road', 'Touring springs', 'Fast road', 'Circuit dampers']),
    brakes: opt('Brakes', ['Sport discs', 'Carbon ceramic', 'Slotted', 'Two piece', 'Endurance', 'Race carbon']),
    tires: opt('Tyres', ['Performance', 'Track slicks', s.truck ? 'All terrain' : 'All weather', 'Grand touring', 'Sport radial', 'Semi-slicks']),
    handling: opt('Steering', ['Quick rack', 'Direct rack', 'Touring rack', 'Sport rack', 'Rally rack', 'Sprint rack']),
    diff: opt('Differential', ['Limited slip', 'Torque vectoring', 'Helical', 'Street clutch', 'Race clutch', 'Active split']),
    light: opt('Weight reduction', ['Light panels', 'Composite shell', 'Lite panels', 'Alloy panels', 'Carbon panels', 'Race shell']),
    bias: opt('Final drive', ['Short · launch', 'Long · speed', 'City · short', 'Sport · short', 'GT · long', 'Cruise · long']),
    caliper: opt('Caliper size', ['Compact 2-pot', 'Slim 4-pot', 'Sport 4-pot', 'Track 6-pot', 'Enduro 6-pot', 'GT 8-pot']),
    caliperPaint: opt('Caliper colour', ['Racing red', 'Mandarin', 'Signal yellow', 'Acid green', 'Emerald', 'Turquoise', 'Sky blue', 'Cobalt', 'Violet', 'Magenta', 'Bordeaux', 'Champagne', 'Silver', 'Graphite', 'Onyx', 'Match body', 'Custom colour']),
  };
}
export const stock = (s) => ({ paint: s.paint, ...Object.fromEntries(Object.keys(choices(s)).map((k) => [k, 0])) });
export function order(s, build, owned = []) {
  const opts = choices(s);
  const mixed = build?.caliperPaint === CUSTOM_CALIPER && Object.hasOwn(build, 'caliperHex');
  if (
    !build ||
    Array.isArray(build) ||
    typeof build !== 'object' ||
    Object.keys(build).length !== Object.keys(opts).length + 1 + Number(mixed) ||
    (mixed && (typeof build.caliperHex !== 'string' || !/^#[0-9a-f]{6}$/.test(build.caliperHex))) ||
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
