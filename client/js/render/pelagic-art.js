// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Tideglass / Nocturne. Decorative game meshes; shared between the
// close camera and the world model. The art functions emit one surface
// per independently animated object, not one draw per ornament.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pelagicMaterial,coatGeometry } from './pelagic-material.js';
import { leftDigits } from './left-glove.js';
const {PI,cos,sin}=Math, V=THREE.Vector3;
const jet=0x10151b, ink=0x080c10, gray=0x39434b, slate=0x535e62,
  pale=0x97a6a5, aqua=0x5fc7ce, edge=0x778387, soft=0x212728;
const cache=new Map();
class Art {
  parts=[];
  add(g,c,m,x=0,y=0,z=0,a=0,b=0,r=0){
    if(g.index)g=g.toNonIndexed();
    g.deleteAttribute('uv');
    if(!g.attributes.normal)g.computeVertexNormals();
    g.rotateX(a);g.rotateY(b);g.rotateZ(r);g.translate(x,y,z);
    const t=new THREE.Color(c),n=g.attributes.position.count,colors=new Float32Array(3*n);
    for(let j=0;j<n;j++)t.toArray(colors,j*3);
    g.setAttribute('color',new THREE.BufferAttribute(colors,3));
    this.parts.push(coatGeometry(g,m));
  }
  box(c,m,x,y,z,w,h,d,a,b,r){this.add(new THREE.BoxGeometry(w,h,d),c,m,x,y,z,a,b,r);}
  oval(c,m,x,y,z,w,h,d,a,b,r){
    this.add(new THREE.SphereGeometry(1,16,10).scale(w,h,d),c,m,x,y,z,a,b,r);
  }
  coin(c,m,x,y,z,w,h,axis='z',sides=10){
    this.add(new THREE.CylinderGeometry(w,w,h,sides),c,m,x,y,z,axis==='z'?PI/2:0,0,axis==='x'?PI/2:0);
  }
  line(c,m,r,points,n=6,k=5){
    const path=new THREE.CatmullRomCurve3(points.map(p=>new V(...p)));
    this.add(new THREE.TubeGeometry(path,n,r,k),c,m);
  }
  // Octagonal, hard-surface loft with a chamfer around both ends.
  tile(c,m,x,y,z,w,h,d,cut=3,bevel=1,axis='z'){
    const v=[],a=w/2,b=h/2,l=d/2;
    const ring=(t,f)=>{
      const X=a-f,Y=b-f,q=Math.min(cut,X*.83,Y*.83);
      return [[X-q,Y],[-X+q,Y],[-X,Y-q],[-X,-Y+q],[-X+q,-Y],[X-q,-Y],[X,-Y+q],[X,Y-q]].map(p=>[...p,t]);
    };
    const e=Math.min(a*.55,b*.55,l*.75,bevel);
    const rows=[ring(-l,e),ring(e-l,0),ring(l-e,0),ring(l,e)];
    for(let i=0;i<8;i++){
      const j=(i+1)%8;
      for(let k=1;k<4;k++){
        const r=rows[k-1],s=rows[k];
        v.push(...r[i],...r[j],...s[j],...s[j],...s[i],...r[i]);
      }
      v.push(0,0,-l,...rows[0][j],...rows[0][i],0,0,l,...rows[3][i],...rows[3][j]);
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));
    this.add(g,c,m,x,y,z,axis==='y'?-PI/2:0,axis==='x'?PI/2:0);
  }
  finish(){
    const g=mergeGeometries(this.parts,false);
    for(const part of this.parts)part.dispose();
    g.scale(.001,.001,.001);
    g.computeBoundingBox();g.computeBoundingSphere();
    return g;
  }
}

