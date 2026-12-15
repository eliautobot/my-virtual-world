// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Offline: node tools/vehicles/bake-z32.mjs Z32-Cabin-Studio.glb
// Source/asset credit and rebuilding: docs/features/z32.md. The live client
// needs only the generated module. No remote downloads or GLB parser at boot.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { MeshoptSimplifier as S } from 'meshoptimizer';
import { deflateSync } from 'three/addons/libs/fflate.module.js';

const data = fs.readFileSync(process.argv[2]);
const sha = createHash('sha256').update(data).digest('hex');
if (sha !== '412dd552dbcf19476ae059c1d10e3a59fbef596d3e71eedd4e8e810664a6ba15')
  throw Error('Expected the 1992 two-seat Z32 Cabin Studio edition');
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
// Atlas crop, local width and vertical range (mm), sculpted source meshes.
const panels = {
  radio: [16, 16, 342, 406, 194, 556, 788, ['Cabin • Bose cassette deck and clock', 'Cabin • Vent fascia']],
  air: [374, 16, 150, 286, 85, 700, 860, ['Cabin • Automatic climate • wipers']],
  lights: [536, 16, 150, 286, 85, 700, 860, ['Cabin • Lighting • cruise control']],
  dials: [374, 316, 300, 96, 332, 712, 825, ['Cabin • Twin Turbo • gauge faces']],
  gear: [700, 16, 112, 112, 40, -20, 20, ['Cabin • Five-speed • leather knob']],
  plate: [700, 144, 310, 150, 308, 354, 502, ['Relief • Apron']],
  badge: [700, 306, 310, 96, 284, 762, 836, ['Relief • Rear light panel']],
  horn: [16, 432, 216, 70, 228, 714, 787, ['Relief • Steering']],
};
const jpeg = execFileSync('python3', [fileURLToPath(new URL('./z32-atlas.py', import.meta.url)), process.argv[2]], {
  input: JSON.stringify(panels),
});
const types = ['paint', 'details', 'glass', 'wheel'];
const group = Object.fromEntries(types.map((k) => [k, { verts: [], idx: [] }]));
let triangles = 0,
  count = 0;
const colors = [],
  fittings = [],
  cabinSpans = [];
