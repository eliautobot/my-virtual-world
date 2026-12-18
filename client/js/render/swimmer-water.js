// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { helm, finDrive, swimSlide } from '../player/swim-dynamics.js';
import { bodyWater, braceAtRock, drift, floatLevel, rockFloor, swimDraft, swimScale, waterPlane } from './swimmer-contact.js';

// A torso is smaller than a hydraulic cell. Couple it as a moving drag
// source, not a cell-sized dam: displace momentum sideways and entrain
// water in the wake. Never write depth, bed, porosity or static obstacles.
export function coupleBody(fluid, x, z, level, vx, vz, immersion, stroke, dt) {
  const s = fluid?.solver;
  if (!s || !(dt > 0) || !Number.isFinite(x + z + level + vx + vz + immersion + stroke)) return false;
  const { core, cell, n } = s, X = (x - fluid.x) / cell - .5, Z = (z - fluid.z) / cell - .5;
  const r = Math.max(.52, cell * .48), radius = 2.5 * r / cell;
  let changed = false;
  for (let j = Math.max(0, Math.ceil(Z - radius)); j <= Math.min(n - 1, Z + radius); j++) {
    for (let i = Math.max(0, Math.ceil(X - radius)); i <= Math.min(n - 1, X + radius); i++) {
      const k = j * n + i, h = s.h[k];
      if (core.solid[k] || !s.domain[k] || h < .04 || Math.abs(s.level[k] - level) > .6) continue;
      const dx = (i - X) * cell, dz = (j - Z) * cell;
      const w = Math.exp(-.5 * (dx * dx + dz * dz) / (r * r));
      const du = vx - core.hu[k] / h, dv = vz - core.hv[k] / h;
      const energy = Math.min(1, Math.hypot(du, dv) * .56 + .38 * stroke);
      const impulse = 1 - Math.exp(-2.3 * Math.min(.1, dt) * w * immersion / Math.max(1, h * .65));
      const outward = energy * .42 / r;
      core.hu[k] += h * impulse * (du + dx * outward);
      core.hv[k] += h * impulse * (dv + dz * outward);
      s.foam[k] += (1 - s.foam[k]) * impulse * energy * (.14 + .28 * stroke);
      changed = true;
    }
  }
  return changed;
}

export class SwimmerWater {
  constructor(app, fx, probe = null) {
    this.probe = probe;
    this.extraProbes = 8;
    this.app = app;
    this.fx = fx;
    this.tracks = new Map();
    this.routes = new Map();
    this.breaths = [];
    this.surfaceBodies = [];
  }

  // Stable per-body keys let swimmers share the boats' asynchronous GPU
  // probes. Probe the swash apron too, but only mark it while actually wet.
  water(key,x,y,z,w) {
    const t = this.app.terrain, sea = t?.params?.seaLevel;
    if (!this.probe || !Number.isFinite(sea) || w && w.kind !== 'sea') return w;
    if (!w && (y > sea + 1.2 || y < sea - 1)) return null;
    const bed = w?.bed ?? Math.max(t.ground.height(x,z),rockFloor(t,x,z));
    if (!w && (bed < sea || bed > sea + .85)) return null;
    // Leave room for hull samples when a crowd enters the sea. Other
    // swimmers still get current, marks and mean-level buoyancy.
    if (key !== 'local') {
      if (!this.extraProbes) return w;
      this.extraProbes--;
    }
    const id = typeof key === 'object' ? key.pid : key;
    const surface = this.probe('body:'+typeof key+':'+id,x,z,sea);
    if (!Number.isFinite(surface) || !w && surface < bed + .035) return w;
    return { ...(w ?? {kind:'sea',level:sea,bed,top:-Infinity}),surface };
  }

