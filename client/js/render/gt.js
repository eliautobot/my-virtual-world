// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Studio subjects / credits and bake: docs/features/seven-gt.md.
// The street mesh is synchronous. Only one detailed cockpit is needed
// in each scene, loaded by the existing near-car renderer.
import * as T from 'three';
import { inflateSync } from 'three/addons/libs/fflate.module.js';
import { carSpec } from '../../../shared/garage.js';
import { createCarMesh, CoachFinish } from './car-mesh.js';
import { carMotion } from './car-motion.js';
import { finishCoach } from './coachwork.js';
import { tagVehicleLenses } from './vehicle-effects.js';
import { installCabinMask } from './z32-cockpit.js';
import nsx from './gt-nsx-mesh.js';
import gtr from './gt-gtr-mesh.js';
import f40 from './gt-f40-mesh.js';
import gt3 from './gt-gt3-mesh.js';
import f8 from './gt-f8-mesh.js';
import p930 from './gt-p930-mesh.js';
import rx7 from './gt-rx7-mesh.js';
const models = { nsx, gtr, f40, gt3, f8, p930, rx7 };

function streams(
  m,
  { batches, palette, payload },
  buf = inflateSync(Uint8Array.from(atob(payload), (c) => c.charCodeAt(0)))
) {
  const data = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const colors = palette.map(([, h]) => new T.Color(h));
  let at = 0;
  for (const [key, n, k] of batches) {
    m.pen.bucket = key;
    const g = m.stream();
    // The streamed close shell is complete. Fill its final-width buffers
    // directly instead of growing and discarding five large JS arrays.
    // The base coach still needs extensible streams for the body builder.
    if (!payload) {
      if (at + n * 11 + k * 2 > buf.byteLength) throw Error('Incorrect GT payload length');
      g.p = new Float32Array(n * 3); g.n = new Int16Array(n * 3);
      g.c = new Float32Array(n * 3); g.j = new Uint8Array(n);
      g.indices = new Array(k);
    }
    const liner = palette === f40.palette && key === 'details' ? new Set() : null;
    for (let i = 0; i < n; i++, at += 11) {
      const o = i * 3;
      for (let j = 0; j < 3; j++) g.p[o + j] = data.getInt16(at + 2 * j, true) / 1e4;
      const x = data.getInt8(at + 6),
        y = data.getInt8(at + 7),
        z = data.getInt8(at + 8);
      const r = 32767 / (Math.hypot(x, y, z) || 1);
      g.n[o] = Math.round(x * r); g.n[o + 1] = Math.round(y * r); g.n[o + 2] = Math.round(z * r);
      const c = colors[buf[at + 9]];
      g.c[o] = c.r; g.c[o + 1] = c.g; g.c[o + 2] = c.b;
      g.j[i] = buf[at + 10];
      // The F40 export parented two carbon footwell liners to the door cards.
      // Only these disconnected islands reach the floor. Keep them on the tub
      // as the doors swing out, in both detail levels, including stock cars.
      if (liner && g.j[i] && g.j[i] <= 2 && g.p[3 * i + 1] < 0.16 && palette[buf[at + 9]][0] === 'Carbon')
        liner.add(i);
    }
    for (let j = 0; j < k; j++, at += 2) {
      const id = data.getUint16(at, true);
      if (id >= n) throw Error('Invalid GT triangle');
      g.indices[j] = id;
    }
    if (liner?.size) {
      let before;
      do {
        before = liner.size;
        for (let i = 0; i < k; i += 3) {
          const a = g.indices[i], b = g.indices[i + 1], c = g.indices[i + 2];
          if (liner.has(a) || liner.has(b) || liner.has(c)) liner.add(a).add(b).add(c);
        }
      } while (before < liner.size);
      for (const i of liner) g.j[i] = 0;
    }
  }
  if (at !== buf.byteLength) throw Error('Incorrect GT payload length');
}

