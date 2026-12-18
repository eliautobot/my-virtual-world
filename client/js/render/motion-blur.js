// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Vehicle motion blur (driving, boating, flying). One full-screen gather pass in the linear HDR chain, right after the
// scene + atmosphere and before bloom/tone mapping, so bright lamps streak the way an exposure records them.
//
// Accuracy: every pixel's screen velocity is reprojected from its own depth through the previous frame's camera, so
// how much something blurs follows from physics, not a radial guess. A kerb 2 m away smears far more than a building
// 200 m away, the road ahead (the focus of expansion) stays sharp, and the sky only moves with rotation. Water is
// reprojected like any other surface, so it streaks past a moving hull. The vehicle you ride is a rigid volume: its
// pixels reproject through the vehicle's own previous pose, so the body, cabin and occupants stay crisp while the
// world blurs past and through the glass. Its samples are also kept out of the world's blur (no ghost trail).
//
// Look: an exposure time per view. The chase camera is a filmed shot (about 1/70 s). In the cabin the eye counter-
// rotates against head and vehicle turns, so rotation blurs much less there and the exposure is shorter. Speed opens a
// gate per vehicle kind (no smear while parking or taxiing). The result scales with real frame time, so the same scene
// gets the same blur at 30, 60 or 144 frames a second.
//
// Rolling wheels use that same shutter but spin about each physical axle. A masked angular gather can also
// run on its own (a passing car, or a rear-wheel burnout). No draws or swaps with both shutters closed.
import * as THREE from 'three';
import { WheelBlur, wheelShader } from './wheel-blur.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { vehicleRig } from '/shared/vehicle-specs.js';

export const MOTION_BLUR_KEY = 'mvw.motionBlur', SIM_BLUR_KEY = 'mvw.simBlur';
/** Settings → Motion blur. Stays with the device (some people get motion sick from blur). */
export const MOTION_BLUR_LEVELS = Object.freeze({ off: 0, subtle: 0.55, realistic: 1 });
/** Most taps a single pixel may use, per graphics quality. Short blurs use fewer. */
export const MOTION_BLUR_QUALITY = Object.freeze({ low: { samples: 6 }, medium: { samples: 10 }, high: { samples: 14 } });
/**
 * Per vehicle kind: the speed gate (m/s: blur starts at gate[0] and is full by gate[1]); per view, the exposure in
 * seconds, how much of the camera's own rotation blurs (rot), and the longest streak as a share of screen height (maxH).
 */
export const RIDE_PROFILES = Object.freeze({
  car: { gate: [3, 22], chase: { exposure: 1 / 70, rot: 0.65, maxH: 0.045 }, cabin: { exposure: 1 / 110, rot: 0.3, maxH: 0.035 } },
  boat: { gate: [1.5, 11], chase: { exposure: 1 / 70, rot: 0.6, maxH: 0.04 }, cabin: { exposure: 1 / 110, rot: 0.3, maxH: 0.032 } },
  air: { gate: [12, 55], chase: { exposure: 1 / 60, rot: 0.6, maxH: 0.045 }, cabin: { exposure: 1 / 100, rot: 0.3, maxH: 0.035 } },
  // The Sim camera (every mode but Play): a filmed camera, so its own turns blur fully. Its gate is how fast the view
  // sweeps (rad/s: turning, or moving by its distance to what it looks at), so slow orbits and pans stay crisp and only
  // quick flicks, fast zooms and long fly-to glides streak. It reacts faster than a vehicle's speed (ease).
  cam: { gate: [0.7, 3], ease: 0.06, chase: { exposure: 1 / 90, rot: 1, maxH: 0.035 }, cabin: { exposure: 1 / 90, rot: 1, maxH: 0.035 } },
});

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How open the speed gate is for a vehicle kind at a speed (m/s), 0..1. */
export function speedGate(kind, speed) { const p = RIDE_PROFILES[kind]; return p && Number.isFinite(speed) ? smooth(p.gate[0], p.gate[1], Math.abs(speed)) : 0; }
/** Exposure as a multiple of this frame's motion (frame time clamped to 1/240–1/15 s). */
export function shutterScale(exposure, dt) { return exposure / Math.min(1 / 15, Math.max(1 / 240, dt || 1 / 60)); }
/** A camera cut (teleport, view switch, boarding): no blur across it. moved in m, turned in radians. */
export function isCut(moved, turned, speed, dt) { return moved > Math.max(4, Math.abs(speed || 0) * Math.max(dt, 1 / 240) * 4 + 2) || turned > 0.6; }
export function levelOf(v) { return Object.hasOwn(MOTION_BLUR_LEVELS, v) ? v : 'realistic'; }
export function storedLevel() { try { return levelOf(localStorage.getItem(MOTION_BLUR_KEY)); } catch { return 'realistic'; } }
/** Settings → Graphics → Sim camera motion blur (on unless turned off; per device). */
export function storedSim() { try { return localStorage.getItem(SIM_BLUR_KEY) !== '0'; } catch { return true; } }
/** How fast the view sweeps (rad/s) when the camera moved `moved` m and turned `turned` rad in dt s, looking at something dist m away. */
export function sweepRate(moved, turned, dist, dt) { return Math.max(turned, moved / Math.max(2, dist || 0)) / Math.max(dt, 1 / 240); }

