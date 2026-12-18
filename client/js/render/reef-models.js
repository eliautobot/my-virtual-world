// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One indexed surface per instanced colony. Terrain has its own limestone foot
// and two LODs. The streamed gardens share their rock, so use a lighter crown.
import * as THREE from 'three';

const { sin, cos, PI } = Math, TAU = PI * 2;
const tone = new THREE.Color();

class Colony {
  constructor(seed, detail) {
    this.far = detail === 'far';
    this.fine = detail === 'near';
    this.close = detail === 'close';
    this.seed = seed;
    this.p = []; this.c = []; this.f = [];
  }
  rand() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  vertex(x, y, z, hex, light = 1) {
    tone.setHex(hex);
    this.p.push(x, y, z);
    this.c.push(tone.r * light, tone.g * light, tone.b * light);
    return this.p.length / 3 - 1;
  }
  // Rings wind from +X toward +Z; close each pole with one vertex so the
  // normal stays continuous over the seam and the axial corallites.
  join(lo, hi) {
    if (!lo) return;
    const n = Math.max(lo.length, hi.length);
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      if (lo.length > 1) this.f.push(lo[j], hi[j] ?? hi[0], lo[k]);
      if (hi.length > 1) this.f.push(lo[k] ?? lo[0], hi[j], hi[k]);
    }
  }
  mesh(name, terrain) {
    const g = new THREE.BufferGeometry(), count = this.p.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (terrain) g.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(count).fill(1), 1));
    else g.setAttribute('shape', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    g.setIndex(this.f);
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    g.name = name;
    return g;
  }
}

// A continuous weathering field instead of per-vertex jitter: the same shelves,
// undercut seams and sloping beds line up as the sampling density changes.
// [height, radius, pigment, minimum number of azimuth samples]
const beds = [
  [-.76,.61,0x303838,20], [-.52,.87,0x40443e,0], [-.27,.95,0x5a584a,12],
  [-.08,1,0x696459,20], [.07,.96,0x626456,0], [.23,.88,0x484338,20],
  [.34,.81,0x363931,8], [.41,.85,0x514b3a,20], [.5,.95,0x85765b,12],
  [.6,.97,0x978768,0], [.71,.88,0xa89d74,20], [.81,.69,0xafa378,8],
  [.89,.51,0x928a58,12], [.95,.27,0x968c5d,20]
];
function limestone(b, x, y, z, rx, ry, rz, n, phase) {
  let last = [b.vertex(x, y - ry, z, 0x233932)];
  for (const [h,d,c,min] of beds) {
    if (n < min) continue;
    const row = [];
    for (let j = 0; j < n; j++) {
      const a = TAU*j/n, p = a + phase;
      const bay = sin(3*a+phase+.46*h) + .52*cos(5*a-phase-h);
      const furrow = sin(7*a+phase+2*h + .8*bay);
      const chip = Math.max(0,cos(4*p+bay-h*2))**4;
      const w = d*(1 + .093*bay + .036*furrow - .098*chip);
      const fissure = Math.max(0,sin(6*w*cos(a)+phase+sin(5*w*sin(a))))**6;
      const tilt = d*(.11*cos(p)+.068*bay+.027*furrow) - .14*fissure*w;
      const patch = sin(4*w*cos(a)+phase+3*h) + .45*cos(7*w*sin(a)+phase);
      const pigment = patch > 1 ? 0x78813c : patch < -1.15 ? 0x894459 : c;
      const k = (.84+w*(.11*furrow-.29*chip-.32*fissure))*(.6+.4*h);
      row.push(b.vertex(x+rx*w*cos(a), y+ry*Math.min(.995,h+tilt),
        z+rz*w*sin(a), pigment, k));
    }
    b.join(last, row);
    last = row;
  }
  b.join(last, [b.vertex(x, y + ry, z, 0x887f5f)]);
}

function foundation(b) {
  limestone(b, 0, -.06, 0, .87, .48, .79, b.far ? 7 : 14, 1);
  for (let i = 0; i < (b.far ? 3 : 5); i++) {
    const a = i*2.4 + .56, d = .63 + .16*cos(4*a);
    limestone(b, d*cos(a), -.03, d*sin(a), .46, .23 + .13*sin(a + 2), .41, b.far ? 5 : 8, i*1.3);
  }
}

