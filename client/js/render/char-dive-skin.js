// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Two cut patterns. All the panels, lenses, straps, hardware and hoses go
// into the same indexed skin; no source body, texture atlas or prop draws.
import * as THREE from 'three';
import { fingers, gloveJoints } from './dive-glove.js';

// Linear PBR channels are packed separately from the dye. A coated alloy
// should still catch a long highlight after the colour has faded at depth.
const finish = (hex, rough = .76, metal = 0, camo = 0, glow = 0) =>
  ({ color: new THREE.Color(hex), rough, metal, camo, glow });
const rubber = finish(0x11191c,.61), seam = finish(0x283135,.73), pad = finish(0x394347,.67);
const web = finish(0x1e2729,.87), cloth = finish(0x363e40,.79,0,1);
const steel = finish(0x9aa6a4,.34,.69), alloy = finish(0x5b6a6c,.4,.52), enamel = finish(0x465357,.47,.35);
const white = finish(0xc8ccc1,.5,.16), lamp = finish(0xc7f6ff,.21,0,0,1.2), red = finish(0xb64228,.49);
const blend = (a, b, t) => [a, b, THREE.MathUtils.smoothstep(t, 0, 1)];

// Dimensions below in mm. Cross-sections run along +Y, looping from
// the front (+Z) towards +X. Measure the cut in the bind pose, never in
// world space: the weave, seams and wear must follow a flexing limb.
function pattern() {
  const pos = [], col = [], surface = [], cut = [], joints = [], weights = [], index = [];
  const smooth = [];
  let glovePanel=0;
  function vertex(p, skin, mat, u, v, seamDist=100) {
    const [a, b, t] = typeof skin === 'number' ? [skin, 0, 0] : skin;
    joints.push(a, b, 0, 0); weights.push(1-t, t, 0, 0);
    pos.push(p[0]*.001, p[1]*.001, p[2]*.001);
    col.push(mat.color.r, mat.color.g, mat.color.b);
    // Normalized bytes leave room for a 2x lamp without four floats per vertex.
    surface.push(mat.rough*255, mat.glow*127.5, mat.metal*255, mat.camo*255);
    cut.push(u, v, seamDist,glovePanel);
    return pos.length / 3 - 1;
  }
  const dist = (a,b) => Math.sqrt((a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2);
  function loft(rows, skin, paint, seams=[]) {
    const n = rows[0].length;
    const ref = rows[rows.length>>1], arc = [0];
    for (let j=0; j<n; j++) arc.push(arc[j]+dist(ref[j],ref[(j+1)%n]));
    // Join the two UV edges on a whole repeat for the main body panels.
    const scale = arc[n]>240 ? 320*Math.round(arc[n]/320)/arc[n] : 1;
    const border = arc.map(u => {
      let d=100;
      for (const k of seams) {
        const gap=Math.abs(u-arc[k]);
        d=Math.min(d,gap,arc[n]-gap);
      }
      return d;
    });
    let prev, length = (pos.length*37)%320;
    for (let i=0; i<rows.length; i++) {
      if (i) length+=dist(rows[i][0],rows[i-1][0]);
      const row = rows[i].map(p => ({p, v:length, skin:typeof skin==='function' ? skin(p,i) : skin}));
      const at = (r,j,m) => {
        const v=r[j%n];
        if (m!==v.mat || j!==v.j) {
          v.mat=m; v.j=j;
          const id=vertex(v.p,v.skin,m,arc[j]*scale,v.v,border[j]);
          // Do not let a UV or dye discontinuity facet the cylinder.
          if (v.idx!=null) {
            if (!v.shared) smooth.push(v.shared=[v.idx]);
            v.shared.push(id);
          }
          v.idx=id;
        }
        return v.idx;
      };
      if (i) for (let j=0; j<n; j++) {
        const m = typeof paint === 'function' ? paint(i-1,j,row[j].p) : paint;
        const a=at(prev,j,m), b=at(prev,j+1,m), c=at(row,j+1,m), d=at(row,j,m);
        index.push(a,b,c,a,c,d);
      }
      if (!i || i===rows.length-1) {
        const m = typeof paint === 'function' ? paint(i ? i-1 : 0,0,row[0].p) : paint;
        const cap = row.map(({p,skin}) => vertex(p,skin,m,p[0]+p[1],p[2]-p[1]));
        for (let j=1; j<n-1; j++) index.push(cap[0],cap[i ? j : j+1],cap[i ? j+1 : j]);
      }
      prev = row;
    }
  }
  // [height, half-width, half-depth, front shift, lateral shift].
  function shell(skin, paint, profile, n=16, exponent=1, transform, seams) {
    const round = a => Math.sign(a)*Math.pow(Math.abs(a)<1e-8 ? 0 : Math.abs(a), exponent);
    const ring = Array.from({length:n},(_,j) => {
      const t = 2*Math.PI*j/n;
      return [round(Math.sin(t)),round(Math.cos(t))];
    });
    loft(profile.map(([y,w,d=w,z=0,x=0]) => ring.map(([s,c]) => {
      const a = x+w*s, b = z+d*c;
      return transform ? transform(a,y,b) : [a,y,b];
    })),skin,paint,seams);
  }
  function plate(skin,m,x,y,z,w,h,d){
    loft([-h/2,h/2].map(v=>[
      [x-w/2,y+v,z+d/2],[x+w/2,y+v,z+d/2],[x+w/2,y+v,z-d/2],[x-w/2,y+v,z-d/2]
    ]),skin,m);
  }
  function block(skin,m,x,y,z,w,h,d) {
    // Plates and thin printed dashes don't need four separate bevel
    // rings. Reserve that geometry for visible glove silhouettes.
    const thin=Math.min(w,h,d);
    if(thin<=7)return plate(skin,m,x,y,z,w,h,d);
    const b = Math.min(5,w*.16,h*.16,d*.22);
    // Clipped corners and broad flats, not ellipsoids. Small keepers
    // don't need a separate bevel on the top and bottom edges.
    const rim = (v,k) => {
      const a=w/2-k,t=d/2-k;
      return [[-a+b,t],[a-b,t],[a,t-b],[a,b-t],[a-b,-t],[b-a,-t],[-a,b-t],[-a,t-b]]
        .map(([u,q]) => [x+u,y+v,z+q]);
    };
    loft(thin<=16 || b<2 ? [rim(-h/2,0),rim(h/2,0)] :
      [rim(-h/2,b),rim(-h/2+b,0),rim(h/2-b,0),rim(h/2,b)],skin,m);
  }
  function disc(skin,m,x,y,z,r,h,axis='y',n=10) {
    const b = Math.min(h*.2,r*.13);
    const profile=h<=10 ? [[-h/2,r],[h/2,r]] : [[-h/2,r-b],[-h/2+b,r],[h/2-b,r],[h/2,r-b]];
    shell(skin,m,profile,r<=18?Math.min(8,n):n,1,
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
    g.setAttribute('aDiveFinish', new THREE.Uint8BufferAttribute(surface,4,true));
    g.setAttribute('aDiveCut', new THREE.Float32BufferAttribute(cut,4));
    g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(joints,4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights,4));
    g.setIndex(index);
    g.computeVertexNormals();
    const normal=g.attributes.normal, v=new THREE.Vector3(), sum=new THREE.Vector3();
    for (const ids of smooth) {
      sum.set(0,0,0);
      for (const id of ids) sum.add(v.fromBufferAttribute(normal,id));
      sum.normalize();
      for (const id of ids) normal.setXYZ(id,sum.x,sum.y,sum.z);
    }
    return g;
  }
  function hand(side,trim,tape){
    glovePanel=1;
    glove({shell,plate},side,trim,tape);
    glovePanel=0;
  }
  return { loft, shell, block, plate, disc, pipe, hand, finishSkin };
}

// One uninterrupted skin from the wrist seal to the finger pads. A
// cupped transverse arch puts the heel and outer palm ahead of the hollow.
function glove({shell,plate},side,trim,tape){
  const hand=side>0 ? 17:44, bones=gloveJoints[side>0?'L':'R'];
  const fabric=finish(0x424d50,.78,0,.26),guard=finish(0x303b41,.48,.07);
  const ridge=finish(0x414e54,.55,.08),grip=finish(0x242c2b,.59);
  const arc=x=>.0035*x*x;
  shell(hand,(i,j)=>j<3||j>=13?grip:j===3||j===12?rubber:fabric,
    [[-85,21,20,-10],[-66,29,26,-11],[-47,32,25,-11],[-31,35,23,-12],
      [-15,39,21,-13],[-1,43,20,-14],[11,44,19,-13],[19,43,17,-12],
      [25,41,14,-12],[30,37,10,-12]],16,.68,
    (x,y,z)=>[x,y-5*Math.max(0,side*x/42)*Math.max(0,y/30),z+arc(x)], [3,5,11,13]);
  shell(hand,i=>[rubber,seam,rubber][i],
    [[-61,32,28,-11],[-56,34,29,-11],[-51,35,29,-11],[-46,35,28,-11]],12,.83);

  // Padded heel, grip patches and a dorsal yoke. The two halves of the
  // palm are separated by a real channel, not a painted circle.
  for(const edge of [-1,1]){
    const x=edge*20;
    shell(hand,(i,j)=>i===2?rubber:seam,[[-41,7,4,7,x*.68],[-28,14,7,8,x*.9],
      [-17,16,7,7,x],[-13,16,6,6,x],[3,12,5,5,x*1.19]],6,.69);
  }
  shell(hand,i=>[seam,guard,guard,seam][i],
    [[-45,21,4,-32],[-38,28,6,-33],[-26,32,6,-33],[-14,35,6,-32],[-7,30,4,-31]],8,.64);
  // Inset, kit-coloured ribs in the keeper.
  for(let i=-1;i<=1;i++)plate(hand,i?tape:trim,i*8,-27,-39,5,14-4*Math.abs(i),3);

  for(let i=0;i<fingers.length;i++){
    const {x,base,mid,tip,end,r}=fingers[i],u=side*x;
    const [a,b,c]=bones[i];
    const skin=p=>{
      const y=p[1];
      if(y<mid-10)return blend(hand,a,(y-base+8)/17);
      if(y<tip-8)return blend(a,b,(y-mid+8)/16);
      return blend(b,c,(y-tip+7)/14);
    };
    const crown=arc(x);
    // Raised metacarpal ridges taper into each separate knuckle.
    shell(skin,(k,j)=>k===0?rubber:k===2&&j>=2&&j<=3?ridge:guard,
      [[-13,4,4,-32+crown,u*.76],[2,7,5,-31+crown,u*.94],
       [base-6,r*.95,8,-29+crown,u],[base+2,r*.86,7,-26+crown,u],
       [base+11,r*.61,4,-22+crown,u]],6,.65);
    // Oval pads, narrow flex grooves between the phalanges, a domed
    // fingertip and a tougher wrap over the distal seam.
    shell(skin,(k,j)=>{
      if(k>=10)return k===10 ? seam:rubber;
      if(k===4||k===8)return seam;
      if(j===0||j===7)return grip;
      if(j===3||j===4)return k===3||k===7?guard:fabric;
      return seam;
    },[
      [base-7,r*1.13,r*1.31,-12],[base+2,r*1.05,r*1.33,-12],
      [base+11,r*.96,r*1.1,-12],[mid-7,r*.91,r*1.02,-12],
      [mid-2,r*.99,r*1.13,-11],[mid+2,r*.94,r*1.08,-11],
      [mid+7,r*.87,r*.97,-10],[tip-6,r*.81,r*.9,-8],
      [tip-2,r*.88,r*.95,-7],[tip+2,r*.84,r*.93,-6],
      [end-12,r*.81,r*.91,-4],[end-7,r*.79,r*.84,-2],
      [end-2,r*.55,r*.59,0],[end,r*.22,r*.26,1]
    ],8,.84,(dx,y,z)=>[u+dx,y,z+crown*.46],[2,6]);
  }

  // A broad thenar web transitions to an opposing thumb. Staggering
  // section centres follows the curve without a round hose end.
  const [a,b]=bones[4];
  shell(p=>p[1]<0 ? blend(hand,a,(p[1]+39)/29):blend(a,b,(p[1]-1)/17),
    (i,j)=>i>=8||i===6?rubber:j<2||j>=8?grip:j>=4&&j<=5?guard:fabric,
    [[-46,9,9,-3,18],[-36,18,15,0,26],[-28,21,17,2,32],[-17,19,16,4,41],
      [-9,15,14,8,52],[1,13,13,12,59],[7,13,13,14,61],[11,12,12,15,61],
      [21,11,11,17,59],[29,10,10,19,56],[34,6,7,21,53],[36,3,3,21,52]].map(([y,w,d,z,x])=>[y,w,d,z,-side*x]),
    10,.79,undefined,[3,7]);
}

export function diveSkin(kit, female) {
  const deep = kit === 'deep';
  const panel = finish(deep ? 0x2b3336 : 0x2a383a,.74,0,.52);
  const trim = finish(deep ? 0xc45a2e : 0x328886,.51,.12);
  const tape = finish(deep ? 0xdf8954 : 0x77b7af,.49,.19);
  const glass = finish(deep ? 0x182327 : 0x10262e,.105);
  const { shell, block, plate, disc, pipe, hand, loft, finishSkin } = pattern();
  const torso = p => blend(0,13,(p[1]-60)/240);
  const W = female ? 149 : 174, waist = female ? 119 : 142;
  const s = deep ? 6 : 0;
  shell(torso,(i,j) => {
    const side = Math.min(Math.abs(j-5.5),Math.abs(j-17.5));
    if (i<3 && side>3) return rubber;
    if (i>=10 && side>2) return panel;
    return side<1 ? rubber : side<2 ? panel : cloth;
  },[[-79,79,57,-8],[-56,146,93,-12],[-14,178,119,-14],[32,174,113,-9],
    [95,waist+20,97,-1],[158,waist+3,91],[183,waist,94],[258,W-9,102,6],
    [316,W,114,9],[363,W+7,121,11],[421,W+8,109,6],[459,W+7,89],
    [488,110,76],[506,69,66]],24,.94,undefined,[0,4,8,16,20]);
  // Front zip with narrow storm flap and a pull tucked under the seal.
  pipe(torso,web,5,[[0,151,92],[0,258,110],[0,362,135],[0,421,117],[0,473,90]],14,6);
  block(13,alloy,0,449,111,12,23,8);
  // Fitted throat and raised chin seal. Head and neck share the overlap.
  shell(38,seam,[[-20,66,60],[16,65,61],[72,62,62],[114,56,58]]);
  shell(13,rubber,[[461,97,83],[487,88,79],[497,79,73]]);
  shell(13,pad,[[486,90,81],[493,86,79],[496,83,77]]);
  const belt = female ? 148 : 166;
  shell(0,rubber,[[81,belt+1,110],[86,belt+3,112],[151,belt-6,108],[155,belt-8,105]],24,.75);
  block(0,alloy,0,119,113,85,52,15);
  block(0,web,0,119,122,68,40,10);
  block(0,steel,-7,119,129,37,39,7);
  block(0,trim,4,119,134,6,30,5);
  // A rigid backplate and flotation wings keep the cylinders together.
  block(13,seam,0,272,-121,226,396,78);
  block(13,alloy,0,273,-161,199,361,27);
  for (const side of [-1,1]) {
    shell(13,rubber,[[116,22,29,-88,side*132],[145,48,60,-95,side*137],
      [244,46,70,-106,side*135],[389,34,62,-111,side*122],[453,25,42,-93,side*116]],12,.8);
    const x = side*(female ? 89 : 101);
    // The carrier follows the clavicle. The textured load strap is
    // narrower than the bound shoulder pad underneath it.
    const path = [[131,74,25],[211,90,11],[318,112,0],[408,105,-3],[461,80,1],
      [482,50,6],[492,16,9],[488,-42,10],[457,-84,12],[392,-122,10],[260,-144,0]];
    const band = (mat,width,d,thickness) => loft(path.map(([y,z,dx],i) => {
      const [y1,z1] = path[Math.max(0,i-1)], [y2,z2] = path[Math.min(path.length-1,i+1)];
      const a = Math.atan2(z2-z1,y2-y1);
      return [[-1,0],[-.75,0],[0,0],[.75,0],[1,0],[1,-1],[-1,-1]].map(([u,v]) =>
        [x+side*dx+u*width, y-(d+v*thickness)*Math.sin(a), z+(d+v*thickness)*Math.cos(a)]);
    }),torso,mat,[1,3]);
    band((i,j)=>j<4 ? seam : rubber,31,16,23);
    band((i,j)=>j===0 || j===3 ? pad : web,22,20,6);
    // Clamp above the buckle on the diver's right (local -X).
    if(side<0){
      block(13,rubber,x,394,128,63,67,14);
      block(13,alloy,x,394,137,54,55,11);
      for(const dx of [-20,20])for(const dy of [-20,20])
        disc(13,steel,x+dx,394+dy,144,4,5,'z',7);
      disc(13,seam,x,394,156,20,34,'z',16);
      disc(13,trim,x,394,167,21,6,'z',16);
      disc(13,alloy,x,394,180,12,29,'z',16);
    }
    block(13,alloy,x,339,137,56,45,9);
    block(13,web,x,339,143,44,32,7);
    block(13,trim,x,333,149,40,10,7);
    pipe(13,steel,4,[[x-18,326,146],[x-17,307,153],[x,301,155],[x+17,307,153],[x+18,326,146]],8,6);
    // Soft-sided ballast pouches and folded flap, secondary pull tab.
    const pocket=side*(belt-36);
    shell(0,web,[[74,25,27,80,pocket],[83,39,39,79,pocket],[144,41,38,78,pocket],
      [160,37,36,78,pocket]],12,.42,undefined,[2,10]);
    block(0,panel,pocket,148,113,78,41,18);
    block(0,rubber,pocket,116,122,23,49,10);
    block(0,trim,pocket,103,128,20,9,6);
  }
  block(13,web,0,267,131,211,23,10);
  block(13,alloy,12,267,137,54,31,9);
  block(13,rubber,10,267,143,37,24,8);

  // Two open saddles on the right side of the backplate. The handle
  // rests just above the upper latch; lift outboard to clear both.
  const tab=(mat,x,y,z,w,h,d)=>plate(13,mat,x,y,z,w,h,d);
  for(const y of [139,345]){
    tab(web,-167,y,-166,151,39,44);
    tab(steel,-247,y,-198,11,27,51);
    tab(trim,-248,y,-225,14,20,9);
    tab(seam,-173,y,-201,9,30,46);
  }

  const cylinders = deep ? [-79,79] : [0], r = deep ? 72 : 85, z = -155-r;
  for (const x of cylinders) {
    // Rolled shoulder, unpainted valve neck, rubber boot. Dark contact
    // rings on either side of the cam bands fake tight occlusion.
    const coat=[rubber,rubber,alloy,enamel,enamel,enamel,alloy,enamel,enamel,
      alloy,trim,tape,white,alloy,alloy,steel];
    shell(13,i=>coat[i],[[13,r*.68],[38,r*.98],[54,r],[105,r],[115,r],[166,r],
      [175,r],[311,r],[321,r],[373,r],[389,r],[421,r],[426,r],[432,r],
      [467,r*.94],[487,r*.77],[503,r*.38]],20,1,(u,v,t)=>[x+u,v,z+t]);
    shell(13,i=>[rubber,seam,rubber,rubber,seam][i],[[2,r-6],[8,r+4],[16,r+4],
      [20,r+1],[55,r+3],[61,r+1]],16,1,(u,v,t)=>[x+u,v,z+t]);
    for (const y of [139,345]) {
      shell(13,i=>i===1 ? web : seam,[[-23,r+3],[-18,r+5],[18,r+5],[23,r+3]],
        20,1,(u,v,t)=>[x+u,y+v,z+t]);
      block(13,alloy,x,y,z-r-7,54,47,12);
      block(13,rubber,x,y,z-r-14,34,38,8);
      block(13,steel,x-5,y,z-r-19,17,33,7);
    }
    // Printed inspection label with a colour header and serial ticks.
    block(13,rubber,x,241,z-r,47,83,7);
    block(13,trim,x,271,z-r-4,38,12,3);
    for (const [dy,w] of [[11,29],[3,23],[-5,32],[-25,12]])
      block(13,dy<0 ? alloy : white,x-16+w/2,241+dy,z-r-4,w,4,3);
    disc(13,steel,x,510,z,23,24);
    disc(13,alloy,x,532,z,17,78,'x');
    const sign = Math.sign(x)||1;
    disc(13,rubber,x+sign*44,532,z,23,26,'x');
    disc(13,trim,x+sign*58,532,z,13,5,'x');
    disc(13,steel,x,534,z+18,21,41,'z');
  }
  if (deep) disc(13,steel,0,535,z,11,137,'x');
  // Corrugated inflator and remote dump on left strap.
  pipe(13,rubber,i => i%2 ? 15 : 12,[[cylinders.at(-1),536,z+30],[103,526,-139],
    [136,517,-21],[145,480,86],[132,389,143]],48,7);
  block(13,seam,132,373,142,39,69,41);
  disc(13,rubber,132,383,163,16,7,'z');
  disc(13,red,132,383,168,11,7,'z');
  // Breathing hose: fixed at the tank and at the mouthpiece; flexible
  // between. Head frame has its origin at +595 in these coordinates.
  pipe((p,i) => blend(13,39,(i-9)/20),i=>i>31 && i%2 ? seam : rubber,9,[[cylinders[0],536,z+30],
    [-115,532,-135],[-141,530,4],[-170,495,145],[-138,462,209],[-64,545,183],[-34,562,167]],38);
  // Hood with temple panels, continuous mask strap and low-volume seal.
  const head = (m,profile,n=20,e=1,seams) => shell(39,m,profile,n,e,undefined,seams);
  head((i,j) => j<3 || j>=17 ? panel : i<2 ? seam : cloth,
    [[512,45,45,38],[530,61,69,29],[569,77,91,15],[628,92,105,6],[677,90,103,-1],
      [709,79,91,-1],[733,58,66,-2],[747,30,34,-3],[750,8,10,-3]],20,1,[3,8,12,17]);
  head((i,j)=>i===1 && j>6 && j<13 ? rubber : web,
    [[598,93,107,7],[612,96,111,5],[636,97,111,5],[649,95,108,5]]);
  head(seam,[[617,97,112,5],[630,98,112,5]]);
  for (const side of [-1,1]) {
    block(39,alloy,side*93,627,37,14,34,49);
    block(39,rubber,side*101,627,40,8,25,34);
    disc(39,steel,side*105,627,45,7,6,'x',8);
  }
  head(rubber,[[546,51,41,87],[571,63,42,85],[604,73,35,70],[650,82,38,75],[677,66,35,74]],16,.7);
  // Angle the lens corners back into the temples. Both frames scoop
  // out around the nose bridge; a shallow crown bends the reflection.
  for (const x of deep ? [0] : [-44,44]) {
    const w = deep ? 94 : 41, h = deep ? 48 : 37;
    const lip=[seam,rubber,trim,alloy,rubber,glass,glass,glass];
    shell(39,i=>lip[i],
      [[58,w-12,h-8],[103,w+4,h+5],[124,w+2,h+2],[128,w+1,h+1],
        [131,w-3,h-3],[132,w-6,h-6],[138,w*.66,h*.57],[140,w*.35,h*.31],[141,w*.11,h*.09]],24,.73,
      (a,b,c) => {
        const u=x+a;
        const bridge=Math.max(0,1-Math.abs(u)/36);
        return [u,630-c+bridge*Math.max(0,c)*.53-Math.abs(u)*.043,b-.0024*u*u];
      });
  }
  head(seam,[[573,26,21,119],[591,23,25,125],[618,12,17,127]],12,.65);
  shell(39,i=>[rubber,seam,alloy,steel,rubber][i],
    [[126,33],[145,42],[169,39],[174,36],[178,32],[180,28]],18,1,(a,b,c)=>[a,559-c,b]);
  for (let i=-2;i<=2;i++) block(39,i===0 ? trim : alloy,0,559+i*9,182,43-i*i*4,4,5);
  disc(39,steel,-39,561,165,14,23,'x');
  disc(39,rubber,38,557,155,15,19,'x');

  for (const side of [-1,1]) {
    const arm = side>0 ? 15 : 42, leg = side>0 ? 1 : 6, foot = leg+2;
    // Sleeves: a continuous upper-arm, elbow and forearm skin, with
    // rounded deltoid caps to keep volume as a hand sweeps overhead.
    const sleeve = p => blend(arm,arm+1,(-p[1]-186)/128);
    const size = (female ? .89 : 1) * (deep ? 1.06 : 1);
    const taper = (x,y,z) => [x*size,y,z*size];
    shell(arm-1,(i,j) => j<4 || j>=12 ? cloth : panel,
      [[0,76,72],[39,75,71],[78,68,65],[97,59,58],[109,35,38]],16,1,taper,[4,12]);
    shell(sleeve,(i,j) => {
      const out = side===1 ? j<8 : j>=8;
      if (i===12) return out ? trim : seam;
      if (i===13) return out ? tape : seam;
      if (i>=6 && i<=9) return j>=5 && j<11 ? rubber : panel;
      if (i>13) return cloth;
      return out ? cloth : panel;
    },[[-506,33,32],[-448,35,34],[-409,38,37,1],[-364,46,45,3],[-327,51,50,4],
      [-294,49,48,1],[-271,44,44,-2],[-257,45,46,-5],[-242,43,47,-4],[-225,46,49,-3],
      [-195,52,55,1],[-155,57,61,3],[-112,59,61,3],[-102,60,62,3],[-98,60,62,3],
      [-62,65,67,2,3*side],[-25,69,70,1,5*side],[5,68,66,0,3*side],
      [30,57,55],[50,36,35],[56,16,17]],16,1,taper,[0,side>0 ? 4 : 12,8]);
    // Overlapping wrist seal, keeper and computer band.
    shell(arm+1,i=>[rubber,pad,web,rubber,seam][i],
      [[-508,36],[-500,39],[-490,39],[-485,42],[-457,42],[-445,37]],16,1,taper);
    if (side>0) {
      disc(arm+1,alloy,42*size,-472,0,28,13,'x',14);
      disc(arm+1,rubber,48*size,-472,0,24,12,'x',14);
      disc(arm+1,glass,54*size,-472,0,20,9,'x',14);
      for (let i=0;i<3;i++) block(arm+1,i ? tape : lamp,59*size,-480+8*i,0,5,3,19-i*4);
    } else {
      block(arm+1,alloy,-42*size,-473,0,8,31,39);
      block(arm+1,rubber,-47*size,-473,0,5,23,27);
      block(arm+1,trim,-50*size,-473,0,3,14,6);
    }
    for (const y of [-461,-481]) disc(arm+1,seam,0,y,0,43*size,4,'y',12);
    hand(side,trim,tape);
    // Medial thigh fullness, raised kneecap and a swept calf; the
    // heavier panels stay on the impact surfaces, off the flex zones.
    const knee = p => blend(leg,leg+1,(-p[1]-315)/170);
    const legSize = (female ? .95 : 1)*(deep ? 1.03 : 1);
    shell(knee,(i,j) => {
      const outer = Math.abs(j-(side>0 ? 3.5 : 11.5));
      if (i===2) return outer<3 ? trim : rubber;
      if (i>=7 && i<=10) return (j<3 || j>=13) ? rubber : seam;
      if (outer<1) return panel;
      if (outer>=6) return rubber;
      return cloth;
    },[[-823,38,41],[-762,39,40],[-723,42,43],[-714,43,44],[-653,50,53,-5],
      [-574,61,64,-10,side*3],[-529,62,66,-10,side*2],[-481,54,58,-3],
      [-438,52,57,3],[-400,57,63,7],[-367,57,60,4],[-342,58,62,1],
      [-285,64,74,1],[-210,74,83,3],[-148,82,92,2],[-74,89,101,-4],[0,91,107,-7],[57,66,79]],
      16,.96,(x,y,z)=>[x*legSize,y,z*legSize],[2,6,10,14]);
    for (let i=-1;i<=1;i++) block(knee,pad,0,-397+i*23,68-i*i*4,64-i*i*9,16,12);
    if (deep) {
      shell(leg,web,[[-197,83,91],[-157,88,96]],16);
      block(leg,panel,side*85,-165,0,38,137,96);
      block(leg,web,side*105,-137,0,9,39,90);
      block(leg,trim,side*111,-157,0,5,17,25);
    }
    // Foot pocket and heel clasp. The blade has a concave section with
    // two raised edge rails, a spine and a tapered swallow-tail notch.
    shell(foot,(i) => i===2 ? web : rubber,[[-193,49,22,25],[-146,61,33,27],
      [-75,56,44,17],[-49,55,47,13],[-19,48,54,1],[18,45,48],[47,40,42]],16,.78);
    pipe(foot,web,8,[[55,-61,15],[51,-60,-16],[33,-54,-34],[0,-52,-39],
      [-33,-54,-34],[-51,-60,-16],[-55,-61,15]],12,6);
    block(foot,alloy,side*53,-61,15,12,34,47);
    disc(foot,steel,side*61,-61,15,9,6,'x');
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
      if (j<2 || (j>=8 && j<=11) || j>=17) return i===1 ? trim : rubber;
      if (i===1 && (j===2 || j===7)) return tape;
      if (j===3 || j===6) return i<5 ? trim : seam;
      if (j===14 || j===15 || j===4 || j===5) return rubber;
      return pad;
    });
  }
  return finishSkin();
}
