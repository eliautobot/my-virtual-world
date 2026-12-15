// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Finite control volumes linking the two separated Saint-Venant surfaces.
// A rollover owns its in-flight water across camera regrids. Only its sparse
// inlet section and impact stencil are rebound to the newly published grid.
import {FALL_GRAVITY as G, rolloverPoint} from './fall-rollover.js';

const clamp01 = x => Math.max(0, Math.min(1, x));
const parcel = () => ({volume:0, px:0, pz:0, sediment:0, foam:0});
function add(a, b, scale=1) {
  a.volume += scale*b.volume;
  a.px += scale*b.px;
  a.pz += scale*b.pz;
  a.sediment += scale*b.sediment;
  a.foam += scale*b.foam;
}
function ledger() {
  return {withdrawn:0, externalIn:0, deposited:0, externalOut:0, airborne:0,
    withdrawnLoad:parcel(), externalInLoad:parcel(), depositedLoad:parcel(),
    externalOutLoad:parcel(), airborneLoad:parcel(), foamGenerated:0};
}
function book(log, key, mass, fraction=1) {
  log[key] += mass.volume*fraction;
  add(log[key+'Load'], mass, fraction);
}

// Broad-crested critical control: E=h+u²/2g, hc=2E/3. Supercritical
// approach already controls its own discharge. Retreat faster than the
// upstream wave celerity disconnects the lip.
function outflow(h, un) {
  const c = Math.sqrt(G*h);
  if (un >= c) return h*un;
  if (un <= -c) return 0;
  const critical = (2*h + Math.max(0,un)**2/G)/3;
  return critical*Math.sqrt(G*critical)*Math.min(1, 1+un/c);
}

function matchesRiver(q, drop) {
  return q.riverId == null || drop.riverId == null || q.riverId === drop.riverId;
}

// A fitted first lip can retreat past the entire first river segment.
// Accept ONLY the head tarn whose saved outlet coincides with the
// original (pre-fit) drop, never a nearby lake of similar elevation.
function feedsLip(q,drop,sheet) {
  if (q.kind==='river') return matchesRiver(q,drop);
  const outlet=q.lake?.outlet;
  if (!q.lake?.tarn || !outlet || drop.riverRow!=null || drop.i>1 || drop.kind!=='fall') return false;
  const [x,,z]=sheet.inlet[3], back=drop.lipBack??0;
  return Math.hypot(outlet.x-x-back*sheet.dx,outlet.z-z-back*sheet.dz)<drop.w*.5;
}

// Midpoint quadrature over the actual channel, not the ribbon's buried
// bank extensions. A dry/blocked/mismatched local lane is NEVER a source.
// Only samples genuinely outside the grid can use a reference boundary.
function inlet(f, sheet, drop, width) {
  const {cell, n, solver:s} = f, {dx,dz} = sheet;
  const [x,level,z] = sheet.inlet[3], count = Math.ceil(width*2/cell);
  const donors = new Map(), remote = parcel();
  for (let lane=0; lane<count; ++lane) {
    const b = width*((lane+.5)/count-.5);
    const X = Math.floor((x-dz*b-dx*cell*.75-f.x)/cell);
    const Z = Math.floor((z+dx*b-dz*cell*.75-f.z)/cell);
    const wx = f.x+(X+.5)*cell, wz = f.z+(Z+.5)*cell;
    const back = (x-wx)*dx+(z-wz)*dz;
    const local = X>=0 && Z>=0 && X<n && Z<n, i = Z*n+X;
    const q = local ? f.flow[i] : f.domain?.sample(wx,wz,0);
    if (!q || !feedsLip(q,drop,sheet)) continue;
    if (q.direction && q.direction.x*dx+q.direction.z*dz <= 0) continue;
    const rise = q.level-level;
    if (rise < -Math.min(.25,sheet.F*.4) || rise > .25+back*(q.slope??Math.max(0,-sheet.slope))) continue;
    if (local) {
      if (!s.core.solid[i]) donors.set(i,(donors.get(i)||0)+width/count);
    } else if (f.ground) {
      const h = q.level-f.ground.height(wx,wz);
      if (!(h>.001)) continue;
      const u=q.current.x, v=q.current.z;
      const rate = width/count*outflow(h,u*dx+v*dz);
      add(remote,{volume:rate,px:rate*u,pz:rate*v,sediment:rate*.025,foam:0});
    }
  }
  return {donors:[...donors], remote};
}

