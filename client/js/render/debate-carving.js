// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The chamber's woodwork and the scales of debate. All local +Z facing, cut into the host's
// existing furniture buffer (no textures, extra objects, or draw calls for ornament).
import { archCurve, poly } from './geom-kit.js';
import { SURFACE } from './surface-codes.js';

export const wood = (f, c = '#885034') => f.col(c, 0, SURFACE.oak);
export const dark = '#4a241b', honey = '#ae7046', gold = '#eac076', bronze = '#af7335';
const claret = '#961f3a', silk = '#ffd898', front = [0, 0, 1];

/** A raised, bevelled panel. Outline in counter-clockwise order; scale about its own centre. */
function relief(f, x, y, z, outline, depth, edge, face) {
  const at = (k, d) => outline.map(([u, v]) => [x + u * k, y + v * k, z + d]);
  const a = at(1, 0), b = at(.925, depth);
  f.col(edge);
  for (let i = 0; i < a.length; i++) {
    const j = (i + 1) % a.length;
    f.quad([a[i], a[j], b[j], b[i]], [a[j][1] - a[i][1], a[i][0] - a[j][0], Math.hypot(a[j][1] - a[i][1], a[i][0] - a[j][0]) * .65]);
  }
  f.col(face);
  poly(f, b, front);
}

/** Carved lancet with a second, inset field. The springing height adjusts to the available bay. */
export function lancet(f, x, y, z, w, h, field = '#552b21') {
  const rise = Math.min(w * .65, h * .52), profile = Math.max(.54, rise / w);
  const outline = [[-w / 2, -h / 2], [w / 2, -h / 2], ...archCurve(w, profile, 5).reverse().map(([u, v]) => [u, h / 2 - rise + v * rise / (w * profile)])];
  const d = Math.min(.045, w * .038);
  relief(f, x, y + h / 2, z, outline, d, honey, dark);
  relief(f, x, y + h / 2, z + d, outline.map(([u, v]) => [u * .79, v * .82]), d * .68, bronze, field);
}

/** Metal-edged enamel escutcheon, the beam, fulcrum, chains and two equal pans in gilt. */
export function crest(f, x, y, z, w, colour = claret) {
  const shield = [[-.5, .45], [-.47, -.1], [-.34, -.34], [0, -.57], [.34, -.34], [.47, -.1], [.5, .45]];
  const field = (k, at, edge, fill) => relief(f, x, y, z + at * w, shield.map(([u, v]) => [u * k * w, v * k * w]), w * .029, edge, fill);
  field(1, 0, bronze, gold);
  field(.87, .029, dark, colour);
  f.col(silk);
  const inlay = (...pts) => poly(f, pts.map(([u, v]) => [x + u * w, y + v * w, z + w * .065]), front);
  inlay([0, .339], [.036, .286], [.019, -.196], [-.019, -.196], [-.036, .286]);
  inlay([.019, -.196], [.11, -.25], [-.11, -.25], [-.019, -.196]);
  for (const s of [-1, 1]) {
    const half = (...pts) => inlay(...pts.map(([u, v]) => [s * u, v]));
    half([0, .21], [.29, .18], [.29, .153], [0, .162]);
    for (const p of [.125, .354]) half([.225, .16], [.252, .16], [p + .01, -.051], [p - .01, -.051]);
    half([.102, -.045], [.376, -.045], [.315, -.109], [.238, -.132], [.166, -.109]);
  }
}

/** A lined standard, hung *in front* of its pole. Pleats taper into a straight woven badge
 *  panel. Both sides are finished: the backs of the dais standards are visible from the side. */
export function standard(f, x, top, z, w, h) {
  const d = Math.min(.042, w * .048);
  f.col(gold);
  f.rod([x - w * .58, top, z], [x + w * .58, top, z], d * .58, 6);
  for (const s of [-1, 1]) f.sph(x + w * .58 * s, top, z, d, d * 1.4, d, 6, 3);
  const cols = [-.5, -.47, -.444, -.40, -.35, -.3, .3, .35, .4, .444, .47, .5];
  const fold = [0, .5, .85, 0, -.55, 0, 0, -.55, 0, .85, .5, 0];
  const point = (i, v) => [x + cols[i] * w, top - h * v + (v > .5 ? Math.abs(cols[i]) * w * .46 : 0), z + d * (1.12 + fold[i])];
  for (let i = 0; i + 1 < cols.length; i++) {
    for (const [t, b, c] of [[0, .023, bronze], [.023, .963, i === 1 || i === 9 ? gold : claret], [.963, 1, gold]]) {
      const a = point(i, t), r = point(i + 1, t), corners = [a, r, point(i + 1, b), point(i, b)];
      f.col(c);
      for (const s of [-1, 1]) f.quad(corners, [(a[2] - r[2]) * s, 0, (r[0] - a[0]) * s]);
    }
  }
  crest(f, x, top - h * .43, z + d * 1.12, w * .56, '#173d3b');
  for (const sign of [-1, 1]) {
    const cy = top - h * .43 + sign * .39 * w;
    f.col(gold);
    poly(f, [[x, cy + .07 * w, z + d * 1.2], [x - .04 * w, cy, z + d * 1.2], [x, cy - .07 * w, z + d * 1.2], [x + .04 * w, cy, z + d * 1.2]], front);
  }
}
