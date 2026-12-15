// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as T from 'three';

// One dye-independent atlas for every close cut. No extra transparent
// pass; forward, shadow and outline shaders clip the same lock profiles.
let atlas;
function fibers() {
  let rng = 2345;
  const rand = () => (rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296;
  const n = 512,
    h = 256,
    data = new Uint8Array(n * h * 4),
    height = new Float32Array(n * h);
  const sat = (x) => Math.max(0, Math.min(1, x)),
    { sin, cos, floor } = Math;
  const r = Array.from({ length: n }, rand);
  function noise(x) {
    let j = floor(x),
      t = x - j;
    t = t * t * (3 - 2 * t);
    return r[j & 511] * (1 - t) + r[(j + 1) & 511] * t;
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < n; x++) {
      let t = y / h,
        d = y * n + x;
      let j = x + 2.5 * sin(t * 7 + 0.14 * x) + 1.5 * cos(t * 16 - 0.21 * x) + 3 * sin(t * 5 + 0.036 * x);
      let a = noise(j * 0.0625),
        b = noise(j * 0.25),
        c = noise(j * 0.875),
        e = noise(j * 0.5);
      data[d * 4] = Math.round(255 * sat(0.32 * a + 0.26 * b + 0.37 * c + 0.05 * e));
      data[d * 4 + 2] = Math.round(255 * sat(0.25 * a + 0.31 * b + 0.44 * e));
      data[d * 4 + 3] = Math.round(255 * sat(0.62 * e + 0.38 * c));
      height[d] = c * 0.57 + b * 0.37 + a * 0.64;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < n; x++) {
      data[(y * n + x) * 4 + 1] = Math.round(
        255 * sat(0.5 + 0.96 * (height[y * n + ((x + 1) & 511)] - height[y * n + ((x - 1) & 511)])),
      );
    }
  const tex = new T.DataTexture(data, n, h);
  tex.wrapS = T.RepeatWrapping;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

const coverage = /* glsl */ `
     float u=vMask.y,t=vMask.z;
     bool scalp=vLimb.x<0.;
     vec2 xy=vec2(scalp?u*3.4+.13*t+.07*sin(4.*u+t*3.):u*min(.127,vLimb.x*.21)+vLimb.y,t);
     vec4 hairTex=texture2D(uFiber,xy,-.72);
     float edgeDist=abs(2.*u-1.);
     float width=1.08-.38*t*t*t*t;
     if(!scalp&&edgeDist>width+1.23*(hairTex.a-.5))discard;

     float tips=(hairTex.r-.45)*.063 + (hairTex.a-.45)*.041;
     if(vLimb.x< -2.5 && t<.008+tips)discard;
`;

export function finishHair(mat, { editor = false, skin, depth = false, female = false } = {}) {
  const fn = mat.onBeforeCompile,
    cache = editor ? 'mvw-salon' : mat.customProgramCacheKey();
  mat.customProgramCacheKey = () => cache + '-fibres-1';
  atlas ??= fibers();
  mat.onBeforeCompile = (sh, r) => {
    fn.call(mat, sh, r);
    sh.uniforms.uFiber = { value: atlas };
    sh.fragmentShader = 'uniform sampler2D uFiber;\n' + sh.fragmentShader;
    if (depth) {
      const pass = 'varying vec4 vCut;\n';
      sh.vertexShader =
        pass + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut=vec4(uv.x,uv.y+3.5,aLimb);');
      sh.fragmentShader =
        pass +
        sh.fragmentShader.replace(
          '#include <clipping_planes_fragment>',
          `
       #include <clipping_planes_fragment>
       vec4 vMask=vec4(0.,vCut.xy,0.);
       vec2 vLimb=vCut.zw;
       ${coverage}
     `,
        );
      return;
    }
    sh.uniforms.uSoftCut = { value: female ? 1 : 0 };
    sh.fragmentShader = 'uniform float uSoftCut;\n' + sh.fragmentShader;
    if (editor) {
      const vary = 'varying vec3 vBind; varying vec4 vMask, vLimb;\n';
      sh.uniforms.uGroomSkin = { value: new T.Color(skin) };
      sh.vertexShader =
        'attribute vec3 aDeep; attribute vec2 aLimb;\n' +
        vary +
        sh.vertexShader.replace(
          '#include <begin_vertex>',
          `
       #include <begin_vertex>
       #ifdef USE_SKINNING
         vBind=normalMatrix*mat3(skinMatrix)*aDeep;
       #else
         vBind=normalMatrix*aDeep;
       #endif
       vMask=vec4(0.,uv.x,uv.y+3.5,0.);
       vLimb=vec4(aLimb,0.,0.);
     `,
        );
      sh.fragmentShader = vary + 'uniform vec3 uGroomSkin;\n' + sh.fragmentShader;
    } else {
      // Reuse two idle channels on hair. The reserved UV strip remains
      // readable by ordinary baked character exports without these channels.
      sh.vertexShader = sh.vertexShader
        .replace('vBind = position;', 'vBind=normalMatrix*occupantRot(mat3(charM)*aDeep);')
        .replace('vCol = aCol;', 'vCol=aCol; vMask.yzw=vec3(uv.x,uv.y+3.5,0.);');
    }
    const dye = editor ? 'uGroomSkin' : 'chLinear(chAppI(int(vApp+.5),0).rgb)';
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <metalnessmap_fragment>',
        `
     #include <metalnessmap_fragment>
     ${coverage}
     float fiberTone=mix(clamp(.98+(hairTex.r-.5)*2.68,.22,1.95),clamp(1.025+(hairTex.r-.5)*2.47,.30,1.98),uSoftCut);
     float depthTint=scalp?.77:(1.-.26*edgeDist*edgeDist);
     diffuseColor.rgb*=fiberTone*depthTint;
     if(vLimb.x< -2.5 && t<.13){
       // Fringe coverage is in millimetres from the hairline rather than a full opaque hem.
       float coverage=smoothstep(-.009,.064,t-tips);
       vec3 skin=${dye};
       diffuseColor.rgb=mix(skin*vec3(.67,.49,.38),diffuseColor.rgb,.21+.79*coverage);
     }else if(vLimb.x< -1.5 && vLimb.x> -2.5 && t<.37){
       float density=.05+.67*vLimb.y+t*2.83+(hairTex.r-.5)*.63;
       vec3 skin=${dye};
       diffuseColor.rgb=mix(skin*vec3(.90,.71,.58),diffuseColor.rgb,smoothstep(.0,.93,density));
     }
     roughnessFactor=.77;
     vec3 strand=normalize(vBind+vec3(.000001));
    `,
      )
      .replace(
        '#include <clearcoat_normal_fragment_begin>',
        `
     vec3 hairCross=cross(strand,normal);
     normal=normalize(normal+hairCross*(hairTex.g-.5)*.67);
     #include <clearcoat_normal_fragment_begin>
    `,
      )
      .replace(
        '#include <lights_fragment_end>',
        `
     #include <lights_fragment_end>
     reflectedLight.directSpecular*=.20;
     reflectedLight.indirectSpecular*=.33;
     #if NUM_DIR_LIGHTS>0
       vec3 halfDir=normalize(normalize(vViewPosition)+directionalLights[0].direction);
       float fres=1.-max(0.,dot(normal,normalize(vViewPosition)));
       float shift=.06+.32*(hairTex.b-.5);
       float lobe=dot(halfDir,strand)+shift;
       float sheen=.72*exp2(-52.*lobe*lobe)+.36*exp2(-19.*(lobe-.26)*(lobe-.26));
       float vis=clamp(dot(directionalLights[0].direction,normal)*.68+.32,0.,1.);
       vec3 hairTint=sqrt(max(diffuseColor.rgb,vec3(.0)));
       vec3 gloss=directionalLights[0].color*mix(.032+.126*hairTint,.044+.134*hairTint,uSoftCut);
       reflectedLight.directSpecular+=gloss*vis*sheen*(.035+1.04*hairTex.r)*(scalp?.13:.64)*(1.+fres*fres);
     #endif
    `,
      );
  };

  return mat;
}
