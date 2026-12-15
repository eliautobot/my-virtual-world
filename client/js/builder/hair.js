// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Hair styles retain the catalogue's selection indices, including the
// original android equipment slot. Pigment remains an independent setting.
import * as T from 'three';
import { tripoHair, tripoHairStart } from './tripo-hair-catalog.js';
import { androidHelmet } from './tripo-helmet.js';
import { strandMaterial, groomMesh } from './groom-shade.js';
import { hairShape } from './groom.js';

const cache = new Map();
export function sculptHair(style, female, color, scalp, material, add, bareCranium = false, skin) {
  const gender = female ? 'female' : 'male';
  const reference = tripoHair[gender][style - tripoHairStart];
  if (reference?.cut === 'helmet') return androidHelmet(gender, reference, color, material, add);
  const key = gender + '/' + style;
  if (!cache.has(key)) {
    const cut = hairShape(female, style);
    if (!cut) return;
    const { tone } = cut, g = groomMesh(cut), rgb = new Float32Array(tone.length * 3);
    g.setAttribute('skinIndex', new T.BufferAttribute(cut.joints, 4));
    g.setAttribute('skinWeight', new T.BufferAttribute(cut.weights, 4));
    for (let i = 0; i < tone.length; i++) {
      const x = tone[i];
      rgb.set([x, x * .99, x * .971], 3 * i);
    }
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    cache.set(key, g);
  }
  add('Hair / ' + (reference?.name ?? key), cache.get(key).clone(), strandMaterial(material(color, true, { roughness: .81, metalness: 0 }), skin, cache.get(key).userData.fibres, female));
}
