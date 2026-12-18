// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { bus, S } from '../core/state.js';
import { boatAt } from '/shared/ferries.js';
import { BOATS } from '/shared/boat-model.js';
import { DiveMix } from './dive-mix.js';
import { HabitatSound } from './habitat-sound.js';
import { MarineCalls } from './marine-calls.js';

const { min, max, hypot, sin, cos } = Math;
const gap = (p,q) => hypot(p.x-q.x,p.y-q.y,p.z-q.z);
const point = p => ({x:p.x,y:p.y,z:p.z});
const effects = {kind:'effects',ref:2.4,max:20};
const gear = ['arm','aim','shot','flight','rock','impact','grab','slide','latch','cut','line','jolt','thrash','whip','mantle'];
const scuba = ['exhale','inhale','fin','stroke','wash','rise'];
const entry = ['plunge','splash','surface','wake','wade'];

export function init(app) {
  if (!app.sfx) return;
  const sound = app.diveSound = new DiveSound(app);
  // After the diver, camera and schools have advanced on the same clock.
  bus.on('postframe',(dt,now) => sound.frame(dt,now/1000));
  bus.on('boat-event',event => sound.deck(event));
  bus.on('msg:harbour',m => sound.fleet(m.near ?? []));
  bus.on('net',on => { if (!on) sound.fleet([]); });
}

export class DiveSound {
  constructor(app) {
    this.app = app;
    this.mix = new DiveMix(app);
    this.marine = new MarineCalls();
    this.habitat = new HabitatSound();
    this.climbs = new WeakSet();
    this.loaded = new Set();
    this.boats = new Map();
    this.hullAt = -Infinity;
    this.nozzle = app.THREE ? new app.THREE.Vector3() : null;
    this.axis = app.THREE ? new app.THREE.Vector3() : null;
    this.reset();
  }

  reset() {
    this.marine.reset();
    this.habitat.reset();
    this.mix.reset();
    this.swimmers = new Map();
    this.grips = new WeakMap();
    this.last = null;
    this.elapsed = 0;
    this.lastDiver = null;
  }

  prime(names) {
    if (!this.app.sfx.ready || this.loaded.has(names)) return;
    this.loaded.add(names);
    for (const name of names) this.app.sfx.preload('sub-'+name);
  }

  // A moving hand inside the visor is heard largely through the grip,
  // not from an extreme stereo angle a few cm from the listener.
  atMask(d) {
    return (this.app.diveHunt?.watching ? this.app.diveHunt.watching===d : d.local) && this.app.cam.fpK >= .55;
  }

  hand(d,name,gain,options={}) {
    const fp = this.atMask(d);
    this.mix.shot(name,fp ? null : d.fx?.hand ?? d.body,
      {...effects,follow:true,gain,ref:3.2,tone:fp ? 13500 : 5400,...options});
  }

