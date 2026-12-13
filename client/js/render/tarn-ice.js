// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Frozen cirques share a single regular lit material. The bed is solid (walkable); all apparent depth is optical.
import * as THREE from 'three';

const ICE = /* glsl */`
  uniform float iceWet;
  varying vec3 vIcePoint;
  varying float vIceEdge;
  vec2 iceHash(vec2 p) {
    vec3 q = fract(p.xyx * vec3(.1031, .1099, .1379));
    q += dot(q, q.yzx + 33.33);
    return fract((q.xx + q.yz) * q.zy);
  }
  float iceNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f *= f * (3. - 2.*f);
    return mix(mix(iceHash(i).x, iceHash(i+vec2(1,0)).x, f.x),
               mix(iceHash(i+vec2(0,1)).x, iceHash(i+1.).x, f.x), f.y);
  }
  // Pressure cracks: the nearest two freezing fronts meet. Their distance difference gives an
  // anti-aliased sharp lip and a much wider translucent blue fracture running down into the sheet.
  float iceFault(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    float d1 = 8., d2 = 8.;
    for (int y = -1; y <= 1; ++y) for (int x = -1; x <= 1; ++x) {
      vec2 j = vec2(x,y);
      vec2 q = j + .15 + .7*iceHash(i+j) - f;
      float d = dot(q,q);
      d2 = min(d2,max(d1,d)); d1 = min(d1,d);
    }
    return sqrt(d2)-sqrt(d1);
  }
`;

const ICE_COLOR = /* glsl */`
  vec2 iceP = vIcePoint.xz;
  float pixelM = length(fwidth(iceP));
  vec2 look = normalize(cameraPosition-vIcePoint).xz;
  // A wind-scoured centre and ribbons of wind-packed snow gathering against the shore.
  vec2 wind = mat2(.8,.6,-.6,.8)*iceP;
  float cloud = iceNoise(wind*.082);
  float drift = iceNoise(wind*vec2(.18,.52)+cloud*2.1);
  float glaze = iceNoise(wind*vec2(.65,2.7)+cloud*6.);
  float iceSnow = smoothstep(.655,.855, cloud*.38 + drift*.34 + glaze*.12 + smoothstep(.52,.94,vIceEdge)*.52);
  float depth = iceNoise((iceP-look*.65)*.23+cloud);
  vec3 sheet = mix(vec3(.028,.127,.192), vec3(.178,.385,.488), cloud*.58+depth*.42);
  float crack = 0., skyDust = 0.;
  if (pixelM < .56) {
    float fade = 1.-smoothstep(.1,.56,pixelM);
    float warp = (glaze-.5)*.12 + (drift-.5)*.42;
    float fault = iceFault(wind*vec2(.069,.108)+warp*.074)*9.;
    float wide = 1.-smoothstep(.0,.25,fault);
    float aa = max(.012,pixelM*.65);
    crack = (1.-smoothstep(.0,aa+.022,fault)) * (.04/(aa+.04)) * fade;
    crack *= smoothstep(.26,.52,glaze*.45+depth*.55);
    sheet *= 1. - wide*fade*.28;
    sheet += vec3(.09,.19,.2)*wide*fade*(.2+drift*.8);
    #ifndef ICE_SIMPLE
      // Only resolve the finer fissures, trapped gas and wind scratches at walking distance.
      if(pixelM<.12) {
        float closeK = 1.-smoothstep(.016,.12,pixelM);
        float grain = iceNoise(wind*vec2(3.5,18.)+warp);
        float branch = abs(iceNoise(wind*.64+warp*.33)-.52);
        crack += .52*(1.-smoothstep(.0,.01+aa*.6,branch))*closeK*smoothstep(.53,.84,drift);
        vec2 cell = (wind-mat2(.8,.6,-.6,.8)*look*.12)*8. + vec2(grain*.19,glaze*.9);
        vec2 centre = iceHash(floor(cell));
        vec2 offset = fract(cell)-.175-centre*.65;
        float bubble = 1.-smoothstep(.02,.13+aa*6.,length(offset));
        skyDust = closeK*bubble*smoothstep(.50,.80,grain)*smoothstep(.45,.77,depth+glaze*.15);
        sheet += vec3(.025,.055,.058)*(grain-.5)*closeK;
        iceSnow = clamp(iceSnow+(grain-.5)*closeK*iceSnow*.18,0.,1.);
      }
    #endif
  }
  // Rain darkens exposed ice first. Snow on the rim remains rough and opaque.
  float iceFilm = iceWet*(1.-iceSnow)*smoothstep(.13,.83,drift);
  sheet *= 1.-.16*iceFilm;
  sheet = mix(sheet,vec3(.66,.89,.99),clamp(crack+skyDust*.39,0.,1.));
  diffuseColor.rgb = mix(sheet,vec3(.78,.865,.96)*(.89+.16*glaze),iceSnow);
`;

/** Retain the reflective surface, PBR lights, shadowing and stage's atmospheric perspective. */
export function iceMaterial(quality = 'high', wet = { value: 0 }) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .26,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const simple = quality === 'low';
  m.onBeforeCompile = sh => {
    sh.uniforms.iceWet = wet;
    sh.vertexShader = 'attribute float aEdge; varying float vIceEdge; varying vec3 vIcePoint;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vIceEdge = aEdge;
        vIcePoint = (modelMatrix * vec4(position,1.)).xyz;`);
    sh.fragmentShader = (simple ? '#define ICE_SIMPLE\n' : '') + ICE + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + ICE_COLOR)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(.085 + .12*glaze + .29*crack,.87,iceSnow)*(1.-.41*iceFilm);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // Shallow surface relief only; no rippling water under a person walking across ice.
        vec2 slope = (vec2(glaze,drift)-.5)*(.022+.055*iceSnow)*(1.-smoothstep(.13,1.,pixelM));
        normal = normalize(mat3(viewMatrix)*vec3(slope.x,1.,slope.y));`);
  };
  m.customProgramCacheKey = () => 'tarn-ice-v2-' + simple;
  return m;
}
