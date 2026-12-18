// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One continuous wave surface: offshore spectral waves feed a local wet/dry shallow-water solver. There is no
// independent depth-contour wave train, painted crest, or timed shoreline foam strip.
import * as THREE from 'three';
import { GU } from './scene.js';
import { SunTransport } from './sun-transport.js';
import { caustics, marine } from './reef-light.js';
import { microRelief } from './reef-relief.js';
import { geology, sediment } from './seabed.js';
import { bedForm } from './bed-form.js';
import { seaState } from './ocean-fft.js';
import { WATER_GLSL, waterOutput } from './water-optics.js';
import { MARKS_U, MARKS_GLSL, hullsUpdate } from './water-marks.js';
import { waveHeight, OCEAN_WAVE_LENGTH } from './water-state.js';
import { BATHY_GLSL, CALM } from './water-bathymetry.js';
import { ShallowWater, COAST_GLSL, oceanFieldGLSL } from './water-shallows.js';
import { RIPPLE_U, RIPPLE_GLSL } from './water-disturbances.js';
import { WaterDepthAtlas } from './water-depth-atlas.js';
export { CALM, CALM_N, CALM_FADE, CALM_SWELL, setCalm, calmAt } from './water-bathymetry.js';
export { waveHeight } from './water-state.js';
export const SWASH_GLSL = BATHY_GLSL; // compatibility name; now bathymetry only, no separate surf oscillator
// Use the existing mipmapped foam atlas. Trace two short overlapping
// packets through the local velocity rather than sliding a pattern with
// global time. New coordinates enter at zero weight, even on a reversal.
const SURF_LACE=/* glsl */`
float surfPacket(vec2 p,vec2 v,float t,float lod,float cover){
  vec2 offset=fract(floor(t)*vec2(.618034,.414214));
  // Keep the larger, torn rafts legible after the individual cells
  // mip out. Offset locally, never rescale absolute world coordinates.
  vec2 q=(p-v*(fract(t)-.5)*1.35)/19.+offset;
  vec4 raft=textureLod(uFoamTex,q,lod);
  vec2 eddy=raft.ba-.5;
  vec4 web=textureLod(uFoamTex,mat2(.6,.8,-.8,.6)*q*2.1+.22*eddy,lod+1.07);
  vec4 fine=textureLod(uFoamTex,q*5.5+.19*web.ba,lod+2.46);
  float lather=dot(raft.ba,vec2(.26,.12))+dot(web.rgb,vec3(.15,.08,.16))
    +dot(fine.rgb,vec3(.11,.05,.07));
  return smoothstep(.52-.28*cover,.64-.28*cover,lather);
}
float surfLace(vec2 p,vec2 v,float tm,float px,float cover){
  float farMix=smoothstep(.14,.75,px);
  if(farMix>=1.)return cover;
  float t=tm/1.35+.16*sin(dot(p,vec2(.43,.23)));
  float lod=max(0.,log2(12.*max(px,.017*length(v))+.001));
  float a=surfPacket(p,v,t,lod,cover),b=surfPacket(p+vec2(2.,.3),v,t+.5,lod,cover);
  return mix(mix(b,a,.5-.5*cos(6.2831853*fract(t))),cover,farMix);
}
`;
const DECL=`uniform float uTime,uWaveH,uSurf;
uniform vec4 uWind;
uniform sampler2D uDepth,uDepthN,uDepthF;
uniform vec4 uDepthRect,uDepthRectN,uDepthRectF;
`;
// The analytic ocean's shortest buoyancy wave is almost 4 m. Add only
// sub-grid slopes: millimetres of wind chop should refract light but not
// lift a boat. Fixed world directions, variable energy: turning the wind
// never pivots a wave around the origin. Both optical paths filter each
// wavelength against their own footprint before taking the derivative.
function windPacket(wavelengths,angle) {
  const dir=wavelengths.map((_,i)=>angle+i*1.69+i*i*.047);
  const vec=values=>'vec4('+values.map(n=>n.toFixed(6)).join(',')+')';
  const k=wavelengths.map(l=>2*Math.PI/l);
  return `{
    const vec4 dx=${vec(dir.map(Math.cos))}, dz=${vec(dir.map(Math.sin))};
    const vec4 L=${vec(wavelengths)}, k=${vec(k)}, omega=${vec(k.map(n=>Math.sqrt(9.81*n)))};
    vec4 lead=max(vec4(0.),wind.x*dx+wind.y*dz);
    vec4 band=(.47+.61*lead*lead)*(1.-smoothstep(.13*L,.48*L,vec4(px)));
    vec4 phase=k*(p.x*dx+p.y*dz)-omega*uTime+vec4(2.1,.8,5.2,3.4);
    vec4 projected=band*cos(phase);
    sum+=vec2(dot(dx,projected),dot(dz,projected));
    // Horizontal orbital displacement advects the shorter crests.
    vec4 drift=projected*L;
    p-=.030*vec2(dot(dx,drift),dot(dz,drift));
  }`;
}
const shortSea=/* glsl */`
vec2 windChop(vec2 p,float px) {
  float speed=length(uWind.xz);
  vec2 wind=uWind.xz/max(.05,speed),sum=vec2(0.);
  ${windPacket([1.37,1.01,.89,1.16],.18)}
  ${windPacket([.69,.53,.78,.42],1.01)}
  ${windPacket([.262,.356,.204,.314],2.12)}
  if(px<.089) {
    ${windPacket([.134,.091,.162,.117],.58)}
  }
  return sum*(.055*smoothstep(.0,2.1,speed)+.022*smoothstep(2.,8.,speed));
}
`;

