// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// An additive layer for the baked fauna. The feet, gait, stride and clip transition stay with the original rig.
// No per-animal bones or animation textures: one four-byte mask per vertex and four floats per instance.
const clamp = a => Math.max(0, Math.min(1, a));
function ease(x) {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
}

const BIRDS = new Set(['chicken', 'rooster', 'duck', 'swan', 'flamingo']);
export function supportsExpression(man) {
  return man.rig === 'mvw-quadruped-v2.1' || (man.rig === 'mvw-bird-v1' && BIRDS.has(man.model));
}

// Use the skin weights rather than spatial cuts: the horse's mane follows its neck, the feet remain planted,
// and both folded wings retain the shoulder-to-tip falloff. Computed once at load, not when a draw changes LOD.
export function expressionMask(man, g) {
  const skin = g.attributes.aSkin.array, weight = g.attributes.aWeight.array;
  const out = new Uint8Array(skin.length), bird = BIRDS.has(man.model);
  const necks = man.bones.filter(b => b.startsWith('neck')).length, tails = man.bones.filter(b => b.startsWith('tail')).length;
  const parts = man.bones.map(b => {
    if (b === 'head') return [0, 1];
    if (b.startsWith('neck') || b.startsWith('mane')) return [0, Number(b.slice(4)) / (necks + 0.5)];
    if (b.startsWith('tail')) return [1, Number(b.slice(4)) / tails];
    if (bird) {
      if (b.startsWith('shoulder.')) return [3, 0.12];
      if (b.startsWith('elbow.')) return [3, 0.53];
      if (b.startsWith('wrist.')) return [3, 1];
    } else {
      if (b === 'chest' || b === 'spine2') return [2, 1];
      if (b === 'spine1') return [2, 0.58];
    }
    return null;
  });
  for (let i = 0; i < skin.length; i++) {
    const p = parts[skin[i]];
    if (p && weight[i]) out[(i & ~3) + p[0]] += Math.round(weight[i] * p[1]);
  }
  // The swan's three neck weights jump at its S-curve. A full dip otherwise folds the
  // throat into a sharp elbow. Ease through the actual length of the neck, leaving the bill
  // rigid and the wings/breast out of the bend. Same profile at every level of detail.
  if (man.model === 'swan') {
    const pos = g.attributes.position.array;
    for (let i = 0, k = 0; i < out.length; i += 4, k += 3) {
      if (!out[i]) continue;
      const x = pos[k], y = pos[k + 1];
      const neck = ease((y - 0.685) / 0.398);
      const bill = ease((x - 0.05) / 0.13) * ease((y - 0.85) / 0.11);
      out[i] = Math.round(Math.max(Math.min(255, 4 * out[i]) * neck, out[i] * bill));
    }
  }
  return out;
}

// Estimate the base of each chain in bind space from the detailed mesh. All three LODs use these same pivots.
export function expressionPivots(man, g) {
  const a = g.attributes, skin = a.aSkin.array, weight = a.aWeight.array, pos = a.position.array;
  const joints = ['neck1', 'tail1', 'spine2', man.bones.findLast(b => b.startsWith('tail'))];
  const slots = man.bones.map(b => joints.indexOf(b));
  const hinges = new Float32Array(12), sum = [0, 0, 0, 0];
  for (let i = 0; i < skin.length; i++) {
    const j = slots[skin[i]], w = weight[i];
    if (j < 0 || !w) continue;
    const k = (i >> 2) * 3;
    for (let c = 0; c < 3; c++) hinges[3 * j + c] += pos[k + c] * w;
    sum[j] += w;
  }
  for (let i = 0; i < hinges.length; i++) hinges[i] /= sum[Math.floor(i / 3)] || 1;
  // Axis perpendicular to the tail: a hanging horse tail rolls while horizontal tail feathers yaw.
  const x = sum[3] ? hinges[4] - hinges[10] : 0, y = sum[3] ? hinges[9] - hinges[3] : 1;
  const len = Math.hypot(x, y);
  hinges[9] = len ? x / len : 0; hinges[10] = len ? y / len : 1; hinges[11] = 0;
  // On a swan the lower curve of the neck is tucked into the breast. Bend from there, not at the throat,
  // to keep the bill clear of the breast on its way down to the water. Poultry extend through a peck.
  if (man.model === 'swan') hinges[1] -= 0.175;
  if (man.model === 'chicken') hinges[11] = 0.09;
  if (man.model === 'rooster') hinges[11] = 0.105;
  return hinges;
}

