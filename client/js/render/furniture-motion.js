// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One small, private deforming mesh per appliance being operated. Idle copies stay batched.
// Never mutate the cached geometry, hide hand-placed goods or run a timer on every placed item.
import * as THREE from 'three';
import { CATALOG, USE_ID } from '/shared/catalog.js';
import { PROP } from '/shared/anims.js';
import { ctxOf } from '/shared/constants.js';
import { F_HIDDEN, F_TRAVEL } from '/shared/proto.js';
import { CLIP, CLIP_DUR } from './anim.js';
import { furnitureGeometry, interactionGeometry } from './furniture.js';

// Meals, sports props and venue games already have dedicated animation systems.
// A model here must supply motion for the operator, not merely be near one.
export const OPERATED = new Set((
  'sofa sofa_l armchair beanbag bed_double bed_single art_reception ' +
  'counter_bistro counter_loft counter_library counter_nordic counter_garden zinc_bar ' +
  'printer filing bookshelf phone_booth whiteboard desk desk_l desk_exec standing_desk cubicle meeting_table reception ' +
  'vending water_cooler coffee_machine piano pingpong arcade prize_case prize_wall token_machine snack_bar ' +
  'kitchen fridge wardrobe counter shower sink bathtub desk_home cafe_counter ' +
  'shop_shelf display clothes_rack rod_rack lure_wall bait_fridge fish_counter checkout shoe_wall shoe_plinth ' +
  'treadmill weights lockers mailboxes flight_board baggage_belt ' +
  'ou_prep ou_espresso ou_steamer ou_oven ou_pass ou_sink ou_kettle ou_toaster ou_juicer ou_griddle ou_grill ou_fryer ' +
  'ou_soda ou_pizza_oven ou_stove ou_wok ou_popcorn ou_tandoor ou_rice ou_bamboo ou_freezer ou_taps ou_wine ou_cocktail'
).split(' '));

// Independent pads can work at the same time on one copy, including two
// sleepers, a sink and hob, or someone serving a customer at a counter.
const SHARED_TILL = new Set(['checkout', 'fish_counter']);
const SPLIT = new Set([...SHARED_TILL, 'sofa', 'sofa_l', 'bed_double', 'kitchen', 'reception', 'art_reception', 'cafe_counter',
  'counter_bistro', 'counter_loft', 'counter_library', 'counter_nordic', 'counter_garden', 'zinc_bar']);

const mx = new THREE.Matrix4(), normal = new THREE.Matrix3(), v = new THREE.Vector3();
const zero = new THREE.Matrix4().makeScale(0, 0, 0);
const SCENE_LIMIT = 20, LOW_LIMIT = 10, STARTS_PER_FRAME = 2;
const LOWER_PRIORITY = new Set(['sofa', 'sofa_l', 'armchair', 'beanbag', 'bed_double', 'bed_single', 'desk', 'desk_l', 'desk_exec', 'cubicle', 'standing_desk', 'desk_home', 'meeting_table']);

// Parts share the active copy's buffers. Only the vertex ranges which move are uploaded.
// Positions and normals always come from rest, never from the previous animation frame.
function animate(r, c) {
  const { pivot, move, start, end, pos, norm, restP, restN } = r;
  mx.identity();
  const hidden = move(mx, c) === false;
  if (r.initialized && (hidden ? r.hidden : !r.hidden && r.last.equals(mx))) return;
  r.initialized = true;
  r.hidden = hidden;
  r.last.copy(mx);
  if (hidden) {
    pos.array.fill(0, start, end);
  } else {
    normal.getNormalMatrix(mx);
    const [x, y, z] = pivot;
    for (let i = start, j = 0; i < end; i += 3, j += 3) {
      v.set(restP[j] - x, restP[j+1] - y, restP[j+2] - z).applyMatrix4(mx);
      v.set(v.x + x, v.y + y, v.z + z).toArray(pos.array, i);
      v.fromArray(restN, j).applyNormalMatrix(normal).toArray(norm.array, i);
    }
    norm.addUpdateRange(start, end - start);
    norm.needsUpdate = true;
  }
  pos.addUpdateRange(start, end - start);
  pos.needsUpdate = true;
}

