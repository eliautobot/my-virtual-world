// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { PredatorJaws, bitePoint, poseBiteRig } from '../client/js/render/predator-jaws.js';
import { fitJaw, fitLip, sharks, gape } from '../client/js/render/shark-mouth.js';
import { floatingPieces } from './helpers/mesh-pieces.mjs';
import { fitSwimmer } from '../client/js/render/pelagic-strokes.js';
import { lanternAnimal } from '../client/js/render/lantern-fauna.js';
import { midnightAnimal } from '../client/js/render/midnight-visitors.js';

const spans={blacktip:2.4,bullshark:6,hammerhead:6,shark:4,orca:8.8,moray:16,angler:6.1};
function hunter(species){
  return {species,span:spans[species],x:0,y:0,z:0,battle:{kind:'bite',mode:'bite',phase:.7}};
}

function nearestTip(mesh,grip){
  const {position,color,normal}=mesh.geometry.attributes;
  const p=new THREE.Vector3();
  let dist=Infinity,ivory=0,gums=0;
  for(let i=0;i<position.count;i++){
    assert.ok(Math.abs(p.fromBufferAttribute(normal,i).length()-1)<.001);
    if(color.getX(i)>.3 && color.getY(i)<.19)gums++;
    if(color.getY(i)<.94)continue;
    ivory++;
    p.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
    dist=Math.min(dist,p.distanceTo(grip));
  }
  assert.ok(ivory>=18*8 && gums>50,'ivory points and attached gum rolls');
  return dist;
}

for(const species of Object.keys(spans))test(species+': opens, snaps onto the pitched, banked grip and releases',()=>{
  const scene=new THREE.Scene(),jaws=new PredatorJaws(scene),f=hunter(species);
  Object.assign(f,{pulse:.73,effort:.93});
  const grip=new THREE.Vector3().copy(bitePoint(f));
  Object.assign(f,{x:15,y:-34,z:-8,yaw:1.9,pitch:.57,bank:-.41});
  grip.applyEuler(new THREE.Euler(f.pitch,f.yaw,f.bank,'YXZ')).add(f);
  assert.ok(grip.distanceTo(bitePoint(f))<1e-9);
  function draw(mode,phase,t=0){
    Object.assign(f.battle,{mode,phase});
    jaws.draw(f,t,.016);jaws.end();
    scene.updateMatrixWorld(true);
    return scene.getObjectByName('mandible')?.rotation.x;
  }
  const start=draw('wind',.4),ready=draw('wind',1),rush=draw('rush',1);
  assert.ok(rush>ready && ready>start);
  const native=sharks[species];
  const clearance=nearestTip(scene.getObjectByName('mandible'),grip);
  // The smaller blacktip has a shorter real mandible. Measure clearance
  // against the length of the rotating bone rather than a fixed shell.
  assert.ok(clearance>(native?.46*(native.tip-native.z)*f.span:.18));
  assert.equal(draw('bite',0),rush);
  const clamp=draw('bite',.45);
  assert.ok(rush-clamp>(native?.43:.49));
  for(const name of ['mandible','maxilla']){
    const mesh=scene.getObjectByName(name),tip=nearestTip(mesh,grip);
    // Work in centimetre-scale coordinates to keep the spatial grid fine.
    assert.deepEqual(floatingPieces(mesh.geometry.clone().scale(55,55,55),.006),[]);
    assert.ok(tip<.09,name+' contact '+tip);
  }
  assert.notEqual(draw('bite',.8,.08),clamp);
  const unhook=draw('release',native?.21:.42);
  assert.ok(unhook>clamp+(native?.24:.35));
  if(native)assert.ok(draw('release',.51)<unhook,'settles back as the head turns away');
  draw('release',1);
  assert.equal(scene.children.length,0);
  jaws.dispose();
});

