// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createVehicles} from '../server/world/vehicles.js';
import {generateWorld} from '../server/world/generate.js';
import {PlayerNav} from '../shared/playernav.js';
import {makeGrid} from '../shared/city.js';
import {Nav} from '../server/sim/nav.js';
import {encodePlans,decodePlans,evalDecoded} from '../shared/proto.js';
import {Plan,Router,evalPlan} from '../server/sim/plan.js';
import {SERVICES,serviceOf} from '../shared/robotaxi.js';
import {vehicleEnvelopeDistance} from '../shared/vehicle-specs.js';

const world=generateWorld({seed:'taxi',nx:4,nz:4,population:0});
const nav=new Nav(world), g=makeGrid(world.grid);
async function setup(t) {
  let now=100000, saved=null, req=0;
  const players={nav:new PlayerNav(world),byId:new Map(),canPlay:()=>true,send:(ws,m)=>ws.log.push(m),groundY:()=>0,toAccount:()=>{}};
  const v=await createVehicles({world,worldId:'demo',routeNav:()=>nav,players,
    store:{load:()=>null,save:(_,x)=>{saved=x;}},perms:{allowed:()=>true},
    now:()=>now,clock:()=>({rate:0,time:now/1000,hour:12})});
  t.after(()=>v.dispose());
  for (const c of [...v.all.values()]) { v.removeKinematic(c);v.traffic.remove(c); }
  function player(id=1) {
    const p={id,x:g.X[1]+30,y:0,z:g.Z[1]+12,ctx:-1,flags:0,ver:0};
    players.byId.set(id,p);
    return {pid:id,readyState:1,P:{},send:()=>{},bufferedAmount:0,log:[],p};
  }
  function act(ws,op,data={}) {
    v.command(ws,{req:++req,op,...data});
    return ws.log.findLast(m=>m.t==='drive_result'&&m.req===req);
  }
  const advance=(n=1)=>{for(let i=0;i<n;i++){now+=100;v.tick();}};
  return {v,player,act,advance,save:()=>{v.save();return saved;}};
}
for (const model of SERVICES) test(model.n+': passengers only, shared trip, correct seat limit, drop-off and cleanup',async t=>{
  const {v,player,act,advance,save}=await setup(t), a=player(), m=act(a,'hail',{model:model.n});
  assert.ok(m.ok,m.why);
  const {id}=m,c=v.all.get(id);
  assert.equal(serviceOf(c),model);
  assert.equal(act(a,'hail',{model:model.n}).id,id);
  const beside=({p})=>{p.x=c.x+Math.sin(c.yaw)*(model.halfWidth+.65);p.z=c.z+Math.cos(c.yaw)*(model.halfWidth+.65);};
  beside(a);assert.equal(act(a,'enter',{id}).ok,false);
  assert.ok(act(a,'ride',{id}).passenger);
  assert.equal(c.driver,0);assert.equal(v.owners.size,0);assert.ok(v.kinematic.has(id));
  const others=Array.from({length:model.seats},(_,i)=>player(i+2));
  for (const b of others) {beside(b);assert.equal(act(b,'ride',{id}).ok,b!==others.at(-1));}
  v.players.byId.delete(others.at(-1).pid);
  assert.equal(v.seats.free(id),0);assert.equal(v.seats.of(id).length,model.seats);
  const dest={id,x:g.X[2]+32,z:g.Z[1]+12};
  assert.equal(act(others[0],'destination',dest).ok,false);
  assert.equal(act(a,'destination',{id,x:0,z:NaN}).ok,false);
  advance(12); const route=act(a,'destination',dest);
  assert.ok(route.ok,route.why+' '+nav.lastCarError);
  assert.equal(act(a,'destination',dest).ok,false);
  assert.equal(save().cars.length,0);
  advance(50);
  assert.ok(c.v>1);assert.equal(act(a,'exit',{id}).ok,false);
  assert.equal(a.p.x,c.x);assert.equal(others[0].p.z,c.z);
  assert.equal(v.owners.size,0);
  v.detach(a);v.attach(a);assert.ok(a.log.some(m=>m.t==='taxi_state'&&m.phase==='moving'&&m.host));
  for(let i=0;i<2500&&c.riders.size;i++)advance();
  assert.ok(a.log.some(m=>m.phase==='arrived'));
  assert.equal(c.riders.size,0); assert.equal(v.seats.of(id).length,0);
  assert.ok(Math.hypot(c.x-dest.x,c.z-dest.z)<28);
  for(const p of v.players.byId.values()){assert.equal(p.vehicleId,null);assert.ok(vehicleEnvelopeDistance(p,c,model)>.3);}
  advance(130);assert.ok(!v.all.has(id)&&!v.kinematic.has(id));
});
test('residents and agents have timed passenger journeys on both services and still use ordinary cars',()=>{
  const router=new Router(world,nav), seen=new Set();
  const acc=world.buildings.filter(Boolean).map(b=>nav.acc[b.idx]?.[0]).filter(Boolean);
  const A=acc[0],B=acc.at(-1);
  router.onDrive=r=>{assert.ok(r.tIn<r.tOut);seen.add(r.taxi||'car');};
  for(let i=0;i<12;i++){
    const P=new Plan(5000,{x:A.x,y:.15,z:A.z,ctx:-1});
    router.drive(P,A,B,{time:200},{speed:1.4,anim:1,use:1,i});
  }
  assert.deepEqual(seen,new Set(['cybercab','robovan','car']));
});