export class Ocean {
  constructor(seaLevel, normalMap, uSurf={value:1}, waves=null, {renderer=waves?.r,quality=waves?.n>=128?'high':waves?'medium':'low'}={}) {
    this.quality=quality;
    this.renderer=renderer;
    const blank=()=>{const t=new THREE.DataTexture(new Uint16Array(2),1,1,THREE.RGFormat,THREE.HalfFloatType);t.unpackAlignment=4;t.needsUpdate=true;return t;};
    this.depthTex=blank();this.depthTexN=blank();this.depthTexF=blank();
    this.depthAtlas=new WaterDepthAtlas();
    this.blankCoast=new THREE.DataTexture(new Float32Array(4),1,1,THREE.RGBAFormat,THREE.FloatType);this.blankCoast.needsUpdate=true;
    this.u={uWaveLength:{value:OCEAN_WAVE_LENGTH},uWaveH:{value:.575},uTime:GU.uTime,uWind:GU.uWind,uSurf,uNear:{value:new THREE.Vector2()},uDepth:{value:this.depthTex},uDepthRect:{value:new THREE.Vector4(0,0,1,0)},uDepthN:{value:this.depthTexN},uDepthRectN:{value:new THREE.Vector4(0,0,1,0)},uDepthF:{value:this.depthTexF},uDepthRectF:{value:new THREE.Vector4(0,0,1,0)},...MARKS_U,...CALM};
    this.waves=waves;
    Object.assign(this.u,this.depthAtlas.uniforms);
    if(renderer&&renderer.extensions.has('EXT_color_buffer_float')) this.coast=new ShallowWater(renderer,this.u,waves,{n:quality==='high'?448:quality==='medium'?256:160,size:quality==='high'?512:384});
    Object.assign(this.u,this.coast?.uniforms||{uCoast:{value:this.blankCoast},uCoastFoam:{value:this.blankCoast},uCoastRect:{value:new THREE.Vector4(0,0,1,1)},uCoastOn:{value:0}});
    this.probeField=this.coast||waves;
    this._surface(seaLevel);
  }
  _surface(seaLevel) {
    const fft=!!this.waves,hi=this.quality==='high';
    const field=DECL+BATHY_GLSL+COAST_GLSL+oceanFieldGLSL(fft)+(fft?'':shortSea)+RIPPLE_GLSL+'uniform float uWaterLevel;\n';
    // Identical FFT / Gerstner, shoreline, wake and ripple normals in
    // the visible surface and the photon transport pass.
    const normal=/* glsl */`
        vec2 slope=vec2(0),stretch=vec2(0);float caps=0.0;
        ${fft?'ocSurf(vOcSample,px,slope,stretch,caps);':'vec3 gn;float gc;gerstner(vOcSample,gn,gc);slope=-gn.xz/max(gn.y,.3);caps=smoothstep(.12,.32,gc);'}
        slope/=max(vec2(.35),vec2(1)+stretch);
        if(cw>0.001){
          // The coarse wet/dry grid owns the long surface, NOT the sub-grid wind ripples. Subtract its resolvable
          // band before adding detail; simply adding the offshore normal would double the large waves.
          float coarsePx=max(px,2.0*uCoastRect.w);
          ${fft?'vec4 cg=ocGradient(vOcSample,coarsePx);vec2 coarseSlope=cg.xy/max(vec2(.35),vec2(1)+cg.zw);':'vec3 cn;float cc;gerstnerFiltered(vOcSample,coarsePx,cn,cc);vec2 coarseSlope=-cn.xz/max(cn.y,.3);'}
          float rippleWet=smoothstep(.015,.3,depth)*mix(1.0,.35,swCalm(vOcP));
          vec2 rippleSlope=(slope-coarseSlope)*rippleWet;
          slope=mix(slope,coastSlope(vOcP)+rippleSlope,cw);
        }
        ${fft?'':`if(px<.66) {
          float exposed=smoothstep(.025,.32,depth)*(1.-.73*swCalm(vOcP));
          slope+=windChop(vOcP,px)*exposed*clamp(1.+gc*1.6,.65,1.35);
        }`}
        slope+=rippleAt(vOcP,uWaterLevel).gb*smoothstep(.02,.35,depth);
        float mkF,mkA;vec2 mkS;mkAt(vOcP,mkF,mkA,mkS);slope+=mkS;
        float bodyFoam=mkBody(vOcP,uWaterLevel,px,uTime,slope);
        vec3 waterNormal=normalize(vec3(-slope.x,1,-slope.y));
    `;
    const u=Object.assign(this.u,this.waves?.uniforms||{},RIPPLE_U,{uOcDay:GU.uDay,uWaterLevel:{value:seaLevel}});
    this.light=new SunTransport(this.renderer,this.quality,u,field+MARKS_GLSL,normal);
    const m=this.material=new THREE.MeshPhysicalMaterial({color:0xffffff,roughness:.08,metalness:0,ior:1.333,transparent:true,premultipliedAlpha:true,depthWrite:false,envMapIntensity:1});
    m.onBeforeCompile=sh=>{
      Object.assign(sh.uniforms,u);
      sh.vertexShader=field+`
        uniform vec2 uNear;varying vec3 vOPos;varying vec2 vOcP,vOcSample;varying float vOcH;
        `+sh.vertexShader.replace('#include <begin_vertex>',`
        vec3 wp=(modelMatrix*vec4(position,1.0)).xyz;
        float px=max(1.0,distance(wp.xz,uNear)*.032);
        float h=waterSurfaceHeight(wp.xz,px,vOcSample);
        h+=rippleAt(wp.xz,uWaterLevel).r*smoothstep(.02,.35,swDepth(wp.xz)+h);
        vec3 transformed=position+vec3(0,h,0);vOcP=wp.xz;vOcH=h;
        `).replace('#include <project_vertex>',`#include <project_vertex>
        vOPos=(modelMatrix*vec4(transformed,1.0)).xyz;`);
      sh.fragmentShader=field+WATER_GLSL+MARKS_GLSL+SURF_LACE+`
        uniform float uOcDay;varying vec3 vOPos;varying vec2 vOcP,vOcSample;varying float vOcH;
        `+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        if(mkDry(vOPos))discard;
        float od=swDepth(vOcP),depth=max(0.0,od+vOcH),px=length(fwidth(vOcP));
        float cw=coastWeight(vOcP);vec4 cs=coastState(vOcP);
        // On a dry cell eta follows the bed. Interpolating that elevation
        // over large radial triangles used to put strips of sea on grass.
        // Require a real wet column, independent of interpolated vertex height.
        float column=mix(max(od,0.),cs.a,cw);
        float support=smoothstep(.0015,.014,column);
        // Reconstruct sub-cell eddies in the whitewater only. The
        // coverage and depth below remain tied to the actual wet grid.
        vec2 drift=cs.gb*cw;
        vec2 warp=vec2(0.);
        if(cw>.001&&depth<5.&&px<1.2){
          vec2 q=.74*vOcP-.25*drift;
          warp=(vec2(waterNoise(q),waterNoise(vec2(q.y,-q.x)+3.6))-.5)
            *(1.-smoothstep(.18,1.2,px))*(1.-smoothstep(2.,5.,depth));
        }
        vec4 surf=cw>.001?coastSurf(vOcP+warp*min(.85,uCoastRect.w*.62)):vec4(0.);
        ${normal}
        float wEdge=support*smoothstep(0.,clamp(fwidth(depth)*.65,.006,.052),depth);
        // Foam comes from actual surface compression/current, never a separate phase or depth contour.
        float froude=length(cs.gb)/sqrt(shelfGravity(od,od)*max(depth,.06));
        float churn=clamp((froude-1.25)*.12,0.0,.22)*smoothstep(.03,.15,depth)*(1.0-smoothstep(2.0,4.0,depth));
        float roller=surf.a,sediment=surf.g*cw;
        churn=max(churn,max(surf.r,roller));
        float sigma=max(.08,${fft?'uOcRms':'uWaveH*.69'});
        float crest=smoothstep(-.15,.85,vOcH/sigma);
        float compression=max(0.0,${fft?'-stretch.x-stretch.y':'gc'});
        float fresh=${fft?'smoothstep(.16,.38,compression)*crest': 'smoothstep(.16,.38,gc)*crest'};
        float offshoreFoam=max(smoothstep(.035,.55,caps)*mix(.3,.85,crest),fresh*.85);
        // The camera-local solver ADDS breaking foam; entering its window must never erase existing whitecaps.
        // Its initially empty history (especially High's larger window) used to turn the detailed shore blank.
        // Beyond the wet/dry grid, estimate spilling from the same
        // filtered offshore crest. No static contour or second phase.
        if(cw<.999&&od>0.&&od<4.){
          // Use only the swell and wind samplers already bound by
          // ocSurf; avoid adding the tiny displacement band on phones.
          ${fft?`
          vec2 lod=max(vec2(0.),log2(max(px,1.)*uOcN/uOcL.xy));
          float peak=uOcAmp*(textureLod(uOcD0,vOcSample/uOcL.x,lod.x).y
            +textureLod(uOcD1,vOcSample/uOcL.y,lod.y).y*ocW(uOcL.y,px));`
          :'float peak=oceanDisplacement(vOcSample,max(px,1.)).y;'}
          float spill=smoothstep(.45,1.4,peak/max(sigma,.52*od))*smoothstep(.01,.18,od);
          spill*=.7+.3*smoothstep(.0,.12,compression);
          offshoreFoam=max(offshoreFoam,spill*(1.-cw)*(1.-smoothstep(1.,4.,od))*(1.-swCalm(vOcP)));
        }
        float wFoam=max(offshoreFoam,churn*cw);
        // Pattern size follows water depth, not the camera/window. History already advects foam with the current;
        // multiplying that current by global time here also caused a pattern jump when the window arrived.
        float shoreDetail=1.0-smoothstep(3.0,9.0,depth),foamScale=mix(.85,3.0,shoreDetail);
        vec2 foamP=mix(vOcSample,vOcP,shoreDetail)*foamScale;
        // Break up the wet front at scales smaller than a solver cell.
        // Distort only the fine pattern, never extend the wet mask on land.
        float grain=.5+warp.x;
        if(cw>.001&&depth<3.&&px<.95){
          foamP+=cw*shoreDetail*smoothstep(.0,.13,surf.r+surf.a)*(2.4*warp-.65*drift);
          float ripple=(.004+.034*grain*grain)*(1.-smoothstep(.08,.4,px));
          wEdge*=smoothstep(ripple*.58,ripple+.005,min(depth,column));
        }
        float lace=waterFoam(foamP,px*foamScale);
        wFoam*=.35+.65*lace;
        // Resolve the moving tongue and the leading ridge of the bore.
        // The return wash carries broken rafts of air further back to sea.
        float speed=length(cs.gb);
        float sheet=min(depth,column);
        float film=1.-smoothstep(.012,.085+.05*grain,sheet);
        // The shallow leading edge froths only when a bore or return
        // flow is moving through it. Calm, shallow water stays clear.
        float rim=film*smoothstep(.009,.025,sheet)*
          smoothstep(.055,.55,speed+.48*surf.r);
        float white=max(roller,max(rim,surf.r*.73));
        if(cw>.001&&white>.005){
          float patches=surfLace(vOcP+.25*warp,drift,uTime,px,white);
          float mass=clamp(white+.5*(patches-.5)+.48*(grain-.5),0.,1.);
          float lather=mix(.045+.79*patches,.63+.36*patches,mass);
          wFoam=max(wFoam,cw*smoothstep(.012,.36,white)*lather);
        }
        wFoam=max(wFoam,max(bodyFoam,mkFoam(vOcP,mkF,px,uTime,mkA,uWaterLevel)));
        float angle=max(abs(normalize(cameraPosition-vOPos).y),.22);
        float suspended=1.-exp(-sediment*depth*1.15/angle);
        float wBody=max(waterOpacity(depth,angle,0.0),max(wFoam*.98,mkA*.6));
        // Coverage of white bubbles and absorption by the water under
        // them are distinct. Avoid attenuating the white contribution twice.
        float aerated=cw*(1.-smoothstep(2.,5.,depth))*smoothstep(.0,.10,white+sediment);
        float clearBody=max(waterOpacity(depth,angle,0.),mkA*.6);
        wBody=mix(wBody,mix(mix(clearBody,1.,suspended),1.,wFoam),aerated);
        // Modest light transmission through raised, compressed crests makes volume readable without taller waves.
        float scatter=crest*smoothstep(.015,.18,compression)*smoothstep(2.0,10.0,depth);
        vec3 body=waterBody(depth,0.0)*(.9+.15*crest)+vec3(.008,.085,.07)*scatter;
        body=mix(body,vec3(.095,.36,.32),suspended);
        diffuseColor.rgb=mix(body,vec3(.9,.94,.95),mix(wFoam,wFoam/max(.001,wBody),aerated));
        `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=.065+min(px*.025,.14)+wFoam*.55;
        `).replace('#include <normal_fragment_maps>','normal=normalize((viewMatrix*vec4(waterNormal,0)).xyz);')
        .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
        totalEmissiveRadiance+=vec3(.1,.14,.15)*wFoam*(.08+.92*uOcDay);`);
      waterOutput(sh);
      sh.fragmentShader=sh.fragmentShader.replace('#include <dithering_fragment>','if(wEdge<.0001)discard;\n#include <dithering_fragment>');
      sh.fragmentShader=sh.fragmentShader.replace('#include <envmap_physical_pars_fragment>',THREE.ShaderChunk.envmap_physical_pars_fragment.replace('reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );',`reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );
      reflectVec.y=abs(reflectVec.y);`));
    };
    m.customProgramCacheKey=()=>`water-solver-v10-surf-${fft?hi?'high':'medium':'low'}`;withUnderside(m,'vOPos',true);
    this.mesh=new THREE.Mesh(radialGrid(hi?384:this.quality==='medium'?224:160,hi?0.72:this.quality==='medium'?1.05:1.5),m);
    this.mesh.position.y=seaLevel;this.mesh.renderOrder=1;this.mesh.receiveShadow=true;this.mesh.frustumCulled=false;this.mesh.onBeforeRender=hullsUpdate;
  }
  /** A depth map from the terrain worker ({ x0, z0, size, n, px }). */
  setDepth(m) {
    const which = m.id === 'depthN' ? 'N' : m.id === 'depthF' ? 'F' : '';
    this['depthTex' + which].dispose();
    // half floats (2026-10-03: the surf came out in steps from 4 cm depth steps): depth in metres, smooth; and the reef
    const t = new THREE.DataTexture(m.px, m.n, m.n, THREE.RGFormat, THREE.HalfFloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 4; t.needsUpdate = true;   // rows of n pairs of half floats, packed
    this['depthTex' + which] = t; this.u['uDepth' + which].value = t; this.u['uDepthRect' + which].value.set(m.x0, m.z0, m.size, m.n);
    this.depthAtlas.set(which==='N'?1:which==='F'?2:0,m);
    // (and kept here, for the boats: render/sea-probe.js feels the surf over the depth the sea is drawn with)
    const d = new Float32Array(m.n * m.n); let maxDepth = -Infinity,minDepth=Infinity;
    for (let i = 0; i < d.length; i++) { d[i] = THREE.DataUtils.fromHalfFloat(m.px[i * 2]); maxDepth = Math.max(maxDepth, d[i]);minDepth=Math.min(minDepth,d[i]); }
    // Lakes/hills far from the sea do not need a hidden coastal simulation. Probes still answer offshore queries.
    if (which === 'N' && this.coast) this.coast.enabled = maxDepth > -0.1 && minDepth < 18;
    (this.depthCPU ||= {})[which || 'W'] = { d, n: m.n, x0: m.x0, z0: m.z0, size: m.size };
  }
  /**
   * The water's depth at (x, z) as the sea's shaders read it (SWASH_GLSL swMap: the fine map round the camera, else the
   * wide one, else the whole island's; 50 beyond). Smooth border blending matches GLSL at every quality.
   */
  depthAt(x, z) {
    const D = this.depthCPU;
    if (!D) return null;
    const read = (M, u, v) => {
      const n = M.n, fi = Math.max(0, Math.min(n - 1.001, u * (n - 1))), fj = Math.max(0, Math.min(n - 1.001, v * (n - 1))), i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j, o = j * n + i;
      return (M.d[o] * (1 - a) + M.d[o + 1] * a) * (1 - b) + (M.d[o + n] * (1 - a) + M.d[o + n + 1] * a) * b;
    };
    const border = (u, v) => Math.min(u, v, 1-u, 1-v);
    const map = M => M ? [(x-M.x0)/M.size, (z-M.z0)/M.size] : null;
    const mix = (a,b,t) => a+(b-a)*t;
    const smooth = (a,b,x) => { const t=Math.max(0,Math.min(1,(x-a)/(b-a))); return t*t*(3-2*t); };
    const far = () => {const q=map(D.F);return q && border(...q)>=0 ? read(D.F,...q) : 50;};
    const wide = () => {const q=map(D.W);if(!q || border(...q)<=0)return far();const e=border(...q),v=read(D.W,...q);return e>=.06?v:mix(far(),v,smooth(0,.06,e));};
    const q=map(D.N);if(!q || border(...q)<=.02)return wide();
    const e=border(...q),v=read(D.N,...q);return e>=.08?v:mix(wide(),v,smooth(.02,.08,e));
  }
  /** Follow the camera (snapped, so the grid's vertices don't crawl) and set the waves for the weather. */
  update(camPos, weather) {
    const s = 4; this.mesh.position.x = Math.round(camPos.x / s) * s; this.mesh.position.z = Math.round(camPos.z / s) * s;
    this.u.uNear.value.set(camPos.x, camPos.z);
    const now = GU.uTime.value, dt = this._t === undefined ? 0 : Math.max(0, Math.min(0.1, now - this._t)); this._t = now;
    const want = waveHeight(weather || {});
    this.u.uWaveH.value += (want - this.u.uWaveH.value) * (1 - Math.exp(-dt / 2.5));
    if (this.waves) {
      // the sea for the weather, worked out again when the wind or the storm has changed (blended to over seconds)
      const w = weather || {}, wind = w.wind?.speed ?? 3, dir = w.wind?.dir ?? 0, storm = w.storm || 0, S = this._sea;
      if (!S || Math.abs(wind - S.wind) > 0.75 || Math.abs(Math.atan2(Math.sin(dir - S.dir), Math.cos(dir - S.dir))) > 0.25 || Math.abs(storm - S.storm) > 0.1) {
        this.waves.setSea(seaState({ wind, dir, storm, swellDir: -Math.PI / 2 }), S ? 8 : 0); this._sea = { wind, dir, storm };
      }
      this.waves.update(now, dt);
    }
    this.coast?.update(camPos, dt);
  }
  dispose() { this.light?.dispose(); this.coast?.dispose(); this.waves?.dispose(); this.depthAtlas.dispose(); this.material.dispose(); this.mesh.geometry.dispose(); for (const t of [this.depthTex,this.depthTexN,this.depthTexF,this.blankCoast]) t.dispose(); }
}

/** Fine rings through the surf, then progressively coarser out to the horizon. */
function radialGrid(segments = 128, step0 = 2) {
  const radii = [0]; let r = step0, step = step0;
  while (r < 30000) { radii.push(r); step *= r < 160 ? 1.021 : r < 500 ? 1.035 : 1.07; r += step; }
  const pos = [], idx = [];
  pos.push(0, 0, 0);
  for (let i = 1; i < radii.length; i++) for (let j = 0; j < segments; j++) { const a = j / segments * Math.PI * 2; pos.push(Math.cos(a) * radii[i], 0, Math.sin(a) * radii[i]); }
  const at = (i, j) => (i === 0 ? 0 : 1 + (i - 1) * segments + (j % segments));
  for (let j = 0; j < segments; j++) idx.push(0, at(1, j + 1), at(1, j));
  for (let i = 1; i < radii.length - 1; i++) for (let j = 0; j < segments; j++) { const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j), d = at(i + 1, j + 1); idx.push(a, b, d, a, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const uv = new Float32Array(pos.length / 3 * 2); for (let k = 0; k < pos.length / 3; k++) { uv[k * 2] = pos[k * 3] / 6; uv[k * 2 + 1] = pos[k * 3 + 2] / 6; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const nrm = new Float32Array(pos.length); for (let k = 1; k < nrm.length; k += 3) nrm[k] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setIndex(idx);
  return g;
}

/**
 * A water surface that can be seen from under it (2026-10-06: diving, the sky and the whole island showed through
 * the sea): drawn from both sides — from above (the camera above the water) its top as before, from under the water
 * (GU.uUnder, scene.js Stage.under) its underside: Snell's window overhead, the sky's light through a rippling surface,
 * and outside it the water's own colour mirrored back (total internal reflection), all into the water's fog. pos: the
 * material's world-position varying.
 */
export function withUnderside(material, pos, ocean = false) {
  // both sides in one pass: three draws a see-through two-sided material's back faces in a pass of their own, with the
  // winding flipped, so gl_FrontFacing there called the underside the top
  material.side = THREE.DoubleSide; material.forceSinglePass = true;
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    Object.assign(sh.uniforms, marine, { uUnder: GU.uUnder, uUnderCol: GU.uUnderCol, uUnderSky: GU.uUnderSky, uUwT: GU.uTime, uAbove: GU.uAbove, uUwVP: GU.uUwVP, uAboveOn: GU.uAboveOn });
    sh.fragmentShader = 'uniform vec4 uWetSun;\nuniform float uUnder, uUwT, uAboveOn;\nuniform vec3 uUnderCol, uUnderSky;\nuniform sampler2D uAbove;\nuniform mat4 uUwVP;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
  if (gl_FrontFacing == (uUnder > 0.5)) discard;   // from above its top; from under the water its underside
  if (uUnder > 0.5) {
    vec3 uwP = ${pos}, uwV = normalize(uwP - cameraPosition);
    float uwWin = smoothstep(0.64, 0.72, uwV.y);   // Snell's window: the world above, within ~48.6 degrees of straight up
    vec2 uwQ = uwP.xz * 3.2;
    // the surface's ripples from below: a moving web of bright lines (two warped wave trains crossing) over a softer swell
    float uwA = sin(uwQ.x * 2.3 + uUwT * 1.6 + sin(uwQ.y * 1.7 + uUwT) * 1.2), uwB = sin(uwQ.y * 2.1 - uUwT * 1.3 + sin(uwQ.x * 1.5 - uUwT * 0.8) * 1.2);
    float uwRip = pow(1.0 - abs(uwA + uwB) * 0.5, 6.0), uwSwell = 0.5 + 0.5 * sin((uwQ.x - uwQ.y) * 0.15 + uUwT * 0.6);
    // the world above (Stage.renderAbove), where the line of sight goes once the surface has bent it: refracted through
    // the wavy surface (water to air), so the whole sky down to the horizon fits in the window and the waves bend it;
    // tinted by the water, a faint web of light over it. Outside the window the water's own colour mirrored back.
    vec3 uwN = normalize(vec3(uwA * 0.07 + sin(uwQ.y * 0.35 + uUwT * 1.3) * 0.03, -1.0, uwB * 0.07 + cos(uwQ.x * 0.35 - uUwT * 1.1) * 0.03));
    ${ocean ? `
    // Use the actual local wave slope for both the edge of the sky
    // window and the sun glitter, not a static circle around the camera.
    uwN = -waterNormal;
    uwSwell = clamp(.5+.92*dot(waterNormal.xz,uWetSun.xz),.0,1.);
    uwRip = mix(.22,min(.93,3.1*length(waterNormal.xz)),smoothstep(.045,.47,uwV.y));
    uwWin = smoothstep(.623,.709,dot(uwV,-uwN));
    ` : ''}
    vec3 uwT = refract(uwV, uwN, 1.333);
    // (a line of sight bent past the edge of that image — toward the horizon behind — takes the rim's light: the water's
    // colour, brighter)
    vec3 uwRim = uUnderCol * 1.6, uwSky = uwRim;
    if (uAboveOn > 0.5 && dot(uwT, uwT) > 0.0) {
      vec4 uwClip = uUwVP * vec4(cameraPosition + uwT * 1000.0, 1.0);
      if (uwClip.w > 0.0) {
        vec2 uwUV = uwClip.xy / uwClip.w * 0.5 + 0.5, uwOut = max(max(-uwUV, uwUV - 1.0), 0.0);
        uwSky = mix(texture2D(uAbove, clamp(uwUV, vec2(0.002), vec2(0.998))).rgb, uwRim, smoothstep(0.0, 0.06, max(uwOut.x, uwOut.y)));
      }
    }
    vec3 uwSee = uwSky * uUnderSky * (0.94 + 0.12 * uwSwell + 0.3 * uwRip);   // (the web as bright as what it lights: dim at night)
    vec3 uwC = mix(uUnderCol * (1.0 + 0.22 * uwRip), uwSee, uwWin);
    ${ocean ? `
    float path = length(uwP-cameraPosition);
    vec3 sunRay = normalize(uWetSun.xyz - vec3(uwN.x,0.,uwN.z)*.41);
    float lobe = max(0.,dot(sunRay,uwV));
    float shimmer = .68+.25*uwSwell+.17*uwRip;
    vec3 halo=vec3(.34,.9,1.)*pow(lobe,11.)*.35 + vec3(1.,.97,.81)*
        (pow(lobe,126.)*.79 + pow(lobe,1350.)*4.3);
    vec3 surface=vec3(.07,.55,.75)*(.15+.56*uwRip+.14*uwSwell)*max(0.,uwV.y);
    uwC = mix(uUnderCol,uwC,exp(-.035*path))+
      (surface*(1.-uwWin)+halo*shimmer)*exp(-.051*path)*uWetSun.w;
    ` : ''}
    #ifdef TONE_MAPPING
    uwC = toneMapping(uwC);   // (drawn straight to the screen: the materials tone-map their own colours)
    #endif
    uwC = linearToOutputTexel(vec4(uwC, 1.0)).rgb;   // (into the output's colours, as three gives fogColor: drawn straight to the screen on Low and Medium)
    #ifdef USE_FOG
    uwC = mix(uwC, fogColor, smoothstep(fogNear, fogFar, vFogDepth) * 0.75);
    #endif
    gl_FragColor = vec4(uwC, 1.0);
  }`);
  };
  const key = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () => `${key ? key() : ''}|under`;
  return material;
}