// Apply gestures to the local point and normal, before skinning. On tiled GPUs keep the same
// position computation for the entire draw: no per-vertex branches selecting different matrices.
// A head pitches about Z then turns about Y. A tail uses the same turn about its fitted XY axis.
export const expressionShader = /* glsl */`
attribute vec4 aParts, aGesture;
uniform vec3 uHinges[4];
vec3 faunaTurn(vec3 v, vec3 axis, vec2 c, vec2 s) {
  vec3 pitched = vec3(c.y * v.x - s.y * v.y, s.y * v.x + c.y * v.y, v.z);
  return c.x * pitched + s.x * cross(axis, pitched) + (1.0 - c.x) * dot(axis, pitched) * axis;
}
void poseLocal(inout vec3 p, inout vec3 n, float headDrop) {
  float head = sign(aParts.x);
  float tail = (1.0 - head) * sign(aParts.y);
  vec2 angle = aGesture.xy * aParts.x + vec2(aGesture.z * aParts.y * tail, 0.0);
  vec2 c = cos(angle), s = sin(angle);
  vec3 axis = vec3(mix(vec2(0.0, 1.0), uHinges[3].xy, tail), 0.0);
  vec3 pivot = uHinges[0] * head + uHinges[1] * tail;
  vec3 rest = p;
  vec2 breath = aGesture.w * aParts.z * vec2(0.5, 1.0);
  p = faunaTurn(rest - pivot, axis, c, s) + pivot;
  p.yz += (rest.yz - uHinges[2].yz) * breath;
  // Only the chicken and rooster have a nonzero beak extension.
  float activeGesture = sign(dot(abs(aGesture), vec4(1.0)));
  p.xy += smoothstep(0.72, 1.0, headDrop) * uHinges[3].z * aParts.x * activeGesture * vec2(1.0, 0.67);
  p.y += aGesture.w * aParts.w * abs(rest.z);
  n = faunaTurn(n, axis, c, s) + vec3(0.0, n.yz * breath);
}`;

// Seconds inside each model's rest clip: upright, muzzle down, feeding half-span, relaxed midpoint.
// E.g. a cow starts with its nose to the ground; a deer starts upright. Simply playing 'rest' for an alert
// herd made some members graze while the rest were watching. Use the actual rig's planted, full-body poses.
const WINDOWS = {
  deer: [2.93, 7.6, 1.8, 4.46], 'elder-deer': [6.0, 9.0, 1.35, 6.6], cow: [12.55, 15.8, 1.5, 12.93],
  sheep: [8.0, 10.8, 1.2, 8.4], horse: [4.05, 8.6, 1.8, 5.6], goat: [2.56, 6.4, 1.7, 3.33],
  wolf: [9.6, 7.3, 0.95, 9.09], tiger: [11.45, 9.1, 0.9, 10.67], 'white-tiger': [11.45, 9.1, 0.9, 10.67],
  'wild-boar': [1.9, 5.2, 1.6, 2.75], bull: [4.72, 9.1, 1.9, 6.35], 'black-bear': [4.9, 8.2, 1.5, 5.47],
  moose: [4.84, 11.2, 0.95, 5.67], chicken: [11.65, 10.55, 0.68, 11.05], rooster: [11.65, 10.55, 0.68, 11.05],
  duck: [8.8, 10.2, 0.63], swan: [8.8, 10.2, 0.63], flamingo: [4.95, 7.8, 1.3],
};
const DOWN = new Set(['graze', 'peck', 'root', 'fish', 'sniff', 'feed', 'dabble']);

