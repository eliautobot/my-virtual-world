// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import './helpers/client-paths.mjs';
import { den } from '../client/js/render/abyss-ecology.js';
import { cephalopod } from '../client/js/render/cephalopod.js';
import { marineMotion } from '../client/js/render/marine-motion.js';
import { MarineContacts } from '../client/js/render/marine-contacts.js';
import { OctopusEscape } from '../client/js/render/octopus-escape.js';
import { soffit,vault } from '../client/js/render/ocean-habitat.js';

const site={id:5,x:0,z:0,angle:0,sin:0,cos:1,sea:0,base:-95,length:28,width:7.6,mega:true,cave:true};
const water={ground:{height:()=>-98}};
const base={x:0,y:-94,z:0,yaw:Math.PI,pitch:.05,roll:0,drive:0,pulse:0,mode:'Idle',rate:1};
const at=z=>({x:0,y:-94,z});
function step(escape,t,diver,{atlas=water,s=site,buddies,pose=base}={}){
  escape.patrolTime(s,t);
  const p={...pose};
  escape.react(p,atlas,diver,buddies);
  return p;
}

test('only an approaching or close swimmer in sight triggers a jet, including a diving companion',()=>{
  const e=new OctopusEscape();
  assert.equal(step(e,0,null).escape,undefined);
  assert.equal(step(e,.1,{...at(-12),speed:7}).escape,undefined);
  // A closing gap due to the patrol alone is not diver motion.
  assert.equal(step(e,.2,at(-12),{pose:{...base,z:-1}}).escape,undefined);
  assert.equal(step(e,.3,at(-11.8)).escape,'Startled');
  const buddy={diving:false,body:at(-7)};
  const s={...site,id:6},buddies=new Map([[1,buddy]]);
  assert.equal(step(e,.4,null,{s,buddies}).escape,undefined,'previous site leaked');
  buddy.diving=true;
  assert.equal(step(e,.5,null,{s,buddies}).escape,'Startled');
  const atlas={...water,section:(x,z)=>z< -3 && z> -4?{top:-86,ceiling:-Infinity}:null};
  assert.equal(step(e,.6,at(-7),{atlas}).escape,undefined);
  assert.equal(step(e,.7,at(-7)).escape,'Startled');
});

test('mantle leads a fast stroke, coasts, returns slowly and cannot loop on a stationary diver',()=>{
  const e=new OctopusEscape(),speeds=[],seen=new Set();
  let high=0,low=0,prev;
  for(let i=0;i<=18*30;i++){
    const p=step(e,i/30,at(-7));
    if(p.escape)seen.add(p.escape);
    if(i>12*30)assert.equal(p.escape,undefined);
    high=Math.max(high,p.squeeze||0);low=Math.min(low,p.squeeze||0);
    if(prev){
      const v=(p.z-prev.z)*30;
      speeds.push(v);
      assert.ok(v<12.7 && v> -2.4);
      if(v>5){
        assert.ok(-Math.cos(p.yaw)>.99 && p.jet>.94);
        assert.ok(p.mode==='Travel');
      }
    }
    prev=p;
  }
  assert.deepEqual([...seen],['Startled','Escaping','Gliding','Returning']);
  assert.ok(Math.max(...speeds)>10 && speeds[21]>speeds[15] && speeds[21]>speeds[43]);
  assert.ok(low<-.05 && high>.2);
  assert.deepEqual(prev,{...base,chamber:site});
  step(e,18.1,at(-16));
  assert.equal(step(e,18.2,at(-7)).escape,'Startled');
  for(let i=1;i<=118;i++)step(e,18.2+i/10,at(-19));
  assert.equal(step(e,30.1,at(-7)).escape,undefined,'cooldown ended too soon');
});

test('a crossing directly behind does not flip the turn; long frames never skip the coast',()=>{
  const e=new OctopusEscape();
  let last=base,far=0;
  for(let i=0;i<=120;i++){
    const pose={...base,yaw:Math.PI+.12*Math.sin(i*.12)};
    const p=step(e,i*.1+(i>22?.25:0),at(7),{pose});
    assert.ok(Math.abs(p.yaw-last.yaw)<.32);
    assert.ok(Math.hypot(p.x-last.x,p.z-last.z)<1.27);
    far=Math.max(far,-p.z);
    last=p;
  }
  assert.ok(far>9);
  assert.equal(step(e,18,null).escape,undefined,'a stale flight must not resume');
});

