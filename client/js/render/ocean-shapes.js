// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Original benthic and pelagic meshes. One indexed geometry per species, including
// markings, filaments and eyes. shape.x is the joint weight, shape.y the living light.
import * as THREE from 'three';
import { twilightGarden } from './twilight-garden.js';
import { ventColonies, pillowBasalt } from './vent-colonies.js';
import { gardenCorals } from './reef-models.js';
import { stream, vault, roof, soffit, ledgeY, rockColumn } from './ocean-habitat.js';

const TAU = Math.PI*2, {sin,cos} = Math;
const color = new THREE.Color();
class Skin {
  constructor() { this.p=[]; this.c=[]; this.a=[]; this.f=[]; }
  vertex(x,y,z,tone,weight=0,light=0,k=1) {
    color.setHex(tone);
    this.p.push(x,y,z); this.a.push(weight,light);
    this.c.push(color.r*k,color.g*k,color.b*k);
    return this.p.length/3-1;
  }
  join(a,b,loop=true) {
    for (let j=0;j<a.length-(loop?0:1);j++) {
      const k=(j+1)%a.length;
      this.f.push(a[j],a[k],b[j],a[k],b[k],b[j]);
    }
  }
  // Rows: [centre X,Y,Z, radius, colour, weight, glow, optional depth radius].
  pipe(rows,n=6) {
    let last;
    for (const [x,y,z,r,c,w,l,d=r] of rows) {
      const row=[];
      for (let i=0;i<n;i++) row.push(this.vertex(x+r*cos(i*TAU/n),y,z+d*sin(i*TAU/n),c,w,l));
      if (last) this.join(last,row);
      last=row;
    }
  }
  bulb(x,y,z,rx,ry,rz,c,l=0,w=0,n=6) {
    this.pipe([-1,-.55,.25,.82,1].map(t=>{
      const k=Math.sqrt(1-t*t);
      return [x,y+t*ry,z,rx*k,c,w,l,rz*k];
    }),n);
  }
  blade(a,b,c,d,tone,w=0,l=0) {
    this.join([this.vertex(...a,tone,0,l),this.vertex(...b,tone,0,l)],
      [this.vertex(...c,tone,w,l),this.vertex(...d,tone,w,l)],false);
  }
  mesh() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));
    g.setAttribute('shape',new THREE.Float32BufferAttribute(this.a,2));
    g.setIndex(this.f); g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
}

// Interrupted bedding planes follow the dive surface. The outer skirt is
// buried in the sand; inset seams stop short of the colony attachment sites.
export function ledge(lite,near=false) {
  const m=new Skin(), r=stream(41), n=near?144:lite?30:48;
  const profile={y:0,height:1};
  const crown=m.vertex(0,1,0,0x807950);
  let last;
  const rings=[.14,.28,.42,.55,.64,.68,.71,.735,.76,.8,.83,.855,.88,.9,.93,.96,1,1.04,1.09];
  // Preserve the original notches. Intermediate rings lift the visible
  // face of the ledge instead of increasing the hidden skirt resolution.
  const radii=[];
  for(const [i,end] of rings.entries()){
    const start=rings[i-1]??0;
    if(near && end<=1){
      const count=Math.ceil((end-start)*(end>.7?92:38));
      for(let k=1;k<count;k++)radii.push(start+(end-start)*k/count);
    }
    radii.push(end);
  }
  for(const radius of radii) {
    const row=[];
    const surface=ledgeY(profile,radius);
    const upper=Math.exp(-Math.pow((radius-.735)/.031,2));
    const lower=Math.exp(-Math.pow((radius-.88)/.027,2));
    for (let j=0;j<n;j++){
      const a=j*TAU/n, cut=sin(a*5)+.62*cos(a*9+.79*radius)+.35*sin(a*13);
      const bed=sin(3*a+1.8*radius)+.47*cos(7*a-radius);
      const notch=upper*(.65+.32*cos(3*a))+lower*(.67+.31*sin(5*a));
      const rad=radius*(1+.022*cut)-.048*notch;
      const y=surface+radius*(.029*bed+.027*cut+.012*sin(8*a+19*radius))-(radius>1?(radius-1)*23:0);
      const c=notch>.48?0x484139:y>.76?0x999253:y>.4?0x998870:0x69665a;
      row.push(m.vertex(rad*cos(a),y,rad*sin(a),c,0,0,.84+.085*cut+.079*bed-.4*notch));
    }
    if(last)m.join(last,row);
    else for(let j=0;j<row.length;j++)m.f.push(crown,row[(j+1)%row.length],row[j]);
    last=row;
  }
  // Low bosses grow into the slope with a broad root and a rolled outer edge.
  for(let i=0;i<16;i++){
    const a=i*2.4, radius=.57+.34*r(), w=.08+.095*r(), rise=.074+.083*r();
    const x=radius*cos(a), z=radius*sin(a), y=ledgeY(profile,radius);
    let lower;
    for(const [h,d,c] of [[-.42,.8,0x343734],[-.12,1,0x726556],[.01,.94,0x887860],
      [.63*rise,.76,0xa39377],[.91*rise,.41,0xa89779]]) {
      if(lite && d===.94)continue;
      const ring=[], sides=lite?7:12;
      for(let j=0;j<sides;j++) {
        const p=j*TAU/sides, swell=sin(3*p+a)+.59*cos(5*p-a);
        const k=w*d*(1+.106*swell), X=x+k*cos(p), Z=z+k*sin(p);
        const slope=ledgeY(profile,Math.hypot(X,Z))-y;
        ring.push(m.vertex(X,y+h+.58*slope+.021*d*swell,Z,c,0,0,.75+.11*swell+.18*h));
      }
      if(lower)m.join(ring,lower);
      lower=ring;
    }
    const cap=m.vertex(x,y+rise,z,0xa89779);
    for(let j=0;j<lower.length;j++)m.f.push(cap,lower[(j+1)%lower.length],lower[j]);
  }
  return m.mesh();
}

