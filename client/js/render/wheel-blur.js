// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A short angular exposure of the *drawn* wheels. Reuse their geometry in a
// depth-tested mask that separates spokes, gaps and stationary brake hardware.
// One RG8 buffer when needed, no additional world or beauty render.
import * as T from 'three';

const LIMIT = 12;
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Angular speed is measured before any modulo operation, so a full revolution
// between frames is not mistaken for a stop. Slip/burnouts need not follow v.
export function arcExposure(omega, radius, shutter, strength) {
  if (!Number.isFinite(omega) || Math.abs(omega) > 400 || !(radius > 0 && shutter > 0 && strength > 0)) return 0;
  const gate = smooth(1.6, 9, Math.abs(omega) * radius);
  return Math.sign(omega) * Math.min(1.65, Math.abs(omega) * shutter * gate) * strength;
}

const vertexShader = `precision highp float;
in vec3 position;
#ifdef FIXED_JAW
in float castingLayer;
flat out float layer;
#endif
out float localX;
uniform mat4 projectionMatrix,viewMatrix,modelMatrix;
void main(){
  localX=position.x;
#ifdef FIXED_JAW
  layer=castingLayer;
#endif
  gl_Position=projectionMatrix*(viewMatrix*(modelMatrix*vec4(position,1.0)));
}`;
const fragmentShader = `precision highp float;
precision highp sampler2D;
uniform sampler2D sceneDepth;
uniform float id,opening,frontPlane,brakeId;
uniform mat4 projectionMatrix;
in float localX;
#ifdef FIXED_JAW
flat in float layer;
#else
const float layer=0.;
#endif
out vec4 mask;
void main(){
  float visible=texelFetch(sceneDepth,ivec2(gl_FragCoord.xy),0).r;
  // Allow resolve rounding at AA edges, never a silhouette-sized depth bias.
  float eps=4e-7+min(5e-5,.95*fwidth(gl_FragCoord.z));
  bool matchDepth=visible<1.0 && abs(visible-gl_FragCoord.z)<=eps;
  if(brakeId>0.){
    // MAX preserves the visible wheel in R even when the casting is hidden by
    // a spoke. G is the complete fixed footprint, not a hole in the shutter.
    // The inboard bank is behind an opaque rotor. It can contribute
    // when actually visible, but never fill in a covered outboard pixel.
    mask=vec4(matchDepth?32.+brakeId:0.,localX>0.?brakeId+layer:0.,0.,0.)/255.;
    return;
  }
  if(opening>.5){
    if(visible<gl_FragCoord.z)discard;
    // With an original one-piece car the jaw belongs to the chassis.
    // Mark only the interior of the wheel well, not distant scenery.
    // Every visible rolling fragment will replace this tag in the next draw.
    if(opening>1.5 && visible-gl_FragCoord.z<abs(projectionMatrix[3].z)*.14*gl_FragCoord.w*gl_FragCoord.w){
      mask=vec4((32.+id)/255.,0.,0.,1.);
      return;
    }
  }else if(!matchDepth)discard;
  float face=opening<.5 && localX>frontPlane?16.:0.;
  mask=vec4((id+face)/255.,0.,0.,1.);
}`;

