// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { visibleFace } from '/shared/expression-sight.js';
import * as THREE from 'three';
import { EXPRESSIONS, faceStyle, lineExpression, gestureExpression, decideExpression, isExpression } from '/shared/expressions.js';

// 6 KiB shared across all meshes and all detail levels. Row zero is the
// ordinary blinking/looking-around path, row one is the studio override.
// An instance carries its frame-local row in unused bits above seat scale.
export const FACE_LIMIT = 128;
export const FACE_SHIFT = 11;
export function facePalette() {
  const t = new THREE.DataTexture(new Float32Array((FACE_LIMIT + 2) * 12), 3, FACE_LIMIT + 2, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
}

function pose(out, a, strength, side, gaze, aim, focus, speech) {
  out[0] = a.brow * strength;
  out[1] = a.slope * strength;
  out[2] = a.arch * strength * side;
  out[3] = a.smile * strength;
  out[4] = a.open * strength;
  out[5] = a.round * strength;
  out[6] = a.lids * strength;
  out[7] = strength;
  out[8] = gaze;
  out[9] = aim + a.gaze * strength;
  out[10] = Math.max(focus, Math.abs(a.gaze) > 0 ? strength : 0);
  out[11] = speech;
}

export function previewExpression(tex, p) {
  if (!isExpression(p?.expression)) return 0;
  pose(tex.image.data.subarray(12, 24), EXPRESSIONS[p.expression], p.strength ?? 1, 1, p.gx || 0, p.gy || 0, 1, p.talk || 0);
  tex.needsUpdate = true;
  return 1;
}

const clamp = x => Math.max(-1, Math.min(1, x));
const talks = new Set(['talk', 'sit_talk', 'present', 'sing']);
const food = new Set(['sit_eat', 'sit_drink', 'drink', 'eat', 'sip']);
const HOLD = .72;
export class FaceDirector {
  constructor() {
    this.actors = new Map();
    this.visible = [];
    this.sources = [];
    this.next = 0;
    this.frame = 0;
  }
  begin(time, simTime, tex, world) {
    this.world = world;
    this.dt = Math.max(.001, Math.min(.12, time - (this.time ?? time - .016)));
    this.time = time;
    this.sim = simTime;
    this.tex = tex;
    this.visible.length = 0;
    this.sources.length = 0;
    this.frame++;
  }
  // A speaker just behind the camera is still visible to a listener in
  // the shot. Keep their cue only; never reserve a drawn face for them.
  track(id, agent, x, y, z, yaw, ctx, clip, line, signal, cueOnly = false) {
    if (clip === 'lie' || ctx < -1) return 0;
    if (cueOnly) {
      if (this.sources.length - this.visible.length >= 32 ||
          (!(line?.until > this.sim) && !(signal?.until > this.time) && !gestureExpression(clip))) return 0;
    } else if (this.visible.length >= FACE_LIMIT) return 0;
    let v = this.actors.get(id);
    if (!v || this.time - v.last > .65) {
      v = { id, style: faceStyle(id), value: new Float32Array(12), goal: new Float32Array(12),
        name: 'neutral', source: 'rest', strength: 0, since: this.time, until: 0 };
      this.actors.set(id, v);
    }
    v.last = this.time; v.x = x; v.y = y; v.z = z; v.yaw = yaw; v.ctx = ctx; v.agent = agent; v.clip = clip;
    v.line = line?.until > this.sim ? line : null;
    v.signal = signal?.until > this.time ? signal.name : null;
    this.sources.push(v);
    if (cueOnly) return 0;
    this.visible.push(v);
    return this.visible.length + 1;
  }
  // Two passes: all actors evaluate the same snapshot. Only an original
  // display can prompt a response, so a reaction can't bounce around a crowd.
  decide() {
    const now = this.time;
    for (const v of this.sources) {
      if (v.line !== v.read || v.line?.text !== v.text) {
        v.text = v.line?.text;
        v.speech = lineExpression(v.text);
        v.read = v.line;
      }
      const speak = v.speech && v.text !== '…' && v.text !== '...';
      v.talk = !food.has(v.clip) && (speak || talks.has(v.clip)) ? 1 : 0;
      v.action = gestureExpression(v.clip);
      v.primary = v.signal || v.speech || v.action;
      if (v.primary !== v.lastPrimary) { v.primarySince = now; v.lastPrimary = v.primary; }
    }
    for (const v of this.visible) {
      let target, best = 0;
      for (const other of this.sources) {
        if (other === v || (!other.primary && !v.primary)) continue;
        const score = visibleFace(this.world, v, other) * (other.talk ? 1.35 : other.primary ? 1 : .6) * (other.id === v.target ? 1.15 : 1);
        if (score > best) { target = other; best = score; }
      }
      const changed = v.target !== target?.id;
      if (changed) v.found = now;
      v.target = target?.id;
      const ready = target && now - Math.max(v.found ?? 0, target.primarySince ?? 0) > .16 + .16 * v.style.reserve;
      const seen = ready ? target.primary : null;
      const choice = decideExpression({ agent: v.agent, style: v.style, signal: v.signal, speech: v.speech,
        action: v.action, seen, contact: best, previous: v.name });
      if (choice.source !== 'rest' || now >= v.until) {
        if (choice.name !== v.name || choice.source !== v.source) v.since = now;
        v.name = choice.name; v.source = choice.source; v.strength = choice.strength;
        if (choice.source !== 'rest') v.until = now + HOLD;
      }
      let gaze = 0, aim = 0;
      if (target) {
        const dx = target.x - v.x, dz = target.z - v.z, d = Math.max(.2, Math.hypot(dx, dz));
        gaze = .27 * clamp((dx * Math.cos(v.yaw) - dz * Math.sin(v.yaw)) / d * 2.5);
        aim = .16 * clamp((target.y - v.y) / d * 2);
      }
      const age = now - v.since;
      const fading = v.name === 'surprised' || v.name === 'amused';
      const strength = v.strength * (1 - (fading ? .63 : .26) * clamp(Math.max(0, age - .7) / (fading ? 1.3 : 3.6)));
      pose(v.goal, EXPRESSIONS[v.name], strength, v.style.side, gaze, aim, target ? .92 : 0, v.talk);
    }
  }
  end() {
    if ((this.frame & 31) === 0) for (const [key, v] of this.actors) if (this.time - v.last > 1) this.actors.delete(key);
    if (!this.visible.length) return;
    if (this.time >= this.next) { this.decide(); this.next = this.time + .125; }
    const data = this.tex.image.data;
    for (let i = 0; i < this.visible.length; i++) {
      const v = this.visible[i], out = v.value, start = (i + 2) * 12;
      // Eyes lead; speech releases quickly; the rest of the face relaxes
      // more slowly than it starts. No discontinuity when the speaker changes.
      const k = 1 - Math.exp(-this.dt * (v.name === 'neutral' ? 4.3 : v.name === 'surprised' ? 13 : 8));
      const quick = 1 - Math.exp(-this.dt * 17);
      for (let j = 0; j < 12; j++) {
        out[j] += (v.goal[j] - out[j]) * (j >= 8 ? quick : k);
        data[start + j] = out[j];
      }
    }
    this.tex.needsUpdate = true;
  }
}