for(const species of ['viperfish','dragonfish','gulper'])for(const lite of [false,true]){
  test(species+(lite?' lite':' hero')+': native teeth snap once, recoil and reset',()=>{
    const {geometry,animate}=(species==='viperfish'?lanternAnimal:midnightAnimal)(species,lite);
    const {position,color,normal}=geometry.attributes,teeth=[],v=new THREE.Vector3();
    const tip=bitePoint({species,span:1,x:0,y:0,z:0});
    function pose(mode,phase,dead=false){
      animate(.6,.5,-.2,.22,2,{kind:'nip',mode,phase,dead});
      let nearest=Infinity;
      for(const i of teeth)nearest=Math.min(nearest,v.fromBufferAttribute(position,i).distanceTo(tip));
      return nearest;
    }
    pose('rush',1);
    // Find the bright dentition below the open mouth, excluding eyes and lure.
    for(let i=0;i<position.count;i++){
      if(position.getZ(i)>.39 && position.getY(i)<-.079 && color.getX(i)>.4 && color.getY(i)>.22)teeth.push(i);
    }
    assert.ok(teeth.length>=6);
    const rest=pose('wind',0),ready=pose('wind',1),rush=pose('rush',1);
    assert.ok(rest<ready && ready<rush);
    assert.equal(pose('bump',0),rush);
    assert.ok(pose('bump',.2)<.021,'lower teeth reach contact within 114 ms');
    assert.ok(normal.array.every(Number.isFinite));
    const rebound=pose('bump',1);
    assert.ok(rebound>.04 && rebound<rush);
    assert.equal(pose('release',0),rebound);
    assert.equal(pose('release',1),rest);
    assert.equal(pose('bump',.2,true),rest);
    geometry.dispose();
  });
}

test('active animals share only geometry; dead, absent and non-biting draws leave no stale mouths',()=>{
  const scene=new THREE.Scene(),jaws=new PredatorJaws(scene),a=hunter('blacktip'),b=hunter('blacktip');
  b.battle.mode='rush';
  jaws.draw(a,1,.016);jaws.draw(b,1,.016);jaws.end();
  const [u,v]=scene.children.map(o=>o.getObjectByName('mandible'));
  assert.equal(u.geometry,v.geometry);
  assert.notEqual(u.rotation.x,v.rotation.x);
  a.battle.dead=true;
  jaws.draw(a,1,.016);jaws.end();
  assert.equal(scene.children.length,0);
  b.battle.kind='wrap';jaws.draw(b,2,.016);jaws.end();
  assert.equal(scene.children.length,0);
  let disposed=false;
  u.geometry.addEventListener('dispose',()=>{disposed=true;});
  jaws.dispose();
  assert.ok(disposed);
});

for(const [species,d] of Object.entries(sharks))test(species+': native skin folds at the gum line on all three production meshes',async()=>{
  const f=hunter(species),path=species==='shark'?'fauna':'fish';
  const source=ext=>new URL('../client/assets/'+path+'/'+species+'/'+species+'.'+ext,import.meta.url);
  const {lods}=JSON.parse(await readFile(source('json'))),buf=await readFile(source('bin'));
  const scene=new THREE.Scene(),jaws=new PredatorJaws(scene);
  f.span=1;f.battle.mode='rush';f.battle.phase=1;
  const [weight,angle]=gape(f,d,0);
  assert.equal(weight,1);
  jaws.draw(f,0,.016);jaws.end();scene.updateMatrixWorld(true);
  const upper=scene.getObjectByName('maxilla'),lower=scene.getObjectByName('mandible');
  assert.equal(lower.rotation.x,angle);
  assert.ok(lower.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(0,d.y,d.z))<1e-8);
  // No accessory snout or chin: the lining ends at the authored lip.
  for(const mesh of [upper,lower]){
    mesh.geometry.computeBoundingBox();
    const box=mesh.geometry.boundingBox;
    assert.ok(box.max.z+d.z<d.tip+.006 && box.min.z>=0);
    assert.ok(box.max.y-box.min.y<.045);
  }
  assert.equal(lods.length,3);
  for(const l of lods){
    const g=new THREE.BufferGeometry();
    for(const [name,offset] of [['position',l.pos],['normal',l.nrm]]){
      g.setAttribute(name,new THREE.BufferAttribute(new Float32Array(buf.buffer,buf.byteOffset+offset,3*l.verts),3));
    }
    fitSwimmer(g,species);
    const body=g.attributes.position,w=fitJaw(g,d);
    let hi=Infinity,lo=Infinity,moving=0;
    for(let i=0;i<body.count;i++){
      const x=body.getX(i),y=body.getY(i),z=body.getZ(i);
      assert.ok(w[i]>=0 && w[i]<=1);
      if(x<.2 || y>0 || Math.abs(z)>.12)assert.equal(w[i],0,'no distortion of fins, back or tail');
      if(w[i]<.16)hi=Math.min(hi,Math.hypot(x-d.tip,y-d.edge-d.gap*.5,z));
      if(w[i]>.84){
        moving++;
        lo=Math.min(lo,Math.hypot(x-d.tip,y-d.edge+d.gap*.5,z));
      }
    }
    assert.ok(moving>=7 && moving<body.count*.2,'chin only');
    assert.ok(hi<.012 && lo<.012,'attachment to both native lips: '+[hi,lo]);
    // Contact always forces LOD0. Check the actual indexed head, not
    // merely the proximity of accessory teeth to the painted crease.
    if(l===lods[0]){
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf.buffer,buf.byteOffset+l.index,l.tris*3),1));
      const weights=fitLip(g,d);
      assert.ok(weights && weights.length>l.verts);
      for(const attr of Object.values(g.attributes))assert.equal(attr.count,weights.length);
      for(const pose of [0,gape({...f,battle:{kind:'bite',mode:'bite',phase:.5}},d,0)[1],angle])checkSeal(g,l.verts,weights,d,pose);
    }
  }
  jaws.dispose();
});

