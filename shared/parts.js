// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One price book for the physical counters, the drive-in, agents and saved titles.
import { partPrice } from './garage-prices.js';
import { choices, stock, order, raceWheels } from './garage.js';
import { changes } from './garage-tuning.js';
export const partsHeight = 5.55;
export function fitPartsStore(b) {
  Object.assign(b, { partsHall: 1, shell: 'custom', hallH: partsHeight, top: partsHeight + 3.7, roofKind: 'none' });
}
export const counter = { id: 'counter', x: 0, z: 5.04, hw: 2.64, hd: 0.77 };
export const departments = [
  // The display model is a stock sample. Its data panel always resolves for the customer's car.
  ['boost', 'Boost', 0, -1.55, 'turbo', 'induction', 'motor', 'inverter', 'battery'],
  ['power', 'Engine', -8, -5.18, 'engine', 'engine', 'intake', 'map', 'light'],
  ['exhaust', 'Exhaust', -8, 0.28, 'exhaust', 'exhaust'],
  ['drive', 'Transmission', -8, 5.88, 'gearbox', 'gearbox', 'diff', 'bias'],
  ['stop', 'Brakes', 8, -5.18, 'brakes', 'brakes', 'caliper', 'caliperPaint'],
  ['ride', 'Suspension', 8, 0.28, 'suspension', 'suspension', 'handling'],
  ['wheels', 'Wheels', 8, 5.88, 'rim', 'rim', 'alloy', 'tires'],
  ['aero', 'Bodywork', -13.86, 0.12, 'wing', 'nose', 'sill', 'tail', 'hood', 'wing', 'trim'],
  ['paint', 'Paint & light', 13.86, 0.12, 'paint', 'paint', 'finish', 'glow'],
].map(([id, name, x, z, sample, ...keys], i) => ({
  id,
  name,
  x,
  z,
  sample,
  keys,
  no: String(i + 1).padStart(2, '0'),
  yaw: i === 7 ? Math.PI / 2 : i === 8 ? -Math.PI / 2 : 0,
  hw: i === 0 ? 2.45 : i >= 7 ? 0.96 : 1.94,
  hd: i === 0 ? 1.55 : i >= 7 ? 2.25 : 1.03,
}));
export const stations = [counter, ...departments];
export function nearCounter(x, z) {
  let best,
    dist = 2.15;
  for (const a of stations) {
    const d = Math.hypot(Math.max(0, Math.abs(x - a.x) - a.hw), Math.max(0, Math.abs(z - a.z) - a.hd));
    if (d < dist) {
      best = a;
      dist = d;
    }
  }
  return best && { station: best, d: dist };
}
export function openStore(world, b) {
  if (!Number.isSafeInteger(b) || b < 0) return false;
  const hall = world.buildings?.[b];
  return !!(
    hall?.partsHall &&
    !hall.gone &&
    hall.motor === 'bodyshop' &&
    world.worldModules?.some((m) => m.terminal === b && m.kind === 'bodyshop' && m.id === hall.module)
  );
}
const info = {
  twins:
    'A matched pair of exhaust-driven turbos, one for each bank. Boost builds with throttle load and releases with a whistle when you lift.',
  turbo:
    'Exhaust gas spins the turbine. Boost builds under load, adding drive force with a short delay and a lift-off whistle.',
  supercharger:
    'A belt drives the compressor directly. Boost responds to the throttle immediately, with a distinct rising whine.',
  motor:
    'Changes the electric motor winding for more drive torque. Keeps the truck’s single-speed electric drivetrain.',
  inverter: 'Raises the motor controller’s output to increase electric drive force under acceleration.',
  battery: 'Upgrades pack output to support more motor power. This is a performance upgrade, not a range estimate.',
  engine: 'Upgrades internal combustion components to increase output under acceleration.',
  intake: 'Improves airflow into the engine. Adds induction sound and a small increase in drive force.',
  exhaust:
    'Changes exhaust flow and the sound of the engine. Touring and Resonated emphasise bass. Rally has more bite; Open pipe has the brightest top end.',
  gearbox: 'Closer ratios keep the engine under load. Improves acceleration and changes the shift cadence.',
  map: 'Adjusts the engine’s power map to deliver more force and a higher speed limit.',
  controller: 'Tunes the EV controller for a stronger motor response without adding combustion components.',
  suspension: 'Changes the spring rate. Firmer settings reduce body motion; the trail set is for uneven ground.',
  caliper: 'Changes the cast housing and pad area on all four hubs. Larger kits add braking force; tyres still limit grip.',
  caliperPaint: 'High-temperature enamel for the fixed brake castings. The custom finish unlocks a colour mixer in the Body Shop.',
  brakes:
    'Increases braking force while the pedal is pressed. Tyre grip and surface conditions still affect stopping distance.',
  handling: 'Changes steering response and the rate at which the front wheels turn.',
  tires: 'Changes available tyre grip. Slicks favor smooth pavement; all-terrain tyres are for mixed surfaces.',
  diff: 'Improves traction under load, adding lateral grip when cornering.',
  light: 'Lighter panels reduce simulated mass and improve acceleration and braking.',
  bias: 'Changes the final drive. Short gearing trades top speed for launch force; long gearing does the reverse.',
  rim: 'Replaces the wheel centers while retaining the original tyre envelope and hub position.',
  alloy: 'Finishes the faces of aftermarket rims. Fit a wheel design to use this finish.',
  glow: 'Places colored LEDs underneath the chassis and casts a matching pool of light on the ground.',
  paint: 'Unlocks the paint booth for this model. You can change color again without buying paint twice.',
  finish: 'Alters the paint’s highlight and gloss. The base color stays the same.',
  trim: 'Changes the finish of fitted body accessories. Requires a body part on the car.',
  nose: 'Fitted to this model’s front bumper. A visual change that preserves the collision envelope.',
  sill: 'Changes the lower side profile. Each side is fitted to the rocker panels of this model.',
  tail: 'Fits below the rear bumper. Changes the shape of the rear apron without altering handling.',
  hood: 'Changes the shape or finish of the bonnet while retaining the original body width.',
  wing: 'Fits the rear deck or pickup bed. This is a visual accessory; it does not change downforce.',
};
const catalogs = new Map();
export function partList(spec) {
  if (catalogs.has(spec)) return catalogs.get(spec);
  const opts = choices(spec),
    rows = [];
  for (const section of departments)
    for (const key of section.keys) {
      const opt = opts[key];
      if (key === 'paint') {
        rows.push({
          id: 'paint',
          key,
          n: 1,
          label: 'Paint booth',
          family: 'Color',
          section: section.id,
          asset: 'paint',
          description: info.paint,
          price: partPrice(spec, 'paint'),
        });
        continue;
      }
      if (!opt) continue;
      for (const [i, label] of opt.items.entries()) {
        const n = i + 1,
          id = key + ':' + n;
        const asset =
          key === 'induction'
            ? spec.model === 'z32'
              ? 'twins'
              : n === 3 || n === 6
                ? 'supercharger'
                : 'turbo'
            : key === 'map' && spec.ev
              ? 'controller'
              : key;
        rows.push({
          id,
          key,
          n,
          label,
          family: opt.label,
          section: section.id,
          asset,
          description: key === 'rim' && raceWheels[label]
            ? raceWheels[label].type + ' · ' + raceWheels[label].detail + ' Cosmetic only; keeps the stock tyre size.'
            : key === 'engine' && n === 1
              ? 'Reprofiles the cam lobes to change how the valves open. Increases drive force at speed.'
              : key === 'intake' && n === 2
                ? 'Flared intake runners smooth the air entering the throttle bodies. They improve drive force and change the intake sound.'
                : info[asset],
          price: partPrice(spec, key, n),
        });
      }
    }
  catalogs.set(spec, rows);
  return rows;
}
// Buying stores an unlock on the model, never a second body or an
// unrestricted build. Installing changes only the selected slot.
export function partState(spec, title, row, paint = '#ff652c') {
  const b = title?.build || stock(spec),
    owned = title?.owned || [];
  const fitted = row.key === 'paint' ? b.paint === paint : b[row.key] === row.n;
  const have = owned.includes(row.id);
  const next = { ...b, [row.key]: row.key === 'paint' ? paint : row.n };
  if (row.key === 'caliperPaint') delete next.caliperHex;
  const price = have ? 0 : row.price;
  const quote = order(spec, next, owned);
  const canFit = !!quote && quote.total === price;
  const before = changes(b),
    after = changes(next);
  const stats = [];
  for (const [key, label] of [
    ['force', 'Drive force'],
    ['speed', 'Speed limit'],
    ['grip', 'Grip'],
    ['spring', 'Spring rate'],
    ['weight', 'Mass'],
    ['rack', 'Steering rate'],
    ['brake', 'Braking'],
  ]) {
    const d = after[key] - before[key];
    if (Math.abs(d) > 0.0001)
      stats.push(
        label +
          ' ' +
          (d > 0 ? '+' : '') +
          (key === 'brake'
            ? d.toFixed(1) + ' m/s²'
            : key === 'grip'
              ? Number((d * 100).toFixed(1)) + ' pts'
              : Number(((d * 100) / before[key]).toFixed(1)) + '%')
      );
  }
  return { price, have, fitted, canFit, next, stats };
}
export function quotePart(spec, title, request) {
  const { part, install, paint } = request;
  if (!title || typeof install !== 'boolean' || typeof part !== 'string') return null;
  const row = partList(spec).find((r) => r.id === part);
  if (!row || (part === 'paint' && (typeof paint !== 'string' || !/^#[0-9a-f]{6}$/.test(paint)))) return null;
  const q = partState(spec, title, row, paint);
  if (install ? !q.canFit || q.fitted : q.have) return null;
  return {
    label: row.label,
    build: install ? q.next : title.build,
    total: q.price,
    owned: q.have ? title.owned : [...title.owned, row.id],
  };
}