  begin(dt, now) {
    this.dt = Math.min(dt, .1); this.now = now; this.budget = 6; this.extraProbes = 8;
    for (const map of [this.tracks, this.routes]) {
      for (const [key, q] of map) if (now - q.time > .4) map.delete(key);
    }
    this.breaths.length = 0;
    this.surfaceBodies.length = 0;
    const { player: p, boating, driving, flight } = this.app;
    // A jump is physical on shore but a visual transfer from the deck.
    // Use the descending feet, not the earlier change of the seat reservation.
    if (this.app.stage?.bubbles && p?.active && p.ctx===-1 && !boating?.active) {
      const vault=boating?.transfer && !boating.transfer.climb;
      const top=p.wet?.surface??p.wet?.level;
      if(p.air || vault && p.extra.y>top){
        let hit=this.fall?.hit && now-this.fall.at<.45;
        // The walking controller waits for shoulder depth to switch to
        // swimming. Air and foam start earlier, at first contact.
        if(!hit && p.air && p.vy<0 && p.y<=top && top-p.wet.bed>.24){
          this.splash(p.wet,p.x,p.z,p.vx||0,p.vz||0,Math.min(1.32,.36+.098*Math.hypot(-p.vy,p.vx||0,p.vz||0)));
          this.lastPlunge=now;hit=true;
        }
        const old=this.fall;
        const speed=vault && old?.deck && now>old.at?1/(now-old.at):0;
        this.fall={x:p.x,z:p.z,at:now,vx:speed?Math.max(-4,Math.min(4,(p.extra.x-old.deck.x)*speed))||0:p.vx||0,
          vz:speed?Math.max(-4,Math.min(4,(p.extra.z-old.deck.z)*speed))||0:p.vz||0,hit,
          deck:vault?{x:p.extra.x,z:p.extra.z}:null};
        if(vault){this.tracks.delete('local');return;}
      }else if(this.fall){
        const f=this.fall;
        if(!f.hit && p.swim && p.wet && now-f.at<.45 && Math.hypot(f.x-p.x,f.z-p.z)<2){
          this.splash(p.wet,p.x,p.z,f.vx,f.vz,1);
          this.lastPlunge=now;
        }
        if(p.swim || now-f.at>.45)this.fall=null;
      }
    }else this.fall=null;
    if (p?.active && p.ctx === -1 && p.wet && !p.air && p.state !== 'drive' && !p.tween &&
        !boating?.active && !flight?.active && !driving?.id && !driving?.observedDriver) {
      this.touch('local', p.x, p.y, p.z, p.yaw, p.wet, p.swim, p.speed, p.diving, p.swimTilt, p.swimPhase, p.floating, p.extra?.app, p.extra?.diveKit);
    } else this.tracks.delete('local');
  }

  nearby(x, z) {
    const { terrain, stage } = this.app, h = terrain?.hole, c = stage.camera.position;
    return terrain?.ground && Math.abs(x - c.x) < 62 && Math.abs(z - c.z) < 62 &&
      !(h && x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1);
  }

  // The owner already transmits current-adjusted movement. Only sample
  // interpolated positions here; never push a network player a second time.
  remote(key, p, swim, moving, diving) {
    if (!this.nearby(p.x, p.z)) return;
    const t = this.app.terrain, top = rockFloor(t, p.x, p.z);
    p.y = Math.max(p.y, top);
    const w = this.water(key,p.x,p.y,p.z,bodyWater(t, p.x, p.y, p.z, top));
    if (w) this.touch(key, p.x, p.y, p.z, p.yaw, w, swim, moving ? 1.25 : 0, diving, 0, p.ph, false, p.app, p.diveKit);
  }