const parents = new Map(file.nodes.flatMap((o) => (o.children || []).map((id) => [file.nodes[id], o])));
const clamp = (u) => Math.min(1, Math.max(0, u));
function vertex(b, pos, n, joint, color, rect, u = 0, v = 0) {
  const buf = Buffer.alloc(14);
  for (let k = 0; k < 3; k++) {
    buf.writeInt16LE(Math.round(10000 * pos[k]), 2 * k);
    buf.writeInt8(Math.round(n[k] * 127), 6 + k);
  }
  if (!colors.includes(color)) colors.push(color);
  buf[9] = (joint === 5 ? 3 : joint) * 64 + colors.indexOf(color);
  const [x, y, w, h] = rect || [2, 2, 6, 6];
  buf.writeUInt16LE(Math.round((65535 * (x + 1 + clamp(u) * (w - 2))) / 1024), 10);
  buf.writeUInt16LE(Math.round((65535 * (y + 1 + clamp(v) * (h - 2))) / 512), 12);
  return b.verts.push(buf) - 1;
}
// Keep the wheelbase of the road rig and fit the two overhangs independently.
// The cabin, glazing and painted seams all use exactly the same transform.
function station(z) {
  if (z > 1.234532) return 1.245 + ((z - 1.234532) * 0.91) / (2.1349 - 1.234532);
  if (z < -1.22905) return -1.205 + ((z + 1.22905) * 0.95) / (2.1498 - 1.22905);
  return -1.205 + ((z + 1.22905) * 2.45) / (1.234532 + 1.22905);
}
function body(x, y, z) {
  return [x * 1.0108 + Math.sign(x) * Math.max(0, Math.abs(x) - 0.895) * 0.0886, (y * 1.25) / 1.251, station(z)];
}
// Preserve our lamp tags (night & brake shaders) and distinguish the silvered
// mirror backs from transmissive glazing. These are MVW colours, not shaders.
const finishes = {
  Pearl: 0xffffff,
  Mirror: 0xffffff,
  'Clear cover': 0xb6c3cb,
  Windshield: 0x434f60,
  'Side glass': 0x394453,
  'Quarter tint': 0x333d4c,
  'Roof tint': 0x252d3a,
  'Hatch tint': 0x36404f,
  Projector: 0xd8ddd6,
  Ruby: 0x85252b,
  'Brake lens': 0x85252b,
  'Red lens': 0x85252b,
  'Amber lens': 0xed7317,
  'Reverse lens': 0xd9d9d4,
  'Fluted glass': 0xbdbbb5,
  Rubber: 0x242529,
  'Rubber trim': 0x242529,
  Seals: 0x1a1b20,
  'Dash grain': 0x393a40,
  'Italian black': 0x3b3c42,
  'Seat panels': 0x484950,
  Alcantara: 0x484950,
  'Charcoal insert': 0x393a40,
  Steer: 0x323338,
  Hamstring: 0x3b3c42,
  Button: 0x323338,
  Wipers: 0x242529,
  'Grey metal': 0x8d9097,
  'Headlamp well': 0x181a21,
  Inset: 0x323338,
  Metal: 0x8d9097,
  Garnish: 0x191a1e,
  Edge: 0x191a1e,
  Moulding: 0x2a2b30,
  Pewter: 0x666971,
  Poly: 0x242529,
  Nappa: 0x393a40,
  'Boot leather': 0x242529,
  'Carpet fleck': 0x242529,
  Intake: 0x111217,
  Undertray: 0x191a1e,
};
function finish(m, t) {
  if (t in finishes) return finishes[t];
  return m.pbrMetallicRoughness.baseColorFactor
    .slice(0, 3)
    .reduce((c, v) => 256 * c + Math.round(255 * v ** (1 / 2.2)), 0);
}
const flat = new Set(Object.values(panels).flatMap((p) => p[7]));
function ratio(name, t, key) {
  if (key === 'wheel') return t === 'Rubber' ? 0.19 : t === 'Bronze' ? 0.133 : t === 'Steel' ? 0.038 : 0.107;
  if (key === 'glass') return t === 'Mirror' ? 0.7 : t === 'Clear cover' ? 0.245 : 0.275;
  if (key === 'paint') {
    if (name.startsWith('Mirror')) return 0.061;
    if (name === 'Aerial') return 0.026;
    return /Hood|Fender|Door|Nose panel|Skirt/.test(name) ? 0.148 : 0.102;
  }
  if (/Thread|Yarn|Piping|Screw|Emboss/.test(t)) return 0;
  if (name.startsWith('Relief')) return /Door\.|Headlamp.*$/.test(name) && /Alloy|Chromium/.test(t) ? 0.082 : 0;
  if (name.startsWith('Cabin')) {
    if (/Five-speed/.test(name)) return t === 'Steer' ? 0.049 : 0;
    if (/Head restraint|Drivers|Passenger|Backrest/.test(name)) return 0.043;
    if (/Rails|scuff|Transmission|Pedal/.test(name)) return 0.011;
    if (/Rim sleeve/.test(name)) return 0.064;
    if (/boot|Arm pad|Release|leather and button/.test(name)) return 0.037;
    return 0.021;
  }
  if (t === 'Carpet') return 0.044;
  if (/Steering/.test(name)) return 0.158;
  if (/Tail lamp/.test(name)) return /lens/.test(t) ? 0.132 : 0;
  if (name === 'Spoiler') return t === 'Ruby' ? 0 : 0.16;
  if (/Headlamp|lamp|Indicator/.test(name)) return 0.162;
  if (/Windshield|Window|Door|Front bumper|Rear light panel|Nose panel/.test(name)) return 0.092;
  if (/Hatch|Coachwork/.test(name)) return 0.061;
  if (/Upright/.test(name)) return 0.155;
  if (/Dashboard|Console|Instruments/.test(name)) return 0.118;
  if (/Floorpan|Rear wiper/.test(name)) return 0.027;
  if (/Exhaust/.test(name)) return 0.053;
  return 0.054;
}
for (const node of file.nodes) {
  if (node.mesh == null) continue;
  const name = node.name.replace(/^Trace • /, '');
  const tire = name === 'Tyre.FL',
    rim = /^Bronze10\.F/.test(name),
    wheel = tire || rim;
  if (!wheel && /^(Tyre|Bronze10)\./.test(name)) continue;
  // Four wheels share one rolling hub. Front and back faces supply both
  // outboard sides without mirroring an instance or rolling the calipers.
  if (flat.has(name) && !name.includes('Five-speed')) continue;
  let pivot = [0, 0, 0],
    joint = 0,
    slot = '';
  for (let n = node; n; n = parents.get(n)) {
    if (n.translation) pivot = pivot.map((v, k) => v + n.translation[k]);
    if (n.name === 'Door.LH') joint = 1;
    if (n.name === 'Door.RH') joint = 2;
    if (n.name === 'Steering') joint = 5;
    if (n.name === 'Spoiler') slot = 'wing';
    if (n.name.startsWith('Skirt.')) slot = 'sill';
  }
  for (const a of file.meshes[node.mesh].primitives) {
    const mat = file.materials[a.material],
      t = mat.name.slice(6);
    const glass = /^(Mirror|Clear cover|Windshield|Side glass|Quarter tint|Roof tint|Hatch tint)$/.test(t);
    const key = wheel ? 'wheel' : t === 'Pearl' ? 'paint' : glass ? 'glass' : 'details';
    const scale = ratio(name, t, key);
    if (!scale) continue;
    const b = group[key],
      color = finish(mat, t);
    const p = Float32Array.from(values(a.attributes.POSITION)),
      normal = values(a.attributes.NORMAL);
    const lock = new Uint8Array(p.length / 3);
    let index = Uint32Array.from(values(a.indices));
    for (let i = 0; i < p.length; i += 3) {
      const [x, y, z] = [p[i], p[i + 1], p[i + 2]];
      if (wheel) {
        const f = 0.3157 / 0.3009;
        p.set([x, y * f, z * f], i);
      } else if (name.startsWith('Upright')) {
        p.set(
          [x + Math.sign(pivot[0]) * (pivot[2] < 0 ? 0.7675 : 0.7475), y + 0.3157, z + (pivot[2] < 0 ? -1.205 : 1.245)],
          i
        );
      } else p.set(body(x + pivot[0], y + pivot[1], z + pivot[2]), i);
      // Retain the low points under both feet. Without them the simplifier
      // can stretch a triangle across the tub, above the removable mats.
      if (t === 'Carpet' && p[i + 1] < 0.23 && p[i + 2] > -0.28) lock[i / 3] = 1;
      if (wheel ? p[i + 1] < -0.31565 : Math.abs(p[i]) > 1.02995 || p[i + 1] > 1.24995 || Math.abs(p[i + 2]) > 2.15495)
        lock[i / 3] = 1;
    }
    // The barrel is identical on L/R. Only the outward lip, hub and
    // ten spokes are needed on the second side of the shared wheel.
    if (name === 'Bronze10.FR' && t === 'Bronze') {
      const front = [];
      for (let k = 0; k < index.length; k += 3)
        if (p[3 * index[k]] + p[3 * index[k + 1]] + p[3 * index[k + 2]] < -0.165)
          front.push(index[k], index[k + 1], index[k + 2]);
      index = Uint32Array.from(front);
    }
    const flags = ['Permissive', 'ErrorAbsolute'];
    if (key === 'details' && !/Garnish|Seals|lamp|Indicator/.test(t + name)) flags.push('Prune');
    const w = key === 'paint' || glass ? 0.026 : wheel ? 0.002 : 0.006;
    [index] = S.simplifyWithAttributes(
      index,
      p,
      3,
      normal,
      3,
      [w, w, w],
      lock,
      3 * Math.max(8, Math.floor((scale * index.length) / 3)),
      0.15,
      flags
    );
    const start = b.idx.length,
      byId = new Map();
    const optic = /Tail lamp|Indicator|Fog lamp/.test(name) || t === 'Reflector';
    const coord = file.accessors[a.attributes.POSITION];
    for (const id of index) {
      if (!byId.has(id)) {
        const i = 3 * id,
          pos = p.subarray(i, i + 3),
          norm = normal.subarray(i, i + 3);
        const u = optic
          ? (Math.abs(pos[0]) / 1.0108 -
              Math.min(Math.abs(coord.min[0] + pivot[0]), Math.abs(coord.max[0] + pivot[0]))) /
            (coord.max[0] - coord.min[0])
          : 0;
        const v = optic ? ((pos[1] * 1.251) / 1.25 - pivot[1] - coord.min[1]) / (coord.max[1] - coord.min[1]) : 0;
        byId.set(id, vertex(b, pos, norm, joint, color, optic ? [496, 422, 512, 72] : null, u, v));
      }
      b.idx.push(byId.get(id));
    }
    // Mark only the details that have a physical counterpart in the
    // dedicated near cockpit. The two LODs never draw coplanar surfaces.
    if (
      key === 'details' &&
      ((name.startsWith('Cabin • ') && !name.includes('Mat and scuff')) ||
        ['Steering', 'Cabin tub', 'Dashboard', 'Console', 'Instruments', 'Relief • Dashboard', 'Relief • Steering'].includes(name) ||
        (name.startsWith('Door.') && t === 'Dash grain'))
    ) {
      const end = b.verts.length;
      if (byId.size) cabinSpans.push([end - byId.size, end]);
    }
    if (slot) fittings.push([slot, types.indexOf(key), start, b.idx.length]);
    if (process.env.STATS) console.log(name, t, index.length / 3, byId.size);
  }
}
// Resurface the instrument binnacle, switch pods and embossed decals with
// the orthographic bake. Keep the physical shift knob and steering joint.
function face(name, columns, rows, point, normal, reverse = false) {
  const b = group.details,
    base = b.verts.length;
  const r = panels[name],
    length = Math.hypot(...normal);
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= columns; i++) {
      const u = i / columns,
        v = j / rows;
      const p = point((u - 0.5) * r[4], r[6] - v * (r[6] - r[5]));
      vertex(
        b,
        body(...p.map((x) => x / 1000)),
        normal.map((x) => x / length),
        name === 'horn' ? 5 : 0,
        0xffffff,
        r,
        u,
        v
      );
      if (i && j) {
        const f = base + j * (columns + 1) + i;
        const pair = [f - columns - 2, f - 1, f, f - columns - 2, f, f - columns - 1];
        b.idx.push(...(reverse ? pair.reverse() : pair));
      }
    }
}
const cabinStart = group.details.verts.length;
face(
  'radio',
  6,
  3,
  (u, h) => [-u * (1 + 0.00042 * (h - 670)), h, 97 + 0.972 * (h - 554) - 0.00014 * u * u],
  [0, 0.972, -1]
);
for (const s of [-1, 1])
  face(
    s === -1 ? 'air' : 'lights',
    1,
    1,
    (u, h) => [357 + s * (208 - 0.084 * (h - 782)) - u, h, 132 + 0.305 * (h - 771) + 0.18 * s * u],
    [-0.18 * s, 0.305, -1]
  );