// A single, opaque silhouette beyond the near-car range. Match the
// overhangs, belt line, cabin position and spoiler of each coupe.
function distant({ pen, patch, steps, box }, { n, L, W, H, chassis: { radius: r, axles } }, meta) {
  pen.bucket = 'far';
  const [x, y, z] = meta.lights[0],
    [u, v, w] = meta.lights[1];
  const b = W / 2,
    l = L / 2,
    base = Math.min(v * 1.09, H * 0.71);
  const h = meta.hub[2] - 0.36;
  for (const side of [-1, 1]) {
    pen.joint = 0;
    patch(
      [
        [-l, v + 0.048, b * 0.77],
        [-l + 0.32, base, b * 0.966],
        [axles[1], base, b],
        [axles[0], Math.max(y + 0.08, base * 0.92), b],
        [l - 0.28, y + 0.04, b * 0.91],
        [l, Math.max(0.41, y - 0.064), b * 0.72],
      ],
      [
        [0, 1],
        [0.8, 1],
        [1, 0.89],
        [0.99, 0.39],
        [0.91, 0.19],
      ],
      ([a, height, width], [q, t]) => [side * q * width, height * t, a],
      0xffffff,
      side < 0
    );
    pen.joint = 1;
    patch(
      [
        [-l + 0.41, base],
        [h - 0.62, 0.929 * H],
        [h - 0.24, H],
        [h + 0.25, 0.955 * H],
        [h + 1.03, base * 0.96],
      ],
      [
        [0, 1],
        [1, 1],
        [1, 0],
      ],
      ([a, height], [q, t]) => [side * q * b * (0.904 - 0.215 * t), base + (height - base) * t, a],
      0x223342,
      side < 0
    );
    for (const f of axles) {
      const angles = steps(10, 0, 2 * Math.PI);
      patch([b - 0.235, b], angles, (t, a) => [side * t, r + r * Math.cos(a), f + r * Math.sin(a)], 0x101316);
      patch(
        [0, 1],
        angles,
        (t, a) => [side * b, r + t * r * 0.95 * Math.cos(a), f + t * r * 0.95 * Math.sin(a)],
        0x53565b
      );
    }
    box(side * x, y, z, 0.291, 0.083, 0.18, 0xd8ddd6);
    box(side * u, v, w, 0.34, 0.09, 0.09, 0x85252b);
  }
  pen.joint = 0;
  box(0, base * 0.566, -l + 0.077, W * 0.807, base * 0.754, 0.152, 0xffffff);
  box(0, 0.3, l - 0.069, W * 0.73, 0.235, 0.134, 0xffffff);
  pen.joint = 1;
  box(0, 0.294, l - 0.031, W * 0.5, 0.13, 0.064, 0x18191d);
  const raised = ['f40', 'gt3', 'gtr'].includes(n);
  const height = raised ? H * 0.9 : base + 0.041;
  box(0, height, -l + 0.23, W * 0.79, 0.045, 0.162, raised ? 0x2f3339 : 0x494a50);
  for (const j of [-1, 1]) box(j * b * 0.55, (base + height) / 2, -l + 0.23, 0.04, height - base, 0.08, 0x242429);
}

function cabin({ n, L, W }, name, meta) {
  const {
    hub: [x, y, z],
    seat: [top, back, lining, eye],
    hinge,
    speed,
  } = meta;
  const seats = [1, -1].map((side) => ({
    role: side === 1 ? 'driver' : 'passenger',
    row: 0,
    side,
    x: n === 'p930' ? (side === 1 ? 0.286 : -0.312) : side * x,
    top,
    back,
    front: z - 0.054,
    room: 0.5,
    tilt: -0.27,
    lining,
    floor: top - 0.25,
    carDoor: true,
    coupe: true,
    soleSlack: 0,
    wallIn: 0.274,
    toeStop: z + 0.561,
    kneeStop: z + 0.316,
    carHalfWidth: W / 2,
    carHalfLength: L / 2,
    ...(side === 1 && { wheel: { x, y, z, r: n === 'p930' ? 0.176 : 0.167 } }),
  }));
  const [sx, sy, sz] = speed.origin;
  const panel =
    n === 'f8'
      ? { type: 'gt', x: sx, y: sy - 0.004, z: sz - 0.006, w: 0.079, h: 0.042, rake: 0.148 }
      : {
          type: 'gt',
          x: sx,
          y: sy - (n === 'gtr' ? 0.015 : 0.025),
          z: sz - (n === 'gt3' ? 0.009 : 0.011),
          w: n === 'gtr' ? 0.025 : 0.035,
          h: 0.01,
          rake: -speed.axis[1],
        };
  return {
    seats,
    motion: carMotion(...hinge, 0, x, y, z),
    cockpit: {
      kind: n,
      name,
      gt: meta,
      eye: [x, eye, back + 0.112],
      aim: [x, eye - 0.27, back + 2.66],
      panels: [panel],
    },
  };
}

export function buildGT(model) {
  const { n, L, W, H, chassis } = model,
    { meta, spans, wing } = models[n];
  const name = carSpec(n).name,
    m = createCarMesh();
  streams(m, models[n]);
  distant(m, model, meta);
  const pair = ([x, y, z]) => [
    [-x, y, z],
    [x, y, z],
  ];
  const a = finishCoach(m, {
    type: 'sedan',
    label: n,
    model: name,
    ...chassis,
    size: [W, H, L],
    lamps: { front: pair(meta.lights[0]), rear: pair(meta.lights[1]) },
    cabin: cabin(model, name, meta),
  });
  for (const w of a.wheels) if (w.centre[2] < 0) w.centre[0] = (Math.sign(w.centre[0]) * chassis.rearTrack) / 2;
  a.wheel.material.side = T.DoubleSide;
  for (const p of [a.parts[0], a.parts[2]]) p.material = new Finish().copy(p.material);
  a.parts[2].material.userData.gtGlass = true;
  installCabinMask(a, spans);
  lensHighlights(a);
  a.precision = new Precision(n);
  a.fitTrim = (geometry, part, build) => fitWing(geometry, part, build, wing);
  return a;
}

