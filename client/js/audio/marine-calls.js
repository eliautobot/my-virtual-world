// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { PODS, podPose } from '../render/whale-routes.js';

const { abs, min, max, sin, cos, sqrt } = Math;
const dist2 = (a, b) => (a.x-b.x)**2 + (a.y-b.y)**2 + (a.z-b.z)**2;
const alive = (m, t) => !m.tide && !m.taken && !(t < m.until) && !(m.fade < .4) && abs(t-m.swam) < .32;
const jets = new Set(['squid', 'squidreef', 'abyssalsquid', 'cuttle', 'nautilus', 'dumbo']);
const walkers = new Set(['yeti', 'isopod', 'scotoplanes', 'crab']);
const drifters = new Set(['comb', 'siphon', 'jelly', 'jellyfish']);
const gliders = new Set(['ray', 'manta', 'stingray', 'oarfish', 'streamer', 'moray']);
const inland = new Set(['fish', 'beaver', 'otter', 'alligator', 'duck', 'swan']);
const marine = new Set(['whale', 'dolphin', 'sea-turtle', 'marlin', 'manta', 'shark', 'reef-fish', 'jellyfish']);
// A disturbed grunt rasps; groupers make low pulse trains, triggerfish drum.
// Vent shrimp aren't pistol shrimp. Never populate a reef with imaginary snaps.
const voices = new Map([
  ['grunt', 'grunt'], ['triggerfish', 'drum'], ['redgrouper', 'croak'],
  ['bluegill', 'grunt'], ['redfish', 'drum'], ['seatrout', 'croak'],
  ['snappingshrimp', 'shrimp'], ['pistolshrimp', 'shrimp']
]);

// One winner per acoustic family, with an interval shared by the entire
// population. A predator scattering 30 fish shouldn't start 30 samples.
const gap = { surface:.48, feed:.68, giant:1.8, song:7, pod:2.7, voice:2.3,
  wake:.86, shell:1.7, stroke:1.07, alarm:7, escape:4, cup:.55 };

export class MarineCalls {
  constructor() { this.reset(); }

  reset() {
    // Keys are the simulation objects, never recyclable draw slots or world
    // coordinates. Unloading a patch releases its history along with its fish.
    this.history = new WeakMap();
    this.next = {};
    this.pending = new Map();
    this.time = -Infinity;
  }

  track(source) {
    let s = this.history.get(source);
    if (!s || this.time-s.last > .36) {
      s = { last:this.time, ready:false };
      this.history.set(source, s);
    } else s.ready = this.time > s.last;
    s.last = this.time;
    return s;
  }

  offer(group, name, p, gain, ref, max, rate=1, tone) {
    if (this.time < this.next[group]) return;
    const d2 = dist2(p, this.ear);
    if (!(d2 < max*max)) return;
    const score = gain * ref / sqrt(ref*ref+d2);
    const previous = this.pending.get(group);
    if (previous && score <= previous.score) return;
    const hit = {name, p, gain, ref, max, rate, tone, score};
    this.pending.set(group,hit);
    return hit;
  }

  step(app, mix, dt, t) {
    const life = app.oceanLife, ear = mix.listener;
    if (!(dt > 0) || !ear || (ear.space !== 'water' && ear.space !== 'out') || life?.level === 'off') return;
    if (t < this.time) this.reset();
    this.time = t;
    this.ear = ear;
    this.wet = ear.space === 'water';
    this.low = !!life?.low;
    this.pending.clear();
    const water = this.wet && app.stage?.under?.kind;
    const ocean = !water || water === 'sea';
    // Passage and the rendered fish use the frame clock, not net.realNow().
    const now = life?.flowTime ?? t;
    if (ocean && life && life.group?.visible !== false && abs(now-t) < .36) {
      if (this.wet) this.dens(life, now);
      this.pods(life, now);
      if (this.wet) this.school(life.school, now, life.expedition?.models?.draws);
    }
    if (this.wet && water !== 'sea') this.school(app.inlandFish, t, null, water);
    this.wildlife(app, t, water);
    // Never let a quiet cruising stroke steal a burst, a bite or an
    // escape. The entire moving population shares this one extra slot.
    const stroke = this.pending.get('stroke');
    this.pending.delete('stroke');
    if (stroke && !this.pending.has('wake') && !this.pending.has('escape') &&
        !this.pending.has('giant') && !this.pending.has('alarm')) this.pending.set('stroke',stroke);
    let count = 0;
    for (const [group, hit] of this.pending) {
      const {name, p:{x,y,z}, gain, ref, max, rate, tone} = hit;
      // Follow the identified animal, but leave contacts, splashes and
      // feeding noises at their world positions.
      const follow = group === 'song' || group === 'pod' || group === 'stroke' ||
        group === 'alarm' || group === 'escape';
      mix.shot(name, follow ? hit.p : {x,y,z}, {gain, ref, max, rate, tone, follow, space:group === 'surface' ? 'out' : 'water'});
      this.next[group] = t+gap[group];
      if (group === 'wake' || group === 'escape' || group === 'giant' || group === 'stroke' && this.low)
        this.next.stroke = Math.max(this.next.stroke ?? 0,t+(this.low ? 1.65 : .88));
      if (++count === (this.low ? 2 : 3)) break;
    }
    this.pending.clear();
  }

