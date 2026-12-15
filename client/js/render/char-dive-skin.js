// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Two cut patterns. All the panels, lenses, straps, hardware and hoses go
// into the same indexed skin; no source body, texture atlas or prop draws.
import * as THREE from 'three';

const finish = (hex, rough = .76, glow = 0) => ({ color: new THREE.Color(hex), rough, glow });
const rubber = finish(0x121924), seam = finish(0x293542), pad = finish(0x394657, .55);
const steel = finish(0x9daeb6, .32), alloy = finish(0x576975, .4), white = finish(0xe9faff, .33, .2);
const lamp = finish(0xc5ffff, .2, 1.6), red = finish(0xe34932, .44, .09);
const blend = (a, b, t) => [a, b, THREE.MathUtils.smoothstep(t, 0, 1)];

// Dimensions below in mm. Cross-sections run along +Y, looping from
// the front (+Z) towards +X. Keep shared normals within a fabric panel,
// but split at panel edges so fluorescent tape has a crisp boundary.
function pattern() {
  const pos = [], col = [], surface = [], joints = [], weights = [], index = [];
  function vertex(p, skin, mat) {
    const [a, b, t] = typeof skin === 'number' ? [skin, 0, 0] : skin;
    joints.push(a, b, 0, 0); weights.push(1-t, t, 0, 0);
    pos.push(p[0]*.001, p[1]*.001, p[2]*.001);
    col.push(mat.color.r, mat.color.g, mat.color.b);
    surface.push(mat.rough, mat.glow);
    return pos.length / 3 - 1;
  }
  function loft(rows, skin, paint) {
    const n = rows[0].length;
    let prev;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i].map(p => ({ p, skin: typeof skin === 'function' ? skin(p, i) : skin }));
      const at = (v, m) => {
        if (m !== v.mat) { v.mat = m; v.idx = vertex(v.p, v.skin, m); }
        return v.idx;
      };
      if (i) for (let j = 0; j < n; j++) {
        const k = (j+1)%n;
        const m = typeof paint === 'function' ? paint(i-1, j, row[j].p) : paint;
        const a = at(prev[j],m), b = at(prev[k],m), c = at(row[k],m), d = at(row[j],m);
        index.push(a,b,c,a,c,d);
      }
      if (!i || i === rows.length-1) {
        const m = typeof paint === 'function' ? paint(i ? i-1 : 0, 0, row[0].p) : paint;
        const cap = row.map(v => vertex(v.p,v.skin,m));
        for (let j=1; j<n-1; j++) index.push(cap[0],cap[i ? j : j+1],cap[i ? j+1 : j]);
      }
      prev = row;
    }
  }
  // [height, half-width, half-depth, front shift, lateral shift].
  function shell(skin, paint, profile, n=16, exponent=1, transform) {
    const round = a => Math.sign(a)*Math.pow(Math.abs(a)<1e-8 ? 0 : Math.abs(a), exponent);
    const ring = Array.from({length:n},(_,j) => {
      const t = 2*Math.PI*j/n;
      return [round(Math.sin(t)),round(Math.cos(t))];
    });
    loft(profile.map(([y,w,d=w,z=0,x=0]) => ring.map(([s,c]) => {
      const a = x+w*s, b = z+d*c;
      return transform ? transform(a,y,b) : [a,y,b];
    })),skin,paint);
  }
  function block(skin,m,x,y,z,w,h,d) {
    const b = Math.min(4,w*.11,h*.11,d*.11);
    shell(skin,m,[[-h/2,w/2-b,d/2-b],[-h/2+b,w/2,d/2],[h/2-b,w/2,d/2],[h/2,w/2-b,d/2-b]],8,.25,
      (u,v,t) => [x+u,y+v,z+t]);
  }
  function disc(skin,m,x,y,z,r,h,axis='y',n=12) {
    const b = Math.min(h*.2,r*.13);
    shell(skin,m,[[-h/2,r-b],[-h/2+b,r],[h/2-b,r],[h/2,r-b]],n,1,
      (u,v,t) => axis==='z' ? [x+u,y-t,z+v] : axis==='x' ? [x+v,y-u,z+t] : [x+u,y+v,z+t]);
  }
  function pipe(skin,m,r,points,steps=12,n=8) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    const { normals, binormals } = curve.computeFrenetFrames(steps,false);
    const path = curve.getSpacedPoints(steps);
    loft(path.map((p,i) => Array.from({length:n},(_,j) => {
      const a = j * Math.PI*2/n, radius = typeof r === 'function' ? r(i) : r;
      return p.clone().addScaledVector(normals[i],radius*Math.cos(a))
        .addScaledVector(binormals[i],radius*Math.sin(a)).toArray();
    })), skin,m);
  }
  function finishSkin() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col,3));
    g.setAttribute('aDiveFinish', new THREE.Float32BufferAttribute(surface,2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(joints,4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights,4));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  }
  return { loft, shell, block, disc, pipe, finishSkin };
}

