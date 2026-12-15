// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { gtFleet } from './gt-fleet.js';
// Service vehicles stay on the existing taxi wire kind. Reserve a short ID
// range separate from sequential traffic; never persist a service ID or rider.
export const SERVICE_BASE = 0x70000000, SERVICE_END = SERVICE_BASE + 0x1000000;
export const SERVICES = Object.freeze([
  { n:'cybercab', name:'Cybercab', seats:2, L:4.445, W:1.754, H:1.408, wheelRadius:.365, speed:14 },
  { n:'robovan', name:'Robovan', seats:6, L:7.46, W:2.495, H:2.46, wheelRadius:.334, speed:11.5 },
].map((model,i)=>Object.freeze({ ...model, slot:13+gtFleet.length+i, k:4, type:'taxi', kind:model.n, exitType:i?'bus':'taxi',
  halfLength:model.L/2, halfWidth:model.W/2, height:model.H-.18 })));

export function serviceOf(c) {
  return c?.k===4 && c.id>=SERVICE_BASE && c.id<SERVICE_END ? SERVICES[c.id&1] : null;
}

// Deterministic per journey, not a permanent assignment to one vehicle.
// A resident and an agent with the same travel plan have the same options.
export function rideChoice(i, destination, departure) {
  if (!Number.isInteger(i)) return null;
  const mix = i*13 + Math.floor((destination.x||0)/9) + Math.floor((destination.z||0)/17) + Math.floor(departure/600);
  const choice = ((mix%12)+12)%12;
  return choice<3 ? SERVICES[choice===2?1:0] : null;
}