  event(d,type,line) {
    const end = line.end;
    if (type==='punch' || type==='slash' || type==='stab' || type==='grab') {
      const point=type==='stab', blade=point||type==='slash';
      this.mix.shot('stroke',this.atMask(d)?null:d.body,
        {...effects,follow:true,gain:blade?.32:.24,rate:point?1.68:blade?1.52:1.27,delay:.026,tone:blade?4800:2400});
      if(blade)this.mix.shot('cut',d.body,{...effects,gain:point?.22:.38,
        rate:point?1.54:d.move?.backhand?1.29:1.39,delay:point?.068:.077});
    } else if (type==='strike' || type==='hold') {
      if(type==='strike')this.mix.shot('impact',end,{...effects,gain:line.blade?.63:.44,rate:line.blade?1.19:.76});
      this.mix.shot('jolt',end,{...effects,gain:type==='hold'?.32:.51,rate:1.28,delay:.034});
    } else if (type === 'cast') {
      this.prime(gear);
      // Transient and pressure wave were mastered together so they start
      // sample-aligned even on the first shot. The trail travels separately.
      this.hand(d,'shot',1.11,{ref:4.2,rate:.967+.048*Math.random()});
      // TideLine replaces end on every physics tick. Keep one stable
      // panner for the fast outward pass, then leave it at the hit.
      const state = this.state(d);
      state.flight = point(end);
      this.mix.shot('flight',state.flight,{...effects,gain:.41,delay:.028,follow:true,rate:min(1.33,.235/line.flight+.26),tone:3900});
    } else if (type === 'hit' || type === 'miss') {
      const state = this.state(d);
      if (state.flight) Object.assign(state.flight,end);
      state.flight = null;
      if (type === 'hit') {
        this.mix.shot('impact',end,{...effects,gain:.91,ref:5,max:30});
        // The hardware lands first; the animal recoils a beat later.
        const mass=min(1,(line.f?.span ?? 1)/3);
        this.mix.shot('jolt',end,{...effects,gain:.51+.32*mass,delay:.067,rate:1.22-.45*mass,ref:4,max:28});
        if (line.f?.species==='octopus')
          this.mix.shot('mantle',end,{...effects,gain:.51,ref:6,max:32,delay:.14});
        state.pulse = 0;
      } else {
        if (line.blocked) this.mix.shot('rock',end,{...effects,gain:.78,ref:4});
        this.hand(d,'reel',.38,{delay:.07});
      }
    } else if (type === 'cut' || type === 'lost') {
      if (type === 'lost') {
        this.hand(d,'whip',.91);
        this.mix.shot('surge',end,{...effects,gain:.76,ref:4,max:28,delay:.06});
      } else this.hand(d,'cut',.85,{rate:1.06});
    } else if (type === 'reel') this.hand(d,'reel',.74);
    else if (type === 'net') {
      this.hand(d,'net',.67);
      this.hand(d,'catch',.58,{delay:.56});
    }
    else if (type === 'landed') this.hand(d,'catch',.76);
  }

  state(d) {
    let s = this.grips.get(d);
    if (!s) this.grips.set(d,s={on:false,aim:false,phase:1,pulse:0});
    return s;
  }

  grip(d,on,t) {
    const s = this.state(d), l = d.line;
    const aimed = on && d.pose.sight > .32;
    if (s.on !== on) {
      if (on) this.prime(gear);
      this.hand(d,'arm',on ? .56 : .32,{rate:on ? 1 : .85});
    }
    if (aimed && !s.aim) this.hand(d,'aim',.29);
    if (l.state === 'cast' && s.flight) Object.assign(s.flight,l.end);
    // Cross the pickup, sliding and locking positions of tide-handoff.
    // Crossing tests rather than setTimeout also work at low frame rates.
    const phase = d.pose.rack ? d.pose.reload : min(1,max(0,1-(l.ready-t)/1.19));
    if (on && s.on && l.state === 'idle') {
      const from = phase < s.phase ? 0 : s.phase;
      // The metallic attacks sit 10–20 ms inside the takes. The slide
      // finishes just before the thumb presses home and releases at .77.
      if (from < .184 && phase >= .184) this.hand(d,'grab',.63);
      if (from < .403 && phase >= .403) this.hand(d,'slide',.69);
      if (from < .746 && phase >= .746) this.hand(d,'latch',.91);
    }
    s.on = on; s.aim = aimed; s.phase = phase;
  }

  tow(d) {
    const m=d.pose?.melee;
    if(m?.fish)this.mix.bed(m,'thrash',d.body,{...effects,ref:2,gain:.31+.08*sin(39*m.u),rate:1.39,tone:4200});
    const l = d.line;
    if (!l.end || !['struggle','retrieve','tow'].includes(l.state)) return;
    const strain = l.strain ?? .2, s = this.state(d);
    // A single moving underwater source follows the actual hook, not the
    // reel or the camera. Bed panning applies distance and rock attenuation.
    if (l.f) {
      const mass=min(1,Math.sqrt(l.f.span/4)), beat=.5+.5*sin(l.age*4.2);
      const power=l.state==='tow' ? min(1,.74*strain+.26*beat) :
        min(1,l.f.effort ?? .8)*(l.state==='retrieve'?.59:1);
      this.mix.bed(l,'thrash',l.end,{...effects,ref:1.6+2.3*mass,max:28,
        gain:(.19+.75*power)*(.48+.52*mass),rate:1.12-.38*mass+.27*power,tone:1800+3650*power});
    }
    if (l.state!=='tow' || gap(d.body,this.mix.listener)>22) return;
    const fp = this.atMask(d);
    this.mix.bed(d,'line',fp ? null : d.fx?.hand ?? d.body,
      {...effects,ref:3.2,gain:.15+.33*strain,rate:.76+.46*strain,tone:fp ? 9200 : 4700});
    const pulse = Math.floor(l.age*4.2/(2*Math.PI)+.82);
    if (pulse > s.pulse && strain > .43) {
      this.mix.shot('tug',l.end,{...effects,gain:.23+.28*strain,ref:4.5,max:26});
      s.pulse = pulse;
    }
  }

