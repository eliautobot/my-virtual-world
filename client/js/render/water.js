// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One continuous wave surface: offshore spectral waves feed a local wet/dry shallow-water solver. There is no
// independent depth-contour wave train, painted crest, or timed shoreline foam strip.
import * as THREE from 'three';
import { GU } from './scene.js';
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
const DECL=`uniform float uTime,uWaveH,uSurf;
uniform vec4 uWind;
uniform sampler2D uDepth,uDepthN,uDepthF;
uniform vec4 uDepthRect,uDepthRectN,uDepthRectF;
`;
export class Ocean {
  constructor(seaLevel, normalMap, uSurf={value:1}, waves=null, {renderer=waves?.r,quality=waves?.n>=128?'high':waves?'medium':'low'}={}) {
    this.quality=quality;
    const blank=()=>{const t=new THREE.DataTexture(new Uint16Array(2),1,1,THREE.RGFormat,THREE.HalfFloatType);t.unpackAlignment=4;t.needsUpdate=true;return t;};
    this.depthTex=blank();this.depthTexN=blank();this.depthTexF=blank();
    this.depthAtlas=new WaterDepthAtlas();
    this.blankCoast=new THREE.DataTexture(new Float32Array(4),1,1,THREE.RGBAFormat,THREE.FloatType);this.blankCoast.needsUpdate=true;
    this.u={uWaveLength:{value:OCEAN_WAVE_LENGTH},uWaveH:{value:.575},uTime:GU.uTime,uWind:GU.uWind,uSurf,uNear:{value:new THREE.Vector2()},uDepth:{value:this.depthTex},uDepthRect:{value:new THREE.Vector4(0,0,1,0)},uDepthN:{value:this.depthTexN},uDepthRectN:{value:new THREE.Vector4(0,0,1,0)},uDepthF:{value:this.depthTexF},uDepthRectF:{value:new THREE.Vector4(0,0,1,0)},...MARKS_U,...CALM};
    this.waves=waves;
    Object.assign(this.u,this.depthAtlas.uniforms);
    if(renderer&&renderer.extensions.has('EXT_color_buffer_float')) this.coast=new ShallowWater(renderer,this.u,waves,{n:quality==='high'?256:quality==='medium'?192:96,size:quality==='high'?512:384});
    Object.assign(this.u,this.coast?.uniforms||{uCoast:{value:this.blankCoast},uCoastFoam:{value:this.blankCoast},uCoastRect:{value:new THREE.Vector4(0,0,1,1)},uCoastOn:{value:0}});
    this.probeField=this.coast||waves;
    this._surface(seaLevel);
  }
  _surface(seaLevel) {
    const fft=!!this.waves,hi=this.quality==='high';
    const field=DECL+BATHY_GLSL+COAST_GLSL+oceanFieldGLSL(fft)+RIPPLE_GLSL+'uniform float uWaterLevel;\n';
    const u=Object.assign(this.u,this.waves?.uniforms||{},RIPPLE_U,{uOcDay:GU.uDay,uWaterLevel:{value:seaLevel}});
    const m=this.material=new THREE.MeshPhysicalMaterial({color:0xffffff,roughness:.08,metalness:0,ior:1.333,transparent:true,premultipliedAlpha:true,depthWrite:false,envMapIntensity:1});
    m.onBeforeCompile=sh=>{
      Object.assign(sh.uniforms,u);
      sh.vertexShader=field+`
        uniform vec2 uNear;varying vec3 vOPos;varying vec2 vOcP,vOcSample;varying float vOcH;
        `+sh.vertexShader.replace('#include <begin_vertex>',`
        vec3 wp=(modelMatrix*vec4(position,1.0)).xyz;
        float px=max(1.0,distance(wp.xz,uNear)*.05);
        float h=waterSurfaceHeight(wp.xz,px,vOcSample);
        h+=rippleAt(wp.xz,uWaterLevel).r*smoothstep(.02,.35,swDepth(wp.xz)+h);
        vec3 transformed=position+vec3(0,h,0);vOcP=wp.xz;vOcH=h;
        `).replace('#include <project_vertex>',`#include <project_vertex>
        vOPos=(modelMatrix*vec4(transformed,1.0)).xyz;`);
      sh.fragmentShader=field+WATER_GLSL+MARKS_GLSL+`
        uniform float uOcDay;varying vec3 vOPos;varying vec2 vOcP,vOcSample;varying float vOcH;
        `+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        if(mkDry(vOPos))discard;
        float od=swDepth(vOcP),depth=max(0.0,od+vOcH),px=length(fwidth(vOcP));
        float cw=coastWeight(vOcP);vec4 cs=coastState(vOcP);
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
        slope+=rippleAt(vOcP,uWaterLevel).gb*smoothstep(.02,.35,depth);
        float mkF,mkA;vec2 mkS;mkAt(vOcP,mkF,mkA,mkS);slope+=mkS;
        vec3 waterNormal=normalize(vec3(-slope.x,1,-slope.y));
        float wEdge=smoothstep(0.0,clamp(fwidth(depth),.025,.12),depth);
        // Foam comes from actual surface compression/current, never a separate phase or depth contour.
        float froude=length(cs.gb)/sqrt(9.81*max(depth,.06));
        float churn=clamp((froude-1.25)*.12,0.0,.22)*smoothstep(.03,.15,depth)*(1.0-smoothstep(2.0,4.0,depth));
        if(cw>.001)churn=max(churn,coastFoam(vOcP));
        float sigma=max(.08,${fft?'uOcRms':'uWaveH*.69'});
        float crest=smoothstep(-.15,.85,vOcH/sigma);
        float compression=max(0.0,${fft?'-stretch.x-stretch.y':'gc'});
        float fresh=${fft?'smoothstep(.16,.38,compression)*crest': 'smoothstep(.16,.38,gc)*crest'};
        float offshoreFoam=max(smoothstep(.035,.55,caps)*mix(.3,.85,crest),fresh*.85);
        // The camera-local solver ADDS breaking foam; entering its window must never erase existing whitecaps.
        // Its initially empty history (especially High's larger window) used to turn the detailed shore blank.
        float wFoam=max(offshoreFoam,churn*cw);
        // Pattern size follows water depth, not the camera/window. History already advects foam with the current;
        // multiplying that current by global time here also caused a pattern jump when the window arrived.
        float shoreDetail=1.0-smoothstep(3.0,9.0,depth),foamScale=mix(.85,3.0,shoreDetail);
        vec2 foamP=mix(vOcSample,vOcP,shoreDetail)*foamScale;
        wFoam*=.35+.65*waterFoam(foamP,px*foamScale);
        wFoam=max(wFoam,mkFoam(vOcP,mkF,px,uTime));
        float wBody=max(waterOpacity(depth,normalize(cameraPosition-vOPos).y,0.0),max(wFoam*.95,mkA*.6));
        // Modest light transmission through raised, compressed crests makes volume readable without taller waves.
        float scatter=crest*smoothstep(.015,.18,compression)*smoothstep(2.0,10.0,depth);
        vec3 body=waterBody(depth,0.0)*(.9+.15*crest)+vec3(.008,.085,.07)*scatter;
        diffuseColor.rgb=mix(body,vec3(.9,.94,.95),wFoam);
        `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=.065+min(px*.025,.14)+wFoam*.55;
        `).replace('#include <normal_fragment_maps>','normal=normalize((viewMatrix*vec4(waterNormal,0)).xyz);')
        .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
        totalEmissiveRadiance+=vec3(.1,.14,.15)*wFoam*(.08+.92*uOcDay);`);
      waterOutput(sh);
      sh.fragmentShader=sh.fragmentShader.replace('#include <envmap_physical_pars_fragment>',THREE.ShaderChunk.envmap_physical_pars_fragment.replace('reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );',`reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );
      reflectVec.y=abs(reflectVec.y);`));
    };
    m.customProgramCacheKey=()=>`water-solver-v8-shore-detail-${fft?hi?'high':'medium':'low'}`;withUnderside(m,'vOPos');
    this.mesh=new THREE.Mesh(radialGrid(hi?256:this.quality==='medium'?160:128,hi?1.25:this.quality==='medium'?1.6:2),m);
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
  dispose() { this.coast?.dispose(); this.waves?.dispose(); this.depthAtlas.dispose(); this.material.dispose(); this.mesh.geometry.dispose(); for (const t of [this.depthTex,this.depthTexN,this.depthTexF,this.blankCoast]) t.dispose(); }
}

/** Concentric rings around the origin: step0 (m) apart near the centre, growing 3.5 % per ring out to 500 m (the surf's
 *  crests are 5–35 m apart), then 7 % out to 30 km. */
function radialGrid(segments = 128, step0 = 2) {
  const radii = [0]; let r = step0, step = step0;
  while (r < 30000) { radii.push(r); step *= r < 500 ? 1.035 : 1.07; r += step; }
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
export function withUnderside(material, pos) {
  // both sides in one pass: three draws a see-through two-sided material's back faces in a pass of their own, with the
  // winding flipped, so gl_FrontFacing there called the underside the top
  material.side = THREE.DoubleSide; material.forceSinglePass = true;
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    Object.assign(sh.uniforms, { uUnder: GU.uUnder, uUnderCol: GU.uUnderCol, uUnderSky: GU.uUnderSky, uUwT: GU.uTime, uAbove: GU.uAbove, uUwVP: GU.uUwVP, uAboveOn: GU.uAboveOn });
    sh.fragmentShader = 'uniform float uUnder, uUwT, uAboveOn;\nuniform vec3 uUnderCol, uUnderSky;\nuniform sampler2D uAbove;\nuniform mat4 uUwVP;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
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
export function underwater(material, seaLevel, { clarity = 1 } = {}) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    sh.uniforms.uUwSea = { value: seaLevel }; sh.uniforms.uUwDay = GU.uDay; sh.uniforms.uUwK = { value: 1 / clarity }; sh.uniforms.uUnder = GU.uUnder;
    // (the pixel's place in the world from its place in the view: works whatever the material did to its vertices)
    sh.fragmentShader = 'uniform float uUwSea, uUwDay, uUwK, uUnder;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
  {
    vec3 uwP = cameraPosition + transpose(mat3(viewMatrix)) * (-vViewPosition);
    float uwD = uUwSea - uwP.y;
    if (uwD > 0.0) {
      vec3 uwV = normalize(cameraPosition - uwP);
      // the light down from the surface, and the view back: up through the surface, or (the camera under water) straight
      // to the eye (uUwK < 1: things that should keep their colours, the reefs' corals)
      float uwPath = (uwD + (uUnder > 0.5 ? 0.6 * distance(cameraPosition, uwP) : uwD / max(uwV.y, 0.15))) * uUwK;   // (clear water: 2026-10-06)
      vec3 uwT = exp(-vec3(0.20, 0.038, 0.022) * uwPath);
      outgoingLight = outgoingLight * uwT + vec3(0.002, 0.07, 0.085) * (0.12 + 0.88 * uUwDay) * (1.0 - uwT);
    }
  }
  #include <opaque_fragment>`);
  };
  const key = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () => `${key ? key() : ''}|uw`;
  return material;
}