function restPose(st, e, id, act, now, t, dt) {
  const window = WINDOWS[id];
  if (st.mode !== 0 || !window || !act || !(st.rate > 0)) { e.pose = null; return; }
  const [up, down, span, relaxed] = window;
  // A planted, forward-looking slice. A wider window stacks the full baked scan on top
  // of the individual glance and can pin a standing wolf's gaze off to one side.
  let target = up + 0.12 * Math.sin(0.96 * t);
  if (DOWN.has(act)) {
    const beat = act === 'peck' ? 2.6 : 1.15 / span;
    target = down + span * Math.sin(beat * t);
  } else if (relaxed && (act === 'sleep' || act === 'rest' || act === 'groom')) {
    // Use the lowered neck from the whole-body clip; pitching the head alone pulls the jaw into
    // the chest. Poultry cross this point in just one or two frames, so let the breath move them.
    target = relaxed;
    if (act !== 'sleep') target += Math.sign(up - relaxed) * (BIRDS.has(id) ? 0.025 : 0.10);
  } else if (act === 'browse' && id === 'moose') target = 7.5 + 1.15 * Math.sin(0.84 * t);
  else if (act === 'call' && id === 'rooster') target = 15.2 + 0.76 * Math.sin(1.3 * t);
  // On entry the renderer already cross-fades from the gait. For changes within rest, pass through the
  // authored head raise/lower instead of teleporting between windows. The offset is in cycles, not radians.
  if (e.pose == null || dt > 1) {
    // A reversed gait fade has retained its original rest phase. Also keep it if an activity arrives
    // mid-rest from a previously unlabelled plan, instead of jumping straight into the new pose.
    const phase = now * st.rate + st.off;
    const keep = dt < 1 && (e.mode === 0 || (st.prev && now > st.prev[3]));
    e.pose = keep ? (phase - Math.floor(phase)) / st.rate : target;
  } else {
    // Poultry already tuck in a fraction of a second; racing through that short segment can skip the peck.
    let speed = act === 'alert' || act === 'guard' ? 3.6 : 2.8;
    if (id === 'chicken' || id === 'rooster') speed = 1.7;
    else if (id === 'flamingo') speed = 2;
    e.pose += Math.max(-speed * dt, Math.min(speed * dt, (target - e.pose) * (1 - Math.exp(-12 * dt))));
  }
  st.off = ((e.pose - now) * st.rate) % 1;
}

/** Called after motion() with the individual's saved state, clock in seconds, stable 0..1 seed and viewing
 * distance. Returns the same four floats every frame: neck yaw, pitch, tail sweep, rib or feather movement.
 * Gait and swimming never have their clock adjusted. Fox acts use only their own authored animation. */
