// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Offline second pass on blender-z32-cockpit.py output. Only collapse inside
// each fitting; never move the clock faces, legends, backlighting or pointers.
import fs from 'node:fs';
import { inflateSync, deflateSync } from 'node:zlib';
import { MeshoptSimplifier as S } from 'meshoptimizer';

const [source, dest] = process.argv.slice(2);
if (!source || !dest || source === dest) throw Error('Use separate input and output Z32D files.');
const input = inflateSync(fs.readFileSync(source));
const start = 8 + input.readUInt32LE(4);
const data = JSON.parse(input.toString('utf8', 8, start));
const last = start + data.vertices * 12;
if (input.toString('ascii', 0, 4) !== 'Z32D' || data.revision !== 2 || last + data.indices * 4 !== input.length)
  throw Error('Expected Blender Z32D v2.');
const records = Buffer.alloc(last - start),
  faces = Buffer.alloc(input.length - last);
let count = 0,
  used = 0,
  prev = 0,
  written = 0;
await S.ready;
const groups = data.groups.map(([name, joint, i0, ni, v0, nv]) => {
  const indices = new Uint32Array(ni),
    pos = new Float32Array(nv * 3),
    attr = new Float32Array(nv * 4),
    lock = new Uint8Array(nv);
  for (let j = 0; j < ni; j++) {
    prev += input.readInt32LE(last + (i0 + j) * 4);
    if (prev < v0 || prev >= v0 + nv) throw Error('Crossed part boundary: ' + name);
    indices[j] = prev - v0;
  }
  for (let j = 0; j < nv; j++) {
    const p = start + (v0 + j) * 12;
    for (let a = 0; a < 3; a++) {
      pos[3 * j + a] = input.readInt16LE(p + a * 2) / 20000;
      attr[4 * j + a] = input.readInt8(p + 6 + a) / 127;
    }
    attr[4 * j + 3] = input[p + 11] / 255;
    if (data.palette[input[p + 9]][3] > 0) lock[j] = 1;
  }
  const seat = /Head restraint|Backrest|Rails and adjustments|Drivers|Passenger|shoulder belt/.test(name);
  // Each component keeps its own seam vertices, material splits and normals.
  // Curved upholstery tolerates larger errors than rocker switches or bezels.
  const trim =
    /A-pillar|T-bar|Dash • |Glovebox|Stack •|Binnacle|visor|Luggage|Cargo|Back panel|Headliner|Quarter|seat back|Waist|Suede|Column boot/.test(
      name
    );
  const fine = /Overhead|release|Five-speed|wipers|cruise|Rim sleeve|cassette|Vent fascia|Airbag/.test(name);
  const error = seat ? 0.00128 : trim ? 0.00077 : fine ? 0.00034 : 0.00042;
  const target = seat ? 0.235 : trim ? 0.22 : fine ? 0.405 : 0.37;
  const exact = joint > 5 || /Meter|odometer|Trace • |Relief • /.test(name);
  const [out] = exact
    ? [indices]
    : S.simplifyWithAttributes(
        indices,
        pos,
        3,
        attr,
        4,
        [0.00046, 0.00046, 0.00046, 0.0006],
        lock,
        3 * Math.floor((ni * target) / 3),
        error,
        ['ErrorAbsolute', 'PreserveFolds']
      );
  const result = [name, joint, count, out.length, used];
  const remap = new Int32Array(nv).fill(-1);
  for (const i of out) {
    if (remap[i] < 0) {
      const p = start + (v0 + i) * 12;
      input.copy(records, used * 12, p, p + 12);
      remap[i] = used++;
    }
    faces.writeInt32LE(remap[i] - written, 4 * count++);
    written = remap[i];
  }
  return [...result, used - result[4]];
});
const { model, license, ...cockpit } = data;
const header = Buffer.from(
  JSON.stringify({
    ...cockpit,
    vertices: used,
    indices: count,
    groups,
    credit: 'VEHICLE-REFERENCE-RECORD.txt [z32]',
  })
);
const prefix = Buffer.alloc(8 + Math.ceil(header.length / 4) * 4, 32);
prefix.write('Z32D');
prefix.writeUInt32LE(prefix.length - 8, 4);
header.copy(prefix, 8);
const bytes = deflateSync(Buffer.concat([prefix, records.subarray(0, used * 12), faces.subarray(0, 4 * count)]), {
  level: 9,
});
fs.writeFileSync(dest, bytes);
console.log({ vertices: used, triangles: count / 3, parts: groups.length, bytes: bytes.length });