const VERT = 'in vec3 position;in vec2 uv;out vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0,1);}';
const PREC = 'precision highp float;precision highp int;precision highp sampler2D;';
export function blurShader(samples) {
  return PREC + `
uniform sampler2D tDiffuse,tDepth;
uniform mat4 invProjection,prevWorld,prevRide,rideInv;
uniform mat3 camRot;
uniform vec3 delta,rideMin,rideMax;
uniform vec2 taper,proj,res;
uniform float scale,maxPx,rideOn,rideFar;
in vec2 vUv;out vec4 outColor;
${wheelShader(samples)}
vec3 relAt(vec2 uv,float d){vec4 p=invProjection*vec4(uv*2.0-1.0,d*2.0-1.0,1.0);return camRot*(p.xyz/p.w);}
float distAt(float d){return proj.y/(d*2.0-1.0+proj.x);}
bool inRide(vec3 rel,out vec3 l){
  l=(rideInv*vec4(rel,1.0)).xyz;
  float k=1.0-taper.x*clamp((l.z-taper.y)/max(rideMax.z-taper.y,.001),0.0,1.0);
  return abs(l.x)<=max(abs(rideMin.x),abs(rideMax.x))*k&&l.y>=rideMin.y&&l.y<=rideMax.y&&l.z>=rideMin.z&&l.z<=rideMax.z;
}
void main(){
  vec4 c0=texture(tDiffuse,vUv);float d=texture(tDepth,vUv).r;
  if(wheelCount>0){
    int k=(int(texelFetch(wheelMask,ivec2(gl_FragCoord.xy),0).r*255.+.5)&15)-1;
    if(k>=0&&k<wheelCount){outColor=exposeWheel(k,c0,d);return;}
  }
  if(scale==0.0){outColor=c0;return;}
  vec4 pc;bool sky=d>=.9999999;vec3 rel=relAt(vUv,sky?.5:d),l;
  if(sky)pc=prevWorld*vec4(rel,0.0);
  else if(rideOn>.5&&inRide(rel,l))pc=prevRide*vec4(l,1.0);
  else pc=prevWorld*vec4(rel-delta,1.0);
  if(pc.w<=1e-4){outColor=c0;return;}
  vec2 v=(vUv-(pc.xy/pc.w*.5+.5))*scale,vp=v*res;float len=length(vp);
  if(len<.6){outColor=c0;return;}
  if(len>maxPx){v*=maxPx/len;len=maxPx;}
  int n=int(clamp(ceil(len*.5),4.0,${samples.toFixed(1)}));
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float lc=sky?1e9:distAt(d);vec4 sum=vec4(0);float ws=0.0;
  for(int i=0;i<${samples};i++){
    if(i>=n)break;
    vec2 s=clamp(vUv+v*((float(i)+j)/float(n)-.5),vec2(0),vec2(1));
    float w=1.0;
    if(rideOn>.5){float sd=texture(tDepth,s).r;float ls=distAt(sd);if(sd<.9999999&&ls<rideFar&&ls<lc*.95&&inRide(relAt(s,sd),l))w=0.0;}
    sum+=texture(tDiffuse,s)*w;ws+=w;
  }
  outColor=ws>.5?vec4((sum/ws).rgb,c0.a):c0;
}`;
}

