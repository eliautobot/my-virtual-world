// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A held animal is a separate draw. Never move a school instance, deform
// its buffers, or drive its simulation a second time to show a catch.
import * as THREE from 'three';
import { speciesOf } from '../../../shared/fish-species.js';
import { wetSkin, animalMaterial } from './animal-light.js';
import { bindSurface } from './animal-surface.js';
import { shelfAnimal } from './shelf-visitors.js';
import { midnightAnimal } from './midnight-visitors.js';
import { lanternAnimal } from './lantern-fauna.js';

const {sin,cos,PI,abs,min,max}=Math;
const visitors=new Map([
  ['leaffish',shelfAnimal],['batfish',shelfAnimal],['dragonfish',midnightAnimal],
  ['hatchet',midnightAnimal],['viperfish',lanternAnimal]
]);
const lagoon={
  blue:[.35,0x172eb6,0x26cdff,0xfddd40,0x1f214d],
  dart:[.22,0x118878,0x9cf9dc,0x6affbe,0x148e9a],
  scout:[.35,0xb63887,0xff8f69,0x76f7bb,0xffb034],
  sun:[.53,0xff7b1a,0xffdf4b,0xff9322,0xfff6cb],
  'reef-fish':[.4,0x354573,0x469db7,0xf9a334,0x1e4165],
  fish:[.26,0x295043,0x91bcaf,0xd6a464,0xb8dfcf]
};

