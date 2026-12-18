// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Nav } from '../server/sim/nav.js';
import { Router,Plan } from '../server/sim/plan.js';
import { makeGrid } from '../shared/city.js';
import { defaultIsland } from '../shared/terrain.js';
import { worldRoads, protectedStreets } from '../shared/city-roads.js';
import { streetRule,checkCityAccess } from '../shared/city-control.js';
import { layoutKey,junctionLanes,defaultExits } from '../shared/road-flow.js';
import { VehicleTraffic } from '../shared/vehicle-traffic.js';
import { sigOffset, sigCycle, pedLight, WALK_BAND, GROUND_Y } from '../shared/constants.js';
import { signalFor, walkFor } from '../shared/road-kit.js';
import { roadRoute,routePath,driveTimetable } from '../shared/car-route.js';
import { normalizeWorldModule,accessRoadPath, roadEndOf } from '../shared/world-modules.js';
import { moduleRoads } from '../shared/module-roads.js';
import { roadProblems } from '../server/world/road-rules.js';
import { Editor } from '../server/world/edit.js';
import { cityFrontages,landing } from '../shared/city-frontage.js';
import { doorWalk } from '../shared/door-access.js';
const grid={nx:4,nz:4,road:20.7264,bw:100.44,bd:69.96}, g=makeGrid(grid);
function fixture(){
  const terrain=defaultIsland({seed:'streets',city:{x0:g.minX,x1:g.maxX,z0:g.minZ,z1:g.maxZ},plainY:.1});
  const w={grid:{...grid},roads:[],buildings:[],stations:[],levels:[],terrain,version:0};
  const net=worldRoads(w), j=net.junctions().find(j=>j.x===0&&j.z===0);
  const op={op:'road.control',key:j.key,layout:layoutKey(net,j),mode:'signal',links:[]};
  return {w,net,j,op};
}
const um=x=>Math.round(x*1e6);
const rec=P=>({id:'access',profile:'two-lane',name:'City connection',pts:P.map(({x,z,r})=>({x:um(x),z:um(z),...(r?{r:um(r)}:{})}))});
const flat={heightAt:()=>0,level:0};