// An open, bevelled hood. The sight line passes through the cutout, not
// through the old opaque blue face. The same shell is seen from outside.
export const scopeY=.114*.88;
function hood(a){
  const profile=(d,z)=>{
    const out=[],radius=21+d;
    for(let s=0;s<4;s++)for(let j=0;j<=7;j++){
      const theta=(s+j/7)*PI/2;
      out.push([(s===0||s===3?23:-23)+radius*cos(theta),
        114+(s<2?14:-14)+radius*sin(theta),z]);
    }
    return out;
  };
  const rows=[[0,54],[1,52],[6,52],[9,55],[9,78],[7,81],[0,81],[-1,79],[-1,58],[0,58],[0,54]];
  for(let j=1;j<rows.length;j++){
    const p=profile(...rows[j-1]),q=profile(...rows[j]),v=[];
    for(let i=0;i<p.length;i++){
      const k=(i+1)%p.length;
      v.push(...p[i],...p[k],...q[k],...p[i],...q[k],...q[i]);
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));
    const c=[0,slate,jet,edge,soft,slate,ink,slate,jet,soft,ink][j];
    a.add(g,c,j===3?'lip':'black');
  }
  a.tile(ink,'black',0,72,65,79,10,33,4,1);
  for(const s of [-1,1]){
    a.tile(gray,'alloy',s*38,79,68,13,22,27,4,2);
    a.coin(jet,'rubber',s*38,80,54,5,3);
    a.coin(edge,'lip',s*38,80,52,3,2,'z',6);
    for(let j=0;j<3;j++)a.box(j===1?aqua:gray,j===1?'glow':'lip',s*47,107+j*7,51.6,j===1?4:2,1,.7);
  }
  a.box(ink,'rubber',0,154,68,27,3,22);
  a.box(aqua,'glow',0,152,51.5,5,1,.6);
}

// Draw the optical coating and the fine floating point on the glass
// itself. The world behind it is the main camera, never a second render.
export function sightGlass(){
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    uniforms:{focus:{value:0},acquired:{value:0}},
    vertexShader:`
      varying vec2 vSight;
      void main(){
        vSight=2.*uv-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 vSight;
      uniform float focus,acquired;
      void main(){
        vec2 p=vSight*vec2(1.21,1.);
        vec2 q=abs(p);
        float rim=length(max(q-vec2(.63,.4),vec2(0.)))/.60;
        if(rim>1.)discard;
        float r=length(p),aa=clamp(fwidth(r),.001,.06);
        float tick=1.-smoothstep(.005,.005+aa,min(q.x,q.y));
        tick*=smoothstep(.113,.13,r)*(1.-smoothstep(.235,.25,r))*step(p.y,.08);
        float dotK=1.-smoothstep(.018,.018+aa,r);
        float ring=(1.-smoothstep(.005,.005+aa,abs(r-.093)))*.55;
        float mark=max(dotK,max(ring,tick))*focus;
        float c=smoothstep(.44,1.,rim);
        float glint=smoothstep(.75,1.,p.y+.25*p.x)*.13;
        vec3 dye=vec3(.015,.22,.265)+vec3(.13,.34,.38)*glint;
        vec3 point=mix(vec3(1.,.23,.042),vec3(.09,1.,.64),acquired);
        float outline=focus*(1.-smoothstep(.022,.043,r));
        float alpha=max(max(mark,.66*outline),.035+.33*c+glint);
        gl_FragColor=vec4(mix(dye*(1.-outline),point,mark),alpha);
        #include <colorspace_fragment>
      }`
  });
  const lens=new THREE.Mesh(new THREE.PlaneGeometry(.074,.062),material);
  lens.position.set(0,scopeY,.073);
  lens.name='Tideglass sight';lens.renderOrder=5;
  return lens;
}

