// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { RoadNetwork, checkAlignment } from '../shared/roads.js';
import { fitRoad, simplifyStroke } from '../shared/road-sketch.js';
import { layoutKey, junctionLanes, normalizeControl, controlAt } from '../shared/road-flow.js';
import { IslandRoads, profileAt, bridgePiers, FORMATION } from '../shared/island-roads.js';
import { buildLaneGraph } from '../shared/lane-graph.js';
import { roadRoute, routePath } from '../shared/car-route.js';
import { normalizeRoad } from '../server/world/road-rules.js';
import { driveLevel } from '../shared/flyovers.js';
import { obstacleRoom } from '../shared/vehicle-traffic.js';
import { TerrainColliders } from '../shared/terrain-physics.js';
import { defaultIsland, Island } from '../shared/terrain.js';

const road = (id, profile, pts, props = {}) => ({ id, name: id, profile, pts: pts.map(([x,z]) => ({ x:x*1e6, z:z*1e6 })), ...props });
const street = road('a','avenue-4',[[-300,0],[300,0]]);
const crossing = road('b','two-lane',[[0,-300],[0,300]]);
const over = road('h','highway-6', [[0,-350],[0,350]], { flyover:true });
const flat = () => 0;
const build = rows => new IslandRoads(rows, flat);
const intersection = net => net.junctions().find(j => j.kind === 'X');
const set = (net, mode, links) => {
  const j = intersection(net);
  const rule = normalizeControl(net,j,{mode, layout:layoutKey(net,j), links});
  net.set({ ...net.get('a'), controls:[rule] });
  return net.toJSON();
};

test('freehand simplifies into editable arcs with exact snapped ends; even a long stroke is bounded', () => {
  const points = Array.from({length: 1801}, (_,i) => ({x:i/3,z:40*Math.sin(i/130)}));
  const pts = simplifyStroke(points, 3);
  assert.equal(pts[0], points[0]); assert.equal(pts.at(-1),points.at(-1));
  assert.ok(pts.length < 30 && pts.length >= 5);
  const r = fitRoad(pts,{id:'test',profile:'highway-4'},200);
  assert.deepEqual(checkAlignment(r),[]); assert.ok(r.pts[1].r > 0);
  assert.equal(simplifyStroke(points,0).length,64);
  const loop = fitRoad([{x:0,z:0},{x:0,z:100},{x:100,z:100},{x:100,z:0}],{id:'test',profile:'country',closed:true},120);
  assert.deepEqual(checkAlignment(loop),[]); assert.ok(loop.pts.every(p=>p.r));
});

test('one-way and speed apply on start/end stretches, across a junction and after reversal', () => {
  for (const reverse of [false,true]) for (const profile of ['ramp','one-way']) {
    const R = build([{...street,profile,reverse,speedMph:25},crossing]), d = reverse ? -1 : 1;
    const lanes = buildLaneGraph(R).roadLanes.filter(l => l.road==='a');
    assert.equal(lanes.length,profile==='ramp'?2:4);
    assert.ok(lanes.every(l=>l.dir===d && Math.abs(l.limit-11.176)<.001));
    assert.equal(roadRoute(R.net,220*d,0,80*d,0),null);
    assert.equal(roadRoute(R.net,220*d,0,-80*d,0),null);
    const legs = roadRoute(R.net,-220*d,0,80*d,0);
    assert.ok(legs.every(l=>l.dir===d));
    const path = routePath(R.net,legs,{plans:R.plans});
    assert.ok(path.vmax.every(v=>v<11.18));
    assert.equal([...R.plans.values()][0].signals.length,3);
    if (profile==='ramp') assert.equal(path.pts[3],0);
  }
  assert.ok(normalizeRoad({...street,speedMph:99}) instanceof Error);
  assert.ok(normalizeRoad({...street,profile:'__proto__'}) instanceof Error);
  assert.ok(normalizeRoad({...street,flyover:true}) instanceof Error);
});

