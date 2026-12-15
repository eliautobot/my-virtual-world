// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Capture the native unmodified rig and its material, lighting and hinge masks for Blender.
// No network, DOM, saved world or player data.
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
// Mark old upholstery and supports in the export process only, without changing the
// road assets or inferring a seat from its colour. The same code still measures the
// reference points. Original materials and transforms are applied by their owners.
const seats = new Map(
  Object.entries({
    'city-cabin.js': 'chair',
    'meridian-cabin.js': 'upholstery',
    'atlas-cabin.js': 'utilitySeats',
    'apex-cabin.js': 'seats',
    'veloce.js': 'buckets',
    'transit-cabin.js': 'seating',
  }),
);
const tagged = new Set();
const hook = registerHooks({
  load(url, context, next) {
    const mod = next(url, context);
    const file = url.split('/').pop(),
      name = seats.get(file);
    if (!name || !url.includes('/client/js/render/')) return mod;
    const src = String(mod.source),
      token = 'function ' + name + '(';
    if (!src.includes(token)) throw Error('Reference changed: ' + file);
    tagged.add(file);
    return {
      ...mod,
      source: src.replace(
        token,
        `function ${name}(m,...args){
  const old=m.pen.bucket; m.pen.bucket='details';
  const j=m.stream().j,at=j.length; m.pen.bucket=old;
  const value=studioSeat(m,...args);
  j.fill(99,at);
  return value;
 }
 function studioSeat(`,
      ),
    };
  },
});
const { buildCar } = await import('../../client/js/render/car-models.js');
const { buildCityCar } = await import('../../client/js/render/city-car.js');
const { buildApex } = await import('../../client/js/render/apex.js');
hook.deregister();
if (tagged.size !== seats.size) throw Error('Missing seat reference');
import { carSpec } from '../../shared/garage.js';
const dir = process.argv[2];
fs.mkdirSync(dir, { recursive: true });
function mesh(g) {
  const out = { tri: [...g.index.array] };
  for (const [key, a] of Object.entries(g.attributes)) {
    const data = [];
    for (let i = 0; i < a.count; i++)
      for (let j = 0; j < a.itemSize; j++) data.push(Math.round(a.getComponent(i, j) * 1e6) / 1e6);
    out[key] = data;
  }
  return out;
}
for (const name of 'compact sedan taxi apex veloce suv pickup ridgeback monarch van bus regent aero'.split(' ')) {
  const n = { regent: 'taxi', aero: 'apex' }[name] || name;
  const a = name === 'regent' ? buildCityCar(n, true) : name === 'aero' ? buildApex(true) : buildCar({ n });
  const spec = carSpec(n);
  const data = {
    n,
    variant: name,
    label: spec?.name ?? a.cockpit.name,
    paint: spec?.paint ?? '#e4e9ed',
    radius: a.wheel.radius,
    half: a.wheel.geometry.boundingBox.max.x,
    seats: a.seats,
    lamps: a.lamps,
    cabin: a.cockpit,
    wheels: a.wheels,
    hinge: a.motion?.hinges,
    parts: [...a.parts.map((p) => mesh(p.geometry)), mesh(a.wheel.geometry)],
  };
  if (!data.parts[1].aJoint.includes(99)) throw Error('No seat reference: ' + name);
  fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(data));
}