function checkSeal(g,first,weights,d,angle){
  const {position,normal,aLip}=g.attributes;
  const points=Array.from(weights,(w,i)=>{
    const p=new THREE.Vector3().fromBufferAttribute(position,i);
    const x=p.x-d.z,y=p.y-d.y,s=Math.sin(w*angle),c=Math.cos(w*angle);
    return p.set(x*c+y*s,y*c-x*s,p.z);
  });
  // Weld by posed position to include UV duplicates. Every edge on the
  // new tissue, including the join to the old skin, must have a reverse.
  const index=g.index.array,edges=new Set(),key=points.map(v=>v.toArray().join(','));
  const triangle=new THREE.Triangle(),n=new THREE.Vector3();
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2],fresh=Math.max(a,b,c)>=first;
    if(fresh){
      triangle.set(points[a],points[b],points[c]);
      assert.ok(triangle.getArea()>1e-11,'collapsed lip face');
    }
    for(let j=0;j<3;j++){
      const l=index[i+j],r=index[i+(j+1)%3];
      if(!fresh && !(aLip.getW(l) && aLip.getW(r)))continue;
      assert.ok(Math.abs(n.fromBufferAttribute(normal,l).length()-1)<.001);
      if(l>=first && r>=first)assert.ok(Math.abs(weights[l]-weights[r])<.25,'face bridges both jaws');
      const k=key[l]+'/'+key[r];
      assert.ok(!edges.has(k),'inconsistent winding');
      if(!edges.delete(key[r]+'/'+key[l]))edges.add(k);
    }
  }
  assert.equal(edges.size,0,'unsealed mouth at gape '+angle);
}

for(const species of ['moray','angler'])test(species+': both marine rigs turn around the same hinge as the teeth',async()=>{
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(()=>({name:'headless',loadTexture:()=>Promise.resolve(new THREE.Texture())}));
  for(const variant of ['','-compact']){
    const file=await readFile(new URL('../client/assets/abyss/'+species+variant+'.glb',import.meta.url));
    const {scene:root}=await loader.parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),'');
    const bounds=new THREE.Box3();
    root.traverse(m=>{
      if(!m.isSkinnedMesh)return;
      m.geometry.computeBoundingBox();
      bounds.union(m.geometry.boundingBox);
    });
    const f=hunter(species),scene=new THREE.Scene(),jaws=new PredatorJaws(scene);
    root.scale.setScalar(f.span/(bounds.max.z-bounds.min.z));
    const bone=root.getObjectByName('Mandible');
    for(const mode of ['rush','bite','release']){
      f.battle.mode=mode;f.battle.phase=.45;
      root.getObjectByName('Skull').rotateZ(.08);
      poseBiteRig(f,root,.1);
      jaws.draw(f,.1,.016);jaws.end();
      const lower=scene.getObjectByName('mandible');
      assert.ok(Math.abs(lower.rotation.x-bone.rotation.x)<1e-6);
      const pivot=bone.getWorldPosition(new THREE.Vector3());
      assert.ok(pivot.distanceTo(lower.getWorldPosition(new THREE.Vector3()))<.001);
    }
    jaws.dispose();
  }
});