  // Reuse Passage's lanes and clock rather than relying on camera-facing
  // meshes. An animal crossing behind the diver keeps its own identity.
  pods(life, now) {
    const lanes = life.passage?.lanes;
    if (!lanes) return;
    for (const lane of lanes.values()) {
      if (!lane || !PODS[lane.kind]) continue;
      const {count, length} = PODS[lane.kind];
      // A failed model load mustn't create a disembodied caller. Once a
      // rig is available we can hear it even when facing away from the pod.
      const models = life.passage.pool?.species;
      if (models && !models.get(lane.kind)?.scene) continue;
      const range = length > 12 ? 156 : 98;
      if ((lane.x-this.ear.x)**2 + (lane.z-this.ear.z)**2 > range*range ||
          abs(this.ear.y-lane.sea) > range+lane.limit) continue;
      const members = this.track(lane).members ??= [];
      const n = life.low || life.level === 'fewer' ? Math.ceil(count*.56) : count;
      for (let i=0; i<n; i++) {
        const raw = podPose(lane, i, now, null);
        if (dist2(raw,this.ear) > (length > 12 ? 180 : 78)**2) continue;
        const p = lane.atlas ? podPose(lane, i, now) : raw;
        const s = this.track(members[i] ??= {});
        const big = length > 12;
        const blowing = big ? p.age >= -.67 && p.age < .7 : p.kind === 'orca' && abs(p.age) < .75;
        this.surface(s, p, lane.sea, p.length, blowing, p.yaw);
        if (!this.wet) continue;
        const speed = this.speed(s,p,now);
        if (p.feed) {
          const {sec, surge} = p.feed;
          if (s.ready && s.sec < 0 && sec >= 0 && sec < .4) {
            // Same jaw plane as the krill sweep, not the centre of a 39 m body.
            const reach = .47*p.length, along = reach*cos(p.pitch);
            this.offer('feed','gulp',{x:p.x+along*sin(p.yaw), y:p.y-reach*sin(p.pitch),
              z:p.z+along*cos(p.yaw)},.56,12,92,p.kind === 'bluewhale' ? .86 : 1);
          }
          s.sec = sec;
          if (surge > .05) continue;
        }
        this.call(s, p, p.kind, lane.sea, lane.phase+i*2.4, p.mode === 'Forage', p.yaw);
        if (p.y < lane.sea) this.swim(s,p.kind,p.length,speed,lane.phase+i*2.4);
      }
    }
  }

  surface(s, p, level, length, blowing, yaw) {
    if (s.ready && blowing && !s.blowing && !this.wet) {
      const d = length*.276;
      this.offer('surface','blow',{x:p.x+d*sin(yaw),y:level+.1,z:p.z+d*cos(yaw)},
        length > 10 ? .52 : .32,9,85,length > 25 ? .88 : 1.04);
    }
    // Only the downward crossing: don't fire on load, launch or every
    // frame of a leap. From below it's the plunging water, not an air splash.
    if (s.ready && s.y > level && p.y <= level) {
      const small = length < 1;
      if (this.wet) this.offer('wake',small ? 'fry' : 'rush',p,small ? .17 : .36,2.8,small ? 7 : 23,1.09);
      else this.offer('surface','breach',{x:p.x,y:level,z:p.z},small ? .15 : .44,
        small ? 1.7 : 5,small ? 12 : 47,small ? 1.26 : max(.68,1.07-.026*length));
    }
    s.y = p.y;
    s.blowing = blowing;
  }

