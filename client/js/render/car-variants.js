// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { gtFleet, gtOf } from '../../../shared/gt-fleet.js';
import { serviceOf } from '../../../shared/robotaxi.js';
import { utilityModel, PICKUP_MODEL, RIDGEBACK, MONARCH, Z32_MODEL, CYBERTRUCK, sedanModel } from '../../../shared/vehicle-specs.js';
// Render variants, not new network kinds. Keep stable indices for the existing fleet.
const originalCoupes = ['apex', 'veloce'].map((n) => ({ n, L: 4.5, W: 1.82, H: 1.44, seats: 4 }));
export const sportsModels = [...originalCoupes, Z32_MODEL, ...gtFleet];
export { PICKUP_MODEL as pickupModel };
export const extraModels = [...originalCoupes, PICKUP_MODEL, RIDGEBACK, MONARCH, Z32_MODEL, CYBERTRUCK, ...gtFleet];
const utilityIndex = { suv: 2, pickup: 8, ridgeback: 9, monarch: 10, cybertruck: 12 };
export function residentModelIndex(id) {
  const k = id % 5; // Preserve the established resident fleet, including both sports cars.
  if (k === 0 && id % 10 === 5) return 8; // Alternate resident sedan and 300ZX.
  const slot = k === 2 ? utilityIndex[utilityModel(id).n] : k;
  return slot > 5 ? slot - 3 : slot;
}
export function carModelIndex({ k, id }) {
  const taxi=serviceOf({k,id});
  if (taxi) return taxi.slot;
  if (k === 2) return utilityIndex[utilityModel(id).n];
  if (k !== 0) return k;
  const gt = gtOf(id);
  if (gt) return 13 + gtFleet.indexOf(gt);
  const variant = sedanModel(id);
  return variant === 'apex' ? 6 : variant === 'veloce' ? 7 : variant === 'z32' ? 11 : 0;
}