  // Agents follow timed plans. Integrate a local current offset, easing back
  // toward the route instead of editing the server's destinations or clock.
  agent(i, x, y, z, yaw, moving) {
    if (!this.nearby(x, z)) return null;
    const t = this.app.terrain, top = rockFloor(t, x, z);
    let w = this.water(i,x,y,z,bodyWater(t,x,y,z,top));
    if (!w || y > Math.max(w.level, w.surface ?? w.level) + .06) {
      this.routes.delete(i);
      return top > y ? { x, y: top, z, swim: false } : null;
    }
    const old = this.routes.get(i);
    const recent = old && Math.hypot(x - old.x, z - old.z) < 2 && Math.abs(w.level - old.level) < .6;
    let dx = recent ? old.dx : 0, dz = recent ? old.dz : 0;
    const current = drift(t, x + dx, z + dz, w, this.now, w.level - w.bed > 1.15);
    const tau = 1.6, k = 1 - Math.exp(-this.dt / tau);
    dx += (current.x * tau - dx) * k; dz += (current.z * tau - dz) * k;
    // At a bank or rock, shorten just the drift to the last wet point.
    // Resetting the whole offset here makes the agent jump back upstream
    // then collide again. Their planned step onto the crown stays intact.
    // Keep swimmers afloat until the route itself reaches the shallows:
    // the current alone must not strand their feet on a steep shoulder.
    const accepts = q => q && Math.abs(q.level - w.level) < .6 && q.level - q.bed > 1.15;
    let dest = bodyWater(t, x + dx, y, z + dz);
    if (!accepts(dest)) {
      let a = 0, b = 1;
      dest = w;
      for (let n = 0; n < 7 && (b - a) * (Math.abs(dx) + Math.abs(dz)) > .01; n++) {
        const mid = (a + b) * .5, q = bodyWater(t, x + mid * dx, y, z + mid * dz);
        if (accepts(q)) { a = mid; dest = q; } else b = mid;
      }
      dx *= a; dz *= a;
    }
    w = w.kind === 'sea' ? { ...dest, surface:w.surface } : dest;
    const swim = w.level - w.bed > 1.15;
    const bracing = swim && moving && braceAtRock(t, x + dx, z + dz, yaw, w.level);
    const target = moving && !bracing ? 1 : 0;
    const prone = recent ? old.prone + (target - old.prone) * Math.min(1, this.dt * 6) : target;
    const route={x,z,dx,dz,time:this.now,level:w.level,prone,yaw:recent?old.yaw:yaw,
      turnRate:recent?old.turnRate:0,fins:recent?old.fins:null};
    helm(route,yaw,this.dt);
    this.routes.set(i,route);
    x += dx; z += dz;
    y = swim ? Math.max(w.bed, floatLevel(t, x, z, w) - swimDraft(this.app.S?.people?.[i]?.a, prone)) : w.bed;
    const pos={x,y:y+.98,z};
    const marine=this.app.oceanLife?.contacts;
    if(swim && w.kind==='sea' && (t.oceanAtlas?.solids?.count || marine?.count)){
      const from=recent?old.pos:{...pos};
      if(swimSlide(t.oceanAtlas?.solids,from,pos,route.yaw,0,{flat:prone>.45,auto:true,surface:true,marine})){
        x=pos.x;z=pos.z;route.dx=x-route.x;route.dz=z-route.z;
      }
    }
    route.pos=pos;
    const dt=Math.max(.001,this.dt);
    const fins=finDrive(route,this.dt,recent?(x-old.pos.x)/dt:0,0,recent?(z-old.pos.z)/dt:0);
    this.touch(i, x, y, z, route.yaw, w, swim, target ? 1.25 : 0, false, 0, undefined, false, i);
    return { x, y, z, swim, bracing, yaw:route.yaw, fins };
  }

  splash(w,x,z,vx,vz,power,key='local') {
    this.app.diveSound?.splash(key,{x,y:w.level,z},power,this.now);
    const air=this.app.stage?.bubbles;
    if(!air)return;
    const t=this.app.terrain, h=floatLevel(t,x,z,w);
    const current=drift(t,x,z,w,this.now,true);
    air.plunge({...w,surface:h,flow:current},x,z,vx,vz,power);
    const {marks,spray}=this.fx();
    marks.splash(x,w.level,z,{r:1.76*power,life:1.43,amp:.046*power,lam:.47,foam:.12*power,
      pr:.69*power,pfoam:.81*power,aer:power,plife:1.86});
    for(let i=0;i<7;i++){
      const a=(i+Math.random()*.81)*.898;
      const u=Math.cos(a),v=Math.sin(a),d=.16+Math.random()*.21;
      const eddy={x:u,z:v,vx:u*.74+vx*.24,vz:v*.74+vz*.24,u:current.x,v:current.z};
      marks.splash(x+u*d,w.level,z+v*d,{eddy,r:0,amp:0,lam:.3,foam:0,life:.5,
        pr:(.24+Math.random()*.33)*power,pfoam:.86*power,aer:.8,plife:1+Math.random()*1.68});
      spray.crown?.(x+d*u,h-.061,z+d*v,.122+.11*Math.random(),(.31+.36*Math.random())*power,.37,.67);
    }
    spray.mist?.(x,h+.09,z,vx*.3,.92*power,vz*.3,.35,.59,.54*power);
    for(let i=0;i<Math.ceil(power*191*air.density);i++){
      const a=Math.random()*6.283,u=Math.cos(a),v=Math.sin(a),k=Math.random(),s=.39+Math.random()*1.48;
      const radius=.16+Math.random()*.24;
      spray.drop(x+u*radius,h+.03,z+v*radius,u*s+vx*.21,(.88+3.62*k)*power,v*s+vz*.21,
        .002+.021*(1-k)**2,.75,h,{alpha:.87,bead:true});
    }
  }

