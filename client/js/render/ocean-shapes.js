// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Original benthic and pelagic meshes. One indexed geometry per species, including
// markings, filaments and eyes. shape.x is the joint weight, shape.y the living light.
import * as THREE from 'three';
import { stream, vault, roof, soffit, ledgeY } from './ocean-habitat.js';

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

function stone() {
  const m = new Skin(), r = stream(781);
  let last;
  for (const [y,d,c] of [[-.56,.64,0x203444],[-.19,1,0x324953],[.16,.94,0x476064],[.33,.63,0x5a7770],[.41,0,0x628477]]) {
    const row=[];
    for (let j=0;j<10;j++) {
      const a=j*TAU/10, w=d*(.85+r()*.28);
      row.push(m.vertex(cos(a)*w,y+d*r()*.14,sin(a)*w*.86,c,0,0,.52+r()*.66));
    }
    if (last) m.join(last,row);
    last=row;
  }
  return m.mesh();
}

function antlers(fire) {
  const m=new Skin(), r=stream(fire?312:257);
  const stem=fire?0xb12948:0x51279f, mid=fire?0xff6238:0xbf59ff, tip=fire?0xffdd83:0xffabf3;
  function branch(x,y,z,a,h,tier) {
    const d=(.3+r()*.68)*h, dx=d*cos(a), dz=d*sin(a), w=h*.17;
    const b=[x+dx,y+h,z+dz];
    m.pipe([[x,y-.04,z,w,stem,.07*y],[x+dx*.8,y+.44*h,z+dz*.8,w*.84,mid,.08*y,.04],
      [...b,w*.49,mid,.13*y,.11],[b[0],b[1]+w,b[2],w*.34,tip,.2*y,.48],
      [b[0],b[1]+w*1.36,b[2],0,tip,.2*y,.6]],5);
    if (tier) for (let i=0;i<3;i++) branch(x+dx*.78,y+h*(.45+i*.17),z+dz*.78,a+i*2.1+.5,h*(.57+r()*.18),tier-1);
  }
  for (let i=0;i<5;i++) branch(0,0,0,i*1.26,.36+r()*.43,i<2?2:1);
  return m.mesh();
}

// Scalloped, fluted cups with a luminous growing lip; the large gold ones release air.
function cups(type) {
  const m=new Skin(), r=stream(178+type);
  const [foot,body,rim] = [[0x06444b,0x10bfaa,0xbaffa0],[0x952c43,0xf87a23,0xfff193],
    [0x251563,0x5750ed,0x65faff]][type];
  for (let i=0;i<6;i++) {
    const x=i?.38*cos(i*1.26):0,z=i?.38*sin(i*1.26):0,h=i?.42+.55*r():1.16,w=.1+.12*r();
    let last;
    for (const [t,d,c,l] of [[-.16,.45,foot,0],[.42,.96,body,.03],[.81,.78,body,.1],[.98,1.17,rim,.58],
      [1,.88,rim,.76],[.84,.63,foot,.03],[.57,0,0x061023,0]]) {
      const row=[];
      for (let j=0;j<9;j++) {
        const a=j*TAU/9;
        row.push(m.vertex(x*(1+t*.32)+d*w*cos(a),h*t+.032*sin(3*a+i),z*(1+t*.32)+d*w*sin(a),c,t*.18,l));
      }
      if (last) m.join(last,row);
      last=row;
    }
  }
  return m.mesh();
}

function whorl() {
  const m=new Skin();
  for (let i=0;i<5;i++) {
    const w=.88-i*.115, h=.13+i*.145;
    let last;
    for (const [d,y,c,l] of [[0,-.09,0x4f2442,0],[.83,.02,0xc64461,.02],[1,.09,0xffad7d,.31],
      [.94,.12,0xffcc71,.28],[.7,.07,0xf8733d,.05],[0,.02,0xd3424d,0]]) {
      const row=[];
      for (let j=0;j<22;j++) {
        const a=j*TAU/22,k=w*d*(1+.12*cos(5*a+i)+.07*sin(a*3+i));
        row.push(m.vertex(.13*sin(i*4)+k*cos(a),h+y+k*(.1*sin(a*4)+.13*sin(a+i)),.17*cos(i)+k*sin(a),c,k*.14,l));
      }
      if(last)m.join(last,row);
      last=row;
    }
  }
  return m.mesh();
}