// Eelgrass: successive leaves emerge from a common sheath. The three
// cuts use the same seed per shoot and the same flexible centreline.
// Never bake a prevailing lean into a randomly rotated patch.
export function meadow(lite=false,close=false){
  const m=new Skin(),r=stream(497),ribbon=[];
  const sections=close?11:lite?4:7, rails=close?[-1,0,1]:[-1,1];
  const shoots=40, tone=new THREE.Color();
  const foot=new THREE.Color(0x06493e),green=new THREE.Color(0x22884f);
  const tips=[0x80bb62,0x9abe57,0x6db879,0xc2ad4f].map(c=>new THREE.Color(c));
  for(let i=0;i<shoots;i++){
    const a=i*2.39996+.58*r(), radius=Math.sqrt((i+r())/shoots)*.94;
    const x=radius*cos(a),z=radius*sin(a),axis=TAU*r();
    const stem=.31+.27*r(),leaves=i%2?3:4;
    for(let k=0;k<leaves;k++){
      const age=k/(leaves-1),theta=axis+2.54*k+.37*r();
      const dx=cos(theta),dz=sin(theta),seed=r();
      const h=stem*(.92+.19*r()-.35*age), width=.013+.013*r()+.004*age;
      const twist=2.06*(r()-.5),shade=.69+.36*r();
      const tip=tips[age>.65 && seed<.49?3:i%3];
      let prev;
      for(let j=-1;j<=sections;j++){
        const t=Math.max(0,j/sections),end=j===sections;
        const flex=h*t**1.68,roll=theta+1.57+twist*t+.17*sin(seed*6+4*t);
        const spread=.027+(.052+.149*age)*h*t**1.38;
        const sideRoll=.033*h*t*sin(5*t+theta);
        const cx=x+dx*spread-dz*sideRoll,cz=z+dz*spread+dx*sideRoll;
        const y=j<0?-.19:h*(t-(.04+.091*age)*t**4);
        const half=width*(.48+.62*sin(Math.PI*t)**.64)*(1-.53*t*t);
        tone.copy(foot).lerp(green,Math.min(1,t*2.1))
          .lerp(tip,THREE.MathUtils.smoothstep(t,.24+.38*seed,1));
        const row=[];
        for(const side of end?[0]:rails){
          const ridge=half*(.23-.42*side*side),b=half*side;
          const light=(.50+.56*Math.sqrt(t))*shade*(side===0?1.14:1+.09*side);
          row.push(m.vertex(cx+b*cos(roll)-ridge*sin(roll),y+.14*b*sin(theta+6*t),
            cz+b*sin(roll)+ridge*cos(roll),tone.getHex(),flex,.019*t,light));
          ribbon.push(side,t,seed);
        }
        if(end){
          for(let s=1;s<prev.length;s++)m.f.push(prev[s-1],prev[s],row[0]);
        }else if(prev)m.join(prev,row,false);
        prev=row;
      }
    }
  }
  const g=m.mesh();
  g.setAttribute('aRibbon',new THREE.Float32BufferAttribute(ribbon,3));
  return g;
}

