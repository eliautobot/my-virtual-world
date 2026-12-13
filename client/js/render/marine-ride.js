// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Visual only. Keep route positions and timetables identical. Nearby boats
// sample the same sea/lake field as the moored craft; reduce to a gentle
// background motion before the hull is too small to resolve.
import * as T from 'three';
import { heights } from './sea-probe.js';
import { hullAt } from './water-marks.js';
import { WATERLINES } from './vessels.js';
const pos = new T.Vector3(),
  q = new T.Quaternion(),
  angles = new T.Euler(0, 0, 0, 'YXZ'),
  scale = new T.Vector3(1, 1, 1),
  m = new T.Matrix4();
export function drawVessel(batch, type, key, x, z, level, yaw, cam, time, heel = 0) {
  const F = WATERLINES[type],
    dist = Math.hypot(x - cam.x, z - cam.z);
  const blend = 1 - T.MathUtils.smoothstep(dist, F.L * 11, F.L * 19);
  let y = level - 0.035,
    pitch = 0.014 * Math.sin(time * 0.7),
    roll = 0.018 * Math.cos(time * 0.79);
  if (blend > 0) {
    const sn = Math.sin(yaw),
      cs = Math.cos(yaw);
    const pt = (u, v) => ({ x: x + u * cs + v * sn, z: z - u * sn + v * cs });
    const [bow, a, b] = heights(
      key,
      [pt(0, F.L * 0.36), pt(F.B * 0.37, -F.L * 0.36), pt(-F.B * 0.37, -F.L * 0.36)],
      level,
      type === 'dinghy'
    );
    const aft = (a + b) * 0.5;
    y += ((bow + aft) * 0.5 - level) * blend;
    pitch += (T.MathUtils.clamp(Math.atan2(aft - bow, F.L * 0.72), -0.22, 0.22) - pitch) * blend;
    roll += (T.MathUtils.clamp(Math.atan2(a - b, F.B * 0.74), -0.23, 0.23) - roll) * blend;
  }
  q.setFromEuler(angles.set(pitch, yaw, roll + heel));
  batch.place(m.compose(pos.set(x, y + 0.067 * Math.sin(time) * (1 - blend), z), q, scale), cam);
  if (blend > 0) hullAt(key, F, { m });
}
