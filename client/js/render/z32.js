// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// 1992 Twin Turbo, short-wheelbase T-roof. Decode once into the regular
// instanced streams, keeping the revised optics, trim and moving controls.
import * as T from 'three';
import { inflateSync } from 'three/addons/libs/fflate.module.js';
import { batches, palette, payload, texture, fittings, cabinSpans } from './z32-tt-mesh.js';
import { Z32_MODEL, Z32_CHASSIS } from '../../../shared/vehicle-specs.js';
import { createCarMesh, CoachFinish } from './car-mesh.js';
import { carMotion } from './car-motion.js';
import { finishCoach } from './coachwork.js';
import { installCabinMask } from './z32-cockpit.js';
import { z32Distant } from './z32-trim.js';

const { axles, radius, track, rearTrack } = Z32_CHASSIS;
function unpack(m) {
  const b = inflateSync(Uint8Array.from(atob(payload), (c) => c.charCodeAt(0)));
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const colors = palette.map((h) => new T.Color(h)),
    joints = [0, 1, 2, 5],
    uv = {};
  let off = 0;
  for (const [key, n, len] of batches) {
    m.pen.bucket = key;
    const g = m.stream(),
      tex = (uv[key] = new Uint16Array(n * 2));
    for (let i = 0; i < n; i++, off += 14) {
      const x = d.getInt8(off + 6),
        y = d.getInt8(off + 7),
        z = d.getInt8(off + 8);
      const k = 32767 / (Math.hypot(x, y, z) || 1),
        mark = b[off + 9],
        h = colors[mark & 63];
      g.p.push(d.getInt16(off, true) / 10000, d.getInt16(off + 2, true) / 10000, d.getInt16(off + 4, true) / 10000);
      g.n.push(Math.round(x * k), Math.round(y * k), Math.round(z * k));
      g.j.push(joints[mark >> 6]);
      g.c.push(h.r, h.g, h.b);
      tex[2 * i] = d.getUint16(off + 10, true);
      tex[2 * i + 1] = d.getUint16(off + 12, true);
    }
    for (let i = 0; i < len; i++, off += 2) g.indices.push(d.getUint16(off, true));
  }
  return uv;
}

function drivingPosition() {
  const seats = [1, -1].map((side) => ({
    role: side === 1 ? 'driver' : 'passenger',
    row: 0,
    side,
    x: 0.36 * side,
    // Unloaded cushion crown. The seated clip then sinks 50 mm into the bowl.
    top: 0.417,
    back: -0.38,
    front: 0.08,
    room: 0.508,
    tilt: -0.29,
    lining: 1.19,
    floor: 0.234,
    carDoor: true,
    coupe: true,
    soleSlack: 0,
    wallIn: 0.278,
    toeStop: 0.61,
    kneeStop: 0.36,
    carHalfWidth: 0.895,
    carHalfLength: 2.155,
    ...(side === 1 && { wheel: { x: 0.36, y: 0.771, z: 0.061, r: 0.166 } }),
  }));
  const panels = [
    { type: 'cluster', x: 0.36, y: 0.794, z: 0.24, w: 0.332, h: 0.111, rake: 0.19 },
    { type: 'z32', x: 0, y: 0.615, z: 0.169, w: 0.132, h: 0.019, rake: 0.967 },
  ];
  return {
    seats,
    motion: carMotion(0.814, 0.654, -0.3, 0.36, 0.771, 0.061),
    cockpit: { kind: 'z32', name: '300ZX Twin Turbo', eye: [0.36, 1.059, -0.289], aim: [0.36, 0.73, 2.33], panels },
  };
}
export function buildZ32() {
  const m = createCarMesh(),
    uv = unpack(m);
  z32Distant(m, { axles, radius });
  const far = m.stream();
  // Shorter overhangs, without scaling down the tyres.
  for (let i = 2; i < far.p.length; i += 3) {
    const z = far.p[i];
    if (Math.abs(z) > 1.61) far.p[i] = Math.sign(z) * (1.61 + (Math.abs(z) - 1.61) * 0.826);
  }
  const lamps = { front: [-1, 1].map((s) => [0.561 * s, 0.624, 1.749]), rear: [-1, 1].map((s) => [s * 0.518, 0.826, -1.991]) };
  const a = finishCoach(m, {
    type: 'sedan',
    label: 'Z32',
    model: '300ZX',
    axles,
    track,
    radius,
    size: [Z32_MODEL.W, Z32_MODEL.H, Z32_MODEL.L],
    lamps,
    cabin: drivingPosition(),
  });
  for (const w of a.wheels) if (w.centre[2] < 0) w.centre[0] = (Math.sign(w.centre[0]) * rearTrack) / 2;
  const paint = a.parts[0],
    glass = a.parts[2];
  paint.material = new Pearl().copy(paint.material);
  a.wheel.material.side = T.DoubleSide;
  // Keep the night emission mask, but show the dark projector glass by day.
  const { color, aVehicleLamp } = a.parts[1].geometry.attributes;
  for (let i = 0; i < color.count; i++) if (aVehicleLamp.getX(i) === 1) color.setXYZ(i, 0.086, 0.122, 0.172);
  glass.material = new OpticGlass().copy(glass.material);
  for (const [i, key] of ['paint', 'details', 'glass', 'wheel'].entries()) {
    (a.parts[i] || a.wheel).geometry.setAttribute('uv', new T.BufferAttribute(uv[key], 2, true));
  }
  if (typeof document !== 'undefined') {
    const map = new T.TextureLoader().load(texture);
    map.flipY = false;
    map.colorSpace = T.SRGBColorSpace;
    a.parts[1].material.map = a.wheel.material.map = map;
    a.parts[1].geometry.addEventListener('dispose', () => map.dispose());
  }
  installCabinMask(a, cabinSpans);
  // A garage build owns its index only. The traffic streams, vertex data
  // and live door/steering attributes stay shared, including on a refit.
  a.fitTrim = (geometry, part, build) => {
    const remove = fittings.filter(([slot, i]) => i === part && build[slot]);
    if (!remove.length) return;
    const index = geometry.index.array.filter((_, j) => !remove.some(([, , start, end]) => j >= start && j < end));
    geometry.setIndex(new T.BufferAttribute(index, 1));
  };
  return a;
}

// The source shell is two-sided, including its mirrored panels.
class Pearl extends CoachFinish {
  customProgramCacheKey() {
    return 'tt-pearl-1';
  }
  onBeforeCompile(shader) {
    super.onBeforeCompile(shader);
    shader.fragmentShader = shader.fragmentShader.replace('if(!gl_FrontFacing)outgoingLight=sky*.006;', '');
  }
}
class OpticGlass extends CoachFinish {
  customProgramCacheKey() {
    return 'z32-optics-2';
  }
  onBeforeCompile(shader) {
    super.onBeforeCompile(shader);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
    // The white tag is reserved for silvered door glass. Use the existing
    // sky and road bands rather than an extra camera per vehicle.
    if(vColor.r>.9) {
      diffuseColor.a=1.;
      float blend=smoothstep(-.45,.26,R.y);
      outgoingLight=sky*(vec3(.051,.074,.099)+vec3(.33,.38,.44)*blend+.079*line+.034*road);
    } else if(vColor.r>.25) {
      diffuseColor.a=gl_FrontFacing ? .138+.208*edge2 : .026;
      if(vColor.r<.32){
        diffuseColor.a=.282+.11*edge2;
      } else if(vColor.r<.4){
        diffuseColor.a=.36+.11*edge2;
      }
      outgoingLight+=sky*(.114*line+.056*above);
    }
    #include <opaque_fragment>`
    );
  }
}
