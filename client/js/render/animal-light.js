// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// All free-swimming animals see the same light field. Position is sampled
// AFTER posing/instancing; two fish in one draw can be in different strata.
import * as THREE from 'three';
import { surfaceLight } from './animal-surface.js';
import { marine, caustics } from './reef-light.js';

// Irradiance in linear RGB. Separate the collimated and scattered paths:
// reds disappear quickly, but a cool, soft skylight outlives the sun disc.
// There is no uniform warm fill at depth: heat comes from real emitters.
export const animalLight=caustics+/* glsl */`
uniform vec2 uDiveSurface;
uniform vec4 uLure;
vec3 animalSky(vec3 P,vec3 n,float depth,float range,out vec3 key){
  float exposure=openWater(P);
  float power=uWetSun.w;
  float focus=1.;
  if(depth<33. && range<22. && exposure*power>.05)
    focus+=.94*reefSun(P)*(1.-smoothstep(8.,22.,range));
  key=vec3(1.,.98,.89)*exp(-vec3(.127,.043,.026)*depth)*(power*exposure*focus);
  vec3 sky=vec3(.27,.43,.53)*exp(-vec3(.058,.029,.019)*depth);
  sky*=mix(vec3(1.),vec3(.82,1.14,.81),uProvince.x);
  // Diffuse light arrives from the sky hemisphere. A tilted sun can
  // reach in through a mouth while the overhead view is still shaded.
  float opening=1.;
  vec2 roofGrade=uRoofTilt.x*uGrottoAxis+uRoofTilt.y*vec2(uGrottoAxis.y,-uGrottoAxis.x);
  if(uGrotto.w>.1 && P.y<uGrotto.y+dot(P.xz-uGrotto.xz,roofGrade))
    opening=smoothstep(-.46*uGrotto.w,1.,roofDistance(P.xz-uGrotto.xz));
  sky*=mix(.075,1.,opening)*(.045+.955*power);
  // A trace of bounced light, not a bright rim on unlit silhouettes.
  sky+=vec3(.00026,.00079,.0016)*(.31+.69*opening);
  return sky*(.67+.46*n.y);
}

// The return leg through the water is also spectral. This is absorption,
// not fog; the renderer's existing fog distance and colour remain intact.
vec3 animalReturn(float depth,float range){
  vec3 loss=mix(vec3(.076,.024,.009),vec3(.027,.024,.016),smoothstep(14.,51.,depth));
  return exp(-loss*max(range-2.,0.));
}

vec3 animalSkin(vec3 P,vec3 n,vec3 eye,float depth,float range,vec3 paint,float gloss,vec3 film){
  vec3 key;
  vec3 sky=animalSky(P,n,depth,range,key);
  float sunFace=max(0.,dot(n,uWetSun.xyz));
  float edge=1.-clamp(dot(eye,n),0.,1.);
  float rim=edge*edge*edge;
  float exponent=18.+116.*gloss;
  float sunGlint=max(0.,dot(n,normalize(uWetSun.xyz+eye+.00001)));
  vec3 reflection=key*sunFace*pow(sunGlint,exponent);
  vec3 light=sky+key*(.13+1.24*sunFace);
  // Lamp and colony photons travel from the source, not from sea level.
  // One projected shadow lookup serves both diffuse and specular lobes.
  float beam=headlamp(P);
  if(beam>0.){
    vec3 L=uLampOrigin-P;
    vec3 lamp=vec3(1.,.95,.83)*beam*exp(-vec3(.066,.022,.008)*max(0.,length(L)-2.));
    L=normalize(L+.00001);
    float face=max(0.,dot(n,L));
    float glint=max(0.,dot(n,normalize(L+eye+.00001)));
    light+=lamp*(.12+1.38*face);
    reflection+=lamp*face*pow(glint,exponent);
  }
  // Wet skin reflects a little scattered lamp light outside the direct
  // beam. It is local to the lamp and dies away with its power.
  vec3 scatter=P-uLampOrigin;
  float falloff=uLamp/(1.+.042*dot(scatter,scatter));
  float ahead=smoothstep(-1.,1.6,dot(scatter,uLampAxis));
  light+=vec3(.073,.124,.171)*falloff*ahead*(.64+.38*n.y);
  vec3 local=colonyLight(P,n);
  if(uLure.w>0.){
    vec3 toLure=uLure.xyz-P;
    float d2=dot(toLure,toLure);
    float face=max(.06,.19+.81*dot(n,toLure)*inversesqrt(.03+d2));
    float fade=max(0.,1.-d2*.16);
    local+=vec3(.067,.75,.94)*(face*fade*fade*uLure.w/(1.+4.*d2));
  }
  light+=1.76*local;
  return paint*light+film*((.038+.67*gloss+.17*rim)*reflection+
    (.036+.12*gloss)*rim*light+.032*local);
}
`;

