// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { vehicleEnvelopeDistance } from '../../shared/vehicle-specs.js';
// Use only accepted vehicle transforms, never a driver's cosmetic impact event or nominated target.
function contact(vehicles, actor, any) {
  if (!vehicles?.all || actor.ctx !== -1 || actor.vehicleId || actor.aircraftId || actor.boatId) return 0;
  let damage = 0;
  for (const car of vehicles.all.values()) {
    const speed = Math.abs(car.v);
    if (!any && !(speed >= 4)) continue;
    const dx = actor.x - car.x, dz = actor.z - car.z;
    if (Math.abs(dx) > 12 || Math.abs(dz) > 12 || Math.abs((actor.y ?? 0) - (car.y ?? 0)) > 1.55) continue;
    const rig = vehicles.rig(car);
    if (vehicleEnvelopeDistance(actor, car, rig) > (any ? .8 : .34)) continue;
    if (any) return 1;
    const forward = (dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw)) * Math.sign(car.v);
    if (forward > rig.halfLength - .85) damage = Math.max(damage, Math.min(100, Math.round((speed - 3) * 5)));
  }
  return damage;
}
export const vehicleDamage = (vehicles, actor) => contact(vehicles, actor, false);
export const vehicleOverlap = (vehicles, actor) => !!contact(vehicles, actor, true);
