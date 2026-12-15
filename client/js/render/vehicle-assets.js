// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The complete fleet uses the native +Z-forward, metre-scale builder.
import { studio } from './mvw-studio.js';
import { gtFleet } from '../../../shared/gt-fleet.js';
import { buildCar } from './car-models.js';

export const VEHICLE_MODEL_MAP = Object.freeze({ ...Object.fromEntries(gtFleet.map(m => [m.n, 'sedan'])), apex: 'sedan', z32: 'sedan', veloce: 'sedan', sedan: 'sedan', compact: 'car', suv: 'suv', pickup: 'suv', ridgeback: 'suv', monarch: 'suv', cybertruck: 'suv', van: 'van', taxi: 'taxi', bus: 'bus' });
export const VEHICLE_ASSET_BUDGET = Object.freeze({ materials: 4, triangles: 30000 });
const cache = new Map();

export function createVehicleAsset(kind) {
  const key = `${kind.n}/${kind.L}/${kind.W}/${kind.H}`;
  if (cache.has(key)) return cache.get(key);
  if (!Object.hasOwn(VEHICLE_MODEL_MAP, kind.n)) throw new Error('No imported or native model for ' + kind.n);
  const asset = studio(buildCar(kind), kind.n);
  if (asset.parts.length + 1 > VEHICLE_ASSET_BUDGET.materials || asset.triangles > VEHICLE_ASSET_BUDGET.triangles)
    throw new Error('Vehicle exceeds render budget: ' + kind.n);
  cache.set(key, asset);
  return asset;
}

// Whole-cache teardown only after all traffic instances have gone; never for one deleted car.
export function disposeVehicleAssetCache() {
  for (const asset of cache.values()) {
    for (const p of asset.parts) { p.geometry.dispose(); p.material.dispose(); }
    asset.precision?.dispose();
    asset.wheel.geometry.dispose(); asset.wheel.material.dispose(); asset.beam?.dispose(); asset.far?.dispose();
  }
  cache.clear();
}
