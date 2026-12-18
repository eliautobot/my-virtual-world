// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Passenger-only cars. A single server-owned path drives the kinematic body,
// all riders, and the normal vehicle stream. No owner, throttle or client pose.
import { SERVICE_BASE, SERVICE_END, SERVICES, serviceOf } from '../../shared/robotaxi.js';
import { PF_OBSERVING, PF_USING } from '../../shared/playerproto.js';
import { pointAt, tangentAt } from '../../shared/roads.js';
import { pathAt, lightAt, DRIVE, withTaxiTurns } from '../../shared/car-route.js';
import { driveLevel } from '../../shared/flyovers.js';
import { travelDir } from '../../shared/road-flow.js';
import { obstacleRoom } from '../../shared/vehicle-traffic.js';
import { vehicleEnvelopeDistance } from '../../shared/vehicle-specs.js';

const MAX_TAXIS = 12;
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const host = c => c.riders.values().next().value;
const parked = c => ({ id:c.id, x:c.x, z:c.z, model:serviceOf(c).n });
const stops = new WeakMap();

// Keep the middle of a pickup clear of junctions and leave room for the ramp.
export function kerb(net, p, reach, clear = () => true) {
  const r = net.nearest(p.x,p.z,reach);
  if (!r) return null;
  const g = net.geometry(r.id), rec = net.get(r.id), profile = net.profiles[rec.profile];
  const dir = profile.oneWay ? travelDir(rec) : r.offset < 0 ? -1 : 1;
  let byRoad = stops.get(net);
  if (!byRoad) {
    stops.set(net, byRoad = new Map());
    for (const j of net.junctions()) for (const a of j.arms) {
      if (!byRoad.has(a.id)) byRoad.set(a.id,[]);
      byRoad.get(a.id).push(a.s);
    }
  }
  const off = profile.carriageHalf / 1e6 - 1.1;
  if (off < .8) return null;
  for (let j=0; j<=32; j++) {
    const s = r.s + (j%2 ? 1 : -1)*Math.ceil(j/2)*2;
    if (s<5 || s>g.length-5 || byRoad.get(r.id)?.some(k=>Math.abs(k-s)<18)) continue;
    const q = pointAt(g,s,{}), t = tangentAt(g,s,dir<0), dx = t.dx*dir, dz = t.dz*dir;
    const at = { x:q.x-dz*off, z:q.z+dx*off, yaw:Math.atan2(-dz,dx) };
    if (distance(at,p)<=reach && clear(at)) return at;
  }
  return null;
}

