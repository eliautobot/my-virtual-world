// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as T from 'three';
import { groomMesh } from '../builder/groom-shade.js';

// The modular library stores a pick number, not the creator's style index.
// Use its own pigment, height, and joints so per-instance dyes and poses
// follow exactly the same path as every other crowd part.
function toCrowd(raw, man, style) {
  const n = raw.tone.length;
  const scaled = raw.position.map(v => v * man.scale);
  const g = groomMesh({ ...raw, position: scaled }, man.scale);
  const col = new Uint8Array(n * 4), mask = new Uint8Array(n * 4);
  const weights = new Uint8Array(n * 4), limb = raw.aux || new Float32Array(n * 2);
  const [r, green, b] = man.tints.hair, dye = new T.Color();
  for (let i = 0; i < n; ++i) {
    const j = i * 4, x = raw.tone[i];
    const w1 = Math.round(raw.weights[j + 1] * 255), w2 = Math.round(raw.weights[j + 2] * 255);
    weights[j] = 255 - w1 - w2;
    weights[j + 1] = w1;
    weights[j + 2] = w2;
    mask[j] = 2; // hair
    if (!raw.aux) limb[i * 2 + 1] = 1;
    dye.setRGB(r * x, green * x * .99, b * x * .971).convertLinearToSRGB();
    col[j] = Math.min(255, Math.round(255 * dye.r));
    col[j + 1] = Math.min(255, Math.round(255 * dye.g));
    col[j + 2] = Math.min(255, Math.round(255 * dye.b));
    col[j + 3] = Math.round(.81 * 63) << 2; // untextured, matte
  }
  g.setAttribute('aJ', new T.BufferAttribute(Uint8Array.from(raw.joints), 4));
  g.setAttribute('aW', new T.BufferAttribute(weights, 4, true));
  g.setAttribute('aCol', new T.BufferAttribute(col, 4, true));
  g.setAttribute('aMask', new T.BufferAttribute(mask, 4, true));
  if (!raw.aux) g.setAttribute('aLimb', new T.BufferAttribute(limb, 2));
  g.setAttribute('aInfo', new T.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aCov', new T.BufferAttribute(new Float32Array(n * 2), 2));
  if (!raw.flow) g.setAttribute('aDeep', new T.BufferAttribute(new Float32Array(n * 3), 3));
  g.userData.groom = style;
  return g;
}

export async function crowdGroom(kind, man, viaWorker) {
  const [base, part, number, detail] = kind.split('|');
  const female = base === 'crowd_f';
  const style = man.made?.picks?.hair?.[number];
  if (!man.crowd || base !== man.kind || (!female && base !== 'crowd_m') || part !== 'hair' ||
      !Number.isInteger(style) || style < 0 || style > 34 || style === 24 ||
      man.bones !== 65 || man.names?.[39]?.split(':').pop() !== 'Head' ||
      man.names?.[38]?.split(':').pop() !== 'Neck' || man.names?.[13]?.split(':').pop() !== 'Spine2' ||
      man.keys?.[1] !== 'hair' || man.tints?.hair?.length !== 3 ||
      !Number.isFinite(man.scale) || man.scale <= 0) return null;
  const levels = detail === 'c' ? [3] : [2, 1, 0];
  let result;
  try {
    result = await viaWorker?.({ op: 'groom', levels, style, female });
  } catch { /* no module worker available */ }
  if (!result) {
    const { hairShape } = await import('../builder/groom.js');
    result = { shapes: levels.map(q => hairShape(female, style, q)) };
  }
  return result.shapes.map(raw => toCrowd(raw, man, style));
}
