// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Exterior mirrors. Build once in the door's existing paint / trim streams.
// Work on the driver's side (+X); reflect both the normals and the winding.
import { Color, Vector3 } from 'three';

const paint = 0xffffff, black = 0x11151c, lip = 0x202630, satin = 0x343e48, strip = 0xc5d1d6;

// Local door coordinates in millimetres. Face centre, outer half-width,
// half-height, depth, then foot position and door slope (-dx/dy). Summit is
// lifted and moved forward by its own builder after the cab is complete.
const designs = {
  sedan: { face: [905, 1004, 444], size: [96, 54, 118], foot: [751.3, 911, 560, 0.32], cap: paint, edge: 0.76, rake: 0.24, rise: 6 },
  compact: { face: [843, 990, 535], size: [82, 48, 104], foot: [770, 879, 637, 0.85], cap: lip, edge: 0.89, rake: 0.22, rise: 3 },
  taxi: { face: [889, 968, 540], size: [91, 51, 114], foot: [812, 862, 653, 1], cap: black, edge: 0.72, rake: 0.22, rise: 4 },
  suv: { face: [987, 1204, 564], size: [106, 70, 142], foot: [817.5, 1093, 718, 0.16], cap: satin, edge: 0.57, rake: 0.21, rise: 5 },
  pickup: { face: [1035, 1228, 718], size: [104, 89, 159], foot: [831.5, 1119, 887, 0.05], cap: satin, edge: 0.42, rake: 0.18, rise: 2 },
  van: { face: [1056, 1352, 1252], size: [94, 154, 140], foot: [904.7, 1161, 1364, 0.053], cap: lip, rake: 0.19, rise: 0 },
  apex: { face: [879, 922, 334], size: [90, 47, 104], foot: [795, 805, 450, 1], cap: paint, edge: 0.87, rake: 0.27, rise: 4 },
  veloce: { face: [873, 913, 213], size: [95, 48, 132], foot: [758, 772, 379, 1.65], cap: paint, edge: 0.72, rake: 0.32, rise: 8 },
  cybertruck: { face: [1093, 1238, 1078], size: [106, 78, 102], foot: [961, 1126, 1194, 0], cap: lip, rake: 0.17, rise: 0 },
};

// Counterclockwise from the outboard edge. Two extra stations in the van
// define the divider between the main glass and the lower kerb mirror.
const work = [
  [1, -0.03], [1, 0.03], [1, 0.76], [0.97, 0.895], [0.85, 0.977], [0.61, 1],
  [-0.61, 1], [-0.85, 0.977], [-0.97, 0.895], [-1, 0.76], [-1, -0.45], [-1, -0.508],
  [-1, -0.8], [-0.96, -0.928], [-0.8, -0.986], [-0.59, -1],
  [0.59, -1], [0.8, -0.986], [0.96, -0.928], [1, -0.8], [1, -0.508], [1, -0.45],
];
const wedge = [[0.97, -0.89], [1, -0.23], [0.96, -0.13], [-0.28, 1], [-0.39, 0.97], [-1, -0.87], [-0.94, -0.94], [0.92, -0.96]];

function contour(kind, { edge, size }) {
  if (kind === 'van') return work;
  if (kind === 'cybertruck') return wedge;
  const coupe = kind === 'apex';
  const n = coupe ? 16 : 20;
  const round = (x) => Math.sign(x) * Math.abs(x) ** edge;
  const slit = 3.4 / size[1];
  const points = coupe ? [[1, 0]] : [[1, -slit], [1, slit]];
  for (let i = 1; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    const u = round(Math.cos(a)), v = round(Math.sin(a));
    points.push([u, v * (1 + u * (kind === 'veloce' ? 0.18 : 0.06))]);
  }
  return points;
}

