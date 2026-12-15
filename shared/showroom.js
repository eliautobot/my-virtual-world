// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { gtModel } from './gt-fleet.js';
import { collection, isWorkshop } from './workshop.js';
// Coordinates are building-local for the sales floor, module-local for the forecourt.
export const doorCount = (model) => (Object.hasOwn(gtModel, model) || ['z32', 'apex', 'veloce'].includes(model) ? 2 : 4);
export const SALON_H = 7.8;
export const ROTUNDA = { x: 0, z: -1.45, y: 0.205 },
  COUNTER = { x: 0, z: 4.15 };
export const exhibits = [
  { x: -9.7, z: 4.2, yaw: 0.52, model: 'z32' },
  { x: 9.7, z: 4.2, yaw: -0.52, model: 'cybertruck' },
  { x: -9.7, z: -4.5, yaw: 1.09, model: 'veloce' },
  { x: 9.7, z: -4.5, yaw: -1.09, model: 'monarch' },
];
// The door is at (9, -14); retain the full crossing between bays 01 and 02.
// Older user-built dealers retain their original side apron.
export const pickupS = 14.35;
export const pickupHalf = 2.9;   // accommodates the longest pickup; leaves the aisle and sidewalk clear
export const handover = [-7.4, -19.6, -26.5];
export const signS = 11.1;
export const signOffset = 2.46;
export function handOverSites(kind, salon) {
  if (isWorkshop(kind)) return collection;
  if (kind === 'dealership' && salon) return handover.map((f) => ({ s: pickupS, f }));
  return [10, 17, 24, 31].map((f) => ({ s: 4, f }));
}
// Keep the near row clear at the three front pickups and the side lot's
// access lane. Bounds coincide with the customer parking lines.
export const lotGaps = [
  [-33.4, 0.4],
  [13.4, 23.8],
];
export const lotExit = 17.4;
// Face each other across the same drive aisle. Keep the through gap more
// than ten metres wide; no new pavement or saved building changes.
export const dealerStock = [
  ...['suv', 'nsx', 'apex', 'gtr', 'cybertruck', 'z32', 'f40', 'ridgeback', 'gt3', 'compact'].map((model, i) => ({
    model,
    s: -11.5,
    f: 6.15 + 3.14 * i,
    angle: 0,
  })),
  ...['sedan', 'p930', 'monarch', 'veloce', 'f8', 'pickup', 'rx7', 'taxi'].map((model, i) => ({
    model,
    s: 4.65,
    f: i < 3 ? 6.15 + 3.07 * i : 22.66 + 2.91 * (i - 3),
    angle: Math.PI,
  })),
];
export const borders = [
  { s: -16.58, f: 19.95, ds: 0.68, df: 16.39 },
  { s: -3.49, f: 36.42, ds: 6.02, df: 0.47 },
  { s: -3.49, f: 3.58, ds: 6.02, df: 0.47 },
];
// A removed, replaced or unbound module must not act as a sales terminal.
export function openDealer(world, lot) {
  if (lot?.kind !== 'dealership' || !Number.isSafeInteger(lot.terminal) || lot.terminal < 0) return false;
  const b = world.buildings?.[lot.terminal];
  return !!(lot.id != null && b?.salon && !b.gone && b.module === lot.id && b.motor === lot.kind);
}
export function fitSalon(b) {
  Object.assign(b, { salon: 1, shell: 'custom', hallH: SALON_H, top: SALON_H + 3.7, roofKind: 'none' });
}