const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _box = new THREE.Box3();
/** Box (local min/max), taper and kind for what the player rides now, with its world matrix written into out; or null. */
export function currentRide(app, out) {
  const cam = app.cam;
  if (app.flight?.active) {
    const mesh = app.flight.mesh, i = app.flight.instruments?.();
    const r = { kind: 'air', id: 'air:' + app.flight.id, cabin: !!cam?.cockpit, speed: Math.abs(i?.speed ?? 0), box: null, taper: 0, taperZ: 0 };
    if (mesh) { mesh.updateWorldMatrix(true, false); out.copy(mesh.matrixWorld); r.box = meshBox(mesh, 0.25); }
    return r;
  }
  if (app.boating?.active) {
    const mesh = app.boating.mesh, s = app.boating.state?.();
    const r = { kind: 'boat', id: 'boat:' + app.boating.id, cabin: !!cam?.cockpit, speed: Math.abs(s?.u ?? 0), box: null, taper: 0.8, taperZ: 0 };
    if (mesh) {
      mesh.updateWorldMatrix(true, false); out.copy(mesh.matrixWorld);
      const b = meshBox(mesh, 0.12);
      // y = 0 is the boat's waterline (shared/boat-model.js): the water hugging the hull is not part of the boat
      r.box = b && { min: b.min.clone().setY(Math.max(b.min.y, 0.08)), max: b.max }; r.taperZ = b ? b.min.z + (b.max.z - b.min.z) * 0.55 : 0;
    }
    return r;
  }
  const D = app.driving, d = D && (D.driving || D.observedDriver);
  if (!app.player?.active && app.S?.mode !== 'play') return { kind: 'cam', id: 'cam', cabin: false, speed: 0, dist: cam?.dist ?? 20, box: null };
  if (d && app.player?.active && app.traffic?.carMatrix) {
    app.traffic.carMatrix(d, out);
    const rig = vehicleRig(D.rigs || [], d) || {}, hl = (rig.halfLength || 2.4) + 0.15, hw = (rig.halfWidth || 1) + 0.15, h = (rig.height || 1.9) + 0.3;
    // origin on the ground under the middle (render/traffic.js carMatrix); just above the road so the road at the tyres still blurs
    return { kind: 'car', id: 'car:' + d.id, cabin: !!cam?.cockpit, speed: Math.abs(d.v || 0), box: { min: _v.set(-hw, 0.06, -hl).clone(), max: new THREE.Vector3(hw, h, hl) }, taper: 0, taperZ: 0 };
  }
  return null;
}
const boxes = new WeakMap();
function meshBox(mesh, pad) {
  const g = mesh.geometry; if (!g) return null;
  let b = boxes.get(g);
  if (!b) { if (!g.boundingBox) g.computeBoundingBox(); b = g.boundingBox.clone().expandByScalar(pad); boxes.set(g, b); }
  return b;
}

