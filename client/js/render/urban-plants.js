// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Planted streets, grounds and editable park pieces. One draw per occupied
// variety/tier, not per tree. World coordinates are independent of camera,
// season and list order, including for rotated modules and resized lots.
import * as THREE from 'three';
import { GU, wettable, uploadUsed } from './scene.js';
import { commonUniforms, FRAG_PARS } from './mats.js';
import { streetLit } from './light.js';
import { canopyMap } from './branch-canopy.js';
import { natureFinish } from './nature-finish.js';
import { standIns } from './warm.js';
import { urbanModel, skyline } from './urban-botany.js';

const cache = new Map(),
  materials = new Map();
const up = new THREE.Vector3(0, 1, 0),
  hidden = new THREE.Matrix4().makeScale(0, 0, 0);
const bounds = new THREE.Sphere();
const bands = ['close', 'mid', 'far'];
const lowGrowth = new Set(['bush', 'hedge', 'hedge_planter', 'flowers', 'border']);
const planted = new Set(['tree', 'tree_pine', 'bush', 'flowers', 'hedge_planter']);
const species = { tree_pine: 'pine' };
const defaults = { pine: '#456e45', spruce: '#466f48', flowers: '#fa9c93', hedge_planter: '#ffffff' };
const ranges = { high: [27, 89, 16, 44], medium: [18, 65, 11, 32], low: [10, 40, 6, 20] };

function noise(x, z) {
  const n = Math.sin(x * 12.37 + z * 38.51) * 43578.13;
  return n - Math.floor(n);
}

// The projection is shared by the colour and shadow passes. Move in world
// wind, not along each tree's local X. Keep masonry and grates still.
function breeze(sh, far) {
  Object.assign(sh.uniforms, { uWind: GU.uWind, uSway: GU.uSway });
  sh.vertexShader =
    `attribute float aTint;
    varying vec3 vWP;
    uniform vec4 uWind, uSway;
    ` +
    sh.vertexShader.replace(
      '#include <project_vertex>',
      `
    vec3 natP = transformed;
    vec4 mvPosition = instanceMatrix * vec4(natP, 1.0);
    ${
      far
        ? ''
        : `
    float h = max(0.0, natP.y - 0.29) * step(aTint, 2.5);
    vec2 dir = uWind.xz / max(0.1,uWind.w);
    float ph = dot(mvPosition.xz,vec2(.13,.09));
    float w = min(uWind.w, 18.0);
    float pulse = .62 + .3*sin(uSway.x-ph) + .08*uWind.y;
    float f = sin(uSway.y*1.7 + 4.*ph + natP.y*2.2) * min(h,1.) * min(1.,aTint);
    mvPosition.xz += dir * (.0016+.0007*w)*h*min(h,10.)*pulse + vec2(-dir.y,dir.x)*f*(.009+.002*w);`
    }
    vWP = (modelMatrix * mvPosition).xyz;
    mvPosition = modelViewMatrix * mvPosition;
    gl_Position = projectionMatrix * mvPosition;`,
    );
}