export function animalGesture(st, id, act, mode, now, seed = 0, d = 0) {
  if (mode >= 7 || (id === 'fox' ? act : !Object.hasOwn(WINDOWS, id))) return null;
  const e = st.expression ||= { out: new Float32Array(4), last: now, pose: null };
  const dt = Math.max(0, now - e.last), out = e.out;
  e.last = now;
  const t = now * (0.91 + 0.18 * seed) + seed * 57;
  restPose(st, e, id, act, now, t, dt);
  e.mode = mode;
  // Keep large silhouette changes at all distances. Fade micro-motions out continuously, independent of LOD.
  const bird = BIRDS.has(id), reach = bird ? 65 : 110;
  if (d >= reach) { out.fill(0); return null; }
  let weight = clamp(2 * (1 - d / reach));
  if (id === 'fox') weight *= 0.35;
  if (st.prev?.[2] >= 7) weight *= clamp((now - st.prev[3]) / 0.45);
  const cat = id === 'tiger' || id === 'white-tiger', poultry = id === 'chicken' || id === 'rooster';
  const side = seed < 0.5 ? -1 : 1;
  // A glance has an onset and a release. The old saturated sine held animals at full lock nearly
  // all the time, even during travel, then whipped across the centreline on each zero crossing.
  const scan = Math.sin((poultry ? 1.8 : 0.91) * t + 0.42 * Math.sin(t * 0.77));
  const glance = Math.sign(scan) * ease((Math.abs(scan) - 0.69) / 0.31);
  const flick = Math.max(0, Math.sin(1.19 * t)) ** 6;
  const bob = Math.sin(t * (bird ? 4.9 : 2.6));
  let yaw = glance * (bird ? 0.26 : 0.16), pitch = (mode ? 0.016 : 0.037) * bob;
  let tail = cat ? 0.17 * Math.sin(1.9 * t) : (id === 'horse' || id === 'cow' || id === 'bull' ? 0.38 : 0.23) * flick * Math.sin(6.1 * t);
  let pulse = bird ? 0.035 * flick * bob : 0.019 * Math.sin(2.15 * t);
  switch (act) {
    case 'graze': case 'feed': case 'peck': case 'dabble':
      yaw = (poultry ? 0.04 : 0.078) * scan;
      pitch = mode ? (id === 'swan' ? -1.26 : bird ? -0.76 : -0.24) + 0.085 * bob : 0.016 * bob;
      break;
    case 'fish':
      // Watch the shallows, then a short snout dip. No disturbance to the bear's footing on the bank.
      yaw = 0.11 * scan * (1 - flick); pitch = 0.035 - 0.15 * flick; tail = 0; break;
    case 'browse': yaw = 0.14 * scan; pitch = (id === 'moose' ? 0 : 0.13) + 0.055 * bob; break;
    case 'root': case 'sniff':
      yaw = (act === 'root' ? 0.12 : 0.09) * Math.sin(3.1 * t);
      pitch = (mode ? -0.25 : 0.02) + 0.04 * Math.sin(9 * t);
      break;
    case 'alert': case 'guard': case 'patrol':
      yaw = (bird ? 0.31 : 0.21) * glance; pitch = 0.096 + 0.021 * bob; tail *= 0.3; break;
    case 'call':
      yaw *= 0.3; pitch = (id === 'rooster' ? 0 : id === 'wolf' ? 0.38 : 0.19) + 0.048 * bob;
      if (bird) pulse += 0.06 + 0.04 * bob;
      break;
    case 'mark':
      yaw = side * (0.15 + 0.12 * scan); pitch = -0.07 + 0.025 * bob;
      tail = side * 0.27 + flick * Math.sin(t * (cat ? 17 : 7)) * 0.17; break;
    case 'groom':
      yaw = side * (0.19 + 0.12 * scan + 0.048 * bob); pitch = -0.14 + 0.075 * Math.sin(5.1 * t);
      if (bird) pulse = 0.08 + 0.065 * bob;
      break;
    case 'follow': yaw = 0.09 * glance; pitch = 0.032 * bob; tail += 0.1 * Math.sin(4.2 * t); break;
    case 'stalk': case 'chase':
      yaw = 0.012 * scan; pitch = (act === 'stalk' ? -0.17 : -0.065) + 0.026 * bob;
      tail *= 0.45; break;
    case 'flee': yaw = 0.052 * side * flick; pitch = 0.046; tail *= 0.5; break;
    case 'recover': pulse = (bird ? 0.046 : 0.037) * Math.sin(4.9 * t); pitch = -0.1 + 0.048 * bob; break;
    case 'rest': yaw *= 0.32; pitch = -0.11 + 0.025 * bob; tail *= 0.25; pulse *= 0.7; break;
    case 'sleep':
      yaw = side * (bird ? 0.32 : 0.08); pitch = -0.22 + 0.016 * Math.sin(1.35 * t);
      tail *= 0.08; pulse = (bird ? 0.01 : 0.019) * Math.sin(1.35 * t); break;
  }
  // The gait already includes inertial sway. Do not add a second side-to-side sweep over it.
  // A floating bird can still turn to preen or dabble; a moving herd keeps eyes on its path.
  if (mode && !(mode === 6 && (act === 'feed' || act === 'dabble' || act === 'groom' || act === 'alert'))) {
    yaw *= act === 'flee' ? 0.65 : act === 'patrol' ? 0.22 : 0.12;
  }
  const response = id === 'swan' ? 3.8 : id === 'duck' ? 6 : bird ? 14 : 9;
  const blend = e.ready && dt < 1 ? 1 - Math.exp(-dt * response) : 1;
  e.ready = true;
  out[0] += (yaw * weight - out[0]) * blend;
  out[1] += (pitch * weight - out[1]) * blend;
  out[2] += (tail * weight - out[2]) * blend;
  out[3] += (pulse * weight - out[3]) * blend;
  return out;
}