export function diveSkin(kit, female) {
  const deep = kit === 'deep';
  const panel = finish(deep ? 0x394373 : 0x086f83);
  const trim = finish(deep ? 0xff6822 : 0x16dcca, .46, .16);
  const tape = finish(deep ? 0xffb34f : 0xf8e448, .4, .26);
  const glass = finish(deep ? 0xce551a : 0x197d99, .11, .12);
  const { shell, block, disc, pipe, loft, finishSkin } = pattern();
  const torso = p => blend(0,13,(p[1]-60)/240);
  const W = female ? 148 : 176, waist = female ? 126 : 149;
  const s = deep ? 6 : 0;
  shell(torso,(i,j) => {
    const side = Math.min(Math.abs(j-5.5),Math.abs(j-17.5));
    if (i===7 || i===8) return side<3 ? trim : panel;
    return side < 2 ? panel : side<3 ? seam : rubber;
  },[[-82,84,60,-8],[-63,144,89,-9],[-17,177,115,-10],[36,173,110,-8],
    [97,waist+12,98],[175,waist,94],[256,W-5,107,4],[345,W+3,122,9],
    [416,W+9,113,5],[464,W+7,92],[493,107,74],[508,68,66]],24,.92);
  // Fitted throat and raised chin seal. Head and neck share the overlap.
  shell(38,seam,[[-20,66,60],[16,65,61],[72,62,62],[114,56,58]]);
  shell(13,rubber,[[461,97,83],[487,88,79],[497,79,73]]);
  shell(13,deep ? steel : trim,[[488,88,79],[496,83,77]]);
  const belt = female ? 148 : 166;
  shell(0,rubber,[[81,belt+1,110],[86,belt+3,112],[151,belt-6,108],[155,belt-8,105]],24,.75);
  block(0,alloy,0,119,113,94,55,19);
  block(0,rubber,0,119,125,69,40,11);
  block(0,trim,0,119,132,40,28,8);
  // A rigid backplate and flotation wings keep the cylinders together.
  block(13,seam,0,272,-121,226,396,78);
  block(13,alloy,0,273,-161,199,361,27);
  for (const side of [-1,1]) {
    shell(13,rubber,[[116,22,29,-88,side*132],[145,48,60,-95,side*137],
      [244,46,70,-106,side*135],[389,34,62,-111,side*122],[453,25,42,-93,side*116]],12,.8);
    const x = side*102;
    // Shoulder webbing wraps over the trapezius and back to the plate.
    const path = [[131,88],[211,100],[318,126],[408,116],[461,85],[483,53],
      [491,16],[488,-42],[457,-84],[392,-122],[260,-144]];
    const band = (mat,dx,width,d) => loft(path.map(([y,z],i) => {
      const [y1,z1] = path[Math.max(0,i-1)], [y2,z2] = path[Math.min(path.length-1,i+1)];
      const a = Math.atan2(z2-z1,y2-y1);
      return [[-1,0],[1,0],[1,-1],[-1,-1]].map(([u,v]) =>
        [x+side*(i<2 ? 9 : 0)+dx+u*width, y-(d+v*20)*Math.sin(a), z+(d+v*20)*Math.cos(a)]);
    }),torso,mat);
    band(rubber,0,32,19);
    band(pad,0,25,22);
    band(trim,side*19,4,24);
    block(13,alloy,x,339,148,59,52,11);
    block(13,rubber,x,339,155,43,34,8);
    block(13,tape,x,339,161,35,9,8);
    // Integrated weights / zippered pockets.
    block(0,seam,side*131,127,76,80,105,83);
    block(0,pad,side*131,152,119,74,43,15);
    block(0,trim,side*131,127,128,22,29,9);
    for (const y of [98,107]) block(0,rubber,side*131,y,119,54,4,6);
  }
  block(13,rubber,0,295,143,215,32,13);
  block(13,steel,0,295,151,60,37,11);
  block(13,seam,0,295,158,39,26,8);

  const cylinders = deep ? [-79,79] : [0], r = deep ? 72 : 85, z = -155-r;
  for (const x of cylinders) {
    shell(13,(i) => i===4 ? (deep ? trim : tape) : i===5 ? white : i>5 ? alloy : steel,
      [[8,r*.52],[14,r*.79],[32,r*.96],[54,r],[389,r],[445,r],[453,r],[471,r*.94],
        [487,r*.8],[498,r*.58],[505,r*.3]],20,1,(u,v,t) => [x+u,v,z+t]);
    disc(13,rubber,x,32,z,r+3,71,'y',20);
    disc(13,pad,x,14,z,r+5,13,'y',20);
    for (const y of [139,345]) {
      disc(13,rubber,x,y,z,r+5,42,'y',20);
      disc(13,alloy,x,y,z,r+6,12,'y',20);
      block(13,pad,x,y,z-r-7,42,40,13);
      block(13,steel,x,y,z-r-15,30,19,7);
    }
    // Tank ID plate, depth bars, crown thread, first stage and valve.
    block(13,panel,x,243,z-r,52,119,10);
    for (let i=0;i<3;i++) block(13,i ? white : trim,x,282-i*19,z-r-6,35-i*6,9,6);
    disc(13,white,x,217,z-r-7,16,5,'z');
    disc(13,panel,x,217,z-r-10,10,5,'z');
    disc(13,steel,x,513,z,23,28);
    disc(13,alloy,x,535,z,18,77,'x');
    const sign = Math.sign(x)||1;
    disc(13,rubber,x+sign*44,535,z,26,26,'x');
    disc(13,trim,x+sign*58,535,z,17,6,'x');
    disc(13,seam,x,536,z+18,22,41,'z');
  }
  if (deep) disc(13,steel,0,535,z,11,137,'x');
  // Corrugated inflator and remote dump on left strap.
  pipe(13,rubber,i => i%2 ? 15 : 12,[[cylinders.at(-1),536,z+30],[103,526,-139],
    [136,517,-21],[145,480,86],[132,389,143]],52);
  block(13,seam,132,373,142,43,69,43);
  disc(13,red,132,383,165,13,9,'z');
  // Breathing hose: fixed at the tank and at the mouthpiece; flexible
  // between. Head frame has its origin at +595 in these coordinates.
  pipe((p,i) => blend(13,39,(i-7)/15),rubber,10,[[cylinders[0],536,z+30],
    [-115,532,-135],[-141,530,4],[-170,495,145],[-138,462,209],[-64,545,183],[-34,562,167]],28);
  // Hood with temple panels, continuous mask strap and low-volume seal.
  const head = (m,profile,n=20,e=1) => shell(39,m,profile,n,e);
  head((i,j) => i>1 && (j===4 || j===15) ? panel : rubber,
    [[513,46,48,36],[531,62,71,27],[569,78,92,13],[630,92,104,6],[673,91,105],
      [710,79,88],[733,58,66],[748,28,31],[750,8,10]]);
  head(seam,[[609,95,109,6],[635,96,109,6],[640,93,109,6]]);
  head(trim,[[619,97,111,6],[625,97,111,6]]);
  for (const side of [-1,1]) {
    block(39,pad,side*91,627,37,18,39,61);
    disc(39,steel,side*102,627,45,10,7,'x');
  }
  head(rubber,[[552,52,42,90],[602,78,41,97],[650,86,43,83],[678,66,35,80]],20,.7);
  // Two bevelled lenses on the reef mask; a single armored faceplate
  // and twin crown lamps on the pressure hood.
  for (const x of deep ? [0] : [-42,42]) {
    const w = deep ? 93 : 43, h = deep ? 51 : 36;
    shell(39,i => [seam,rubber,trim,alloy,glass,glass][i],
      [[54,w-14,h-8],[103,w+4,h+5],[125,w+2,h+2],[132,w-2,h-2],
        [134,w-8,h-8],[142,w*.55,h*.47],[144,w*.2,h*.18]],20,.55,
      (a,b,c) => [x+a,630-c,b-.0025*(a+x)**2]);
  }
  if (!deep) head(seam,[[578,24,23,121],[597,20,19,123],[635,8,8,123]],12,.6);
  for (const x of deep ? [-54,54] : [0]) {
    disc(39,pad,x,694,88,deep ? 22 : 16,49,'z');
    disc(39,tape,x,694,114,deep ? 20 : 14,7,'z');
    disc(39,lamp,x,694,119,deep ? 15 : 10,6,'z');
  }
  disc(39,rubber,0,560,150,39,51,'z',16);
  disc(39,steel,0,560,177,32,9,'z',16);
  disc(39,seam,0,560,183,26,8,'z',16);
  for (let i=-1;i<=1;i++) block(39,i ? alloy : trim,0,560+i*11,188,31,5,5);
  disc(39,alloy,-39,561,165,15,26,'x');

  for (const side of [-1,1]) {
    const arm = side>0 ? 15 : 42, hand = arm+2, leg = side>0 ? 1 : 6, foot = leg+2;
    // Sleeves: a continuous upper-arm, elbow and forearm skin, with
    // rounded deltoid caps to keep volume as a hand sweeps overhead.
    const sleeve = p => blend(arm,arm+1,(-p[1]-186)/128);
    const size = (female ? .89 : 1) * (deep ? 1.06 : 1);
    const taper = (x,y,z) => [x*size,y,z*size];
    shell(arm-1,(i,j) => j<4 || j>=12 ? trim : panel,
      [[0,79,69],[39,75,70],[78,68,65],[97,59,58],[109,35,38]],16,1,taper);
    shell(sleeve,(i,j) => {
      const out = side===1 ? j<8 : j>=8;
      if (i===10 || i===7) return out ? tape : seam;
      if (i>=8) return out ? trim : panel;
      if (i===5 || i===6) return pad;
      return out && (j%8===3 || j%8===4) ? trim : out ? panel : rubber;
    },[[-506,34,34],[-451,37,36],[-389,45,42],[-326,51,51],[-288,47,46],[-252,44,47],
      [-223,49,50],[-183,55,55],[-169,56,56],[-98,61,62],[-58,66,68],[-45,69,70],
      [-9,70,71],[21,62,60],[48,39,39],[56,16,17]],16,1,taper);
    shell(arm+1,rubber,[[-503,39],[-495,42],[-453,43],[-445,38]],12,1,taper);
    if (side>0) {
      disc(arm+1,alloy,42*size,-472,0,29,13,'x');
      disc(arm+1,rubber,48*size,-472,0,25,12,'x');
      disc(arm+1,glass,54*size,-472,0,21,9,'x');
      for (let i=0;i<3;i++) block(arm+1,lamp,59*size,-480+8*i,0,5,4,19-i*4);
    } else disc(arm+1,trim,0,-461,0,44*size,11);
    shell(hand,(i,j) => (i===2 && j>=4 && j<12) ? panel : rubber,
      [[-85,19,19,-10],[-60,32,30,-11],[-25,40,26,-13],[11,45,23,-13],[34,41,18,-12]]);
    // Padded individual fingertips curve towards the palm. The origin is
    // the source rig's grip point, also used for the fishing attachment.
    for (let i=0;i<4;i++) {
      const x=side*(i-1.5)*20, h=[93,101,95,81][i];
      // Use spare joints for knuckle and fingertip curl, without a
      // second skin or material. Both transforms equal the palm at rest.
      const curl = p => p[1]<52 ? blend(17,18,(p[1]-18)/23) : blend(18,19,(p[1]-52)/24);
      shell(side>0 ? curl : hand,(k) => k===2 ? seam : rubber,[[18,11,14,-12,x],[41,11,12,-11,x],
        [h-23,10,11,-7,x*1.08],[h-7,9,10,2,x*1.08],[h,6,7,6,x*1.08]],8);
    }
    pipe(side>0 ? p=>blend(17,20,(p[1]+19)/35) : hand,rubber,i=>i>5 ? 9 : 14,[[-side*24,-33,-6],[-side*46,-7,4],
      [-side*48,14,16],[-side*36,36,20]],7);
    // Side chevrons and segmented impact pads sewn into the leg.
    const knee = p => blend(leg,leg+1,(-p[1]-315)/170);
    shell(knee,(i,j) => {
      const outer = Math.abs(j-(side>0 ? 3.5 : 11.5));
      if (i===2 || i===10) return outer<3 ? trim : panel;
      if (i>=6 && i<=8 && (j<3 || j>=13)) return pad;
      if (outer<1) return panel;
      if (outer<2) return i>8 ? trim : seam;
      return rubber;
    },[[-823,38,41],[-768,39,40],[-715,45,44],[-693,47,46],[-630,55,58,-6],
      [-550,62,66,-9],[-485,55,57,-4],[-437,53,59,4],[-394,57,64,7],[-344,58,63],
      [-292,63,73],[-272,65,77],[-183,78,85],[-83,89,99],[0,90,108],[57,66,79]],16,.95);
    for (let i=-1;i<=1;i++) block(knee,seam,0,-396+i*23,68-i*i*3,67-i*i*9,16,11);
    if (deep) {
      disc(leg,seam,0,-167,0,88,51,'y',16);
      block(leg,pad,side*85,-165,0,38,137,96);
      block(leg,trim,side*105,-137,0,7,22,79);
    }
    // Foot pocket and heel clasp. The blade has a concave section with
    // two raised edge rails, a spine and a tapered swallow-tail notch.
    shell(foot,(i) => i===2 ? trim : rubber,[[-193,49,22,25],[-146,61,33,27],
      [-75,56,44,17],[-49,55,47,13],[-19,48,54,1],[18,45,48],[47,40,42]],16,.78);
    block(foot,alloy,side*53,-61,15,12,34,47);
    disc(foot,tape,side*61,-61,15,11,6,'x');
    const reach=deep ? 605 : 505;
    const blade = [[reach,97+s,117],[reach-17,97+s,112],[reach-37,96+s,106],
      [reach-116,91+s,90],[255,79+s,62],[184,71,46],[127,58,28],[96,52,15]];
    const cross = [[-1,9],[-.9,10],[-.79,1],[-.34,-3],[-.17,-6],[0,-1],[.17,-6],
      [.34,-3],[.79,1],[.9,10],[1,9],[1,-11],[.87,-10],[.74,-13],[.25,-16],
      [0,-19],[-.25,-16],[-.74,-13],[-.87,-10],[-1,-11]];
    loft(blade.map(([y,w,z],i) => cross.map(([u,v]) => {
      const cut = i<3 ? Math.max(0,1-Math.abs(u)*2)*(deep ? 64 : 28) : 0;
      return [w*u,-y+cut,z+v];
    })),p => blend(foot,foot+1,(-p[1]-185)/(reach-255)),(i,j) => {
      if (j<2 || (j>=8 && j<=11) || j>=17) return i<2 ? tape : rubber;
      if (i===1) return white;
      if (i===2 || i===4 || (j>=3 && j<=6) || (j>=14 && j<=15)) return trim;
      return panel;
    });
  }
  return finishSkin();
}
