// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Replacement reef assets: real branching tubes, lobed boulders, thick shelves and hollow sponges on broken
// limestone. No cards, flattened fan ellipsoids, emissive/neon palette or downloaded meshes. Instanced near/far LODs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const TAU = Math.PI * 2;
const wave = (x,y,z,s) => Math.sin(x*4.3+s)*Math.sin(y*3.7+s*.7)*Math.cos(z*4.9-s*.4);
const random = seed => { let a=seed; return () => {a=(Math.imul(a,1664525)+1013904223)>>>0;return a/4294967296;}; };
class Colony {
  constructor(near,seed) { this.near=near;this.r=random(seed);this.parts=[]; }
  add(g,hex,tint=1) {
    g.deleteAttribute('uv');g.computeVertexNormals();
    const p=g.attributes.position,n=g.attributes.normal,c=new THREE.Color(hex),colors=new Float32Array(p.count*3),flags=new Float32Array(p.count);
    for(let i=0;i<p.count;i++){
      const shade=.72+.22*Math.max(0,n.getY(i))+.06*wave(p.getX(i)*3,p.getY(i)*3,p.getZ(i)*3,2);
      colors.set([c.r*shade,c.g*shade,c.b*shade],i*3);flags[i]=tint;
    }
    g.setAttribute('color',new THREE.BufferAttribute(colors,3));g.setAttribute('aTint',new THREE.BufferAttribute(flags,1));this.parts.push(g);
  }
  mound(x,y,z,rx,ry,rz,color,seed=1,detail=1) {
    const g=new THREE.SphereGeometry(1,this.near?Math.round(20*detail):8,this.near?Math.round(12*detail):5),p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const a=p.getX(i),b=p.getY(i),c=p.getZ(i),shape=1+.1*wave(a,b,c,seed)+.035*wave(a*2.7,b*2.7,c*2.7,seed+3);
      p.setXYZ(i,x+a*rx*shape,y+b*ry*shape,z+c*rz*shape);
    }
    this.add(g,color);
  }
  foundation() {
    for(let i=0;i<4;i++){
      const a=i*2.4+.3,d=i? .3+this.r()*.28:0;
      this.mound(Math.cos(a)*d,-.08+this.r()*.12,Math.sin(a)*d,.34+this.r()*.28,.22+this.r()*.19,.35+this.r()*.24,['#706e60','#807965','#726e5b'][i%3],i+5,.65);
    }
  }
  branch(points,radius,color,tip=true) {
    const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),rows=this.near?5:2,sides=this.near?6:4;
    const g=new THREE.TubeGeometry(curve,rows,radius,sides,false),p=g.attributes.position;
    for(let i=0;i<=rows;i++){
      const t=i/rows,c=curve.getPointAt(t),scale=1-.65*t;
      for(let j=0;j<=sides;j++){const q=i*(sides+1)+j;p.setXYZ(q,c.x+(p.getX(q)-c.x)*scale,c.y+(p.getY(q)-c.y)*scale,c.z+(p.getZ(q)-c.z)*scale);}
    }
    this.add(g,color);
    if(tip){const p=points.at(-1);this.mound(...p,radius*.37,radius*.42,radius*.37,'#bbb092',2,.35);}
  }
  finish(kind) {
    const g=mergeGeometries(this.parts,false);for(const p of this.parts)p.dispose();
    g.computeBoundingBox();g.computeBoundingSphere();g.name='reef-v3-'+kind+(this.near?'-near':'-far');return g;
  }
}
function branchCoral(near) {
  const b=new Colony(near,913);b.foundation();
  for(let i=0;i<(near?7:5);i++){
    const a=i*2.399,d=.12+b.r()*.35,h=.62+b.r()*.35,x=Math.cos(a)*d,z=Math.sin(a)*d;
    const mid=[x*.9,.35,z*.9],end=[x+Math.cos(a)*.25,h,z+Math.sin(a)*.25];
    b.branch([[x,.05,z],mid,end],.065,'#948568',false);
    for(const s of [-1,1]){const angle=a+s*.7,e=[end[0]+Math.cos(angle)*.32,end[1]+.28+b.r()*.2,end[2]+Math.sin(angle)*.32];b.branch([end,[end[0]+Math.cos(angle)*.15,end[1]+.2,end[2]+Math.sin(angle)*.15],e],.035,'#a69976');}
  }
  return b.finish('branch');
}
function brainCoral(near) {
  const b=new Colony(near,933);b.foundation();
  b.mound(-.1,.36,0,.73,.62,.65,'#847b56',4,1.3);
  b.mound(.55,.22,.38,.37,.37,.41,'#797a56',9,.9);
  if(near)for(let i=0;i<5;i++){const a=i*2.4;b.mound(Math.cos(a)*.52,.1,Math.sin(a)*.55,.22,.19,.2,'#8c8065',i);}
  return b.finish('brain');
}
function tableCoral(near) {
  const b=new Colony(near,953);b.foundation();
  for(let i=0;i<3;i++){
    const x=i===0?0:Math.cos(i*2.5)*.42,z=i===0?0:Math.sin(i*2.5)*.42,y=.5+i*.28,R=.78-i*.16;
    b.branch([[x*.4,.05,z*.4],[x*.7,y*.55,z*.7],[x,y,z]],.1,'#7b755d',false);
    // Thick lobed shelves with curved upper/undersides and a visible stony lip, not flat disks.
    b.mound(x,y,z,R,.13+i*.015,R*.85,['#8d8866','#918567','#9a8d70'][i],i+14,1.1);
    if(near)for(let j=0;j<9;j++){const a=j*2.4,d=R*(.25+.6*b.r());b.mound(x+Math.cos(a)*d,y+.1,z+Math.sin(a)*d*.85,.045,.085,.045,'#aa9d7d',j,.35);}
  }
  return b.finish('table');
}
function fanCoral(near) {
  const b=new Colony(near,973);b.foundation();
  // Open, three-dimensional gorgonian branches: water and light pass BETWEEN them.
  for(let k=0;k<2;k++){
    const rot=k*1.35+.3,x=(k-.5)*.42,z=(k-.5)*.28,root=[x,.1,z],joint=[x,.5,z];
    b.branch([root,[x-.03,.3,z+.04],joint],.055,'#776453',false);
    for(let j=0;j<(near?9:6);j++){
      const a=-1.05+j*2.1/((near?9:6)-1),spread=Math.sin(a)*.63,h=.64+Math.cos(a)*.7;
      const end=[x+Math.cos(rot)*spread,h,z+Math.sin(rot)*spread+.14*Math.sin(j*1.7)];
      b.branch([joint,[x+Math.cos(rot)*spread*.55,.8,z+Math.sin(rot)*spread*.55],end],.022,'#927763');
      if(near){const m=[(joint[0]+end[0])*.5,.85,(joint[2]+end[2])*.5];b.branch([m,[end[0]+.06,1.05,end[2]-.1],[end[0]+.12,end[1]-.08,end[2]-.17]],.012,'#a18a70');}
    }
  }
  return b.finish('fan');
}
function tubeCoral(near) {
  const b=new Colony(near,993);b.foundation();
  for(let i=0;i<(near?6:4);i++){
    const a=i*2.4,d=.18+b.r()*.35,x=Math.cos(a)*d,z=Math.sin(a)*d,h=.6+b.r()*.8,R=.09+b.r()*.075;
    const profile=[[R*.65,.03],[R*.95,h*.35],[R*1.15,h*.8],[R,h],[R*.63,h],[R*.55,h-.2],[0,h-.28]].map(p=>new THREE.Vector2(...p));
    const g=new THREE.LatheGeometry(profile,near?12:7);g.translate(x,0,z);b.add(g,['#8b7156','#8f7e61','#7c735c'][i%3]);
  }
  return b.finish('tube');
}
export function reefModels() {
  const factories={coralBranch:branchCoral,coralBrain:brainCoral,coralTable:tableCoral,coralFan:fanCoral,coralTube:tubeCoral};
  return Object.fromEntries(Object.entries(factories).map(([key,build])=>[key,{near:build(true),far:build(false)}]));
}