  deck(event) {
    const p = this.app.boating?.state();
    if (!p) return;
    const name = {'anchor-down':'anchor','anchor-up':'winch',bump:'bump',aground:'bump',slam:'slam'}[event];
    if (!name || (this.last?.t ?? 0) < this.hullAt && (name === 'slam' || name === 'bump')) return;
    this.hullAt = (this.last?.t ?? 0)+.52;
    this.mix.shot(name,point(p),{space:'out',kind:'vehicles',gain:.75,ref:5});
  }

  fleet(rows) {
    const next = new Map();
    for (const [id,type,out,x,y,z,,,,,lever,,anchor] of rows) {
      if (!out) continue;
      const prev = this.boats.get(id);
      if (prev && prev.anchor !== anchor && this.app.boating?.id !== id)
        this.mix.shot(anchor ? 'anchor' : 'winch',{x,y,z},{space:'out',kind:'vehicles',gain:.7,ref:5});
      next.set(id,{anchor,lever,type});
    }
    this.boats = next;
  }

  // Don't start engines for anchored or drifting boats. Resolve the stern
  // from the interpolated render position, not the 5 Hz server snapshot.
  propellers() {
    const a = this.app, ear = this.mix.listener, near = [];
    for (const [id,b] of this.boats) {
      const power = Math.abs(b.lever);
      if (b.anchor || !(power > .025)) continue;
      const pose = a.boating?.poseOf(id);
      if (!pose || gap(ear,pose) > 65) continue;
      const stern = .46*(BOATS[b.type]?.L || 6);
      const p = { x:pose.x-stern*sin(pose.heading), y:pose.y-.38, z:pose.z-stern*cos(pose.heading) };
      near.push({key:'launch:'+id,p,gain:.15+.38*power,rate:.67+.53*power,ref:8});
    }
    for (const route of a.ferries?.lines || []) {
      const f = route.f, level = route.docks?.[0]?.level ?? 0;
      if (!f || Math.abs(level-ear.y) > 100) continue;
      for (let i=0;i<(f.boats || 1);i++) {
        const p = boatAt(f,i,S.simT);
        if (!p.sailing) continue;
        p.y = level-1;
        if (gap(p,ear) < 100) near.push({key:'ship:'+(f.id ?? f.name)+':'+i,p,gain:.46,rate:.62,ref:17});
      }
    }
    near.sort((a,b)=>gap(a.p,ear)-gap(b.p,ear));
    for (const {key,p,gain,rate,ref} of near.slice(0,2))
      this.mix.bed(key,'prop',p,{kind:'vehicles',gain,rate,ref,max:100,tone:2700});
  }

  rail(plan,pose) {
    if (pose.u < .31 || this.climbs.has(plan)) return;
    this.climbs.add(plan);
    this.mix.shot('board',pose.rail,{...effects,space:'out',ref:4,gain:.67});
  }

  track(key,t) {
    let s = this.swimmers.get(key);
    if (!s || t-s.t > .48) {
      this.swimmers.set(key,s={mask:{},feet:{},hit:-10,next:0});
    }
    s.t = t;
    return s;
  }

  splash(key,p,power,t) {
    const s = this.track(key,t);
    if (t-s.hit < .95) return;
    s.hit = t;
    // Two sides of ONE event: a splash in air and a cloud beneath it.
    // Start both in sync even if the camera crosses midway through entry.
    // Rolling under from an established swim isn't a second deck jump.
    const gain = s.swim ? .34 : min(1.05,.25+power*.68);
    this.mix.shot('splash',p,{...effects,gain,ref:4,space:'out'});
    this.mix.shot('plunge',p,{...effects,gain,ref:4,crossing:true,rate:1.18-.19*power});
  }