test('the sweep includes the mantle, a mid-course reef, the rock ceiling and the bed',()=>{
  for(const barrier of ['reef','bed','roof','wall']){
    let probes=0;
    const blocked=(x,z)=>z>7.6 && z<8.8;
    const atlas={
      ground:{height:(x,z)=>barrier==='bed' && blocked(x,z)?-90:-98},
      section:(x,z)=>blocked(x,z) && (barrier==='roof'||barrier==='wall')?
        {top:-80,ceiling:barrier==='wall'?-Infinity:-93}:null,
      solids:{distance(x,y,z,r){
        probes++;
        return barrier==='reef'?Math.min(r,Math.max(0,Math.abs(z-8.2)-.5)):r;
      }}
    };
    const e=new OctopusEscape();
    let far=0;
    for(let i=0;i<=130;i++){
      const p=step(e,i*.1,at(-7),{atlas});
      if(i===0)assert.equal(p.escape,'Startled');
      far=Math.max(far,p.z);
      assert.ok(p.z-2.7*Math.cos(p.yaw)<7.6 && p.y>=-95);
    }
    assert.ok(far>=2.6 && far<5,barrier+' '+far);
    assert.ok(probes<500,'repeated the route search');
  }
  const atlas={...water,solids:{distance:(x,y,z,r)=>r>.5?0:r}};
  assert.equal(step(new OctopusEscape(),0,at(-6),{atlas}).escape,undefined,'no free course');
});

test('compact production rig closes the web and bends round vault walls without losing swimmer contacts',async()=>{
  const file=await readFile(new URL('../client/assets/abyss/octopus-compact.glb',import.meta.url));
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(()=>({name:'headless',loadTexture:()=>Promise.resolve(new THREE.Texture())}));
  const {scene,animations}=await loader.parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),'');
  const o=new THREE.Group(),motion=marineMotion(scene,animations),soft=cephalopod('octopus',o,scene);
  o.add(scene);o.scale.setScalar(1.042);
  const s={...site,id:350967288,base:-89};
  const atlas={ground:{height:(x,z)=>-98+.18*z+.25*x}};
  const ctrl=new OctopusEscape(),contacts=new MarineContacts(),v=new THREE.Vector3();
  const start=den(s,'octopus',1,atlas),diver={...start,z:start.z+7};
  let narrow=Infinity,wide=0,last;
  for(let i=-15;i<=225;i++){
    const t=1+i/15,p=den(s,'octopus',ctrl.patrolTime(s,t),atlas);
    ctrl.react(p,atlas,i<0?null:diver);
    const interest=i<0?0:1-.9*(p.jet||0);
    o.position.copy(p);o.rotation.set(p.pitch,p.yaw,p.roll,'YXZ');
    soft.restore();motion.update(1/15,p.mode,interest,p.rate);
    soft.move(t,interest,1/15,p,atlas,i!==-15);o.updateMatrixWorld(true);
    if(last)assert.ok(last.distanceTo(o.position)<.86,'jump leaving the patrol');
    last=o.position.clone();
    const tips=o.userData.armTips;
    const width=Math.max(...tips.map(tip=>Math.abs(o.worldToLocal(v.copy(tip)).x)));
    if(i<0)wide=Math.max(wide,width);
    if(p.escape==='Escaping'){
      narrow=Math.min(narrow,width);
      assert.ok(tips.every(tip=>o.worldToLocal(v.copy(tip)).z>4.5));
      contacts.parts.length=0;contacts.frame++;
      contacts.rig(o,'octopus',o.scale.x);
      assert.equal(contacts.count,115);
      assert.ok(contacts.parts.at(-1).b.distanceTo(tips[7])<.001);
    }
    if(p.escape)for(const q of o.userData.arms.flat().concat(tips)){
      const rib=vault(s,q.z);
      assert.ok(Math.abs(q.x)<rib.width && q.y<soffit(rib,q.x) && q.y>atlas.ground.height(q.x,q.z));
    }
  }
  assert.ok(wide>6 && narrow<wide*.42);
  motion.dispose();
});
