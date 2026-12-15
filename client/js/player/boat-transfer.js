// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A visual handoff only. Physics switches exactly once, on the server's answer;
// neither a slow frame nor swimming during the splash can move the boat.
const mix = (a, b, t) => a + (b - a) * t;
const ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export function transferPoint(from, to, t, climb) {
  const u = ease(climb ? (t - 0.12) / 0.88 : t / 0.82);
  const lift = climb ? ease(t / 0.64) : ease((t - 0.32) / 0.5);
  // Vault over the rail, briefly dipping below the surface. Coming back up,
  // pull vertically first and step down onto the deck after clearing the side.
  const arc = climb ? 0.85 * Math.sin(Math.PI * t) :
    0.93 * Math.sin(Math.PI * ease(t / 0.77)) - 0.48 * Math.sin(Math.PI * ease((t - 0.68) / 0.32));
  return { x: mix(from.x, to.x, u), z: mix(from.z, to.z, u), y: mix(from.y, to.y, lift) + arc };
}

export function boatBearing(player, boat, cameraYaw) {
  const dx = boat.x - player.x, dz = boat.z - player.z;
  const north = Math.PI - Math.atan2(dx, dz);
  const degrees = Math.round(north * 180 / Math.PI) % 360;
  return { distance: Math.hypot(dx, dz), degrees, arrow: north + cameraYaw,
    direction: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(degrees / 45) % 8] };
}