/** Wet sand follows the simulated water and its decaying wetting history. No foam is painted onto the terrain. */
export function shoreFoam(material,seaLevel,uSurf,ocean) {
  const previous=material.onBeforeCompile;
  material.onBeforeCompile=(sh,r)=>{
    previous?.call(material,sh,r);Object.assign(sh.uniforms,{uSea:{value:seaLevel},uCoast:ocean.uCoast,uCoastRect:ocean.uCoastRect,uCoastOn:ocean.uCoastOn});
    sh.vertexShader=`varying vec3 vWetPos;
    `+sh.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
      vWetPos=(modelMatrix*vec4(transformed,1)).xyz;`);
    sh.fragmentShader=`uniform float uSea,uCoastOn;uniform sampler2D uCoast;uniform vec4 uCoastRect;varying vec3 vWetPos;
    `+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 wetUV=(vWetPos.xz-uCoastRect.xy)/uCoastRect.z;
      float wetBorder=min(min(wetUV.x,wetUV.y),min(1.0-wetUV.x,1.0-wetUV.y));
      float wetReach=0.0;
      if(uCoastOn>.5&&wetBorder>.02)wetReach=max(0.0,texture2D(uCoast,wetUV).a);
      float wetSand=(1.0-smoothstep(wetReach-.015,wetReach+.09,vWetPos.y-uSea))*(1.0-smoothstep(.8,2.0,uSea-vWetPos.y));
      diffuseColor.rgb*=1.0-.22*wetSand;
      `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      roughnessFactor=mix(roughnessFactor,.27,wetSand*.75);`);
  };
  const key=material.customProgramCacheKey?.bind(material);material.customProgramCacheKey=()=>`${key?key():''}|wave-wet-v4`;return material;
}
