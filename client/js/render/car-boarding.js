// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Render transitions only: occupancy and walkable exit points remain authoritative.
// +X driver side, +Z forward. The path outside the car skirts the bumper when
// the player approaches from the other side instead of interpolating through it.
const clamp = (t) => Math.max(0, Math.min(1, t));
const smooth = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t));
const lerp = (a, b, k) => a + (b - a) * k;
export const ACCESS_SECONDS = 2.36;
// Two rows can use the same coupe door in one frame. Never close it
// on someone who is still boarding, regardless of the iteration order.
export function requestDoor(doors, seat, index, amount) {
  const hinge = seat.doorIndex ?? (seat.coupe ? index % 2 : index);
  doors[hinge] = Math.max(doors[hinge], amount);
}
export function accessPath(seat, point, halfLength, hinges) {
  const side = seat.side,
    z = seat.coupe && seat.row ? -0.578 : seat.back + 0.14,
    x = side * Math.max(Math.abs(seat.x) + seat.wallIn + 0.54, (seat.carHalfWidth ?? 0) + 0.34);
  const here = { x, y: 0, z: z - .035 };
  const hinge = seat.row && !seat.coupe ? hinges?.z ?? seat.back + .70 : hinges?.y ?? .85;
  const edge = hinges?.x ?? Math.abs(x) - .38;
  const path = [point];
  const flank = seat.carHalfWidth ?? 0.95;
  if (point.x * side < flank) {
    const end = Math.sign(point.z || 1) * (halfLength + 0.45);
    if (point.x * side < -flank && Math.abs(point.z) < halfLength + 0.3) path.push({ x: -x, y: 0, z: end });
    path.push({ x, y: 0, z: end });
  }
  path.push(here);
  let length = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i];
    length += Math.hypot(a.x - b.x, a.z - b.z);
    b.d = length;
  }
  // Leave the full door manoeuvre in the resident plan's five-second wait.
  const approach = length < .32 ? 0 : Math.min(2.58, length / 2.45);
  return { path, length, hinges, edge, hinge, approach, duration: ACCESS_SECONDS + approach };
}

// Reverse the boarding pose only as far as the sill. Once on the ground,
// use a separate path: a half-metre retreat doesn't need a 180° walking turn.
const turnTo = (a, b) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a));
export function exitPath(route, seat, yaw = 0) {
  const { path, length } = route;
  const facing = -seat.side * 1.43;
  const short = path.length === 2 && length <= .85;
  const approach = short ? .55 + length * .36 : Math.min(2.62, .62 + length / 2.35);
  const turns = [];
  let angle = facing;
  if (!short) for (let j = path.length - 1; j > 0; j--) {
    const a = path[j], b = path[j - 1];
    if (a.d - (b.d || 0) < 1e-6) continue;
    const next = turnTo(angle, Math.atan2(b.x - a.x, b.z - a.z));
    const at = length - a.d;
    turns.push({ at, delta: next - angle, half: Math.min(.66, at, length - at),
      dx: Math.sin(next) - Math.sin(angle), dz: Math.cos(next) - Math.cos(angle) });
    angle = next;
  }
  const end = turnTo(angle, yaw);
  return { ...route, approach, duration: ACCESS_SECONDS + approach,
    release: { short, facing, turns, end, last: end - angle } };
}