// Orient the rings normal to the curved stem. The terminal rings roll into
// a pale hemisphere rather than pinching the whole last segment to a point.
function shoot(b, start, end, width, colors, sides, bend = 0, path = null) {
  const [x, y, z] = start, dx = end[0]-x, dy = end[1]-y, dz = end[2]-z;
  // Stable grain: adding finer branches must not advance the colony seed.
  const phase = x*11+y*17+z*5+dx*13+dy*19+dz*3;
  const centre = path ?? (t => {
    const k = bend*t*(1-t), bow = width*sin(phase)*sin(PI*t)*.45;
    return [x+dx*(t+k)+bow, y+dy*(t-k), z+dz*(t+k)-.6*bow];
  });
  const cap = Math.min(.26, width*.65/Math.hypot(dx,dy,dz));
  const samples = b.far || sides === 3 ? [0,1-cap] :
    b.close && sides >= 6 ? [0,.28,.55,1-cap,1-.32*cap] :
    (b.fine && sides === 5) ? [0,.44,1-cap,1-.32*cap] : [0,.51,1-cap];
  let last;
  for (const t of samples) {
    const [X,Y,Z] = centre(t), a = centre(t-.001), d = centre(t+.001);
    const L = Math.hypot(d[0]-a[0], d[1]-a[1], d[2]-a[2]);
    const u = (d[0]-a[0])/L, v = (d[1]-a[1])/L, w = (d[2]-a[2])/L;
    const row = [], r = width*(1-.34*t + .081*sin(PI*t))*(t>1-cap ? .72 : 1);
    for (let j = 0; j < sides; j++) {
      const p = phase + TAU*j/sides, ridge = sin(3*p + 4*t + phase);
      const radius = r*(1+.047*ridge), A = radius*cos(p), B = radius*sin(p), s = u*A+w*B;
      row.push(b.vertex(X + A-u*s/(1+v), Y-s, Z + B-w*s/(1+v),
        colors[t === 0 ? 0 : t < 1-cap ? 1 : 2], .74+.12*t+.078*ridge));
    }
    b.join(last, row);
    last = row;
  }
  b.join(last, [b.vertex(...end, colors[3])]);
  return centre;
}

const salmon = [0x952f39, 0xe05b43, 0xe7a17b, 0xe7c49d];
const rose = [0x812440, 0xcb3d5c, 0xe7959a, 0xe6b3ab];
const trunk = [0x562f36, 0x9a3540, 0xd85649, 0xe48c76];

function acropora(b) {
  // A compact corymbose canopy: shorter lateral forks reach out into the
  // light, with clusters of upright branchlets around each axial branch.
  const count = b.far ? 9 : b.fine ? 13 : 12;
  for (let i = 0; i < count; i++) {
    const a = i*2.39996 + .24*b.rand(), d = Math.sqrt((i + .4)/count);
    const x = .79*d*cos(a), z = .73*d*sin(a);
    const h = .76 - .32*d*d + .14*b.rand(), joint = [x, h, z];
    const palette = i % 4 === 1 ? rose : salmon;
    shoot(b, [x*.36, -.09, z*.36], joint, .106, trunk, b.far ? 4 : b.close ? 7 : 6, .27);
    const forks = b.far ? 3 : b.fine ? 6 : 5;
    for (let j = 0; j < forks; j++) {
      const angle = a + j*2.4 + .31*b.rand(), reach = j ? .11 + .19*b.rand() : .045;
      const X = x + reach*cos(angle) + x*.09, Z = z + reach*sin(angle) + z*.09;
      const Y = h + (j ? .17 + .21*b.rand() : .37 + .08*b.rand());
      const width = .055 + .031*b.rand();
      const stem = shoot(b, [x*.94, h-.085, z*.94], [X,Y,Z], width,
        palette, b.far ? 3 : b.close ? 7 : b.fine ? 5 : 4, .44);
      if (b.close) {
        // Short radial corallites rise from the outside of the growing tips.
        const [u,v,w] = stem(.68);
        shoot(b,stem(.53),[u+1.18*width*cos(angle),v+.028,w+1.18*width*sin(angle)],width*.38,palette,4);
      }
      if ((b.fine && j%3 === 0) || (b.close && j%2 === 0)) {
        const q = angle + 1.8;
        shoot(b, stem(.49), [X+.112*cos(q), Y-.03, Z+.112*sin(q)], .043, palette, b.close ? 5 : 3, .3);
      }
    }
  }
}