function shell(a){
  // Continuous solid silhouette, inset stripe work and an enamel crest.
  a.tile(jet,'black',0,12,236,61,56,677,10,4);
  a.tile(gray,'alloy',0,14,378,71,62,412,14,4);
  a.tile(0x67757a,'alloy',0,21,389,68,53,379,10,3);
  a.tile(slate,'alloy',0,14,599,61,50,48,9,3);
  a.tile(jet,'rubber',0,14,629,54,44,18,7,2);
  a.tile(ink,'black',0,13,642,45,36,12,7);
  a.tile(gray,'alloy',0,13,74,82,81,220,17,5);
  a.tile(0x455058,'alloy',0,21,-51,94,80,128,17,5);
  a.tile(jet,'rubber',0,19,-118,87,71,17,15,3);
  a.tile(edge,'lip',0,20,-127,73,57,4,12);
  a.tile(ink,'black',0,20,-130,70,54,5,11);
  a.tile(0x192024,'black',0,21,-133,53,34,3,7);
  for(let i=0;i<6;i++)a.box(ink,'rubber',0,10+i*4.2,-135,37,1.6,.7);
  for(const s of [-1,1])for(const y of [-1,41]){
    a.coin(gray,'alloy',s*26,y,-134,3,3);
    a.coin(ink,'black',s*26,y,-136,1.5,1,'z',6);
  }
  a.tile(soft,'black',0,16,170,83,74,29,17,2);
  a.tile(ink,'black',0,47,383,37,8,418,3);
  a.tile(edge,'lip',0,51,381,18,4,407,1);
  a.tile(ink,'black',0,-12,295,52,34,272,8,3);
  a.tile(jet,'rubber',0,-29,44,58,44,199,13,3);
  a.tile(soft,'rubber',0,-76,-2,39,95,52,11,3);
  a.tile(jet,'black',0,-64,104,36,28,81,6);
  for(const s of [-1,1]){
    a.tile(ink,'black',s*39,17,66,157,51,8,9,2,'x');
    a.tile(slate,'alloy',s*43,17,66,151,47,6,10,2,'x');
    a.tile(gray,'black',s*46,16,-47,98,44,6,10,1,'x');
    a.tile(0x20292d,'black',s*46,14,64,98,26,4,6,1,'x');
    a.tile(ink,'rubber',s*48,14,64,89,18,2,4,.4,'x');
    for(let i=0;i<12;i++)a.box(i%4?slate:pale,'lip',s*49.1,15,26+i*6,1,i%4?6:11,1);
    for(let i=0;i<4;i++)a.box(jet,'black',s*49,17,-65+i*11,2,24,5,.34);
    a.tile(ink,'black',s*35.6,13,382,329,24,4,6,.7,'x');
    for(let i=0;i<5;i++){
      const z=255+i*63;
      a.tile(gray,'alloy',s*37.5,13,z,58,21,3,5,.6,'x');
      a.tile(ink,'black',s*39,14,z,49,13,2,4,.4,'x');
      a.box(edge,'lip',s*40,8,z,1,1.3,40);
    }
    a.box(pale,'lip',s*29,39,376,2,2,353);
    a.box(jet,'black',s*18,48,381,8,4,380);
    a.box(edge,'alloy',s*18,50,381,3,1,377);
    for(const z of [-93,-10,8,125,173,192,211,552,602]){
      const x=z<0?49:z<158?46:z<190?42:z<590?36:31;
      a.coin(ink,'black',s*x,15,z,5.1,2,'x',12);
      a.coin(edge,'lip',s*(x+1.2),15,z,3.9,2,'x',10);
      a.coin(jet,'black',s*(x+2.35),15,z,2,.6,'x',6);
    }
    for(let j=0;j<7;j++)a.box(ink,'black',s*22,54,104+j*6,9,1,2.6);
    for(let j=0;j<6;j++){
      a.box(jet,'black',s*39,39,-10-j*12,7,2.8,6,0,0,-s*.85);
      a.box(0x69787f,'lip',s*39,40,-6-j*12,7,2.8,1.6,0,0,-s*.85);
    }
    a.box(edge,'lip',s*26,61,-48,2,1,88);
    a.box(slate,'alloy',s*29,61,-48,2,1,91);
    for(let i=0;i<2;i++)a.box(pale,'lip',s*8,62,-40-i*7,18,1.2,2,0,-s*.47);
  }
  // Wrapped bright bevels break up the dark planes in the close camera.
  for(const s of [-1,1]){
    a.box(edge,'lip',s*30,60,-49,1.4,1.7,112);
    a.box(slate,'alloy',s*19,61,-51,8,2,103);
    a.box(ink,'black',s*19,62,-58,5,1,74);
    a.box(edge,'lip',s*24,61,-91,1.3,1.6,21);
    a.tile(0x626a70,'alloy',s*48,14,-49,76,32,3,7,1,'x');
    a.tile(0x151a20,'black',s*50,14,-49,62,21,2,5,.6,'x');
    for(let i=0;i<4;i++)a.box(gray,'alloy',s*51,14,-65+i*11,2,16,4,.34);
  }
  a.tile(soft,'black',0,60,-46,27,5,77,2,1);
  a.tile(0x2a363b,'alloy',0,63,-46,22,3,68,1,.8);
  // Enamel identity mark and the sight pedestal.
  for(let i=0;i<3;i++)a.box(i===2?slate:aqua,'glow',0,-9-i*3.6,-128,21-i*5,2,1.2,0,0,0);
  a.tile(jet,'rubber',0,58,61,66,17,76,6);
  a.tile(gray,'alloy',0,68,60,63,13,64,5,2);
  a.tile(ink,'black',0,70,26,52,9,3,2);
  for(const s of [-1,1]){
    a.coin(ink,'black',s*32,67,56,7,6,'x');
    a.coin(edge,'lip',s*35,67,56,5,2,'x');
    a.coin(jet,'black',s*36.4,67,56,2.5,1,'x',6);
  }
  hood(a);
  for(let i=0;i<4;i++)a.box(i===3?slate:aqua,'glow',i*7-10,69,24,4,1.7,1);
}
function glint(a){
  a.coin(pale,'lip',0,0,-380,4.8,733,'z',12);
  a.coin(slate,'alloy',0,0,-67,7,64);
  a.coin(edge,'lip',0,0,-39,8,8);
  a.add(new THREE.ConeGeometry(8,55,8),pale,'lip',0,0,-9,PI/2);
  for(let i=0;i<3;i++)a.coin(i===0?aqua:gray,i===0?'glow':'alloy',0,0,-657+i*13,5.8,7);
}