// Account for the clipped fraction on the same world-aligned stencil. A
// receiver may re-wet after draining; solid obstacles aren't receivers.
// Restrict short cascades to the correct landing bench, never the lip.
function landing(f, sheet, drop, width) {
  const {dx,dz} = sheet, {n,cell,solver:s} = f;
  const [x,level,z] = rolloverPoint(sheet,sheet.end,3);
  const radius = Math.max(cell*1.5,(width+sheet.spread)*.45);
  const targets = [];
  // A source-only window exports its entire arrival. No need to resample
  // offscreen terrain for every stencil point when none can receive water.
  if (x+radius<f.x || z+radius<f.z || x-radius>f.x+n*cell || z-radius>f.z+n*cell)
    return {targets,outside:1};
  let outside = 0;
  for (let Z=Math.floor((z-radius-f.z)/cell); Z<=Math.floor((z+radius-f.z)/cell); ++Z) {
    for (let X=Math.floor((x-radius-f.x)/cell); X<=Math.floor((x+radius-f.x)/cell); ++X) {
      const wx=f.x+(X+.5)*cell, wz=f.z+(Z+.5)*cell, a=wx-x, b=wz-z;
      const r2 = ((a*dx+b*dz)**2/.36+(b*dx-a*dz)**2)/(radius*radius);
      if (r2>1) continue;
      const local=X>=0 && Z>=0 && X<n && Z<n, i=Z*n+X;
      const q=local ? f.flow[i] : f.domain?.sample(wx,wz,0);
      const weight=Math.exp(-2*r2);
      if (!local && !f.domain) { outside+=weight; continue; }
      if (!q || !matchesRiver(q,drop) || Math.abs(q.level-level)>Math.min(.4,sheet.F*.4)) continue;
      if (q.kind==='lake' && drop.pool!=null && q.lake?.id!=null && q.lake.id!==drop.pool) continue;
      if (!local) {
        if (!f.ground || f.ground.height(wx,wz)<q.level) outside+=weight;
        continue;
      }
      if (s.core.solid[i] || !(s.depth[i]>0 || s.h[i]>0)) continue;
      const length=Math.hypot(a,b)||1;
      targets.push({i, weight, rx:a/length, rz:b/length});
    }
  }
  return {targets,outside};
}

class Flight {
  constructor(sheet,log) {
    this.log=log;
    this.duration=sheet.length/sheet.v+sheet.time; // exact rendered age at the last row
    this.dx=sheet.dx; this.dz=sheet.dz;
    this.down=(3*sheet.drawdown/sheet.length-sheet.slope)*sheet.v+G*sheet.time;
    this.transit=parcel();
    this.reset();
  }
  reset() {
    this.active=false;
    this.discharge=this.impactRate=this.aeration=this.time=0;
    this.queue=[]; this.head=0;
    this.targets=[]; this.donors=[];
  }
  get airborne() { return this.transit.volume; }
  leave() {
    // The entire link left the simulated window: export once, never replay
    // its old history as a second water source when the viewer returns.
    book(this.log,'externalOut',this.transit);
    book(this.log,'airborne',this.transit,-1);
    this.transit=parcel();
    this.reset();
  }
  air(foam, t) {
    // Reduced-order entrainment: velocity at impact governs air pickup;
    // only the still-clear fraction aerates. No extra water is added.
    return 1-(1-foam)*Math.exp(-.035*this.down*t*t);
  }
  sample(t) {
    if (!this.active) return null;
    t=clamp01(t);
    const when=this.time-this.duration*t;
    if (when<0) return null;
    let lo=this.head, hi=this.queue.length;
    while (lo<hi) {
      const mid=(lo+hi)>>>1;
      if (this.queue[mid].end<when) lo=mid+1;
      else hi=mid;
    }
    const p=this.queue[lo];
    if (!p || p.start>when) return {discharge:0,aeration:0};
    return {discharge:p.volume/(p.end-p.start),aeration:this.air(p.foam/p.volume,t)};
  }
  take(s, dt) {
    const load=parcel(), area=s.cell*s.cell;
    for (const [i,width] of this.donors) {
      const h=s.h[i];
      if (s.core.solid[i] || h<=.001) continue;
      const u=s.u[i], v=s.v[i], rate=width*outflow(h,u*this.dx+v*this.dz);
      // Available water is a hard limit even for a diagonal lip, a large
      // timestep or two quadrature lanes sharing a cell.
      const amount=Math.min(h*area,rate*dt);
      if (!(amount>0)) continue;
      s.core.set(i,{h:Math.max(0,h-amount/area),u,v});
      load.volume+=amount; load.px+=u*amount; load.pz+=v*amount;
      load.sediment+=s.sediment[i]*amount; load.foam+=s.foam[i]*amount;
    }
    const withdrawn=load.volume;
    book(this.log,'withdrawn',load);
    if (this.targets.length && this.remote.volume) {
      book(this.log,'externalIn',this.remote,dt);
      add(load,this.remote,dt);
    }
    this.discharge=load.volume/dt;
    if (load.volume) {
      load.start=this.time; load.end=this.time+dt;
      // Coalesce sub-resolution contiguous samples (e.g. tiny CFL
      // remainders). Keep both launch endpoints and all extensive loads.
      const last=this.queue.length>this.head ? this.queue.at(-1) : null;
      if (last && last.end===load.start && load.end-last.start<this.duration/2048) {
        add(last,load);
        last.end=load.end;
      } else this.queue.push(load);
      add(this.transit,load);
      book(this.log,'airborne',load);
    }
    this.time+=dt;
    return withdrawn;
  }
  arrive(s, dt) {
    const until=this.time-this.duration, load=parcel();
    // Integrate overlap of launch intervals with the retarded clock.
    // Splitting a CFL step cannot release a whole parcel ahead of schedule.
    while (this.head<this.queue.length) {
      const p=this.queue[this.head];
      if (p.start>=until) break;
      if (p.end<=until) {
        add(load,p);
        ++this.head;
      } else {
        const fraction=(until-p.start)/(p.end-p.start);
        add(load,p,fraction);
        add(p,p,-fraction);
        p.start=until;
        break;
      }
    }
    if (this.head>=128) { this.queue.splice(0,this.head); this.head=0; }
    this.impactRate=load.volume/dt;
    this.aeration=0;
    if (!load.volume) return 0;
    book(this.log,'airborne',load,-1);
    add(this.transit,load,-1);
    this.aeration=this.air(load.foam/load.volume,1);
    this.log.foamGenerated+=this.aeration*load.volume-load.foam;
    load.foam=this.aeration*load.volume;
    return this.deposit(s,load);
  }
  deposit(s,load) {
    // Mean-free radial impulse redirects a fraction of the vertical
    // impact without manufacturing net horizontal momentum at a bank.
    let weight=0, mx=0, mz=0;
    for (const t of this.targets) if (!s.core.solid[t.i]) {
      weight+=t.weight; mx+=t.weight*t.rx; mz+=t.weight*t.rz;
    }
    const fraction=weight ? weight/(weight+this.outside) : 0;
    book(this.log,'externalOut',load,1-fraction);
    if (!weight) return 0;
    book(this.log,'deposited',load,fraction);
    const area=s.cell*s.cell, radial=.12*this.down;
    for (const {i,weight:w,rx,rz} of this.targets) {
      if (s.core.solid[i]) continue;
      const share=fraction*w/(weight*area), dh=load.volume*share, old=s.h[i], h=old+dh;
      s.sediment[i]=(old*s.sediment[i]+load.sediment*share)/h;
      s.foam[i]=(old*s.foam[i]+load.foam*share)/h;
      const hu=s.core.hu[i]+load.px*share+dh*radial*(rx-mx/weight);
      const hv=s.core.hv[i]+load.pz*share+dh*radial*(rz-mz/weight);
      s.core.set(i,{h,hu,hv});
    }
    return load.volume*fraction;
  }
}

