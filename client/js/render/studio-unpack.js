// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Pure MSV2 reader. No Three.js or DOM dependencies in the decoding worker.
export function unpackStudio(bytes, srgb) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (v.getUint32(0) !== 0x4d535632) throw Error('Unknown MVW studio stream');
  let at = 4;
  const groups = [];
  for (let part = 0; part < 4; part++) {
    const n = v.getUint32(at, true),
      count = v.getUint32(at + 4, true),
      wide = n > 65535;
    at += 8;
    if (
      !n ||
      !count ||
      n > 160000 ||
      count > 480000 ||
      count % 3 ||
      at + 16 * n + (wide ? 4 : 2) * count > v.byteLength
    )
      throw Error('Invalid studio geometry');
    const p = new Float32Array(n * 3),
      normal = new Int8Array(n * 3),
      color = new Float32Array(n * 3),
      joint = new Uint8Array(n),
      lamp = new Uint8Array(n),
      finish = new Float32Array(n * 2);
    // MSV2 groups like bytes into columns for gzip, then delta-encodes indices.
    const fields = new Uint8Array(n * 16);
    for (let k = 0; k < 16; k++) for (let i = 0; i < n; i++) fields[16 * i + k] = bytes[at++];
    const rows = new DataView(fields.buffer);
    let off = 0;
    for (let i = 0; i < n; i++, off += 16) {
      for (let k = 0; k < 3; k++) {
        p[i * 3 + k] = rows.getInt16(off + 2 * k, true) / 5000;
        normal[i * 3 + k] = rows.getInt8(off + 6 + k);
        color[i * 3 + k] = srgb[rows.getUint8(off + 9 + k)];
      }
      joint[i] = rows.getUint8(off + 12);
      lamp[i] = rows.getUint8(off + 13);
      finish[2 * i] = fields[off + 14];
      finish[2 * i + 1] = fields[off + 15] / 255;
      if (joint[i] > 14 || lamp[i] > 3 || finish[2 * i] > 15) throw Error('Invalid MVW rig');
    }
    const idx = wide ? new Uint32Array(count) : new Uint16Array(count);
    for (let i = 0; i < count; i++, at += wide ? 4 : 2) {
      idx[i] = (i ? idx[i - 1] : 0) + (wide ? v.getUint32(at, true) : v.getUint16(at, true));
      if (idx[i] >= n) throw Error('Invalid MVW index');
    }
    // Match BufferGeometry's box-centred bounding sphere using the
    // rounded Float32 positions that the renderer will actually draw.
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      x0 = Math.min(x0, p[i]); y0 = Math.min(y0, p[i + 1]); z0 = Math.min(z0, p[i + 2]);
      x1 = Math.max(x1, p[i]); y1 = Math.max(y1, p[i + 1]); z1 = Math.max(z1, p[i + 2]);
    }
    const x = (x0 + x1) / 2, y = (y0 + y1) / 2, z = (z0 + z1) / 2;
    let radiusSq = 0;
    for (let i = 0; i < p.length; i += 3) {
      const dx = x - p[i], dy = y - p[i + 1], dz = z - p[i + 2];
      radiusSq = Math.max(radiusSq, dx * dx + dy * dy + dz * dz);
    }
    groups.push({ idx, p, normal, color, joint, lamp, finish, box: [x0, y0, z0, x1, y1, z1], radius: Math.sqrt(radiusSq) });
  }
  if (at !== v.byteLength) throw Error('Trailing MVW data');
  return groups;
}
