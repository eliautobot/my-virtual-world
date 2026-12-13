// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Small crops: spend triangles on the folded edges and flower silhouettes the viewer can reach.
// The worker supplies a single position for each rosette or short section of the row.
import * as THREE from 'three';

export function rowCrop(kind, close) {
  const p = [], n = [], c = [], tint = [], index = [], tau = Math.PI * 2;
  // Distance along the leaf, width across it, height. Turn the normal with the leaf.
  const point = (a, d, w, y, rgb, light, dyed = 0, tilt = 0.65, offset = 0) => {
    const u = Math.cos(a), v = Math.sin(a);
    p.push(offset + d*u - w*v, y, d*v + w*u);
    const k = 127 / Math.hypot(tilt, 1, w*4);
    n.push(Math.round((tilt*u - 4*w*v)*k), Math.round(k), Math.round((tilt*v + 4*w*u)*k));
    for (const b of rgb) c.push(Math.max(0, Math.min(255, Math.round(b * light))));
    tint.push(dyed);
    return tint.length - 1;
  };
  const leaf = [18,49,8], wax = [27,53,14], white = [250,250,250];
  const quad = (a,b,c,d) => index.push(a,b,c,a,c,d);
  if (kind === 'cabbage') {
    // Wrappers curl outwards. New inner leaves stand upright around a lighter heart.
    const count = close ? 16 : 6;
    for (let i = 0; i < count; i++) {
      const a = i * 2.399963, f = i / (count - 1);
      const len = 0.39 - f*0.32, h = 0.13 + f*0.24, w = 0.208 - f*0.127;
      const at = (d,b,y,k) => point(a,len*d,b*w,y*h-0.034,wax,k*(0.51+1.12*f),1,f+0.25);
      const root = at(0,0,0,0.16), l = at(0.68,-1,0.85,0.73), r = at(0.68,1,0.79,0.63);
      const tip = at(1,0,1.11+0.13*Math.sin(a*4),1.44);
      if (!close) { quad(root,l,tip,r); continue; }
      const mid = at(0.61,0,0.53,1.11);
      const left = at(0.92,-0.67,1.18,1.06), right = at(0.92,0.67,1.17,1.24);
      index.push(root,l,mid, root,mid,r, mid,l,left, mid,right,r, mid,left,tip, mid,tip,right);
    }
  } else if (kind === 'tulip') {
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 0.29, h = [0.46,0.53,0.42][i];
      const stem = (a,d,w,y,k) => point(a,d,w,y,leaf,k,0,0.75,x);
      const foot = stem(0,0,0,-0.062,0.17);
      index.push(foot,stem(0,0,-0.014,h,0.84),stem(0,0,0.014,h,1.15));
      for (let j = 0; j < (close ? 5 : 2); j++) {
        const a = j*2.4+i*4;
        const l = stem(a,0.072,-0.042,h*0.43,0.76), r = stem(a,0.072,0.042,h*0.43,0.61);
        const tip = stem(a,0.15,0,h*(0.67+0.14*Math.sin(a)),1.54);
        quad(foot,l,tip,r);
      }
      const petals = close ? 6 : 3;
      for (let j = 0; j < petals; j++) {
        const a = i + j*tau/petals;
        const at = (d,w,y,k) => point(a,d,w,h+y,white,k,1,1,x);
        const base = at(0,0,-0.03,0.28), w = close ? 0.042 : 0.068;
        if (!close) { index.push(base,at(0.055,-w,0.094,1),at(0.055,w,0.094,1)); continue; }
        const l = at(0.043,-w,0.047,0.52), r = at(0.044,w,0.047,0.61);
        const bulge = at(0.072,0,0.048,0.79), tip = at(0.048+j%2*0.017,0,0.111,1.2);
        const left = at(0.049,-w*0.74,0.094,1.06), right = at(0.049,w*0.74,0.093,0.94);
        index.push(base,l,bulge, base,bulge,r, l,left,bulge, left,tip,bulge, bulge,tip,right, bulge,right,r);
      }
    }
  } else if (kind === 'lavender') {
    const count = close ? 26 : 8;
    for (let i = 0; i < count; i++) {
      const a = i*2.399963, f = Math.sqrt((i+1)/count);
      const h = 0.83 - 0.25*f + 0.12*Math.sin(i*6.93);
      const stem = (t,w,k) => point(a,0.4*f*t,w,h*t-0.04,leaf,k);
      const w = close ? 0.019 : 0.057;
      const at = (t,s,k) => point(a,0.4*f*t,w*s,h*t-0.04,white,k,1);
      const bottom = at(0.72,0,0.22);
      index.push(stem(0,-w*1.1,0.12), stem(0,w*1.1,0.24), stem(0.79,0,1.12));
      if (close) {
        // Buds in alternating whorls climbing a dark spike. Slender silver leaves below.
        quad(bottom,at(0.85,-0.71,0.53),at(1.04,0,1.13),at(0.88,0.69,0.65));
        for (let j = 0; j < 6; j++) {
          const t = 0.72+j*0.041, s = j%2 ? -1 : 1;
          index.push(at(t,0,0.18),at(t+0.037,s*1.3,0.81),at(t+0.086,s*0.86,1.28));
        }
        for (const s of [-1,1]) index.push(stem(0.11,0,0.18),stem(0.42,s*0.09,0.83),stem(0.64,s*0.14,1.73));
      } else index.push(bottom,at(1,-1,0.87),at(1,1,1));
    }
  } else throw new Error('Unknown row crop: ' + kind);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('normal', new THREE.Int8BufferAttribute(n,3,true));
  g.setAttribute('color', new THREE.Uint8BufferAttribute(c,3,true));
  g.setAttribute('aTint', new THREE.Uint8BufferAttribute(tint,1));
  g.setIndex(index);
  return g;
}
