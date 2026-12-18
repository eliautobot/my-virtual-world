// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The grip is the origin. +Y runs up through the thumb, +Z through
// the front of the fist. All finishes share the suit's light field.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { coatGeometry, pelagicMaterial } from './pelagic-material.js';

const {PI,cos,sin}=Math;
const ink=0x0e161e, rubber=0x1c292f, slate=0x415059, stitch=0x838b7e;
const cache=new Map();

// One draw per moving piece. Work in millimetres including the small
// ridges, then bake the transformations once, not once per diver.
class Parts {
  parts=[];
  add(g,color,finish,x=0,y=0,z=0){
    g.deleteAttribute('uv');
    if(!g.index)g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i));
    if(!g.attributes.normal)g.computeVertexNormals();
    g.translate(x,y,z);
    const rgb=new THREE.Color(color),a=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<a.length;i+=3)rgb.toArray(a,i);
    g.setAttribute('color',new THREE.BufferAttribute(a,3));
    this.parts.push(coatGeometry(g,finish));
  }
  oval(c,m,x,y,z,a,b,d,turn=0){
    this.add(new THREE.SphereGeometry(1,14,10).scale(a,b,d).rotateY(turn),c,m,x,y,z);
  }
  tube(c,m,r,points,n=12){
    const path=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    this.add(new THREE.TubeGeometry(path,n,r,7),c,m);
  }
  finish(){
    const g=mergeGeometries(this.parts);
    for(const part of this.parts)part.dispose();
    return g.scale(.001,.001,.001);
  }
}

function knife(trench){
  const a=new Parts();
  const trim=trench?0xff9b27:0x37f1ee;
  const steel=trench?0x26313d:0xcce1e6, bevel=trench?0x505f6b:0x88a9bb;
  const edge=trench?0xbecad0:0xf4ffff;
  // Each station is height / spine / edge / half thickness. The second
  // grind of the tanto breaks at the corner; the Reef curves up to meet
  // the falling spine. The bright honed edge is real geometry.
  const stations=trench?
    [[57,-17,15,4],[84,-17,15,4],[91,-17,20,4],[200,-17,20,4],[242,-15,-15,0]]:
    [[57,-15,13,3.4],[79,-15,13,3.4],[86,-15,17,3.4],[138,-15,18,3.4],
      [160,-15,17,3.2],[177,-14,15,2.9],[192,-12,11,2.4],[204,-10,6,1.9],[216,-7,-1,1.1],[222,-5,-5,0]];
  for(const s of [-1,1]){
    const rows=stations.map(([y,back,front,d])=>{
      const p=(f,k)=>[s*d*k,y,back+f*(front-back)];
      return [p(0,0),p(.055,1),p(.52,1),p(.94,.22),p(1,0)];
    });
    for(const [j,color] of [bevel,steel,bevel,edge].entries()){
      const xyz=[];
      for(let i=1;i<rows.length;i++){
        const b=rows[i-1],e=rows[i];
        const tri=(p,q,r)=>s>0?xyz.push(...p,...q,...r):xyz.push(...r,...q,...p);
        tri(b[j],e[j],b[j+1]);
        if(i<rows.length-1)tri(b[j+1],e[j],e[j+1]);
      }
      const g=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
      a.add(g,color,j===3?'lip':j===1?'alloy':'black');
    }
    const x=s*(trench?4:3.4),z=trench?-8:-7;
    // Recessed channel, luminous depth marks and the split chevron.
    a.tube(ink,'black',2.6,[[x*.79,101,z],[x*.79,129,z],[x*.73,trench?187:159,z]]);
    a.tube(trim,'glow',1.12,[[x*1.25,104,z],[x*1.25,125,z],[x*1.22,trench?183:155,z]]);
    for(let i=0;i<2;i++){
      const h=82+6*i;
      a.tube(i?trim:ink,i?'glow':'black',1.37,[[x,h,z-5],[x,h+4,z],[x,h,z+5]],5);
    }
    for(let i=0;i<7;i++){
      const h=113+9*i;
      a.add(new THREE.BoxGeometry(1,1.3,i%3?3:5),slate,'black',x,h,z-5.5);
    }
  }
  const ring=(y,rx,rz,h,c,m='rubber')=>a.add(
    new THREE.CylinderGeometry(1,1,h,trench?8:16).scale(rx,1,rz),c,m,0,y);
  ring(0,14,17,122,ink);
  for(let i=-4;i<=4;i++)ring(i*11,15.7,18.4,7,rubber);
  for(const s of [-1,1]){
    ring(s*50,16,19,4,trim,'glow');
    ring(s*55,17,20,5,slate,'alloy');
  }
  ring(61,15,32,9,ink,'black');
  ring(66,14,29,3,steel,'lip');
  ring(70,9,20,5,rubber);
  ring(-63,16,20,11,steel,'alloy');
  ring(-69,14,18,3,trim,'glow');
  a.add(new THREE.TorusGeometry(9,3,7,16).rotateY(PI/2),slate,'lip',0,-76,-3);
  for(const s of [-1,1]){
    a.add(new THREE.CylinderGeometry(5,5,4,8).rotateZ(PI/2),ink,'black',s*15.4,-62,0);
    a.add(new THREE.CylinderGeometry(3,3,2,6).rotateZ(PI/2),trim,'glow',s*17,-62,0);
    a.add(new THREE.BoxGeometry(11,2,2),trim,'glow',0,61,31.5*s);
  }
  return a.finish();
}

