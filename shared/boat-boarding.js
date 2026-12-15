// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The page offers the same reach the harbour verifies. Both ends of a long boat are
// reachable, without letting someone climb on from that far out along its beam.
import { BOATS } from './boat-model.js';

export const BOARD_SPEED = 1.5; // m/s: the same limit as stepping ashore

export function hullDistance(type, pose, point) {
  const S = BOATS[type], dx = point.x - pose.x, dz = point.z - pose.z;
  const c = Math.cos(pose.h), s = Math.sin(pose.h);
  return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - S.B / 2),
    Math.max(0, Math.abs(dx * s + dz * c) - S.L / 2));
}

export function canClimb(type, pose, point, level) {
  return point.ctx === -1 && Math.abs(pose.v) <= BOARD_SPEED &&
    point.y >= level - 2.15 && point.y <= level + 2.5 && hullDistance(type, pose, point) <= 2.4;
}