// Camera-space Rodrigues rotation, projected at each tap. A viewed ellipse
// stays elliptical even when banked or steered. Pivot is different at every
// axial depth. Advance by a complex multiply instead of trig in the loop.
export function wheelShader(samples) {
  const taps = samples >= 14 ? 32 : samples >= 10 ? 22 : 16;
  return `
uniform int wheelCount;
uniform vec4 hub[${LIMIT}],axle[${LIMIT}],wheelLens;
uniform sampler2D wheelMask;
uniform float halfWidth[${LIMIT}];
vec3 wheelClip(vec3 p){
  return vec3(wheelLens.xy*p.xy-wheelLens.zw*p.z,-p.z);
}
vec4 exposeWheel(int k,vec4 center,float d) {
  vec4 p=invProjection*vec4(vUv*2.0-1.0,d*2.0-1.0,1.0);
  vec3 q=p.xyz/p.w, a=axle[k].xyz;
  // Project the recessed rotor and open gaps onto the same spoke plane.
  // Without this, concave spokes leave sharp seams at changes in depth.
  vec3 ray=normalize(q);
  float incidence=-dot(a,ray);
  if(incidence>.22){
    vec3 face=hub[k].xyz+a*(.735*halfWidth[k]);
    vec3 hit=ray*(-dot(face,a)/incidence);
    float rf=length(hit-face)/axle[k].w;
    float blend=smoothstep(.22,.46,incidence)*(1.-smoothstep(.76,.86,rf));
    q=mix(q,hit,blend);
  }
  vec3 offset=q-hub[k].xyz;
  vec3 radial=offset-a*dot(offset,a);
  vec3 tangent=cross(a,radial);
  float r=length(radial)/axle[k].w;
  float angle=hub[k].w*smoothstep(.045,.22,r);
  vec3 C=wheelClip(q-radial),U=wheelClip(radial),V=wheelClip(tangent);
  float pixels=abs(angle)*length((V.xy-(vUv*2.0-1.0)*V.z)*(.5*res))/max(.001,-q.z);
  if(pixels<.7)return center;
  int n=int(clamp(ceil(pixels*.89),4.,${taps}.));
  float stepA=angle/float(n);
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float start=-.5*angle+j*stepA;
  vec2 sc=vec2(cos(start),sin(start)),turn=vec2(cos(stepA),sin(stepA));
  // R: hub number + 0 (opening/rotor), 16 (spoke), 32 (visible jaw).
  // G identifies the stationary casting even at a currently covered pixel.
  ivec2 mark=ivec2(texelFetch(wheelMask,ivec2(gl_FragCoord.xy),0).rg*255.+.5);
  bool fixedHere=mark.x>=32 || (mark.x>=16 && (mark.y&15)==k+1 && incidence>.25);
  vec3 sum=vec3(0.),jawColor=vec3(0.),back=vec3(0.);
  float total=0.,windows=0.,jawSamples=0.;
  for(int i=0;i<${taps};i++){
    if(i>=n)break;
    vec3 clip=C+sc.x*U+sc.y*V;
    sc=turn.x*sc+turn.y*vec2(-sc.y,sc.x);
    vec2 s=.5+.5*clip.xy/max(.001,clip.z);
    if(any(lessThan(s,vec2(0)))||any(greaterThanEqual(s,vec2(1))))continue;
    ivec2 sampleId=ivec2(texelFetch(wheelMask,ivec2(s*vec2(textureSize(wheelMask,0))),0).rg*255.+.5);
    int tag=sampleId.x;
    if((tag&15)!=k+1)continue;
    vec3 c=textureLod(tDiffuse,s,0.).rgb;
    if(tag>=32){
      // Never smear caliper paint onto a passing disc or the road.
      if(!fixedHere)continue;
      float weight=1./(0.035+abs(float(i)+j-float(n)*.5)/float(n));
      if(mark.y==sampleId.y){jawColor+=c*weight;jawSamples+=weight;}
    }
    if(fixedHere && (tag&16)==0){windows+=1.;back+=c;}
    else sum+=c;
    total+=1.;
  }
  if(windows>0.){
    // A spoke always wins at a covered shutter sample. Reveal the fixed
    // surface only for the remaining time, without rotating its colour.
    vec3 fixedColor=mark.x>=32?center.rgb:
      (jawSamples>0.?jawColor/jawSamples:back/windows);
    // Do not erase the raised wordmark as spokes pass over it. Only
    // recover matching paint / hardware; a wholly hidden glyph uses
    // the local exposure rather than an unlit, glowing white stamp.
    if(mark.x<32 && jawSamples==0. && mark.y>=16){
      float light=max(max(fixedColor.r,fixedColor.g),fixedColor.b);
      fixedColor=vec3(light*(mark.y<32?1.35:mark.y<48?.035:.35));
    }
    sum+=fixedColor*windows;
  }
  return vec4(mix(center.rgb,sum/max(total,1.),smoothstep(.7,2.5,pixels)*min(1.,total*.5)),center.a);
}
`;
}

export class WheelBlur {
  constructor(uniforms, quality) {
    const vectors = () => Array.from({length: LIMIT}, () => new T.Vector4());
    this.u = Object.assign(uniforms, {
      wheelCount: { value: 0 }, wheelMask: { value: null }, wheelLens: { value: new T.Vector4() },
      halfWidth: { value: new Float32Array(LIMIT) },
      hub: { value: vectors() }, axle: { value: vectors() },
    });
    this.limit = quality === 'low' ? 6 : quality === 'medium' ? 8 : LIMIT;
    this.group = new T.Group();
    this.group.name = 'Wheel shutter · visible surface IDs';
    this.geometry = new T.BufferGeometry();
    this.opening = new T.CircleGeometry(1, 48).rotateY(Math.PI / 2);
    this.draw = [];
    this.fill = [];
    this.brakes = [];
    this.previous = new WeakMap();
    this.items = [];
    this.frame = this.used = 0;
    this.clearColor = new T.Color();
    this.pose = new T.Matrix4();
    this.center = new T.Vector3();
    this.axis = new T.Vector3();
    this.visible = [];
    this.depth = { value: null };
  }