/**
 * Things under the sea seen through it (the reference's clear tropical water): sunlight going down and the view coming
 * back up through the water lose their red first, then green — sand a metre down turns turquoise, deeper teal, then the
 * water's own blue-green — and the water's own glow fills in what the bottom loses. Applied to the lit colour of a
 * material's pixels below the sea (the ground, the rocks and corals, the fish); the sea's surface then adds its
 * reflection over them (Ocean, premultiplied).
 */
export function underwater(material, seaLevel, { clarity = 1, floor = false, coral = false } = {}) {
  const prev = material.onBeforeCompile;
  if(floor)material.userData.bedReach={value:0};
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    if (floor || coral) Object.assign(sh.uniforms, marine);
    if(coral){
      const surface=bedForm+'varying vec3 vReefRest; varying float vReefFoot;\n';
      sh.vertexShader='attribute float aReefFoot;\n'+surface+sh.vertexShader;
      sh.fragmentShader=surface+sh.fragmentShader;
    }
    if (floor) {
      sh.uniforms.uLavaClock=GU.uTime;
      sh.uniforms.uBedReach=material.userData.bedReach;
      sh.vertexShader=`uniform float uUwSea, uBedReach;
        varying float vLift;
        ${bedForm}
      `+sh.vertexShader.replace('#include <project_vertex>',`
        vLift=0.;
        if(uBedReach>0.){
          vec3 rest=(modelMatrix*vec4(transformed,1.)).xyz;
          vLift=sandOffset(rest,normal,cameraPosition,uUwSea,uBedReach);
          transformed.y+=vLift;
        }
        #include <project_vertex>`);
      // After the terrain's normal maps, before Standard's lights: sand,
      // silt and rock receive shadows and specular as actual materials.
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying float vLift;
          ${geology}
          ${sediment}`)
        .replace('#include <lights_physical_fragment>', `
          float bedEmber=0., bedSky=1.;
          if(uUnder>.5) {
            vec3 rest=vGPos-vec3(0.,vLift,0.);
            float dep=uUwSea-rest.y;
            float px=length(fwidth(vViewPosition));
            float cover=smoothstep(.09,.92,dep)*(1.-smoothstep(36.,61.,length(vViewPosition)));
            vec3 bedGradient=vec3(0.);
            if(cover>0.) {
              vec3 slope=normalize(transpose(mat3(viewMatrix))*vNormal);
              bedSky=openWater(vGPos);
              Bed bed=seabed(rest,slope,dep,px,bedSky,uLavaClock);
              diffuseColor.rgb=mix(diffuseColor.rgb,bed.colour,cover);
              // The land shader has already added gravel and grit to the
              // normal. Replace it below the surf, rather than embossing
              // dry grit a second time under the marine material.
              normal=normalize(mix(normal,normalize(vNormal),cover));
              bedGradient=mat3(viewMatrix)*bed.slope*cover;
              bedEmber=bed.ember*cover;
            }
            normal=bedNormal(normal,bedGradient);
          }
          #include <lights_physical_fragment>`);
    }
    sh.uniforms.uUwSea = { value: seaLevel }; sh.uniforms.uUwDay = GU.uDay; sh.uniforms.uUwK = { value: 1 / clarity }; sh.uniforms.uUnder = GU.uUnder;
    // (the pixel's place in the world from its place in the view: works whatever the material did to its vertices)
    sh.fragmentShader = (floor || coral ? caustics : '') + (coral ? microRelief : '') + 'uniform float uLavaClock, uUwSea, uUwDay, uUwK, uUnder;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
  {
    vec3 uwP = cameraPosition + transpose(mat3(viewMatrix)) * (-vViewPosition);
    float uwD = uUwSea - uwP.y;
    if (uwD > 0.0) {
      ${floor ? `if (uUnder > 0.5 && uwD > .7) {
        float uwRange = distance(cameraPosition, uwP);
        float beam = (1.0-smoothstep(7.0,26.0,uwRange))*smoothstep(.7,2.4,uwD);
        float sky = bedSky;
        outgoingLight *= .27 + .73*sky;
        if (beam > .001 && sky > .01) {
          float focus = reefSun(uwP);
          outgoingLight *= 1.0 + beam*uWetSun.w*sky*exp(-uwD*.042)*1.08*focus;
        }
      }` : ''}
      ${coral ? `
      // Preserve polyp colour at diving distance. Project wandering grooves
      // in three dimensions; the older brain corals have no texture coords.
      vec3 q=vReefRest*15.+.42*sin(vReefRest.yzx*7.);
      vec3 wn=transpose(mat3(viewMatrix))*normal;
      vec2 textureBed=calyx(vReefRest,smoothstep(.05,.17,diffuseColor.g-diffuseColor.b),true);
      vec3 polyp=reliefNormal(normal,-vViewPosition,textureBed.x);
      // Keep each colony's growth tips, rock base and calyx pigments distinct.
      vec3 base=diffuseColor.rgb;
      float foot=1.-smoothstep(5.,13.,length(vViewPosition));
      if(vReefFoot>.5 && foot>0.){
        vec4 u,v,cut,lip;
        vec4 layer=rockFold(uwP,u,v,cut,lip);
        vec4 z=axisAt(uwP,vec3(.22,1.,.17));
        vec4 chip=stratum(u*9.3+z*4.,v*7.81+z*11.6+.68*lip);
        vec4 shells=stratum(u*31.+v*15.,z*42.+v*36.+.51*chip);
        vec3 g=layer.xyz+.011*chip.xyz+.003*shells.xyz;
        wn=normalize(wn-foot*(g-wn*dot(g,wn))*.82);
        base*=1.+foot*(.28*chip.w+.28*shells.w+.22*lip.w-.49*cut.w);
        textureBed=vec2(0.,1.);
      }else wn=transpose(mat3(viewMatrix))*polyp;
      normal=mat3(viewMatrix)*wn;
      float band=dot(sin(q),cos(q.yzx));
      float aa=clamp(fwidth(band),.02,1.5);
      float channel=smoothstep(.04,.41+aa,abs(band));
      float lip=exp(-13.*pow(abs(abs(band)-.52),2.));
      // Calyx already resolves the fine relief. Do not add a second
      // layer of unfiltered stipples over it or the stone beneath it.
      float relief=mix(.82,1.,channel)+lip*.13;
      float pigment=max(base.r,max(base.g,base.b))-min(base.r,min(base.g,base.b));
      float detail=(1.-vReefFoot)*(1.-smoothstep(.18,.86,aa))*smoothstep(.026,.14,pigment);
      float sunlight=.11+uWetSun.w*openWater(uwP)*(.33+.77*max(0.,dot(wn,uWetSun.xyz)));
      float distanceFade=1.-smoothstep(6.,19.,length(vViewPosition));
      float net=distanceFade>0.?reefSun(uwP)*distanceFade:0.;
      vec3 colony=base*mix(.9,relief,detail)*textureBed.y+detail*vec3(.061,.035,.019)*lip;
      outgoingLight=(outgoingLight*.46+colony*sunlight*.67)*(1.+.74*net);
      ` : ''}
      vec3 uwV = normalize(cameraPosition - uwP);
      // the light down from the surface, and the view back: up through the surface, or (the camera under water) straight
      // to the eye (uUwK < 1: things that should keep their colours, the reefs' corals)
      float uwPath = (uwD + (uUnder > 0.5 ? 0.6 * distance(cameraPosition, uwP) : uwD / max(uwV.y, 0.15))) * uUwK;   // (clear water: 2026-10-06)
      vec3 uwT = exp(-vec3(0.20, 0.038, 0.022) * uwPath);
      ${floor?`// A short return path preserves warm shell and mineral highlights.
      if(uUnder>.5)uwT.r=mix(uwT.r,exp(-.135*uwPath),1.-smoothstep(2.,7.,length(vViewPosition)));`:''}
      outgoingLight = outgoingLight * uwT + vec3(0.002, 0.07, 0.085) * (0.12 + 0.88 * uUwDay) * (1.0 - uwT);
      ${floor||coral?`
      if(uUnder>.5) {
        vec3 n=transpose(mat3(viewMatrix))*normal;
        vec3 spill=colonyLight(uwP,n);
        outgoingLight*=mix(vec3(1.),vec3(.81,1.07,.81),uProvince.x);
        outgoingLight+=spill*(diffuseColor.rgb*1.73+.038);
        // The same near-field lamp reveals relief on night dives.
        float beam=headlamp(uwP)*(1.-smoothstep(16.,32.,uwD));
        outgoingLight+=diffuseColor.rgb*vec3(1.02,.92,.77)*beam*(.15+.89*max(0.,dot(n,normalize(uLampOrigin-uwP))));
      }`:''}
      ${floor ? `if (uUnder > .5 && uwD>16.) {
        float abyss=smoothstep(16.,54.,uwD);
        // At depth the lamp travels to the bed and back, not down
        // from the surface. Keep relief visible even in reflected light.
        vec3 wn=transpose(mat3(viewMatrix))*normal;
        float rim=.5+.5*dot(wn,vec3(.51,.73,-.45));
        vec3 lightMix=mix(vec3(.062,.173,.31),vec3(.23,.048,.019),uProvince.w);
        float bounce=mix(1.,.13,smoothstep(57.,248.,uwD))*(.47+.53*bedSky);
        vec3 bed=diffuseColor.rgb*lightMix*(.22+.85*rim)*mix(bounce,.91,uProvince.w);
        outgoingLight=mix(outgoingLight,bed,abyss);
        outgoingLight+=abyss*colonyLight(uwP,wn)*(.038+1.73*diffuseColor.rgb);
        outgoingLight+=diffuseColor.rgb*lampScatter(uwP,wn)*smoothstep(48.,140.,uwD);
        float lamp=headlamp(uwP)*(.24+.89*max(0.,dot(wn,normalize(uLampOrigin-uwP))));
        outgoingLight+=diffuseColor.rgb*lamp*smoothstep(16.,32.,uwD)*vec3(1.,.97,.88);
        if(bedEmber>0.) {
          outgoingLight+=incandescence(bedEmber);
        }
      }` : ''}
    }
  }
  #include <opaque_fragment>`);
  };
  const key = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () => `${key ? key() : ''}|uw${floor ? '-seabed' : coral ? '-coral' : ''}`;
  return material;
}


