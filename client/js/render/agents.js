// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { RUN_SPEED } from '/shared/playernav.js';
import { SPRINT_SPEED } from '/shared/vitals.js';
import { onRoof } from '/shared/constants.js';
// Agents: evaluates every server motion plan each frame (piecewise-linear segments in absolute sim time), decides who
// is visible (outdoors, parks, the focused floor), animates them (gait phase locked to distance travelled, clip
// cross-fades, yaw smoothing, error smoothing when a plan is replaced) and draws them through the instanced character
// renderer (distance LOD + frustum culling). Also: screen-space picking and a selection ring.
import * as THREE from 'three';
import { S } from '../core/state.js';
import { InteractionPoses } from './interaction-pose.js';
import { Characters } from './characters.js';
import { bubbleClip } from './charClips.js';
import { FACE_SHIFT, FaceDirector } from './face-director.js';
import { blendMotion, stepPhase } from './motion-blend.js';
import { CLIP, CLIP_NAMES, CLIP_DUR, CLIP_STRIDE, onFoot } from './anim.js';
import { holdClip, eatClip } from './char-props.js';
import { FoodTable, sideDrink } from './food-table.js';
import { ContactShadows } from './contact-shadows.js';
import { LIGHT } from './light.js';
import { arrToApp } from '/shared/appearance.js';
import { USE_ID } from '/shared/catalog.js';
import { evalDecoded as evalPlan } from '/shared/proto.js';

export const F_HIDDEN = 1, F_FACE = 2, F_TRAVEL = 4, F_SNAP = 8;
export const PLAYER_APP = 12000;
/** The looks of figures an event puts in the world (a Debate Hall's own moderator at its dais: render/debate-room.js) —
 *  after the players' (player/remote.js counts up from PLAYER_APP + 1). */
export const EVENT_APP = PLAYER_APP + 4000;
const LOOK_AT_PHONE = new Set([USE_ID.task_phone]);   // (working on a task by phone: always looking at it, never a call)
const GAIT_V = new Float32Array(CLIP_NAMES.length);
GAIT_V[CLIP.walk] = GAIT_V[CLIP.walk_hold] = GAIT_V[CLIP.walk_phone] = 1.35; GAIT_V[CLIP.run] = 3.4; GAIT_V[CLIP.jog] = 2.6; GAIT_V[CLIP.sprint] = SPRINT_SPEED;
const FADE = 0.28, TAU = Math.PI * 2;
// A bartender makes a drink when someone orders (2026-10-24, the product owner: "bar tenders should be mixing drinks only
// when ordered"): someone sitting down at a bar (a stool: sit_high) orders; the nearest bartender within ORDER_R on that
// floor shakes and pours it (act_shake, MAKE cycles of it), one order after another; waiting, they stand at the counter
// (bar_idle: hands on it, wiping it now and then).
const ORDER_R = 3.2, MAKE = 2, ORDER_SEEN = 25;
const _v = new THREE.Vector3(), _e = { k: 0, u: 0, x: 0, y: 0, z: 0 };

/** Position of plan p at sim time t: the shared evaluator (shared/proto.js evalDecoded), unit-tested against the server. */
export { evalPlan };