  call(s, p, kind, sea, phase, foraging, yaw) {
    const source = s.mouth ??= {x:p.x,y:p.y,z:p.z};
    source.x = p.x; source.y = p.y; source.z = p.z;
    const whale = kind === 'humpback' || kind === 'bluewhale';
    const orca = kind === 'orca';
    const depth = sea-p.y;
    if (depth < (whale ? 2 : .45)) return;
    // Each individual has its own cadence. Do not infer a new caller from
    // empty water, or let every pod member answer on the same frame.
    const voice = .5+.5*sin(phase*4.33);
    s.call ??= this.time+1+voice*4;
    if (this.time < s.call) return;
    s.call = this.time + (whale ? 19+voice*13 : 9+voice*8);
    if (whale) {
      this.offer('song', kind === 'humpback' ? 'humpback' : 'blue',source,.49,24,175,.94+.11*voice);
    } else if (foraging) {
      // Echolocation is strongest ahead of the animal.
      const face = ((this.ear.x-p.x)*sin(yaw)+(this.ear.z-p.z)*cos(yaw))/max(.1,sqrt(dist2(this.ear,p)));
      this.offer('pod','sonar',source,.24+.14*face,6,49,orca ? .87 : 1+.1*voice);
    } else {
      this.offer('pod',orca ? 'orca' : 'dolphin',source,orca ? .44 : .35,9,74,.94+.13*voice);
    }
  }

  // Measure the animal, not its speed setting or the closing speed of
  // the listener. A blocked swimmer can still have full throttle. Keep a
  // stable point for the panner even when podPose returns a fresh object.
  speed(s, p, stamp) {
    const dt = stamp-s.sample;
    // A teleport or a recycled route shouldn't drag a playing sample
    // across the listener. Leave the old panner at its last valid point.
    const speed = s.ready && dt > 0 && dt < .36 ? sqrt(dist2(s.body,p))/dt : 0;
    if (!s.body || dt >= .36 || speed >= 30) s.body = {};
    s.body.x=p.x; s.body.y=p.y; s.body.z=p.z;
    s.sample=stamp;
    return speed < 30 ? speed : 0;
  }

  swim(s, id, size, speed, phase=0, jet=false) {
    const soft = drifters.has(id);
    if (!(speed > (soft ? .06 : .035)) || !(size > 0)) {
      s.stroke = null;
      return;
    }
    // Small fins stay local. Scale intensity and cadence by body lengths
    // per second, with a slower displacement layer for long, heavy bodies.
    const small = size < .56, large = size >= 1.9;
    const power = min(1,speed/(.34+min(4,.82*size)));
    const tint = s.tint ??= .5+.5*sin(phase*3.71);
    const range = soft ? 3.6 : min(53,3.1+size*3.9)*(.78+.22*power);
    const d2 = dist2(s.body,this.ear);
    s.stroke ??= this.time+.24+.44*tint;
    if (d2 >= range*range || this.time < s.stroke || this.time < s.rest) return;
    // The dumbo's mantle contracts on the same integrated beat as bell()
    // in bathyal-fauna. Skip intervening beats rather than free-running.
    if (id === 'dumbo' && !jet) return;
    const far = d2/(range*range);
    const variation = sin(phase+this.time*2.17);
    s.stroke = this.time + 3.35-1.64*power+1.14*tint+.39*variation+1.32*far;
    if (this.time < this.next.stroke) return;
    const glide = gliders.has(id) || large && power < .36;
    const name = jet ? 'jet' : soft ? 'sweep' : glide ? 'glide' :
      small ? 'flutter' : large ? 'surge' : 'sweep';
    const rate = (jet && !large ? 1.07 : small ? 1.02 : large ? .76 : .9)
      + .19*power+.085*(tint-.5)+.045*variation;
    const gain = (soft ? .055 : jet ? min(.28,.13+.02*size) : min(.36,.096+.052*size))
      * (.51+.49*power)*(1-.62*far);
    return this.offer('stroke',name,s.body,gain,soft ? 1 : min(14,.92+.76*size),range,rate,
      (soft ? 2450 : 3900+4400*power)*(1-.72*far));
  }