export class TaxiService {
  constructor(v,nav) {
    this.v = v; this.nav = nav; this.cars = new Set(); this.next = SERVICE_BASE;
  }
  available(ws) {
    if (this.nav && !ws.taxiReady) {
      this.v.players.send(ws,{t:'taxi_available'}); ws.taxiReady=true;
      // An initial seat update can precede late-loading UI modules.
      const ride=this.v.riders.get(ws.pid);
      if (ride?.ws===ws && serviceOf(ride.car)) this.notify(ride.car);
    }
  }
  hail(ws,m) {
    const v = this.v, p = v.players.byId.get(ws.pid), model = SERVICES.find(s=>s.n===m.model);
    const no = why => v.reply(ws,m,false,why);
    if (!this.nav || !model) return no('No such taxi service');
    if (!p || !v.players.canPlay(ws) || p.ctx!==-1 || (p.flags&(PF_OBSERVING|PF_USING)) ||
        p.vehicleId || p.boatId || p.aircraftId) return no('Call a taxi on foot outdoors in Play mode');
    const waiting=[...this.cars].find(c=>!c.riders.size && c.booked===p.id);
    if (waiting && serviceOf(waiting)===model && distance(p,waiting)<=65)
      return v.reply(ws,m,true,'Your taxi is waiting',parked(waiting));
    if (v.now()<(p.taxiAfter||0)) return no('Wait a moment before changing taxis');
    if (!waiting && this.cars.size>=MAX_TAXIS) return no('All taxis are busy. Try again shortly');
    const at = kerb(this.nav().carNetwork().net,p,65,q=>{
      for (const car of v.all.values()) if (car!==waiting && distance(q,car)<model.halfLength+v.rig(car).halfLength+.8) return false;
      for (const user of v.players.byId.values()) if (user.ctx===-1 && vehicleEnvelopeDistance(user,q,model)<.75) return false;
      return true;
    });
    if (!at) return no('No open pickup nearby. Move closer to a clear street');
    if (waiting) this.clear(waiting);
    p.taxiAfter=v.now()+6000;
    let id;
    do {
      id = this.next + SERVICES.indexOf(model);
      this.next = this.next+2>=SERVICE_END ? SERVICE_BASE : this.next+2;
    } while (v.all.has(id));
    const level = driveLevel(v.traffic?.bridgeRoads,at.x,at.z,Math.cos(at.yaw),-Math.sin(at.yaw));
    const c = { ...at, y:level ?? (v.players.groundY(at.x,at.z,-1)||0), onDeck:level !== null, id, k:4, col:0xeac384, mode:2,
      seq:1, driver:0, riders:new Set(), booked:p.id, until:v.now()+120000, s:0, v:0 };
    v.addKinematic(c); v.all.set(c.id,c); this.cars.add(c);
    v.reply(ws,m,true,'Waiting at the kerb',parked(c)); v.stream(ws);
  }
  clear(c) {
    this.v.removeKinematic(c); this.v.seats.clear(c.id); this.v.all.delete(c.id); this.cars.delete(c);
  }
  notify(c) {
    const v=this.v, r=c.trip;
    c.updateAt = v.now()+1000;
    for (const id of c.riders) {
      const ws = v.riders.get(id)?.ws;
      if (ws?.readyState===1) v.players.send(ws,{ t:'taxi_state',id:c.id,model:serviceOf(c).n,
        host:id===host(c),phase:r?.phase||'choose',remaining:r && r.phase!=='arrived'?Math.ceil(r.path.len-c.s):0 });
    }
  }
  ridersChanged(c) {
    if (!serviceOf(c)) return;
    if (c.riders.size) { c.booked=null; this.notify(c); }
    else {
      c.trip=null; c.v=c.vx=c.vz=0; c.seq=1; c.until=this.v.now()+12000;
    }
  }
  destination(ws,m) {
    const v = this.v, ride = v.riders.get(ws.pid), c = ride?.car;
    const no = why => v.reply(ws,m,false,why);
    if (!serviceOf(c) || ride.ws!==ws || c.id!==m.id || host(c)!==ws.pid || !v.players.canPlay(ws))
      return no('Only the first passenger chooses the trip');
    if (c.trip) return no('Your taxi has already set off');
    if (![m.x,m.z].every(n=>Number.isFinite(n)&&Math.abs(n)<1e6)) return no('Choose a point on the map');
    if (distance(c,m)<12) return no('You are already here');
    const nav=this.nav(), end=kerb(nav.carNetwork().net,m,100);
    if (!end) return no('Choose a destination near a street');
    const path=nav.carRoute({bx:c.x,bz:c.z},{bx:end.x,bz:end.z},{fixedPickup:true});
    if (!path || !(path.len>10) || distance(pathAt(path,0),c)>1.5 || distance(pathAt(path,path.len),m)>112)
      return no('No road route from here. Try a different stop');
    c.trip={ path:withTaxiTurns(path,c), phase:'departing', at:v.now()+1800, index:0, next:0, wait:0, idle:0 };
    c.seq=0; c.s=0;
    v.reply(ws,m,true,'Destination set',{id:c.id,metres:Math.round(path.len)});
    this.notify(c);
  }
  finish(c,phase) {
    c.v=c.vx=c.vz=0; c.seq=1; c.trip.phase=phase; c.trip.at=this.v.now()+2000; this.notify(c);
  }
  step(dt,time,obstacles) {
    const v=this.v, now=v.at;
    for (const c of this.cars) {
      if (!c.riders.size && now>=c.until) {
        this.clear(c); continue;
      }
      const r=c.trip, spec=serviceOf(c);
      if (r && now>=r.at) {
        if (r.phase==='arrived' || r.phase==='stopped') {
          const used=[];
          for (const id of c.riders) {
            const q=v.safeExit(c,id,used);
            if (q) { used.push(q); v.releaseRider(id,q); }
          }
          r.at=now+1000;
        } else if (dt>0) {
          if (r.phase==='departing') { r.phase='moving'; this.notify(c); }
          this.advance(c,spec,r,dt,time,obstacles);
          v.syncDriver(c);
          if (now>=c.updateAt) this.notify(c);
        }
      }
      obstacles.push({x:c.x,z:c.z,y:c.y,onDeck:c.onDeck,len:spec.L,taxi:c.id,fx:Math.cos(c.yaw),fz:-Math.sin(c.yaw)});
    }
  }
  advance(c,spec,r,dt,time,obstacles) {
    const {S,vmax,stops,plans,len}=r.path, s=c.s, d=DRIVE.decel;
    while (r.index<S.length-1 && S[r.index+1]<=s) r.index++;
    let want=Math.min(spec.speed,vmax[r.index],Math.sqrt(2*d*(len-s)));
    for (let j=r.index+1;j<S.length && S[j]-s<48;j++)
      want=Math.min(want,Math.sqrt(vmax[j]**2+2*d*(S[j]-s)));
    const st=stops[r.next];
    if (st) {
      const gap=st.s-DRIVE.stopShort-spec.halfLength-s;
      const lt=st.kind==='sign' ? 0 : lightAt(st,plans,time);
      const go=st.fullStop && r.wait<DRIVE.signPause ? false : st.kind==='sign' ? r.wait>=DRIVE.signPause :
        lt===2 || (lt===3 && st.turn==='left') || (lt===1 && gap<c.v**2/6+.5);
      if (gap<-.5 || (go && gap<.15)) { r.next++; r.wait=0; }
      else if (!go) {
        want=Math.min(want,Math.sqrt(2*d*Math.max(0,gap)));
        if (gap<.4 && c.v<.2) r.wait+=dt;
      }
    }
    const f=Math.cos(c.yaw), h=-Math.sin(c.yaw);
    let room = Infinity;
    const check = (o,L) => { room = Math.min(room, obstacleRoom(c,f,h,spec.L,o,L)); };
    for (const o of obstacles) if (!o.taxi) check(o,o.len);
    for (const other of this.v.all.values()) {
      if (other===c || other.mode===1 || Math.abs(other.x-c.x)>44 || Math.abs(other.z-c.z)>44) continue;
      check(other,other.len||this.v.rig(other).halfLength*2);
    }
    want=Math.min(want,Math.sqrt(6*room));
    c.v=Math.max(0,c.v+Math.min(DRIVE.accel*dt,Math.max(-7*dt,want-c.v)));
    if (c.v*dt>room) c.v=0;
    r.idle=c.v<.05?r.idle+dt:0;
    c.s=Math.min(len,s+c.v*dt);
    const p=pathAt(r.path,c.s);
    const level = driveLevel(this.v.traffic?.bridgeRoads,p.x,p.z,p.dx,p.dz);
    c.onDeck=level!==null;
    c.x=p.x; c.z=p.z; c.y=level ?? (this.v.players.groundY(c.x,c.z,-1)||0);
    c.yaw=Math.atan2(-p.dz,p.dx); c.vx=c.v*p.dx; c.vz=c.v*p.dz;
    if (c.s>=len-.06) this.finish(c,'arrived');
    else if (r.idle>75) this.finish(c,'stopped');
  }
  reset() {
    for (const c of this.cars) if (c.trip) this.finish(c,'stopped');
  }
}