export class Agents {
  constructor(net, stage) {
    this.net = net; this.stage = stage;
    this.faces = new FaceDirector();
    this.orders = []; this.bartenders = []; this.serve = new Map();   // (drinks ordered at bars: made by the nearest bartender)
    this.forced = new Map();   // (lab checks only: pose(i, …) puts someone somewhere doing something, at a moment of it)
    // Phones (2026-10-04, the phone slowed right down after loading): characters' colour maps at most 1024 square (a
    // person fills a few hundred pixels of a phone's screen at most), normal maps half that, two downloading at a time
    // (each is a worker decoding and a GPU upload) — 2048 maps were a quarter of a gigabyte of the phone's memory per 10.
    const phone = matchMedia('(pointer: coarse)').matches, mapSize = phone ? Math.min(1024, stage.q.charMap) : stage.q.charMap;
    this.chars = new Characters({ capacity: 4096, shadows: stage.q.shadows, renderer: stage.renderer, mapSize, normalSize: phone ? mapSize / 2 : mapSize, warmAll: false, concurrency: phone ? 2 : 4 });
    this.frame = 0; this.n = 0;
    this.stagger = stage.q.name === 'high' ? 3 : 7;   // re-evaluate not-drawn residents every 4th (High) / 8th frame
    this.ensure(4096);
    this.frustum = new THREE.Frustum(); this.pv = new THREE.Matrix4();
    this.stats = { out: 0, inside: 0, moving: 0, under: 0, drawn: 0 };
    this.extra = [];
    this.chars.gestures = new InteractionPoses();
    this.motion = []; // allocated once per drawn agent, not per frame
    this.panelReach = new Map(); // visual-only front-panel stance (furniture-motion.js)
    this.operators = [];   // stationary people on visible levels, even just behind the close-up camera
    this.parkB = new Uint8Array(0);
    this.nDrawn = 0;
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf0f0f0, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 40).rotateX(-Math.PI / 2), ringMat);
    this.ring.visible = false; this.ring.renderOrder = 2; this.ring.frustumCulled = false;
    this.group = new THREE.Group();
    this.group.add(this.chars.group, this.ring);
    this.food = new FoodTable(this.group);   // what people eat and drink, on their tables (render/food-table.js)
    this.blobs = new ContactShadows(this.group);   // the soft shade under people indoors and at night (render/contact-shadows.js)
  }
  /** Feet on a drawn road's surface (shared/island-roads.js top: lanes, gutters, curbs and sidewalks as drawn). A walk's
   *  points carry heights a dozen metres apart, so between them a walker would slope through a curb, and a crossing's
   *  step down came short of the curb (the product owner 2026-10-21: walkers through the sidewalk's front edge on the
   *  drawn 4-lane avenues). Within half a metre of the walk's own height only (a bridge's deck over a walker beneath
   *  it, a dock, a door's steps keep theirs); looked up again once the walker has moved 5 cm. */
  feet(i, x, y, z) {
    let t = this.fy[i];
    if (!(Math.abs(x - this.fx[i]) < 0.05 && Math.abs(z - this.fz[i]) < 0.05)) {
      const s = this.surfaceAt(x, z);
      t = s === null || s === undefined ? NaN : s;
      this.fx[i] = x; this.fz[i] = z; this.fy[i] = t;
    }
    return t === t && Math.abs(t - y) < 0.5 ? t : y;
  }
  ensure(n) {
    if (n <= this.n) return;
    const m = Math.max(n, this.n * 2 || 1024), old = this.n;
    const grow = (a, T) => { const b = new T(m); if (a) b.set(a.subarray(0, old)); return b; };
    this.k = grow(this.k, Int32Array); this.ver = grow(this.ver, Uint32Array); this.seen = grow(this.seen, Uint8Array);
    this.yaw = grow(this.yaw, Float32Array);
    this.ox = grow(this.ox, Float32Array); this.oy = grow(this.oy, Float32Array); this.oz = grow(this.oz, Float32Array);
    this.rx = grow(this.rx, Float32Array); this.ry = grow(this.ry, Float32Array); this.rz = grow(this.rz, Float32Array);
    this.ctx = grow(this.ctx, Int32Array); this.vis = grow(this.vis, Uint8Array); this.use = grow(this.use, Uint8Array);
    this.fl = grow(this.fl, Uint8Array); this.mov = grow(this.mov, Uint8Array);
    this.fx = grow(this.fx, Float32Array); this.fz = grow(this.fz, Float32Array); this.fy = grow(this.fy, Float32Array);
    this.clip = grow(this.clip, Int16Array);
    this.lph = grow(this.lph, Float32Array);
    this.last = grow(this.last, Int32Array); this.carF = grow(this.carF, Int32Array);
    for (let i = old; i < m; i++) { this.fx[i] = NaN; this.clip[i] = -1; this.ctx[i] = -2; this.last[i] = -9; this.carF[i] = -9; }
    this.drawn = new Int32Array(m);
    this.n = m;
  }
  refreshWorld(world) {
    const B = world.buildings;
    this.parkB = new Uint8Array(B.length);
    B.forEach((b, i) => { if (b && !b.gone && b.type === 'park') this.parkB[i] = 1; });
  }
  // (a resident not shown as an agent, and not a player: one the crowd may draw — render/characters.js CROWD)
  // (a player — the page's own at PLAYER_APP, the others after it: player/remote.js — its own model before anyone else's)
  setAppearance(i, arr) { if (i < PLAYER_APP) this.ensure(i + 1); this.chars.setAppearance(i, Array.isArray(arr) ? arrToApp(arr) : arr, i < PLAYER_APP && !S.people?.[i]?.v, i === PLAYER_APP ? 2 : i > PLAYER_APP ? 1 : 0); }
  /** Lab checks: person i drawn at (x, y, z) on floor ctx, facing yaw, playing clip (anim.js CLIP) at phase ph (0..1;
   *  null: as time goes), whatever their plan says; pose(i, null) lets them go. */
  pose(i, o) { if (o) this.forced.set(i, o); else this.forced.delete(i); }
  /** The drinks ordered this frame, each to the nearest bartender on its floor (made next frame on: making). */
  assignOrders() {
    const o = this.orders, b = this.bartenders;
    this.serve.clear();
    for (let n = 0; n < o.length; n += 4) {
      let best = -1, bd = ORDER_R;
      for (let m = 0; m < b.length; m += 4) if (b[m + 3] === o[n + 2]) { const d = Math.hypot(b[m + 1] - o[n], b[m + 2] - o[n + 1]); if (d < bd) { bd = d; best = b[m]; } }
      if (best >= 0) { let l = this.serve.get(best); if (!l) this.serve.set(best, l = []); l.push(o[n + 3]); }
    }
    for (const l of this.serve.values()) l.sort((x, y) => x - y);
    this.barStats = { orders: o.length / 4, bartenders: b.length / 4, serving: this.serve.size };   // (lab checks)
    o.length = 0; b.length = 0;
  }
  /** Where bartender i is in making a drink at time t (its clip's phase), or -1: no order being made. */
  making(i, t) {
    const l = this.serve.get(i); if (!l) return -1;
    const d = Math.max(0.3, CLIP_DUR[CLIP.bartend]);
    let free = -Infinity;
    for (const t0 of l) {
      const s = Math.max(t0 + 0.6, free), e = s + MAKE * d;
      if (t >= s && t < e) return ((t - s) / d) % 1;
      free = e;
    }
    return -1;
  }
  onNewPlan(i, p, t) {
    this.ver[i] = this.net.planVer[i];
    evalPlan(p, t, _e);
    this.k[i] = _e.k;
    if (!this.seen[i]) { this.seen[i] = 1; this.ox[i] = this.oy[i] = this.oz[i] = 0; return; }
    // (just out of a car, drawn in its seat until now — render/car-occupants.js: beside it at once, not gliding out through the door)
    if (this.carF[i] >= this.frame - 2) { this.ox[i] = this.oy[i] = this.oz[i] = 0; this.last[i] = -9; return; }
    const dx = this.rx[i] - _e.x, dy = this.ry[i] - _e.y, dz = this.rz[i] - _e.z;
    if (dx * dx + dz * dz < 12 && Math.abs(dy) < 0.6 && p.ctx[_e.k] === this.ctx[i]) { this.ox[i] = dx; this.oy[i] = dy; this.oz[i] = dz; }
    else { this.ox[i] = this.oy[i] = this.oz[i] = 0; this.last[i] = -9; }
  }
  update(dt, now) {
    this.operators.length = 0;
    const net = this.net, plans = net.plans, pver = net.planVer;
    const chars = this.chars;
    chars.gestures?.begin();
    chars.begin(); this.food.begin(); this.blobs.begin();
    if (!net.clock) { chars.end(); this.food.end(); this.blobs.end(0, 0); return; }
    // the shade under people (render/light.js LIGHT): always on the floor looked into, out of doors after dark (or with no
    // sun shadows at all)
    const night = this.stage.state.night, blobOut = !LIGHT.on ? 0 : Math.min(0.5, (this.stage.q.shadows ? 0 : 0.3) + 0.42 * night), blobIn = LIGHT.on ? 0.42 : 0;
    const t = net.simNow(), N = Math.min(plans.length, pver.length);
    this.ensure(N);
    const cam = this.stage.camera, cp = cam.position, q = this.stage.q;
    this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.pv);
    const PL = this.frustum.planes;
    const fb = S.focus.b, ff = S.focus.f, parkB = this.parkB, sel = S.sel, hov = S.hover;
    // each level by how tall a person stands on the screen (scene.js QUALITY px0/px1/px2): pixels × distance = k for a
    // person 1.75 m tall, from the camera's field of view and the height drawn (its pixel ratio; not the automatic
    // resolution's moment-to-moment scale) — so each level's distance, this frame
    const k = 1.75 * window.innerHeight * q.pr / (2 * Math.tan(cam.fov * Math.PI / 360)), at = px => (px > 0 ? k / px : 0);
    const L0 = at(q.px0) ** 2, L1 = at(q.px1) ** 2, L2 = at(q.px2) ** 2, L0own = at(q.px0Own ?? q.px0) ** 2;   // (L0own: a model of their own — scene.js px0Own)
    // the crowd's close-up level for the residents largest on the screen (Settings → Display → Character detail: by the
    // graphics quality — High and Medium, none on Low — always, or never)
    if (!(this.frame & 63) || this.closePx == null) { const v = localStorage.getItem('mvw.charDetail') || 'auto'; this.closePx = v === 'standard' ? 0 : v === 'close' ? q.pxCloseAsked : q.pxClose; }
    this.closeM = at(this.closePx);
    const LC = this.closeM * this.closeM;
    // The player's own body, visitors and vehicle occupants use the same
    // close-up threshold as residents, even outside the main plan loop.
    chars.closeCamera = LC > 0 ? cp : null;
    chars.closeRange2 = LC;
    const ky = 1 - Math.exp(-dt * 12), ko = Math.exp(-dt * 4.5);
    const frame = ++this.frame;
    this.faces.begin(now, t, chars.faceUniforms().uExpression.value, S.world);
    // the people in cars, in their seats (render/car-occupants.js): after the cars' poses for this frame are known
    if (this.carSeats) { try { this.carSeats.draw(this, { t: S.simT ?? t, frame, cp, PL, L0, L1, L2, now }); } catch (e) { if (!this.seatErr) { this.seatErr = 1; console.error('[mvw] car occupants', e); } } }
    let out = 0, inside = 0, moving = 0, under = 0, nd = 0;
    for (let i = 0; i < N; i++) {
      if(this.diveTeam?.buddies.has(i) && this.diveTeam.renderAgent(this,i,frame,dt,cp))continue;
      const p = plans[i];
      if (!p || !p.n) { this.vis[i] = 0; continue; }
      // Most residents are indoors or off screen. One not drawn last frame is re-evaluated every 4th/8th frame (staggered),
      // keeping its last position and counts meanwhile; anyone drawn, selected, hovered or with a new plan every frame.
      if (this.last[i] !== frame - 1 && pver[i] === this.ver[i] && i !== sel && i !== hov && ((i + frame) & this.stagger)) {
        const c0 = this.ctx[i];
        if (c0 === -1 || onRoof(c0)) out++; else if (c0 < -1) under++; else inside++;
        if (this.mov[i]) moving++;
        // Retain a stationary operator on staggered offscreen frames too. The
        // machine can still be in the shot when its user is just outside it.
        else if (c0 >= 0 && this.vis[i] && !onRoof(c0) && !this.forced.has(i) && p.anim[this.k[i]] !== CLIP.idle) this.operators.push(i);
        continue;
      }
      if (pver[i] !== this.ver[i]) this.onNewPlan(i, p, t);
      const n = p.n, T = p.t0, rel = t - p.base;
      let k = this.k[i], x, y, z, u;
      if (rel <= 0) { k = 0; u = 0; x = p.sx; y = p.sy; z = p.sz; }
      else if (rel >= T[n]) { k = n - 1; u = 1; x = p.x[k]; y = p.y[k]; z = p.z[k]; }
      else {
        if (k >= n || T[k] > rel) {
          let lo = 0, hi = n - 1;
          while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (T[mid] <= rel) lo = mid; else hi = mid - 1; }
          k = lo;
        } else while (T[k + 1] <= rel) k++;
        const dur = T[k + 1] - T[k];
        u = dur > 1e-6 ? (rel - T[k]) / dur : 1;
        const ax = k ? p.x[k - 1] : p.sx, ay = k ? p.y[k - 1] : p.sy, az = k ? p.z[k - 1] : p.sz;
        x = ax + (p.x[k] - ax) * u; y = ay + (p.y[k] - ay) * u; z = az + (p.z[k] - az) * u;
      }
      this.k[i] = k;
      const F = this.forced.size ? this.forced.get(i) : null;
      let fl = p.flags[k], c = p.ctx[k];
      if (F) { x = F.x; y = F.y; z = F.z; c = F.ctx; fl &= ~F_HIDDEN; }
      let ox = this.ox[i], oy = this.oy[i], oz = this.oz[i];
      if (ox !== 0 || oy !== 0 || oz !== 0) {
        ox *= ko; oy *= ko; oz *= ko;
        if (Math.abs(ox) + Math.abs(oy) + Math.abs(oz) < 1e-3) ox = oy = oz = 0;
        this.ox[i] = ox; this.oy[i] = oy; this.oz[i] = oz;
        x += ox; y += oy; z += oz;
      }
      if (this.carSeats?.replacing.has(i)) { this.fl[i] = fl; this.vis[i] = 0; under++; continue; }
      const lastX = this.rx[i], lastZ = this.rz[i];
      this.rx[i] = x; this.ry[i] = y; this.rz[i] = z;
      this.ctx[i] = c; this.use[i] = p.use[k]; this.fl[i] = fl;
      const segLen = p.d0[k + 1] - p.d0[k];
      const mv = segLen > 0.02 && u > 0 && u < 1 && !(fl & F_HIDDEN);
      this.mov[i] = mv ? 1 : 0;
      if (mv) moving++;
      let vis = 0, indoor = 0;
      if (c === -1 || (onRoof(c) && (c >> 6) !== fb)) { out++; if (!(fl & F_HIDDEN)) vis = 1; }
      else if (c < -1) under++;
      else {
        inside++;
        if (!(fl & F_HIDDEN)) {
          const b = c >> 6;
          if (b === fb) { if ((c & 63) === ff) { vis = 1; indoor = 1; } }
          else if (parkB[b]) vis = 1;
        }
      }
      this.vis[i] = vis;
      if (!vis) continue;
      if (c >= 0 && !mv && !F && !onRoof(c) && p.anim[k] !== CLIP.idle) this.operators.push(i);
      if (c === -1 && this.surfaceAt) { y = this.feet(i, x, y, z); this.ry[i] = y; }
      const contact = c === -1 && this.swimmers?.agent(i, x, y, z, F ? F.yaw : p.yaw[k], mv || F?.clip === CLIP.swim);
      if (contact) {
        this.rx[i] = x = contact.x; this.ry[i] = y = contact.y; this.rz[i] = z = contact.z;
      }
      const cy = y + 0.9;
      let inF = true;
      for (let pl = 0; pl < 6; pl++) { const P = PL[pl], nn = P.normal; if (nn.x * x + nn.y * cy + nn.z * z + P.constant < -1.3) { inF = false; break; } }
      // The listener can see a face even when the camera cannot. Keep
      // off-camera speakers light: no geometry, clip blending or GPU row.
      if (!inF) {
        if (Math.abs(x - cp.x) < 21 && Math.abs(z - cp.z) < 21 && Math.abs(cy - cp.y) < 21) {
          this.faces.track(i, !!S.people?.[i]?.v, x, y, z, F ? F.yaw : p.yaw[k], c,
            CLIP_NAMES[F ? F.clip : p.anim[k]], S.says?.get(i), S.expressions?.get(i), true);
        }
        continue;
      }
      const dx = x - cp.x, dy = cy - cp.y, dz = z - cp.z, d2 = dx * dx + dy * dy + dz * dz;
      const lod = d2 < (chars.crowdOf[i] === undefined ? L0own : L0) ? 0 : d2 < L1 ? 1 : d2 < L2 ? 2 : -1;
      if (lod < 0) continue;
      // yaw
      const target = F ? F.yaw : p.yaw[k];
      let yw;
      if(contact?.swim)yw=contact.yaw;
      else if (this.last[i] !== frame - 1) yw = target;
      else { yw = this.yaw[i]; let d = target - yw; d -= Math.round(d / TAU) * TAU; yw += d * ky; }
      const wasDrawn = this.last[i] === frame - 1;
      this.yaw[i] = yw; this.last[i] = frame;
      // clip
      let a = F ? F.clip : p.anim[k], phAt = F && F.ph != null ? F.ph : -1;
      const prop = F ? 0 : p.prop[k];
      // at a bar: a bartender makes the drinks ordered there, else waits; someone just sat down on a stool has ordered
      if (indoor && a === CLIP.bartend) { this.bartenders.push(i, x, z, c); phAt = this.making(i, t); if (phAt < 0) a = CLIP.bar_idle; }
      else if (indoor && a === CLIP.sit_high && !mv && t - (p.base + T[k]) < ORDER_SEEN) this.orders.push(x, z, c, p.base + T[k]);
      // what they ordered or made (shared/food.js): a visible segment's last byte (shared/proto.js)
      const item = F || fl & F_HIDDEN ? 0 : p.veh[k];
      if (a === CLIP.use && p.use[k] === USE_ID.work) a = CLIP.stand_work;   // standing desk: type while standing
      else if (a === CLIP.use && p.use[k] === USE_ID.prep) a = CLIP.prep;   // making something cold on a counter's board: chopping
      else a = eatClip(holdClip(a, prop, p.use[k], i, LOOK_AT_PHONE), item);   // holding something: walk or stand holding it, look at a phone, sip, read; a dish at a table: eaten its way
      if (!F && !prop && !item && S.says?.size) a = bubbleClip(a, S.says.get(i), t);
      if (a === CLIP.sit && S.radioTalk?.size && S.radioTalk.has(i)) a = CLIP.sit_talk;   // a radio host at the studio desk, their line on air (audio/radio.js)
      else if (a === CLIP.dj && S.radioTalk?.size && S.radioTalk.has(i)) a = CLIP.talk;   // the studio's DJ at the decks, their line on air (2026-10-28)
      let ph;
      if (contact?.swim) a = !contact.bracing && (mv || F?.clip === CLIP.swim) ? CLIP.swim : CLIP.swim_idle;
      // Match the server's sprint segment (server/companions/vitals.js).
      // Never infer a sprint from the camera rate, a warp or a hit reaction.
      if (!F && a === CLIP.run && !(fl & F_SNAP) && segLen > .02 &&
          T[k + 1] > T[k] && segLen > (RUN_SPEED + .01) * (T[k + 1] - T[k])) a = CLIP.sprint;
      const stride = CLIP_STRIDE[a];
      const motion = this.motion[i] ??= {};
      const inStride = !F && wasDrawn && !(fl & F_SNAP) && segLen > .02;
      const travel = inStride && (onFoot(a) || onFoot(motion.clip)) ? Math.hypot(x - lastX, z - lastZ) : 0;
      if (inStride && onFoot(a) && (onFoot(motion.clip) || (motion.w && onFoot(motion.pclip))))
        ph = stepPhase(motion, a, travel);
      else if (stride > 0) ph = (segLen > 0.02 && u < 1 ? (p.d0[k] + segLen * u) / stride : t * GAIT_V[a] / stride) + (i * 0.618034) % 1;
      else ph = phAt >= 0 ? phAt : t / Math.max(0.3, CLIP_DUR[a]) + (i * 0.381966) % 1;
      ph -= Math.floor(ph);
      blendMotion(motion, a, ph, now, travel, !wasDrawn || !!(fl & F_SNAP), FADE);
      this.clip[i] = a = motion.clip;
      this.lph[i] = ph = motion.ph;
      let w = motion.w;
      // A contact step is a render offset only. Keep rx/rz, plan, clip
      // history, player input and seat anchors at their canonical positions.
      const step = c === -1 && this.hitSteps?.size && this.hitSteps.get(i);
      let blend = w > 0 ? motion.pclip : a, blendPhase = motion.pph;
      if (step) {
        x += step.x; z += step.z;
        yw += Math.atan2(Math.sin(step.face - yw), Math.cos(step.face - yw)) * step.weight;
        blend = a; blendPhase = ph; a = CLIP.run; ph = step.phase; w = 1 - step.weight;
      }
      // (someone between the camera and a screen the person is using — ui/pc-onscreen.js: the body isn't drawn meanwhile,
      // what is on the table in front of it is)
      const reach = !F && !mv && a === CLIP.use && !chars.gestures?.targets.has(i) && this.panelReach.get(i);
      if (reach) { x += reach.dx * reach.w; z += reach.dz * reach.w; yw -= reach.turn * reach.w; }
      const ghost = this.hideFn ? this.hideFn(i, x, y, z) : false;
      const row = !ghost && lod < 2 && d2 < 16 * 16
        ? this.faces.track(i, !!S.people?.[i]?.v, x, y, z, yw, c, CLIP_NAMES[a], S.says?.get(i), S.expressions?.get(i)) : 0;
      chars.close = d2 < LC;
      const stationTools = chars.push(lod, x, y, z, yw, a, ph, blend, blendPhase, w, i, prop, (i === sel ? 2 : i === hov ? 1 : 0) | (indoor ? 4 : 0) | (row << FACE_SHIFT), item, ghost, 0, contact?.swim ? contact.fins : undefined);
      chars.close = false;
      if (lod < 2 && !ghost && (indoor ? blobIn : blobOut)) this.blobs.add(x, y, z, indoor);
      if (!stationTools && item && lod < 2) {
        // (typing at a table, the drink by the laptop stands on the same top as the laptop: a bar's counter is higher)
        const fy = p.anim[k] === CLIP.sit_type ? y + chars.deskLift(chars.kindOf[i] ?? 0, i, x, y, z, p.yaw[k]) : y;
        this.food.place(x, fy, z, p.yaw[k], p.anim[k], a, item, sideDrink(p, k), p.use[k] === USE_ID.cook ? 'cook' : p.use[k] === USE_ID.prep ? 'prep' : '');
      }
      this.drawn[nd++] = i;
    }
    this.assignOrders();
    for (let e of this.extra) {
      if (this.carSeats?.replacing.has(e.app)) continue;
      const step = this.hitSteps?.size && this.hitSteps.get(e.app);
      if (step && !(e.flags & 4)) e = { ...e, x: e.x + step.x, z: e.z + step.z,
        yaw: e.yaw + Math.atan2(Math.sin(step.face - e.yaw), Math.cos(step.face - e.yaw)) * step.weight,
        clip: CLIP.run, ph: step.phase, pclip: e.clip, pph: e.ph, w: 1 - step.weight };
      const reach = e.clip === CLIP.use && !chars.gestures?.targets.has(e.app) && this.panelReach.get(e.app);
      if (reach) e = { ...e, x: e.x + reach.dx * reach.w, z: e.z + reach.dz * reach.w, yaw: e.yaw - reach.turn * reach.w };
      const dx = e.x - cp.x, dy = e.y + 0.9 - cp.y, dz = e.z - cp.z, d2 = dx * dx + dy * dy + dz * dz;
      const lod = d2 < L0own ? 0 : d2 < L1 ? 1 : 2;   // (a player: a model of their own)
      const stationTools = chars.push(lod, e.x, e.y, e.z, e.yaw, e.clip, e.ph, e.pclip ?? e.clip, e.pph ?? 0, e.w ?? 0, e.app, e.prop || 0, e.flags || 0, e.item || 0, false, 0, e.swimTilt, e.diveKit);
      if (lod < 2 && e.shadowY !== null && ((e.flags & 4) ? blobIn : blobOut)) this.blobs.add(e.x, e.shadowY ?? e.y, e.z, !!(e.flags & 4));
      // (a player's meal at their seat — player/meals.js: the plate in front of them, as a resident's)
      if (!stationTools && e.food && lod < 2) this.food.place(e.x, e.y, e.z, e.yaw, e.raw ?? e.clip, e.clip, e.food, e.food2 || 0);
    }
    if (this.seated) { try { this.seated.draw(this, { t: S.simT ?? t, frame, cp, PL, L0, L1, L2, now }); } catch (e) { if (!this.seatErr) { this.seatErr = 1; console.error('[mvw] car occupants', e); } } }
    this.faces.end();
    chars.end(); this.food.end(); this.blobs.end(blobIn, blobOut);
    this.nDrawn = nd;
    Object.assign(this.stats, { out, inside, moving, under, drawn: nd, t });
    // selection ring
    if (sel >= 0 && sel < N && this.vis[sel]) {
      const d = Math.hypot(this.rx[sel] - cp.x, this.ry[sel] - cp.y, this.rz[sel] - cp.z);
      this.ring.position.set(this.rx[sel], this.ry[sel] + 0.035, this.rz[sel]);
      this.ring.scale.setScalar(Math.max(1, d / 45));
      this.ring.material.opacity = 0.65 + 0.3 * Math.sin(now * 5);
      this.ring.visible = true;
    } else this.ring.visible = false;
  }
  pos(i) { return i >= 0 && i < this.n ? { x: this.rx[i], y: this.ry[i], z: this.rz[i] } : null; }
  /** Metres from the camera to agent i (its chest). */
  camDist(i) { return _v.set(this.rx[i], this.ry[i] + 0.9, this.rz[i]).distanceTo(this.stage.camera.position); }
  /** Nearest drawn agent to the cursor (client px), or -1. */
  pick(cx, cy) {
    const cam = this.stage.camera, r = this.stage.renderer.domElement.getBoundingClientRect();
    const tanH = Math.tan(cam.fov * Math.PI / 360);
    let best = -1, bs = Infinity;
    for (let n = 0; n < this.nDrawn; n++) {
      const i = this.drawn[n];
      _v.set(this.rx[i], this.ry[i] + 0.9, this.rz[i]);
      const dist = _v.distanceTo(cam.position);
      _v.project(cam);
      if (_v.z > 1 || _v.z < -1) continue;
      const sx = r.left + (_v.x + 1) * 0.5 * r.width, sy = r.top + (1 - _v.y) * 0.5 * r.height;
      const half = 0.9 / (dist * tanH) * r.height * 0.5;
      const dx = sx - cx, dy = (sy - cy) * (half > 1 ? Math.min(1, 0.5 * 18 / half + 0.5) : 1);
      const d = Math.hypot(dx, dy), rad = Math.max(11, half * 0.62);
      if (d > rad) continue;
      const score = d / rad + dist * 0.002;
      if (score < bs) { bs = score; best = i; }
    }
    return best;
  }
}