// Face, soffit, mineral seam. These are pigments in the common outcrop
// shader, not light sources: the lamp and the local geology still decide
// what a diver sees. Columns cross the layers in more massive volcanic rock.
const strata={
  'Scallop hall':[0x988673,0x585c61,0xd7cca3],
  'Pillar hall':[0x60717b,0x414663,0x9fb7bd],
  'Arcade':[0x8a6e5b,0x523f48,0xd69b69],
  'Crosscut':[0x786a79,0x433956,0xac94ae],
  'Lava tube':[0x514548,0x39313d,0xbf7846],
  'Rift':[0x4f596f,0x343849,0x92acb7]
};

// Triangulate the union once, rather than interpenetrating tubes. Clip
// each triangle first at the lip, then at the cave wall. The clipped
// contours share their vertical columns even where three surfaces meet.
// The only free boundary is a skirt buried below the entire trench.
function incisedSkin(s) {
  const m=new Skin(), seam=new Map(), phase=s.phase*TAU;
  const rock=strata[s.variant], columns=s.variant==='Rift'||s.variant==='Lava tube';
  const cap=rock?6:5, toe=cap+(rock?8:7);
  let serial=0;
  function sample(u,v){
    return {id:serial++,u,v,...rockColumn(s,u,v)};
  }
  function crossing(a,b,key){
    const id=Math.min(a.id,b.id)*65536+Math.max(a.id,b.id)+(key==='cover'?0:2**32);
    let p=seam.get(id);
    if(p)return p;
    const t=a[key]/(a[key]-b[key]);
    p=sample(a.u+(b.u-a.u)*t,a.v+(b.v-a.v)*t);
    p[key]=0;
    if(!a.cover && !b.cover)p.cover=0;
    seam.set(id,p);
    return p;
  }
  function clip(poly,key,sign){
    const out=[];
    let a=poly[poly.length-1];
    for(const b of poly){
      if(a[key]*b[key]<0)out.push(crossing(a,b,key));
      if(sign*b[key]>=0)out.push(b);
      a=b;
    }
    return out;
  }
  // A few offset strata carry the broad relief. Finer pitting comes from
  // the terrain's own world-space outcrop material and near-eye refinement.
  function vertex(p,i){
    const strip=p.strip ??= [];
    if(strip[i]!=null)return strip[i];
    const {u,v,top,ceiling}=p;
    const f=i<=cap?i/cap:(i-cap)/(toe-cap);
    // Keep the last row buried even below the deepest portal scour.
    const y=i<=cap?top+(ceiling-top)*f:ceiling-(rock?28:23)*f;
    const tilt=.24*u+.17*v+phase;
    const band=sin(2.22*y+tilt+.47*cos(.7*v+.3*u));
    const fold=cos(.86*u-.57*v+.61*y+.43*band);
    let wash=.085*fold+.071*band;
    let tone=i===0?0x827e73:i<cap?0x666364:i===cap?0x3c4050:0x4e4d55;
    let light=.91+.13*fold+.09*band-.19*Math.max(0,-band)**4;
    if(rock && i>0){
      // Warp the exposed courses, but pin the contact contours at both
      // ends. A joint darkens where it cuts under the harder ledge.
      const course=columns?cos(1.47*u+.83*v+.09*y+phase):
        sin(1.32*y+.61*tilt+.84*cos(.33*u+.26*v));
      const joint=Math.max(0,-course)**4;
      const vein=Math.max(0,course)**3;
      wash=.54*wash+.079*course-.067*joint;
      tone=vein>.71?rock[2]:i===cap?rock[1]:rock[0];
      light*=.91+.21*vein-.39*joint;
    }
    const r=i===0||i===cap||i===toe?0:1;
    const x=v+r*(.071*sin(.39*v+phase+y)+wash);
    const z=u+r*(.096*cos(.62*u+.57*y)-.57*wash);
    strip[i]=m.vertex(x,y-s.y,z,tone,0,0,light);
    return strip[i];
  }
  function wall(a,b,start,stop){
    for(let i=start;i<stop;i++){
      const l=vertex(a,i),r=vertex(b,i),lo=vertex(a,i+1),ro=vertex(b,i+1);
      m.f.push(l,lo,r,r,lo,ro);
    }
  }
  function face(poly,open){
    const a=poly[0];
    for(let i=2;i<poly.length;i++){
      const b=poly[i-1],c=poly[i];
      m.f.push(vertex(a,0),vertex(b,0),vertex(c,0));
      if(open)m.f.push(vertex(a,cap),vertex(c,cap),vertex(b,cap));
    }
    for(let i=0;i<poly.length;i++){
      const p=poly[i],q=poly[(i+1)%poly.length];
      if(!p.cover && !q.cover)wall(p,q,0,open?cap:toe);
      else if(open && !p.bank && !q.bank)wall(q,p,cap,toe);
    }
  }
  function triangle(a,b,c){
    if(Math.max(a.cover,b.cover,c.cover)<=0)return;
    const poly=clip([a,b,c],'cover',1);
    face(clip(poly,'bank',1),true);
    face(clip(poly,'bank',-1),false);
  }
  let prev;
  for(let j=-25;j<=25;j++){
    const row=[];
    for(let k=-25;k<=25;k++){
      const i=row.length;
      row.push(sample(j*1.5,k*1.5));
      if(prev && i){
        triangle(prev[i-1],row[i-1],row[i]);
        triangle(prev[i-1],row[i],prev[i]);
      }
    }
    prev=row;
  }
  return m.mesh();
}

