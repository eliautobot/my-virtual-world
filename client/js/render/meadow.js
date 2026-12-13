// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A tuft's dozens of blades live in one prototype. Instance colours carry soil moisture and species;
// near the viewer, curled tips, split fronds and pollen-bearing centres replace the coarse tufts.
import * as THREE from 'three';

const tau = Math.PI * 2;
export function meadowPlant(kind) {
  const p = [], n = [], c = [], t = [], index = [];
  let seed = 456;
  const rand = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  function v(x, y, z, nx, ny, nz, cr, cg, cb, dye = 0) {
    p.push(x,y,z);
    const s = 127 / Math.hypot(nx,ny,nz);
    n.push(Math.round(nx*s), Math.round(ny*s), Math.round(nz*s));
    c.push(cr,cg,cb); t.push(dye);
    return t.length - 1;
  }
  function blade(x,z,a,h,w,bend,straw) {
    const u = Math.cos(a), d = Math.sin(a), light = 0.63 + rand() * 0.62;
    const point = (y,lean,side,k) => {
      const f = k*light;
      return v(x+u*bend*lean-d*side*w, h*y-0.053, z+d*bend*lean+u*side*w,
        u*lean-side*d*0.17, 0.86, d*lean+side*u*0.17, f*(straw?1.64:1.07),f,f*(straw?0.98:0.52),1);
    };
    const a0 = point(0,0,-1,0.12), b0 = point(0,0,1,0.15);
    const a1 = point(0.72,0.41,-0.64,0.67), b1 = point(0.71,0.42,0.64,0.94);
    index.push(a0,b0,a1,b0,b1,a1,a1,b1,point(1,1,0,1.7));
    if (straw) {
      for(let i=0;i<5;i++) {
        const side = i%2 ? 1 : -1;
        index.push(point(0.84+i*0.032,0.64+i*0.066,0,1.8),
          point(0.89+i*0.032,0.74+i*0.066,side*0.78,2.2),
          point(0.944+i*0.032,0.8+i*0.066,side*1.32,2.6));
      }
    }
  }
  if (kind === 'grass') {
    for (let i=0;i<39;i++) {
      const a = i*2.39996, r = 0.025 + 0.32*Math.pow(rand(),1.45);
      const ear = i===12 || i===29;
      blade(Math.cos(a)*r,Math.sin(a)*r,a+rand()*1.6-0.8,
        ear ? 0.64+0.18*rand() : (0.3+0.37*rand())*(1-r*1.32),
        ear ? 0.008 : 0.009+0.008*rand(),0.05+rand()*0.21,ear);
    }
  } else if (kind === 'fern') {
    // Arching fronds with alternating pinnae. Dark low leaves, translucent fresh tips.
    for (let i=0;i<8;i++) {
      const a = 2.39996*i, u = Math.cos(a), d = Math.sin(a);
      const len = 0.73+0.33*rand(), height = 0.58+0.43*rand();
      const at = (f,w,k) => {
        const y = height*f*(1.76-f*1.32) - 0.055 + Math.abs(w)*0.31;
        return v(u*len*f-d*w,y,d*len*f+u*w,
          u*f-d*w,1,d*f+u*w, k*0.21,k*0.41,k*0.067,1);
      };
      let l = at(0,-0.012,0.18), r = at(0,0.012,0.18);
      for(let j=1;j<=9;j++) {
        const f = j/10, light = 0.26+0.59*f+0.19*rand();
        const a1=at(f,-0.009,light),b1=at(f,0.009,light);
        index.push(l,r,a1,r,b1,a1);
        if(j>1) for(const s of [-1,1]) {
          const w = s*(0.042+0.102*Math.sin(Math.PI*(f-0.07)));
          const root = at(f-0.09,0,light*0.65), mid = at(f+0.019,w*0.66,light);
          const tip = at(f+0.06,w,light*1.35);
          index.push(root, mid, tip, root, at(f-0.016,0,light*0.79),mid);
        }
        l=a1; r=b1;
      }
      index.push(l,r,at(1,0,1.1));
    }
  } else if (kind === 'flower') {
    for(let i=0;i<5;i++) {
      const angle=i*2.4, dx = Math.cos(angle), dz = Math.sin(angle), r = 0.12+0.15*rand();
      const h = 0.33+rand()*0.32, radius = 0.047+0.027*rand();
      const stem = (f,w,k=0.4) => v(dx*r*f-dz*w,h*f-0.05,dz*r*f+dx*w,dx,2,dz,k*.26,k*.43,k*.038);
      const l = stem(0,-.006), b = stem(0,.006), top = stem(1,.005);
      index.push(l,b,top,l,top,stem(1,-.005));
      for(const s of [-1,1]) index.push(stem(.27,0,.17),stem(.39,s*.137,.78),stem(.45,s*.062,.6));
      const tilt = 0.43+0.65*rand();
      const ring = (a,f,y,k,heart=false) => {
        const r0 = radius*f, u=Math.cos(a), d=Math.sin(a);
        return v(dx*r+r0*u,h-.05+radius*y-tilt*r0*(u*dx+d*dz),dz*r+r0*d,
          dx*tilt-u*.48,1,dz*tilt-d*.48,k,heart?k*.43:k,heart?k*.014:k*.93,heart?0:1);
      };
      const center = ring(0,0,.25,.95,true), petals=i%2?8:6;
      for(let j=0;j<petals;j++) {
        const a=tau*j/petals, da=tau*.5/petals;
        const p0=ring(a-da,.36,.08,.43),p1=ring(a+da,.36,.08,.43);
        const p2=ring(a-da*.78,.91,.22,.92),p3=ring(a+da*.82,.9,.24,.97);
        index.push(p0,p1,p2,p1,p3,p2,p2,p3,ring(a,1.06,.27,1.28),
          center,ring(a-da,.39,.12,.48,true),ring(a+da,.39,.12,.67,true));
      }
    }
  } else throw new Error('Unknown meadow plant: '+kind);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
  g.setAttribute('normal',new THREE.Int8BufferAttribute(n,3,true));
  g.setAttribute('aTint',new THREE.Uint8BufferAttribute(t,1));
  g.setIndex(index); g.computeBoundingSphere();
  return g;
}
