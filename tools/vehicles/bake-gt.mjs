// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// node tools/vehicles/bake-gt.mjs /path/to/Seven-GT [model]
// No original textures, mappings or shaders. See docs/features/seven-gt.md.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { deflateRawSync, deflateSync } from 'node:zlib';
import { MeshoptSimplifier as S } from 'meshoptimizer';
import { Color } from 'three';
import { gtFleet } from '../../shared/gt-fleet.js';
import { machinedLamps, aperture as lampOpening, oldCartridge, blankCarrier } from './gt-optics.mjs';
import { castBadges, pinwork } from './gt-crests.mjs';
import { fit } from './gt-fit.mjs';
const root = process.argv[2];
const files = fs
  .readdirSync(root + '/GLB')
  .filter((f) => f.endsWith('.glb'))
  .sort();
const hashes = [
  '05e4a2430b0361ca58c59a8fc50a1bf2f5b3adc94b794ab36594c51044d5d6eb',
  'e4e40cd051b9a1ad07cb0d93f25a44418924df2b1e7409d4efec0c358d459d2d',
  'a13f5356324155362243f5073003dec8d5d6b26f397663006aaac9b01952d175',
  '294532625c86f60cf0e334db51e6e53ea607acfc646919895d8fcafa940adec0',
  '9964e7621924defb123e76cb9dc89e90aacfe14793134210a18bae11da863d53',
  'e41d545dae94644d266df166b0d0e4036d68f23cc21b9c49f281aee615a03e06',
  '21cbd96a949dc5d557bf0096ebf2845a0adb03f63ffb257f756b318dd53dc5f4',
];
const notice = fs.readFileSync(import.meta.filename, 'utf8').split('\n')[0];
const mod = 'client/js/render/gt-';
await S.ready;
for (const [i, m] of gtFleet.entries()) if (!process.argv[3] || process.argv[3] === m.n) bake(m, i);

// A welded shell needs an actual cut at the shut line, not selection by
// triangle centre: one large facet might span both the door and quarter.
// Split only crossing triangles. Shared edge samples meet when closed.
function splitDoors(e, indices, box, dz) {
  if (!box) return indices;
  const [minX, low, high, rear, front] = box,
    p = Array.from(e.p),
    normal = Array.from(e.normal);
  const cuts = new Map(),
    out = [],
    joints = [];
  function save(poly, j) {
    for (let i = 2; i < poly.length; i++) {
      if (poly[0] === poly[i - 1] || poly[i] === poly[0] || poly[i] === poly[i - 1]) continue;
      out.push(poly[0], poly[i - 1], poly[i]);
      joints.push(j);
    }
  }
  for (let k = 0; k < indices.length; k += 3) {
    let poly = [indices[k], indices[k + 1], indices[k + 2]];
    const side = p[poly[0] * 3] + p[poly[1] * 3] + p[poly[2] * 3] > 0 ? 1 : -1;
    for (const [d, s, t] of [
      [0, side, minX],
      [1, 1, low],
      [1, -1, high],
      [2, 1, rear + dz],
      [2, -1, front + dz],
    ]) {
      const dist = (i) => s * (p[3 * i + d] - t * (d === 0 ? side : 1));
      if (poly.every((i) => dist(i) >= 0)) continue;
      if (poly.every((i) => dist(i) <= 0)) {
        save(poly, 0);
        poly = [];
        break;
      }
      const inside = [],
        outside = [];
      let a = poly.at(-1);
      for (const b of poly) {
        const x = dist(a),
          y = dist(b);
        if (x * y < 0) {
          const key = [d, t, Math.min(a, b), Math.max(a, b)].join(':');
          if (!cuts.has(key)) {
            cuts.set(key, p.length / 3);
            for (const data of [p, normal])
              for (let i = 0; i < 3; i++)
                data.push(data[3 * a + i] + ((data[3 * b + i] - data[3 * a + i]) * x) / (x - y));
          }
          inside.push(cuts.get(key));
          outside.push(cuts.get(key));
        }
        if (y >= 0) inside.push(b);
        if (y <= 0) outside.push(b);
        a = b;
      }
      save(outside, 0);
      poly = inside;
    }
    save(poly, side > 0 ? 1 : 2);
  }
  e.p = p;
  e.normal = normal;
  e.joints = joints;
  return out;
}