export function bindFalls(f,rollovers) {
  const state=f.fallTransport??={ledger:ledger(),bound:new Set()};
  const active=[];
  // join<.3 was the old synthetic drain at ribbon ends. Those same
  // free surfaces now leave via the finite section, not a second outlet.
  if (rollovers.length) {
    for (let i=0; i<f.flow.length; ++i) if (f.flow[i]?.join<.3) f.solver.reservoir[i]=0;
  }
  const current=new Set(rollovers);
  for (const r of state.bound) if (!current.has(r)) r.transport.leave();
  state.bound.clear();
  for (const r of current) {
    const {sheet,drop}=r;
    if (r.transport?.log!==state.ledger) r.transport=new Flight(sheet,state.ledger);
    const flight=r.transport;
    const width=drop.w, [x,,z]=sheet.inlet[3], pad=sheet.end+width+sheet.spread+2*f.cell;
    if (x+pad<f.x || z+pad<f.z || x-pad>f.x+f.n*f.cell || z-pad>f.z+f.n*f.cell) {
      if (flight.active) flight.leave();
      continue;
    }
    Object.assign(flight,inlet(f,sheet,drop,width),landing(f,sheet,drop,width));
    if (!flight.donors.length && !flight.targets.length) {
      if (flight.active) flight.leave();
      continue;
    }
    flight.active=true;
    state.bound.add(r);
    active.push(flight);
  }
  return active;
}

export function advanceFalls(s,flights,dt) {
  if (!(dt>0)) return 0;
  let withdrawn=0, deposited=0;
  // All lips sample BEFORE any impact: a cascade cannot teleport one
  // substep's arrivals straight out of the next reach.
  for (const flight of flights) withdrawn+=flight.take(s,dt);
  for (const flight of flights) deposited+=flight.arrive(s,dt);
  s.sinkVolume=(s.sinkVolume||0)+withdrawn;
  s.sourceVolume=(s.sourceVolume||0)+deposited;
  return deposited;
}
