// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One material shared across the boat batches, including empty slips
// refilled after a trip. The furniture shader supplies fog and night lights.
import * as T from 'three';
import { makeFurnMat } from './mats.js';
function prints() {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 1536;
  const g = canvas.getContext('2d');
  const rows = [
    ['C O A S T A L    •    2 6', '#13334a'],
    ['L A K E    /    1 6', '#1a252c'],
    ['200', '#121e2b'],
    ['40', '#202c37'],
    ['H A R B O U R', '#152e43'],
    ['I S L A N D    L I N E', '#143753'],
    ['M V    0 7', '#143753'],
    ['W I N D    •    4 2', '#174474'],
    ['C O A S T A L', '#152838'],
    ['V 6', '#172634'],
    ['NAV     •     SONAR', '#071922'],
    ['S O U N D E R', '#14202c'],
    ['L I V E W E L L', '#25465a'],
    ['R A D A R', '#193d56'],
    ['S E A    L I N K', '#10334c'],
    ['24', '#111e2b'],
  ];
  rows.forEach(([value, c], i) => {
    const y = i * 96;
    g.fillStyle = c;
    g.fillRect(0, y, 768, 96);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#eff7f9';
    g.font = 'italic 900 68px sans-serif';
    g.save();
    g.translate(384, y + 50);
    g.scale(664 / g.measureText(value).width, 1);
    g.fillText(value, 0, 0);
    g.restore();
    if ([0, 1, 4, 5, 7, 8, 14].includes(i)) {
      g.fillStyle = i === 1 ? '#ee6438' : '#ecb454';
      g.fillRect(0, y + 83, 768, 6);
    }
  });
  const tex = new T.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
let shared;
export function marinePaint() {
  if (shared) return shared;
  const mat = (shared = makeFurnMat({ lit: true })),
    atlas = prints(),
    hook = mat.onBeforeCompile,
    key = mat.customProgramCacheKey();
  mat.roughness = 0.43;
  mat.customProgramCacheKey = () => key + '-marine-01';
  mat.addEventListener('dispose', () => {
    atlas.dispose();
    shared = null;
  });
  mat.onBeforeCompile = (s, renderer) => {
    hook(s, renderer);
    s.uniforms.uMarine = { value: atlas };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 coat; varying vec3 vCoat, vBoat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCoat=coat; vBoat=position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCoat, vBoat; uniform sampler2D uMarine;')
      .replace(
        '#include <roughnessmap_fragment>',
        `
float finish=floor(vCoat.x+.5);
if(finish==5.) diffuseColor.rgb=texture2D(uMarine,vCoat.yz).rgb;
if(finish==3. || finish==4.){
 vec2 uv=vBoat.xz;
 float plank=uv.x*(finish==3.?14.:10.);
 float dx=fwidth(plank);
 float seam=smoothstep(.018,.045+dx*.4,abs(fract(plank)-.5));
 float grain=sin(uv.x*370.+3.*sin(uv.y*4.+uv.x*25.));
 diffuseColor.rgb*=mix(1.,.27+.73*seam+.035*grain,1.-smoothstep(.21,.55,dx));
}
#include <roughnessmap_fragment>`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
if(finish==1.) {roughnessFactor=.22;metalnessFactor=.41;}
if(finish==2.) roughnessFactor=.14;
if(finish==4.||finish==6.) roughnessFactor=.69;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if(finish==1.||finish==2.){
 vec3 eye=normalize(vViewPosition);
 float r=transformDirectionByInverseViewMatrix(reflect(-eye,normal),viewMatrix).y;
 float fres=pow(1.-clamp(dot(eye,normal),0.,1.),3.);
 vec3 sky=mix(vec3(.012,.024,.037),vec3(.39,.59,.74),smoothstep(-.14,.025,r));
 sky*=1.-.72*smoothstep(.04,.6,r);
 totalEmissiveRadiance+=sky*(.34+.61*fres)*(1.-.87*uNight);
}`
      );
  };
  return mat;
}