function bake(model, i) {
  const { n, L, H, W, chassis } = model,
    { axles, track, rearTrack, radius } = chassis;
  const cfg = fit[n],
    file = files[i],
    data = fs.readFileSync(root + '/GLB/' + file);
  if (createHash('sha256').update(data).digest('hex') !== hashes[i]) throw Error('Incorrect studio edition ' + file);
  const source = JSON.parse(fs.readFileSync(root + '/Notes/' + file.replace('.glb', '.json'))).source;
  const record = 'VEHICLE-REFERENCE-RECORD.txt';
  const references = fs.readFileSync('client/assets/vehicles/' + record, 'utf8');
  if (!references.includes(source.source) || !references.includes('[' + n + ']'))
    throw Error('Missing vehicle reference for ' + n);
  const size = data.readUInt32LE(12),
    doc = JSON.parse(data.subarray(20, 20 + size));
  function values(id) {
    const a = doc.accessors[id],
      b = doc.bufferViews[a.bufferView];
    const Type = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
    if (b.byteStride) throw Error('packed accessors required');
    return new Type(
      data.buffer,
      data.byteOffset + 28 + size + (b.byteOffset || 0) + (a.byteOffset || 0),
      a.count * (a.type === 'SCALAR' ? 1 : 3)
    );
  }
  const dz = axles[0] - (axles[0] - axles[1]) / 2,
    dx = n === 'gtr' ? -0.005 : 0;
  const xyz = ([x, y, z]) => [x / 1000 + dx, y / 1000, z / 1000 + dz];
  const meta = {
    hub: xyz(cfg.hub),
    slope: cfg.hub[3],
    hinge: [cfg.hinge[0] / 1000, cfg.hinge[1] / 1000 + dz],
    seat: cfg.seat.map((x, k) => x / 1000 + (k === 1 ? dz : 0)),
    lights: cfg.lights.map(xyz),
  };
  for (const k of ['speed', 'rev']) {
    const d = cfg[k],
      a = d[3],
      b = d[7] || 0;
    meta[k] = {
      origin: xyz(d),
      axis: [-Math.sin(b) * Math.cos(a), -Math.sin(a), Math.cos(b) * Math.cos(a)],
      arc: (d[4] * Math.PI) / 180,
      max: d[5],
      unit: d[6],
    };
  }
  const palette = [],
    colors = new Map();
  function material(name, hex, spec = 0.2, light = 0) {
    if (!colors.has(name)) {
      colors.set(name, palette.length);
      palette.push([name, hex, spec, light]);
    }
    return colors.get(name);
  }
  const lamp = material('Headlight', 0xd8ddd6),
    tail = material('Taillight', 0x85252b);
  const entries = [];
  for (const part of doc.nodes) {
    const slot = part.extras?.part;
    if (!slot) continue;
    const wheel = slot.startsWith('Wheel.');
    if (wheel && slot !== 'Wheel.FL') continue;
    for (const c of part.children) {
      const node = doc.nodes[c],
        name = node.name;
      const joint = slot === 'Steering' ? 5 : /^(Door|Mirror)/.test(slot) ? (slot.endsWith('.L') ? 1 : 2) : 0;
      const inside = /^(Seat|DoorCard|Steering|Instruments|Cockpit|Controls|Headliner)/.test(slot);
      const shift = part.translation.map((v, k) => v + (node.translation?.[k] || 0));
      for (const prim of doc.meshes[node.mesh].primitives) {
        const mat = doc.materials[prim.material],
          t = mat.name,
          r = mat.pbrMetallicRoughness;
        if (inside && t === 'Clear') continue;
        const color =
          wheel && t === 'Disc'
            ? 0x47484b
            : t === 'Rim'
              ? 0x91979f
              : t === 'Chrome' && wheel
                ? 0x858d99
                : new Color().fromArray(r.baseColorFactor || [1, 1, 1]).getHex();
        const paint = t === 'Enamel' && !wheel && !inside,
          glass = /^(Clear|Smoke|Glass)$/.test(t) && !inside;
        const key = wheel ? 'wheel' : paint ? 'paint' : glass ? 'glass' : 'details';
        const id = material(
          t,
          paint ? 0xffffff : glass ? { Clear: 0xadc3d4, Glass: 0x8197aa, Smoke: 0x54687c }[t] : color,
          0.085 + 0.48 * (r.metallicFactor || 0) + 0.23 * (1 - (r.roughnessFactor || 0)),
          /^(Ink|Pointer|LED|Ember|Signal|Indigo)$/.test(t) ? 0.76 : 0
        );
        const p = Float32Array.from(values(prim.attributes.POSITION)),
          normal = values(prim.attributes.NORMAL);
        const pivot = part.translation;
        const lock = new Uint8Array(p.length / 3);
        for (let v = 0; v < p.length; v += 3) {
          const x = p[v] + shift[0],
            y = p[v + 1] + shift[1],
            z = p[v + 2] + shift[2];
          if (wheel) {
            const scale = radius / (n === 'f40' ? 0.315 : n === 'gt3' ? 0.345 : pivot[1]);
            const half = Math.min(0.151, (W - Math.max(track, rearTrack)) / 2 - 0.002);
            p[v] = Math.max(-half, Math.min(half, x - pivot[0]));
            p[v + 1] = (y - pivot[1]) * scale;
            p[v + 2] = (z - pivot[2]) * scale;
            if (p[v + 1] < -radius + 0.0005) lock[v / 3] = 1;
          } else {
            p[v] = x + dx;
            p[v + 1] = Math.max(y, 0.001);
            p[v + 2] = z + dz;
            if (Math.abs(z + dz) > L / 2 - 0.001 || Math.abs(x + dx) > model.mirrors / 2 - 0.003) lock[v / 3] = 1;
          }
        }
        const idx = Uint32Array.from(values(prim.indices));
        entries.push({ slot, name, t, id, p, normal, idx, key, joint, lock, inside });
      }
    }
  }
  const cabinPalette = palette.slice();
  const inserts = [...machinedLamps(n, dx, dz, material), ...castBadges(n, entries, dx, dz, material)];
  const housing = material('Lamp · reflector', 0x515d69);
  const ring = material('Lamp · fluting', 0xf22e25);
  const lens = material('Lamp · ruby', 0x9d101c);
  const simplify = (e, target, w, prune, error = 0.35) => {
    const { idx, p, normal, lock } = e;
    if (target * 3 >= idx.length) return idx;
    const flags = ['Permissive', 'ErrorAbsolute'];
    if (prune) flags.push('Prune');
    return S.simplifyWithAttributes(
      idx,
      p,
      3,
      normal,
      3,
      [w, w, w],
      lock,
      3 * Math.max(4, Math.floor(target)),
      error,
      flags
    )[0];
  };
  // Allocate by surface area, retaining small optics and creases without
  // letting the dense grille, embroidery or brake perforations dominate.
  for (const e of entries) {
    const { idx, p } = e;
    let area = 0;
    for (let j = 0; j < idx.length; j += 3) {
      const a = 3 * idx[j],
        b = 3 * idx[j + 1],
        c = 3 * idx[j + 2];
      const x = p[b] - p[a],
        y = p[b + 1] - p[a + 1],
        z = p[b + 2] - p[a + 2],
        u = p[c] - p[a],
        v = p[c + 1] - p[a + 1],
        w = p[c + 2] - p[a + 2];
      area += Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u);
    }
    e.weight = Math.sqrt(Math.sqrt(area + 1e-7) * idx.length);
  }
  function movingPanel(e, x, y, z) {
    if (e.joint || !['Cockpit', 'Fittings'].includes(e.slot)) return e.joint;
    const limits = {
      gt3: [0.57, 0.31, 0.88, -0.532, 0.575],
      f8: [0.622, 0.24, 0.84, -0.381, 0.693],
      p930: [0.485, 0.298, 0.876, -0.577, 0.493],
      rx7: [0.535, 0.27, 0.842, -0.682, 0.349],
      f40: [0.618, 0.3, 0.771, -0.493, 0.649],
    }[n];
    if (!limits) return 0;
    const [a, b, c, d, f] = limits;
    return Math.abs(x) > a && y > b && y < c && z > d && z < f ? (x > 0 ? 1 : 2) : 0;
  }

  // Produce separate street and close shells. Never run a glyph through
  // area-weighted decimation: a single missing face can erase a whole stroke.
  function shell(close) {
    const buckets = ['paint', 'details', 'glass'];
    if (!close) buckets.push('wheel');
    const pieces = [];

    const batches = [],
      chunks = [],
      spans = [],
      wing = [];
    for (const [k, key] of buckets.entries()) {
      let list = entries.filter((e) => e.key === key && e.weight > 0);
      list = list.filter(
        (e) =>
          !(
            e.inside &&
            ((!e.name.startsWith('Trace') && n !== 'p930') ||
              /^(Thread|Ink|LED|Pointer|Pipe|Ember|Badge|Alloy|Chrome)$/.test(e.t))
          )
      );
      if (close && key === 'details') list.push(...inserts);
      const sum = list.reduce((a, e) => a + (e.weight || 0) * (e.inside ? 0.56 : 1), 0);
      const verts = [],
        index = [];

      for (const src of list) {
        // splitDoors may add vertices and normals; don't change the studio input.
        const e = { ...src };
        const target =
          ((['rx7', 'f40', 'p930'].includes(n) ? [8880, 8320, 1560, 958] : [9570, 8910, 1580, 962])[k] *
            e.weight *
            (e.inside ? 0.56 : 1)) /
          sum;
        const handmade = !e.name.startsWith('Trace');
        const face = e.slot === 'Lights',
          plaque = e.slot === 'Plate';
        const script = e.name.startsWith('Coachwork') || e.name.startsWith('Cloisonne');
        const badge = !e.inside && ['Signal', 'Badge'].includes(e.t);
        let full = e.idx.length / 3;
        // Filter complete triangles before fitting a second lens, never on
        // the fly in the shader. This also removes coincident logo carriers.
        if ((e.slot === 'Fittings' || (close && face)) && !e.ids) {
          const ids = [];
          for (let j = 0; j < e.idx.length; j += 3) {
            const a = e.idx[j],
              b = e.idx[j + 1],
              c = e.idx[j + 2];
            const avg = (k) => ((e.p[3 * a + k] + e.p[3 * b + k] + e.p[3 * c + k]) * 1000) / 3;
            const x = Math.abs(avg(0) - dx * 1000),
              y = avg(1),
              z = avg(2) - dz * 1000;
            if (blankCarrier(n, e, x, y, z) || (close && (oldCartridge(n, e, x, y, z) || pinwork(n, e, x, y, z))))
              continue;
            ids.push(a, b, c);
          }
          if (!ids.length) continue;
          e.idx = Uint32Array.from(ids);
          full = ids.length / 3;
        }
        if (close && key === 'paint' && (n === 'gtr' || n === 'f8')) {
          e.lock = e.lock.slice();
          for (let a = 0; a < e.p.length; a += 3)
            if (lampOpening(n, Math.abs(e.p[a]) * 1000, 1000 * e.p[a + 1], 1000 * (e.p[a + 2] - dz))) e.lock[a / 3] = 1;
        }
        let coarse;
        if (close && (script || plaque || badge || e.ids)) coarse = e.idx;
        else if (close && face) {
          coarse = handmade
            ? simplify(e, full * 0.32, 0.001, false, 0.00036)
            : simplify(
                e,
                Math.min(full * 0.61, Math.max(full * (n === 'gt3' && e.t === 'Red' ? 0.31 : 0.125), 2150)),
                0.002,
                false,
                0.00055
              );
        } else if (close && !e.inside) {
          const multiplier = [n === 'nsx' || n === 'rx7' ? 2.65 : 2.35, 1.7, 1.85][k];
          coarse = simplify(e, target * multiplier, [0.012, 0.004, 0.009][k], key === 'details');
        } else if ((plaque && e.t === 'Ivory') || (script && full < 290)) coarse = e.idx;
        else if (script && full > 290 && !['Chrome', 'Inlay', 'Signal', 'Brass', 'Onyx'].includes(e.t)) continue;
        else
          coarse = simplify(
            e,
            target * (key === 'details' && !e.inside ? 0.93 : 1),
            [0.018, 0.003, 0.009, 0.002][k],
            !['paint', 'glass'].includes(key)
          );
        const aperture = {
          f40: [0.69, 0.371, 0.763, -0.576, 0.736],
          rx7: [0.657, 0.25, 0.835, -0.748, 0.382],
          p930: [0.64, 0.3, 0.882, -0.626, 0.549],
        }[n];
        const box = ['Body', 'Fittings'].includes(e.slot) && e.name.startsWith('Trace') ? aperture : null;
        const reduced = splitDoors(e, coarse, box, dz);
        const start = verts.length,
          first = index.length,
          ids = new Map();
        function emit(i, j, mat, flip) {
          const uid = i + e.p.length * (j + 10 * (mat + 128 * flip));
          if (ids.has(uid)) return ids.get(uid);
          const v = verts.length;
          ids.set(uid, v);
          const a = 3 * i,
            f = flip ? -1 : 1;
          verts.push([e.p[a] * f, e.p[a + 1], e.p[a + 2], f * e.normal[a], e.normal[a + 1], e.normal[a + 2], mat, j]);
          return v;
        }
        for (let v = 0; v < reduced.length; v += 3) {
          if (n === 'gt3' && key === 'wheel') [reduced[v + 1], reduced[v + 2]] = [reduced[v + 2], reduced[v + 1]];
          const a = reduced[v],
            b = reduced[v + 1],
            c = reduced[v + 2],
            at = (d) => (e.p[3 * a + d] + e.p[3 * b + d] + e.p[3 * c + d]) / 3;
          const x = at(0) - dx,
            y = at(1),
            z = at(2) - dz;
          const j =
            e.joints?.[v / 3] ??
            ([a, b, c].every((i) => e.p[3 * i + 1] > 0.18 && Math.abs(e.p[3 * i + 2] - dz) < 0.9)
              ? movingPanel(e, x, y, z)
              : e.joint);
          let mat = e.ids ? e.ids[a] : e.id;
          if (script && e.t === 'Indigo' && ['f8', 'f40'].includes(n)) mat = material('Tricolore', 0x168043);
          if (e.slot === 'Lights' && key === 'details') {
            if (z > 1.3 && ['Crystal', 'Ivory'].includes(e.t)) {
              mat = lamp;
              // The lens, cup, socket and chrome were one untextured material.
              // Only projectors and light guides emit, not the entire housing.
              if (close && !handmade && ['gt3', 'gtr', 'f8'].includes(n) && e.t === 'Crystal') {
                mat = housing;
              }
            }
            if (z < -1.3 && ['Ember', 'Red'].includes(e.t)) {
              mat = tail;
              if (e.t === 'Ember') mat = ring;
              if (!handmade && ['rx7', 'nsx', 'f40'].includes(n) && y > 0.575) mat = lens;
            }
          }
          index.push(emit(a, j, mat, 0), emit(b, j, e.ids ? e.ids[b] : mat, 0), emit(c, j, e.ids ? e.ids[c] : mat, 0));
          if (key === 'wheel' && x > 0.01) index.push(emit(a, j, mat, 1), emit(c, j, mat, 1), emit(b, j, mat, 1));
        }
        if (close && (face || script || plaque || badge)) pieces.push([k, e.name, e.t, first, index.length, full]);
        if (e.inside && start < verts.length) spans.push([start, verts.length]);
        if (e.slot === 'Spoiler' && !['f40', 'f8', 'p930'].includes(n)) wing.push([k, first, index.length]);
      }
      if (!verts.length || verts.length > 65535) throw Error(n + ' invalid ' + key);
      batches.push([key, verts.length, index.length]);
      const buf = Buffer.alloc(11 * verts.length);
      verts.forEach((v, j) => {
        for (let d = 0; d < 3; d++) {
          buf.writeInt16LE(Math.round(v[d] * 10000), j * 11 + 2 * d);
          buf.writeInt8(Math.round(v[3 + d] * 127), j * 11 + 6 + d);
        }
        buf[j * 11 + 9] = v[6];
        buf[j * 11 + 10] = v[7];
      });
      chunks.push(buf, Buffer.from(Uint16Array.from(index).buffer));
    }
    // Quantize extrema consistently across separately reduced patches.
    // Ease the final few millimetres into the exact symmetric chassis
    // envelope; do not translate gauge centres, openings or door seams.
    for (const d of [0, 1, 2]) {
      const bounds = (wheel) =>
        [-1, 1].map((sign) => {
          let edge = -Infinity;
          batches.forEach(([key, size], i) => {
            if ((key === 'wheel') !== wheel) return;
            for (let v = 0; v < size; v++) edge = Math.max(edge, sign * chunks[2 * i].readInt16LE(11 * v + 2 * d));
          });
          return edge;
        });
      for (const wheel of [false, true]) {
        const edge = bounds(wheel);
        const limit = wheel
          ? Math.round(10000 * radius)
          : d === 0
            ? Math.round((edge[0] + edge[1]) / 2)
            : Math.round(10000 * (d === 1 ? H : L / 2));
        batches.forEach(([key, size], i) => {
          if ((key === 'wheel') !== wheel || (wheel && d === 0)) return;
          for (let v = 0; v < size; v++) {
            const off = 11 * v + 2 * d,
              buf = chunks[2 * i],
              x = buf.readInt16LE(off);
            if (!wheel && d === 1) {
              if (x > limit) buf.writeInt16LE(limit, off);
              continue;
            }
            const delta = edge[+(x > 0)] - Math.abs(x);
            if (delta < 125)
              buf.writeInt16LE(x + Math.sign(x) * Math.round((limit - edge[+(x > 0)]) * (1 - delta / 125)), off);
          }
        });
      }
    }
    return { batches, spans, wing, pieces, bytes: Buffer.concat(chunks) };
  }
  const road = shell(false);
  const { batches, spans, wing } = road;
  const payload = deflateRawSync(road.bytes, { level: 9 }).toString('base64');
  const src = notice + '\n// Vehicle references: /assets/vehicles/VEHICLE-REFERENCE-RECORD.txt\n';
  const { bytes, ...header } = shell(true);
  const manifest = Buffer.from(JSON.stringify({ version: 1, n, credit: src, ...header }));
  const sign = Buffer.alloc(8);
  sign.write('GTF1');
  sign.writeUInt32LE(manifest.length, 4);
  const trim = deflateRawSync(Buffer.concat([sign, manifest, bytes]), { level: 9 });
  fs.writeFileSync('client/assets/vehicles/gt-' + n + '-trim-v1.bin', trim);
  console.log(
    'fine',
    n,
    header.batches.map((x) => x.slice(1).map((v, i) => (i ? v / 3 : v))),
    trim.length
  );
  fs.writeFileSync(
    mod + n + '-mesh.js',
    src + 'export default ' + JSON.stringify({ meta, batches, palette, spans, wing, payload }) + ';\n'
  );
  const near = [],
    indices = [],
    groups = [],
    needles = [0, 0];
  for (const e of entries.filter((e) => e.inside)) {
    const { slot, name, t } = e;
    const keep =
      slot === 'Instruments' || (!name.startsWith('Trace') && slot !== 'Controls')
        ? 1
        : slot === 'Controls'
          ? 0.66
          : slot === 'Steering'
            ? 0.35
            : slot.startsWith('Seat')
              ? 0.19
              : slot === 'Cockpit'
                ? Math.min(0.38, 32000 / (e.idx.length / 3))
                : 0.23;
    const trim = { gt3: [0.57, 0.31, 0.88, -0.532, 0.575], f8: [0.622, 0.24, 0.84, -0.381, 0.693] }[n];
    const reduced = splitDoors(
      e,
      simplify(e, (keep * e.idx.length) / 3, 0.004, false),
      slot === 'Cockpit' ? trim : null,
      dz
    );
    const { p, normal } = e;
    const start = indices.length,
      mapping = new Map();
    for (let j = 0; j < reduced.length; j += 3) {
      const at = (d) => (p[3 * reduced[j] + d] + p[3 * reduced[j + 1] + d] + p[3 * reduced[j + 2] + d]) / 3;
      let joint = e.joints?.[j / 3] ?? movingPanel(e, at(0) - dx, at(1), at(2) - dz);
      if (slot === 'Instruments' && (t === 'Pointer' || t === 'Ink')) {
        for (const [q, kind] of ['speed', 'rev'].entries()) {
          const d = meta[kind];
          if (!d.arc) continue;
          // The raised, counterweighted pointer occupies a separate depth
          // interval. Keep static numbers, minor ticks and spindle caps fixed.
          const match = [0, 1, 2].every((h) => {
            const v = 3 * reduced[j + h],
              x = p[v] - d.origin[0],
              y = p[v + 1] - d.origin[1],
              z = p[v + 2] - d.origin[2];
            const height = -(x * d.axis[0] + y * d.axis[1] + z * d.axis[2]);
            return height > 0.0051 && height < 0.00626 && Math.hypot(x, y, z) < 0.056;
          });
          if (match) {
            joint = 6 + q;
            needles[q]++;
            break;
          }
        }
      }
      for (let u = 0; u < 3; u++) {
        const id = reduced[j + u],
          tag = id + p.length * joint;
        if (!mapping.has(tag)) {
          mapping.set(tag, near.length);
          const v = id * 3;
          near.push([p[v], p[v + 1], p[v + 2], normal[v], normal[v + 1], normal[v + 2], e.id, joint]);
        }
        indices.push(mapping.get(tag));
      }
    }
    groups.push([name, start, indices.length - start]);
  }
  if (needles[0] !== (n === 'f8' ? 0 : 12) || needles[1] !== 12)
    throw Error(n + ' missing or duplicated meter pointers');
  const originZ = n === 'rx7' ? -0.42 : n === 'gtr' ? -0.2 : 0;
  const metaBuf = Buffer.from(
    JSON.stringify({
      revision: 2,
      originZ,
      vertices: near.length,
      indices: indices.length,
      palette: cabinPalette,
      groups,
      credit: record + ' [' + n + ']',
    })
  );
  const binary = Buffer.alloc(8 + metaBuf.length + 12 * near.length + 4 * indices.length);
  binary.write('Z32D');
  binary.writeUInt32LE(metaBuf.length, 4);
  metaBuf.copy(binary, 8);
  let off = 8 + metaBuf.length;
  for (const a of near) {
    for (let j = 0; j < 3; j++) {
      const v = a[j] - (j === 2 ? originZ : 0);
      binary.writeInt16LE(Math.round(v * 20000), off + 2 * j);
      binary.writeInt8(Math.round(a[j + 3] * 127), off + 6 + j);
    }
    binary[off + 9] = a[6];
    binary[off + 10] = a[7];
    binary[off + 11] = 231;
    off += 12;
  }
  let last = 0;
  for (const id of indices) {
    binary.writeInt32LE(id - last, off);
    off += 4;
    last = id;
  }
  const packed = deflateSync(binary, { level: 9 });
  fs.writeFileSync('client/assets/vehicles/gt-' + n + '-v1.bin', packed);
  console.log(
    n,
    batches.map((b) => b[2] / 3),
    batches.reduce((v, b) => v + (b[2] / 3) * (b[0] === 'wheel' ? 4 : 1), 0),
    'tris',
    batches.reduce((v, b) => v + b[1] * (b[0] === 'wheel' ? 4 : 1), 0),
    'verts',
    payload.length,
    'close',
    indices.length / 3,
    packed.length,
    'needles',
    needles
  );
}