function fronds(long) {
  const m=new Skin(), r=stream(132);
  for (let i=0;i<(long?4:14);i++) {
    const a=i*2.4,h=.46+r()*.57,dx=cos(a)*.33,dz=sin(a)*.33, twist=r()*5;
    let last;
    for (let j=0;j<=(long?15:5);j++) {
      const t=j/(long?15:5), y=t*h, k=long?.11+.28*sin(t*6+twist)+.43*t:t*t;
      const x=dx*k, z=dz*k, w=(long?.029:.057)*(.13+sin(Math.PI*t)**.54);
      const b=a+t*twist, c=t<.18?0x09544b:t<.55?0x1b8756:t<.86?0x78ad42:0xbcca5a;
      const row=[-1,0,1].map(q=>m.vertex(x+cos(b)*w*q,y+Math.abs(q)*.014*sin(j*2),z+sin(b)*w*q+(q?0:.011),c,y*y*(long?1:.34),t**5*.15,q?1:.55));
      if (last) m.join(last,row,false);
      if (long && j>1 && j<15) {
        const s=j%2?1:-1, u=cos(b)*s,v=sin(b)*s, length=.11+.13*r();
        let leaf;
        for (let l=0;l<=5;l++) {
          const f=l/5,q=.032*sin(Math.PI*f),curl=.025*sin(f*5);
          const row=[-1,1].map(edge=>m.vertex(x+u*f*length+v*(curl+q*edge),y+.103*f+.016*sin(f*4)+q*edge*.28,
            z+v*f*length-u*(curl+q*edge),c,y*y+.24*f,.034,.88+edge*.14));
          if(leaf)m.join(leaf,row,false);
          leaf=row;
        }
      }
      last=row;
    }
  }
  return m.mesh();
}

function crown() {
  const m=new Skin(), r=stream(978);
  m.bulb(0,.11,0,.52,.26,.52,0x503a98);
  for (let j=0;j<27;j++) {
    const a=2.4*j,k=.15+.22*r(),h=.38+r()*.34, x=k*cos(a),z=k*sin(a);
    m.pipe([[x,.11,z,.07,0x353790],[x*1.42,h*.7,z*1.42,.039,0x418cce,.5,.14],
      [x*1.68,h,z*1.68,.06,0x50efed,1,.8],[x*1.68,h+.07,z*1.68,0,0xd1fff3,1,1.55]],5);
  }
  return m.mesh();
}

// Broad broken shelves fade into a skirt beneath the sand.
function ledge() {
  const m=new Skin(), r=stream(41);
  let last;
  for(const radius of [0,.24,.42,.56,.71,.75,.85,.88,.96,1,1.06,1.09]) {
    const row=[];
    for (let j=0;j<24;j++){
      const a=j*TAU/24,rad=radius*(1+.033*sin(a*5)+.019*cos(a*9));
      const surface=ledgeY({y:0,height:1},radius);
      const y=surface+radius*(.069*r()+.03*sin(4*a))-(radius>1?(radius-1)*23:0);
      const c=radius===.75||radius===.88?0x234452:y>.7?0x547e62:y>.4?0x44606b:0x4c6472;
      row.push(m.vertex(rad*cos(a),y,rad*sin(a),c,0,0,.65+r()*.53));
    }
    if(last)m.join(last,row);
    last=row;
  }
  return m.mesh();
}

function meadow(){
  const m=new Skin(),r=stream(497);
  for(let i=0;i<112;i++){
    const a=i*2.4,d=Math.sqrt(r()),x=d*cos(a),z=d*sin(a),h=.16+.31*r();
    const w=.014+.024*r(), u=w*cos(i),v=w*sin(i);
    const foot=0x095747,tip=i%4?0x60a957:0xb0d55c;
    const start=[m.vertex(x-u,-.17,z-v,foot),m.vertex(x+u,-.17,z+v,foot)];
    const mid=[m.vertex(x-u+.047,h*.47,z-v,foot,.32),m.vertex(x+u+.047,h*.47,z+v,tip,.32)];
    const end=m.vertex(x+.19,h,z+.084*cos(i),tip,1);
    m.join(start,mid,false);m.f.push(mid[0],mid[1],end);
  }
  return m.mesh();
}