  touch(key, x, y, z, yaw, w, swim, speed, diving, tilt = 0, phase, floating = false, rig, kit) {
    const depth = (w.surface ?? w.level) - y;
    if (depth < .06 || (!diving && depth > 3.2) || (w.surface ?? w.level) - w.bed < .06 || !(this.dt > 0)) return;
    const last = this.tracks.get(key), age = this.now - (last?.time ?? this.now);
    const valid = age > 0 && age <= .4 && Math.abs(last.level - w.level) < .6 &&
      Math.hypot(x - last.x, z - last.z) <= .2 + 5 * age;
    // Network interpolation and plan corrections can move a few centimetres
    // in a very short frame. Never turn that into an unbounded water jet.
    const span = valid ? Math.max(age, Math.hypot(x - last.x, z - last.z) / 3.5) : 1;
    const vx = valid ? (x - last.x) / span : 0, vz = valid ? (z - last.z) / span : 0;
    const next = { x, z, level: w.level, time: this.now, side: valid ? last.side : 1, at: valid ? last.at : this.now };
    next.phase = phase;
    next.diving = diving;
    // The physical bubble clock and stroke phase drive sound too.
    next.y = y; next.yaw = yaw; next.tilt = tilt; next.swim = swim; next.kit = kit; next.rig = rig;
    this.tracks.set(key, next);
    const under = diving || depth > 1.7;
    const stroke = floating ? 0 : swim ? Math.min(1, speed / 2.15) : Math.min(.6, Math.hypot(vx, vz) * .35);
    // Horizontal speed alone misses fin strokes on a vertical descent.
    next.stroke = diving && key==='local' ? Math.max(stroke,this.app.player?.fins?.drive || 0) : stroke;
    const air=this.app.stage?.bubbles,local=key==='local';
    if(air && diving && valid && !last.diving && depth<2.55 &&
       (!local || this.now-(this.lastPlunge??-9)>1.25)){
      this.splash(w,x,z,vx,vz,.52,key);
    }
    if (diving && depth > 1.35) {
      if(air){
        // A short, irregular exhalation followed by a quiet inhalation.
        // Count by elapsed time, not by frames. Free divers only leak a
        // few beads; the two breathing sets vent throughout the dive.
        const gear=kit==='deep'||kit==='scout';
        const breath=next.breath=(valid && last.breath) || {age:0,total:0,period:2.93+Math.random()*.78};
        breath.age+=this.dt*(1+stroke*.31);
        if(breath.age>=breath.period){
          breath.age-=breath.period;breath.period=2.91+Math.random()*.97;breath.total=0;
        }
        const u=breath.age/(gear?1.16:.39);
        if(u<1){
          const pulse=Math.sin(Math.PI*u)**.68*(.78+.22*Math.cos(u*17));
          breath.total+=this.dt*air.density*(gear?115:34)*pulse;
          const count=Math.floor(breath.total);
          if(count){
            breath.total-=count;
            const t=this.app.terrain, flow=drift(t,x,z,w,this.now,true,true);
            const cave=w.kind==='sea' && t.oceanAtlas?.section(x,z,0);
            const ceiling=cave && y+1<cave.ceiling?cave.ceiling:undefined;
            this.breaths.push({w:{...w,flow,ceiling},x,y,z,yaw,tilt,rig,kit:gear,vx,vz,local,count});
          }
        }
        return;
      }
      // A breath trail rises from head height; never agitate a distant
      // surface or stamp a white wake above a submerged player.
      const t = this.app.terrain, emit = t.rivers?.interactions?.userData.stroke;
      if (emit && valid && this.budget && this.now >= next.at) {
        next.at = this.now + .46 - .18 * stroke;
        const reach = .54 * Math.cos(tilt);
        const h = y + .99 - .54 * Math.sin(tilt);
        if (h < (w.surface ?? w.level) - .1 && h > w.bed) {
          this.budget--;
          emit(x + Math.sin(yaw) * reach, z + Math.cos(yaw) * reach, w.level, vx, vz,
            .24 + .14 * stroke, w.slope, w.flow?.x, w.flow?.z, w.kind === 'sea' ? t.sea?.coast : null, h);
        }
      }
      return;
    }
    // A wake stamp lives in world space; the thin moving contact lip has
    // to be rebuilt from the current pose, even between two arm entries.
    // Do not spend the spray budget on continuous surface contact.
    if (!under && Number.isFinite(yaw)) {
      const cam=this.app.stage?.camera?.position;
      const dist2=local ? -1 : cam ? (x-cam.x)**2 + (z-cam.z)**2 : 0;
      if(dist2<28*28){
        const goal=swim && (floating || speed>.22) ? 1 : 0;
        const prior=valid ? last.prone??goal : goal;
        next.prone=local && this.app.player?.swimMove!=null ? this.app.player.swimMove :
          prior+(goal-prior)*(1-Math.exp(-this.dt*6));
        const look=local ? this.app.player?.look?.app :
          typeof rig==='number' ? this.app.S?.people?.[rig]?.a : rig;
        next.size=Math.max(.75,Math.min(1.24,swimScale(look)));
        next.strength=swim ? 1 : Math.min(.8,depth*.92);
        next.dist2=dist2;
        const bodies=this.surfaceBodies;
        let i=bodies.length;
        while(i && dist2<bodies[i-1].dist2)i--;
        if(i<4){
          bodies.splice(i,0,next);
          if(bodies.length>4)bodies.pop();
        }
      }
    }
    if (w.kind === 'sea' && !under) {
      this.app.terrain.sea?.coast?.addSwimmer(x,z,vx,vz,Math.min(1,depth),stroke);
    }
    if (w.kind !== 'sea' && coupleBody(this.app.terrain.rivers?.fluid, x, z, w.level, vx, vz,
        under ? .12 : Math.min(1, depth), under ? 0 : stroke, this.dt)) this.changed = true;

    if (under || !valid || !this.budget || (!swim && stroke < .06)) return;
    const crawl = swim && stroke > .12;
    // The crawl enters the water twice and kicks six times per cycle.
    // Test crossed phases, not exact frames; a busy phone can skip frames.
    const timed = crawl && phase !== last.phase && Number.isFinite(phase) && Number.isFinite(last.phase);
    const crossed = n => Math.floor(last.phase*n) !== Math.floor(phase*n);
    const catchHand = timed ? crossed(2) : this.now >= next.at;
    const kick = timed && crossed(6);
    const emerge = swim && last.diving;
    if (!catchHand && !kick && !emerge) return;
    const side = timed ? (phase < .5 ? 1 : -1) : -next.side;
    if (catchHand) {
      next.side = side;
      next.at = this.now + (floating ? 1.24 : crawl ? .24 - .14*stroke : swim ? .56 : .29);
    }
    const sn = Math.sin(yaw), cs = Math.cos(yaw);
    const t = this.app.terrain, {marks,spray} = this.fx();
    const low = this.app.stage?.q?.name !== 'high';
    const flow = drift(t,x,z,w,this.now,swim);
    const emit = t.rivers?.interactions?.userData.stroke;
    const churn = (lateral, ahead, power, width, heel, splash) => {
      if (!this.budget) return;
      const sx = x + cs*lateral + sn*ahead, sz = z - sn*lateral + cs*ahead;
      const contact = w.kind === 'sea' ? w : bodyWater(t,sx,y,sz);
      if (!contact || Math.abs(contact.level-w.level)>.6) return;
      const h = floatLevel(t,sx,sz,contact);
      if (w.kind === 'sea' && t.ground.height(sx,sz)>=h-.015) return;
      this.budget--;
      const outward = Math.sign(lateral), push = (heel ? .18 : .31+.44*power)*outward, back = .34+.6*power;
      const eddy = { x:sn, z:cs, vx:cs*push-sn*back, vz:-sn*push-cs*back, u:flow.x*.76, v:flow.z*.76 };
      marks.splash(sx,contact.level,sz,{
        eddy, r:0, life:.72, amp:.002+.004*power, lam:.35, foam:0,
        pr:width, pfoam:power*(heel ? .46 : .77), aer:power*.67, plife:.92+.63*power
      });
      // Keep a little aeration at the hip trailing each arm, not just
      // the two distant bands drawn by a hand entry and the kick.
      if(air){
        air.churn({...contact,flow},sx,h,sz,eddy.vx,eddy.vz,power);
      }else if (emit && (contact.kind !== 'sea' || t.sea?.coast)) {
        emit(sx,sz,waterPlane(t,sx,sz,contact),vx, vz,power,
          contact.slope,contact.flow?.x,contact.flow?.z,contact.kind==='sea'?t.sea.coast:null);
      }
      if (!splash) return;
      if (power>.54 && (!low || !heel)) {
        spray.crown?.(sx,h-.045,sz,heel ? .08 : .104,(heel ? .16 : .21)*power,.23,.75);
        spray.mist?.(sx,h+.035,sz,eddy.vx*.4,power*.47,eddy.vz*.4,width*.56,.35,.23*power);
      }
      // Fine, faster droplets separate from the larger beads in the
      // breaking lip. A trailing kick throws them backwards, not radially.
      const count = Math.ceil(power*(low ? 13 : 26));
      for (let j=0;j<count;j++) {
        const size = Math.random(), u = outward*(.04+Math.random()*(heel ? .46 : .87));
        const v = (heel ? .56 : .14)+Math.random()*.94;
        const lift = (.52+(1-size)*.75+Math.random()*1.12)*power;
        spray.drop(sx+(.5-Math.random())*.15,h+.025,sz+(.5-Math.random())*.15,
          cs*u-sn*v,lift,-sn*u-cs*v,.005+.014*size*size,.54,h,{alpha:.76+.22*size,bead:true});
      }
    };
    if (emerge) {
      churn(-.22,.12,.93,.41,false,true);
      churn(.22,.12,.93,.41,false,true);
    } else if (catchHand) {
      if (crawl) {
        churn(.265*side,timed ? .68 : .27,.33+.67*stroke,.34+.08*stroke,false,true);
        if (timed) churn(-.29*side,-.08,.29+.38*stroke,.35,false,false);
      } else if (swim) {
        churn((floating ? .58 : .38)*side,.08,floating ? .1 : .27,.28,false,false);
      } else {
        churn(.15*side,.1,.18+.67*stroke,.26,false,true);
      }
    }
    if (kick) {
      const foot = Math.floor(phase*6)%2 ? 1 : -1;
      churn(.115*foot,-.81,.24+.66*stroke,.24+.1*stroke,true,true);
    }
  }

  finish() {
    // Clear in the very frame a body dives, boards or disappears, even
    // though its shed eddies are still dispersing in the marks map.
    if(this.surfaceBodies.length || this.hadBodies){
      this.fx()?.marks?.bathers?.(this.surfaceBodies);
      this.hadBodies=!!this.surfaceBodies.length;
    }
    const air=this.app.stage?.bubbles;
    if(air){
      for(const q of this.breaths)air.exhale(this.app,q);
      air.update(this.dt,this.app.terrain);
    }
    if (this.changed) this.app.terrain.rivers.fluid.solver.core.sync();
    this.changed = false;
  }
}
