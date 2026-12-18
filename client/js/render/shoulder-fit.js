// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The spacing of the humerus heads, in the chest's own lateral direction.
// Use one correction per clip: a shrug, twist or reach must still animate.
import { halfValues, pivot } from '../../../shared/crowd-tuning.js';
import { len, sub } from '../../../shared/motion-math.js';
import { TRIPO_CLIPS, TRIPO_FALLBACK, T } from './charClips.js';

const gaits = ['jog', 'stride', 'sprint'];
const frameSize = 65 * 12;
export function shoulderFit(anim, fit = null) {
  const { frames, bones, data, names, clips, bindPoints } = anim;
  const byName = new Map(clips.map(c => [c.name, c])); // last wins, as in the renderer
  if (bones !== 65 || !gaits.every(n => byName.has(n)) || data.length < frames * frameSize ||
      ![[13, 'Spine2'], [15, 'LeftArm'], [17, 'LeftHand'], [42, 'RightArm'], [44, 'RightHand']]
        .every(([i, name]) => names?.[i]?.split(':').pop() === name)) return null;
  const half = halfValues();
  function arm(j) {
    const joint = i => bindPoints?.[i] || pivot(data, frames, bones, i, i - 1);
    const s = joint(j), reach = len(sub(joint(j + 2), s));
    return len(s) < 3 && reach > .18 && reach < 1.2 ? new Float32Array([...s, reach]) : null;
  }
  const left = fit?.left || arm(15), right = fit?.right || arm(42);
  if (!left || !right) return null;
  // Evaluate only three bones of the actual tuned half-float texture. No
  // per-instance work or changes to contacts, the bind pose or the bake.
  function point(i, p) {
    return half[data[i]] * p[0] + half[data[i + 1]] * p[1] + half[data[i + 2]] * p[2] + half[data[i + 3]];
  }
  function span(c) {
    if (!c || !(c.len > 0 && c.off >= 0 && c.off + c.len <= frames)) return NaN;
    let sum = 0;
    for (let f = c.off; f < c.off + c.len; f++) {
      const base = f * frameSize;
      for (let r = base; r < base + 12; r += 4) {
        const delta = point(r + 15 * 12, left) - point(r + 42 * 12, right);
        sum += half[data[r + 13 * 12]] * delta;
      }
    }
    return sum / c.len;
  }
  const reference = gaits.reduce((a, n) => a + span(byName.get(n)), 0) / gaits.length;
  if (!(reference > .12 && reference < .85)) return null;
  const widths = fit?.widths || new Float32Array(4 * Math.ceil(TRIPO_CLIPS.length / 4));
  widths.fill(0);
  // Limit extreme overhead poses, where the projected span naturally
  // shortens. The three reference tracks keep their original geometry.
  const limit = Math.min(.025, reference * .10);
  for (const [name, c] of byName) {
    if (T[name] === undefined || gaits.includes(name)) continue;
    const dx = (reference - span(c)) * .5;
    if (Number.isFinite(dx)) widths[T[name]] = Math.max(-limit, Math.min(limit, dx));
  }
  for (const name of TRIPO_CLIPS) if (!byName.has(name))
    widths[T[name]] = widths[T[TRIPO_FALLBACK[name]] ?? T.idle];
  return { left, right, widths };
}