export function wingMirror(mesh, kind, side) {
  const d = designs[kind];
  const { face: [x, y, z], size: [w, h, depth], foot, cap, rake, rise } = d;
  const bucket = mesh.pen.bucket;
  // Choose streams explicitly: the Veloce arrives just after decoding its shell.
  mesh.pen.bucket = 'details';
  const details = mesh.stream();
  mesh.pen.bucket = 'paint';
  const painted = mesh.stream();
  mesh.pen.bucket = bucket;

  const color = new Color();
  const vertex = (p, normal, tint) => {
    const buf = tint === paint ? painted : details;
    const i = buf.j.length;
    buf.p.push((side * p.x) / 1000, p.y / 1000, p.z / 1000);
    buf.n.push(Math.round(side * normal.x * 32767), Math.round(normal.y * 32767), Math.round(normal.z * 32767));
    const c = typeof tint === 'number' ? color.setHex(tint) : tint;
    buf.c.push(c.r, c.g, c.b);
    buf.j.push(mesh.pen.joint);
    return i;
  };
  const triangle = (a, b, c, tint) => {
    const indices = (tint === paint ? painted : details).indices;
    if (side > 0) indices.push(a, b, c);
    else indices.push(a, c, b);
  };

  // Closed, indexed bands. Wrap the normal calculation across the join and
  // share every edge, including the repeater. No overlapping sticker geometry.
  function skin(rows, shade, faceted = false, pole = null) {
    const count = rows[0].length;
    const normals = rows.map((row, i) => row.map((p, j) => {
      const prev = row[(j + count - 1) % count], next = row[(j + 1) % count];
      const tangent = next.clone().sub(p).normalize().add(p.clone().sub(prev).normalize());
      const across = (rows[i + 1]?.[j] || pole || p).clone().sub(rows[i - 1]?.[j] || p);
      return tangent.cross(across).normalize();
    }));
    const lookup = new Map(), tips = new Map();
    function at(i, j, tint, flat) {
      const key = (i * count + j) * 0x1000000 + tint;
      if (!flat && lookup.has(key)) return lookup.get(key);
      const v = vertex(rows[i][j], flat || normals[i][j], tint);
      if (!flat) lookup.set(key, v);
      return v;
    }
    for (let i = 0; i < rows.length - 1; i++) {
      for (let j = 0; j < count; j++) {
        const k = (j + 1) % count, tint = shade(i, j);
        const p = rows[i][j];
        const flat = faceted && rows[i][k].clone().sub(p).cross(rows[i + 1][j].clone().sub(p)).normalize();
        const a = at(i, j, tint, flat), b = at(i, k, tint, flat);
        const c = at(i + 1, k, tint, flat), e = at(i + 1, j, tint, flat);
        triangle(a, b, c, tint);
        triangle(a, c, e, tint);
        if (pole && i + 2 === rows.length) {
          // Continue the two-tone seam all the way to a smoothly rounded nose.
          if (!tips.has(tint)) tips.set(tint, vertex(pole, forward, tint));
          triangle(e, c, tips.get(tint), tint);
        }
      }
    }
  }

  // A real centre fan, not a collapsed or twisted inner ring. The lens
  // tint is linear in height, so it cannot show a diagonal through the face.
  const silver = new Color(0x7591a6), sky = new Color(0xc2d6e4);
  function close(loop, normal, tint, lens = false) {
    const mid = loop.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(loop.length);
    const add = (p) => vertex(p, normal, lens ? color.copy(silver).lerp(sky, 0.5 + (p.y - y) / (2.5 * h)) : tint);
    const centre = add(mid), ids = loop.map(add);
    for (let i = 0; i < ids.length; i++) triangle(centre, ids[i], ids[(i + 1) % ids.length], tint);
  }

  const outline = contour(kind, d);
  const ring = (depthAt, width, height) => outline.map(([a, b]) => {
    const u = a * width;
    return new Vector3(x + u + 0.08 * depthAt, y + b * height + (rise * u) / w, z + depthAt - rake * u);
  });
  const glass = ring(3, w - 9, h - 8), rim = ring(0, w - 5, h - 4);
  const forward = new Vector3(rake, 0, 1).normalize(), rear = forward.clone().negate();
  const reverse = (loop) => loop.slice().reverse();
  if (kind === 'van') {
    close(reverse([...glass.slice(0, 11), glass[21]]), rear, black, true);
    close(reverse(glass.slice(11, 21)), rear, black, true);
    close([glass[10], glass[11], glass[20], glass[21]].reverse(), rear, black);
  } else close(reverse(glass), rear, black, true);
  const sharp = kind === 'cybertruck';
  const rows = [glass, rim, ring(6, w - 1, h - 1)];
  if (sharp) {
    rows.push(ring(77, w - 3, h - 3), ring(depth, w - 16, h - 14));
  } else if (kind === 'apex') {
    rows.push(ring(depth * 0.34, w, h), ring(depth * 0.80, w * 0.77, h * 0.82));
  } else {
    rows.push(ring(depth * 0.31, w, h));
    rows.push(ring(depth * 0.64, w * 0.94, h * 0.95));
    rows.push(ring(depth * 0.88, w * 0.72, h * 0.75), ring(depth * 0.977, w * 0.34, h * 0.38));
  }
  skin(rows, (i, j) => {
    if (i < 2) return black;
    if (sharp) return i === 2 ? black : lip;
    if (j === 0 && kind !== 'apex' && i >= 3 && i <= 4) return kind === 'van' ? 0xeaa445 : strip;
    return outline[j][1] + outline[(j + 1) % outline.length][1] > 0.001 ? cap : lip;
  }, sharp, sharp ? null : new Vector3(x + depth * 0.08, y, z + depth));
  if (sharp) close(rows.at(-1), forward, black);

  // A tapered plinth, seated in the painted belt or window moulding and
  // ending inside the lower bowl, behind the plane of the glass.
  const root = new Vector3().fromArray(foot);
  const tip = new Vector3(x - w * 0.34, y - h * 0.52, z + depth * 0.54);
  const heavy = kind === 'van' || kind === 'pickup' || sharp;
  const section = (t, ry, rz) => {
    const centre = root.clone().lerp(tip, t);
    // Keep thickness measured across the sloping stalk, not vertically.
    const slope = t === 0 ? foot[3] : (tip.y - root.y) / (tip.x - root.x);
    if (t > 0 && t < 1) {
      centre.y -= heavy ? 4 : 6;
      centre.z += 7;
    }
    return Array.from({ length: 8 }, (_, i) => {
      const angle = ((2 * i + 1) * Math.PI) / 8;
      const dy = (ry * Math.cos(angle)) / (t === 0 ? 1 : Math.hypot(1, slope));
      return new Vector3(centre.x - slope * dy, centre.y + dy, centre.z + rz * Math.sin(angle));
    });
  };
  const neck = [section(0, kind === 'suv' ? 11 : heavy ? 18 : 14, heavy ? 52 : 45), section(0.53, heavy ? 21 : 15, heavy ? 33 : 26),
    section(1, heavy ? 21 : 15, heavy ? 30 : 23)];
  // The short Apex stalk needs only the two end sections.
  if (kind === 'apex') neck.splice(1, 1);
  skin(neck, () => black, sharp);
  for (const [points, n] of [
    [reverse(neck[0]), new Vector3(-1, -foot[3], 0).normalize()],
    [neck.at(-1), new Vector3(tip.x - root.x, tip.y - root.y, 0).normalize()],
  ]) {
    const ids = points.map((p) => vertex(p, n, black));
    for (let i = 2; i < ids.length; i++) triangle(ids[0], ids[i - 1], ids[i], black);
  }
}