// Right glove. Continuous tubes around the curled fingers, with rounded
// pads on the inside. Keep each ring's seam parallel to the thumb axis
// through every bend so the open and closed meshes can interpolate.
function finger(a,y,r,points){
  const path=new THREE.CatmullRomCurve3(points.map(([x,z])=>new THREE.Vector3(x,y,z)));
  const p=[],idx=[];
  for(let i=0;i<=18;i++){
    const t=i/18,d=path.getTangent(t),v=path.getPoint(t);
    const width=r*(1.08-.18*t)*(i===18?.08:i===17?.75:i===8||i===13?.91:1);
    for(let j=0;j<10;j++){
      const phase=j*PI/5,k=width*cos(phase);
      p.push(v.x-k*d.z,y+width*sin(phase),v.z+k*d.x);
      const n=i*10+j,m=i*10+(j+1)%10;
      if(i)idx.push(n-10,n,m,n-10,m,m-10);
      if(i===18&&j>0&&j<9)idx.push(180,m,n);
    }
  }
  const g=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  a.add(g.setIndex(idx),rubber,'rubber');
}

function glove(open,bare){
  const a=new Parts();
  a.oval(0x343a35,'cloth',-22,-1,-30,24,45,57,-.14);
  a.oval(rubber,'rubber',-19,0,-58,31,39,33);
  a.oval(ink,'rubber',-32,0,-7,17,43,38);
  if(!bare)a.tube(stitch,'seam',1.2,[[-43,14,-69],[-45,26,-44],[-43,33,-15],[-37,37,6]]);
  for(let i=0;i<4;i++){
    const y=31-i*21,r=[10.3,10.8,9.9,8.6][i],short=[4,-8,0,20][i];
    finger(a,y,r,open?
      [[-30,1],[-25,29],[-17,57-short*.5],[0,78-short],[19,88-short]]:
      [[-30,1],[-26,20],[-3,29],[21-short*.28,19],[25-short*.45,-4],[16-short*.31,-17+short*.27]]);
    if(bare){
      a.oval(0xffffff,'rubber',-36,y,4,9,r*.96,13,.12);
      continue;
    }
    a.oval(0x303d44,'rubber',-40,y,7,12,r*.91,16,.12);
    a.oval(ink,'black',-47,y,6,7,r*.72,12,.12);
    a.tube(0x576462,'seam',1,[[-46,y-5,14],[-51,y,14],[-46,y+5,14]],5);
  }
  a.oval(0x393f37,'cloth',3,19,-45,25,23,34,.56);
  const tip=open?[44,53,18]:[32,17,3];
  a.tube(0x353d37,'cloth',15,[[2,19,-53],[17,33,-39],open?[36,49,-16]:[33,30,-20],tip]);
  a.oval(rubber,'rubber',...tip,15,15,19,.1);
  if(!bare)a.tube(stitch,'seam',1.2,[[-15,29,-72],[6,39,-52],[22,45,-38],open?[35,61,-18]:[35,43,-24]]);
  return a.finish();
}
export function closePiece(key){
  if(!cache.has(key)){
    if(key==='glove'||key==='bare'){
      const g=glove(false,key==='bare'),open=glove(true,key==='bare');
      for(const attr of ['position','normal'])g.morphAttributes[attr]=[open.attributes[attr]];
      g.computeBoundingSphere();
      cache.set(key,g);
    }else cache.set(key,knife(key==='tideknife'));
  }
  const mesh=new THREE.Mesh(cache.get(key),pelagicMaterial());
  mesh.name=key;
  return mesh;
}
