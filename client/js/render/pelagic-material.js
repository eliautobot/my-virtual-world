// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One packed tile, sampled in the model's own frame. No pattern swimming
// across the fingers or seams when the camera rolls. R: broken slate
// pigment, G: neoprene knit, B: scuffs and brushed finish.
import * as THREE from 'three';
import { marine,caustics } from './reef-light.js';
const finishes={
  black:[.58,.21,0], alloy:[.39,.65,0], lip:[.31,.73,0],
  cloth:[.85,.02,1], rubber:[.68,.015,2], glass:[.16,.46,3],
  glow:[.27,.26,4], seam:[.81,.02,5]
};

let shared;
export function pelagicMaterial(){
  if(shared)return shared;
  const tile=new THREE.DataTexture(new Uint8Array([125,128,92,255]),1,1);
  tile.needsUpdate=true;
  const sample={value:tile};
  if(typeof document!=='undefined' && document.createElementNS){
    new THREE.TextureLoader().load('/assets/abyss/pelagic-finish.png',tex=>{
      tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
      tex.anisotropy=2;sample.value=tex;tile.dispose();
    });
  }
  const mat=new THREE.MeshStandardMaterial({vertexColors:true});
  mat.customProgramCacheKey=()=> 'pelagic-finish-v2';
  mat.onBeforeCompile=sh=>{
    Object.assign(sh.uniforms,marine,{uFinishTile:sample});
    const vary='varying vec3 vCoat,vLocal,vWeights;\n';
    sh.vertexShader=vary+'attribute vec3 aCoat;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      #ifdef SWIM_HAND
        vCoat=vec3(.64,0.,-1.);
      #else
        vCoat=aCoat;
      #endif
      vLocal=position;
      vWeights=normal*normal;
    `);
    sh.fragmentShader=vary+caustics+'\nuniform vec2 uDiveSurface;uniform sampler2D uFinishTile;\n'+sh.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 w=vWeights*vWeights;
        w/=max(.0001,dot(w,vec3(1.)));
        vec3 pos=vLocal*3.86;
        vec3 texel=texture2D(uFinishTile,pos.zy).rgb*w.x+
          texture2D(uFinishTile,pos.xz).rgb*w.y+texture2D(uFinishTile,pos.xy).rgb*w.z;
        float weave=texel.g-.5, wear=texel.b-.32;
        float cloth=1.-step(.45,abs(vCoat.z-1.));
        float soft=cloth+1.-step(.45,abs(vCoat.z-2.));
        float grain=mix(wear,weave,soft);
        if(vCoat.z<-.5)grain*=.12;
        vec3 pigment=mix(vec3(.22,.27,.31),vec3(1.58,1.48,1.25),smoothstep(.06,.91,texel.r));
        diffuseColor.rgb*=mix(vec3(1.),pigment,cloth)*(1.+grain*(.36+.54*soft));
        diffuseColor.rgb+=max(0.,wear-.42)*.15*vCoat.y;
      `)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=clamp(vCoat.x+.17*grain,.09,.99);')
      .replace('#include <metalnessmap_fragment>','float metalnessFactor=vCoat.y;')
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec3 grit=vec3(dFdx(grain),dFdy(grain),0.);
        normal=normalize(normal+grit*(.062+soft*.16));
      `)
      .replace('#include <opaque_fragment>',`
        vec3 wp=cameraPosition-transpose(mat3(viewMatrix))*vViewPosition;
        vec3 N=transpose(mat3(viewMatrix))*normal,V=normalize(cameraPosition-wp);
        float rim=pow(1.-clamp(dot(N,V),0.,1.),3.);
        float depth=max(0.,uDiveSurface.x-wp.y);
        float daylight=uWetSun.w*exp(-.066*depth)*openWater(wp);
        float fill=daylight+.23*headlamp(wp);
        float caustic=reefSun(wp);
        vec3 R=reflect(-V,N);
        float strip=smoothstep(.32,.93,R.y);
        strip+=.11*smoothstep(-.14,.1,R.y)*(1.-smoothstep(.1,.36,R.y));
        vec3 sky=mix(vec3(.018,.033,.049),vec3(.54,.82,.95),strip);
        float gloss=(1.-vCoat.x)*(.06+.47*vCoat.y)+rim*.22;
        outgoingLight=outgoingLight*(.33+.83*fill+.72*daylight*caustic)*vec3(.91,.98,1.)
          +fill*(gloss*sky+diffuseColor.rgb*(.11+.22*max(0.,N.y)));
        if(depth>0.)outgoingLight+=colonyLight(wp,N)*(.032+diffuseColor.rgb);
        // Fine directional wear is also visible on the reflected highlights.
        outgoingLight+=fill*vCoat.y*(.025+.094*strip)*max(-.1,wear+.07);
        if(abs(vCoat.z-3.)<.45)outgoingLight+=vec3(.012,.082,.115)*(.25+fill)+sky*.49*fill;
        if(abs(vCoat.z-4.)<.45)outgoingLight+=diffuseColor.rgb*.95;
        #include <opaque_fragment>
      `);
  };
  return shared=mat;
}

export function handMaterial(){
  const mat=new THREE.MeshStandardMaterial();
  mat.defines.SWIM_HAND=1;
  mat.customProgramCacheKey=()=> 'swimmer-skin';
  mat.onBeforeCompile=pelagicMaterial().onBeforeCompile;
  return mat;
}

export function coatGeometry(g,kind){
  const n=g.attributes.position.count,a=new Float32Array(n*3);
  for(let i=0;i<n;i++)a.set(finishes[kind],i*3);
  g.setAttribute('aCoat',new THREE.BufferAttribute(a,3));
  return g;
}