export class MotionBlurPass extends Pass {
  constructor(stage, { level = 'realistic', sim = true, ride = () => null } = {}) {
    super();
    this.stage = stage; this.ride = ride; this.level = levelOf(level); this.sim = !!sim; this.sweep = 0; this.needsSwap = false;
    const q = MOTION_BLUR_QUALITY[stage.q?.name] || MOTION_BLUR_QUALITY.high;
    this.samples = q.samples;
    this.u = {
      tDiffuse: { value: null }, tDepth: { value: null }, invProjection: { value: new THREE.Matrix4() }, prevWorld: { value: new THREE.Matrix4() },
      prevRide: { value: new THREE.Matrix4() }, rideInv: { value: new THREE.Matrix4() }, camRot: { value: new THREE.Matrix3() },
      delta: { value: new THREE.Vector3() }, rideMin: { value: new THREE.Vector3() }, rideMax: { value: new THREE.Vector3() },
      taper: { value: new THREE.Vector2() }, proj: { value: new THREE.Vector2() }, res: { value: new THREE.Vector2(1, 1) },
      scale: { value: 0 }, maxPx: { value: 0 }, rideOn: { value: 0 }, rideFar: { value: 0 },
    };
    this.wheels = new WheelBlur(this.u, stage.q?.name);
    this.material = new THREE.RawShaderMaterial({ name: 'MotionBlur', glslVersion: THREE.GLSL3, vertexShader: PREC + VERT, fragmentShader: blurShader(this.samples), uniforms: this.u, depthTest: false, depthWrite: false });
    this.quad = new FullScreenQuad(this.material);
    this.gain = 0; this.prev = null; this.lastT = 0; this.rideM = new THREE.Matrix4();
    this.stats = { wheels: 0, active: 0, frames: 0, cuts: 0, scale: 0, gain: 0, kind: null };
  }
  setLevel(v) { this.level = levelOf(v); }
  setSim(on) { this.sim = !!on; }
  copyQuad() {
    return this.copy ??= new FullScreenQuad(new THREE.RawShaderMaterial({ name: 'MotionBlurCopy', glslVersion: THREE.GLSL3, vertexShader: PREC + VERT,
      fragmentShader: PREC + 'uniform sampler2D tDiffuse;in vec2 vUv;out vec4 outColor;void main(){outColor=texture(tDiffuse,vUv);}', uniforms: { tDiffuse: { value: null } }, depthTest: false, depthWrite: false }));
  }
  setSize(w, h) { this.u.res.value.set(Math.max(1, w), Math.max(1, h)); }
  /** Where this frame was seen from: kept as the next frame's "previous". */
  remember(cam, ride) {
    const p = this.prev ??= { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), proj: new THREE.Matrix4(), ride: new THREE.Matrix4(), id: null, cabin: false };
    p.pos.copy(cam.position); p.quat.copy(cam.quaternion); p.proj.copy(cam.projectionMatrix);
    p.id = ride?.id ?? null; p.cabin = !!ride?.cabin; if (ride?.box) p.ride.copy(this.rideM);
  }
  render(renderer, writeBuffer, readBuffer) {
    const stage = this.stage, cam = stage.camera, now = performance.now(), dt = this.lastT ? (now - this.lastT) / 1000 : 1 / 60; this.lastT = now;
    cam.updateMatrixWorld();
    let ride = null;
    try { ride = this.ride(this.rideM); } catch { ride = null; }
    const P = ride && RIDE_PROFILES[ride.kind], view = P && (ride.cabin ? P.cabin : P.chase), prev = this.prev;
    const sim = ride?.kind === 'cam', strength = sim ? (this.sim ? 1 : 0) : MOTION_BLUR_LEVELS[this.level];
    if (sim) { // the camera's own sweep, smoothed a little so one uneven frame doesn't flicker the blur
      const rate = prev && prev.id === 'cam' ? sweepRate(_v.copy(cam.position).sub(prev.pos).length(), 2 * Math.acos(Math.min(1, Math.abs(_q.copy(cam.quaternion).dot(prev.quat)))), ride.dist, dt) : 0;
      this.sweep += (rate - this.sweep) * (1 - Math.exp(-Math.min(dt, 0.1) / 0.05)); ride.speed = this.sweep;
    } else this.sweep = 0;
    // speed eases the blur in and out; switching it off, leaving the vehicle or going under water is immediate
    const allowed = !!P && !stage.under && !cam.isOrthographicCamera && strength > 0;
    const target = allowed ? speedGate(ride.kind, ride.speed) * strength : 0;
    if (!allowed) this.gain = 0;
    else this.gain += (target - this.gain) * (1 - Math.exp(-Math.min(dt, 0.1) / (P.ease ?? 0.25)));
    if (target === 0 && this.gain < 0.01) this.gain = 0;
    let active = this.gain > 0.01 && !!prev && !!view;
    if (active) {
      const moved = _v.copy(cam.position).sub(prev.pos).length(), turned = 2 * Math.acos(Math.min(1, Math.abs(_q.copy(cam.quaternion).dot(prev.quat))));
      const cut = sim ? moved / Math.max(dt, 1 / 240) > 3000 || turned > 0.6 : isCut(moved, turned, ride.speed, dt);   // (a Sim glide may cover a lot of ground a frame)
      if (prev.id !== ride.id || prev.cabin !== !!ride.cabin || cut) { active = false; this.stats.cuts++; }
    }
    const u = this.u, depth = stage.atmosphere?.u?.tDepth?.value;
    // Independent of road speed: a car can stand still with only its rear
    // wheels turning, or drive past a stationary observer. No temporal replay
    // across a camera cut, boarding, or an idle tab resuming.
    const stable = prev && prev.id === (ride?.id ?? null) && prev.cabin === !!ride?.cabin &&
      !isCut(_v.copy(cam.position).sub(prev.pos).length(),
        2 * Math.acos(Math.min(1, Math.abs(_q.copy(cam.quaternion).dot(prev.quat)))), ride?.speed, dt);
    const wheelStrength = stable && depth && !stage.under && !cam.isOrthographicCamera
      ? MOTION_BLUR_LEVELS[this.level] : 0;
    const profile = ride?.cabin ? RIDE_PROFILES.car.cabin : RIDE_PROFILES.car.chase;
    this.stats.wheels = this.wheels.render(renderer, cam, depth, dt, profile.exposure, wheelStrength);
    this.needsSwap = !!depth && (active || this.stats.wheels > 0);
    this.stats.frames++; this.stats.gain = this.gain; this.stats.kind = ride?.kind ?? null;
    if (!this.needsSwap) { this.stats.scale = 0; this.remember(cam, ride); return; }
    this.stats.active++;
    u.tDiffuse.value = readBuffer.texture; u.tDepth.value = depth;
    u.invProjection.value.copy(cam.projectionMatrixInverse);
    u.camRot.value.setFromMatrix4(cam.matrixWorld);
    const e = cam.projectionMatrix.elements; u.proj.value.set(e[10], e[14]);
    u.delta.value.copy(prev.pos).sub(cam.position);
    // the world: previous projection × previous rotation, partly stabilised (rot) toward this frame's
    _q.copy(cam.quaternion).slerp(prev.quat, view?.rot ?? 0);
    u.prevWorld.value.multiplyMatrices(prev.proj, _m.makeRotationFromQuaternion(_q).invert());
    const box = active && ride.box;
    if (box) {
      // camera-relative → the vehicle's frame now; the vehicle's frame → the previous camera's clip space
      u.rideInv.value.copy(this.rideM).invert().multiply(_m.makeTranslation(cam.position.x, cam.position.y, cam.position.z));
      _m.compose(prev.pos, prev.quat, _v.set(1, 1, 1)).invert();
      u.prevRide.value.multiplyMatrices(prev.proj, _m2.multiplyMatrices(_m, prev.ride));
      u.rideMin.value.copy(box.min); u.rideMax.value.copy(box.max); u.taper.value.set(ride.taper || 0, ride.taperZ || 0);
      _box.set(box.min, box.max).applyMatrix4(this.rideM);
      u.rideFar.value = _box.distanceToPoint(cam.position) + _box.getSize(_v).length() + 0.5;
      u.rideOn.value = 1;
    } else u.rideOn.value = 0;
    u.scale.value = active ? shutterScale(view.exposure, dt) * this.gain : 0;
    u.maxPx.value = active ? view.maxH * u.res.value.y : 0;
    this.stats.scale = u.scale.value;
    if (!this.renderToScreen && writeBuffer.depthTexture === depth) {
      // Low (no AA target): the buffer written next holds the very depth texture read here; drawing into it would
      // be a feedback loop. Blur into a colour-only target, then copy that over.
      const P = this.private ??= new THREE.WebGLRenderTarget(1, 1, { type: readBuffer.texture.type, depthBuffer: false });
      if (P.width !== writeBuffer.width || P.height !== writeBuffer.height) P.setSize(writeBuffer.width, writeBuffer.height);
      renderer.setRenderTarget(P); this.quad.render(renderer);
      this.copyQuad().material.uniforms.tDiffuse.value = P.texture;
      renderer.setRenderTarget(writeBuffer); this.copy.render(renderer);
    } else {
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      this.quad.render(renderer);
    }
    this.remember(cam, ride);
  }
  dispose() { this.wheels.dispose(); this.material.dispose(); this.quad.dispose(); this.private?.dispose(); this.copy?.material.dispose(); this.copy?.dispose(); }
}

