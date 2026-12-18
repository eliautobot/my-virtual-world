// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Benthic colonies. Keep the moving parts on the same indexed skin as the
// holdfast: shape = (water response, local light), both in the range 0..1.
import * as THREE from 'three';

const { PI, sin, cos } = Math, TAU = 2*PI;
const ink = new THREE.Color();

class Tissue {
  constructor() {
    this.p = []; this.c = []; this.shape = []; this.faces = [];
  }
  point(x, y, z, hex, flex = 0, light = 0, shade = 1) {
    ink.setHex(hex);
    this.p.push(x, y, z);
    this.c.push(ink.r*shade, ink.g*shade, ink.b*shade);
    this.shape.push(y <= 0 ? 0 : flex, light);
    return this.p.length/3 - 1;
  }
  // Rising rings run +X to +Z. Blades leave the trailing edge open.
  join(lo, hi, loop = true) {
    if (!lo) return;
    for (let j = 0; j < lo.length - (loop ? 0 : 1); j++) {
      const k = (j+1)%lo.length;
      this.faces.push(lo[j], hi[j], lo[k], lo[k], hi[j], hi[k]);
    }
  }
  tip(row, point, loop = true) {
    for (let j = 0; j < row.length - (loop ? 0 : 1); j++)
      this.faces.push(row[j], point, row[(j+1)%row.length]);
  }
  mesh() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('shape', new THREE.Float32BufferAttribute(this.shape, 2));
    g.setIndex(this.faces);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

// Cross-section in the plane normal to a curved arm. The first spoke
// points across the fan, so opposite spokes can also carry the pinnules.
function section(m, p, along, a, sides, radius, tone, flex, glow) {
  const across = new THREE.Vector3(-sin(a),0,cos(a));
  const back = across.clone().cross(along).normalize();
  across.crossVectors(along,back);
  const row = [], q = new THREE.Vector3();
  for (let k = 0; k < sides; k++) {
    const b = TAU*k/sides;
    q.copy(p).addScaledVector(across,radius*cos(b)).addScaledVector(back,radius*sin(b));
    row.push(m.point(q.x,q.y,q.z,tone,flex,glow,.91+.09*sin(b)));
  }
  return row;
}

// A column of pleated muscle, with a puckered mouth inside the whorls.
function anemone(lite, close) {
  const m = new Tissue(), n = close ? 32 : lite ? 10 : 16;
  let prev;
  for (const [y, radius, tone, light] of [
    [-.15,.32,0x262234,0], [.045,.44,0x433048,0],
    ...(close ? [[.123,.449,0x583353,0]] : []),
    [.2,.41,0x66456a,.02], [.255,.34,0x377179,.06], [.229,.146,0x273650,.04],
    ...(close ? [[.257,.106,0x946362,.14]] : []),
    [.275,.081,0xcf986a,.24], [.25,.05,0x512b40,0]
  ]) {
    const row = [];
    for (let i = 0; i < n; i++) {
      const a = TAU*i/n, flute = sin(4*a+.7)+.4*cos(6*a);
      const pleat = .5+.5*cos((lite ? 5 : 8)*a+3*y);
      const r = radius*(.98+.059*flute+.047*pleat);
      row.push(m.point(r*cos(a), y+.052*radius*flute+.016*pleat, r*sin(a),
        tone, Math.max(0,y)*.38, light,.61+.36*pleat+.12*flute));
    }
    m.join(prev,row);
    prev = row;
  }
  m.tip(prev,m.point(0,.207,0,0x180e23,.08));

  // Short buds fill the spaces in the outer whorl. Keep a swelling near
  // the tip of each arm, then round it off with closely spaced sections.
  for (const [count, root, width, height] of [
    [lite ? 8 : 10,.301,.054,.337], [lite ? 5 : 6,.171,.044,.485],
    [close ? 10 : lite ? 0 : 4,.339,.026,.214]
  ]) {
    const inner = root<.2, bud = width<.03;
    const sides = close ? (bud ? 6 : 8) : lite || bud ? 3 : 4;
    const samples = close ? [0,.1,.2,.3,.4,.5,.6,.69,.77,.84,.9,.94,.97,.991] :
      lite || bud ? [0,.36,.71,.95] : [0,.26,.49,.7,.875,.965];
    for (let i = 0; i < count; i++) {
      const a = TAU*(i+(inner || bud ? .5 : 0))/count, phase = 2.4*i+inner+3*bud;
      const reach = (inner ? .134 : bud ? .15 : .254)+.066*sin(phase);
      const rise = height*(1+(inner ? .22 : .31)*cos(phase*2.19));
      const curl = 1.84+.85*cos(phase);
      function path(t) {
        const r = root+reach*sin(curl*t)-.035*t*sin(phase+5*t);
        const drift = t*(.065*cos(phase+3.7*t)+.048);
        return new THREE.Vector3(r*cos(a)-drift*sin(a), .188+rise*(t+.055*sin(t*PI)),
          r*sin(a)+drift*cos(a));
      }
      let last;
      for (const t of samples) {
        const p = path(t), v = path(t+.01).sub(path(t-.01)).normalize();
        const swelling = .19*Math.exp(-(((t-.948)/.052)**2));
        const cap = Math.min(1,Math.sqrt((1-t)*31));
        const radius = width*(1+.14*sin(phase))*(1-.76*t+swelling)*cap;
        const tone = t<.1 ? 0x263245 : t<.43 ? 0x375372 : t<.75 ? 0x5da399 :
          t<.9 ? 0x41758a : inner ? 0xffbd89 : 0x79d9c9;
        const ring = section(m,p,v,a,sides,radius,tone,.08+.92*t,.02+.59*t**4);
        m.join(last,ring);
        last = ring;
      }
      const p = path(1);
      m.tip(last,m.point(p.x,p.y,p.z,inner ? 0xffe4b1 : 0xbcebe2,1,.77));
    }
  }
  return m.mesh();
}

// A feather sweeps outwards from the dark throat, then rolls back at
// the end. Up close a tubular shaft carries paired, curved filaments.
// In the distance keep its silhouette and merge adjacent barbs.
function feather(m, x, h, z, width, a, phase, lite, close) {
  const seed = 2*phase+a;
  const length = width*(3.39+.41*cos(seed)+.21*sin(phase));
  const spread = width*(2.51+.49*sin(seed+a));
  const arc = 1.75+.27*cos(phase-a);
  const angle = t => a+phase+.43*t+.13*sin(4*t+seed);
  function path(t) {
    const b = angle(t), r = width*.29+spread*t**1.63;
    const lift = length*(.88*sin(arc*t)+.12*t);
    return new THREE.Vector3(x+r*cos(b),h-.72*width+lift,z+r*sin(b));
  }
  const steps = close ? (width>.1 ? 17 : 11) : lite ? 4 : 5;
  const sides = close ? (width>.1 ? 6 : 4) : 2;
  let last;
  for (let j = 0; j < steps; j++) {
    const t = (j+.073*sin(3*j)*cos(seed))/steps, b = angle(t), p = path(t);
    const flex = .065+.935*t, glow = .05+.47*t*t;
    const radius = width*(close ? .105 : lite ? .165 : .132)*(1-.66*t);
    const tone = t<.15 ? 0x8b354d : t<.37 ? 0xe48c6f : t<.5 ? 0xffd1a4 :
      t<.65 ? 0x386471 : t<.79 ? 0x64afa8 : 0x96d5c8;
    const along = path(t+.005).sub(path(Math.max(0,t-.005))).normalize();
    // The two-spoke reduction is a single double-sided strip.
    const row = section(m,p,along,b,sides,radius,tone,flex,glow);
    m.join(last,row,close);
    if (!lite && j>=2 && j<steps-1) {
      const barb = width*(.08+.52*sin(PI*t))*(1+.13*cos(seed+44*t));
      const cross = new THREE.Vector3(-sin(b),0,cos(b));
      const back = cross.clone().cross(along).normalize();
      const color = t<.42 ? 0xffc392 : t<.6 ? 0x539697 : j%2 ? 0x91dcca : 0xcaeada;
      for (const side of [-1,1]) {
        const sweep = .94+.22*sin(seed+side+18*t);
        function strand(s, w) {
          const q = p.clone().addScaledVector(cross,side*barb*sin(s*1.7))
            .addScaledVector(along,barb*sweep*(s*.48+s*s*.79)+width*w)
            .addScaledVector(back,barb*(.16*sin(PI*s)-.21*s));
          return m.point(q.x,q.y,q.z,s<.4 ? tone : color,flex+.1*s,glow+.136*s,.86+.14*s);
        }
        const tip = strand(1,0);
        if (close) {
          // Start inside the shaft, so the two roots stay embedded
          // even when the current compresses the crown.
          const base = [strand(0,-.052),strand(0,.052)];
          const mid = [strand(.34,-.047),strand(.34,.047)];
          const end = [strand(.69,-.033),strand(.69,.033)];
          m.join(base,mid,false);
          m.join(mid,end,false);
          m.tip(end,tip,false);
        } else {
          // Span only a short piece of the supporting edge.
          const root = side>0 ? 0 : 1, base = last[root], end = row[root];
          const q = new THREE.Vector3().fromArray(m.p,end*3)
            .lerp(new THREE.Vector3().fromArray(m.p,base*3),.23);
          const start = m.point(q.x,q.y,q.z,tone,flex-.043,glow);
          if (root) m.faces.push(start,end,tip);
          else m.faces.push(end,start,tip);
        }
      }
    }
    last = row;
  }
  const p = path(1);
  m.tip(last,m.point(p.x,p.y,p.z,0xc4edde,1,.74),close);
}

function worms(lite, close) {
  const m = new Tissue();
  // Growth rings, a flared calcified cuff, then a softer, rolled lip.
  const profile = [
    [-.24,1.2,0x262336],
    ...(close ? [[.11,.98,0x494156],[.33,.86,0x686478]] : []),
    [.39,.88,0x777583],
    ...(close ? [[.414,.82,0x504f63],[.555,.78,0x767586],[.586,.81,0x908991],
      [.606,.758,0x696b7e],[.739,.724,0x979da0],[.796,.754,0xaba7a5]] : []),
    [.84,.719,0x94959d],[.911,.887,0xd6c7ac],
    ...(close ? [[.928,.852,0xa48180],[.944,.731,0x603452],[.977,.79,0x9b4352]] : []),
    [.994,.762,0xc87162],
    ...(close ? [[1,.664,0xf2ab7b]] : []),
    [.985,.522,0x6a3248],
    ...(close ? [[.93,.474,0x29192f]] : [])
  ];
  for (const [i, h, width, reach, count] of [
    [0,.806,.117,.118,11], [1,.54,.085,.433,8], [2,.35,.071,.421,6],
    [3,.65,.083,.423,8], [4,.43,.066,.464,0]
  ]) {
    const a = 2.4*i, x = reach*cos(a), z = reach*sin(a);
    const n = close ? (i ? 16 : 20) : lite ? (i ? 5 : 6) : (i ? 7 : 9);
    let prev;
    for (const [t,r,tone] of profile) {
      const row = [];
      const bow = width*.82*sin(5*t+a)*(1-t)**2;
      const lean = 1-.69*(1-t)**1.52;
      for (let k = 0; k < n; k++) {
        const b = TAU*k/n, d = width*r*(1+.043*sin(3*b+a)+.021*cos(2*b-a+t));
        const rim = width*(.064*sin(2*b+a)+.042*cos(3*b-a));
        row.push(m.point(x*lean+d*cos(b)-bow*sin(a), h*t+rim,
          z*lean+d*sin(b)+bow*cos(a),tone,.065*Math.max(0,t),t>.9 ? .06 : 0,
          .83+.11*sin(b*3)+.052*cos(7*b+t)));
      }
      m.join(prev,row);
      prev = row;
    }
    m.tip(prev,m.point(x,h-width*.82,z,0x160f21,.06));
    const rays = lite ? Math.floor(.73*count) : count;
    for (let k = 0; k < rays; k++) feather(m,x,h,z,width,a,TAU*k/rays,lite,close);
  }
  return m.mesh();
}

// The osculum stays centred over the bubble emitter. Continue the
// outside wall around a fleshy torus and down into the shaded atrium.
function sponge(lite, close) {
  const m = new Tissue();
  const tubes = [[0,.803,.261,0],[.21,.48,.141,.475],[1.35,.63,.155,.429],
    [2.57,1.113,.157,.445],[3.72,.73,.181,.463],[4.66,.34,.104,.456],[5.49,.89,.15,.394]];
  const profile = [
    [-.16,1.12,0x562032,0],
    ...(close ? [[.086,1.19,0x813030,0]] : []),
    [.29,1.15,0x9b3c22,.01],
    ...(close ? [[.47,1.08,0xb64924,.018]] : []),
    [.6,1,0xc85826,.024], [.8,.95,0xd96a27,.06],
    ...(close ? [[.885,.993,0xe27b29,.089]] : []),
    [.933,1.028,0xeb912e,.13],
    ...(lite ? [] : [[.978,1.006,0xf5ae47,.2]]),
    ...(close ? [[.995,.951,0xfaca75,.3]] : []),
    [1,.86,0xffde91,.38],
    ...(close ? [[.988,.768,0xfac368,.25],[.963,.709,0xd88d36,.13]] : []),
    [.932,.68,0xb05617,.08],
    ...(close ? [[.805,.588,0x732d1b,.02]] : []),
    [.64,.51,0x4a1924,0]
  ];
  for (const [a,h,width,d] of tubes) {
    const n = close ? (d ? 24 : 32) : lite ? (d ? 7 : 12) : (d ? 10 : 18);
    let prev;
    for (const [t,r,hex,glow] of profile) {
      const row = [];
      const bow = .14*sin(5*t+a)*(1-t), lean = d*(.76+.24*t);
      for (let j = 0; j < n; j++) {
        const b = TAU*j/n, ridge = sin(4*b+a+.93*t)+.49*sin(7*b-a);
        const flare = .088*sin(2*b+a)+.042*sin(3*b-a+3*t)+(close ? .022*ridge : 0);
        const radius = width*r*(1+flare);
        const lip = .2*cos(b-a)+.086*sin(3*b+a)+.027*ridge;
        row.push(m.point(lean*cos(a)-bow*d*sin(a)+radius*cos(b), h*t+width*lip,
          lean*sin(a)+bow*d*cos(a)+radius*sin(b),hex,
          Math.max(0,t)*(d ? .13 : .036),glow,.84+.098*ridge));
      }
      m.join(prev,row);
      prev = row;
    }
    m.tip(prev,m.point(d*cos(a),h*.43,d*sin(a),0x210e17));
  }
  return m.mesh();
}

// An ovoid air bladder sits on the petiole. Compensate for the much
// greater vertical instance scale in the titan grove.
function bladder(m, x, y, z, width, height, flex, close) {
  const top = m.point(x,y+height,z,0xdac473,flex,.13);
  const bottom = m.point(x,y-height,z,0x4a5328,flex);
  const n = close ? 9 : 5;
  let prev;
  for (const t of (close ? [-.84,-.47,-.04,.43,.8] : [-.38,.46])) {
    const row = [];
    for (let i = 0; i < n; i++) {
      const a = i*TAU/n, r = width*Math.sqrt(1-t*t)*(1-.18*t);
      row.push(m.point(x+r*cos(a),y+t*height,z+r*sin(a),t<0 ? 0x88702d : 0xbbaa50,flex,.036));
    }
    if (!prev) m.tip(row.slice().reverse(),bottom);
    m.join(prev,row);
    prev = row;
  }
  m.tip(prev,top);
}

// Let the leaf turn upwards as it unrolls. Work in unstretched space
// for the cross-section so the roll is visible even on vertical blades.
function blade(m, x, y, z, angle, phase, weight, titan, lite, close) {
  const length = (titan ? .414 : .213)*(1+.22*sin(phase));
  const rise = (titan ? .097 : .122)*(1+.29*cos(phase));
  const width = (titan ? .093 : .043)*(1+.18*sin(phase*2));
  const steps = close ? 14 : lite ? 4 : titan ? 6 : 5;
  const stretch = titan ? .084 : .35;
  const arc = 1.86+.39*cos(phase);
  const columns = close ? [-1,-.54,0,.54,1] : lite ? [-1,1] : [-1,0,1];
  let prev;
  for (let j = 0; j <= steps; j++) {
    const t = j/steps;
    const d = length*sin(t*arc), wave = length*.19*t*sin(5*t+phase);
    const X = x+d*cos(angle)-wave*sin(angle), Z = z+d*sin(angle)+wave*cos(angle);
    const Y = y+rise*(t-.071*sin(5*t));
    const flex = weight+(1-weight)*t*(titan ? .15 : .36);
    if (j===steps) {
      m.tip(prev,m.point(X,Y,Z,0xc2ad57,flex,.086),false);
      break;
    }
    const pitch = Math.atan2(rise*(1-.355*cos(5*t)),stretch*length*arc*cos(t*arc));
    const roll = .94*sin(3.6*t+phase), row = [];
    const w = width*(.09*(1-t)+sin(PI*t)**.62);
    for (const side of columns) {
      const edge = Math.abs(side)===1;
      const spread = w*side*(1+.088*cos(11*t+side+phase));
      const fold = w*side*side*(.38+.16*sin(13*t+2*side+phase));
      const s = spread*cos(roll)-fold*sin(roll);
      const v = spread*sin(roll)+fold*cos(roll);
      const u = -v*sin(pitch);
      const shade = .78+.14*sin(phase+side+6*t);
      const tone = !side ? 0x93ae51 : edge && close ? 0x8caa48 : t<.4 ? 0x2d6943 : 0x6b9437;
      row.push(m.point(X+u*cos(angle)-s*sin(angle),Y+stretch*v*cos(pitch),
        Z+u*sin(angle)+s*cos(angle),tone,flex,.012+.041*t,shade));
    }
    m.join(prev,row,false);
    prev = row;
  }
}

// A broad strap with a raised rib, two shallow furrows and undulating
// margins. Frequencies are continuous in t, not tied to the sample count.
function sail(m, x, y, z, b, phase, t, flex, lite, close) {
  const row = [], w = (.02+.202*sin(PI*t)**.61)*(1+.124*cos(15*t+phase));
  const columns = close ? [-1,-.84,-.56,-.18,0,.18,.56,.84,1] :
    lite ? [-1,0,1] : [-1,-.48,0,.48,1];
  for (const k of columns) {
    const edge = Math.abs(k), wave = 26*t+phase+2.3*k;
    const lobe = .135*sin(wave)+.072*cos(41*t-3*k+phase);
    const fringe = close ? sin(89*t+4*k+phase) : 0;
    const u = k*w*(1+edge*edge*(lobe+.046*fringe));
    const furrow = .24*Math.exp(-46*k*k)-.12;
    const v = w*(furrow+edge*edge*(.24+.29*sin(wave)+.11*fringe)+.09*k*sin(18*t+phase));
    const lift = edge*edge*(.0034*sin(33*t+k+phase)+.0012*fringe);
    const tone = !k ? 0x92b465 : t<.16 ? 0x18483a : t>.91 ? 0xab993f :
      edge===1 ? 0x769e46 : edge<.3 ? 0x456b35 : sin(phase)>.2 ? 0x287c57 : 0x457937;
    const shade = (.62+.35*t)*(.91+.08*sin(17*t+phase+k)+.061*sin(wave+5*k));
    row.push(m.point(x+u*cos(b)-v*sin(b),y+lift,z+u*sin(b)+v*cos(b),
      tone,flex,!k ? .06+.113*t : .018+.041*t,shade));
  }
  return row;
}

function grove(lite, titan, close) {
  const m = new Tissue();
  const count = titan ? (lite ? 6 : 7) : 3;
  const nodes = titan ? (lite ? 20 : 28) : (lite ? 9 : 10);
  const samples = close ? 3 : 1;
  const steps = nodes*samples;
  for (let i = 0; i < count; i++) {
    const a = 2.4*i+.3, phase = 3.67*i;
    const height = titan ? .798+.157*cos(phase) : .769+.1*cos(phase);
    let prev;
    for (let j = 0; j <= steps; j++) {
      const t = j/steps, y = height*t-(titan ? .044 : .035)*(1-t);
      const d = (.29+.69*t+.18*sin(t*7+phase))*(titan ? 1 : .192);
      const sway = (titan ? .31 : .077)*sin(8*t+a)*(.23+.77*t);
      const x = d*cos(a)-sway*sin(a), z = d*sin(a)+sway*cos(a);
      const flex = t**1.78*(.9+.1*cos(phase));
      const b = a+1.4+2*t+sin(9*t+phase)*.65;
      let row;
      if (titan) {
        if (j===steps) {
          m.tip(prev,m.point(x,y,z,0xd4b364,flex,.135),false);
          break;
        }
        row = sail(m,x,y,z,b,phase,t,flex,lite,close);
      } else {
        row = [];
        const r = .016*(1-.59*t), sides = close ? 7 : 3;
        for (let k = 0; k < sides; k++) {
          const u = a+TAU*k/sides;
          row.push(m.point(x+r*cos(u),y,z+r*sin(u),k ? 0x707531 : 0x474b22,flex,.025));
        }
        if (j===steps) m.tip(row,m.point(x,y+.002,z,0xabab51,flex,.064));
      }
      m.join(prev,row,!titan);
      prev = row;

      // Extra samples round the stipe, without moving any leaf junction.
      if (j%samples) continue;
      const node = j/samples;
      if (titan ? node%(nodes/4)!==3+i%2 || t>.84 : node<2) continue;
      const angle = titan ? a+1.04*cos(11*t+phase) : a+node*2.4;
      const rib = row[Math.floor(row.length/2)]*3;
      const X = titan ? m.p[rib] : x, Z = titan ? m.p[rib+2] : z;
      blade(m,X,y,Z,angle,phase+node,flex,titan,lite,close);
      if (!lite && (titan || node%3===0)) {
        bladder(m,X,y,Z,titan ? .055 : .024,titan ? .0063 : .014,flex,close);
      }
    }
  }
  return m.mesh();
}

// Eelgrass rosette. The inner growth stands upright; older leaves droop,
// twist and bleach towards the ends.
function grass(lite, close) {
  const m = new Tissue(), count = lite ? 10 : 13, steps = close ? 14 : 6;
  for (let i = 0; i < count; i++) {
    const a = i*2.4, age = i/count, height = 1-.56*age+.116*sin(2*a);
    let prev;
    for (let j = 0; j <= steps; j++) {
      const t = j/steps, b = a+1.28+t*(1.44*cos(3*a)+.66);
      const d = .055*age+(.11+.244*age)*t**1.7;
      const x = d*cos(a)+.076*t*sin(6*t+a), z = d*sin(a)+.052*t*cos(5*t+a);
      const y = height*t+.23*age*sin(PI*t)-.065*(1-t);
      const flex = t*t*(1-.39*age);
      if (j===steps) {
        m.tip(prev,m.point(x,y,z,age>.68 ? 0xc8a959 : 0xa6bf62,flex,.059),false);
        break;
      }
      const w = (.036+.011*cos(a))*(.55*(1-t)+.79*sin(PI*t)**.53);
      const row = [];
      for (const side of (close ? [-1,-.52,0,.52,1] : lite ? [-1,1] : [-1,0,1])) {
        const s = side*w, ridge = (.25-.44*side*side)*w;
        const tone = t<.24 ? 0x154038 : t<.64 ? 0x2c774c : i%3 ? 0x659c4b : 0x88993f;
        row.push(m.point(x+s*cos(b)-ridge*sin(b),y+s*.29*sin(6*t+a),z+s*sin(b)+ridge*cos(b),
          tone,flex,.022*t,side ? .76+.13*side : 1.19));
      }
      m.join(prev,row,false);
      prev = row;
    }
  }
  return m.mesh();
}

// Opt into the more densely sampled skin for nearby high-detail instances.
export function twilightGarden(lite = false, close = false) {
  close = close && !lite;
  return {
    veil: grove(lite,true,close), bell: worms(lite,close), polyp: anemone(lite,close),
    spring: sponge(lite,close), kelp: grove(lite,false,close), grass: grass(lite,close)
  };
}