test('custom lane arrows, stop signs and alternate arrivals reach both traffic engines', () => {
  const net = RoadNetwork.fromJSON([street,crossing]);
  const links = [{from:'a:f0',to:['b:f0']},{from:'a:f1',to:['b:f0']}];
  const R = build(set(net,'stop',links)), j=intersection(net);
  const plan = R.plans.get(j.key);
  assert.equal(plan.signalized,false); assert.equal(plan.signs.length,4);
  const turns = buildLaneGraph(R).connectors.filter(c=>c.junction===j.key && c.from.road==='a' && c.from.dir===1);
  assert.equal(turns.length,2); assert.ok(turns.every(c=>c.to.road==='b' && c.to.dir===1 && c.from.stopSign));
  const allowed = roadRoute(net,-180,0,0,200);
  assert.equal(allowed.length,2);
  assert.equal(routePath(net,allowed,{plans:R.plans}).stops[0].kind,'sign');
  const blocked = roadRoute(net,-180,0,180,0);
  assert.ok(!blocked || (blocked.length>2 && blocked[1].id==='b' && blocked[1].dir===1));
  assert.ok(controlAt(net,j));
  net.set({...crossing,profile:'one-way'});
  assert.equal(controlAt(net,intersection(net)), null);
  assert.throws(()=>normalizeControl(net,j,{mode:'auto',links:[]}),/changed/);
});
test('an edited connector moves a scheduled car into the assigned lane; invalid exits refused', () => {
  const net = RoadNetwork.fromJSON([street,crossing]), j = intersection(net);
  const R = build(set(net,'priority',[{from:'a:f0',to:['b:f0']},{from:'a:f1',to:['b:f0','b:b0']}]));
  assert.equal(R.plans.get(j.key).signs.length,2);
  const path = routePath(net,roadRoute(net,-220,0,0,-220),{plans:R.plans});
  assert.equal(path.stops.length,0); // priority approach has no stop
  const k = path.pts.findIndex((x,i)=>!(i%2) && x > -30);
  assert.ok(path.pts[k+1] > 4);
  for (const to of [['a:b0'],['b:f7'],[],['made-up']]) assert.throws(()=>set(net,'signal',[{from:'a:f0',to}]),/exit/);
  assert.equal(junctionLanes(net,j).incoming.length,6);
});
test('flyover is not a junction: two routes, two grades, no turns, pillars or queues in the road below', () => {
  const R = build([street,over]);
  assert.deepEqual(R.flyoverIssues,[]);
  assert.equal(R.net.crossings.length,1);
  assert.equal(R.plans.size,0);
  assert.equal(roadRoute(R.net,-180,0,0,180),null);
  const h=R.prof.get('h');
  assert.ok(Math.abs(profileAt(h,350)-6.9)<.01 && profileAt(h,0)===0 && profileAt(h,700)===0);
  assert.ok(h.y.every((v,i)=>!i || Math.abs(v-h.y[i-1]) <= h.d*.0651));
  assert.ok(driveLevel(R,3,1,0,1)>6.89); assert.equal(driveLevel(R,2,4,1,0),0);
  assert.ok(R.top(0,0)>6.9); assert.ok(R.top(0,0,.04)<.1);
  assert.ok(bridgePiers(R,flat).every(p=>Math.abs(p.z)>14.86));
  assert.equal(obstacleRoom({x:0,z:0,y:8,onDeck:true},1,0,4,{x:2,z:0,y:0,len:4}),Infinity);
  const L = buildLaneGraph(R).roadLanes.filter(l=>l.road==='h');
  assert.equal(L.length,6);
  assert.ok(L.every(l=>Math.abs(l.at(l.len/2,{}).y + FORMATION - 6.9) < .01));
  const short = build([street,road('short','ramp',[[0,-30],[0,40]],{flyover:true})]);
  assert.match(short.flyoverIssues[0].message,/approach/);
});
test('Rapier has distinct drivable surfaces above and below the overpass', async () => {
  await RAPIER.init();
  const island = new Island(defaultIsland({seed:'road-deck',city:{x0:-100,z0:-100,x1:100,z1:100},plainY:.1}),{ roads:[] });
  island.baseHeight = flat;
  island.roads = build([street, over]);
  const physics = new RAPIER.World({x:0,y:-9.8,z:0}), C = new TerrainColliders(RAPIER,physics,island);
  const hit = y => y - physics.castRay(new RAPIER.Ray({x:1,y,z:2},{x:0,y:-1,z:0}),25,true).timeOfImpact;
  C.update([{x:0,z:0}]); physics.step();
  assert.ok(hit(20) - .95 - hit(4) > 5.8); assert.ok(Math.abs(hit(4)+.04)<.05);
  C.clear(); physics.free();
});