function finish(line, close) {
  const key = line ? 'line' : close ? 'sprays' : 'grove';
  if (materials.has(key)) return materials.get(key);
  const opts = { side: THREE.DoubleSide, map: canopyMap(), alphaTest: line ? 0.34 : 0.42 };
  const mat = new THREE.MeshLambertMaterial({ ...opts, vertexColors: true, shadowSide: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    commonUniforms(sh);
    breeze(sh, line);
    sh.vertexShader = sh.vertexShader.replace(
      '#include <color_vertex>',
      `
      vColor = vec4(color, 1.0);
      #ifdef USE_INSTANCING_COLOR
        if (aTint == 1.0 || aTint == 3.0) vColor.rgb *= instanceColor.rgb;
      #endif`,
    );
    sh.fragmentShader =
      FRAG_PARS +
      sh.fragmentShader
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);')
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
        if (uNight > 0.001) { ${streetLit('1.55', false)} }`,
        );
    if (!line) natureFinish(sh, { canopy: true, lite: !close, leafMask: 'float(aTint == 1.0 || aTint == 2.0)' });
  };
  mat.customProgramCacheKey = () => 'street-leaves-' + key;
  const depth = new THREE.MeshDepthMaterial({ ...opts, depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (sh) => breeze(sh, line);
  depth.customProgramCacheKey = () => 'street-depth-' + line;
  const pair = { mat: wettable(mat, { darken: 0.14, gloss: 0.32 }), depth };
  materials.set(key, pair);
  return pair;
}

// The first close grove can be kilometres from spawn. Its leaves and
// shadow use different programs from the skyline seen during boot.
export function warmPlantings(out) {
  const { mat, depth } = finish(false, true);
  standIns(mat, { instanced: true, colors: true, depth }, out);
}

function mesh(group, kind, tier, capacity) {
  const band = bands[tier],
    name = 'planted:' + kind + ':' + band;
  let geo = cache.get(name);
  const line = skyline(kind, band);
  if (!geo) {
    geo = urbanModel(kind, band);
    if (!line)
      geo.setAttribute('aFrost', new THREE.Uint8BufferAttribute(new Uint8Array(geo.attributes.position.count), 1));
    cache.set(name, geo);
  }
  const { mat, depth } = finish(line, !tier);
  const im = new THREE.InstancedMesh(geo, mat, capacity);
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3 * capacity), 3).setUsage(
    THREE.DynamicDrawUsage,
  );
  im.customDepthMaterial = depth;
  im.name = name;
  im.userData.plantSplit = { at: 0 };
  im.receiveShadow = true;
  im.castShadow = tier !== 2;
  im.boundingSphere = new THREE.Sphere();
  im.count = 0;
  group.add(im);
  return im;
}

// One slot, even while dragging or changing detail. The editor's existing
// hide/restore routine must keep addressing that slot after a repack.
function write(record, im) {
  const { matrix, color, entry } = record,
    k = im.count++;
  if (entry) {
    if (!record.slot) {
      record.slot = [im, k];
      (entry.ims ||= []).push(record.slot);
    } else {
      record.slot[0] = im;
      record.slot[1] = k;
    }
  }
  // Bounds include a hidden item at its actual spot; restoring it must work
  // even if the camera crossed a tier boundary during a drag.
  bounds.copy(im.geometry.boundingSphere).applyMatrix4(matrix);
  im.boundingSphere.union(bounds);
  im.setMatrixAt(k, entry?._hid ? hidden : matrix);
  im.setColorAt(k, color);
}

export class Plantings {
  constructor(group, frame = null) {
    this.group = group;
    this.frame = frame;
    this.rows = new Map();
    this.meshes = [];
    this.eye = new THREE.Vector3(Infinity, Infinity, Infinity);
  }
  attach(parent) {
    this.group = parent;
    parent.plants = this;
  }
  add(kind, x, y, z, yaw = 0, color, scale = 1, entry = null) {
    if (this.frame) {
      const { x: ox, y: oy, z: oz, rot } = this.frame;
      const c = Math.cos(rot),
        s = Math.sin(rot);
      [x, y, z] = [ox + x * c + z * s, oy + y, oz + z * c - x * s];
      yaw += rot;
    }
    const size = Array.isArray(scale) ? new THREE.Vector3(...scale) : new THREE.Vector3().setScalar(scale);
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromAxisAngle(up, yaw),
      size,
    );
    const tint = new THREE.Color(color || defaults[kind] || '#568b39');
    const flower = kind === 'flowers' || kind === 'border';
    if (kind !== 'hedge_planter') tint.multiplyScalar((flower ? 1.28 : 1.64) * (0.92 + 0.16 * noise(x, z)));
    if (!flower && kind !== 'hedge_planter') {
      tint.r *= 1.21;
      tint.g *= 0.95;
      tint.b *= 0.91;
    }
    let row = this.rows.get(kind);
    if (!row) this.rows.set(kind, (row = { kind, small: lowGrowth.has(kind), records: [], tiers: [] }));
    const plant = { x, y, z, matrix, color: tint, entry, tier: -1, building: this.building };
    row.records.push(plant);
    this.dirty = true;
    return plant;
  }
  item(t, x, y, z, yaw, tint, entry = null) {
    if (!planted.has(t)) return false;
    const seed = noise(x, z);
    const kind = t === 'tree' && seed < 0.29 ? 'rowan' : species[t] || t;
    const size = t === 'tree' || t === 'tree_pine' || t === 'bush' ? 0.93 + 0.128 * seed : 1;
    this.add(kind, x, y, z, yaw, tint, size, entry);
    return true;
  }
  hedge(x0, z0, x1, z1, y = 0, h = 0.97, color = '#447435') {
    const w = x1 - x0,
      d = z1 - z0;
    if (w < 0.05 || d < 0.05) return;
    const along = w >= d,
      length = Math.max(w, d),
      width = Math.min(w, d);
    const count = Math.max(1, Math.round(length / 1.93)),
      step = length / count;
    for (let i = 0; i < count; i++) {
      const x = x0 + (along ? step * (i + 0.5) : w * 0.5),
        z = z0 + (along ? d * 0.5 : step * (i + 0.5));
      const r = noise(x, z);
      this.add('hedge', x, y, z, (along ? 0 : Math.PI / 2) + (r < 0.5 ? Math.PI : 0), color, [
        step / 2,
        ((0.967 + 0.064 * r) * h) / 0.97,
        width / 0.56,
      ]);
    }
  }
  buildingPlot({ frame, building, w, d, h, color, tree, pot }) {
    this.frame = frame;
    this.rooftop = true;
    this.building = building;
    if (pot) {
      this.add('bush', 0, 0, 0, 0, color, pot).smallPot = true;
    } else if (tree) {
      // Even at the widest tier this tree stays in the reserved 2.1 m pad.
      this.add('tree', 0, 0, 0, 0, color, [0.35, 0.423, 0.35]);
      this.add('bush', 0, 0, 0, 0, '#739353', [0.72, h / 0.98, 0.72]);
    } else {
      this.hedge(-w, -d, w, d, 0, h, color);
    }
  }
  update({ camera, q }) {
    const eye = camera.position;
    if (
      this.rooftop &&
      (this.focus !== GU.uFocusB.value || this.cut !== GU.uCutY.value || this.inside !== GU.uInB.value)
    ) {
      this.focus = GU.uFocusB.value;
      this.cut = GU.uCutY.value;
      this.inside = GU.uInB.value;
      this.dirty = true;
    }
    if (this.rooftop && this.zoom !== camera.projectionMatrix?.elements[5]) {
      this.zoom = camera.projectionMatrix?.elements[5];
      this.dirty = true;
    }
    if (!this.dirty && this.level === q.name && this.eye.distanceToSquared(eye) < 2.25) return;
    this.eye.copy(eye);
    this.level = q.name;
    const radii = ranges[this.level] || ranges.medium;
    // These pots belong to the fine building range. Retire their very small
    // plants first, so a plant is never drawn after its container disappears.
    const potRange = Math.min(74, (136 * (camera.projectionMatrix?.elements[5] ?? 2.6)) / 2.6);
    for (const row of this.rows.values()) {
      const { kind, records, tiers, small } = row;
      const near = radii[small ? 2 : 0],
        mid = radii[small ? 3 : 1];
      // Only rewrite the two involved buffers. A step near one trunk must
      // not re-upload every distant tree in town or disturb a fallen tree.
      let changed = 0;
      for (const p of records) {
        const d2 = (eye.x - p.x) ** 2 + (eye.z - p.z) ** 2 + (eye.y - p.y - (small ? 0.52 : 3.4)) ** 2;
        const cut = this.rooftop && (p.building === this.inside || (p.building === this.focus && p.y > this.cut));
        // Hysteresis at both changeovers prevents toggling on an idle camera.
        let next = -1;
        if (!cut && !(p.smallPot && d2 > potRange * potRange)) {
          next = d2 < (near + (p.tier === 0 ? 2 : 0)) ** 2 ? 0 : d2 < (mid + (p.tier === 1 ? 4 : 0)) ** 2 ? 1 : 2;
        }
        if (p.tier === next) continue;
        if (p.tier >= 0) changed |= 1 << p.tier;
        if (next >= 0) changed |= 1 << next;
        p.tier = next;
      }
      if (!changed) continue;
      for (let i = 0; i < tiers.length; i++) {
        if (tiers[i] && changed & (1 << i)) {
          tiers[i].count = 0;
          tiers[i].boundingSphere.makeEmpty();
        }
      }
      for (const p of records) {
        if (p.tier < 0 || !(changed & (1 << p.tier))) continue;
        let im = tiers[p.tier];
        if (!im) {
          im = tiers[p.tier] = mesh(this.group, kind, p.tier, records.length);
          this.meshes.push(im);
        }
        write(p, im);
      }
      for (let i = 0; i < tiers.length; i++) {
        const im = tiers[i];
        if (!im || !(changed & (1 << i))) continue;
        im.userData.plantSplit.at++;
        im.visible = im.count > 0;
        if (!im.visible) continue;
        uploadUsed(im.instanceMatrix, im.count);
        uploadUsed(im.instanceColor, im.count);
        im.boundingSphere.radius += 0.98; // bending in a gust
      }
    }
    this.dirty = false;
  }
  dispose() {
    for (const im of this.meshes) {
      im.removeFromParent();
      im.dispose();
    }
    this.meshes.length = 0;
    this.rows.clear();
  }
}

// Repack before impact animations, not in onBeforeRender: both camera and
// sun must see the same trees, and a collision must never move its neighbour.
export function updatePlantings({ city, terrain, inter, decor, blds, stage }) {
  blds.updatePlants(stage);
  city.plants.update(stage);
  city.roadLayer?.plants?.update(stage);
  terrain?.roadLayer?.plants?.update(stage);
  inter.park.plants?.update(stage);
  inter.foc.plants?.update(stage);
  decor?.plants?.update(stage);
}
