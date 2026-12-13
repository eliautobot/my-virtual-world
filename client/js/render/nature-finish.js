// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A world-anchored material for the scattered models. Use the pre-sway position so the grain
// travels with each branch. No extra textures per species; distance and pixel footprint gate fine work.
import { GU } from './scene.js';
import { groundNoise } from './ground-detail.js';

const FINISH = /* glsl */`
varying vec4 vPlant;
uniform float uLeafDay;
#ifndef NAT_LITE
uniform sampler2D uFiber;
vec2 fiber(vec2 p) {
  vec2 f = fract(p);
  return textureLod(uFiber, (floor(p) + f*f*(3.0-2.0*f) + 0.5) / 256.0, 0.0).rg;
}
#endif
`;
const SURFACE = /* glsl */`
  vec3 np = vPlant.xyz;
  float tint = vPlant.w;
  float frost = 0.0;
  #ifndef NAT_GRASS
    float up = (vec4(normalize(vNormal), 0.0) * viewMatrix).y;
    frost = vRime * smoothstep(0.36, 0.86, up);
  #endif
  #ifndef NAT_LITE
    float footprint = length(fwidth(np));
    float detail = 1.0 - smoothstep(0.024, 0.19, footprint);
    if (detail > 0.001) {
      #ifdef NAT_STONE
        // Mineral seams dipping through the stone, and lichen broken up by dark pores.
        vec2 q = np.xz + np.y * vec2(0.77, -0.57);
        vec2 rind = fiber(q * 2.9), pore = fiber(q * 23.0);
        float seam = smoothstep(0.83, 0.99, sin(np.y * 15.0 + dot(np.xz, vec2(2.4, 3.6)) + rind.x * 2.1));
        float moss = smoothstep(0.62, 0.84, rind.y + 0.22 * (pore.x - 0.5)) * smoothstep(-0.3, 0.8, up);
        float chip = smoothstep(0.65, 0.9, pore.x) * (1.0 - smoothstep(0.004, 0.035, footprint));
        vec3 rock = diffuseColor.rgb * (0.49 + 0.48 * rind.x + 0.34 * pore.y + 0.2 * seam - 0.22 * chip);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(rock, rock * vec3(0.79, 0.94, 0.52), moss), detail);
        frost *= 0.84 + 0.16 * rind.x;
      #elif defined(NAT_GRASS)
        diffuseColor.rgb *= 1.0 + detail * (fiber(np.xz * 18.0 + np.y * 3.0).y - 0.5) * 0.32;
        #ifdef NAT_STALK
          // Stems and leaf backs stay cool beneath the warm luminous tips.
          diffuseColor.rgb *= mix(vec3(1.0, 0.88, 0.61), vec3(0.74, 0.84, 0.79), tint);
        #endif
      #else
        vec2 q = np.xz + np.y * vec2(0.71, -0.55);
        vec2 fleck = fiber(q * 6.0);
        if (tint < 0.5) {
          vec2 grain = fiber(np.xz * 27.0 + np.y * vec2(0.41, 0.8) + fleck.y * 0.54);
          float groove = 1.0 - smoothstep(0.12, 0.36, grain.r);
          diffuseColor.rgb *= 1.0 + detail * (0.56 * (grain.g - 0.5) - groove * 0.46 + 0.2 * (fleck.x - 0.5));
        } else {
          float tuft = fiber(q * 1.8).y;
          float tips = smoothstep(0.52, 0.84, fleck.x * 0.6 + tuft * 0.4);
          diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.81, 0.88, 0.94), vec3(1.38, 1.22, 0.89), tips) + (fleck.y - 0.5)*0.19, detail);
          frost *= 0.78 + 0.22 * fleck.y;
        }
      #endif
    }
  #endif
  #ifndef NAT_STONE
    // Soft transmission near the grazing edge, subdued at night and on the woody parts.
    float rim = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
    diffuseColor.rgb *= 1.0 + vec3(0.29, 0.21, 0.08) * rim * rim * tint * uLeafDay;
  #endif
  #ifdef NAT_CANOPY
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.37, 0.52, 0.64), 0.13 * uLeafDay * smoothstep(175.0, 730.0, length(vViewPosition)));
  #endif
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.84, 0.93), frost);
`;

export function natureFinish(sh, { stone, grass, stalk, canopy, lite, leafMask = 'aTint' }) {
  sh.uniforms.uLeafDay = GU.uDay;
  if (!lite) sh.uniforms.uFiber = { value: groundNoise() };
  const frost = grass ? '' : 'varying float vRime;\n';
  sh.vertexShader = frost + (grass ? '' : 'attribute float aFrost;\n') + 'varying vec4 vPlant;\n' +
    sh.vertexShader.replace('vec3 natP = transformed;', `
      vec3 natP = transformed;
      vPlant = vec4((modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz, ${leafMask});
      ${grass ? '' : 'vRime = aFrost;'}
    `);
  sh.fragmentShader = (lite ? '#define NAT_LITE\n' : '') + (stone ? '#define NAT_STONE\n' : '') +
    (grass ? '#define NAT_GRASS\n' : '') + (stalk ? '#define NAT_STALK\n' : '') +
    (canopy ? '#define NAT_CANOPY\n' : '') + frost + FINISH +
    sh.fragmentShader.replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n' + SURFACE);
  if (stone) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', `
    #include <normal_fragment_begin>
    vec3 facet = cross(dFdx(vViewPosition), dFdy(vViewPosition));
    normal = normalize(mix(normal, facet / max(length(facet), 1e-10), 0.57));
  `);
}