  // Stable record, never the instancing slot (batches reorder every frame).
  // Source can also be a service vehicle's individual, animated wheel nodes.
  track(record, mesh, base, radius, spin, jaw = null) {
    if (!record || !mesh || spin == null) return;
    const item = this.items[this.used++] ??= { angles: new Float64Array(4) };
    item.record = record;
    item.mesh = mesh;
    item.jaw = jaw;
    item.base = base;
    item.radius = radius;
    for (let i = 0; i < 4; i++) item.angles[i] = typeof spin === 'number' ? spin : spin[i]?.spin;
  }

  proxy(i, list = this.draw) {
    const opening = list === this.fill;
    const fixed = list === this.brakes;
    if (!list[i]) {
      const material = new T.RawShaderMaterial({
        defines: fixed ? { FIXED_JAW: 1 } : {},
        name: 'WheelShutterMask', glslVersion: T.GLSL3, vertexShader, fragmentShader,
        uniforms: { sceneDepth: this.depth, id: { value: fixed ? 0 : i + 1 }, opening: { value: Number(opening) },
          brakeId: { value: fixed ? i + 1 : 0 }, frontPlane: { value: 0 } },
        depthTest: false, depthWrite: false, side: T.DoubleSide,
      });
      if (fixed) {
        material.blending = T.CustomBlending;
        material.blendEquation = T.MaxEquation;
        material.blendSrc = material.blendDst = T.OneFactor;
      }
      const m = new T.Mesh(this.geometry, material);
      m.frustumCulled = m.matrixAutoUpdate = false;
      list[i] = m;
      m.visible = false;
      m.renderOrder = opening ? -1 : fixed ? 1 : 0;
      this.group.add(m);
    }
    return list[i];
  }

  select(cam, dt, shutter, strength) {
    const { pose, center, axis, visible, u } = this;
    const proj = cam.projectionMatrix.elements;
    const res = u.res.value;
    u.wheelLens.value.set(proj[0], proj[5], proj[8], proj[9]);
    this.frame++;
    let count = 0;
    const length = this.used;
    this.used = 0;
    for (let k = 0; k < length; k++) {
      const item = this.items[k], { record, mesh, radius, angles, base, jaw } = item;
      item.record = item.mesh = item.jaw = null;
      if (!strength || !mesh.visible || mesh.parent?.visible === false) continue;
      let p = this.previous.get(record);
      if (!p) {
        p = { angles: new Float64Array(4), rate: new Float32Array(4), frame: -1 };
        this.previous.set(record, p);
      }
      const fresh = p.frame !== this.frame - 1 || !(dt > 0 && dt < .25);
      p.frame = this.frame;
      for (let i = 0; i < 4; i++) {
        const omega = fresh ? 0 : (angles[i] - p.angles[i]) / dt;
        p.angles[i] = angles[i];
        if (!Number.isFinite(omega) || Math.abs(omega) > 400 || Math.abs(omega) * radius < 1.6) {
          p.rate[i] = 0;
          continue;
        }
        const last = p.rate[i];
        p.rate[i] = last * omega <= 0 ? omega : last + (omega - last) * (1 - Math.exp(-dt / .045));
        const arc = arcExposure(p.rate[i], radius, shutter, strength);
        if (!arc) continue;
        let geometry;
        if (mesh.isInstancedMesh) {
          if (base + i >= mesh.count) continue;
          mesh.getMatrixAt(base + i, pose);
          pose.premultiply(mesh.matrixWorld);
          geometry = mesh.geometry;
        } else {
          const wheel = mesh.children.find(m => m.name === serviceWheels[i]);
          if (!wheel) continue;
          pose.copy(wheel.matrixWorld);
          geometry = wheel.geometry;
        }
        center.setFromMatrixPosition(pose).applyMatrix4(cam.matrixWorldInverse);
        const z = -center.z;
        if (z < radius || Math.abs(center.x * proj[0] - z * proj[8]) > z + radius * (1 + proj[0]) ||
            Math.abs(center.y * proj[5] - z * proj[9]) > z + radius * (1 + proj[5])) continue;
        const px = .5 * res.y * proj[5] * radius / z;
        if (px < 10 || px * Math.abs(arc) < 1.25) continue;
        axis.setFromMatrixColumn(pose, 0).transformDirection(cam.matrixWorldInverse);
        // Prefer large near-side wheels when a number of cars share the frame.
        const facing = -axis.dot(center) / center.length();
        const score = px * (mesh.isInstancedMesh ? 1 + .65 * facing : 1);
        if (count === this.limit && score <= visible[count - 1].score) continue;
        const slot = count < this.limit ? count++ : count - 1;
        const entry = visible[slot] ?? { matrix: new T.Matrix4(), center: new T.Vector4(), axis: new T.Vector4() };
        let j = slot;
        while (j && score > visible[j - 1].score) { visible[j] = visible[j - 1]; j--; }
        visible[j] = entry;
        entry.geometry = geometry;
        entry.jaw = jaw;
        entry.index = i;
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        entry.half = geometry.boundingBox.max.x;
        entry.aperture = facing > .32 && mesh.isInstancedMesh ? radius * .845 : 0;
        entry.matrix.copy(pose);
        entry.center.set(center.x, center.y, center.z, arc);
        entry.axis.set(axis.x, axis.y, axis.z, radius);
        entry.score = score;
      }
    }
    return count;
  }

