// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as T from 'three';
import { brakeColour, castingSize } from '../../../shared/garage.js';
import { castings } from './brake-castings.js';
import { decode } from './garage-kits.js';

// The old non-rolling calipers are baked into the chassis detail pass.
// Restrict replacement to known brake material swatches (linear RGB bytes)
// within each hub. Never edit positions or a shared index, even in close LOD.
const fittings = {
  sedan: [[127, 8, 6]],
  veloce: [[87, 3, 4]],
  suv: [[79, 12, 8]],
  pickup: [[175, 55, 10]],
  z32: [[18, 21, 27]],
  nsx: [[18, 19, 20]],
  gtr: [
    [216, 62, 4],
    [4, 5, 6],
    [80, 85, 88],
  ],
  f40: [[8, 8, 10]],
  gt3: [[239, 144, 6]],
  f8: [[198, 9, 4]],
  p930: [[116, 71, 23]],
  rx7: [[105, 6, 4]],
};
export function omitCalipers(g, model, a) {
  const swatches = fittings[model];
  if (!swatches) return;
  const { position: p, color: c } = g.attributes,
    index = g.index.array,
    flagged = new Uint8Array(p.count);
  const radius2 = (a.wheel.radius * 0.78) ** 2;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    if (y > 0.85 || y < 0 || Math.abs(x) < 0.45) continue;
    if (!a.wheels.some(({ centre: [u, v, w] }) => Math.abs(x - u) < 0.16 && (y - v) ** 2 + (z - w) ** 2 < radius2))
      continue;
    if (
      swatches.some(
        ([r, b, t]) =>
          Math.abs(255 * c.getX(i) - r) < 1.1 &&
          Math.abs(255 * c.getY(i) - b) < 1.1 &&
          Math.abs(255 * c.getZ(i) - t) < 1.1
      )
    )
      flagged[i] = 1;
  }
  const out = new index.constructor(index.length);
  let n = 0;
  for (let i = 0; i < index.length; i += 3) {
    const u = index[i],
      v = index[i + 1],
      w = index[i + 2];
    if (flagged[u] && flagged[v] && flagged[w]) continue;
    out[n++] = u;
    out[n++] = v;
    out[n++] = w;
  }
  g.userData.brakeFaces = (index.length - n) / 3;
  if (n !== index.length) g.setIndex(new T.BufferAttribute(out.slice(0, n), 1));
}

// Rolling radius / axial back / axial front (the latter two in half-widths).
// Fit the smaller common clearance of traffic and close-up stock meshes.
// Closed aero covers deliberately stay on the outside of the brake hardware.
const factory = {
  compact:[.49,.583,.675], taxi:[.49,.583,.675], sedan:[.526,.664,.732],
  z32:[.55,.39,.59], apex:[.55,.397,.436], veloce:[.54,.537,.576],
  suv:[.49,.61,.73], pickup:[.44,.68,.765], ridgeback:[.415,.355,.434],
  monarch:[.435,.36,.43], cybertruck:[.49,.17,.295],
  nsx:[.525,.30,.52], gtr:[.56,.24,.45], f40:[.50,.075,.275],
  gt3:[.56,.27,.47], f8:[.555,.245,.455], p930:[.445,.205,.375], rx7:[.525,.13,.315],
};
export function brakeFit(a, rims, spec, build) {
  const R = a.wheel.radius, model = spec.model;
  if (rims?.userData.rotor) return [rims.userData.rotor,.235,.345,true];
  // Keep completely stock models byte-for-byte unchanged.
  if (!(build.brakes || build.caliper || build.caliperPaint)) return null;
  if (!rims) {
    const [radius, back, front] = factory[model];
    return [radius * R, back, front, false];
  }
  if (!rims.attributes.aCoachFinish) return [(spec.truck ? .65 : .756) * .736 * R, .382, .49, true];
  // Atelier wheels have two possible dish diameters. Read the actual disc
  // perimeter at x = 27 / 150 of half-width instead of looking up names.
  const p = rims.attributes.position, h = rims.boundingBox.max.x;
  let radius = 0;
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(p.getX(i)/h - .18) > .003) continue;
    const r = Math.hypot(p.getY(i), p.getZ(i));
    if (r < R * (spec.truck ? .56 : .66)) radius = Math.max(radius, r);
  }
  return [radius || R * (spec.truck ? .51 : .59), .265, .36, true];
}