const building={idx:0,block:5,x:-g.px/2,z:-g.pz/2,w:15,d:16,door:{x:1,w:2},type:'office'};
const radio=()=>normalizeWorldModule({kind:'radio',x:g.X[0]-145,z:14,rot:0});
test('doors, preview, actual walks and rotated park gates agree on the original block',()=>{
  const {w,net}=fixture(), nav=new Nav(w);
  const before=structuredClone(w);
  assert.ok(protectedStreets(w.grid));
  assert.ok(!protectedStreets({...grid,road:14}));
  for(const [side,rot] of [0,90,180,270].entries()){
    const b={...building,rot}, [f]=cityFrontages(g,b), [a]=nav.accessFor(b);
    const q=net.nearest(a.bx,a.bz,15);
    assert.equal(a.side,side);
    assert.equal(q.id,['grid-s2','grid-a2','grid-s1','grid-a1'][side]);
    assert.equal(um(q.dist),um(g.hr+WALK_BAND));
    assert.deepEqual(doorWalk(w,{...b,block:0}).b,{x:a.bx,z:a.bz});
    assert.equal(um(Math.hypot(f.edge.x-a.bx,f.edge.z-a.bz)),1750000);
    const [x,z]=f.normal;
    for(const p of landing(f,b.door.w)) assert.ok((p.x-f.edge.x)*x+(p.z-f.edge.z)*z>=0);
    const park={...b,type:'park'};
    assert.equal(new Set(cityFrontages(g,park).map(p=>p.road)).size,4);
    assert.equal(nav.accessFor(park).length,4);
  }
  assert.deepEqual(w,before);
});
test('traffic edit is atomic; a banned left reroutes instead of a U-turn; never redraw the city',()=>{
  const {w,op}=fixture(),nav=new Nav(w),before=structuredClone(w),old=nav.carNetwork();
  const patches=[],editor=new Editor({world:w,sim:{nav,people:[]},save(){},onPatches(p){patches.push(...p)}});
  const apply=ops=>editor.apply(ops,'test',{atomic:true}), from='grid-s2:f0';
  const rule={...op,bias:'streets',links:[{from,to:[from]}]};
  assert.equal(apply([rule,{...op,layout:'stale'}]).ok,false);
  assert.ok(!w.cityControls);assert.equal(patches.length,0);
  assert.match(apply({...op,links:[{from,to:['grid-a2:b0']}]}).error,/through/);
  assert.match(apply({...op,bias:'unsafe'}).error,/signal plan/);
  const route=N=>roadRoute(N.net,-50,2,2,-40,{grid:g});
  assert.equal(route(old).length,2);
  assert.ok(apply(rule).ok);
  const next=nav.carNetwork(),legs=route(next);
  assert.notEqual(next,old);
  assert.ok(legs.length>2);
  assert.ok(!legs.some((a,i)=>i&&legs[i-1].id===a.id&&legs[i-1].dir===-a.dir));
  assert.ok(patches.some(p=>p.k==='roads'&&p.cityOnly));
  assert.ok(apply({...op,mode:'auto'}).ok);
  assert.deepEqual(w.cityControls,[]);assert.equal(route(nav.carNetwork()).length,2);
  for(const k of ['grid','buildings','stations','levels','roads','terrain'])assert.deepEqual(w[k],before[k]);
});
test('even individually valid lane exits cannot disconnect a whole block',()=>{
  const {w,net,op}=fixture();
  const noTurns=net.junctions().filter(j=>j.arms.length>2).map(j=>{
    const {incoming,outgoing}=junctionLanes(net,j);
    const links=incoming.filter(a=>defaultExits(a,outgoing).includes(a.key)).map(a=>({from:a.key,to:[a.key]}));
    return streetRule(net,j,{...op,layout:layoutKey(net,j),links});
  });
  assert.throws(()=>checkCityAccess(w,noTurns),/cut off/);
});
test('every control preserves the pedestrian phase, crosswalks and diagonals',()=>{
  const {w,op}=fixture();
  for(const extra of [{bias:'avenues'},{bias:'streets'},{bias:'left'},{mode:'stop'},{mode:'priority'},{}]){
    const {plans}=new Nav({...w,cityControls:[{...op,...extra}]}).carNetwork(), p=plans.get(op.key);
    assert.equal(p.diagonals.length,2);assert.equal(p.crosswalks.length,4);
    assert.equal(p.signs.length,extra.mode==='stop'?4:extra.mode==='priority'?2:0);
    for(let t=0;t<54;t+=.25){
      assert.equal(walkFor(p,t),pedLight(12,t));
      const green=p.arms.map((a,k)=>signalFor(p,k,t)?p.phases[k]:null).filter(s=>s!=null);
      assert.ok(new Set(green).size<2);if(pedLight(12,t))assert.equal(green.length,0);
    }
  }
});
test('cars on the same pavement obey a new split, a full stop, and WALK without being replaced',()=>{
  const {w,op}=fixture(), T=new VehicleTraffic(w,{max:0});
  const l=T.lanes.find(l=>l.axis===1&&l.dir===1&&l.stops.some(st=>st.ix===12)), st=l.stops.find(st=>st.ix===12);
  const c=T.car(l,0),s=st.s-c.len/2-.1; c.v=0;c.s=s;l.cars.push(c);
  const t=54-sigOffset(12);
  T.step(.1,t+15,8);assert.equal(c.v,0);
  T.setCityControls({...w,cityControls:[{...op,bias:'streets'}]});
  T.step(.1,t+15.1,8);assert.ok(c.v>0);
  c.s=s;c.v=0;
  const signed={...w,cityControls:[{...op,mode:'stop'}]};
  T.setCityControls(signed);
  for(let k=0;k<15;k++)T.step(.1,t+18+k/10,8);
  assert.equal(c.s,s);T.step(.1,t+19.6,8);assert.ok(c.v>0);
  assert.equal(T.all.get(c.id),c);
  c.s=s;c.v=0;T.step(.1,t+35,8);assert.equal(c.s,s);
  const {net,plans}=new Nav(signed).carNetwork();
  const path=routePath(net,roadRoute(net,-45,2,45,2,{grid:g}),{plans,grid:g});
  assert.ok(path.stops[0].fullStop);
  const {ks,ts}=driveTimetable(path,t+12,{plans});
  assert.ok(ks.some((k,i)=>i&&k===ks[i-1]&&ts[i]-ts[i-1]>=1.25));
});
test('detect an open end without any drawn roads; reject claimed land, mid-block and occupied connections',()=>{
  const {w}=fixture(), m=radio(), M=moduleRoads(w,null,{cityOnly:true});
  const P=accessRoadPath(m,M,flat), r=rec(P);
  assert.equal(M.target(P.at(-1)).id,'grid-a0');
  assert.deepEqual(P[0],roadEndOf(m));
  assert.deepEqual(roadProblems(w,r),[]);
  const poly=[[-56,-3],[-48,-3],[-48,3],[-56,3]].map(([x,z])=>({x:um(g.X[0]+x),z:um(z)}));
  assert.match(roadProblems(w,r,{lots:[{id:'fixture',poly,holder:'owner'}]}).join(' '),/crosses lot/);
  assert.match(roadProblems(w,rec([{x:g.X[0]-145,z:40},{x:g.X[0],z:40}])).join(' '),/middle of a block/);
  assert.ok(!moduleRoads({...w,roads:[r]},null,{cityOnly:true}).target(P.at(-1)));
  const tilted=accessRoadPath({...m,z:m.z+12},M,flat);
  assert.equal(tilted.at(-1).z,tilted.at(-2).z);
  assert.ok(accessRoadPath(m,M,{level:60,heightAt:()=>0})?.steep);
});
test('the new sidewalks turn around the curb and cross the edge street on WALK, both ways',()=>{
  const {w}=fixture(),P=accessRoadPath(radio(),moduleRoads(w,null),flat);
  w.roads=[rec(P)];const nav=new Nav(w),router=new Router(w,nav);
  const A=nav.accessFor(building)[0],B=nav.walkAccess(P[0].x,5);
  assert.equal(nav.walk().portals.length,2);
  for(const p of nav.walk().portals){assert.ok(p.bend.length>3);assert.equal(p.cross.ix,10)}
  for (const [a,b] of [[A,B],[B,A]]){
    const pts=nav.streetPolyline(a,b),k=pts.findIndex(p=>p.c&&p.edge);
    assert.ok(k>0);assert.equal(pts[k].ix,10);
    assert.equal(um(Math.abs(pts[k].x-pts[k-1].x)),um(g.road+2*WALK_BAND));
    const plan=new Plan(54-sigOffset(10),{...pts[k-1],y:GROUND_Y});
    router.crossing(plan,pts[k],pts[k],{speed:.9});
    assert.ok(plan.segs[0].h && plan.segs.some(s=>s.y===0));
    assert.ok(sigCycle(10,plan.end)>34);assert.equal(plan.y,GROUND_Y);
  }
});
test('skewed avenue and both T corners keep the waiting point inside the public sidewalk',()=>{
  for (const i of [0,2,4]){
    const {w}=fixture();
    const pts=[{x:g.X[i]+.6,z:g.Z[0]-150},{x:g.X[i],z:g.Z[0]}];
    w.roads=[{...rec(pts),profile:'avenue-4'}];
    const nav=new Nav(w), W=nav.walk();
    assert.equal(W.portals.length,2);
    for(const p of W.portals){
      assert.equal(p.cross.ix,i);
      const dx=Math.abs(p.cross.x-nav.P[2*p.city]), dz=Math.abs(p.cross.z-nav.P[2*p.city+1]);
      assert.ok(Math.min(dx,dz)<.001);
      assert.ok(Math.max(dx,dz)>g.road+2*WALK_BAND);
      assert.ok(p.bend.length);
    }
  }
});
test('a failed boundary lookup cannot be treated as empty land',()=>{
  const {w}=fixture(),editor=new Editor({world:w});
  editor.rights={property:{under(){throw new Error('unavailable')}}};
  assert.throws(()=>editor.lotsUnder([{x:0,z:0}]),/verify lot boundaries/);
});
test('a slow walker finishes even the longest avenue diagonal before the next green',()=>{
  const {w}=fixture(),router=new Router(w,new Nav(w)),d=g.hr+WALK_BAND;
  for(let t=0;t<54;t+=.5){
    const p=new Plan(t,{x:-d,z:-d,y:GROUND_Y});
    router.crossing(p,{ix:12,ba:5,bb:10},{x:d,z:d},{speed:.8});
    assert.ok(p.segs.some(s=>s.cross));
    assert.ok(pedLight(12,p.end));
  }
});