  swimmer(key,q,t) {
    const watching = this.app.diveHunt?.watching;
    const s = this.track(key,t), local = key === 'local', fp = (watching ? key==='dive'+watching.index : local) && this.app.cam.fpK >= .55;
    const {x,y,z,yaw,tilt,diving,stroke,phase,kit} = q;
    const tank = kit === 'deep' || kit === 'scout';
    const r = diving ? .52*cos(tilt) : .15;
    Object.assign(s.mask,{x:x+r*sin(yaw),y:diving ? y+.99-.52*sin(tilt) : q.level,z:z+r*cos(yaw)});
    Object.assign(s.feet,{x:x-1.68*r*sin(yaw),y:diving ? y+.91+.84*sin(tilt) : q.level,z:z-1.68*r*cos(yaw)});
    // Read the same animated regulator bone as the bubble renderer. Use the
    // mouth estimate above when an off-camera or distant rig has been culled.
    if (!fp && diving && tank && this.nozzle && q.rig != null &&
        this.app.agents?.chars?.suits?.exhaust?.(q.rig,1,this.nozzle,this.axis)) {
      s.mask.x = this.nozzle.x; s.mask.y = this.nozzle.y; s.mask.z = this.nozzle.z;
    }
    const mask = fp ? null : s.mask;
    const wet = { ...effects,follow:true,ref:local ? 3 : 1.85,max:15 };
    if (s.diving === false && diving && tank)
      this.mix.shot('purge',mask,{...wet,gain:.24,crossing:true});
    if (s.diving && !diving && q.swim)
      this.mix.shot('rise',mask,{...wet,gain:.45,space:'out'});
    if (!s.swim && q.swim && !diving && t-s.hit > 1 && (s.swim === false || local))
      this.mix.shot('wade',s.mask,{...wet,space:'out',gain:.3});
    s.diving = diving; s.swim = q.swim;

    // Observe the very same exhalation clock as SwimmerWater, even on a
    // frame which emitted no particles. Freedivers don't have demand valves.
    const breath = q.breath;
    if (breath) {
      const age = breath.age, prior = s.breath ?? -1;
      const rate = .97+.19*stroke;
      if (age < prior || prior < 0 && age < .24) {
        this.mix.shot(tank ? 'exhale' : 'trickle',mask,{...wet,gain:tank ? (fp ? .56 : .48) : .22,rate});
      }
      if (tank && prior >= 0 && prior < 1.54 && age >= 1.54) {
        this.mix.shot('inhale',mask,{...wet,internal:fp,gain:fp ? .52 : .22,tone:fp ? 12400 : 2300,rate});
      }
    }
    s.breath = breath?.age;
    // One sustained underwater sweep spans BOTH legs (or the entire
    // breaststroke). Only the surface crawl has two separate hand entries.
    // Don't restart a swish on every little velocity change while gliding.
    const moving = q.swim && stroke > (s.moving ? .075 : .13);
    const timed = Number.isFinite(phase);
    const pull = !timed || !s.moving || phase < s.phase ||
      (!diving && s.phase < .5 && phase >= .5);
    s.moving = moving;
    s.phase = phase;
    if (moving && pull && t >= s.next && t-s.hit > .34) {
      s.next = t + (timed ? (diving ? .48 : .265) : (diving ? 1.17 : .8)-.28*stroke);
      // Sculling is a hand pull, not a second fin impact on top.
      const fins=local ? this.app.player?.fins : this.app.diveHunt?.buddies?.get(q.rig)?.fins;
      const kick = diving && tank && !(Math.abs(fins?.side)>.46);
      const gain = diving ? .064+.178*stroke : .108+.246*stroke;
      const rate = .88+.159*stroke+.056*(Math.random()-.5);
      this.mix.shot(diving ? (kick ? 'fin' : 'stroke') : 'surface',
        fp ? null : kick ? s.feet : s.mask,{...wet,space:diving ? 'water' : 'out',
          gain,rate,tone:diving ? 1740+920*stroke : 4900+1600*stroke});
    }
  }

