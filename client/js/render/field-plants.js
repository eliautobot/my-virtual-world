// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Individual stalks break up the close silhouette of the swept rows. Only one geometry per crop;
// the worker sends each plant's foot, orientation, scale and colour through the grass instance pool.
import * as THREE from 'three';

export function fieldPlant(kind) {
  const p = [], n = [], c = [], idx = [], tint = [], tau = Math.PI * 2;
  function v(x, y, z, nx, ny, nz, hex, dyed = 0) {
    const len = Math.hypot(nx, ny, nz) || 1;
    p.push(x, y, z); n.push(nx / len, ny / len, nz / len);
    c.push(hex >> 16, (hex >> 8) & 255, hex & 255); tint.push(dyed);
    return tint.length - 1;
  }
  const quad = (a, b, d, e) => idx.push(a, b, d, a, d, e);
  // Cereal awns above the moving canopy. A tuft is one instance, not five.
  if (kind === 'ears') {
    for (let i = 0; i < 5; i++) {
      const a = i * 2.4, x = Math.cos(a), z = Math.sin(a), r = 0.12 + i * 0.05, h = 0.99 + (i * 7 % 5) * 0.045;
      const at = (w, y, color) => v(x*r*y - z*w, y, z*r*y + x*w, x, 1.6, z, color, 1);
      const left = at(-0.025, h-0.085, 0xe1d1bc), right = at(0.025, h-0.085, 0xffedce);
      quad(at(0, 0.60, 0x997142), left, at(0, h, 0xffffff), right);
    }
  } else {
    const sun = kind === 'sunflower', h = sun ? 1.93 : 2.38;
    for (const [x, z] of [[1, 0], [0, 1]]) {
      const at = (w, y, hex) => v(x*w, y, z*w, z, 0.6, -x, hex, 1);
      quad(at(-0.035, -0.04, 0x081402), at(0.035, -0.04, 0x081402),
        at(0.016, h, 0x76942d), at(-0.016, h, 0x76942d));
    }
    for (let i = 0; i < 7; i++) {
      const a = i*2.4, x = Math.cos(a), z = Math.sin(a), y = h*(0.21 + i*0.096);
      const len = (0.65 - i*0.035) * (sun ? 0.82 : 1), w = sun ? 0.18 : 0.092;
      const leaf = (t, up, side, hex) => v(x*len*t-z*side, y+up, z*len*t+x*side, x*t, 1, z*t, hex, 1);
      const base = leaf(0, 0, 0, 0x0b2203), l = leaf(0.44, 0.21, -w, 0x204209), r = leaf(0.43, 0.26, w, 0x244f08);
      if (sun) quad(base, l, leaf(1, 0.04 + i*0.026, 0, 0x568713), r);
      else {
        // Long, folded corn blades: the lower leaves hang, the upper ones reach up.
        const h1 = 0.19 + i*0.026, bend = Math.sin(a*3) * 0.04;
        const u = leaf(0.76, h1, bend-w*0.52, 0x365711), t = leaf(0.77, h1+0.025, bend+w*0.52, 0x456c0e);
        idx.push(base, l, r, u, leaf(1, h1-0.24+i*0.036, bend*1.6, 0x6d8a19), t);
        quad(l, u, t, r);
      }
    }
    if (sun) {
      const mid = v(0.04, h, 0, 1, 0.4, 0, 0x240b03), disc = [], petals = 14;
      const point = (a, r, dx, hex) => v(dx-Math.sin(a)*r*0.38, h+Math.sin(a)*r*0.925, Math.cos(a)*r,
        1, 0.52+Math.sin(a)*0.36, Math.cos(a)*0.42, hex);
      for (let i = 0; i < petals; i++) {
        const a = i*tau/petals, da = Math.PI/petals;
        disc.push(point(a, 0.138, 0, 0x632505));
        const tip = 0.289 + 0.025 * Math.sin(i*18);
        quad(point(a, 0.124, 0.011, 0xe94900), point(a-da, tip*0.88, -0.009, 0xffae02),
          point(a, tip, -0.015, 0xffda18), point(a+da, tip*0.88, 0, 0xff9700));
      }
      for (let i = 0; i < petals; i++) idx.push(mid, disc[i], disc[(i+1)%petals]);
    } else {
      for (let i = 0; i < 5; i++) {
        const a = i*2.4;
        const dx = Math.cos(a)*0.012, dz = -Math.sin(a)*0.012;
        idx.push(v(-dx,h-0.12,-dz,0,1,0,0x64430c), v(dx,h-0.12,dz,0,1,0,0x855216),
          v(Math.sin(a)*0.095,h+0.055+i*0.022,Math.cos(a)*0.095,0,1,0,0xd99535));
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Int8BufferAttribute(n.map(x => Math.round(x*127)), 3, true));
  g.setAttribute('color', new THREE.Uint8BufferAttribute(c, 3, true));
  g.setAttribute('aTint', new THREE.Uint8BufferAttribute(tint, 1));
  g.setIndex(idx);
  return g;
}