// Fold the strata back along the inside of the tunnel. Both the cross-section
// and the rolled ends follow the collision vault, including the buried spine.
export function cavernSkin(s) {
  if(s.levels)return incisedSkin(s);
  const m=new Skin(), phase=stream(s.id)()*TAU;
  // Buried caves have 24 survey intervals. Hit every knot of the fault
  // spine exactly; spend the remaining vertices along the taller drops.
  const steps=s.buried?24:s.mega?36:30, lip=8;
  const span=s.buried?16:14, walls=s.buried?14:s.mega?9:8;
  function profile(u,t,bevel) {
    const rib=vault(s,u), row=[];
    const q=u*(s.mega?.58:1.84)+phase, scale=s.mega?1.65:1;
    for(let j=-span-walls;j<=span+walls;j++) {
      // Quadratic fillet between the parabolic crown and the upright wall.
      // Spend more samples on the shoulder without widening the passage.
      const k=Math.abs(j)-span, turn=Math.max(0,Math.min(1,(k+2)/4));
      const a=1+Math.min(0,k+2)/span-2*(1-turn)**2/span;
      const side=(2*turn*turn+Math.max(0,k-2))/walls;
      const sign=Math.sign(j), out=sign*a*rib.edge, inside=sign*a*rib.width;
      const top=roof(rib,out), arch=soffit(rib,inside);
      const v=inside+(out-inside)*t;
      const y=(arch+(top-arch)*t)*(1-side)+s.toe*side;
      // The same relief travels around each return. Keep the crown close to
      // the sampler; spend most of the displacement on the exposed walls.
      const seam=.82*j+.74*sin(.8*q)+.43*cos(1.57*q-.42*j);
      const flute=cos(1.48*q+.27*j+.74*sin(seam));
      const groove=Math.max(0,sin(seam))**4;
      const cut=.51*flute-.58*groove+.34*sin(q+.47*j);
      const shoulder=Math.min(1,side*5);
      const x=v+sign*shoulder*scale*(.19*cut+.077*cos(.7*q+j*.3));
      const h=y-s.y+(.084+.065*shoulder)*cut;
      const z=u-bevel*Math.sign(u)*(.29+.079*cos(.74*j+phase)+.052*cut);
      const c=t>.9?(side?0x44636c:0x597873):t>.58?0x426071:t>.24?0x374761:0x282946;
      const light=(.93+.15*flute-.24*groove+.11*cos(q+.6*j))*(.58+.42*t);
      row.push(m.vertex(x,h,z,c,0,0,light));
    }
    return row;
  }
  let first,last;
  function add(row) {
    if (!first) first=row;
    if (last) m.join(row,last,false);
    last=row;
  }
  for(const direction of [1,-1]) {
    for(let i=0;i<=steps;i++) {
      // Set the end ribs back for the bevel, even on the shortest tunnels.
      const edge=i===0||i===steps;
      const halfLength=edge||s.mega?s.length:s.length-.32;
      add(profile(direction*halfLength*(2*i/steps-1),(1+direction)/2,edge?1:0));
    }
    for(let i=1;i<lip;i++) {
      const angle=Math.PI*i/lip;
      add(profile(direction*s.length,(1+direction*cos(angle))/2,1-sin(angle)));
    }
  }
  m.join(first,last,false);
  return m.mesh();
}