function brain(b) {
  // Project a continuous labyrinth over the dome in 3D, rather than
  // converging lines of latitude at the crown. Shadow both sides of a valley.
  const n = b.close ? 92 : b.fine ? 62 : b.far ? 14 : 39;
  const rows = b.close ? 38 : b.fine ? 28 : b.far ? 6 : 16;
  let last;
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, a = t*(PI/2+.59) - .59;
    const row = [];
    for (let j = 0; j < (i === rows ? 1 : n); j++) {
      const p = j*TAU/n, x = cos(a)*cos(p), z = cos(a)*sin(p), y = sin(a);
      const f = 7.2;
      const fold = sin(f*x + 1.25*sin(4*y))*cos(f*z) + sin(f*z)*cos(f*y) + sin(f*y)*cos(f*x);
      const rib = Math.tanh(1.37*Math.abs(fold))**2;
      const d = .945 + .081*sin(3*x+y)*cos(5*z+x) + (b.far ? .03 : .077)*rib;
      const light = (.19+.81*rib)*Math.min(1,.33+1.4*t);
      row.push(b.vertex(.84*x*d, .31+.66*y*d, .79*z*d, 0xd1b259, light));
    }
    b.join(last, row);
    last = row;
  }
}

function montipora(b) {
  // Offset, overlapping whorls grow from one stony core. Thin scalloped
  // edges turn up to expose the rust underside and fresh apricot lip.
  const n = b.close ? 58 : b.fine ? 40 : b.far ? 12 : 26;
  const layers = [
    [.46,-.091,0x70251c,0], [.77,-.055,0x96341e,40], [.93,-.044,0xbc4b24,26],
    [.988,-.022,0xd07032,58], [1,0,0xe6a454,0], [.979,.018,0xe4ae68,26],
    [.93,.022,0xe78539,0], [.84,.013,0xca451d,58], [.7,.019,0xdb5c20,26],
    [.54,.013,0xc33c17,58], [.38,.031,0xaf3918,58]
  ];
  shoot(b, [0,-.22,0], [0,.79,0], .29, trunk, b.close ? 14 : 8);
  for (let i = 0; i < (b.far ? 4 : b.fine ? 6 : 5); i++) {
    const a = i*2.4, w = .71 - .063*i, h = .23 + .105*i;
    const x = .31*cos(a), z = .32*sin(a);
    let last = [b.vertex(x, h-.17, z, 0x5c291e)];
    for (const [d, y, c, min] of layers) {
      if (n < min) continue;
      const row = [];
      for (let j = 0; j < n; j++) {
        const p = j*TAU/n;
        const lobe = sin(4*p+a) + .47*sin(6*p-a) + .24*cos(9*p+a);
        const flute = sin(11*p + 2*d + a);
        const r = d*w*(1 + .106*lobe + .058*sin(3*p) + .016*d*flute);
        const fold = r*(.13*cos(p-a) + d*(.33 + .117*sin(4*p+a) + .072*cos(6*p-a) + .021*d*flute));
        row.push(b.vertex(x + r*cos(p), h+y+fold, z + .93*r*sin(p), c, .72+.18*d+.075*flute));
      }
      b.join(last, row);
      last = row;
    }
    b.join(last, [b.vertex(x,h,z,0x883122)]);
  }
}

function gorgonian(b) {
  const twig = [0x752d5d, 0xa94078, 0xcf6488, 0xe79498];
  const ribs = b.far ? 7 : b.fine ? 13 : 10;
  for (let panel = 0; panel < 2; panel++) {
    const rot = panel ? 1.84 : .33, size = panel ? .72 : 1;
    const x = panel ? .26 : -.21, z = panel ? .22 : -.16;
    const base = [x,.25,z];
    shoot(b,[x,-.12,z],[x,.33,z],.087,trunk,6);
    let previous;
    for (let i = 0; i < ribs; i++) {
      const a = -1.24 + 2.48*i/(ribs-1), r = size*(.94+.14*b.rand());
      const span = r*sin(a), h = r*(.31+.69*cos(a));
      const point = (t, s=0) => {
        const wave = sin(t*PI);
        const d = t*span + s + .071*span*wave;
        const bow = (.13*sin(span*5) + .14)*t + .26*s + .083*wave;
        return [x + d*cos(rot) - bow*sin(rot), .25+t*h, z + d*sin(rot) + bow*cos(rot)];
      };
      shoot(b,base,point(1),.037,twig,b.far ? 3 : b.close ? 7 : 5,0,point);
      const branches = b.far ? 2 : b.fine ? 6 : 4;
      for (let j = 0; j < branches; j++) {
        const t = .32 + j*.6/branches, side = j%2 ? -1 : 1;
        const root = point(t);
        const tip = point(t+.15 + .09*b.rand(), side*size*(.07+.084*b.rand()));
        const stem = shoot(b,root,tip,.017,twig,b.close ? 5 : 3,.45);
        if (!b.far && previous && j > 0) shoot(b,root,previous(t+.097),.012,twig,b.close ? 4 : 3);
        if (b.close) {
          shoot(b,stem(.57),point(t+.23,side*size*.042),.009,twig,3);
        }
      }
      previous = point;
    }
  }
}