face('dials', 1, 1, (u, h) => [357 - u, h, 237 + 0.666 * (h - 748)], [0, 0.666, -1]);
face('gear', 6, 6, (u, v) => [6 - u, 689 - 0.0129 * (u * u + v * v), 48 + v], [0, 1, 0]);
face('horn', 2, 1, (u, h) => [356 - u, h, 9 + 0.0005 * u * u], [0, 0, -1]);
cabinSpans.push([cabinStart, group.details.verts.length]);
face('plate', 1, 1, (u, h) => [u, h, -2102], [0, 0, -1], true);
face('badge', 4, 1, (u, h) => [u, h, -2037 + 0.00014 * u * u + 0.18 * (h - 762)], [0, 0, -1], true);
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
    '\n// Vehicle references: /assets/vehicles/VEHICLE-REFERENCE-RECORD.txt\n// Generated by tools/vehicles/bake-z32.mjs. Source SHA-256: ' +
    sha +
    '\nexport const batches=' +
    JSON.stringify(header) +
    ', palette=' +
    JSON.stringify(colors) +
    ', fittings=' +
    JSON.stringify(fittings) +
    ', cabinSpans=' +
    JSON.stringify(cabinSpans) +
    ";\nexport const texture='data:image/jpeg;base64," +
    jpeg.toString('base64') +
    "';\nexport const payload='" +
    payload +
    "';\n"
);