// A loft down the spine, with a different silhouette, banding and fin plan
// for each species. Local forward is +Z; the tail bends round the spine.
function fish(type) {
  const m=new Skin(), sail=type==='sun', eel=type==='streamer', long=type==='hunter'||eel;
  const [back,belly,fin,bar]={
    sun:[0xff7b1a,0xffdf4b,0xff9322,0xfff6cb], blue:[0x172eb6,0x26cdff,0xfddd40,0x1f214d],
    dart:[0x118878,0x9cf9dc,0x6affbe,0x148e9a], hunter:[0x324b75,0xcedfde,0xe07239,0x25314d],
    scout:[0xb63887,0xff8f69,0x76f7bb,0xffb034], streamer:[0x6228ac,0x3bafe0,0xff6493,0x6aefff]
  }[type];
  const h=eel?.07:long?.108:sail?.263:type==='dart'?.11:.177, w=long?.068:.094;
  let last;
  const rings=eel?34:13;
  for (let j=0;j<=rings;j++) {
    const t=j/rings,z=.5-t*.93, d=Math.sin(Math.pow(t,.73)*Math.PI)**.61*(.91+.27*cos(t*3))+.036;
    const row=[], stripe=eel?j%4===3:sail?j===3||j===7||j===10:type!=='dart' && j===8;
    for (let i=0;i<9;i++) {
      const a=i*TAU/9, y=cos(a);
      const c=stripe?bar:y>.44?back:y<-.5?0xe6f5e4:belly;
      row.push(m.vertex(sin(a)*w*d,y*h*d,z,c,0,eel&&stripe?1.2:.045));
    }
    if(last)m.join(last,row);
    last=row;
    if (eel && j>1) m.blade([0,h*d,z],[0,h*d,z+.028],[0,h*d+.034,z-.02],[0,h*d+.024,z+.006],fin,1,.7);
  }
  for(const k of [-1,1]) {
    const eye=eel?.012:.027, ex=k*w*.83;
    m.bulb(ex,h*.17,.357,eye*.84,eye*1.35,eye*1.35,0xffe8a1,.23,0,7);
    m.bulb(ex+k*eye*.42,h*.17,.36,eye*.86,eye,eye,0x060d25,0,0,7);
    m.blade([0,0,-.37],[0,k*h*.26,-.38],[0,.018*k,-.54],[0,k*h*1.13,-.66],fin,1,.22);
    m.blade([k*w,0,.23],[k*w,-h*.38,.18],[k*w*1.98,-h*.57,.02],[k*w*1.5,-h*.61,-.09],fin,1,.15);
    if (!eel) m.blade([0,.6*h*k,.24],[0,.42*h*k,-.31],[0,h*1.46*k,.07],[0,h*k*(sail?1.3:.62),-.4],back,.55,.1);
  }
  return m.mesh();
}

function ray() {
  const m=new Skin();
  for(const k of [-1,1]) {
    let last;
    for(let j=0;j<=12;j++) {
      const t=j/12,x=t*.76*k,z=.36-t*.64,w=.64*(1-t**1.5)+.01;
      const row=[];
      for (let i=0;i<9;i++) {
        const a=i*TAU/9;
        row.push(m.vertex(x,sin(a)*.084*(1-t)**2,z-w*(1-cos(a))*.5,
          i===0?0x69ebeb:i>4?0xadcdd7:0x142b52,t**1.26,i===0?.34:0));
      }
      if(last)m.join(last,row);
      last=row;
      if(j>1 && j<10)for(let i=0;i<3;i++)
        m.bulb(x,.084*(1-t)**2,z-w*(.18+.26*i+.04*sin(j)),.014,.009,.019,0x92eaff,.47,t**1.26,4);
    }
    m.bulb(k*.089,.065,.205,.038,.037,.049,0x14294a,.02);
    m.bulb(k*.1,.077,.227,.018,.013,.021,0xfcca71,.36);
    m.bulb(k*.084,-.018,.327,.044,.047,.12,0x193049);
  }
  for(let i=0;i<7;i++) m.blade([-.022,0,-.23-.13*i],[.022,0,-.23-.13*i],
    [-.018,0,-.36-.13*i],[.018,0,-.36-.13*i],0x142947);
  return m.mesh();
}

