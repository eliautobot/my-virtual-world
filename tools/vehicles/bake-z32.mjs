// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Offline: node tools/vehicles/bake-z32.mjs 1992-Z32-Twin-Turbo.glb
// Source is the self-contained, mirror-fit revision in the studio review
// package. Never fetch models or textures from a provider at game startup.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { MeshoptSimplifier as S } from 'meshoptimizer';
import { deflateSync } from 'three/addons/libs/fflate.module.js';
const data = fs.readFileSync(process.argv[2]);
const sha = createHash('sha256').update(data).digest('hex');
if (sha !== '0eb4422011c72a8294187884d8b6c9f5231ad4762abc03aa937094bea84cdb08')
  throw Error('Expected the two-seat 1992 mirror-fit revision');
const size = data.readUInt32LE(12),
  file = JSON.parse(data.subarray(20, 20 + size));
function values(id) {
  const a = file.accessors[id],
    v = file.bufferViews[a.bufferView],
    C = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType];
  return new C(
    data.buffer,
    data.byteOffset + 28 + size + (v.byteOffset || 0) + (a.byteOffset || 0),
    a.count * { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type]
  );
}
await S.ready;
// Individual image islands get their own padded rect. Keep the period
// controls, upholstery, shift pattern, licence plate and tail lettering.
const rects = [
  [16, 16, 248, 120],
  [16, 144, 120, 120],
  [144, 144, 120, 120],
  [272, 144, 120, 120],
  [8, 272, 504, 194],
  [272, 12, 76, 124],
  [356, 12, 76, 124],
  [526, 10, 384, 110],
  [924, 18, 92, 92],
  [526, 134, 416, 120],
  [528, 266, 256, 60],
  [400, 144, 120, 120],
  [530, 366, 228, 54],
];
const jpeg = execFileSync(
  'python3',
  [
    '-c',
    `
from PIL import Image
import sys,io,json,struct
b=sys.stdin.buffer.read()
n=struct.unpack_from('<I',b,12)[0]
j=json.loads(b[20:20+n])
out=Image.new('RGB',(1024,512),'white')
for im,(x,y,w,h) in zip(j['images'],json.loads(sys.argv[1])):
 v=j['bufferViews'][im['bufferView']];start=28+n+v.get('byteOffset',0)
 rect=Image.open(io.BytesIO(b[start:start+v['byteLength']])).convert('RGB')
 out.paste(rect.resize((w,h),Image.Resampling.LANCZOS),(x,y))
out.save(sys.stdout.buffer,format='JPEG',quality=91,subsampling=0)
`,
    JSON.stringify(rects),
  ],
  { input: data }
);
const solid = {
  Pearl_white: 0xffffff,
  Mirror_paint: 0xffffff,
  Mirror_lens: 0xffffff,
  Glazing: 0x304957,
  Smoked_roof: 0x202f3a,
  Lens_cover: 0xb3bcc5,
  Rear_cover: 0x9ca7b4,
  Polished_metal: 0xa4abb4,
  Projectors: 0xd8ddd6,
  Wheel_enamel: 0xc2c6c9,
  Silvered_parabola: 0xc0c5c8,
  Glass_flutes: 0x777e84,
  Headlamp_prisms: 0xaab4c0,
  Fluted_crystal: 0x959fa8,
  Amber_reflex: 0xe38928,
};
const group = {},
  colors = [],
  types = ['paint', 'details', 'glass', 'wheel'];
let triangles = 0,
  count = 0;
