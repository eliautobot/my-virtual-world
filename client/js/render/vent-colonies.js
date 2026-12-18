// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';

const { sin, cos, PI } = Math, TAU = 2*PI;
const V = THREE.Vector3;

// Shared vertices for the eroded stone, split at each cleavage plane of the
// quartz. Pigment is linear, shape = (crystal mask, local emission).
class Deposit {
  constructor(seed) {
    this.seed = seed;
    this.p = []; this.c = []; this.shape = []; this.f = [];
    this.tone = new THREE.Color();
  }
  rand() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  vertex(p, hex, k = 1, glow = 0, crystal = 0) {
    const c = this.tone.setHex(hex);
    this.p.push(p.x, p.y, p.z);
    this.c.push(k*c.r, k*c.g, k*c.b);
    this.shape.push(crystal, glow);
    return this.p.length / 3 - 1;
  }
  quad(a, b, c, d) {
    this.f.push(a, b, d, d, b, c);
  }
  join(low, high) {
    for (let j = 0; j < low.length; j++) {
      const k = (j+1) % low.length;
      this.quad(low[j], high[j], high[k], low[k]);
    }
  }
  cap(row, pole, underside = false) {
    const n = row.length;
    for (let j = 0; j < n; j++) this.f.push(row[j], pole, row[(j+(underside ? n-1 : 1)) % n]);
  }
  mesh() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('shape', new THREE.Float32BufferAttribute(this.shape, 2));
    g.setIndex(this.f);
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

// Flaky sulphide concretions on the flues; larger slate rafts under the crystals.
function nodule(m, centre, w, h, n, ore) {
  const phase = TAU*m.rand(), low = [], high = [];
  for (let j = 0; j < n; j++) {
    const a = phase + j*TAU/n, r = w*(.69 + .48*m.rand());
    const p = new V(r*cos(a), h*(.23*m.rand() - .24), r*sin(a)).add(centre);
    low.push(m.vertex(p, 0x292732, .44 + m.rand()));
    const q = p.lerp(centre, .39*m.rand());
    q.y = centre.y + h*(.33 + .57*m.rand());
    high.push(m.vertex(q, ore, .27 + .69*m.rand(), ore === 0xc39557 ? .19 : 0));
  }
  m.cap(low, m.vertex(centre.clone().add(new V(0,-h,0)), 0x121521), true);
  m.join(low, high);
  m.cap(high, m.vertex(centre.clone().add(new V(.17*w,h,.13*w)), ore));
}

// Replace an actual patch of the lip with a raised, pitted cell. A blind
// pocket instead of a decal keeps the occluded floor visible at raking angles.
function pore(m, corners, width) {
  const points = corners.map(i => new V().fromArray(m.p, i*3));
  const centre = new V();
  for (const p of points) centre.addScaledVector(p, .25);
  const rim = points.map(p => {
    p.lerp(centre, .37 + .23*m.rand());
    p.y += width*(.025 + .06*m.rand());
    return m.vertex(p, 0xc19251, .48 + .52*m.rand(), .22);
  });
  m.join(rim, corners);
  centre.y -= width*.21;
  m.cap(rim, m.vertex(centre, 0x140e10), true);
}

// Each stack has its own asymmetric axis and broken shelves. Radial folds
// continue across strata, including the return down into the dark throat.
function chimney(m, lite, x, z, h, w, n, phase) {
  const main = h === 1, fine = main && !lite;
  // height, radius, sRGB, heat. The centre mouth stays at (0,1,0).
  const layers = [
    [-.27, 2.1, 0x171521, 0], [.21, 1.42, 0x423740, 0],
    [.32, 1.13, 0x372c2a, 0], [.37, 1.4, 0x77634e, .08],
    [.5, .89, 0x201d27, 0], [.56, 1.12, 0x724732, .09],
    [.63, .87, 0x302631, 0], [.75, .95, 0x564a45, 0],
    [.84, .68, 0x38343b, 0], [.96, .79, 0x786052, .08],
    [1, .68, 0xb89765, .16], [.99, .39, 0x6f3926, .08],
    [.91, .35, 0x1d1013, 0], [.80, .30, 0x08060b, 0]
  ];
  let last;
  const crust = [];
  for (const [t, radius, tone, glow] of layers) {
    if (!fine && (t === .32 || t === .37 || t === .91)) continue;
    if ((lite || h < .7) && (t === .63 || t === .75)) continue;
    if ((lite && t === .84) || (!main && (lite || phase > 3) && t === .5)) continue;
    const ring = [];
    const drift = Math.max(0, .91-t)*w*.48;
    const cx = x*(.68+.32*t) + drift*sin(phase+8*t);
    const cz = z*(.68+.32*t) + drift*cos(phase+6*t);
    for (let j = 0; j < n; j++) {
      const a = j*TAU/n, fold = sin(3*a+phase) + .7*cos(5*a-phase);
      const grain = sin(2*a+phase+7*t) + .56*cos(4*a-3*t);
      const r = w*radius*(.85 + .09*fold + .083*grain + .29*m.rand());
      const chip = .016*fold + .032*(m.rand()-.5);
      const y = t < 0 ? t : h*(t + chip + (t < .88 ? .043*grain : 0));
      const p = new V(cx+r*cos(a), y, cz+r*sin(a));
      const ember = t === .99 && grain > -.12;
      const sulphur = t === 1 && grain < -.54;
      const fleck = glow > 0 && m.rand() < .19;
      const hex = ember ? 0xfd5614 : sulphur ? 0xe7bd57 : fleck ? 0xcb853e : tone;
      const light = ember ? .58+.35*m.rand() : sulphur ? .31 : fleck ? .22 : glow;
      ring.push(m.vertex(p, hex, .2+.80*m.rand(), light));
      if (!lite && (t === .56 || t === .84 || t === .37)) crust.push(p);
    }
    if (t === .37) {
      // A hairline of escaping heat under the shelf. Interpolate from
      // its chipped edges, so even the thinnest seam cannot fold over.
      const lower = last;
      for (const fraction of [.54,.72]) {
        const seam = ring.map((id,j) => {
          const p = new V().fromArray(m.p, 3*lower[j]);
          const q = new V().fromArray(m.p, 3*id);
          const active = fraction > .6 && sin(j*1.77) > -.3;
          return m.vertex(p.lerp(q, fraction), active ? 0xec4211 : 0x31191c,
            .85, active ? .71 : .06);
        });
        m.join(last, seam);
        last = seam;
      }
      m.join(last, ring);
    } else if (t === .99) {
      for (let j = 0; j < n; j++) {
        const k = (j+1)%n, corners = [last[j], ring[j], ring[k], last[k]];
        if (j % (lite ? n : 4) === 1) pore(m, corners, w);
        else m.quad(...corners);
      }
    } else if (last) m.join(last, ring);
    else m.cap(ring, m.vertex(new V(cx, -.28, cz), 0x141113), true);
    last = ring;
  }
  m.cap(last, m.vertex(new V(x, h*.75, z), 0x030207));
  const lumps = lite ? 0 : main ? 8 : 2;
  for (let i = 0; i < lumps; i++) {
    // Sink the concretions into the host so only their ragged tips show.
    const p = crust[Math.floor((i+m.rand())*crust.length/lumps)].clone();
    p.x += .15*(x-p.x); p.z += .15*(z-p.z);
    nodule(m, p, w*(.14+.29*m.rand()), h*(.024+.044*m.rand()), 4, i%2 ? 0xc39557 : 0x716058);
  }
}

function smokers(lite) {
  const m = new Deposit(763);
  chimney(m, lite, 0, 0, 1, .31, lite ? 12 : 17, 1.2);
  chimney(m, lite, -.55, .13, .71, .24, lite ? 7 : 10, 3.3);
  chimney(m, lite, .46, -.39, .83, .19, lite ? 6 : 9, .7);
  chimney(m, lite, .31, .54, .48, .27, lite ? 6 : 8, 2.1);
  if (!lite) {
    chimney(m, false, -.27, -.63, .39, .21, 7, 5);
  }
  return m.mesh();
}

// Colour zoning from included roots to a clear tip. Each face sees a
// different value at the same edge, like neighbouring internal reflections.
const minerals = [
  [0x211837, 0x56489e, 0xa394e4, 0xe1e8fe],
  [0x0d2638, 0x177b89, 0x5fcac6, 0xd9fff1],
  [0x1e2242, 0x345b97, 0x6ea8cf, 0xdaeeff],
  [0x333042, 0x6e8295, 0xbfd1d7, 0xf9f4ff]
];

// A prism consists of parallel generators, terminated at different heights.
// Large ones have clipped arrises, off-centre peaks and thin growth bands;
// some smaller points have cleaved off along a sloping plane.
function prism(m, x, z, dx, dz, h, w, mineral, detail, broken = false) {
  // Keep a separate convex contact hull for each shaft, not solid air between the tips.
  (m.starts??=[]).push(m.p.length/3);
  const [foot, body, clear, flash] = minerals[mineral];
  const phase = TAU*m.rand(), ratio = .58 + .44*m.rand();
  const base = new V(x, -.13, z), axis = new V(dx, h+.13, dz);
  const tip = base.clone().add(axis);
  const shoulder = broken ? 1 : 1 - w*(.43 + .33*m.rand())/axis.y;
  const cut = .51 + .25*m.rand();
  const hex = [];
  for (let j = 0; j < 6; j++) {
    const a = j*PI/3 + .23*m.rand(), u = w*cos(a), v = w*ratio*sin(a);
    const X = u*cos(phase) - v*sin(phase), Z = u*sin(phase) + v*cos(phase);
    const y = broken ? .29*u - .31*v : 0;
    const step = broken ? 0 : (.36*(m.rand()-.5)*w - .18*u + .09*v)/axis.y;
    const bottom = base.clone().add(new V(X, y, Z));
    hex.push({ bottom, top: bottom.clone().addScaledVector(axis, shoulder + step) });
  }
  const columns = [];
  for (let i = 0; i < 6; i++) {
    for (const side of detail >= 2 ? [5,1] : [0]) {
      const a = hex[i], b = hex[(i+side)%6], trim = .012+.039*m.rand();
      const low = a.bottom.clone().lerp(b.bottom, trim);
      const high = a.top.clone().lerp(b.top, trim);
      const seam = cut + .055*sin(i*PI/3 + phase) + .014*m.rand();
      const levels = [[0,foot,0]];
      if (detail) levels.push([seam,body,.085]);
      if (detail >= 2) {
        levels.push([seam+.013,clear,.21], [seam+.019,body,.09]);
        if (detail === 3) levels.push([seam+.047,clear,.15], [seam+.053,body,.07]);
      }
      levels.push([1,clear,.18]);
      columns.push(levels.map(([t,c,g]) => [low.clone().lerp(high,t), c, g]));
    }
  }
  for (let j = 0; j < columns.length; j++) {
    const bevel = detail >= 2 && j%2 === 0;
    const k = bevel ? .18+.71*m.rand() : .2+.59*m.rand();
    const a = columns[j], b = columns[(j+1)%columns.length];
    let left, right;
    for (let i = 0; i < a.length; i++) {
      const [p, c, glow] = a[i], q = b[i][0];
      const colour = bevel && i ? flash : c;
      const l = m.vertex(p, colour, k*(.48+.52*m.rand()), glow, 1);
      const r = m.vertex(q, colour, k, glow, 1);
      if (i) m.quad(left, l, r, right);
      left = l; right = r;
    }
    // Duplicate the shoulder so no normal is averaged across the cut.
    const sparkle = m.rand(), bright = sparkle > .74 || bevel;
    const tone = bright ? flash : clear, strength = .27 + .71*sparkle;
    m.f.push(m.vertex(a.at(-1)[0], tone, strength, .19, 1),
      m.vertex(tip, flash, strength, bright ? .42 : .22, 1),
      m.vertex(b.at(-1)[0], tone, strength*.59, .13, 1));
  }
}

function crystals(lite) {
  const m = new Deposit(42);
  nodule(m, new V(0, -.07, 0), .75, .246, lite ? 9 : 14, 0x464053);
  for (let i = 0; i < (lite ? 4 : 7); i++) {
    const a = 2.4*i, d = .54 + .14*m.rand();
    nodule(m, new V(d*cos(a), -.026, d*sin(a)), .19+.17*m.rand(), .085+.081*m.rand(),
      lite ? 5 : 6, i%2 ? 0x706b7b : 0x4d596d);
  }
  // Uneven fan, with the longest points sharing a seam of amethyst.
  const large = lite ? 1 : 3, mid = lite ? 1 : 2;
  prism(m, -.08, .03, -.11, -.06, 1, .295, 0, large);
  prism(m, .16, -.11, .31, -.27, .82, .238, 2, large);
  prism(m, -.27, -.18, -.45, -.23, .61, .22, 0, mid);
  prism(m, .13, .24, .17, .44, .56, .237, 1, mid);
  prism(m, -.3, .22, -.25, .34, .71, .153, 2, mid);
  prism(m, .28, .08, .56, .13, .46, .165, 1, mid);
  for (let i = 0; i < (lite ? 10 : 19); i++) {
    const a = i*2.4 + .28, tall = i < (lite ? 4 : 6);
    const d = tall ? .19 : .39, s = .21+.32*m.rand();
    const h = tall ? .41+.28*m.rand() : .22+.2*m.rand();
    prism(m, d*cos(a), d*sin(a), s*cos(a+.33), s*sin(a+.33),
      h, .086+.073*m.rand(), i%4, tall && !lite ? 1 : 0, i%5 === 1);
  }
  const g=m.mesh();
  g.userData.hullEnds=[...m.starts,m.p.length/3];
  return g;
}

// Rapidly quenched lava builds overlapping, inflated skins with glassy
// dark crusts. Recessed seams remain warm longest on the sheltered side.
export function pillowBasalt(lite=false){
  const m=new Deposit(51187);
  for(let i=0;i<(lite?5:10);i++){
    const a=i*2.401;
    const orbit=i===0?0:i<5?.51:.83;
    const scale=i===0?.68:i<5?.43:.26;
    const x=orbit*cos(a), z=.86*orbit*sin(a), y=i===0?.13:.025;
    const n=(lite?6:10)-(i>=5?2:0);
    const sx=scale*(1+.32*m.rand()), sz=scale*(.68+.33*m.rand());
    let prev;
    for(const [t,w] of (lite?[[-.82,.74],[.16,1],[.68,.76]]:
      [[-.83,.62],[-.23,.95],[.18,1],[.52,.87],[.76,.64]])){
      const ring=[];
      for(let j=0;j<n;j++){
        const u=TAU*j/n;
        const lobe=.074*cos(u*3+.74*i)+.033*sin(u*5+i);
        const d=w*(.97+lobe+.076*m.rand()), edge=.11*sin(u*2.5+i);
        const warm=t<.18 && lobe<-.025 && i%3!==0;
        const v=new V(x+sx*(cos(u)*d+t*.17),y+scale*.67*(t+edge+.066*m.rand()),z+sz*sin(u)*d);
        ring.push(m.vertex(v,warm?0xe95510:t<0?0x302125:0x373c48,.49+.53*m.rand(),warm?.43:0));
      }
      if(prev)m.join(prev,ring);
      else m.cap(ring,m.vertex(new V(x,y-.81*scale,z),0x100d1a),true);
      prev=ring;
    }
    m.cap(prev,m.vertex(new V(x+.13*sx,y+.615*scale,z),0x53545b));
  }
  return m.mesh();
}

// At arm's length, project edge midpoints toward the two endpoint
// tangents. A shared midpoint per edge keeps the lips watertight. Preserve
// silica cleavage planes separately; only the eroded deposit is rounded.
function rolled(g) {
  const {position:p,normal:n,color:c,shape:s}=g.attributes;
  const P=Array.from(p.array), C=Array.from(c.array), S=Array.from(s.array);
  const edges=new Map(), idx=[];
  const a=new V(),b=new V(),na=new V(),nb=new V(),v=new V();
  function half(i,j){
    const key=Math.min(i,j)*p.count+Math.max(i,j);
    const old=edges.get(key);
    if(old!==undefined)return old;
    a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,j);
    na.fromBufferAttribute(n,i);nb.fromBufferAttribute(n,j);
    v.subVectors(b,a);
    const k=.125+.065*Math.max(0,na.dot(nb));
    const da=-k*v.dot(na), db=k*v.dot(nb);
    v.lerpVectors(a,b,.5).addScaledVector(na,da).addScaledVector(nb,db);
    const id=P.length/3;
    P.push(v.x,v.y,v.z);
    for(let d=0;d<3;d++)C.push((c.array[3*i+d]+c.array[3*j+d])*.5);
    S.push(0,(s.getY(i)+s.getY(j))*.5);
    edges.set(key,id);
    return id;
  }
  const src=g.index.array;
  for(let l=0;l<src.length;l+=3){
    const i=src[l],j=src[l+1],k=src[l+2],x=half(i,j),y=half(j,k),z=half(k,i);
    idx.push(i,x,z,j,y,x,k,z,y,x,y,z);
  }
  const m=new Deposit(0);
  m.p=P;m.c=C;m.shape=S;m.f=idx;
  g.dispose();
  return m.mesh();
}
export function macroRock() {
  return {smoker:rolled(smokers(false)),basalt:rolled(pillowBasalt(false))};
}

export function ventColonies(lite = false) {
  return { smoker: smokers(lite), spire: crystals(lite) };
}
