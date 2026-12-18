// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { onRoof } from '/shared/constants.js';
// Other players (PLAN WP1.10, DECISIONS C62, C118): the server streams the players in this page's area of interest
// (binary frame type 2, shared/playerproto.js); each is drawn with Next's body and its own look, interpolated 120 ms
// behind the stream so movement stays smooth at 10 (near) or 2 (farther) updates a second. A player whose person is
// looking from the overview or editor camera waits where it is with an "observing" marker; one that leaves this page's
// area of interest, or the world, fades out. This page's own player comes back in the stream too (PF_YOU): it is drawn
// from here while its person is observing, and by player.js while they play.
import { S, bus } from '../core/state.js';
import { decodePlayers, PF_OBSERVING, PF_USING, PF_DRIVING, PF_YOU, PF_OUT } from '/shared/playerproto.js';
import { bubbleClip } from '../render/charClips.js';
import { CLIP, CLIP_DUR, CLIP_STRIDE, onFoot, CLIP_NAMES } from '../render/anim.js';
import { finDrive } from './swim-dynamics.js';
import { cycleRate } from './swim-motion.js';
import { pullFrame } from './ledge-pull.js';
import { planClimb, climbFrame, ramp } from './rail-climb.js';
import { PLAYER_APP } from '../render/agents.js';
import { angDiff } from '../core/util.js';
import { remoteSprint } from './foot-input.js';
import { blendMotion, stepPhase, leadFoot } from '../render/motion-blend.js';
import { remoteJump, leapPhase, poseLift } from './jump-pose.js';
import { onMeal, servedNow, meals } from './meals.js';
import { isEating } from '../render/char-props.js';

const DELAY = 120;          // ms behind the stream
const HOLD = 250;           // ms a player may run past its last state before it stops
const FADE = 0.6;           // s to fade out
const SLOT0 = PLAYER_APP + 1;
const lerp = (a, b, u) => a + (b - a) * u;