function fitWing(geometry, part, build, wing) {
  if (!build.wing) return;
  const omit = wing.filter(([k]) => k === part);
  if (omit.length)
    geometry.setIndex(
      new T.BufferAttribute(
        geometry.index.array.filter((_, j) => !omit.some(([, start, end]) => j >= start && j < end)),
        1
      )
    );
}

// The close version replaces, rather than covers, all three shell streams.
// No doubled lens faces, coincident scripts, extra materials or draw calls.
export function decodeTrim(n, bytes) {
  return readTrim(n, inflateSync(bytes));
}
async function inflateTrim(bytes) {
  // Keep the synchronous decoder for older browsers and local tooling.
  if (typeof DecompressionStream === 'function') {
    try {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    } catch { /* browser lacks raw deflate support */ }
  }
  return inflateSync(bytes);
}
function readTrim(n, raw) {
  const v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  if (v.getUint32(0) !== 0x47544631) throw Error('Invalid GT trim');
  const end = 8 + v.getUint32(4, true);
  const info = JSON.parse(new TextDecoder().decode(raw.subarray(8, end)));
  const { batches, spans, wing } = info;
  if (
    info.version !== 1 ||
    info.n !== n ||
    batches.length !== 3 ||
    !batches.every(
      ([name, count, len], i) =>
        name === ['paint', 'details', 'glass'][i] && count > 0 && count < 65536 && len % 3 === 0 && len > 0
    )
  )
    throw Error('Incorrect GT trim edition');
  const mesh = createCarMesh();
  try {
    streams(mesh, { batches, palette: models[n].palette }, raw.subarray(end));
    const parts = batches.map(([name]) => mesh.make(name));
    const mask = new Uint8Array(parts[1].attributes.position.count);
    for (const [first, last] of spans) mask.fill(1, first, last);
    parts[1].setAttribute('aCabin', new T.BufferAttribute(mask, 1));
    tagVehicleLenses(parts[1], 'sedan', n + 'Details');
    finishDetail(parts[1], info.pieces, n);
    return { parts, wing, pieces: info.pieces };
  } finally {
    mesh.dispose();
  }
}

// Keep reflectors smooth across the triangle boundaries. This is a
// vertex mask on the existing detail pass, never another transparent shell.
function finishDetail(g, pieces, n) {
  const { position, color, normal } = g.attributes;
  const values = new Uint8Array(position.count);
  const low = new T.Color(0x1a202b),
    high = new T.Color(0xb5beca),
    c = new T.Color();
  for (const [key, name, mat, first, last] of pieces) {
    if (key !== 1) continue;
    const optical = /Lights|lamps|lenses|reflector|optics/.test(name);
    if (!optical && !/Cloisonne|Coachwork/.test(name)) continue;
    for (let i = first; i < last; i++) {
      const a = g.index.getX(i);
      if (values[a]) continue;
      values[a] = !optical ? 81 : name === 'Trace | Lights' && mat === 'Red' ? 95 : 213;
      if (mat === 'Crystal' && name.startsWith('Trace') && position.getZ(a) > 1.2 && ['gt3', 'gtr', 'f8'].includes(n)) {
        const x = Math.abs(position.getX(a)),
          y = position.getY(a);
        const guide =
          n === 'gtr'
            ? Math.max(
                1 - T.MathUtils.smoothstep(y, 0.605, 0.634),
                1 - T.MathUtils.smoothstep(Math.abs(y - 0.74), 0.002, 0.011)
              )
            : n === 'gt3'
              ? 1 - T.MathUtils.smoothstep(Math.abs(y - 0.603), 0.004, 0.024)
              : Math.max(1 - T.MathUtils.smoothstep(y, 0.482, 0.529), T.MathUtils.smoothstep(x, 0.83, 0.89));
        c.lerpColors(low, high, 0.045 + 0.28 * Math.abs(normal.getY(a)) + 0.55 * guide);
        color.setXYZ(a, c.r, c.g, c.b);
      }
      if (g.attributes.aVehicleLamp.getX(a) === 2 && mat === 'Optics') color.setXYZ(a, 0.82, 0.008, 0.016);
    }
  }
  g.setAttribute('aLensGloss', new T.BufferAttribute(values, 1, true));
}
function lensHighlights(asset) {
  const geo = asset.parts[1].geometry;
  geo.setAttribute('aLensGloss', new T.BufferAttribute(new Uint8Array(geo.attributes.position.count), 1, true));
  const bind = asset.motion.bind;
  asset.motion.bind = (mesh) => {
    bind(mesh);
    if (!mesh.geometry.hasAttribute('aLensGloss')) return;
    const material = mesh.material,
      base = material.onBeforeCompile,
      key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => key + '-gt-optics-v1';
    material.onBeforeCompile = function (shader, renderer) {
      base.call(this, shader, renderer);
      shader.vertexShader =
        'attribute float aLensGloss; varying float vLensGloss;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLensGloss=aLensGloss;');
      shader.fragmentShader =
        'varying float vLensGloss;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
       if(vLensGloss>0.){
         vec3 V=normalize(vViewPosition);
         vec3 R=inverseTransformDirection(reflect(-V,normal),viewMatrix);
         float grazing=1.-max(dot(V,normal),0.);
         float strip=1.-smoothstep(.0,.14,abs(R.y-.32+.14*R.x));
         float sky=smoothstep(-.12,.65,R.y);
         float key=pow(max(0.,dot(R,normalize(vec3(-.32,.65,.72)))),42.);
         float lobe=.047*sky+strip*.16+key*.28+.21*pow(grazing,4.);
         outgoingLight+=vLensGloss*lobe*vec3(.79,.89,1.)*(1.-.90*uVehicleNight);
       }
       #include <opaque_fragment>`
        );
    };
  };
}

