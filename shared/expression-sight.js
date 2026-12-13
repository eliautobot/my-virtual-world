// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { toLocal } from './geom.js';
import { segCross } from './navgrid.js';
import { faceContact } from './expressions.js';

// The simulation and the renderer must agree on what a face can convey.
// Don't infer an expression from a voice on the other side of a wall.
export function visibleFace(world, viewer, other) {
  const contact = faceContact(viewer, other);
  if (!contact || viewer.ctx < 0) return contact;
  const b = world?.buildings?.[viewer.ctx >> 6], level = world?.levels?.[b?.lv?.[viewer.ctx & 63]];
  if (!b || !level) return 0;
  const a = toLocal(b, viewer.x, viewer.z), o = toLocal(b, other.x, other.z);
  for (const w of level.walls || []) {
    if (segCross(a.x, a.z, o.x, o.z, w[0], w[1], w[2], w[3])) return 0;
  }
  if (level.units?.length) {
    const unit = p => level.units.findIndex(u => p.x >= u.x0 - .15 && p.x <= u.x1 + .15 && p.z >= u.z0 - .15 && p.z <= u.z1 + .15);
    if (unit(a) !== unit(o)) return 0;
  }
  return contact;
}