// Preserve the existing coat, animation and normal maps. vViewPosition
// includes both bone motion and instanceMatrix, unlike modelMatrix[3].
// Breaching species have a permanent sea plane, even from an air camera;
// expedition-only animals can use the dive plane supplied by the scene.
export function wetSkin(mat,surface=null,alert=null){
  const previous=mat.onBeforeCompile;
  const key=mat.customProgramCacheKey();
  mat.customProgramCacheKey=()=>key+':ocean-skin-1:'+!!surface;
  mat.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    Object.assign(shader.uniforms,marine,{uAlert:alert||{value:0}});
    if(surface)shader.uniforms.uAnimalSea=surface;
    shader.fragmentShader=animalLight+'uniform float uAlert, uAnimalSea;\n'+
      shader.fragmentShader.replace('#include <opaque_fragment>',/* glsl */`
      {
        vec3 P=cameraPosition-transpose(mat3(viewMatrix))*vViewPosition;
        float depth=${surface?'uAnimalSea':'uDiveSurface.x'}-P.y;
        if(depth>0.){
          float range=length(vViewPosition);
          vec3 eye=(cameraPosition-P)/max(range,.0001);
          vec3 n=transpose(mat3(viewMatrix))*normal;
          float gloss=clamp(1.-roughnessFactor,.06,.91);
          vec3 paint=diffuseColor.rgb*mix(vec3(1.),vec3(1.23,.78,.61),uAlert);
          vec3 lit=animalSkin(P,n,eye,depth,range,paint,gloss,vec3(1.));
          // White emissive material on the lantern carries its colour
          // in the mesh; coloured photophores use the glTF emission.
          #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
            lit+=totalEmissiveRadiance*vColor.rgb;
          #else
            lit+=totalEmissiveRadiance;
          #endif
          if(uDiveSurface.x>-90000.)lit*=animalReturn(depth,range);
          else{
            vec3 trans=exp(-vec3(.20,.046,.023)*depth/max(.18,eye.y));
            lit=mix(vec3(.002,.07,.085)*(.12+.88*uWetSun.w),lit,trans);
          }
          outgoingLight=mix(outgoingLight,lit,smoothstep(0.,.24,depth));
        }
      }
      #include <opaque_fragment>`);
  };
  return mat;
}

// Untextured, +Z-forward procedural swimmers. The glow attribute only
// marks light-producing tissue; no UVs, bones or material per animal.
export function animalMaterial(detailed=false){
  return new THREE.ShaderMaterial({
    vertexColors:true,side:THREE.DoubleSide,fog:true,
    uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),...marine},
    vertexShader:/* glsl */`
      #include <fog_pars_vertex>
      attribute float glow;
      ${detailed?'attribute vec4 skinRest; varying vec4 mantle; varying vec3 posed;':''}
      varying vec3 P,N;
      varying vec4 tissue;
      void main(){
        P=(modelMatrix*vec4(position,1.)).xyz;
        N=transpose(mat3(viewMatrix))*normalMatrix*normal;
        tissue=vec4(color.rgb,glow);
        ${detailed?'mantle=skinRest; posed=mat3(modelMatrix)*position;':''}
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:animalLight+(detailed?surfaceLight:'')+/* glsl */`
      #include <fog_pars_fragment>
      varying vec3 P,N;
      varying vec4 tissue;
      void main(){
        vec3 v=cameraPosition-P;
        float range=length(v);
        vec3 eye=v/max(.0001,range);
        vec3 n=normalize(N);
        if(dot(n,eye)<0.)n=-n;
        float depth=max(0.,uDiveSurface.x-P.y);
        vec3 paint=tissue.rgb,film=vec3(.89,.97,1.);
        float sheen=.36;
        ${detailed?'dermis(paint,n,eye,sheen,film);':''}
        vec3 c=animalSkin(P,n,eye,depth,range,paint,sheen,film);
        // Close lamp shots of ivory shells and white setae need headroom.
        // A luminance shoulder retains the hue and the relief instead of
        // clipping individual channels. Do not compress photophores.
        float high=max(c.r,max(c.g,c.b)),excess=max(0.,high-.41);
        c*=1.-excess*excess/((.63+excess)*max(.001,high));
        c+=tissue.rgb*tissue.a;
        gl_FragColor=vec4(c*animalReturn(depth,range),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
}
