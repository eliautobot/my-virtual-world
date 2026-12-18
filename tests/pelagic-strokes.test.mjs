// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import './helpers/client-paths.mjs';
import { fitSwimmer } from '../client/js/render/pelagic-strokes.js';
import { swim3D,atMouth } from '../client/js/render/fish-school.js';
import { den } from '../client/js/render/abyss-ecology.js';
import { marineMotion } from '../client/js/render/marine-motion.js';
import { cephalopod } from '../client/js/render/cephalopod.js';
import { MarineContacts } from '../client/js/render/marine-contacts.js';
import { swimSlide } from '../client/js/player/swim-dynamics.js';

async function geometry(id){
  const url=ext=>new URL('../client/assets/fish/'+id+'/'+id+'.'+ext,import.meta.url);
  const man=JSON.parse(await readFile(url('json'))),data=await readFile(url('bin'));
  return man.lods.map(l=>{
    const g=new THREE.BufferGeometry();
    for(const [key,offset] of [['position',l.pos],['normal',l.nrm]]){
      const a=new Float32Array(data.buffer,data.byteOffset+offset,3*l.verts);
      g.setAttribute(key,new THREE.BufferAttribute(a,3));
    }
    return g;
  });
}
function section(g,x,k){
  const p=g.attributes.position;
  let low=Infinity,high=-Infinity;
  for(let i=0;i<p.count;i++){
    if(Math.abs(p.getX(i)-x)>.027)continue;
    const v=p.getComponent(i,k);
    low=Math.min(low,v);high=Math.max(high,v);
  }
  return (low+high)*.5;
}
for(const id of ['hammerhead','abyssalsquid'])test(id+': neutral axis and split normals on all three production meshes',async()=>{
  for(const source of await geometry(id)){
    const original=source.attributes.position.array.slice();
    const g=fitSwimmer(source.clone(),id);
    assert.deepEqual(original,source.attributes.position.array);
    const n=g.attributes.normal;
    assert.ok(g.attributes.position.array.every(Number.isFinite));
    for(let i=0;i<n.count;i++)
      assert.ok(Math.abs(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))-1)<.001);
    if(id==='hammerhead'){
      assert.ok(section(source,-.43,2)>.22);
      for(const x of [-.43,-.37,-.26,-.13,.24,.33,.45])
        assert.ok(Math.abs(section(g,x,2))<.021);
      assert.ok(g.boundingBox.max.z>.20 && g.boundingBox.min.z<-.20);
      assert.ok(section(g,-.43,1)>.05);
    }else{
      assert.ok(g.boundingBox.max.x>.46 && g.boundingBox.min.x<-.4);
      for(const x of [.22,.33,.45])for(const k of [1,2])
        assert.ok(Math.abs(section(g,x,k))<.05);
    }
  }
});

const open=m=>{m.lo=-170;m.hi=-1;return true;};
const goal=()=>({x:0,y:-52,z:60,yaw:0,pace:2.21});
test('the squid coasts between impulses and turns neither its mantle nor its prey contact through 180 degrees',()=>{
  const m={id:'abyssalsquid',phase:1,length:8};
  const tick=i=>swim3D(m,i?goal():{...goal(),z:0},i/30,1/30,null,null,open);
  const rates=[];
  for(let i=0;i<120;i++){
    tick(i);
    if(i>20)rates.push(m.pace);
  }
  assert.ok(Math.max(...rates)>1.75*Math.min(...rates));
  assert.ok(atMouth(m,{...m,z:m.z-3.12,span:.42}));
  assert.ok(!atMouth(m,{...m,z:m.z+3.12,span:.42}));
  const p=m.prey={x:0,y:m.y,z:m.z-5,span:.42,vx:0,vy:0,vz:0,phase:1};
  m.found=4;m.deadline=9;
  let reversed=false;
  for(let i=120;i<208;i++){
    p.swam=i/30;
    const last=m.yaw;
    tick(i);
    assert.ok(Math.abs(m.yaw-last)<.07 && m.pace<=m.burst);
    if(m.vz<-.5 && m.armsFirst)reversed=true;
  }
  assert.ok(reversed && p.taken && m.meals===1 && m.vz>0);
});

async function rig(id){
  const file=await readFile(new URL('../client/assets/abyss/'+id+'.glb',import.meta.url));
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(()=>({name:'headless',loadTexture:()=>Promise.resolve(new THREE.Texture())}));
  return loader.parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),'');
}

for(const id of ['octopus','octopus-compact'])test(id+': eight flexible arms follow the rig and supply moving contacts during grip and jet',async()=>{
  const {scene,animations}=await rig(id),o=new THREE.Group();
  const motion=marineMotion(scene,animations),soft=cephalopod('octopus',o,scene);
  o.add(scene);
  const s={x:0,z:0,angle:-1.189,sin:Math.sin(-1.189),cos:Math.cos(-1.189),
    mega:true,base:-95,sea:0,length:28,id:350967288};
  const atlas={ground:{height:()=>-104}};
  const prev=new THREE.Vector3(),a=new THREE.Vector3(),b=a.clone(),v=a.clone();
  let grips=0,jet=0,fan=0;
  const bones=o.userData.arms.map((arm,i)=>arm.map((_,j)=>
    o.getObjectByName('A0'+(i+1)+String(j+1).padStart(2,'0'))));
  assert.equal(bones.length,8);
  for(let i=0;i<215;i++){
    const t=i/12,p=den(s,'octopus',t,atlas);
    o.position.copy(p);o.rotation.set(p.pitch,p.yaw,p.roll,'YXZ');
    soft.restore();motion.update(1/12,p.mode,0,p.rate);
    soft.move(t,0,1/12,p,atlas,!!i);o.updateMatrixWorld(true);
    const arms=o.userData.arms;
    for(let j=0;j<8;j++){
      const q=arms[j];
      assert.equal(q.length,14);
      for(let k=0;k<q.length;k++){
        assert.ok(v.setFromMatrixPosition(bones[j][k].matrixWorld).distanceTo(q[k])<.002);
        assert.ok(q[k].y>-104);
        if(k>0 && k<13)assert.ok(a.subVectors(q[k],q[k-1]).angleTo(b.subVectors(q[k+1],q[k]))<1.1);
      }
    }
    if(arms[0][10].y<-103.62 && prev.distanceTo(arms[0][10])<.035)grips++;
    prev.copy(arms[0][10]);
    const width=arms[2][9].distanceTo(arms[5][9]);
    if(i<30)jet+=width;
    if(i>=180 && i<210)fan+=width;
  }
  assert.ok(grips>3 && fan>jet*1.12,'independent grip and trailing arms: '+[grips,fan,jet]);
  const shapes=new MarineContacts();
  shapes.rig(o,'octopus',1);
  assert.equal(shapes.count,115);
  const point=o.userData.arms[3][10],from=point.clone().addScaledVector(v.set(0,1,0),1.35);
  const to=point.clone().addScaledVector(v,-1.35);
  assert.ok(swimSlide(null,from,to,0,0,{marine:shapes}));
  assert.ok(to.y>point.y);
  motion.dispose();
});
