// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Native car collection. Metres, +Z nose, +X driver's side.
import { buildCourier } from './courier.js';
import { buildSummit } from './summit.js';
import { buildOverland } from './overland.js';
import { buildAtlas } from './atlas.js';
import { buildMeridian } from './meridian.js';
import { buildCybertruck } from './cybertruck.js';
import { gtModel } from '../../../shared/gt-fleet.js';
import { buildGT } from './gt.js';
import { buildZ32 } from './z32.js';
import { buildApex } from './apex.js';
import { buildVeloce } from './veloce.js';
import { buildTransit } from './transit.js';
import { buildCityCar } from './city-car.js';

export function buildCar({ n: kind }) {
  if (kind === 'compact' || kind === 'taxi') return buildCityCar(kind);
  if (kind === 'bus') return buildTransit();
  if (kind === 'van') return buildCourier();
  if (kind === 'cybertruck') return buildCybertruck();
  if (kind === 'pickup') return buildSummit();
  if (kind === 'monarch' || kind === 'ridgeback') return buildOverland(kind);
  if (kind === 'suv') return buildAtlas();
  if (kind === 'sedan') return buildMeridian();
  if (kind === 'veloce') return buildVeloce();
  if (kind === 'z32') return buildZ32();
  if (kind === 'apex') return buildApex();
  if (Object.hasOwn(gtModel, kind)) return buildGT(gtModel[kind]);
  throw new Error('Unknown car model: ' + kind);
}
