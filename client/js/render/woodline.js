// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// At a distance a single canopy and its rooted stem replace the branch mesh.
// Project the actual crown proportions into the view, including on a flyover.
// No intersecting planes, separate lid, or dark empty texels round the leaves.
import * as THREE from 'three';
import { foliageTexture } from './branch-canopy.js';

// Elevation tile, plan tile, diameter, height, clear-trunk fraction, foliage, bark.
const species = {
  tree:    [0, 5, 6.63, 7.09, 0.218, [0.237, 0.369, 0.074], '#684d34'],
  tree2:   [1, 6, 5.37, 9.24, 0.25, [0.288, 0.392, 0.064], '#644632'],
  birch:   [2, 6, 4.46, 8.49, 0.266, [0.272, 0.419, 0.106], '#aaa690'],
  conifer: [3, 7, 5.32, 9.36, 0.047, [0.11, 0.238, 0.093], '#513c29'],
  bush:    [4, 5, 2.31, 1.29, 0.01, [0.187, 0.326, 0.062], '#644933'],
};

const CELL = 256, SIZE = CELL * 3, TAU = Math.PI * 2;
function paint(data, id) {
  let seed = 12 + 877 * id;
  const rand = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  const origin = ((id % 3) + SIZE * Math.floor(id / 3)) * CELL;
  // Draw overlapping tufts from back to front. Shade within each tuft instead
  // of baking a dark ring around the whole tree. Colour is supplied per species.
  function tuft(cx, cy, w, h, value) {
    for (let i = 0; i < 58; i++) {
      const a = rand() * TAU, r = Math.sqrt(rand());
      const x = cx + r * Math.cos(a) * w, y = cy + r * Math.sin(a) * h;
      const l = Math.max(39, Math.min(252, value + Math.sin(a) * 46 + 79 * (rand() - 0.5)));
      const rx = 2.7 + rand() * 4, ry = rx * (0.5 + 0.47 * rand());
      for (let j = Math.max(5, Math.ceil(y - ry)); j <= Math.min(CELL - 6, y + ry); j++) {
        const dx = rx * Math.sqrt(Math.max(0, 1 - ((j - y) / ry) ** 2));
        for (let k = Math.max(5, Math.ceil(x - dx)); k <= Math.min(CELL - 6, x + dx); k++) {
          const p = (origin + j * SIZE + k) * 4;
          data[p] = l * (0.58 + l / 590);
          data[p + 1] = l;
          data[p + 2] = 34 + l * 0.68;
          data[p + 3] = 255;
        }
      }
    }
  }
  if (id === 3) {
    for (let i = 0; i < 14; i++) {
      const y = 27 + 15 * i, w = 103 - 7 * i;
      for (const s of [-1, 1]) {
        const reach = s * w * (0.78 + rand() * 0.27);
        for (let j = 5; j >= 0; j--) {
          tuft(128 + reach * j / 5, y + 7 - j * 3 + rand() * 7, 13, 10, 61 + i * 4 + rand() * 72);
        }
      }
    }
  } else if (id === 7) {
    // Looking down over a spruce, the limbs run out from the leader.
    for (let i = 0; i < 29; i++) {
      const a = 2.39996 * i, reach = 105 - i * 2.97;
      for (let j = 1; j <= 4; j++) {
        tuft(128 + Math.cos(a) * reach * j / 4, 128 + Math.sin(a) * reach * j / 4, 12, 13, 65 + i * 4 + 47 * rand());
      }
    }
  } else {
    for (let i = 0; i < 54; i++) {
      const a = 2.39996 * i, r = Math.sqrt(1 - i / 54) * (0.74 + rand() * 0.32);
      const x = 128 + 91 * r * Math.cos(a), y = 128 + 95 * r * Math.sin(a);
      const sun = id < 5 ? (y - 128) * 0.56 : (y - x) * 0.22;
      // Cast pockets of shade between clumps, not at the cutout boundary.
      tuft(x, y, 14 + 12 * rand(), 15 + 11 * rand(), 62 + sun + 87 * rand() + 47 * (1 - r));
    }
  }
}

let atlas;
export function woodlineAtlas() {
  if (atlas) return atlas;
  const data = new Uint8Array(SIZE * SIZE * 4);
  // Straight alpha: bilinear filtering must not bring black in from an
  // uncovered neighbour. Subsequent mips average only covered samples.
  for (let p = 0; p < data.length; p += 4) data[p] = data[p + 1] = data[p + 2] = 137;
  for (let id = 0; id < 8; id++) paint(data, id);
  for (let y = CELL * 2; y < SIZE; y++) data.fill(255, (y * SIZE + CELL * 2) * 4, (y + 1) * SIZE * 4);
  atlas = foliageTexture(data, SIZE, 'woodline');
  return atlas;
}