function palm(a,bare){
  a.oval(0x262b26,'cloth',54,-27,-48,37,33,58,0,-.4);
  a.oval(soft,'rubber',42,-27,-3,33,29,63,0,-.24);
  a.oval(jet,'rubber',24,-35,1,22,18,54);
  a.oval(0x292f28,'cloth',48,-12,12,25,30,43,0,-.27);
  if(bare)return;
  a.oval(jet,'rubber',62,-2,-38,19,13,36,-.31,-.31);
  a.line(0x67685e,'seam',1.2,[[84,-22,-62],[78,0,-46],[61,10,-24],[48,11,2]],13);
  for(let i=0;i<4;i++)a.oval(gray,'rubber',65-i*1.7,5+i,-51+i*7,10,2.4,2,-.35,-.2,-.21);
}
// The rail grip is cupped around a cylinder. In a swimmer's open
// hand the heel instead sits behind the middle knuckle. Keep topology
// identical to palm() so the support hand can unfold without a swap.
function openPalm(a,bare){
  a.oval(0x262b26,'cloth',81,-29,0,46,29,41);
  a.oval(soft,'rubber',49,-29,0,41,24,49);
  a.oval(jet,'rubber',33,-34,0,24,21,45);
  a.oval(0x292f28,'cloth',62,-19,26,32,20,24,0,-.16);
  if(bare)return;
  a.oval(jet,'rubber',71,-52,0,25,6,32);
  a.line(0x67685e,'seam',1.2,[[105,-55,0],[82,-58,0],[59,-57,0],[40,-55,0]],13);
  for(let i=0;i<4;i++)a.oval(gray,'rubber',34,-53,27-i*18,10,3,6);
}
function right(a,bare){
  a.oval(0x333830,'cloth',-19,-51,-49,41,49,66,.09,.53);
  a.oval(soft,'rubber',-19,-53,-10,33,53,45,.15);
  a.oval(0x363931,'cloth',-41,-68,-95,44,46,57,-.42,.44);
  for(let i=0;i<4;i++){
    const y=-32-19*i,d=i===3?6:0;
    a.line(soft,'rubber',11-d*.27,[[-32,y,-16],[-29,y+1,15],[-6,y,29],[17-d,y,23],[24-d,y-2,5]],11,9);
    a.oval(jet,'rubber',20-d,y,10,8,9,14,0,.31);
    if(!bare)a.line(0x46483e,'seam',1,[[18-d,y+6,18],[22-d,y+6,13],[24-d,y+6,6]],5);
  }
  // Opposing thumb, padded webbing and a curved double seam.
  a.line(0x353930,'cloth',16,[[-23,-51,-94],[6,-39,-76],[30,-30,-53],[34,-29,-21]],12,12);
  a.oval(soft,'rubber',34,-28,-20,15.5,16,24,-.31);
  if(!bare)a.line(0x79786a,'seam',1.25,[[-40,-46,-114],[-6,-33,-93],[22,-21,-66],[40,-15,-41]],14);
  if(!bare)a.line(jet,'rubber',2,[[-41,-50,-114],[-6,-37,-93],[22,-25,-66],[40,-19,-41]],14);
  a.oval(jet,'rubber',-52,-58,-63,18,39,44,.12,.52);
}
function cuff(a,display=true){
  a.coin(jet,'rubber',0,0,-38,51,70,'z',32);
  for(const z of [-6,-14,-63,-70])a.coin(0x363c3c,'rubber',0,0,z,52,3,'z',32);
  a.coin(0x303430,'rubber',0,0,-38,54,37,'z',40);
  for(let i=0;i<32;i++){
    const t=i*PI/16,x=sin(t),y=cos(t);
    a.box(ink,'black',x*54,y*54,-38,5,2,19,0,0,-t);
  }
  if(!display)return;
  a.tile(jet,'rubber',-18,50,-40,43,49,15,8,2,'y');
  a.tile(gray,'alloy',-18,58,-40,39,44,6,7,2,'y');
  a.tile(0x102129,'glass',-18,61,-40,33,36,3,6,1,'y');
  for(let i=0;i<5;i++)a.box(i<4?0x699e9d:gray,'glow',-30+i*6,63,-43,3,1,9+i*3);
  a.box(0xb6c1b3,'alloy',-18,63,-31,19,1,1.5);
}
const factories={shell,dart:glint,palm,right,barePalm:a=>palm(a,true),bareRight:a=>right(a,true),cuff,band:a=>cuff(a,false)};
export function viewPart(key){
  if(!cache.has(key)){
    const a=new Art();
    if(key==='digits')cache.set(key,coatGeometry(leftDigits(),'rubber'));
    else {
      factories[key](a);
      const g=a.finish();
      if(key==='shell')g.scale(.84,.88,1);
      if(key==='palm'||key==='barePalm'){
        const hand=new Art();
        openPalm(hand,key==='barePalm');
        const open=hand.finish();
        for(const attr of ['position','normal'])g.morphAttributes[attr]=[open.attributes[attr]];
        g.computeBoundingBox();g.computeBoundingSphere();
      }
      cache.set(key,g);
    }
  }
  const mesh=new THREE.Mesh(cache.get(key),pelagicMaterial());
  mesh.name='pelagic-'+key;
  return mesh;
}
