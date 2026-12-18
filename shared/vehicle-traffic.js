// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Authoritative ambient traffic using Next's existing straight lanes, following and signal rules; on an island world
// (WP4.5) also along the roads beyond the city (shared/lane-graph.js): city lanes that reach a road's start at the
// city edge carry on onto it, and cars come back in the same way; junctions are taken one conflicting move at a time.
import {makeGrid} from './city.js';
import {sigLight,HELD_PAST,THROUGH,SIGN_PAUSE} from './constants.js';
import {signalFor,sectionOf} from './road-kit.js';
import {cityRoadSet} from './city-roads.js';
import {RNG} from './rng.js';
import {Island} from './terrain.js';
import {buildLaneGraph,connectorPoints,curveSpeed,PathLane} from './lane-graph.js';
import {DEFAULT_ROAD_PROFILES} from './roads.js';
import {VEHICLE_KINDS as K, utilityModel, coupeSize, VEHICLE_BODY_COLORS as BODY, VEHICLE_BUS_COLORS as BUS} from './vehicle-specs.js';
const STOP=11.7,GAP=2.4,OFFSETS=[1.85,5],SUM=K.reduce((n,k)=>n+k.p,0);
/** The city's lane centres and stop lines (m): the avenue's own lanes and the road kit's stop bars once the grid is widened
 *  to it (shared/city-roads.js), else today's 14 m street. */
export function cityLanes(grid){const set=cityRoadSet(grid);return set?{offsets:sectionOf(set.profiles['avenue-4']).lanes.map(l=>l.o),stop:set.stopAt}:{offsets:OFFSETS,stop:STOP};}
// Bind the authoritative straight lanes by grid index and approach, never by array order.
function bindCityStops(lanes,world,set){
 const rules = new Map((world.cityControls || []).map(c=>[c.key,c]));
 const byIndex = new Map(), g=makeGrid(world.grid);
 if(rules.size){
  set ??= cityRoadSet(world.grid,world.roads,undefined,world.cityControls);
  for(const p of set?.plans.values()||[])if(rules.has(p.key)&&p.signalized){
   const i=Math.round((p.x-g.X[0])/g.px),j=Math.round((p.z-g.Z[0])/g.pz);
   byIndex.set(j*(g.nx+1)+i,p);
  }
 }
 for(const l of lanes)for(const st of l.stops){
  delete st.control;
  const plan=byIndex.get(st.ix);
  if(!plan)continue;
  const arm=plan.arms.findIndex(a=>(l.axis===0?a.d.z:a.d.x)*l.dir<-.95);
  if(arm>=0)st.control={plan,arm,stop:!!plan.arms[arm].stopSign};
 }
}
function cityLight(l,st,c,d,t){
 const a=st.control;
 if(!a)return sigLight(st.ix,t,l.axis);
 if(a.stop){
  if(c.cityStopped!==st){
   if(c.v<.2 && d<.5){c.cityStopped=st;c.cityResume=t+SIGN_PAUSE;}
   return 0;
  }
  if(t<c.cityResume)return 0;
 }
 return signalFor(a.plan,a.arm,t);
}
// Roads beyond the city: a car per this many metres of lane at full density, at most ISLAND_MAX; braking for junctions.
const ISLAND_SPACING=300,ISLAND_MAX=200,DECEL=2.5,PORTAL_NEAR=8,CITY_LIMIT=DEFAULT_ROAD_PROFILES['avenue-4'].speedLimit;
// Bumper clearance in metres. Use the lane width, not the other vehicle's
// length, for the lateral test (a bus one lane over must not stop this lane).
// A same-lane leader stays a leader even inside the braking distance. For
// crossing moves the vehicle already alongside has priority; don't lock both.
export const QUEUE_LOOK = 65;
export function queueRoom(along, side, len, otherLen, alignment = 1) {
  if (!(along > 0 && along <= QUEUE_LOOK) || Math.abs(side) >= (otherLen < 1 ? 1.42 : 2.25)) return Infinity;
  const crossing = Math.abs(alignment) < .55;
  if ((crossing || Math.abs(side) > 1.6) && along < len / 2 + .6) return Infinity;
  const rear = crossing ? Math.min(1.2, otherLen / 2) : otherLen / 2;
  return Math.max(0, along - rear - len / 2 - (otherLen < 1 ? 1 : GAP));
}
// At a shallow merge, each nose can project the other car a few cm
// ahead. Order the pair on their common heading, so only one yields.
// A tie goes to the car on the left (the through lane at a kerb).
export function leadsMerge(c, fx, fz, o, ox, oz) {
  const x = o.x - c.x, z = o.z - c.z;
  if (Math.abs(x) > 6 || Math.abs(z) > 6 || fx * ox + fz * oz < .55) return false;
  const along = (fx + ox) * x + (fz + oz) * z;
  return along < 0 || (along === 0 && (fx + ox) * z > (fz + oz) * x);
}
export function obstacleRoom(c, fx, fz, len, o, otherLen = o.len) {
  const x = o.x - c.x, z = o.z - c.z;
  // Anything outside the look-ahead (plus lane width) cannot project
  // into this queue. Most pairs in a busy city end here.
  if (Math.abs(x) > QUEUE_LOOK + 1 || Math.abs(z) > QUEUE_LOOK + 1) return Infinity;
  if (Math.abs(c.y - o.y) > 4 && (c.onDeck || o.onDeck)) return Infinity;
  if (o.fx !== undefined && leadsMerge(c, fx, fz, o, o.fx, o.fz)) return Infinity;
  // Where two city lanes narrow to one, the connector swings inward.
  // Its tangent alone can point at a car waiting on the opposite side.
  // Verify that the actual curve and exit stay clear of that lane.
  const lane = c.lane;
  if (o.fx !== undefined && fx * o.fx + fz * o.fz < -.8 &&
      lane?.junction?.startsWith('portal@') && lane.to?.at && Math.abs(fx * z - fz * x) < 2.25) {
    const lateral = p => o.fx * (p.z - o.z) - o.fz * (p.x - o.x);
    const side = Math.sign(lateral(c));
    if (lane.pts.every(p => lateral(p) * side >= 2.25) &&
        lateral(lane.to.at(Math.max(0, c.s + fx * x + fz * z - lane.len), {})) * side >= 2.25) return Infinity;
  }
  return queueRoom(fx * x + fz * z, fx * z - fz * x, len, otherLen,
    o.fx === undefined ? 1 : fx * o.fx + fz * o.fz);
}