// Where the operating hand meets the front panel, in model coordinates. Fit
// a short reach from the character's actual hand at the press pose, not a
// world-space teleport. Navigation, packet positions and picking stay on the pad.
const PANELS = new Map([
  ['vending', [0.344, 0.425, 0.54]],
  ['printer', [0.166, 0.301, 0.29]],
  ['coffee_machine', [0.052, 0.211, 0.08]],
  ['filing', [0, 0.344, 0]],
  ['fridge', [-0.07, 0.417, 0]],
]);
function contact(s, chars) {
  const [x, z, turn] = PANELS.get(s.e.t);
  const q = chars.gripPoint(s.body, s.clip, 0.125, 'R');
  const [h, b] = chars.bodyScale(s.body);
  const hx = q ? q[0] * h * b : 0.04, hz = q ? q[2] * h * b : 0.39;
  const a = Math.sin(turn), c = Math.cos(turn);
  const dx = THREE.MathUtils.clamp(x - s.slot.x + hx * c - hz * a, -0.22, 0.22);
  const dz = THREE.MathUtils.clamp(z - s.slot.z + hx * a + hz * c, -0.12, 0.12);
  const co = Math.cos(s.e.yaw), si = Math.sin(s.e.yaw);
  return { body: s.body, dx: dx * co + dz * si, dz: dz * co - dx * si, turn, w: 0 };
}

class Operation {
  constructor(inter, e, stations) {
    this.stations = stations;
    this.links = [];
    const model = interactionGeometry(e.nativeKey, stations);
    this.ranges = model.ranges;
    const idle = furnitureGeometry(e.nativeKey);
    const base = e.ims.find(([im]) => im.geometry === idle.geo);
    for (const glass of [false, true]) {
      const key = glass ? 'glass' : 'geo', geo = model[key];
      if (!geo) continue;
      const pair = e.ims.find(([im]) => im.geometry === idle[key]);
      const [source, i] = pair || base;
      const im = new THREE.InstancedMesh(geo, glass ? inter.glassMat : source.material, 1);
      const original = new THREE.Matrix4();
      if (pair) source.getMatrixAt(i, original);
      else original.copy(this.links[0].original); // active-only glass: its solid instance is already hidden
      im.setMatrixAt(0, original);
      im.setColorAt(0, new THREE.Color(e.c || '#ffffff'));
      im.castShadow = !glass && source.castShadow;
      im.receiveShadow = true;
      im.frustumCulled = false; // rest bounds don't include the sweep of a door
      if (pair) {
        source.setMatrixAt(i, zero);
        source.instanceMatrix.needsUpdate = true;
        pair[0] = im;
        pair[1] = 0;
      }
      this.links.push({ im, pair, source, i, original });
      inter.group.add(im);
      const { position: pos, normal: norm } = geo.attributes;
      for (const r of this.ranges) if (r.glass === glass) {
        r.c = stations.find(s => typeof r.use === 'number' ? s.index === r.use : s.slot.use === r.use) || stations[0];
        r.pos = pos.setUsage(THREE.DynamicDrawUsage);
        r.norm = norm.setUsage(THREE.DynamicDrawUsage);
        r.restP = pos.array.slice(r.start, r.end);
        r.restN = norm.array.slice(r.start, r.end);
        r.last = new THREE.Matrix4();
      }
    }
  }
  tick() {
    // Invisible parents and skipped renders must not accumulate an unbounded list of ranges.
    for (const r of this.ranges) {
      if (r.pos.updateRanges.length > 64) {
        r.pos.clearUpdateRanges();
        r.pos.addUpdateRange(0, r.pos.array.length);
      }
      if (r.norm.updateRanges.length > 64) {
        r.norm.clearUpdateRanges();
        r.norm.addUpdateRange(0, r.norm.array.length);
      }
      animate(r, r.c);
    }
  }
  dispose() {
    for (const {im, pair, source, i, original} of this.links) {
      if (pair) {
        pair[0] = source;
        pair[1] = i;
        source.setMatrixAt(i, original);
        source.instanceMatrix.needsUpdate = true;
      }
      im.removeFromParent();
      im.geometry.dispose();
      im.dispose();
    }
  }
}