  render(renderer, cam, depth, dt, shutter, strength) {
    const { u, group } = this;
    const count = this.select(cam, dt, shutter, strength);
    u.wheelCount.value = count;
    if (!count) return 0;
    const res = u.res.value;
    const mask = this.target ??= new T.WebGLRenderTarget(res.x, res.y, {
      format: T.RGFormat, depthBuffer: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter,
    });
    mask.setSize(res.x, res.y);
    this.depth.value = depth;
    u.wheelMask.value = mask.texture;
    for (let i = 0; i < count; i++) {
      const e = this.visible[i], m = this.proxy(i);
      m.visible = true;
      m.matrix.copy(e.matrix);
      m.matrixWorldNeedsUpdate = true;
      m.geometry = e.geometry;
      m.material.uniforms.frontPlane.value = e.jaw?.userData.frontPlane ?? .38 * e.half;
      u.halfWidth.value[i] = e.half;
      if (e.aperture) {
        const fill = this.proxy(i, this.fill);
        fill.geometry = this.opening;
        // Original castings may be baked into the chassis, not a separate mesh.
        fill.material.uniforms.opening.value = e.jaw ? 1 : 2;
        const plane = .80 * e.half;
        fill.matrix.copy(e.matrix).multiply(this.pose.makeTranslation(plane, 0, 0))
          .scale(this.axis.set(1, e.aperture, e.aperture));
        fill.matrixWorldNeedsUpdate = fill.visible = true;
      }
      if (e.jaw) {
        const jaw = this.proxy(i, this.brakes);
        e.jaw.getMatrixAt(e.index, jaw.matrix);
        jaw.matrix.premultiply(e.jaw.matrixWorld);
        jaw.geometry = e.jaw.geometry;
        jaw.matrixWorldNeedsUpdate = jaw.visible = true;
      }
      u.hub.value[i].copy(e.center);
      u.axle.value[i].copy(e.axis);
    }
    const auto = renderer.autoClear, alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearColor);
    try {
      renderer.setRenderTarget(mask);
      renderer.setClearColor(0, 0);
      renderer.autoClear = false;
      renderer.clear(true, false, false);
      renderer.render(group, cam);
    } finally {
      renderer.autoClear = auto;
      renderer.setClearColor(this.clearColor, alpha);
      for (let i = 0; i < count; i++) {
        const m = this.draw[i];
        if (this.fill[i]) this.fill[i].visible = false;
        m.visible = false;
        m.geometry = this.geometry; // borrowed: never retain/dispose a swapped car
        if (this.brakes[i]) {
          this.brakes[i].visible = false;
          this.brakes[i].geometry = this.geometry;
        }
        this.visible[i].geometry = this.visible[i].jaw = null;
      }
    }
    return count;
  }
  dispose() {
    this.target?.dispose();
    this.geometry.dispose();
    this.opening.dispose();
    this.group.children.forEach(m => m.material.dispose());
  }
}

const serviceWheels = ['Wheel_Front_L','Wheel_Front_R','Wheel_Rear_L','Wheel_Rear_R'];
