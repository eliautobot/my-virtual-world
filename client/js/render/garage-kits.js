// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Blender fit package. One compressed stream per option. Unpack on selection,
// never for factory traffic; paint and finish are instance-local, not baked.
import * as T from 'three';
import { inflateSync } from 'three/addons/libs/fflate.module.js';
import { kitStreams, finishes, mounts } from './coach-packs.js';

import { accents } from '../../../shared/garage.js';

export const tools = mounts;
export function hasOutlet(spec) {
  return !spec.ev && !!kitStreams[spec.model]?.exhaust1;
}

const fields = ['nose', 'tail', 'sill', 'hood', 'wing', 'exhaust'];
const palette = finishes.map(hex => new T.Color(hex));
const trim = [0x343a42, ...accents];
const cache = new Map();

export function decode(encoded) {
  if (cache.has(encoded)) return cache.get(encoded);
  const bytes = inflateSync(Uint8Array.from(atob(encoded), c => c.charCodeAt(0)));
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = dv.getUint16(0, true), size = dv.getUint32(2, true);
  if (!count || !size || size % 3 || bytes.length !== 6 + count * 10 + size * 2) throw Error('Invalid coachwork data');
  const pos = new Float32Array(3 * count), normals = new Int8Array(3 * count);
  const codes = new Uint8Array(count), indices = new Uint16Array(size);
  let offset = 6;
  for (let c = 0; c < 3; c++) {
    let mm = 0;
    for (let i = 0; i < count; i++, offset += 2) {
      mm += dv.getInt16(offset, true);
      pos[3 * i + c] = mm / 10000;
    }
  }
  for (let c = 0; c < 3; c++) for (let i = 0; i < count; i++) normals[3 * i + c] = dv.getInt8(offset++);
  for (let i = 0; i < count; i++) {
    const code = bytes[offset++];
    if (code >= palette.length) throw Error('Invalid coachwork finish');
    codes[i] = code;
  }
  let v = 0;
  for (let i = 0; i < size; i++, offset += 2) {
    v += dv.getInt16(offset, true);
    if (v < 0 || v >= count) throw Error('Invalid coachwork index');
    indices[i] = v;
  }
  const item = { count, size, pos, normals, codes, indices };
  cache.set(encoded, item);
  return item;
}

export function bodyKit(spec, build) {
  const table = kitStreams[spec.model];
  if (!table) return null;
  const items = [];
  let count = 0, size = 0;
  for (const key of fields) {
    const tier = build[key];
    if (!Number.isInteger(tier) || tier < 1 || (key === 'exhaust' && !hasOutlet(spec))) continue;
    const stream = table[key + tier];
    if (!stream) continue;
    const part = decode(stream);
    items.push({ key, tier, part });
    count += part.count;
    size += part.size;
  }
  if (!count) return null;
  const accent = new T.Color(build.trim === 1 ? build.paint || spec.paint : trim[build.trim] ?? trim[0]);
  const pos = new Float32Array(count * 3), normals = new Int8Array(count * 3);
  const color = new Float32Array(count * 3), finish = new Uint8Array(count);
  const index = count > 65535 ? new Uint32Array(size) : new Uint16Array(size);
  const g = new T.BufferGeometry();
  g.userData.fittings = [];
  let v = 0, at = 0;
  for (const { key, tier, part } of items) {
    g.userData.fittings.push({ key, tier, start: at, count: part.size });
    pos.set(part.pos, 3 * v);
    normals.set(part.normals, 3 * v);
    finish.set(part.codes, v);
    for (let i = 0; i < part.size; i++) index[at++] = v + part.indices[i];
    for (let i = 0; i < part.count; i++) {
      const code = part.codes[i];
      (code === 3 ? accent : palette[code]).toArray(color, (v + i) * 3);
    }
    v += part.count;
  }
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.BufferAttribute(normals, 3, true));
  g.setAttribute('color', new T.BufferAttribute(color, 3));
  g.setAttribute('aCoachFinish', new T.BufferAttribute(finish, 1));
  g.setIndex(new T.BufferAttribute(index, 1));
  g.name = spec.model + ' · tailored coachwork';
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

// Keep all fitted pieces in a single draw. A steel rim, a matte inner
// barrel, a painted part and a composite undertray reflect differently.
export function kitMaterial(sheen) {
  const material = new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide, specular: 0x414851, shininess: 66 });
  material.customProgramCacheKey = () => 'fitted-aero-2';
  material.onBeforeCompile = shader => {
    // Only the face gets the works finish. The tyre, studs and turned lip
    // keep their own response; a user repaint returns to the regular paint.
    shader.uniforms.uFaceShine = { value: sheen === 'matte' ? 0.18 : sheen === 'gloss' ? 1.62 : sheen === 'satin' ? 0.72 : 1 };
    shader.vertexShader = 'attribute float aCoachFinish; varying float vFinish;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish=aCoachFinish;');
    shader.fragmentShader = 'uniform float uFaceShine; varying float vFinish;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 dir = inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      float shine = smoothstep(.015,.19,dir.y) * (1.-smoothstep(.27,.86,dir.y));
      float rim = 1.-smoothstep(.01,.082,abs(dir.y-.11));
      vec3 env = ambientLightColor;
      #if NUM_HEMI_LIGHTS > 0
        env += hemisphereLights[0].skyColor;
      #endif
      if (vFinish > 3.5 && (vFinish < 9.5 || abs(vFinish-12.) < .25)) {
        float chrome = 1.-smoothstep(.05,1.4,abs(vFinish-6.));
        outgoingLight *= .58 + .2*smoothstep(-.48,.52,dir.y);
        outgoingLight += env * (.035 + .22*shine + .26*rim) * (.54 + chrome);
      } else if (abs(vFinish-3.) < .25) {
        outgoingLight += env * (.014+uFaceShine*(.067*shine+.046*rim));
        outgoingLight += (uFaceShine - 1.) * reflectedLight.directSpecular;
      } else if (abs(vFinish-10.) < .25) {
        outgoingLight *= .19;
      } else {
        outgoingLight *= .79;
        outgoingLight += env * (.006+.027*shine+.018*rim);
      }
      #include <opaque_fragment>`);
  };
  return material;
}