/** Wet sand follows the simulated water and its decaying wetting history. No foam is painted onto the terrain. */
export function shoreFoam(material,seaLevel,uSurf,ocean) {
  const previous=material.onBeforeCompile;
  material.onBeforeCompile=(sh,r)=>{
    previous?.call(material,sh,r);Object.assign(sh.uniforms,{uSea:{value:seaLevel},uCoast:ocean.uCoastFoam,uCoastRect:ocean.uCoastRect,uCoastOn:ocean.uCoastOn});
    sh.vertexShader=`varying vec3 vWetPos;
    `+sh.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
      vWetPos=(modelMatrix*vec4(transformed,1)).xyz;`);
    sh.fragmentShader=`uniform float uSea,uCoastOn;uniform sampler2D uCoast;uniform vec4 uCoastRect;varying vec3 vWetPos;
    `+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 wetUV=(vWetPos.xz-uCoastRect.xy)/uCoastRect.z;
      float wetBorder=min(min(wetUV.x,wetUV.y),min(1.0-wetUV.x,1.0-wetUV.y));
      float wetReach=.46*(1.-smoothstep(-.09,.11,vWetPos.y-uSea));
      if(uCoastOn>.5&&wetBorder>.02)wetReach=mix(wetReach,texture2D(uCoast,wetUV).b,smoothstep(.02,.13,wetBorder));
      // Darken exposed wet grains, not the entire submerged shelf. As
      // the water deepens, transmit the sand through a continuous cyan
      // falloff instead of restoring dry albedo at a fixed depth.
      float submerged=max(0.,uSea-vWetPos.y);
      float wetSand=smoothstep(.02,.77,wetReach)*exp(-submerged*8.);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.55,.54,.5),wetSand);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.29,.94,1.1),1.-exp(-submerged*2.4));
      `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      roughnessFactor=mix(roughnessFactor,.23,wetSand*.88);`);
  };
  const key=material.customProgramCacheKey?.bind(material);material.customProgramCacheKey=()=>`${key?key():''}|wave-wet-v6`;return material;
}