  equipment() {
    const a = this.app, p = a.player;
    if (!p?.active) { this.lastDiver = null; return; }
    const prev = this.lastDiver;
    const kit = a.dives?.id, lamp = a.dives?.lamp;
    const low = !!(p.diving && p.airLeft < 8), pressure = p.diving && !!p.pressure;
    if (p.wet || a.boating?.active) this.prime(entry);
    if (p.swim) {
      this.prime(scuba);
      if (a.fishStore?.spear) this.prime(gear);
    }
    if (prev) {
      const pos = this.app.cam.fpK >= .55 ? null : {x:p.x,y:p.y+1,z:p.z};
      const opts = {...effects,space:p.diving ? 'water' : 'out',gain:.56,ref:3.5};
      if (prev.kit !== kit) this.mix.shot('wear',pos,opts);
      if (lamp !== prev.lamp && p.diving) this.mix.shot('lamp',pos,opts);
      if (!prev.low && low && kit !== 'free') this.mix.shot('air',null,{...opts,space:'any',internal:true});
      if (pressure && !prev.pressure && kit !== 'free')
        this.mix.shot('pressure',null,{...opts,space:'any',gain:.72,internal:true});
      if (!prev.fill && p.refilling) this.mix.shot('fill',pos,opts);
    }
    this.lastDiver = {kit,lamp,low,pressure,fill:p.refilling};
  }

  frame(dt,t) {
    if (!this.app.sfx.ready || !(dt > 0)) return;
    const ear = this.mix.listener;
    if (this.last && (gap(ear,this.last) > 32 || t < this.last.t || t-this.last.t > 1.2)) this.reset();
    const wet = ear.space === 'water', changed = ear.space !== this.last?.space;
    this.last = {...point(ear),space:ear.space,t};
    this.elapsed += dt;
    const update = changed || this.elapsed >= .0999;
    if (update) this.mix.begin();
    this.equipment();
    const tracks = this.app.agents?.swimmers?.tracks;
    if (tracks) for (const [key,q] of tracks) {
      if (q.time !== t || (!q.swim && !this.swimmers.has(key) && key !== 'local')) continue;
      if (key === 'local' || gap(q,ear) < 18) this.swimmer(key,q,t);
    }
    if (!update) return;
    for (const [key,s] of this.swimmers) if (t-s.t > .5) this.swimmers.delete(key);
    const elapsed = min(.25,this.elapsed);
    this.elapsed = 0;
    const hunt = this.app.diveHunt;
    if (wet && hunt) {
      // Reserve the foreground voices before any distant boats or schools.
      this.tow(hunt.player);
      if(hunt.watching)this.tow(hunt.watching);
    }
    this.habitat.step(this.app,this.mix,elapsed,t);
    this.marine.step(this.app,this.mix,elapsed,t);
    // The quieter continuous wake carries speed between strokes. Follow
    // the medium at the camera when a wave passes over a surface swimmer.
    const q = tracks?.get('local'), swimmer = this.swimmers.get('local');
    if (q?.swim && swimmer && q.stroke > .055 && (wet || !q.diving)) {
      const fp = !hunt?.watching && this.app.cam.fpK >= .55;
      this.mix.bed('swim',wet ? 'wash' : 'wake',fp ? null : swimmer.mask,
        {...effects,space:wet ? 'water' : 'out',ref:3,gain:(wet ? .179 : .157)*q.stroke,
          rate:.82+.25*q.stroke,tone:wet ? 1950 : 5500});
    }
    if (wet) {
      this.propellers();
      const stress = max(this.lastDiver?.low ? .9 : 0,(hunt?.watching ?? hunt?.player)?.line.strain ?? 0);
      if (stress > .1 && this.app.cam.fpK >= .55)
        this.mix.bed('pulse','heart',null,{kind:'effects',gain:.155*stress,tone:540,rate:.93+.36*stress});
      if (hunt) for (const d of hunt.buddies.values()) if(d!==hunt.watching)this.tow(d);
    }
    this.mix.end();
  }
}