// Three independently fitted Blender banks. The nominal disc is 360 mm,
// with friction faces at +/-23 mm. Keep the bridges outside its perimeter;
// factory assemblies have their own inboard hardware behind the disc.
const hardware = [0, 0, 0x222733, 0x464e58, 0x919ba5, 0xd7dce4, 0xd4a558, 0x090c10, 0xf6f7fb, 0x473532]
  .map((hex) => new T.Color(hex));

export function castingGeometry(size, paint, rotor = 0.18, back = 0.023, front = 0.062, full = true, inner = 0.023, relief = 0) {
  const enamel = new T.Color(paint);
  const lettering = enamel.r * 0.213 + enamel.g * 0.715 + enamel.b * 0.072 > 0.45 ? hardware[2] : hardware[8];
  const blocks = castings[(size || 3) - 1].slice(0, full ? 3 : 1).map(decode);
  const count = blocks.reduce((n, b) => n + b.count, 0);
  const reliefId = new Uint8Array(count);
  const pos = new Float32Array(3 * count), colors = new Float32Array(3 * count), normals = new Int8Array(3 * count);
  const index = new Uint16Array(blocks.reduce((n, b) => n + b.size, 0));
  const radial = rotor / 0.18, outboard = (front - back) / 0.039;
  const across = (back + inner) / 0.046;
  const normal = new T.Vector3();
  let base = 0, at = 0;
  for (const src of blocks) {
    for (let i = 0; i < src.count; i++) {
      const j = i * 3, k = 3 * base + j, x = src.pos[j];
      pos[k] = x >= 0.023 ? back + (x - 0.023) * outboard :
        x <= -0.023 ? -inner + (x + 0.023) * radial : back + (x - 0.023) * across;
      // The Veloce hub and the deep eight-lug utility bell need extra
      // room inside. Relieve the inner edge without moving the pad bridge.
      const y = src.pos[j + 1], z = src.pos[j + 2];
      const scale = relief ? radial * (1 + relief * Math.max(0, 0.18 / Math.hypot(y, z) - 1)) : radial;
      pos[k + 1] = y * scale;
      pos[k + 2] = z * scale;
      // Preserve the forged bevel shading even in a shallow wheel pocket.
      normal.fromArray(src.normals, j);
      normal.x *= radial / Math.max(radial * 0.78, x >= 0.023 ? outboard : x <= -0.023 ? radial : across);
      normal.normalize().multiplyScalar(127).round().toArray(normals, k);
      const code = src.codes[i];
      // Fixed shutter strata: enamel, bright/dark lettering, fasteners.
      reliefId[base + i] = code === 0 || code === 3 || code === 9 ? 0 : code === 8 ? (lettering === hardware[8] ? 16 : 32) : 48;
      (code === 0 ? enamel : code === 8 ? lettering : hardware[code]).toArray(colors, k);
    }
    for (const i of src.indices) index[at++] = base + i;
    base += src.count;
  }
  const g = new T.BufferGeometry();
  g.name = 'MVW • Forged ' + (size || 3);
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.BufferAttribute(normals, 3, true));
  g.setAttribute('color', new T.BufferAttribute(colors, 3));
  g.setAttribute('castingLayer', new T.BufferAttribute(reliefId, 1));
  g.setIndex(new T.BufferAttribute(index, 1));
  return g;
}

export function raceBrakes(a, fit, model, build) {
  const [rotor, back, front, bridge] = fit;
  const h = Math.min(-a.wheel.geometry.boundingBox.min.x, a.wheel.geometry.boundingBox.max.x);
  const size = castingSize(build), paint = brakeColour(model, build);
  const span = [77, 54, 65, 77, 91, 104, 117][size] / 180;
  const pistons = [4, 2, 4, 4, 6, 6, 8][size];
  const relief = (!bridge && model === 'veloce') || (bridge && rotor < 0.44 * a.wheel.radius) ? 0.27 : 0;
  const geometry = castingGeometry(size, paint, rotor, back * h, front * h, bridge, 0.014 * h, relief);
  const material = new T.MeshPhongMaterial({ vertexColors: true, shininess: 52, specular: 0x474a50 });
  const mesh = new T.InstancedMesh(geometry, material, 4);
  mesh.name = 'Racing · fixed calipers';
  mesh.userData.frontPlane = (front + 0.024) * h;
  mesh.userData.casting = { size, paint, span, rotor, pistons };
  mesh.frustumCulled = false;
  return mesh;
}
