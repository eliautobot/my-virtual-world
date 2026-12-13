// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The traffic renderer sorts car IDs into batches every frame. Keep dents
// by ID, then remap the nearest instances to a small shader uniform list.
// No cloned geometry, decals, extra draws, shadow passes or impact-time loads.
import * as THREE from 'three';

export const DENT_SECONDS = 90;
const MAX = 4;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export function dentFrame(c, r, h, reverse = false) {
  // Simulation +X forward, model +Z forward.
  const a = Math.cos(c.yaw),
    b = Math.sin(c.yaw),
    dx = h.x - c.x,
    dz = h.z - c.z;
  let x = -b * dx - a * dz,
    z = a * dx - b * dz;
  const nx = (-b * h.nx - a * h.nz) * (reverse ? -1 : 1),
    nz = (a * h.nx - b * h.nz) * (reverse ? -1 : 1);
  const side = Math.abs(nx) > Math.abs(nz);
  if (side) x = Math.sign(nx) * r.halfWidth;
  else z = Math.sign(nz) * r.halfLength;
  return {
    x: clamp(x, -r.halfWidth, r.halfWidth),
    y: clamp(h.y - (c.y || 0), 0.38, r.height * 0.68),
    z: clamp(z, -r.halfLength, r.halfLength),
    nx: side ? Math.sign(nx) : 0,
    nz: side ? 0 : Math.sign(nz),
  };
}

export class BodyDamage {
  constructor() {
    this.count = { value: 0 };
    this.dents = { value: new Float32Array(4 * MAX) };
    this.axes = { value: new Float32Array(4 * MAX) };
  }
  begin() {
    this.count.value = 0;
  }
  write(idx, marks, now) {
    for (const m of marks) {
      if (this.count.value >= MAX) return;
      const strength = m.power * clamp((m.end - now) / 4, 0, 1);
      if (strength < 0.015) continue;
      const o = this.count.value++ * 4;
      this.dents.value.set([m.x, m.y, m.z, idx], o);
      this.axes.value.set([m.nx, m.nz, strength, m.scrape ? 1 : 0], o);
    }
  }
  bind(mat) {
    const base = mat.onBeforeCompile,
      key = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => key + '-impact-v1';
    mat.onBeforeCompile = (sh, renderer) => {
      base.call(mat, sh, renderer);
      sh.uniforms.uStrikeN = this.count;
      sh.uniforms.uStrike = this.dents;
      sh.uniforms.uAxis = this.axes;
      sh.vertexShader =
        `
 uniform int uStrikeN;
 uniform vec4 uStrike[4],uAxis[4];
 varying vec4 vBruise;
 ` +
        sh.vertexShader.replace(
          '#include <project_vertex>',
          `
 vBruise=vec4(0.);
 for(int slot=0;slot<4;slot++){
  if(slot>=uStrikeN)break;
  vec4 contactPt=uStrike[slot];
  if(contactPt.w!=float(gl_InstanceID))continue;
  vec4 strike=uAxis[slot];
  vec3 axis=vec3(strike.x,0.,strike.y);
  vec3 d=transformed-contactPt.xyz;
  float along=dot(d,vec3(-axis.z,0.,axis.x));
  vec3 space=vec3(along/(.49+.52*strike.z+.43*strike.w),d.y/(.25+.36*strike.z),dot(d,axis)/(.41+.15*strike.z));
  float k=max(0.,1.-dot(space,space))*strike.z;
  float crush=k*k*(1.-strike.w*.76);
  transformed-=axis*.19*crush;
  transformed.y-=.044*crush;
  if(k>vBruise.w)vBruise=vec4(along,d.y,space.z,k);
 }
 #include <project_vertex>`
        );
      sh.fragmentShader =
        'varying vec4 vBruise;\n' +
        sh.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
 if(vBruise.w>.008){
   float w=vBruise.w;
   vec2 st=vBruise.xy;
   float a=st.y+st.x*.073+.014*sin(st.x*13.4);
   float ridge=abs(fract(a*35.2)-.5);
   float flakes=fract(sin(dot(floor(st*vec2(42.,170.)),vec2(17.13,33.54)))*3524.12);
   float score=(1.-smoothstep(.042,.167,ridge))*(1.-smoothstep(.03,.20,abs(a)));
   float chip=smoothstep(.42,1.,w)*smoothstep(.30,.85,flakes)*(.32+score*.68);
   outgoingLight*=1.-w*(.47+.18*flakes);
   outgoingLight=mix(outgoingLight,vec3(.18,.165,.15)+outgoingLight*.34,clamp(chip+score*w*(.56+.45*flakes),0.,.92));
 }
 #include <opaque_fragment>`
        );
    };
  }
}