  wildlife(app, t, water) {
    const groups = app.wildlife?.groups;
    if (!groups) return;
    const sea = app.terrain?.params?.seaLevel ?? 0;
    for (const g of groups.values()) {
      const id = g.sp.id, fresh = inland.has(id);
      if (fresh && g.a && (water === 'river' && g.a.lake || water === 'lake' && g.a.river)) continue;
      if (g.fade < .3 || (fresh ? water === 'sea' : !marine.has(id) || water && water !== 'sea')) continue;
      for (const m of g.members) {
        if (m.hide || !(abs(t-m.seen) < .32) || m.nav?.tide || m.nav?.taken ||
            !(dist2(m,this.ear) < (id === 'whale' ? 175 : id === 'dolphin' ? 74 : 47)**2)) continue;
        const size = m.length ?? g.sp.size*(.85+.3*(m.r?.[3] ?? .5));
        const s = this.track(m), level = fresh ? m.surface : sea;
        const yaw = m.yaw+Math.PI/2;
        if (id === 'whale' || id === 'dolphin' || id === 'marlin' || id === 'fish')
          this.surface(s,m,level,size,id === 'whale' && m.action === 'breathe',yaw);
        // Ocean nav fish have already been considered in school().
        if (!this.wet || m.nav) continue;
        const speed = this.speed(s,m,m.seen);
        if (!(m.y < level+(fresh && id !== 'fish' ? .025 : 0))) continue;
        if (id === 'whale' || id === 'dolphin')
          this.call(s,m,id === 'whale' ? 'humpback' : id,level,m.r?.[2]*6.28 || 0,m.action === 'chase',yaw);
        const burst = m.action === 'chase' || m.action === 'flee' || m.action === 'dive';
        if (speed > .08 && burst && !s.burst)
          this.offer('wake',size < .5 ? 'fry' : size < 1.8 ? 'turn' : 'rush',m,.26,2,4+size*3);
        s.burst = burst;
        this.swim(s,id,size,speed,m.r?.[1]*6.28 || 0);
      }
    }
  }

  school(school, now, draws, water) {
    if (!school) return;
    let scatter, cruising;
    for (const m of school.members) {
      const size = m.span ?? m.length, id = m.species ?? m.id;
      if (!(size > 0) || !(dist2(m,this.ear) < min(40,10+size*4)**2) || !alive(m,now)) continue;
      if (typeof m.water === 'string' && (water === 'river' && m.water.startsWith('lake:') ||
          water === 'lake' && m.water.startsWith('run:'))) continue;
      if (walkers.has(id)) { this.walk(m,id); continue; }
      if (m.depth != null && m.id && !m.name && draws && !draws.get(id)) continue;
      const s = this.track(m);
      const speed = this.speed(s,m,m.swam);
      const escaping = m.action === 'Fleeing' || m.action === 'Evading' || m.action === 'flee';
      const sprint = escaping || m.action === 'Pursuing' || m.action === 'Striking' ||
        m.action === 'Jetting' || m.pace > m.burst*.73;
      const jet = jets.has(id);
      // Squid accelerate mantle-first on a simulated pulse; the separate
      // arms-first capture stroke is not a jet.
      const thrust = id === 'abyssalsquid' && !m.armsFirst && m.pulse < s.pulse && m.effort > .48;
      s.pulse = m.pulse;
      const turn = abs(m.bend) > .75 && m.pace > .85 && m.effort > .55;
      const fed = m.gulp > now;
      if (s.ready && fed && !s.fed && !jet)
        this.offer('feed','snap',m,min(.43,.18+size*.05),1+size*.6,5+size*2,1.13-min(.3,size*.053));
      if (s.ready && (m.pace > .03 || speed > .03) && this.time >= (s.rest ?? 0) &&
          (sprint && !s.sprint || turn && !s.turn || thrust)) {
        s.rest = this.time+2.8;
        if (id === 'chimneyshrimp') this.offer('shell','shell',m,.12,1,3,1.14);
        else if (jet && !m.armsFirst) this.offer('wake','jet',m,min(.42,.19+.034*size),1.4+size*.42,5+size*2,1.1-min(.29,size*.04));
        else if (size < .56 && escaping) {
          if (!scatter || dist2(m,this.ear) < dist2(scatter,this.ear)) scatter = m;
        } else {
          const rush = sprint && size >= 1.45;
          this.offer('wake',rush ? 'rush' : size < .42 ? 'fry' : 'turn',m,
            min(.45,.14+.054*size),1.1+size*.53,4+size*2.8,1.17-min(.36,size*.075));
        }
      }
      let pulse = jet && !m.armsFirst && (id !== 'abyssalsquid' || thrust);
      if (id === 'dumbo') {
        const beat = (m.phase ?? 0)+now+.31*(m.clock ?? 0);
        const contraction = cos(beat*2.94+.22*sin(.85*beat));
        pulse = s.bell > 0 && contraction <= 0;
        s.bell = contraction;
      }
      const stroke = this.swim(s,id,size,speed,m.phase,pulse);
      if (stroke) cruising = stroke.name === 'flutter' ? m : null;
      const voice = voices.get(id);
      if (voice) {
        const phase = s.timbre ??= .5+.5*cos((m.phase ?? 0)*3.57);
        s.voice ??= this.time+2+phase*7;
        const alarm = s.ready && escaping && !s.sprint && this.time >= (s.quiet ?? 0);
        if (this.time >= s.voice || alarm) {
          this.offer('voice',voice,m,.22,2.4,11,.91+phase*.16);
          s.voice = this.time+12+phase*14;
          s.quiet = this.time+7;
        }
      }
      s.escape = escaping;
      s.sprint = sprint;
      s.turn = turn;
      s.fed = fed;
    }
    // One extra linear scan for the winning small swimmer, not a radius
    // search per fish. Three moving conspecifics make a shoal; unrelated
    // fish across a riverbank do not.
    const source = scatter ?? cruising;
    if (!source) return;
    let neighbours = 0;
    for (const m of school.members) {
      if (m.species !== source.species || m.water !== source.water || dist2(m,source) >= 12 || !alive(m,now)) continue;
      const s = this.history.get(m);
      if (s?.last === this.time && (scatter ? s.escape : s.stroke != null) && ++neighbours >= 3) break;
    }
    if (scatter) {
      if (neighbours >= 3) this.offer('wake','shoal',scatter,.34,3,12,1);
      else this.offer('wake','fry',scatter,.17,1.3,5,1.13);
    } else if (neighbours >= 3) {
      const hit = this.pending.get('stroke');
      hit.name = 'shoal';
      hit.gain *= 1.36;
      hit.score *= 1.36;
    }
  }

