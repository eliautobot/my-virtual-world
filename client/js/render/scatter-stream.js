// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The worker's scatter arrays are immutable. A tree moving to a new band
// should not renumber the thousands of roots that follow it in a draw.
// Keep surviving slots, fill vacancies with newcomers, then compact only
// the surviving tail. No duplicate draw, no per-frame per-instance objects.
import { snowLineAt } from '/shared/biome.js';

export function beginPool(P) {
  P.used = 0;
  P.sources ??= [];
  P.indices ??= new Uint32Array(P.cap);
  P.live ??= new Uint8Array(P.cap);
  P.live.fill(0, 0, P.im.count);
  P.add ??= [];
}

export function selectRoot(P, sc, i) {
  P.used++;
  const slot = sc.slot[i];
  if (P.sources[slot] === sc && P.indices[slot] === i) P.live[slot] = 1;
  else P.add.push(sc, i);
}

function writeRoot(P, o, sc, i) {
  const p = sc.p, cc = sc.c, x = p[i*5], z = p[i*5+2], s = p[i*5+4];
  P.sources[o] = sc; P.indices[o] = i; sc.slot[i] = o;
  const M = P.matrices, C = P.colors;
  const yaw = p[i * 5 + 3], cs = Math.cos(yaw) * s, sn = Math.sin(yaw) * s, q = o * 16;
  // InstancedMesh initializes every slot to identity. Only palms lean.
  M[q] = cs; M[q + 2] = -sn; M[q + 5] = s; M[q + 8] = sn; M[q + 10] = cs;
  if (P.kind === 'palm') {
    // A rooted, per-tree lean, shared by colour and shadow passes. The
    // same tree has the same habit after a tier swap or tile reload.
    const lean = 0.127 * Math.sin(x * 3.1 + z * 7.7);
    const spread = 1 + 0.105 * Math.sin(z * 2.3 + x * 6.2);
    M[q] *= spread; M[q + 2] *= spread; M[q + 8] *= spread; M[q + 10] *= spread;
    M[q + 4] = cs * lean;
    M[q + 6] = -sn * lean;
    M[q + 5] = s * (1 + 0.09 * Math.sin(z * 8.6 - x * 5.4));
  }
  M[q + 12] = x; M[q + 13] = p[i * 5 + 1]; M[q + 14] = z;
  if (P.frost) P.frost[o] = M[q + 13] < 400 ? 0 : 255 * Math.min(1, Math.max(0, (M[q + 13] - snowLineAt(x, z) + 21) / 32));
  C[o * 3] = cc[i * 3]; C[o * 3 + 1] = cc[i * 3 + 1]; C[o * 3 + 2] = cc[i * 3 + 2];

  const inh = sc.inherit;
  P.births[o] = inh && (!sc.v || sc.v[i] >= inh.lv) ? inh.born : sc.born;
  if (P.ends) P.ends[o] = sc.ends[i];
}

// Include unconsumed writes. A render can be skipped between refills
// (hidden tab, context restore, multiple changes before the first draw).
function mark(attr, first, end) {
  if (!attr) return;
  const old = attr.updateRanges[0], stride = attr.itemSize;
  if (old) {
    const last = Math.max(old.start + old.count, end * stride);
    old.start = Math.min(old.start, first * stride);
    old.count = last - old.start;
  } else attr.addUpdateRange(first * stride, (end - first) * stride);
  attr.needsUpdate = true;
}

export function finishPool(P) {
  const { im, used, live, sources, indices, add } = P;
  let first = used, end = 0, tail = im.count, next = 0;
  for (let i = 0; i < used; i++) {
    if (i < im.count && live[i]) continue;
    if (next < add.length) {
      writeRoot(P, i, add[next], add[next + 1]);
      next += 2;
    } else {
      do { tail--; } while (tail >= used && !live[tail]);
      writeRoot(P, i, sources[tail], indices[tail]);
    }
    if (i < first) first = i;
    end = i + 1;
  }
  add.length = 0;
  sources.length = im.count = used;
  im.visible = used > 0;  // also on shrink-only frames with no buffer writes
  if (end <= first) return 0;
  const attrs = im.geometry.attributes;
  mark(im.instanceMatrix, first, end);
  mark(im.instanceColor, first, end);
  mark(attrs.aBorn, first, end);
  mark(attrs.aFrost, first, end);
  mark(attrs.aEnd, first, end);
  return (end - first) * (80 + (P.frost ? 1 : 0) + (P.ends ? 4 : 0));
}
