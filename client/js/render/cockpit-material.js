// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Positive UVs belong to the airframe wrap. The pilot-only furnishings use
// the negative half for a finish code; nothing new is sent to parked planes.
import * as T from 'three';

export const leather = 1,
  cloth = 2,
  aluminium = 3,
  walnut = 4,
  rubber = 5,
  quilt = 6,
  mesh = 7;
export function finish(f, paint, code = leather, glow = 0) {
  f.ext.uv = [-code, 0];
  return f.col(paint, 0, glow);
}

// One tile, four linear channels: pebbled hide, alternating over/under
// threads, brushed metal, and long wavy fibres. Seed the pores so a switch
// between chase and cockpit can never change the upholstery.
export function grainTile() {
  const n = 256,
    bytes = new Uint8Array(n * n * 4),
    turn = (2 * Math.PI) / n;
  let state = 314159;
  const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5;
  const grain = Array.from({ length: 32 * 32 }, () => [rand() * 0.85, rand() * 0.85]);
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v)));
  for (let y = 0; y < n; y++) {
    const brush = rand(),
      v = y * turn;
    for (let x = 0; x < n; x++) {
      const i = 4 * (y * n + x),
        u = x * turn,
        noise = rand(),
        cx = x >> 3,
        cy = y >> 3;
      let first = 10,
        second = 10;
      for (let j = cy - 1; j <= cy + 1; j++)
        for (let k = cx - 1; k <= cx + 1; k++) {
          const off = grain[(j & 31) * 32 + (k & 31)];
          const d = (k + 0.5 + off[0] - x / 8) ** 2 + (j + 0.5 + off[1] - y / 8) ** 2;
          if (d < first) {
            second = first;
            first = d;
          } else if (d < second) second = d;
        }
      bytes[i] = byte(136 + noise * 45 - 80 * Math.max(0, 1 - 9 * (second - first)) + 17 * Math.cos(5 * first));
      const a = Math.sin(32 * u),
        b = Math.sin(32 * v);
      bytes[i + 1] = byte(103 + 70 * (a * b > 0 ? Math.abs(a) : Math.abs(b)) + noise * 35 + 25 * (a + b));
      bytes[i + 2] = byte(127 + 105 * brush + noise * 44 + 11 * Math.cos(81 * v + 3 * Math.sin(u)));
      const angle = v + 0.048 * Math.sin(2 * u + 3 * v) + 0.026 * Math.sin(u - 5 * v);
      bytes[i + 3] = byte(
        136 + 25 * Math.sin(13 * angle) + 21 * Math.cos(57 * angle) + noise * 39 - 68 * Math.max(0, Math.sin(33 * angle)) ** 8
      );
    }
  }
  const tex = new T.DataTexture(bytes, n, n, T.RGBAFormat);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

const coords = 'varying vec3 trimPos, trimN;';
const finishShader = `
uniform sampler2D uCabin;
vec2 trimGrain(float id) {
 // Model coordinates, never screen/world: the weave stays put in a bank.
 vec3 p=trimPos*(id==4.?1.76:id==3.?6.2:4.45);
 vec3 w=pow(abs(trimN),vec3(5.));
 w/=max(.001,dot(w,vec3(1.)));
 vec4 g=texture2D(uCabin,p.zy)*w.x+texture2D(uCabin,p.xz)*w.y+texture2D(uCabin,p.xy)*w.z-.5;
 if(id==3.)return vec2(1.+.91*g.b,.32+.17*g.b);
 if(id==4.)return vec2(1.+1.53*g.a,.33);
 if(id==5.)return vec2(1.+.72*g.r,.84);
 if(id==2.||id==7.) {
   float knit=1.+1.55*g.g;
   if(id==7.)knit*=.96+.11*cos(trimPos.x*390.);
   return vec2(knit,.88);
 }
 float hide=1.+1.04*g.r;
 if(id==6.) {
   // Recessed diagonal seams on the business jet's perforated inserts.
   vec2 q=vec2(trimPos.x/.067,(trimPos.y+trimPos.z)/.096);
   vec2 d=abs(fract(vec2(q.x+q.y,q.x-q.y)+.5)-.5);
   float line=min(d.x,d.y);
   hide*=.97-.37*(1.-smoothstep(.01,.067,line))+.09*smoothstep(.045,.105,line);
 }
 return vec2(hide,.59-.29*g.r);
}
`;

// Retain the shared airframe and its precise glazing cut-out. Only the
// pilot gets a cloned material and one 256x256 tile, released on exit.
export function cockpitMaterial(airframe) {
  const mat = airframe.clone(),
    tile = grainTile();
  mat.customProgramCacheKey = () => airframe.customProgramCacheKey() + '-upholstery-1';
  mat.addEventListener('dispose', () => tile.dispose());
  mat.onBeforeCompile = (sh, renderer) => {
    airframe.onBeforeCompile(sh, renderer);
    sh.uniforms.uCabin = { value: tile };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + coords)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\ntrimPos=position; trimN=normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + coords + '\n' + finishShader)
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
if(vHull.x<-.5){
 float finishId=floor(-vHull.x+.5);
 vec2 detail=trimGrain(finishId);
 diffuseColor.rgb*=detail.x;
 roughnessFactor=detail.y;
 if(finishId==3.)metalnessFactor=.48;
} else if(vHull.y<0.) {
 // Woven headlining and side panels, even in the passenger cabin.
 diffuseColor.rgb*=trimGrain(2.).x;
 roughnessFactor=.84;
}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if(vHull.x<-.5)totalEmissiveRadiance+=diffuseColor.rgb*(.057+.082*uNight);`
      );
  };
  return mat;
}