test('destination orders take the requested taxi instead of a default commute',()=>{
  const A=nav.accessAt(g.X[1]+20,g.Z[1]+10),B=nav.accessAt(g.X[3]+35,g.Z[2]+10);
  for (const {n} of SERVICES) {
    const P=new Plan(5000,{x:A.x,y:.15,z:A.z,ctx:-1}),router=new Router(world,nav);
    let record;router.onDrive=r=>{record=r;};
    assert.equal(router.streetTrip(P,A,B,{speed:1.4,anim:1,use:1,i:12,preferredTaxi:n}),'drive');
    assert.equal(record.taxi,n);
    assert.ok(record.tOut>record.tIn);
  }
});
test('scheduled returns do not interpolate the old street position in the new room',()=>{
  const P=new Plan(0,{x:220,y:.15,z:-80,ctx:-1});
  P.hold(1,0,0);P.jump(-90,.15,15,4096);P.hold(5,0,0);
  decodePlans(encodePlans([[0,P]]),(_,plan)=>{
    for(const t of [.99,1,1.001,1.04,1.1]){
      const x=t<1?220:-90;
      assert.equal(evalPlan(P,t).x,x);assert.equal(evalDecoded(plan,t).x,x);
    }
  });
});

test('one booking, cancellation by replacement, expiry, and no driver takeover',async t=>{
  const {v,player,act,advance}=await setup(t), a=player(),b=player(2);
  assert.equal(act(a,'hail',{model:'taxi'}).ok,false);
  a.p.ctx=32;assert.equal(act(a,'hail',{model:'cybercab'}).ok,false);a.p.ctx=-1;
  const first=act(a,'hail',{model:'cybercab'});
  assert.equal(act(a,'hail',{model:'robovan'}).ok,false);
  advance(62);const {id}=act(a,'hail',{model:'robovan'});
  assert.ok(!v.all.has(first.id)&&v.all.has(id));
  const c=v.all.get(id);
  for (const ws of [a,b]) {
    ws.p.x=c.x+Math.sin(c.yaw)*2.15;ws.p.z=c.z+Math.cos(c.yaw)*2.15;
    assert.equal(act(ws,'ride',{id}).passenger,true);
  }
  assert.ok(v.seats.seat(id,{kind:'resident',id:808}));
  assert.equal(v.seats.free(id),3);
  v.seats.unseat({kind:'resident',id:808});
  assert.equal(act(a,'exit',{id}).ok,true);
  assert.equal(b.log.findLast(m=>m.t==='taxi_state')?.host,true);
  v.controls(b,{seq:1,throttle:1,steer:1});advance(10);
  assert.equal(c.v,0);assert.equal(c.driver,0);assert.equal(v.body(c),null);
  assert.equal(act(b,'exit',{id}).ok,true);
  advance(125);
  const idle=act(b,'hail',{model:'cybercab'});
  assert.ok(idle.ok);advance(1201);
  assert.ok(!v.kinematic.has(idle.id)&&!v.all.has(idle.id));
});