for (const node of file.nodes) {
  if (node.mesh == null) continue;
  const parent = file.nodes.find((o) => o.children?.includes(file.nodes.indexOf(node))),
    key = parent.name;
  const wheel = key.startsWith('Wheel_');
  if (wheel && !key.startsWith('Wheel_Front_')) continue;
  const a = file.meshes[node.mesh].primitives[0],
    material = file.materials[a.material],
    t = material.name;
  if (wheel && (t === 'Sidewall_relief' || (key.endsWith('_R') && t === 'Rubber'))) continue;
  // Preserve the matched loops around the mirror. Decimating separate
  // materials independently opens gaps between the lip, lens and paint.
  const mirror = t.startsWith('Mirror_'),
    glass = material.alphaMode === 'BLEND' || t === 'Mirror_lens',
    paint = t === 'Pearl_white' || t === 'Mirror_paint';
  const target = wheel ? 'wheel' : paint ? 'paint' : glass ? 'glass' : 'details';
  const b = (group[target] ??= { verts: [], idx: [] }),
    p = values(a.attributes.POSITION),
    normal = values(a.attributes.NORMAL);
  const pivot = wheel ? [0, 0, 0] : parent.translation || [0, 0, 0],
    joint = { Door_R: 2, Door_L: 1, Steering: 5 }[key] || 0;
  const m = material.pbrMetallicRoughness,
    base = m.baseColorFactor || [1, 1, 1, 1];
  const image = m.baseColorTexture && file.textures[m.baseColorTexture.index].source;
  const uv = image != null ? values(a.attributes.TEXCOORD_0) : null;
  let color =
    solid[t] ??
    (uv ? 0xffffff : base.slice(0, 3).reduce((c, x) => c * 256 + Math.round(255 * Math.min(1, x) ** (1 / 2.2)), 0));
  if (t === 'Ruby_stop' && key === 'Optics') color = 0x85252b;
  if (t === 'Glass_flutes' && key === 'Optics') color = 0xc7cbce;
  if (!colors.includes(color)) colors.push(color);
  const ci = colors.indexOf(color);
  let index = Uint32Array.from(values(a.indices));
  let ratio = 0.034;
  if (paint) ratio = key === 'Monocoque' ? 0.102 : 0.16;
  else if (glass) ratio = t === 'Glazing' ? 0.366 : t === 'Headlamp_prisms' || t === 'Fluted_crystal' ? 0.044 : 0.145;
  else if (wheel) ratio = t === 'Rubber' ? 0.069 : 0.028;
  else if (key === 'Optics') ratio = /Ruby_stop|Projectors|Amber$/.test(t) ? 0.127 : 0.044;
  else if (key === 'Charcoal_cabin') ratio = 0.052;
  else if (key === 'Steering') ratio = 0.079;
  if (t === 'French_seams' || t === 'Duct_mesh') ratio = 0.012;
  if (!mirror && index.length > 420) {
    const flags = ['Permissive', 'ErrorAbsolute'];
    if (!paint && !glass && !wheel) flags.push('Prune');
    const lock = new Uint8Array(p.length / 3);
    for (let i = 0; i < lock.length; i++) {
      const x = p[3 * i],
        y = p[3 * i + 1],
        z = p[3 * i + 2];
      // Preserve the transverse lens datum, roof peak and real contact patch.
      if (
        (t === 'Lens_cover' && z < 1.5952) ||
        (paint && key === 'Monocoque' && (Math.abs(x) > 0.89499 || y > 1.24992 || z > 2.1528)) ||
        (t === 'Rubber' && y < -0.31567)
      )
        lock[i] = 1;
    }
    const weight = paint || (glass && !['Headlamp_prisms', 'Fluted_crystal'].includes(t)) ? 0.021 : 0.002;
    [index] = S.simplifyWithAttributes(
      index,
      p,
      3,
      normal,
      3,
      [weight, weight, weight],
      lock,
      3 * Math.max(12, Math.floor((index.length / 3) * ratio)),
      0.15,
      flags
    );
  }
  // The study used double-sided sheets. Orient each disconnected window
  // island consistently so only its outside gets the strong sky reflection.
  if (glass && !mirror) {
    const parent = Array.from({ length: p.length / 3 }, (_, i) => i);
    function root(i) {
      while (parent[i] !== i) {
        parent[i] = parent[parent[i]];
        i = parent[i];
      }
      return i;
    }
    for (let i = 0; i < index.length; i += 3) {
      const a = root(index[i]);
      parent[root(index[i + 1])] = a;
      parent[root(index[i + 2])] = a;
    }
    const score = new Map();
    for (const id of new Set(index)) {
      const j = 3 * id,
        r = root(id);
      const dot =
        (p[j] + pivot[0]) * normal[j] +
        (p[j + 1] + pivot[1] - 0.72) * normal[j + 1] +
        (p[j + 2] + pivot[2]) * 0.46 * normal[j + 2];
      score.set(r, (score.get(r) || 0) + dot);
    }
    for (let i = 0; i < index.length; i += 3)
      if (score.get(root(index[i])) < 0) {
        const v = index[i];
        index[i] = index[i + 1];
        index[i + 1] = v;
      }
    for (const id of new Set(index)) if (score.get(root(id)) < 0) for (let k = 0; k < 3; k++) normal[3 * id + k] *= -1;
  }
  const byId = new Map(),
    old = b.idx.length;
  for (const id of index) {
    if (!byId.has(id)) {
      const o = id * 3,
        buf = Buffer.alloc(14);
      for (let i = 0; i < 3; i++) {
        let u = p[o + i] + pivot[i];
        // Close the 1.1 mm roundoff at the front bumper datum after reduction.
        if (!wheel && i === 2 && u > 2.1) u = 2.1 + (u - 2.1) * (0.055 / 0.0539);
        buf.writeInt16LE(Math.round(u * 10000), i * 2);
        buf.writeInt8(Math.round(normal[o + i] * 127), 6 + i);
      }
      buf[9] = (joint === 5 ? 3 : joint) * 64 + ci;
      if (uv) {
        const [x, y, w, h] = rects[image],
          clamp = (v) => Math.min(1, Math.max(0, v));
        buf.writeUInt16LE(Math.round((65535 * (x + 1 + clamp(uv[id * 2]) * (w - 2))) / 1024), 10);
        buf.writeUInt16LE(Math.round((65535 * (y + 1 + clamp(uv[id * 2 + 1]) * (h - 2))) / 512), 12);
      } else {
        buf.writeUInt16LE(262, 10);
        buf.writeUInt16LE(525, 12);
      }
      byId.set(id, b.verts.length);
      b.verts.push(buf);
    }
    b.idx.push(byId.get(id));
  }
  if (process.env.STATS) console.log(key, t, (b.idx.length - old) / 3, byId.size);
}
if (colors.length > 64) throw Error('palette overflow ' + colors.length);
const chunks = [],
  header = [];
for (const key of types) {
  const { verts, idx } = group[key],
    factor = key === 'wheel' ? 4 : 1;
  count += factor * verts.length;
  triangles += (factor * idx.length) / 3;
  header.push([key, verts.length, idx.length]);
  chunks.push(Buffer.concat(verts), Buffer.from(new Uint16Array(idx).buffer));
  console.log(key, verts.length, idx.length / 3);
}
const payload = Buffer.from(deflateSync(Buffer.concat(chunks), { level: 9 })).toString('base64');
console.log({ triangles, count, bytes: payload.length, colors: colors.length });
if (triangles > 27500 || count >= 28000) throw Error('Vehicle render budget exceeded');
const notice = fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n')[0];
fs.writeFileSync(
  'client/js/render/z32-tt-mesh.js',
  notice +
    '\n// Generated by tools/vehicles/bake-z32.mjs. Source SHA-256: ' +
    sha +
    '\nexport const batches=' +
    JSON.stringify(header) +
    ', palette=' +
    JSON.stringify(colors) +
    ";\nexport const texture='data:image/jpeg;base64," +
    jpeg.toString('base64') +
    "';\nexport const payload='" +
    payload +
    "';\n"
);