// A plan reports the exact use and final clip; the player protocol reports PF_USING and
// clip. Resolve both to *one* catalog anchor on that floor, including the item's rotation.
export class FurnitureMotion {
  constructor(inter) {
    this.inter = inter;
    this.active = new Map();
    this.levels = new Map();
    this.requests = new Map();
    this.frame = 0;
    this.queue = [];
  }
  index(set) {
    if (this.levels.has(set)) return this.levels.get(set);
    const levels = new Map();
    for (const e of set.entries) {
      if (e.look || !e.nativeKey || !OPERATED.has(e.t)) continue;
      const ctx = ctxOf(e.b, e.f);
      const list = levels.get(ctx) || [];
      levels.set(ctx, list);
      const co = Math.cos(e.yaw), si = Math.sin(e.yaw);
      const pads = SPLIT.has(e.t) ? [] : null;
      (e.slots || CATALOG[e.t].slots).forEach((slot, index) => {
        if (slot.use === 'eat') return; // diners are handled by the meal system
        const station = {
          e, set, pads, slot, index, use: USE_ID[slot.use], clip: CLIP[slot.anim],
          x: e.x + slot.x * co + slot.z * si, y: e.y + (slot.y || 0),
          z: e.z - slot.x * si + slot.z * co, yaw: e.yaw + slot.yaw,
          seen: -1, t: 0, u: 0, w: 0, item: 0
        };
        list.push(station);
        pads?.push(station);
        if (set === this.inter.park) {
          if (!levels.has(-1)) levels.set(-1, []);
          levels.get(-1).push(station); // outdoor players stay in the street context
        }
      });
    }
    this.levels.set(set, levels);
    return levels;
  }
  release(e) {
    const rig = this.active.get(e);
    if (rig) {
      for (const a of rig.stations) if (this.poses?.targets.get(a.body)?.s === a) this.poses.targets.delete(a.body);
      rig.dispose();
    }
    this.active.delete(e);
  }
  clear(set) {
    this.levels.delete(set);
    this.requests.clear();
    this.queue.length = 0;
    for (const [e, rig] of this.active) if (rig.set === set) this.release(e);
  }
  match(ctx, x, y, z, yaw, clip, use, local) {
    const list = this.indoor.get(ctx) || this.parks.get(ctx);
    if (!list) return;
    let best, d2 = .14 ** 2;
    for (const s of list) {
      if (s.e._hid || Math.abs(s.y - y) > .15) continue;
      if (local && (s.e.id !== local.furniture || s.e.t !== local.type || s.index !== local.slotIndex)) continue;
      // Plans sometimes report the reason (on duty, shopping, reading) rather
      // than the device's verb. Still require its physical clip, facing and pad.
      if (use != null && s.use !== use && use !== USE_ID.work &&
          !(use === USE_ID.read && (s.use === USE_ID.browse || s.use === USE_ID.relax)) &&
          !(s.use === USE_ID.reception && (use === USE_ID.staff || use === USE_ID.buy)) &&
          !(s.use === USE_ID.cook && use === USE_ID.staff)) continue;
      if (s.clip !== clip && !(s.clip === CLIP.use && (clip === CLIP.stand_work || clip === CLIP.prep))) continue;
      const d = (x-s.x)**2 + (z-s.z)**2;
      if (d >= d2 || Math.cos(yaw - s.yaw) < .86) continue;
      d2 = d; best = s;
    }
    return best;
  }
  request(s, who, phase, item, priority = 0, body) {
    if (!s || s.seen === this.frame || (this.orderUp && s.e.t.startsWith('ou_'))) return;
    const {e} = s;
    const d2 = (this.eye.x-s.x)**2 + (this.eye.y-s.y)**2 + (this.eye.z-s.z)**2;
    const rig = this.active.get(e);
    if (d2 > (rig ? 36 : 29) ** 2) return;
    if (s.who !== who || s.seen !== this.frame - 1) {
      s.start = this.now; s.who = who;
    }
    s.body = body;
    s.seen = this.frame;
    s.t = this.now - s.start;
    // Leave time to reach the handle before moving a door or drawer.
    s.w = e.t === 'fridge' || e.t === 'wardrobe' || e.t === 'filing'
      ? THREE.MathUtils.smoothstep(s.t, .25, .78) : Math.min(1, s.t / .23);
    s.u = phase ?? 0;
    s.item = item || 0;
    // Keep local control responsive in a crowded office. Near ties favour a
    // running mechanism so small camera movements don't repeatedly rebuild it.
    s.rank = priority + d2 * (rig ? 0.78 : 1) + (LOWER_PRIORITY.has(e.t) || s.slot.use === 'staff' ? 25 : 0);
    const prior = this.requests.get(e);
    if (prior && s.pads) {
      prior.mask |= 1 << s.index;
      prior.rank = Math.min(prior.rank, s.rank);
    } else if (!prior || (prior.slot.use === 'staff' && s.slot.use !== 'staff')) {
      s.mask = 1 << s.index;
      this.requests.set(e, s);
    }
  }
  update(app, now) {
    this.frame++;
    this.now = now;
    this.eye = app.stage.camera.position;
    this.orderUp = !!app.orderUp?.game; // its own game owns the workstation props
    const limit = app.stage.q?.name === 'low' ? LOW_LIMIT : SCENE_LIMIT;
    this.indoor = this.index(this.inter.foc);
    this.parks = this.index(this.inter.park);
    this.requests.clear();
    const P = app.player;
    if (P?.active && P.state === 'use' && !P.tween && P.slot) {
      this.request(this.match(P.ctx, P.x, P.y, P.z, P.yaw, P.useClip, null, P.slot), 'local', P.ph, P.extra?.food, -4000, P.extra?.app);
    }
    for (const r of app.remote?.drawn || []) {
      const x = r.extra;
      if (r.furnitureProp) {
        if (x.prop === r.furnitureProp) x.prop = 0;
        r.furnitureProp = 0;
      }
      if (r.gone || r.driving || r.observing || !(r.useClip >= 0)) continue;
      const s = this.match(r.ctx, x.x, x.y, x.z, x.yaw, r.useClip);
      if (s && PROP[s.slot.prop]) x.prop = r.furnitureProp = PROP[s.slot.prop];
      this.request(s, r.pid, x.ph, x.food, -2000, x.app);
    }
    const A = app.agents;
    A?.panelReach?.clear();
    const poses = this.poses = A?.chars?.gestures;
    poses?.targets.clear();
    for (const i of A?.operators || []) {
      const p = A.net.plans[i], k = A.k[i];
      if (!p || p.flags[k] & (F_TRAVEL | F_HIDDEN) || Math.abs(A.rx[i] - this.eye.x) > 36 ||
          Math.abs(A.rz[i] - this.eye.z) > 36) continue;
      const s = this.match(A.ctx[i], A.rx[i], A.ry[i], A.rz[i], p.yaw[k], p.anim[k], p.use[k]);
      if (!s) continue;
      const u = A.last[i] === A.frame ? A.lph[i] : (A.net.simNow()/CLIP_DUR[s.clip] + i*.381966) % 1;
      this.request(s, ~i, u, p.veh[k], 0, i);
    }
    // A cabinet opened directly from the room menu has no player avatar on its pad.
    const game = app.arcade?.session;
    if (game?.state === 'playing' && game.e?.t === 'arcade') {
      const e = game.e;
      const s = this.indoor.get(ctxOf(e.b, e.f))?.find(s => s.e === e);
      this.request(s, 'arcade', now % 1, 0, -4000);
    }
    const queue = this.queue;
    queue.length = 0;
    for (const s of this.requests.values()) queue.push(s);
    if (queue.length > STARTS_PER_FRAME) queue.sort((a, b) => a.rank - b.rank);
    for (let i = limit; i < queue.length; i++) this.requests.delete(queue[i].e);
    for (const [e, rig] of this.active) {
      const s = this.requests.get(e);
      if (!s) {
        if (queue.length >= limit || (this.orderUp && e.t.startsWith('ou_'))) {
          this.release(e);
          continue;
        }
        let open = false;
        for (const a of rig.stations) {
          a.w = Math.max(0, a.w - Math.max(0, now - rig.last) / .28);
          if (a.w > 0) open = true;
        }
        if (open && !e._hid) { rig.tick(); rig.last = now; }
        else this.release(e);
      } else if (rig.mask !== s.mask) this.release(e);
    }
    let starts = 0;
    for (let i = 0; i < Math.min(limit, queue.length); i++) {
      const s = queue[i], e = s.e;
      let rig = this.active.get(e);
      if (!rig) {
        if (this.active.size >= limit || starts >= STARTS_PER_FRAME) continue;
        const slots = s.pads ? s.pads.filter(a => a.seen === this.frame) : [s];
        // A sale drives the belt and prints a receipt even if an employee
        // arrived first. Staff and buyer keep their separate hand targets.
        if (SHARED_TILL.has(e.t) && slots[0].slot.use === 'staff') slots.reverse();
        rig = new Operation(this.inter, e, slots);
        rig.mask = s.mask;
        rig.set = s.set;
        this.active.set(e, rig);
        starts++;
      }
      if (A?.panelReach && s.body != null && PANELS.has(e.t)) {
        if (rig.reach?.body !== s.body) rig.reach = contact(s, A.chars);
        rig.reach.w = s.w * s.w * (3 - 2 * s.w);
        A.panelReach.set(s.body, rig.reach);
      }
      rig.tick();
      // Bind each occupied pad, not just the owner of a shared mechanism.
      if (poses) for (const a of rig.stations) {
        if (a.body != null && a.seen === this.frame) poses.bind(a, rig.ranges, SHARED_TILL.has(e.t) ? rig.stations[0] : a);
        a.can = null;
      }
      rig.last = now;
    }
  }
}