// Neutral bearings of the actual meshes, not their rigs. +X is travel and +Z is right. A muzzle can
// be turned at bind even when every head matrix in the walk is the identity. Conversely, the tiger
// and bear clips already compensate part of the turn. Apply only the residual about the upper neck.
// [residual yaw in degrees, hinge x, hinge z, optional correction at full grazing reach], model metres.
// The last term is measured at the underside of the muzzle; the cow used to graze below the surface,
// the horse nearly 18 cm too high. Leave some space for the jaw, grass and breathing motion.
const BEARINGS = {
  deer: [40, 0.125, 0, -0.066], elderdeer: [-24, 0.417, -0.012, -0.108],
  cow: [-22, 1.035, 0.025, 0.155], horse: [13.5, 0.988, 0.025, -0.147],
  goat: [-24.5, 0.365, -0.008], wolf: [-21, 0.452, 0.007, -0.052],
  tiger: [-10.5, 0.71, 0.31, -0.09], whitetiger: [-10.5, 0.71, 0.31, -0.09],
  bear: [7, 0.67, 0.019, -0.104], moose: [-27, 1.01, -0.02, -0.055],
  bull: [0, 0, 0, -0.035], boar: [0, 0, 0, 0.055],
  flamingo: [13, 0.23, -0.005, -0.054], chicken: [-5, 0.19, 0],
};
const corrected = new WeakSet();

/** Correct after loading a private animation texture. Rotate the rest frame *before* each motion;
 *  bending through a grazing pose then leaves the animal on its centreline. Use rigid rotations, not
 *  shears, and spread them through the neck and the horse's mane. Fox acts keep their mouth anchor. */
export function alignPosture(man, data) {
  if (!Object.hasOwn(BEARINGS, man.model) || !supportsExpression(man) || corrected.has(data)) return false;
  const [angle, x, z, reach] = BEARINGS[man.model];
  const count = man.bones.filter(b => b.startsWith('neck')).length, step = man.bones.length * 12;
  const { start, frames } = man.clips.rest;
  const head = man.bones.indexOf('head');
  man.bones.forEach((b, k) => {
    const chain = b.startsWith('neck') || b.startsWith('mane');
    if (!chain && b !== 'head') return;
    const t = b === 'head' ? 1 : Number(b.slice(4)) / (count + 1);
    const bend = ease(t);
    const a = angle * Math.PI / 180 * bend, c = Math.cos(a), s = Math.sin(a);
    for (let off = k * 12; off < data.length; off += step) {
      if (reach && off >= start * step && off < (start + frames) * step) {
        // Derive reach from a pitch component untouched by the yaw below. Ease into it while
        // lowering, not simply during the feed state: no pop when switching to/from alert.
        const cosPitch = data[off + (head - k) * 12 + 5];
        data[off + 7] += reach * bend * ease((0.91 - cosPitch) / 0.16);
      }
      for (let j = off; j < off + 12; j += 4) {
        const X = data[j], Z = data[j + 2];
        data[j] = X * c - Z * s;
        data[j + 2] = X * s + Z * c;
        data[j + 3] += x * (X - data[j]) + z * (Z - data[j + 2]);
      }
    }
  });
  corrected.add(data);
  return true;
}