function sponge(b) {
  const n = b.close ? 26 : b.fine ? 18 : b.far ? 7 : 12;
  for (let i = 0; i < (b.far ? 5 : 7); i++) {
    const a = i*2.4, d = i ? .32+.17*b.rand() : 0;
    const x = d*cos(a), z = d*sin(a), h = i ? .51 + .54*b.rand() : 1.26;
    const width = .11+.072*b.rand(), body = i%3 ? 0xbf4960 : 0x8f4677;
    // Fluted barrel, rolled rim and a shaded interior with the same curved axis.
    const barrel = [
      [-.2,.65,0x492542,0], [.06,.94,0x83314f,12], [.24,1.12,body,26],
      [.37,1.19,body,0], [.5,1.13,body,18], [.62,1,body,26], [.74,.92,body,12],
      [.82,.96,body,18], [.91,1.036,0xd65161,18], [.963,1.052,0xdb6463,12],
      [.992,.99,0xe78169,18], [1,.876,0xe7a576,0], [.985,.736,0xe07c6a,12],
      [.94,.67,0x823659,0], [.83,.57,0x4e1c37,18], [.68,.54,0x32172c,0]
    ];
    let last;
    for (const [t, r, c, min] of barrel) {
      if (n < min) continue;
      const row = [], sway = width*.37*sin(t*4.8+i);
      for (let j = 0; j < n; j++) {
        const p = j*TAU/n, flute = cos(5*p + 2*sin(4*t+i) + a);
        const w = width*r*(1+.073*sin(4*p+a)+.064*cos(3*p+t*5)+.031*flute);
        row.push(b.vertex(x*(1+t*.47)-sway*sin(a)+w*cos(p),
          t*h + (.66+.34*t)*(.029*sin(3*p+i)+.039*cos(p-a)),
          z*(1+t*.47)+sway*cos(a)+w*sin(p), c, .81+.087*flute+.067*sin(3*p+7*t)));
      }
      b.join(last,row);
      last = row;
    }
    b.join(last,[b.vertex(x*1.28,.56*h,z*1.28,0x170c20)]);
  }
}

const species = [
  ['coralBranch', 'coral', acropora], ['coralBrain', 'brain', brain],
  ['coralTable', 'shelf', montipora], ['coralFan', 'lace', gorgonian], ['coralTube', 'pipe', sponge]
];

export function reefModels() {
  return Object.fromEntries(species.map(([key, , grow], i) => {
    function build(detail) {
      const b = new Colony(913 + 20*i, detail);
      foundation(b);
      const end=b.p.length/3;
      grow(b);
      const g=b.mesh(key + '-' + detail, true);
      // The colony and its mineral foot keep one draw, not one finish.
      g.setAttribute('aReefFoot',new THREE.BufferAttribute(new Uint8Array(g.attributes.position.count).fill(1,0,end),1));
      return g;
    }
    return [key, {near:build('near'), far:build('far')}];
  }));
}

// Same seeds and growth axes across the two instanced batches.
export function gardenCorals(close = false, lite = false) {
  const detail = close ? 'close' : lite ? 'far' : 'garden';
  const stone = new Colony(781, detail);
  limestone(stone, 0,-.07,0, 1,.51,.86, close ? 38 : lite ? 7 : 13, 1.8);
  // Buttresses break up the perimeter, particularly on stretched cave feet.
  for (let i = 0; i < (lite?0:2); i++) {
    const a = i*2.4+.32;
    limestone(stone, .79*cos(a),-.044,.68*sin(a),
      .32,.32+.052*cos(a),.27, close ? 12 : 6, a);
  }
  const shapes = {stone:stone.mesh('stone')};
  for (const [,name,grow] of species) {
    const b = new Colony(312, detail);
    grow(b);
    shapes[name] = b.mesh(name);
  }
  return shapes;
}