  // cephalopod.grip plants the tenth link. Its world point already
  // includes the crawler's turn, body scale, wall avoidance and soft IK.
  // Remember where it sealed: a release pops at the rock, not at the
  // retreating head. Hysteresis rejects small undulations on a slope.
  suckers(o, s, bed, moving) {
    const arms = o.userData.arms;
    if (!moving || !arms || !bed?.height || dist2(o.position,this.ear) > 20**2) {
      s.cups = null;
      return;
    }
    const scale = o.scale?.x ?? 1, cups = s.cups ??= [];
    for (let i=0; i<arms.length; i++) {
      const q = arms[i][10];
      if (!q) continue;
      const c = cups[i] ??= {};
      const clearance = (q.y-bed.height(q.x,q.z))/scale;
      if (clearance < .32 && clearance > -.18) {
        c.x=q.x; c.y=q.y; c.z=q.z;
        c.sealed ??= this.time;
      } else if (c.sealed != null && clearance > .43) {
        if (this.time-c.sealed >= .14 && !(this.time < c.rest)) {
          this.offer('cup','sucker',c,.19+.038*cos(i*2.4),2.8,11,.97+.16*sin(i*2.4+this.time));
          c.rest = this.time+1.46;
        }
        c.sealed = null;
      }
    }
  }

  giant(kind, o, life) {
    const {pose,site,seen,yaw} = o.userData, p = o.position;
    // Expedition uses a single rig per species across all dens.
    if (this.history.get(o)?.site !== site) this.history.delete(o);
    const s = this.track(o);
    const octopus = kind === 'octopus';
    const backwards = !octopus || s.body && (p.x-s.body.x)*sin(yaw)+(p.z-s.body.z)*cos(yaw) < 0;
    const speed = this.speed(s,p,seen);
    s.site = site;
    if (kind === 'crab') {
      if (speed > .16 && pose !== 'Idle' && !(this.time < s.contact)) {
        this.offer('giant',s.contact ? 'skitter' : 'shell',p,.32,5,23,.71+.16*speed);
        s.contact = this.time+3.2;
      }
      return;
    }
    const fleeing = pose === 'Startled' || pose === 'Escaping' || pose === 'Gliding';
    const travel = pose === 'Travel' || pose === 'Alert' || pose === 'Returning';
    if (octopus) {
      // The real escape holds the body still to wind up, then jets
      // mantle-first. Give that growl time to open before the wash.
      const launch = pose === 'Escaping' && speed > .04 && !s.launched;
      // A dive may enter earshot mid-stroke. Only layer the missed
      // warning if the controller confirms an actual evasion lane.
      if (s.ready && !s.warning && (pose === 'Startled' || launch && life.expedition.escape?.lane)) {
        this.offer('alarm','mantle',s.body,.39,6,32,.93);
        s.warning = true;
      }
      if (launch) {
        if (s.warning) this.offer('escape','jetwash',s.body,.52,8,41,.94);
        else this.offer('giant','jet',p,.43,7,36,.92);
        s.launched = true;
      }
      if (!fleeing) s.warning = s.launched = false;
      this.suckers(o,s,life.atlas?.ground,!fleeing && pose !== 'Idle' && speed > .055);
    }
    // The arms-first return is a crawl, not another expulsion of water.
    const fast = travel && pose !== 'Returning' && backwards && speed > (octopus ? 1.2 : 3.5);
    if (fast && !s.fast) {
      this.offer('giant','jet',p,.42,8,40,octopus ? .92 : .8);
      s.rest = this.time+2.6;
    }
    s.fast=fast;
    if (pose === 'Forage' || travel && !(octopus && backwards))
      this.swim(s,kind,octopus ? 15 : 24,speed);
  }