// One lazy, immutable set of buffers per model, shared by the floor, the
// workshop and street batches. A missing/bad asset leaves the road car in place.
class Precision {
  constructor(n) {
    this.n = n;
    this.retryAt = 0;
  }
  load() {
    if (this.shell) return Promise.resolve(this.shell);
    if (!this.pending && performance.now() >= this.retryAt) {
      this.pending = fetch('/assets/vehicles/gt-' + this.n + '-trim-v1.bin')
        .then((r) => {
          if (!r.ok) throw Error('GT trim unavailable');
          return r.arrayBuffer();
        })
        .then(b => this.closed ? null : inflateTrim(new Uint8Array(b)))
        .then(raw => (this.closed || !raw ? null : (this.shell = readTrim(this.n, raw))))
        .catch(() => {
          this.retryAt = performance.now() + 15000;
          return null;
        })
        .finally(() => {
          this.pending = null;
        });
    }
    return this.pending;
  }
  bind(parts, build, wheels, clearBrake) {
    const street = parts.map((im) => im.geometry);
    let close,
      active = false,
      wanted = false,
      dead = false,
      waiting;
    const switchTo = (on) => {
      if (dead || on === active) return;
      if (on && !close) {
        const shell = this.shell;
        close = shell.parts.map((source, i) => {
          const g = new T.BufferGeometry();
          g.name = this.n + ' · precision trim';
          for (const [key, a] of Object.entries(source.attributes)) g.setAttribute(key, a);
          // Keep the same animated instance state and damage uniforms.
          for (const key of ['iOpen', 'iTrim']) g.setAttribute(key, street[i].attributes[key]);
          g.setIndex(source.index);
          g.boundingBox = source.boundingBox;
          g.boundingSphere = source.boundingSphere;
          if (build) fitWing(g, i, build, shell.wing);
          if (i === 1) clearBrake?.(g);
          return g;
        });
      }
      for (let i = 0; i < parts.length; i++) parts[i].geometry = (on ? close : street)[i];
      active = on;
    };
    return {
      get active() {
        return active;
      },
      // Schmitt trigger avoids reallocations or flicker as the camera moves.
      update: (distanceSq, redraw) => {
        if (dead) return;
        wanted = distanceSq < (wanted ? 18 * 18 : 14 * 14);
        if (!wanted || this.shell) {
          switchTo(wanted);
          return;
        }
        if (waiting || performance.now() < this.retryAt) return;
        waiting = this.load()?.then((data) => {
          waiting = null;
          if (data && wanted && !dead) {
            switchTo(true);
            redraw?.();
          }
        });
        return waiting;
      },
      dispose() {
        if (dead) return;
        switchTo(false);
        dead = true;
        close?.forEach((g) => g.dispose());
      },
    };
  }
  dispose() {
    this.closed = true;
    this.shell?.parts.forEach((g) => g.dispose());
  }
}

class Finish extends CoachFinish {
  customProgramCacheKey() {
    return this.transparent ? 'gt-clear-2' : 'gt-coat-1';
  }
  onBeforeCompile(shader) {
    super.onBeforeCompile(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('if(!gl_FrontFacing)outgoingLight=sky*.006;', '')
      .replace('.486 + .36 * edge', '.175 + .26 * edge');
  }
}