function walkOut(route, elapsed) {
  const { length, path, approach, release } = route;
  const { short, facing, turns, end, last } = release;
  const u = clamp(1 - elapsed / approach);
  // Accelerate from rest at the door and decelerate at the authoritative
  // stop. Use travelled distance for gait, time for the two facing changes.
  const ramp = Math.min(.32, .3 / approach);
  const ease = x => x < ramp ? x * x / (2 * ramp) : x - ramp * .5;
  const progress = short ? smooth(u / .76) : (u < .5 ? ease(u) / (1 - ramp) : 1 - ease(1 - u) / (1 - ramp));
  const d = length * (1 - progress);
  let i = 1;
  while (i < path.length - 1 && d > path[i].d) i++;
  const a = path[i - 1], b = path[i], start = a.d || 0;
  const f = b.d > start ? clamp((d - start) / (b.d - start)) : 1 - progress;
  let x = lerp(a.x, b.x, f), z = lerp(a.z, b.z, f), yaw = facing;
  if (short) yaw = lerp(facing, end, smooth(u / .95));
  else {
    const seconds = u * approach;
    for (const t of turns) {
      const k = t.at < 1e-6 ? seconds / .54 : .5 + (length - d - t.at) / (2 * t.half);
      yaw += t.delta * smooth(k);
      // Round the corner without cutting into the bumper's clearance.
      const radius = Math.min(.3, t.half);
      const offset = radius - Math.abs(length - d - t.at);
      if (offset > 0) {
        const curve = offset * offset / (4 * radius);
        x += curve * t.dx;
        z += curve * t.dz;
      }
    }
    yaw += last * smooth(1 - elapsed / .53);
  }
  return {
    x, y: lerp(a.y, b.y, f), z, yaw, sit: 0, open: 0, jog: !short && length / (approach * (1 - ramp)) > 2.5,
    walk: length - d, stride: smooth(u * approach / .29),
    step: short ? clamp(u / .76) : null, facing, end, at: path.at(-1), goal: path[0],
    follow: smooth(u), finish: smooth(1 - elapsed / (short ? approach * .24 : .33)),
  };
}

export function accessPose(route, elapsed, seat, fit) {
  const { path, length, approach, edge, hinge } = route, side = seat.side;
  const t = clamp((elapsed - approach) / ACCESS_SECONDS);
  if (route.release && elapsed < approach) return walkOut(route, elapsed);
  const facing = -side * 1.43;
  if (elapsed < approach && approach > 0) {
    const d = length * clamp(elapsed / approach);
    let i = 1;
    while (i < path.length - 1 && d > path[i].d) i++;
    const a = path[i - 1], b = path[i];
    const f = clamp((d - (a.d || 0)) / Math.max(.001, b.d - (a.d || 0)));
    const heading = Math.atan2(b.x - a.x, b.z - a.z);
    const stride = smooth((length - d) / .39);
    const yaw = facing + stride * Math.atan2(Math.sin(heading - facing), Math.cos(heading - facing));
    return { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), z: lerp(a.z, b.z, f),
      yaw, sit: 0, open: 0, walk: d, stride };
  }
  // Move OUT of the swing before turning. The lead foot enters first, then
  // the pelvis clears the pillar, then the trailing foot clears the sill.
  const at = path.at(-1), start = approach ? at : path[0], align = smooth(t / .13);
  const pull = smooth((t - .085) / .18), pivot = smooth((t - .25) / .22);
  const slide = smooth((t - .39) / .286), sit = smooth((t - .255) / .17);
  const bend = smooth((t - .32) / .232), tuck = smooth((t - .292) / .15) * (1 - smooth((t - .556) / .18));
  const open = smooth((t - .13) / .218) * (1 - smooth((t - .747) / .216));
  // Leave weight on the outside hip until the door is within reach.
  const lean = smooth((t - .525) / .147) * (1 - smooth((t - .764) / .151));
  const outsideX = lerp(start.x, at.x, align) + side * .206 * pull * (1 - pivot * .87);
  const outsideZ = lerp(start.z, at.z, align) - (seat.coupe ? .52 : .405) * pull * (1 - pivot);
  const through = seat.coupe ? -.406 : seat.back + .19;
  const doorway = lerp(outsideZ, through, pivot);
  // On a 2+2 enter by the shared front door, THEN move back to the rear row.
  const back = seat.coupe && seat.row ? smooth((t - .554) / .193) : slide;
  return {
    t, open, sit, bend, tuck, lean, edge, hinge, at, walk: null,
    x: lerp(outsideX, fit.x, slide) + side * .092 * lean,
    // Step up onto a truck's high sill; drop into a sports seat.
    y: lerp(start.y, 0, align) + fit.y * bend + (Math.max(0, seat.floor - .25) * .57 - .055) * tuck,
    z: lerp(doorway, fit.z, back),
    yaw: facing * (1 - pivot) + side * .71 * pivot * (1 - smooth((t - .477) / .268)),
  };
}