export function woodline(kind) {
  const [side, plan, width, h, foot, leaf, trunk] = species[kind];
  const root = h * foot, center = (root + h) * 0.5, bark = new THREE.Color(trunk);
  const p = [], n = [], uv = [], profile = [], c = [], tint = [];
  const forkHeight = center * 0.94;
  const bole = y => 0.026 - 0.014 * (y + 0.13) / (forkHeight + 0.13);
  for (const crown of [false, true]) {
    for (const [s, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      if (crown) {
        p.push(s * width * 0.5, t ? h : root, 0);
        n.push(s * 0.27, 1, (t - 0.5) * 0.67);
        c.push(...leaf);
        uv.push((side % 3 + 0.5 + s * 0.495) / 3, (Math.floor(side / 3) + 0.005 + t * 0.99) / 3);
        profile.push(center, width / (h - root), (plan % 3 + 0.5) / 3, (Math.floor(plan / 3) + 0.5) / 3);
      } else {
        const y = t ? forkHeight : -0.13;
        p.push(s * width * bole(y), y, 0);
        n.push(s * 0.46, 0.88, 0);
        c.push(bark.r, bark.g, bark.b);
        uv.push(5 / 6, 5 / 6);
        profile.push(0, 0, 0, 0);
      }
      tint.push(+crown);
    }
  }
  const ix = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
  // A tapered fork joins the lower sprays to the bole. It remains behind
  // the crown in overhead views, rather than being painted onto the canopy.
  if (foot > 0.1) for (const sign of [-1, 1]) {
    const i = tint.length;
    for (const dy of [-0.103, -0.051, 0.167]) {
      const y = root + h * dy;
      p.push(sign * (dy < 0 ? bole(y) : 0.155) * width, y, 0);
      n.push(0.36 * sign, 1, 0);
      c.push(bark.r, bark.g, bark.b);
      uv.push(5 / 6, 5 / 6);
      profile.push(0, 0, 0, 0);
      tint.push(0);
    }
    ix.push(i, i + 1, i + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.normalizeNormals();
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setAttribute('aProfile', new THREE.Float32BufferAttribute(profile, 4));
  g.setAttribute('aTint', new THREE.Uint8BufferAttribute(tint, 1));
  g.setIndex(ix);
  return g;
}

// Only the two non-shadow-casting bands use these views. Work in terrain
// space, before travel of the wind. The shaft always stays upright and rooted.
// Using the camera basis avoids a singular cross product directly overhead.
export const WOODLINE_PROJECT = /* glsl */`
  vec3 right = (vec4(1., 0., 0., 0.) * viewMatrix).xyz;
  vec3 sky = (vec4(0., 1., 0., 0.) * viewMatrix).xyz;
  float scaleY = instanceMatrix[1].y;
  vec3 vertical = vec3(0., 1., 0.);
  vPlan = vec4(0.);
  if (aProfile.x > 0.) {
    float tilt = abs(viewMatrix[1].z);
    float aspect = aProfile.y;
    vertical = sky * sqrt(mix(1., aspect * aspect, tilt * tilt));
    // Keep each treetop's rotation fixed in the landscape during a flyover.
    vec2 q = vec2(dot(instanceMatrix[0].xyz, right), dot(instanceMatrix[2].xyz, right)) / scaleY;
    vec2 d = (fract(uv * 3.) - 0.5) / 3.;
    vPlan = vec4(mat2(q, vec2(q.y, -q.x)) * d, aProfile.zw);
    if (instanceMatrix[0].x < 0.) vMapUv.x -= 2. * d.x;
  }
  vec3 local = vec3(0., aProfile.x, 0.) + right * natP.x + vertical * (natP.y - aProfile.x);
  // Separate the crown and stem in depth, even on a level horizon.
  if (aProfile.x > 0.) local += cross(right, sky) * 0.035;
  mvPosition = vec4(instanceMatrix[3].xyz + scaleY * local, 1.);
`;

export function woodlineShader(sh) {
  sh.vertexShader = 'attribute vec4 aProfile;\nvarying vec4 vPlan;\n' + sh.vertexShader;
  sh.fragmentShader = 'varying vec4 vPlan;\n' + sh.fragmentShader.replace('#include <map_fragment>', /* glsl */`
    vec4 crown = texture2D(map, vMapUv);
    float blend = smoothstep(0.26, 0.92, abs(viewMatrix[1].z));
    if (vPlan.z > 0. && blend > 0.) {
      // A rotated corner must never sample another species.
      vec4 overhead = texture2D(map, vPlan.zw + clamp(vPlan.xy, vec2(-0.163), vec2(0.163)));
      overhead.a *= 1. - smoothstep(0.153, 0.166, length(vPlan.xy));
      crown = mix(crown, overhead, blend);
    }
    diffuseColor *= crown;
  `);
}