  dens(life, now) {
    const giants = life.expedition?.giants;
    if (giants) for (const kind of ['octopus','crab','squid']) {
      const o = giants[kind];
      if (!o?.visible || o.diveFish && !alive(o.diveFish,now) || !(abs(now-o.userData.seen)<.32)) continue;
      this.giant(kind,o,life);
    }
    if (!life.patches) return;
    const models = life.passage?.pool?.species;
    for (const data of life.patches.values()) {
      // Passage records the instant an angler or moray actually takes bait.
      if (now >= data.fed && now-data.fed < .32 && !data.diveFish?.tide) {
        const prey = data.bait?.find(m => m.taken && abs(m.swam-data.fed)<.01);
        const s = this.track(data);
        if (prey && s.fed !== data.fed) this.offer('feed','snap',prey,.45,5,25,.83);
        s.fed = data.fed;
      }
      // Ambush hunters and their bait are simulated outside FishSchool.
      const hunter = data.diveFish;
      if (hunter && alive(hunter,now) && dist2(hunter,this.ear) < 46**2 &&
          (!models || models.get(hunter.species)?.scene)) {
        const s = this.track(hunter);
        this.swim(s,hunter.species,hunter.span,this.speed(s,hunter,hunter.swam));
      }
      for (const m of data.bait ?? []) if (alive(m,now) && dist2(m,this.ear)<36) {
        const s = this.track(m);
        this.swim(s,m.species,m.span,this.speed(s,m,m.swam),m.phase);
      }
      if (data.site && (data.site.x-this.ear.x)**2+(data.site.z-this.ear.z)**2 > 18**2) continue;
      for (const m of data.fauna ?? []) {
        if (walkers.has(m.id) && !life.school?.members.has(m) && alive(m,now)) this.walk(m,m.id);
      }
      for (const m of data.pod?.members ?? []) {
        if (!m.wet || !(abs(now-m.drawn)<.32)) continue;
        if (m.name === 'crab') this.walk(m,'crab');
        if (m.name === 'jelly') {
          const s = this.track(m);
          this.swim(s,m.name,m.scale,this.speed(s,m,m.drawn),m.phase);
        }
      }
    }
  }

  walk(m,id) {
    if (!(dist2(m,this.ear)<25) || m.lifted || m.action === 'Sinking') return;
    const s = this.track(m);
    const pig = id === 'scotoplanes', phase = m.phase ?? 0;
    // Slope clocks are distance travelled / stride, not wall time.
    // No more footsteps when the feet plant or tube feet retract.
    const beat = Math.floor(m.clock*2);
    const step = beat > s.beat;
    s.beat = beat;
    const speed = id === 'crab' ? this.speed(s,m,m.drawn) : m.pace;
    if (!(speed > (pig ? .002 : .018)) || m.action === 'Contracting') return;
    s.contact ??= this.time+(Number.isFinite(beat) ? 0 : .4+abs(sin(phase)));
    if (!s.ready || this.time < s.contact || Number.isFinite(beat) && !step) return;
    const effort = min(1,speed/(pig ? .013 : id === 'yeti' ? .18 : .36));
    const name = pig || id === 'isopod' || s.stepped ? 'skitter' : 'shell';
    this.offer('shell',name,m,(pig ? .075 : .165)*(.64+.36*effort),pig ? 1 : 1.5,pig ? 3 : 5,
      (pig ? .71 : .94)+.15*effort+.075*cos(phase+this.time));
    s.stepped = !s.stepped;
    s.contact = this.time+3.66-1.54*effort+abs(sin(phase));
  }
}