export function trafficDensity(h){const day=h>6.5&&h<21.5?1:0,g=(c,w)=>Math.exp(-(((h-c)/w)**2));return Math.min(1,.14+.3*day+.42*g(8.4,1.3)+.48*g(17.7,1.6)+.1*g(12.5,1.5));}
export class VehicleTraffic {
 constructor(world,{seed='traffic',nextId=1,max=330}={}){
  this.g=makeGrid(world.grid);this.rng=new RNG(seed);this.nextId=nextId;this.max=max;this.lanes=[];this.all=new Map();
  this.city=cityLanes(world.grid);
  if(!this.g.empty){   // (no city: only the roads' lanes)
   for(let i=0;i<=this.g.nx;i++)for(const d of [1,-1])for(const o of this.city.offsets)this.addLane(0,d,i,o);
   for(let j=0;j<=this.g.nz;j++)for(const d of [1,-1])for(const o of this.city.offsets)this.addLane(1,d,j,o);}
  this.graphLanes=[];this.roadLanes=[];this.roadLen=0;this.islandCount=0;this.stamp=0;
  if(world.terrain&&world.roads?.length)this.addRoads(world);
  bindCityStops(this.lanes,world,this.citySet);
  this.allLanes=[...this.lanes,...this.graphLanes];
 }
 random(){return this.rng.float();}
 addLane(axis,dir,k,off){const g=this.g,lo=axis===0?g.minZ:g.minX,hi=axis===0?g.maxZ:g.maxX,start=dir>0?lo:hi,stops=[];
  (axis===0?g.Z:g.X).forEach((c,m)=>{const s=dir>0?c-this.city.stop-start:start-c-this.city.stop;if(s>1)stops.push({s,ix:axis===0?m*(g.nx+1)+k:k*(g.nx+1)+m});});stops.sort((a,b)=>a.s-b.s);
  // The first intersection's stop line can be outside the map. Traffic
  // entering here must still respect a turn already crossing its lane.
  const entryIx=axis===0?(dir>0?0:g.nz)*(g.nx+1)+k:k*(g.nx+1)+(dir>0?0:g.nx);
  this.lanes.push({axis,dir,entryIx,fixed:axis===0?g.X[k]-dir*off:g.Z[k]+dir*off,start,len:hi-lo,stops,cars:[],next:[],feeders:[],limit:CITY_LIMIT});
 }
 /** Rebuild after an administrator's edit. Retain ordinary traffic on unchanged
  * pavement, but discard old reservations and never transplant a car in a turn. */
 setRoads(world){const gone=[],previous=this.graphLanes;this.bridgeRoads=null;this.citySet=null;this.portals=null;
  for(const l of this.lanes){l.next=[];l.feeders=[];for(const c of l.cars){c.nextLane=undefined;c.queuedAt=undefined;}}
  this.graphLanes=[];this.roadLanes=[];this.roadLen=0;this.islandCount=0;
  if(world.terrain&&world.roads?.length)this.addRoads(world);
  bindCityStops(this.lanes,world,this.citySet);
  this.allLanes=[...this.lanes,...this.graphLanes];
  const byLane=new Map(),key=l=>l.road+':'+l.dir+':'+l.index;
  for(const l of this.roadLanes){
   const k=key(l);if(!byLane.has(k))byLane.set(k,[]);
   byLane.get(k).push(l);
  }
  for(const old of previous)for(const c of old.cars){
   this.release(c);
   const choices=old.kind==='road'&&byLane.get(key(old));
   let kept=false;
   if(choices){
    const at=old.at(c.s,{}),station=old.dir>0?old.s0+c.s:old.s1-c.s;
    for(const l of choices){
     let s=l.dir>0?station-l.s0:l.s1-station;
     if(l.G.closed)s=((s%l.G.length)+l.G.length)%l.G.length;
     if(s<c.len/2||s>l.len-c.len/2)continue;
     const p=l.at(s,{});
     if(Math.hypot(p.x-at.x,p.y-at.y,p.z-at.z)>.15)continue;
     c.lane=l;c.s=s;c.stopped=undefined;c.thru=0;c.thruL=null;c.waits=null;
     c.v=Math.min(c.v,this.speed(c,l));l.cars.push(c);this.pose(c);
     this.islandCount++;kept=true;break;
    }
   }
   if(!kept){this.all.delete(c.id);gone.push(c.id);}
  }
  for(const l of this.roadLanes)if(l.cars.length>1)l.cars.sort((a,b)=>b.s-a.s);
  return gone;}
 // A control change doesn't rebuild the pavement, cancel rides or drop
 // reservations. A car already committed to entering finishes its movement.
 setCityControls(world){
  const set=this.citySet=cityRoadSet(world.grid,world.roads,undefined,world.cityControls);
  bindCityStops(this.lanes,world,set);
  if(set)for(const P of this.portals||[])for(const A of P.in){
   const plan=A.signal?.portal&&set.plans.get(A.signal.plan.key);
   if(!plan)continue;
   A.signal.plan=plan;
   A.stopSign=!!plan.arms[A.signal.arm].stopSign;
  }
 }
 /** The roads beyond the city and the links between them and the city's lanes at its edge. */
 addRoads(world){
  const island=new Island(world.terrain,{roads:world.roads});if(!island.roads)return;
  // where a road joins the city: at its edge, or (a widened city, shared/city-roads.js) at the centre of the edge
  // street's junction it joins, its lanes starting at that junction's stop bar and obeying its lights
  const g=this.g,set=this.citySet=cityRoadSet(world.grid,world.roads,undefined,world.cityControls),edge=(x,z,lo0,hi0,lo1,hi1)=>x>=lo0-1&&x<=hi0+1&&z>=lo1-1&&z<=hi1+1&&(Math.abs(x-lo0)<1||Math.abs(x-hi0)<1||Math.abs(z-lo1)<1||Math.abs(z-hi1)<1);
  const onEdge=set?(x,z)=>edge(x,z,g.X[0],g.X.at(-1),g.Z[0],g.Z.at(-1)):(x,z)=>edge(x,z,g.minX,g.maxX,g.minZ,g.maxZ);
  this.bridgeRoads=island.roads.net.crossings?.length?island.roads:null;
  const G=buildLaneGraph(island.roads,{isPortal:onEdge,portalTrim:set?set.stopAt+0.4:undefined});
  this.portals=G.portals;
  if(set)for(const P of G.portals){const J=[...set.plans.values()].find(J=>Math.hypot(J.x-P.x,J.z-P.z)<1);if(!J?.signalized)continue;
   for(const A of P.in){const arm=J.arms.findIndex(a=>a.id===A.road);if(arm>=0){A.signal={plan:J,arm,portal:true};if(J.arms[arm].stopSign)A.stopSign=true;}}}
  const near=set?PORTAL_NEAR+g.hr:PORTAL_NEAR;
  for(const lane of G.roadLanes)if(island.roads.net.get(lane.road)?.speedMph)lane.posted=true;
  this.graphLanes=G.lanes;this.roadLanes=G.roadLanes;this.roadLen=G.roadLanes.reduce((n,l)=>n+l.len,0);
  const ends=l=>{const a=this.cityPose(l,0,{}),b=this.cityPose(l,l.len,{}),h={dx:Math.cos(a.yaw),dz:-Math.sin(a.yaw)};return{start:{x:a.x,y:0,z:a.z,...h},end:{x:b.x,y:0,z:b.z,...h}};};
  for(const P of G.portals){
   const made=[],link=(A,a,B,b,id)=>{const pts=connectorPoints(a,b),C=new PathLane({id,pts,limit:curveSpeed(pts,Math.min(A.limit,B.limit)),junction:`portal@${Math.round(P.x)},${Math.round(P.z)}`,from:A,to:B});A.next.push(C);B.feeders.push(C);made.push(C);this.graphLanes.push(C);};
   for(const l of this.lanes){const e=ends(l);
    // city lanes ending at the portal, heading out: on to each lane leaving it; lanes arriving there: into the city lanes starting at it
    if(Math.hypot(e.end.x-P.x,e.end.z-P.z)<near&&e.end.dx*P.ux+e.end.dz*P.uz>.9)for(const B of P.out)link(l,e.end,B,B.end(false),`${B.id}<city`);
    if(Math.hypot(e.start.x-P.x,e.start.z-P.z)<near&&e.start.dx*P.ux+e.start.dz*P.uz<-.9)for(const A of P.in)link(A,A.end(true),l,e.start,`${A.id}>city`);
   }
   for(let i=0;i<made.length;i++){made[i].conflicts.push(made[i]);for(let k=i+1;k<made.length;k++)if(made[i].to===made[k].to){made[i].conflicts.push(made[k]);made[k].conflicts.push(made[i]);}}
  }
 }
 car(l,s){let x=this.random()*SUM,k=K.length-1;for(let i=0;i<K.length;i++){x-=K[i].p;if(x<0){k=i;break;}}const p=k===5?BUS:BODY;
  const id=this.nextId++,c={id,k,s,len:k===2?utilityModel(id).L:k===0?coupeSize(id).L:K[k].L,v:K[k].v*.8,vmax:K[k].v*(.85+this.random()*.25),col:parseInt(p[(this.random()*p.length)|0].slice(1),16),mode:0,driver:0,lane:l};if(l.posted)c.v=Math.min(c.v,this.speed(c,l));this.all.set(c.id,c);return c;
 }
 /** Cars wanted on the roads beyond the city at this hour. */
 islandTarget(hour){return Math.round(Math.min(ISLAND_MAX,this.roadLen/ISLAND_SPACING)*trafficDensity(hour));}
 fill(hour){const spacing=this.lanes.reduce((n,l)=>n+l.len,0)/Math.max(1,Math.round(this.max*trafficDensity(hour)));for(const l of this.lanes){let s=l.len-this.random()*spacing;while(s>0&&this.all.size<this.max){const c=this.car(l,s);l.cars.push(c);s-=c.len+GAP+spacing*(.3+this.random()*1.4);}}
  const want=this.islandTarget(hour);if(!want)return;const gap=this.roadLen/want;
  for(const l of this.roadLanes){let s=l.len-this.random()*gap;while(s>0&&this.islandCount<want){const c=this.car(l,s);l.cars.push(c);this.islandCount++;s-=c.len+GAP+gap*(.5+this.random());}}
 }
 /** Let go of a car's junction commitments (it leaves the road network or is taken over by a driver). */
 release(c){if(c.nextLane?.reserved)c.nextLane.reserved.delete(c.id);if(c.lane?.reserved)c.lane.reserved.delete(c.id);c.nextLane=undefined;c.queuedAt=undefined;}
 remove(c){if(c.lane){c.lane.cars=c.lane.cars.filter(x=>x!==c);if(c.lane.graph)this.islandCount--;}this.release(c);this.all.delete(c.id);}
 detach(c){if(c.lane){c.lane.cars=c.lane.cars.filter(x=>x!==c);if(c.lane.graph)this.islandCount--;}this.release(c);c.lane=null;}
 cityPose(l,s,c){const a=l.start+l.dir*s;c.x=l.axis===0?l.fixed:a;c.z=l.axis===0?a:l.fixed;c.y=0;c.yaw=l.axis===0?(l.dir>0?-Math.PI/2:Math.PI/2):(l.dir>0?0:Math.PI);return c;}
 pose(c){if(c.mode!==0)return c;const l=c.lane;
  c.onDeck=!!this.bridgeRoads&&l.kind==='road'&&!!this.bridgeRoads.net.get(l.road)?.flyover;
  return l.graph?l.at(c.s,c):this.cityPose(l,c.s,c);}
 /** Where a car goes at the end of its lane: a city lane at a portal carries on onto the roads beyond while they want
  *  more cars; on those roads, any of the moves the junction allows. Null: the car leaves at the city's edge. */
 choose(l,c,islandWant){const N=l.next;if(!N.length)return null;
  if(!l.graph&&(this.islandCount>=islandWant||this.random()>=.85))return null;
  return N[(this.random()*N.length)|0];}
 /** Don't block the box: a junction is entered only when the lane beyond it has room for the whole car (the product owner
  *  2026-10-21: traffic on the drawn roads stood still at junctions — a car went in, stopped on its connector behind a
  *  queue reaching back to the junction, and held up every crossing move, until queues locked round whole blocks). */
 /** Don't block the box in the city: the room beyond the junction at a lane's stop for car n of the lane — the cars
  *  ahead of it in its lane (the city's own and, in this.laneCars, the residents' and players'), nearest first, up to
  *  the first standing or crawling: the lane beyond the crossing lanes must hold it and every moving car between. */
 exitRoom(l,n,c,st){const exit=st.s+this.city.stop+this.city.offsets.at(-1)+2,C=l.cars,O=this.laneCars?.get(l),nx=l.stops[l.stops.indexOf(st)+1],line=nx?nx.s:Infinity,far=nx?line:exit+110;let need=c.len+GAP+.3,k=n-1,m=0,queued=false;
  if(O)while(m<O.length&&O[m].s<=c.s)m++;
  for(;;){const a=k>=0?C[k]:null,o=O&&m<O.length?O[m]:null,x=a&&(!o||a.s<=o.s)?a:o;if(!x||x.s>far)break;
   if(x===a)k--;else m++;
   if(!queued&&x.v<2){if(x.s-x.len/2-exit<need)return false;queued=true;}
   need+=x.len+GAP+.3;}
  return !nx||line-exit>=need;}
 /** The cars people drive and ride in, by the city lane they are in (for exitRoom): { s, len, v } nearest the lane's start first. */
 binLanes(obstacles){const M=new Map();if(!this.cityBlocks)return M;
  for(const o of obstacles){if(!(o.len>1)||o.fx===undefined)continue;const ax=Math.abs(o.fx)>.75?1:Math.abs(o.fz)>.75?0:-1;if(ax<0)continue;
   const dir=(ax===1?o.fx:o.fz)>0?1:-1,side=ax===1?o.z:o.x,along=ax===1?o.x:o.z;
   for(const l of this.lanes){if(l.axis!==ax||l.dir!==dir||Math.abs(l.fixed-side)>1.6)continue;const s=dir*(along-l.start);if(s<0||s>l.len)break;
    (M.get(l)||M.set(l,[]).get(l)).push({s,len:o.len,v:o.v||0});break;}}
  for(const a of M.values())a.sort((p,q)=>p.s-q.s);return M;}
 room(N,c){const X=N.to;if(!X)return true;const r=X.cars.at(-1);return !r||r.s-r.len/2>=Math.min(c.len+GAP+1,X.len*.5);}
 // Parallel lanes on a drawn road can merge into the same exit. Always taking the
 // first lane in graph order can strand the second through successive green lights.
 // Yield only to a longer-waiting lead car on green that can actually clear the box.
 olderQueue(N,c,t){
  for(const path of N.to.feeders){
   if(path===N)continue;
   const from=path.from,other=from?.cars[0];
   if(!other||other.nextLane!==path||other.queuedAt==null||other.queuedAt>=(c.queuedAt??t))continue;
   const signal=from.signal;
   if(signal&&signalFor(signal.plan,signal.arm,t)===2&&path.free(other)&&this.room(path,other))return true;
  }
  return false;
 }
 speed(c,l){return l.graph?Math.min(l.limit*(c.vmax/K[c.k].v)*(c.k===5?.8:1),l.limit*(l.posted?1:1.05)):c.vmax;}
 /** One step. `obstacles`: what traffic must not drive into ({ x, z, len }: cars people drive, people on foot); a car
  *  slows and stops for one ahead of it in its own lane. */
 step(dt,t,hour,obstacles=[]){this.laneCars=obstacles.length?this.binLanes(obstacles):null;const stamp=++this.stamp,islandWant=this.graphLanes.length?this.islandTarget(hour):0;
  for(const l of this.allLanes){const C=l.cars;for(let n=0;n<C.length;n++){const c=C[n];if(c.stepped===stamp)continue;c.stepped=stamp;const front=c.s+c.len/2;let gap=1e9,cap=Infinity,leaderSpeed=0,w=null;   // (w: the car it is held by, for a standoff — server/sim/drive-traffic.js)
   if(n>0){const a=C[n-1];gap=a.s-a.len/2-front-GAP;leaderSpeed=a.v;w=a;}
   // the end of the lane: look into the next one; a junction is entered only when committed to (free when reached)
   if(n===0&&l.next.length){if(c.nextLane===undefined)c.nextLane=this.choose(l,c,islandWant);const N=c.nextLane;
    if(N){const toEnd=l.len-c.s;
     // a signalled junction (shared/road-kit.js): green any move, the arrow only left turns, amber only if it can't stop
     let go=true,green=false;if(l.signal&&N.kind==='path'&&!N.reserved.has(c.id)){if(c.v<.35&&l.len-front<4)c.queuedAt??=t;const lt=signalFor(l.signal.plan,l.signal.arm,t);green=lt===2;go=green||(lt===3&&N.turn==='left')||(lt===1&&l.len-front<c.v*c.v/6+.5);}
     // a stop sign: stop at the bar (nearly still, within a few metres of the lane's end), then go when the way is free
     if(l.stopSign&&N.kind==='path'&&!N.reserved.has(c.id)){
      if(c.stopped!==l.id){
       go=false;
       if(c.v<.35&&l.len-front<4){c.stopped=l.id;c.signResume=t+(l.signal?.portal?SIGN_PAUSE:0);}
      }else if(t<c.signResume)go=false;
     }
     if(go&&N.kind==='path'&&!N.reserved.has(c.id)&&toEnd<=c.v*c.v/(2*DECEL)+c.len/2+4&&N.free(c)&&this.room(N,c)&&
        !(green&&N.to?.feeders?.length>1&&this.olderQueue(N,c,t)))N.reserved.add(c.id);
     if(N.kind==='path'&&!N.reserved.has(c.id)){if(l.len-front-.5<gap){gap=l.len-front-.5;w=null;}}
     else{const r=N.cars.at(-1);if(r){const g2=l.len-front+r.s-r.len/2-GAP;if(g2<gap){gap=g2;w=r;}}}
     cap=Math.sqrt(N.limit*N.limit+2*DECEL*Math.max(0,toEnd));}}
   // (held up too long by a car people ride in, or by a junction that stays full: it goes on through for a moment — lights and its own lane still rule it)
   const thru=c.thru>t;let by=0;
   if(obstacles.length&&!thru){
    if(c.x===undefined)this.pose(c);
    const fx=Math.cos(c.yaw),fz=-Math.sin(c.yaw);
    for(const o of obstacles){
     const room=obstacleRoom(c,fx,fz,c.len,o);
     if(room<gap){gap=room;leaderSpeed=o.fx===undefined?0:(o.v||0)*(fx*o.fx+fz*o.fz);w=o.r||o;by=o.r&&o.fx!==undefined&&fx*o.fx+fz*o.fz>.55?0:2;}
    }
   }
   // Check after following distance and obstacles, so green never
   // queues the tail of a bus across the junction. The final city
   // exit has its own portal reservation (or leaves the network).
   if(l.stops)for(const st of l.stops){
    const d=st.s-front;if(d<-.4&&!(c.v<1&&d>-HELD_PAST))continue;if(d>60)break;   // (standing just over the bar: still held by it)
    const lt=cityLight(l,st,c,d,t);
    const blocked=this.cityBlocks?.get(st.ix)&(1<<l.axis);
    const spill=this.cityBlocks&&st.s+2*this.city.stop<l.len&&((leaderSpeed<2&&gap<d+this.city.stop+this.city.offsets.at(-1)+2+c.len)||((d>=c.v*c.v/6||c.v<1)&&!this.exitRoom(l,n,c,st)));
    const red=!(lt===2||lt===1&&c.v>1&&d<c.v*c.v/6+.5),jam=!thru&&(d>=0||c.v<1)&&(blocked||spill);
    if(jam||red){if(d-.1<gap){gap=d-.1;w=null;by=red?0:3;}}   // (an amber is run only by a car already moving)
    break;
   }
   c.waits=w&&gap<1.5&&c.v<.3?w:null;
   if(c.v>.3||c.mv===undefined)c.mv=t;if(c.thru&&(t>=c.thru||c.lane!==c.thruL||c.s-c.thruS>THROUGH.m)){c.thru=0;c.mv=t;}
   if(!thru&&by&&gap<1.5&&t-c.mv>=THROUGH.after){c.thru=t+THROUGH.s;c.thruL=l;c.thruS=c.s;this.throughs=(this.throughs||0)+1;}
   const des=Math.min(this.speed(c,l),cap,Math.sqrt(Math.max(0,6.4*gap))),dv=des-c.v;c.v=Math.max(0,c.v+(dv>0?Math.min(dv,2.4*dt):Math.max(dv,-9*dt)));
   // A late merge, a newly visible car or a long tick can leave less room
   // than the normal braking ramp needs. Never integrate through a leader.
   if(c.v*dt>gap)c.v=0;
   c.s+=c.v*dt;this.pose(c);
  }
  while(C.length&&(C[0].nextLane?C[0].s>l.len:C[0].s-C[0].len/2>l.len)){const c=C.shift();
   if(c.nextLane)this.moveTo(c,l,c.nextLane,c.s-l.len);else{if(l.graph)this.islandCount--;this.release(c);this.all.delete(c.id);}}}
  if(!this.lanes.length){   // no city to drive in from (a world without one): the roads' cars are topped up where their lanes start
   const want=this.islandTarget(hour);
   for(let tries=0;tries<6&&this.islandCount<want&&this.roadLanes.length;tries++){const l=this.roadLanes[(this.random()*this.roadLanes.length)|0],last=l.cars.at(-1);if((!last||last.s-last.len/2>14)&&(l.feeders||[]).every(f=>!f.cars.length&&!f.reserved?.size)){
    if(obstacles.length){const entry=l.at(0,{});if(obstacles.some(o=>Math.hypot(o.x-entry.x,o.z-entry.z)<8+o.len/2))continue;}
    l.cars.push(this.car(l,0));this.pose(l.cars.at(-1));this.islandCount++;}}
   return;}
  let n=this.all.size-this.islandCount,want=Math.round(this.max*trafficDensity(hour));for(let tries=0;tries<6&&n<want;tries++){const l=this.lanes[(this.random()*this.lanes.length)|0],last=l.cars.at(-1);if((!last||last.s-last.len/2>14)&&l.feeders.every(f=>!f.cars.length&&!f.reserved.size)){
    if(this.cityBlocks?.get(l.entryIx)&(1<<l.axis))continue;
    if(obstacles.length){const entry=this.cityPose(l,0,{});if(obstacles.some(o=>Math.hypot(o.x-entry.x,o.z-entry.z)<8+o.len/2))continue;}
    l.cars.push(this.car(l,0));this.pose(l.cars.at(-1));n++;}}
 }
 moveTo(c,from,N,s){if(from.reserved)from.reserved.delete(c.id);if(!from.graph&&N.graph)this.islandCount++;else if(from.graph&&!N.graph)this.islandCount--;
  c.lane=N;c.s=s;c.cityStopped=undefined;c.nextLane=undefined;c.queuedAt=undefined;N.cars.push(c);this.pose(c);}
}