// Pelagic and freshwater school skins normally need a bone texture and
// an instance slot. This independent +Z portrait uses their actual palette,
// markings and fin plan. Also covers a reef batch that hasn't streamed yet.
function portrait(id){
  const [depth,top,mid,tip,bar]=lagoon[id]||lagoon.fish;
  const body=speciesOf(id)?.body;
  const h=(body?.h??depth)*.5;
  const w=min(.089,.56*h),sides=28,rows=40;
  const [back,flank,belly,fin,mark]=(body?[...body.cols,body.patc]:[top,mid,0xe6f5e4,tip,bar]).map(c=>new THREE.Color(c));
  const p=[],colors=[],idx=[],flex=[];
  function v(x,y,z,c,f=0){
    p.push(x,y,z);colors.push(c.r,c.g,c.b);flex.push(f);
    return flex.length-1;
  }
  function fan(root,points,c){
    const a=v(...root,c);
    for(const [i,q] of points.entries()){
      const b=v(...q,i%2?c:c.clone().multiplyScalar(.7),1);
      if(i)idx.push(a,b-1,b);
    }
  }
  function oval(x,y,z,r,c){
    const g=new THREE.SphereGeometry(1,12,8).scale(.68*r,r,r).translate(x,y,z);
    const a=g.attributes.position,off=flex.length;
    for(let i=0;i<a.count;i++)v(a.getX(i),a.getY(i),a.getZ(i),c);
    for(const i of g.index.array)idx.push(off+i);
    g.dispose();
  }
  const bulk=t=>.065+.94*sin(PI*t**(body?.mark==='snout'?1.12:.78))**.67;
  for(let i=0;i<=rows;i++){
    const t=i/rows,z=.5-t*.8,r=bulk(t);
    for(let j=0;j<sides;j++){
      const a=2*PI*j/sides,y=cos(a);
      const color=flank.clone().lerp(y>0?back:belly,abs(y)**2);
      if(t>.16 && y>-.67){
        const pattern=body?.pat??(id==='dart'?'lateral':'bars');
        const spot=sin(41*i+127*j)*cos(i*4.1+j*.1);
        if(pattern==='bars' && i%6<2 || pattern==='lateral' && abs(y)<.12 ||
          pattern==='stripes' && abs(y)<.9 && j%3===0 ||
          pattern==='blotch' && sin(i*1.5)*cos(j*1.25)>.39 ||
          pattern==='spots' && spot>.72 || pattern==='wavy' && sin(i*.86+cos(a*8))>.81)color.lerp(mark,.91);
        if(body?.mark==='stripe'&&abs(y)<.28)color.lerp(new THREE.Color(0xd4556e),.62);
      }
      const n=v(w*r*sin(a),h*r*y,z,color.multiplyScalar((i+j)%2?.91:1.06));
      const m=i*sides+(j+1)%sides;
      if(i)idx.push(n-sides,m-sides,n,m-sides,m,n);
    }
  }
  const eye=min(.033,h*.29),eyez=.387;
  for(const s of [-1,1]){
    const x=s*w*bulk(.141);
    oval(x,h*.22,eyez,eye*1.22,new THREE.Color(0xffcf75));
    oval(x+s*eye*.34,h*.22,eyez,eye,new THREE.Color(0x071520));
    oval(x+s*eye*.95,h*.22+eye*.35,eyez+eye*.22,eye*.22,new THREE.Color(0xffffff));
    const fork=body?.tail==='lunate'||(body?.tail??'fork')==='fork';
    const tail=min(.23,h*1.36)*s;
    fan([0,0,-.27],[[0,tail*.37,-.345],[0,tail,-.5],[0,tail*.51,fork?-.435:-.49],[0,0,fork?-.392:-.49]],fin);
    fan([w*.86*s,0,.252],[[s*w,-h*.32,.202],[s*w*1.91,-h*.67,.044],[s*w*1.78,-h*.16,.086],[s*w,0,.23]],fin);
    const rays=[];
    for(let i=0;i<=16;i++){
      const k=i/16,t=(s>0?.27:.52)+k*(s>0?.53:.31);
      const height=body?.fins==='small'?.25:body?.fins==='spiny'&&i%2?.63:.39;
      rays.push([0,s*h*(bulk(t)+height*sin(PI*k)),.49-.8*t]);
    }
    fan([0,0,.035],rays,fin);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute('flex',new THREE.Float32BufferAttribute(flex,1));
  g.setIndex(idx);g.computeVertexNormals();
  return g;
}

// Pin the body between the palms. A travelling bend runs from the free
// peduncle to the tail; the pectorals beat independently on the upstroke.
function flexion(g){
  const {position,uv1,shape,flex}=g.attributes;
  position.setUsage(THREE.DynamicDrawUsage);
  g.attributes.normal.setUsage(THREE.DynamicDrawUsage);
  const rest=position.array.slice();
  return (phase,force)=>{
    const flap=.055*cos(phase*1.45)*force;
    for(let i=0;i<position.count;i++){
      const x=rest[3*i],y=rest[3*i+1],z=rest[3*i+2];
      const f=flex?.getX(i)??shape?.getX(i)??(Math.round(uv1?.getY(i)*16)===1?uv1.getX(i):0);
      const k=max(0,-z-.16),angle=2.65*k*force*sin(phase-3.8*k);
      position.setXYZ(i,x*cos(angle)-k*sin(angle),y+f*flap,x*sin(angle)+z+k*(1-cos(angle)));
    }
    position.needsUpdate=true;
    g.computeVertexNormals();
  };
}

export function heldCatch(app,id){
  let mesh,animate;
  if(visitors.has(id)){
    const model=visitors.get(id)(id);
    mesh=new THREE.Mesh(model.geometry,animalMaterial(bindSurface(id,model.geometry)));
    animate=(phase,force)=>model.animate(phase*.19,force,.43*sin(phase),1,phase*.19);
  }else{
    const batch=Object.hasOwn(lagoon,id)&&app.oceanLife?.batches?.[id];
    const g=batch?batch.geometry.clone():portrait(id);
    g.deleteAttribute('response');
    const map=batch?.material?.uniforms?.ink?.value??null;
    mesh=new THREE.Mesh(g,wetSkin(new THREE.MeshStandardMaterial({
      map,vertexColors:true,roughness:.33,side:THREE.DoubleSide
    })));
    animate=flexion(g);
  }
  mesh.name='catch-'+id;
  return {id,mesh,animate,dispose(){
    mesh.removeFromParent();
    mesh.geometry.dispose();
    mesh.material.dispose(); // the school still owns the painted atlas
  }};
}
