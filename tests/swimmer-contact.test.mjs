// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildBoulders } from '../client/js/render/river-boulders.js';
import { channelFooting, SceneWaterObstacles } from '../client/js/render/water-scene-obstacles.js';
import { bodyWater, rockFloor, canStep, drift, braceAtRock, swimDraft } from '../client/js/render/swimmer-contact.js';
import { SwimmerWater, coupleBody } from '../client/js/render/swimmer-water.js';
import { RiverFluidSolver } from '../client/js/render/river-fluid-solver.js';

const river = { kind: 'river', level: 0, bed: -2, flow: { x: 1, z: 0 }, slope: .01 };
const lake = { kind: 'lake', level: 0, bed: -2 };
function site(w = river) {
  return { ground: { water: () => w, height: () => -2 }, rivers: {} };
}
function boulder(t, lite = false) {
  const group = new THREE.Group(), o = {x:0,z:0,r:.84,seed:11,speed:1,ground:-2,y:0,dx:1,dz:0};
  const stones = buildBoulders(group, [o], n => .5 + Math.sin(n * 25) * .49, {value:0}, lite);
  group.userData.footing = channelFooting(stones.sources);
  t.rivers.interactions = group;
  return stones;
}
test('wet/dry contact uses the real instanced rock crown across a bin boundary and before streaming', () => {
  for (const lite of [true, false]) {
    const t = site(), stones = boulder(t, lite);
    const top = rockFloor(t, 0, 0);
    assert.ok(top > .2 && top <= stones.sources[0].crest + 1e-5);
    assert.ok(Number.isFinite(rockFloor(t, -.4, .04)));
    assert.equal(rockFloor(t, 1.8, 0), -Infinity);
    assert.equal(braceAtRock(t, 1.15, 0, -Math.PI/2, 0), true);
    assert.equal(braceAtRock(t, 1.15, 0, Math.PI/2, 0), false);
    assert.equal(bodyWater(t, 0, -1, 0), null);
    assert.equal(bodyWater(t, 1.8, -1, 0).bed, -2);
    stones.dispose();
  }
});
test('streamed water slabs support feet but not their empty corners or the space between instances', () => {
  const t = site(), scene = new THREE.Group();
  const slab = new THREE.InstancedMesh(new THREE.SphereGeometry(.8), new THREE.MeshBasicMaterial(), 2);
  slab.name = 'scatter-waterSlab-4';
  slab.setMatrixAt(0, new THREE.Matrix4().makeTranslation(1, -1.2, 0));
  slab.setMatrixAt(1, new THREE.Matrix4().makeTranslation(5, -1.2, 0));
  scene.add(slab);
  t.rivers.fluid = {sceneSnapshot: new SceneWaterObstacles(scene).capture(-4,-4,12,0)};
  assert.ok(Math.abs(bodyWater(t,1,-1,0).bed + .4) < .01);
  assert.equal(rockFloor(t,3,0), -Infinity);
  assert.equal(rockFloor(t,1.78,.78), -Infinity);
  assert.ok(rockFloor(t,5,0) > -.5);
});
test('a swimmer can pull up, but current, diving and pressing at tall cliffs cannot climb', () => {
  const step = (h, into, dive = false) => canStep(h,-.93,.36,river,true,dive,into);
  assert.equal(step(.53,true),true);
  assert.equal(step(.53,false),false);
  assert.equal(step(.53,true,true),false);
  assert.equal(step(1.2,true),false);
  assert.equal(canStep(.32,0,.36,null,false,false,true),true);
  assert.equal(canStep(.55,0,.36,null,false,false,true),false);
});
test('under a bridge use the real river bed; a high road is not a river', () => {
  const t = site(null);
  t.ground.under = (x,z,y) => y < 2 ? { h:-3, water:river } : null;
  assert.equal(bodyWater(t,0,3,0),null);
  assert.equal(bodyWater(t,0,-1,0).bed,-3);
});
test('finite current is added in world space, never overwhelms upstream strokes, respects eddies and depth', () => {
  const t = site();
  const d = drift(t,0,0,river,0);
  assert.ok(d.x > .4 && d.x < 1.25 && d.z === 0);
  assert.ok(drift(t,0,0,river,0,false).x < d.x);
  assert.ok(drift(t,0,0,river,0,true,true).x < d.x);
  t.rivers.flowIndex = {sample: () => ({level:0,current:{x:0,z:-10}})};
  const eddy = drift(t,0,0,river,0);
  assert.ok(eddy.x === 0 && eddy.z < -.9 && eddy.z > -1.25);
  assert.deepEqual(drift(t,0,0,null,0),{x:0,z:0});
});
test('calm lakes do not invent a river; wind and lake flow give drift; no pull from a different cascade', () => {
  const t = site(lake);
  t.rivers.flowIndex = {sample: () => ({level:3,current:{x:2,z:0}})};
  assert.deepEqual(drift(t,0,0,lake,0),{x:0,z:0});
  t.rivers.waveField = {weather:{wind:{speed:7,dir:Math.PI/2}}};
  t.rivers.fluid = {sample: () => ({weight:.7,u:-.2,v:0})};
  const d = drift(t,0,0,lake,0);
  assert.ok(d.x < -.1 && d.z > .08);
});
test('moving body entrains water and creates foam without modifying bed, solids, other levels or water mass', () => {
  const s = new RiverFluidSolver({n:8,cell:1,open:false});
  for (let i=0;i<64;i++) s.set(i,{depth:2,level:0});
  s.set(26,{depth:0,solid:true}); s.set(28,{depth:2,level:4});
  s.set(19,{depth:0,solid:false}); s.core.sync();
  const h = s.h.slice(), bed = s.core.bed.slice(), fluid = {solver:s,x:0,z:0};
  for (let i=0;i<60;i++) coupleBody(fluid,3.5,3.5,0,1.3,0,1,1,1/60);
  s.core.sync();
  assert.deepEqual(s.h,h); assert.deepEqual(s.core.bed,bed);
  for (const k of [26,28,19,63]) {assert.equal(s.foam[k],0); assert.equal(s.u[k],0);}
  assert.ok(s.u[27] > .3 && s.u[27] < 1.3 && s.v[35] > 0 && s.foam[27] > .2);
  assert.equal(coupleBody(fluid,3.5,3.5,0,NaN,0,1,1,1/60),false);
});
test('still body brakes current, but not still water; swimming pushes successive shoulders apart', () => {
  const s = new RiverFluidSolver({n:8,cell:1,open:false}), f={solver:s,x:0,z:0};
  for(let i=0;i<64;i++) s.set(i,{depth:2,level:0,u:i===27?1:0});
  s.core.sync();
  coupleBody(f,3.5,3.5,0,0,0,1,0,.05);s.core.sync();
  assert.ok(s.u[27] < 1 && s.u[27] > .7);assert.equal(s.foam[28],0);
  coupleBody(f,3.5,3.5,0,0,0,1,1,.05);s.core.sync();
  assert.ok(s.v[19] < 0 && s.v[35] > 0);
});
function scene() {
  const app = {terrain:site(),stage:{camera:{position:{x:0,z:0}}}}, marks=[], drops=[];
  const q = new SwimmerWater(app, () => ({marks:{splash:(...p)=>marks.push(p)},spray:{drop:(...p)=>drops.push(p)}}));
  return {app,q,marks,drops};
}
test('local body emits alternating foam and drops; no surface trail underwater, after teleport or aboard', () => {
  const {app,q,marks,drops} = scene();
  const p = app.player = {active:true,ctx:-1,swim:true,wet:river,x:0,y:-1,z:0,yaw:0,speed:1.25};
  for(let i=0;i<31;i++) {p.z+=1/30;q.begin(1/30,i/30);}
  assert.ok(marks.length >= 5 && marks.length <= 7 && drops.length > 20);
  assert.ok(marks[0][0]*marks[1][0]<0 && marks[1][3].pfoam>0);
  const n=marks.length;p.diving=true;
  for(let i=31;i<50;i++)q.begin(1/30,i/30);
  p.diving=false;p.x=40;q.begin(1/30,50/30);app.boating={active:true};q.begin(1/30,51/30);
  assert.equal(marks.length,n);assert.equal(q.tracks.size,0);
});
test('continuous contact follows the live waterline even without a splash, then clears on descent',()=>{
  const {app,q}=scene(), frames=[];
  q.fx=()=>({marks:{splash(){},bathers:rows=>frames.push(rows.map(r=>({...r})))},spray:{drop(){}}});
  const p=app.player={active:true,ctx:-1,swim:true,wet:river,x:0,y:-1.4,z:0,yaw:.2,
    speed:0,swimMove:0,swimPhase:.4,look:{app:{height:1.08}}};
  q.begin(.033,1);q.finish();
  const [tread]=frames[0];
  assert.equal(tread.size,1.08);
  assert.deepEqual([tread.stroke,tread.prone,tread.phase,tread.strength],[0,0,.4,1]);
  p.speed=2;p.swimMove=.93;p.yaw=1.2;
  q.begin(.033,1.033);q.finish();
  const [crawl]=frames[1];
  assert.ok(crawl.stroke>.85 && crawl.yaw===1.2 && crawl.prone===.93);
  p.diving=true;p.y=-1.8;
  q.begin(.033,1.066);q.finish();assert.deepEqual(frames[2],[]);
  p.diving=false;p.swim=false;p.y=-.48;
  q.begin(.033,1.099);q.finish();assert.ok(frames[3][0].strength<.5);
  app.boating={active:true};
  q.begin(.033,1.132);q.finish();assert.deepEqual(frames[4],[]);
});
test('surface contacts retain the local body and the nearest neighbors regardless of update order',()=>{
  const {app,q}=scene();
  const contacts=[];
  q.fx=()=>({marks:{bathers:list=>contacts.push(...list.map(r=>r.x))}});
  app.player={active:true,ctx:-1,swim:true,wet:river,x:10,y:-1.4,z:0,yaw:0,speed:0};
  q.begin(.03,1);
  for(const x of [8,2,6,5,1,4,3])q.remote('p'+x,{x,y:-1.1,z:0,yaw:1},true,true,false);
  q.finish();assert.deepEqual(contacts,[10,1,2,3]);
});