export class Remote {
  constructor(app) {
    this.app = app; this.net = app.net; this.agents = app.agents;
    this.byPid = new Map(); this.info = new Map();   // pid → { name, app, you }
    this.drawn = [];         // the players drawn this frame, for the name tags
    this.says = new Map();   // pid → { text, until } — chat bubbles
    this.me = null;          // this account's player as the server last put it: { pid, x, y, z, ctx, yaw, look, cam }
    this.freeSlots = []; this.nextSlot = 0;
    this.stats = { frames: 0, entries: 0, bytes: 0 };
    this.viewAt = 0; this.viewX = NaN; this.viewZ = NaN;
  }
  slot() { return this.freeSlots.length ? this.freeSlots.pop() : this.nextSlot++; }
  /** A player stream frame from the server. */
  onFrame(buf) {
    this.stats.frames++; this.stats.bytes += buf.byteLength;
    decodePlayers(buf, (e, t) => {
      this.stats.entries++;
      let r = this.byPid.get(e.pid);
      if (e.flags & PF_OUT) { if (r && !r.gone) r.gone = performance.now() / 1000; return; }
      if (!r) {
        const inf = this.info.get(e.pid) || { name: 'Player', app: null, you: false };
        r = { pid: e.pid, buf: [], slot: this.slot(), gone: 0, dist: 0, lx: e.x, lz: e.z, clip: CLIP.idle, ph: 0, jumpStart: 0, leap: null,
          name: inf.name, you: inf.you, extra: { x: e.x, y: e.y, z: e.z, yaw: e.yaw, clip: CLIP.idle, ph: 0, pclip: CLIP.idle, pph: 0, w: 0, app: 0, prop: 0, flags: 0 } };
        r.extra.app = SLOT0 + r.slot;
        if (inf.app) this.agents.setAppearance(r.extra.app, inf.app);
        this.byPid.set(e.pid, r);
      }
      r.gone = 0;
      r.buf.push({ t, x: e.x, y: e.y, z: e.z, yaw: e.yaw, ctx: e.ctx, clip: e.clip, flags: e.flags });
      if (r.buf.length > 24) r.buf.splice(0, r.buf.length - 24);
      r.flags = e.flags; r.ctx = e.ctx; r.you = (e.flags & PF_YOU) !== 0;
      if (r.you && this.me) Object.assign(this.me, { x: e.x, y: e.y, z: e.z, ctx: e.ctx, yaw: e.yaw });
    });
  }
  onInfo(m) {
    this.info.set(m.pid, { name: m.name, app: m.app, you: !!m.you });
    const r = this.byPid.get(m.pid);
    if (r) { r.name = m.name; r.you = !!m.you; if (m.app) this.agents.setAppearance(r.extra.app, m.app); }
  }
  drop(r) {
    const k = this.agents.extra.indexOf(r.extra);
    if (k >= 0) this.agents.extra.splice(k, 1);
    this.byPid.delete(r.pid);
    this.freeSlots.push(r.slot);
  }
  /** Signed out, or the connection was replaced: forget everyone (the new stream repopulates). */
  reset() { for (const r of [...this.byPid.values()]) this.drop(r); this.me = null; }
  /** Where this page looks: the centre of its area of interest (sent when it moved 8 m, or every 3 s). */
  sendView(now) {
    const cam = this.app.cam, P = this.app.player, x = P && P.active ? P.x : cam.target.x, z = P && P.active ? P.z : cam.target.z;
    if (now - this.viewAt < 400) return;
    if (Math.hypot(x - this.viewX, z - this.viewZ) < 8 && now - this.viewAt < 3000) return;
    if (!this.net.send({ t: 'pview', x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 })) return;
    this.viewAt = now; this.viewX = x; this.viewZ = z;
  }
  /** Each frame: interpolate, animate and hand the visible players to the character renderer. */
  update(dt) {
    const nowMs = performance.now(), now = nowMs / 1000;
    this.sendView(nowMs);
    const t = this.net.realNow() * 1000 - DELAY, extra = this.agents.extra, P = this.app.player, fb = S.focus.b, ff = S.focus.f;
    this.drawn.length = 0;
    for (const r of [...this.byPid.values()]) {
      const X = r.extra;
      let fade = 1;
      if (r.gone) { fade = 1 - (now - r.gone) / FADE; if (fade <= 0) { this.drop(r); continue; } }
      const own = r.you && P && P.active;   // player.js draws it
      // interpolate between the two states around t (or hold the last one briefly)
      const b = r.buf;
      let next = b.length - 1, s = b[next];
      let airborne = s.clip === CLIP.jump;
      if (b.length > 1 && t < s.t) {
        while (next > 0 && b[next - 1].t > t) next--;
        const a = b[Math.max(0, next - 1)], c = b[next];
        const u = c.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (c.t - a.t))) : 1;
        const sameSpace = a.ctx === c.ctx;
        s = sameSpace ? { x: lerp(a.x, c.x, u), y: lerp(a.y, c.y, u), z: lerp(a.z, c.z, u), yaw: a.yaw + angDiff(a.yaw, c.yaw) * u, ctx: c.ctx, clip: c.clip, flags: c.flags } : (u < 0.5 ? a : c);
        // The clip switches to landing before the interpolated feet reach the ground.
        airborne = s.clip === CLIP.jump || (sameSpace && a.clip === CLIP.jump);
      } else if (t - s.t > HOLD) s = { ...s, clip: (s.flags & PF_USING) || CLIP_NAMES[s.clip]?.startsWith('swim') ? s.clip : CLIP.idle };
      const moved = Math.hypot(s.x - r.lx, s.z - r.lz);
      if (moved > 6) r.dist = 0; else r.dist += moved;
      r.lx = s.x; r.lz = s.z;
      // the animation: the sender's clip, the gait phase locked to the distance walked
      let clip = s.clip < CLIP_DUR.length ? s.clip : CLIP.idle;
      const sv = (s.flags & PF_USING) ? servedNow(r.pid) : null;
      if (s.flags & PF_OBSERVING) clip = CLIP.idle;
      else if (!sv && this.says.size) clip = bubbleClip(clip, this.says.get(r.pid), now);
      // The wire keeps run + ordinary position samples. Classify their
      // velocity, not the burst of motion when a delayed packet arrives.
      if (clip === CLIP.run && next > 0 && !(s.flags & (PF_USING | PF_DRIVING)) &&
          remoteSprint(b[next - 1], b[next], r.clip === CLIP.sprint)) clip = CLIP.sprint;
      const st = CLIP_STRIDE[clip];
      let ph = st > 0 ? r.dist / st : now / Math.max(0.3, CLIP_DUR[clip] || 1);
      if (onFoot(clip)) ph = moved > 6 ? 0 : stepPhase(X, clip, moved);
      const name = CLIP_NAMES[clip];
      // A stationary tread, dive or hover has no horizontal distance clock.
      if (name?.startsWith('swim')) {
        const fast = name === 'swim_sprint' || name === 'swim_kick';
        ph = (r.swimPhase ?? 0) + dt * cycleRate(name, fast ? 2.45 : 1.52);
        r.swimPhase = ph % 1;
      }
      ph -= Math.floor(ph);
      // Replay the grab from the interpolated stream. Keep the normal wire
      // position as the fallback when a viewer arrives partway through it.
      if (clip !== CLIP.pull_up || moved > 6) {
        if (r.pull && moved <= 6 && X.swimTilt?.dock && X.swimTilt.u > .9) {
          blendMotion(X,CLIP.idle,(now/CLIP_DUR[CLIP.idle])%1,now,0,true);
        }
        r.pull = null;
      } else if (!own && !r.gone && r.clip !== clip && s.ctx === -1) {
        const plan = P?.pullPlan?.(s,this.agents.chars.bodyScale(X.app));
        if (plan) r.pull = {plan, start:t};
      }
      // Legacy jump packets have no lead-foot bit. Classify actual
      // horizontal travel, not a stalled position or a teleport.
      if (clip === CLIP.jump) {
        if (r.clip !== clip || moved > 6) { r.jumpStart = now; r.leap = null; }
        if (!r.leap && moved < 6 && (onFoot(r.clip) || moved > dt * .35)) r.leap = leadFoot(X);
        const elapsed = now - r.jumpStart;
        ph = r.leap ? leapPhase(elapsed) : remoteJump(elapsed).ph;
      }
      r.clip = clip; r.ph = ph;
      blendMotion(X, clip === CLIP.jump && r.leap ? r.leap : clip, ph, now, moved, moved > 6);
      X.x = s.x; X.y = s.y - poseLift(X) - (1 - fade) * 0.9; X.z = s.z;   // fading out: it sinks away
      X.yaw = Number.isFinite(X.yaw) ? X.yaw + angDiff(X.yaw, s.yaw) * Math.min(1, dt * 14) : s.yaw;
      X.prop = 0;
      X.flags = s.ctx >= 0 && !onRoof(s.ctx) ? 4 : 0;
      // (their meal at their seat: the plate in front of them — its course now —, eaten as their own page shows it)
      X.food = sv ? sv.item : 0; X.food2 = sv ? sv.side : 0;
      X.raw = sv && isEating(clip) ? CLIP.sit_eat : clip; X.item = sv && isEating(clip) ? sv.item : 0;
      // Preserve the actual use signal before any local speech/meal animation replaces the clip.
      r.useClip = !r.gone && (s.flags & PF_USING) && !(s.flags & (PF_OBSERVING | PF_DRIVING)) ? s.clip : -1;
      r.observing = (s.flags & PF_OBSERVING) !== 0; r.ctx = s.ctx; r.fade = fade;
      // who is visible: outside always; inside only on the floor this page looks at. Driving: drawn at the wheel of their
      // car instead (render/car-occupants.js, by this same state), their tag over them there
      r.driving = !own && (s.flags & PF_DRIVING) !== 0;
      const vis = !own && !(s.flags & PF_DRIVING) && (s.ctx < 0 || (onRoof(s.ctx) && (s.ctx >> 6) !== fb) || (fb === s.ctx >> 6 && ff === (s.ctx & 63)));
      const seat = r.driving ? this.app.carOccupants?.placed.get('p' + r.pid) : null;
      if (seat) { X.x = seat.x; X.y = seat.y; X.z = seat.z; }
      // (aboard a boat — at its helm, or one of its crew —: where they stand on its deck as this page draws the boat now, so
      //  they ride it rather than trail it: player/boating.js aboardAt)
      const deck = !own && !r.driving ? this.app.boating?.aboardAt?.(r.pid) : null;
      X.shadowY = undefined;
      if (vis && !deck && !r.gone) {
        if (airborne) X.shadowY = P?.shadowSurface?.(s);
        else if (X.pclip === CLIP.jump && X.w > 0) X.shadowY = s.y;
      }
      X.swimTilt = undefined;
      if(!deck && name?.startsWith('swim')){
        const last=r.swimAt;
        const k=last&&dt>.001&&Math.hypot(X.x-last.x,X.y-last.y,X.z-last.z)<2?1/dt:0;
        const vx=k?(X.x-last.x)*k:0,vy=k?(X.y-last.y)*k:0,vz=k?(X.z-last.z)*k:0;
        const pitch=Math.atan2(-vy,Math.max(.55,Math.hypot(vx,vz)));
        r.swimPitch=(r.swimPitch??0)+(pitch-(r.swimPitch??0))*(1-Math.exp(-dt*6));
        r.swimAt={x:X.x,y:X.y,z:X.z};r.yaw=X.yaw;
        X.swimTilt=finDrive(r,dt,vx,vy,vz,r.swimPitch);
      }else r.swimAt=r.fins=null;
      if (deck) {
        const boat = this.app.boating.poseOf?.(deck.boat);
        if (boat && r.swimmer && nowMs - r.swimmer.at < 850 && Math.hypot(deck.x-r.swimmer.x, deck.z-r.swimmer.z) < 8) {
          r.boarding = { boat: deck.boat, at: nowMs, plan: planClimb(r.swimmer,boat,deck,this.agents.chars.bodyScale(X.app)) };
        }
        r.swimmer = null;
        const b = r.boarding;
        if (boat && b?.boat === deck.boat && nowMs-b.at < b.plan.time) {
          const q = climbFrame(b.plan,boat,deck,nowMs-b.at);
          Object.assign(X,{x:q.x,y:q.y,z:q.z,yaw:q.yaw,clip:CLIP.jump,ph:q.u,pclip:CLIP.idle,
            pph:0,w:ramp(q.u,.94,1),swimTilt:q.climb});
        } else {
          r.boarding = null;
          X.x = deck.x; X.y = deck.y - (1 - fade) * 0.9; X.z = deck.z; X.yaw = deck.yaw;
        }
      } else {
        r.boarding = null;
        if (vis && name?.startsWith('swim')) r.swimmer = {at:nowMs,x:X.x,y:X.y,z:X.z,yaw:X.yaw};
      }
      if (vis && !deck && !r.gone && !r.observing && s.ctx === -1 && r.useClip < 0) {
        this.agents.swimmers?.remote(r, X, name?.startsWith('swim'), clip === CLIP.swim || clip === CLIP.swim_sprint,
          ['swim_under','swim_kick','swim_hover','swim_glide','swim_dive','swim_rise'].includes(name));
      }
      if (vis && !deck && !r.gone && r.pull) {
        const {plan,start} = r.pull, q = pullFrame(plan,(t-start)*.001);
        // Don't carry a stale packet through a teleport or other correction.
        if (Math.hypot(s.x-q.x,s.z-q.z) > .85 || Math.abs(s.y-q.y) > .95) r.pull=null;
        else Object.assign(X,{x:q.x,y:q.y,z:q.z,yaw:q.yaw,clip:CLIP.jump,ph:q.u,pclip:CLIP.idle,
          pph:(now/CLIP_DUR[CLIP.idle])%1,w:q.idle,swimTilt:q.climb,shadowY:q.u<.77?null:plan.edge.ty,stamp:undefined});
      }
      const k = extra.indexOf(X);
      if (vis && k < 0) extra.push(X);
      else if (!vis && k >= 0) extra.splice(k, 1);
      if (vis || seat) this.drawn.push(r);
    }
    for (const [pid, s] of this.says) if (now > s.until) this.says.delete(pid);
  }
  say(pid, text) { this.says.set(pid, { text, until: performance.now() / 1000 + Math.min(12, 4 + text.length / 18) }); }
  list() {
    return [...this.byPid.values()].map(r => ({ pid: r.pid, name: r.name, you: r.you, observing: !!r.observing, ctx: r.ctx, x: r.extra.x, z: r.extra.z, drawn: this.drawn.includes(r) }));
  }
}

export function init(app) {
  if (!app.net || !app.agents) return;
  const R = app.remote = new Remote(app);
  bus.on('players:frame', buf => R.onFrame(buf));
  bus.on('msg:pinfo', m => R.onInfo(m));
  bus.on('msg:pmeal', m => onMeal(m));   // (a player's meal at their seat: ./meals.js)
  const onYou = m => {
    R.me = { pid: m.pid, x: m.x, y: m.y, z: m.z, ctx: m.ctx, yaw: m.yaw, look: m.look, cam: m.cam, fresh: !!m.fresh };
    bus.emit('player:you', R.me);
  };
  bus.on('msg:you', onYou);
  if (app.net.playerYou) onYou(app.net.playerYou);
  bus.on('msg:chat', m => { if (m.agent !== undefined || typeof m.text !== 'string') return; R.say(m.pid, m.text); bus.emit('player:chat', m); });   // (agent chat — a run's frames, a progress card — names its agent: not a player speaking)
  bus.on('net', up => { if (!up) { R.reset(); meals.clear(); } });
  bus.on('frame', dt => R.update(dt));
}
