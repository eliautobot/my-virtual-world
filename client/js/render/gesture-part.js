// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { Matrix4 } from 'three';

const motion = new Matrix4();
// Use offsets in the part's rest frame so a hand follows the arc, not a straight line
// between endpoints. The pose may be requested before the visible vertex buffer is updated.
export function follow(s, part, dx, dy, dz, mode, weight = 1) {
  const [x, y, z] = part.pivot;
  part.move(motion.identity(), s);
  const a = motion.elements;
  return [
    x + dx * a[0] + dy * a[4] + dz * a[8] + a[12],
    y + dx * a[1] + dy * a[5] + dz * a[9] + a[13],
    z + dx * a[2] + dy * a[6] + dz * a[10] + a[14], mode, weight
  ];
}