test('agents float and feel bounded drift, stand on rock; remote players do not receive duplicate current', () => {
  const {app,q,marks}=scene(),stones=boulder(app.terrain);
  const remote={x:5,y:-1,z:0,yaw:0};let p;
  for(let i=0;i<90;i++){
    q.begin(1/30,i/30);p=q.agent(1,5,-2,0,0,true);q.remote('guest',remote,true,true,false);
  }
  assert.ok(p.x>5.3 && p.x<6.8 && p.swim && Math.abs(p.y+1.145)<1e-6);
  assert.equal(remote.x,5);assert.ok(marks.length>0);
  const on=q.agent(1,0,-2,0,0,true);assert.ok(on.y>.2 && !on.swim);
  assert.equal(q.agent(1,5,4,0,0,true),null);
  q.begin(.1,4);assert.equal(q.routes.size,0);assert.equal(q.tracks.size,0);
  stones.dispose();
});

test('bubbles follow current, use the shared spray budget safely, and expire after the stroke', async () => {
  const {createSplashBatch} = await import('../client/js/render/river-boulder-splash.js');
  const fluid = {sample: () => ({weight:1,u:1.2,v:0,height:.08}), renderBed: () => -1};
  const spray = createSplashBatch([],fluid,{value:1},n=>.5+.49*Math.sin(n*23));
  const eye = {x:0,y:2,z:0};
  spray.update(eye,0);
  for(let i=0;i<80;i++)spray.stroke(0,0,0,0,0,1);
  const geo = spray.mesh.geometry, {position,aPacket} = geo.attributes;
  assert.ok(position.count < 65536);
  const centre = time => {
    spray.update(eye,time);
    assert.ok(geo.drawRange.count > 0 && geo.drawRange.count <= 64*9*6);
    let x=0;
    for(let i=0;i<geo.drawRange.count;i++){
      const k=geo.index.getX(i);
      assert.ok(k<position.count && aPacket.getW(k)<0 && position.getY(k)>.08);
      x+=position.getX(k);
    }
    return x/geo.drawRange.count;
  };
  assert.ok(centre(.14)+.11 < centre(.36));
  spray.update(eye,1.1);
  assert.equal(geo.drawRange.count,0);spray.dispose();
});

test('scheduled crossing meets the rock once instead of snapping upstream when the drift reaches it first', () => {
  const {app,q}=scene(),stones=boulder(app.terrain);
  let prev=-5, foot, walking=false;
  for(let i=0;i<=120;i++){
    q.begin(1/30,i/30);
    const p=q.agent(4,-4+i/30,-2,0,Math.PI/2,true);
    assert.ok(p.x>=prev-.015, 'no jump back on contact');
    const route = bodyWater(app.terrain,-4+i/30,-2,0);
    if (route && route.level-route.bed>1.15) assert.ok(p.swim,'drift alone must not strand an agent');
    if(walking)assert.ok(!p.swim);
    prev=p.x; foot=p.y; walking=!p.swim;
  }
  assert.ok(walking && foot>.2);stones.dispose();
});

test('waterline follows both compact and expanded character height, prone and treading', () => {
  const tall = Array(13);tall[12]=1.1;
  assert.equal(swimDraft(tall,1),swimDraft({height:1.1},1));
  assert.ok(swimDraft(tall,0)>swimDraft({height:.9},0));
  assert.ok(swimDraft(tall,1)<swimDraft(tall,0));
});