// Fold the strata back along the inside of the tunnel. At either mouth the two
// surfaces meet in a weathered, bevelled lip, not a flat cut end.
export function cavernSkin(s) {
  const m=new Skin(), r=stream(s.id);
  function profile(u, t, bevel) {
    const rib=vault(s,u), row=[];
    for(let j=-18;j<=18;j++) {
      const a=Math.min(1,Math.abs(j/11)), sign=Math.sign(j), side=Math.max(0,(Math.abs(j)-11)/7);
      const out=sign*a*rib.edge, inside=sign*a*rib.width;
      const top=roof(rib,out), arch=soffit(rib,inside);
      const v=inside+(out-inside)*t, z=u-bevel*Math.sign(u)*(.22+.23*cos(.74*j)+r()*.29);
      const y=(arch+(top-arch)*t)*(1-side)+s.toe*side;
      const bump=(r()-.5)*.22 + .09*sin(2*u+j*.54);
      const strata=s.mega ? .26*cos(u*.58+j*.7)+.33*sin(u*.89+j*.13) : 0;
      const c=t>.9?(side?0x44636c:0x597873):t>.58?0x426071:t>.24?0x374761:0x282946;
      const k=(.76+.29*sin(.85*j+cos(u*.86))+r()*.29)*(.58+.42*t);
      row.push(m.vertex(v+(bump+strata)*sign*(side?.9:.22),y-s.y+bump+strata,z,c,0,0,k));
    }
    return row;
  }
  let first,last;
  function add(row) {
    if (!first) first=row;
    if (last) m.join(last,row,false);
    last=row;
  }
  for (let i=0;i<=24;i++) add(profile(s.length*(i/12-1),1,i===0||i===24?1:0));
  for (let i=1;i<6;i++) add(profile(s.length,i/(-6)+1,.7-.6*sin(Math.PI*i/6)));
  for (let i=24;i>=0;i--) add(profile(s.length*(i/12-1),0,i===0||i===24?.74:0));
  for (let i=1;i<6;i++) add(profile(-s.length,i/6,.7-.6*sin(Math.PI*i/6)));
  m.join(last,first,false);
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

// Mineral vents and organ crystals. The chimney throat goes back down inside
// the rim so the opening remains visible from overhead.
function spires(hot){
  const m=new Skin(),r=stream(833);
  for(let j=0;j<7;j++){
    const a=j*2.4,b=j?.4+.41*r():0,x=b*cos(a),z=b*sin(a);
    const h=j?.24+.55*r():1,w=j?.14+.24*r():.44;
    if(hot) {
      m.pipe([[x,-.32,z,w*1.3,0x201634],[x,.18*h,z,w,0x523240],
        [x*1.15,.52*h,z*1.15,w*.64,0x22192e],[x*1.17,.58*h,z*1.17,w*.79,0x8b3620],
        [x*1.18,.84*h,z*1.18,w*.57,0x373340],[x*1.2,.96*h,z*1.2,w*.48,0xef4a08,0,.8],
        [x*1.2,h,z*1.2,w*.39,0xffc143,0,1.72],[x*1.2,.91*h,z*1.2,0,0xff3b06,0,3.1]],8);
    } else {
      m.pipe([[x,-.25,z,w,0x151a36],[x,.27*h,z,w,0x242352],
        [x*1.5,h*.83,z*1.5,w*.54,0x6445d5,0,.32],[x*1.58,h,z*1.58,0,0x97fcff,0,1.12]],5);
    }
  }
  return m.mesh();
}
function veil(){
  const m=new Skin(),r=stream(321);
  for(let i=0;i<9;i++){
    let prior;
    const a=i*2.4, h=.66+r()*.34, f=2+r()*6;
    for(let j=0;j<=27;j++){
      const t=j/27,y=h*t-.04,w=(.038+.197*Math.sin(Math.PI*t)**.57)*(1+.19*sin(44*t+i));
      const b=a+3*t, x=cos(a)*(.41+.47*t)+.43*sin(a+t*f),z=sin(a)*(.4+.65*t)+.63*cos(i+4*t);
      const row=[-1,0,1].map(k=>m.vertex(x+cos(b)*w*k,y+Math.abs(k)*.002*sin(48*t),z+sin(b)*w*k+(k?0:.046),
        !k?0x70d396:t<.22?0x084741:t<.84?0x09a079:0xe6c05e,t*t,.02+t*t*(k?.09:.25),k?.81:1.1));
      if(prior)m.join(prior,row,false);
      prior=row;
    }
    for(let j=1;j<8;j++){
      const t=j/8;
      m.bulb(cos(a)*(.41+.47*t)+.43*sin(a+t*f),h*t-.04,sin(a)*(.4+.65*t)+.63*cos(i+4*t),
        .045,.0035,.045,0xacf975,.68,t*t,4);
    }
  }
  return m.mesh();
}
export function reefShapes() {
  const models = {smoker:spires(true),spire:spires(false),veil:veil(),stone:stone(), ledge:ledge(), meadow:meadow(), coral:antlers(true), lace:antlers(false), shelf:whorl(),
    pipe:cups(0), spring:cups(1), bell:cups(2), grass:fronds(false), kelp:fronds(true),
    polyp:crown(), ray:ray(), jelly:jelly(), crab:crab(), squid:squid()};
  for(const name of ['blue','sun','dart','scout','hunter','streamer'])models[name]=fish(name);
  return models;
}
