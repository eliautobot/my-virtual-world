// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The newest leaf is a folded spear; older leaves open out and eventually hang
// under the crown. Parameterise by arc length so shortening a leaf or dropping
// intermediate stations doesn't move either end of its rib.
import { Vector3 } from 'three';

export function frondArc(base, azimuth, length, pitch, sweep, hook, twist) {
  const radial = new Vector3(Math.cos(azimuth), 0, Math.sin(azimuth));
  const side = new Vector3(-radial.z, 0, radial.x);
  const radius = length / sweep;
  return t => {
    const a = pitch - sweep * t;
    const p = base.clone().addScaledVector(radial, radius * (Math.sin(pitch) - Math.sin(a)));
    p.y += radius * (Math.cos(a) - Math.cos(pitch));
    p.addScaledVector(side, hook * t * t);
    const along = radial.clone().multiplyScalar(Math.cos(a));
    along.y = Math.sin(a);
    along.addScaledVector(side, 2 * hook * t / length).normalize();
    const up = side.clone().cross(along).normalize().applyAxisAngle(along, twist * t);
    const across = along.clone().cross(up);
    return { p, along, up, across };
  };
}

// A narrow heel and tip, with the longest leaflets a little before the midpoint.
export function frondWidth(t) {
  return 0.045 + Math.pow(Math.max(0, Math.sin(Math.PI * t)), 0.75) * (1.19 - 0.49 * t);
}