test('one-way loops route across the drawing seam and pickups face the traffic', async () => {
  const { kerb } = await import('../server/world/robotaxi.js');
  for (const reverse of [false,true]) {
    const rec = fitRoad([{x:0,z:0},{x:240,z:0},{x:240,z:240},{x:0,z:240}],
      {id:'circle',closed:true,profile:'one-way',reverse},40);
    const R = build([rec]);
    const a = roadRoute(R.net,180,0,80,0), b = roadRoute(R.net,80,0,180,0);
    assert.equal(a.length,1); assert.equal(b.length,1);
    assert.ok([a,b].every(legs=>legs[0].dir===(reverse?-1:1)));
    const long = reverse ? b : a;
    assert.ok(long[0].len>720 && routePath(R.net,long).len>700);
    const taxi=kerb(R.net,{x:135,z:reverse?4:-4},30);
    assert.equal(Math.sign(Math.cos(taxi.yaw)),reverse?-1:1);
    assert.ok(buildLaneGraph(R).roadLanes.every(l=>l.next[0]===l));
  }
});
test('walking and driver height checks retain the road underneath a deck', async () => {
  const { IslandWalk } = await import('../server/sim/island-walk.js');
  const { Vehicles } = await import('../server/world/vehicles.js');
  const { GroundQuery } = await import('../shared/terrain.js');
  const R = build([street,over]);
  const walk = new IslandWalk(R,(x,z)=>R.top(x,z)??0,{isEdge:()=>false});
  const below = [...walk.X.keys()].filter(i=>walk.roadIds[walk.R[i]]==='a' && Math.abs(walk.X[i])<12);
  assert.ok(below.length>0 && below.every(i=>Math.abs(walk.Y[i])<.3));
  const island = {roads:R, belowDeck:(x,z)=>R.grade(x,z,0,true), waterAt:()=>null};
  const ground = new GroundQuery(island), driver = Object.create(Vehicles.prototype);
  driver.terrain={island};driver.players={ground,groundY:(x,z)=>ground.height(x,z)};
  assert.ok(driver.driveGround(2,3,8)>6.9);
  assert.ok(Math.abs(driver.driveGround(2,3,.1))<.1);
});

test('changing traffic keeps cars on the existing pavement and their next move obeys the edit', async () => {
  const { generateWorld } = await import('../server/world/generate.js');
  const { VehicleTraffic } = await import('../shared/vehicle-traffic.js');
  const world=generateWorld({seed:'studio',nx:3,nz:3});
  world.terrain=defaultIsland({seed:'studio',city:{x0:-100,z0:-100,x1:100,z1:100},plainY:.1});
  world.roads=[road('a','one-way',[[320,0],[920,0]]),road('b','two-lane',[[620,-300],[620,300]])];
  const T=new VehicleTraffic(world,{max:0});
  const lane=T.roadLanes.find(l=>l.road==='a'&&l.index===1&&l.s0<100);
  const c=T.car(lane,lane.len-65);
  lane.cars.push(c);T.islandCount++;T.pose(c);
  const x=c.x,z=c.z;
  c.nextLane=lane.next[0];c.nextLane.reserved.add(c.id);
  world.roads=set(RoadNetwork.fromJSON(world.roads),'stop',[{from:'a:f1',to:['b:f0']}]);
  world.roads.find(r=>r.id==='a').speedMph=15;
  assert.deepEqual(T.setRoads(world),[]);
  assert.equal(T.all.get(c.id),c);assert.equal(c.nextLane,undefined);
  assert.ok(Math.hypot(c.x-x,c.z-z)<.01);assert.ok(c.lane.stopSign);
  let stopped=false;
  for(let t=0;t<400&&c.lane.road!=='b';t++){
    T.step(.1,t*.1,12);
    if(c.lane.road==='a') {
      assert.ok(c.v<=15*.44704+.0001);
      if(c.lane.len-c.s<10&&c.v<.35)stopped=true;
    }
  }
  assert.ok(stopped);assert.equal(c.lane.road,'b');assert.equal(c.lane.dir,1);
  assert.deepEqual(T.setRoads({...world,roads:[]}),[c.id]);
  assert.equal(T.islandCount,0);
});