function jelly() {
  const m=new Skin(),r=stream(21);
  m.pipe([[0,.08,0,0,0xffb074,.25,.65],[0,-.052,0,.275,0xe487fa,.62,.45],
    [0,-.065,0,.367,0x70f9fe,.62,.72],[0,-.012,0,.43,0x84a4ff,1,.53],
    [0,.145,0,.383,0x7650d6,.7,.22],[0,.28,0,.264,0xb348db,.26,.25],
    [0,.35,0,.135,0xeb8fff,.13,.34],[0,.37,0,0,0xffdac7,0,.65]],20);
  m.bulb(0,.058,0,.23,.18,.23,0xffbe72,1.1);
  for (let i=0;i<14;i++) {
    const a=i*TAU/14,x=.23*cos(a),z=.23*sin(a),l=.48+r()*.76,rows=[];
    for(let j=0;j<8;j++)rows.push([x+.033*cos(j+i),-.01-j*.126*l,z+.04*sin(j+i),.023-j*.002,
      i%3?0x79eaff:0xff96eb,.65,.51]);
    m.pipe(rows,4);
  }
  return m.mesh();
}

function crab() {
  const m=new Skin();
  m.bulb(0,.24,0,.42,.195,.314,0xe75328,.04,0,10);
  for (const k of [-1,1]) {
    m.bulb(.155*k,.416,.202,.06,.092,.06,0xffb342);
    m.bulb(.155*k,.435,.234,.051,.056,.044,0x1b1636);
    for(let i=0;i<4;i++) {
      const z=i*.14-.26,x=(i===1||i===2?.63:.55)*k;
      m.pipe([[.24*k,.18,z,.081,0xc83a36],[x,.265,z*1.53,.065,0xff8848,.46],
        [x*1.27,0,z*2,.014,0xffbc52,1]],5);
    }
    m.bulb(.387*k,.253,.32,.148,.13,.175,0xff672a,.05,.24);
    m.bulb(.394*k,.34,.465,.086,.062,.156,0xffba58,.17,.46);
    m.bulb(.35*k,.19,.446,.093,.043,.147,0xffd284,.08,.35);
  }
  return m.mesh();
}

function squid() {
  const m=new Skin();
  m.pipe([[0,-.12,0,.13,0x353a89],[0,.05,0,.218,0x7141d0],[0,.19,0,.16,0x69fbdd,0,.7],
    [0,.39,0,.146,0x36359a],[0,.62,0,.01,0xff8ad3,0,.65]],10);
  for(const s of [-1,1]) {
    m.blade([s*.12,.14,0],[0,.59,0],[s*.34,.28,0],[s*.23,.46,0],0xe773e7,1,.32);
    m.bulb(s*.152,.06,.106,.091,.095,.088,0x7cfff9,.7);
    m.bulb(s*.163,.07,.161,.068,.062,.052,0x110429);
  }
  for(let i=0;i<9;i++) {
    const x=.1*cos(i*.7),z=.1*sin(i*.7);
    m.pipe([[x,0,z,.054,0x5723ab],[x*1.8,-.23,z*1.8,.039,0xad4dd3,.42],
      [x*1.36,-.49-.16*cos(i*3),z*1.36,.011,0x53ffea,1,.54]],5);
  }
  return m.mesh();
}

export function benthicShapes(lite) {
  return {basalt:pillowBasalt(lite), meadow:meadow(lite), ...ventColonies(lite), ...twilightGarden(lite)};
}
export function reefShapes(lite=false) {
  const models = {...benthicShapes(lite), ...gardenCorals(), ledge:ledge(lite),
    ray:ray(), jelly:jelly(), crab:crab(), squid:squid()};
  for(const name of ['blue','sun','dart','scout','hunter','streamer'])models[name]=fish(name);
  return models;
}
