// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import {SceneWaterObstacles,rockComponents} from '../client/js/render/water-scene-obstacles.js';
import {RiverFluid} from '../client/js/render/river-fluid.js';
import {Island,defaultIsland} from '../shared/terrain.js';
import {registerHooks} from 'node:module';
import * as T from 'three';
const hooks=registerHooks({resolve(spec,ctx,next){
 if(spec==='./scene.js')return {url:'data:text/javascript,export const GU={uTime:{value:0},uWet:{value:0},uDay:{value:1}}',shortCircuit:true};
 return next(spec,ctx);
}});
const {buildRiverInteractions,riverObstacles}=await import('../client/js/render/river-interactions.js');
hooks.deregister();
const obstacle={x:0,z:0,r:.7,seed:26,speed:1.1,ground:-.6,y:0,dx:1,dz:0};

const near=(x,y,e=.0001)=>assert.ok(Math.abs(x-y)<e,`${x} != ${y}`);

test('actual island placements stay grounded and discoverable as individual smooth stones',()=>{
  const island=new Island(defaultIsland({seed:'rivers-test:island',city:{x0:-470,z0:-300,x1:470,z1:300},plainY:.1}));
  const items=riverObstacles(island,256);
  assert.ok(items.length>20);
  const group=buildRiverInteractions(items.map(Object.freeze));
  const batches=group.children.filter(m=>m.userData.waterObstacle);
  assert.equal(batches.length,3);
  assert.equal(batches.reduce((n,m)=>n+m.count,0),items.length);
  assert.equal(new Set(batches.map(m=>m.material)).size,1);
  const colours=new Set(), matrix=new T.Matrix4();
  for(const mesh of batches){
    assert.ok(mesh.isInstancedMesh&&mesh.receiveShadow&&!mesh.material.flatShading);
    const geo=mesh.geometry;
    assert.equal(rockComponents(geo).length,1);
    assert.ok(geo.index.count/3<=450);
    const p=geo.attributes.position,n=geo.attributes.normal;
    // A closed two-manifold with shared vertices including the seam and poles.
    const edges=new Map();
    for(let j=0;j<geo.index.count;j++){
      const a=geo.index.getX(j),b=geo.index.getX(j%3===2?j-2:j+1);
      const edge=Math.min(a,b)*p.count+Math.max(a,b);
      edges.set(edge,(edges.get(edge)??0)+1);
    }
    assert.ok([...edges.values()].every(k=>k===2));
    for(let j=0;j<p.count;j++){
      const normal=new T.Vector3().fromBufferAttribute(n,j);
      near(normal.length(),1);
      const u=new T.Vector3().fromBufferAttribute(p,j);u.y-=.5;
      assert.ok(normal.dot(u)>0);
    }
    for(let i=0;i<mesh.count;i++){
      colours.add(new T.Color().fromBufferAttribute(mesh.instanceColor,i).getHex());
      mesh.getMatrixAt(i,matrix);
      const bb=geo.boundingBox.clone().applyMatrix4(matrix);
      const o=items.find(k=>Math.hypot(k.x-matrix.elements[12],k.z-matrix.elements[14])<.001);
      assert.ok(bb.min.y<o.ground&&bb.max.y>o.y+.04&&bb.max.y<o.y+.04+o.r*.76);
    }
  }
  assert.ok(colours.size>10);
  const scene=new T.Scene();scene.add(group);
  const snapshot=new SceneWaterObstacles(scene).capture(-8192,-8192,16384);
  assert.equal(snapshot.sources['river-channel-rocks'],items.length);
  for(const o of items){
    const q=snapshot.sample(o.x,o.z,o.y+.04,o.ground,1);
    assert.ok(q.contacts>0&&q.open<1);
  }
  group.userData.dispose();
});

test('actual scene geometry changes solver porosity, not an obstacle whitelist or spray',()=>{
  const scene=new T.Scene();
  const fluid=new RiverFluid({sample:()=>({level:.04,join:1,width:8,factor:1,current:{x:2,z:0}})},
    {height:()=>obstacle.ground},[],{n:32,cell:1});
  const group=buildRiverInteractions([obstacle],fluid);
  scene.add(group);fluid.attachScene(scene);
  for(let i=0;i<40;i++){fluid.update(obstacle,i/30);group.userData.update(obstacle,i/30);}
  assert.ok(fluid.contactCells>0&&fluid.solver.porosity.some(p=>p<1));
  assert.deepEqual(fluid.sceneSnapshot.sources,{'river-channel-rocks':1});
  group.visible=false;
  for(let i=40;i<80;i++)fluid.update(obstacle,i/30);
  assert.equal(fluid.sceneSnapshot.shapes.length,0);
  assert.equal(fluid.contactCells,0);
  fluid.dispose();group.userData.dispose();
});