/** Inserted after the scene/atmosphere pass; its program is compiled now, under the loading screen, not on first use. */
export function init(app) {
  const stage = app.stage, composer = stage?.composer;
  if (!composer || !stage.atmosphere) return;
  const pass = app.motionBlur = new MotionBlurPass(stage, { level: storedLevel(), sim: storedSim(), ride: m => currentRide(app, m) });
  const at = composer.passes.indexOf(stage.sceneTarget ? stage.scenePass : stage.atmosphere);
  composer.insertPass(pass, at >= 0 ? at + 1 : 1);
  const r = stage.renderer, t = new THREE.WebGLRenderTarget(1, 1, { type: stage.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
  const group = new THREE.Group();
  for (const m of [pass.material, ...(stage.sceneTarget ? [] : [pass.copyQuad().material])]) { const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; group.add(mesh); }
  // Compile the small depth-ID material along with the gather.
  group.add(new THREE.Mesh(g, pass.wheels.proxy(0).material));
  const prevT = r.getRenderTarget();
  r.setRenderTarget(t);
  const done = r.compileAsync(group, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
  r.setRenderTarget(prevT);
  done.catch(e => console.warn('[mvw] motion blur precompile deferred:', e.message)).finally(() => { t.dispose(); g.dispose(); });
}