function sampleRun({speed=3,r=.7,height=0,position=obstacle,weight=1,ground=-.6}={}){
  let reads=0,frames=0,sheets=0,drops=0,peak=0;
  const group=buildRiverInteractions([{...obstacle,r}],{
    sample:()=>{reads++;return {height,weight,u:speed,v:0};},ground:{height:()=>ground}
  });
  const splash=group.getObjectByName('river-impact-splash');
  const {position:p,aPacket:packet}=splash.geometry.attributes;
  for(let i=0;i<240;i++){
    group.userData.update(position,i/60);
    const {index,drawRange}=splash.geometry;
    assert.equal(splash.visible,drawRange.count>0);
    if(!splash.visible)continue;
    frames++;
    assert.ok(drawRange.count<=index.count);
    for(let j=0;j<drawRange.count;j++){
      const k=index.getX(j),x=p.getX(k),y=p.getY(k),z=p.getZ(k);
      assert.ok(k<p.count&&packet.getZ(k)>=0&&packet.getZ(k)<=1);
      assert.ok(Number.isFinite(x+y+z)&&Math.hypot(x,z)<r*4);
      if(packet.getW(k)>0)drops++;else sheets++;
      peak=Math.max(peak,y);
    }
  }
  const stone=group.children[0],base=stone.instanceMatrix.array[13];
  const wet=base+stone.geometry.attributes.aStone.getX(0);
  group.userData.dispose();
  return {reads,frames,sheets,drops,peak,wet};
}
test('intermittent spray responds to incident current, contact width, water level and camera distance',()=>{
  const rapid=sampleRun(), small=sampleRun({r:.48}), quiet=sampleRun({speed:1.2});
  assert.ok(rapid.frames>quiet.frames&&quiet.frames>0&&rapid.frames<240);
  assert.ok(rapid.sheets>0&&rapid.drops>small.drops&&rapid.peak>small.peak);
  assert.ok(rapid.peak<.6);
  assert.equal(sampleRun({speed:0}).frames,0);
  assert.equal(sampleRun({height:1}).frames,0);
  assert.equal(sampleRun({height:-1}).frames,0);
  assert.equal(sampleRun({ground:.25}).frames,0);
  assert.ok(sampleRun({position:{x:52,z:0,y:24}}).frames>0,'spray survives an elevated view of the reach');
  const far=sampleRun({position:{x:0,z:0,y:100}});
  assert.equal(far.frames,0);assert.equal(far.reads,0);
  const raised=sampleRun({height:.06});
  near(raised.wet,.1);near(raised.peak-rapid.peak,.06,.035);
  near(sampleRun({weight:0,height:2}).wet,.04);
  assert.deepEqual(sampleRun(),rapid);
});

test('reversed upstream splash touches a real triangle on the reduced mobile mesh',()=>{
  const fluid={cell:1.5,sample:()=>({weight:1,u:-3,v:0,height:0})};
  const group=buildRiverInteractions([obstacle],fluid),[rock,splash]=group.children;
  assert.equal(rock.geometry.index.count/3,320);
  const {position:p,aPacket:packet}=splash.geometry.attributes;
  for(let i=0;i<60;i++){
    group.userData.update(obstacle,i/60);
    if(!splash.visible||packet.getW(0)!==0)continue;
    // The middle of the base row straddles the point traced on the stone.
    const origin=new T.Vector3().fromBufferAttribute(p,2).lerp(new T.Vector3().fromBufferAttribute(p,3),.5);
    assert.ok(origin.x>0,'upstream is now positive X');
    const outward=new T.Vector3(origin.x,origin.y-.04,origin.z).normalize();
    const ray=new T.Raycaster(origin.clone().addScaledVector(outward,2),outward.negate());
    const [hit]=ray.intersectObject(rock);
    assert.ok(hit&&hit.point.distanceTo(origin)<.001);
    group.userData.dispose();return;
  }
  assert.fail('expected a sheet');
});

test('a bead follows gravity after leaving the shoulder even if incident velocity reverses',()=>{
  let speed=3;
  const group=buildRiverInteractions([obstacle],{sample:()=>({u:speed,v:0,weight:1,height:0})});
  const splash=group.getObjectByName('river-impact-splash');
  const {aPacket:packet,position:p,aVelocity:v}=splash.geometry.attributes;
  let bead,dt=1/240;
  for(let i=0;i<150&&!bead;i++){
    group.userData.update(obstacle,i*dt);
    for(let j=0;j<splash.geometry.drawRange.count;j++){
      const k=splash.geometry.index.getX(j);
      if(packet.getW(k)>0&&v.getY(k)>.3){
        bead={i,k,x:p.getX(k),y:p.getY(k),vx:v.getX(k),vy:v.getY(k),r:packet.getW(k)};
        break;
      }
    }
  }
  assert.ok(bead);
  speed=-3;
  group.userData.update(obstacle,(bead.i+1)*dt);
  // Identify the same bead even if another delayed bead appeared in front.
  const k=Array.from(splash.geometry.index.array.slice(0,splash.geometry.drawRange.count)).find(k=>packet.getW(k)===bead.r);
  assert.notEqual(k,undefined);
  near(p.getX(k),bead.x+bead.vx*dt,1e-6);
  near(p.getY(k),bead.y+bead.vy*dt-4.905*dt*dt,1e-6);
  near(v.getY(k),bead.vy-9.81*dt,1e-6);
  group.userData.update({x:500,z:500},1);
  assert.equal(splash.geometry.drawRange.count,0);
  group.userData.dispose();
});

test('the standard material injects filtered stone relief and wet sheen without a sampler; disposal releases both batches',()=>{
  const group=buildRiverInteractions([obstacle]);
  const stone=group.children[0],shader={...T.ShaderLib.standard,uniforms:{}};
  stone.material.onBeforeCompile(shader);
  assert.match(shader.vertexShader,/vFreeboard=localStone.y/);
  assert.match(shader.fragmentShader,/dFdx\(relief\)/);
  assert.match(shader.fragmentShader,/roughnessFactor=clamp/);
  assert.deepEqual(Object.keys(shader.uniforms),['uRainWet']);
  let disposed=0;
  for(const mesh of group.children)for(const obj of [mesh.geometry,mesh.material])obj.addEventListener('dispose',()=>disposed++);
  group.userData.dispose();
  assert.equal(disposed,4);
  const empty=buildRiverInteractions([]);
  empty.userData.update(obstacle,1);empty.userData.dispose();
});
