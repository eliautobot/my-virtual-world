// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as T from 'three';
import { fitMouth } from './oral-cavity.js';

// Sidecars leave downloaded character libraries and saved appearances alone.
// Match topology and material tags, not coordinates (the outfit fitter can
// move the neck). A different library safely keeps its original attributes.
export function surfaceSignature(g) {
  const ix = g.index.array,
    mask = g.attributes.aMask.array;
  let h = 2166136261;
  for (let i = 0; i < ix.length; i++) h = Math.imul(h ^ ix[i], 16777619);
  for (let i = 0; i < mask.length; i++) h = Math.imul(h ^ mask[i], 16777619);
  return h >>> 0;
}

// SKN1 records: signature, vertex count, payload length (u32 LE), followed
// by skin RGBA in vertex order and one extra byte only for upper/lower lip.
export function readSurfaces(buffer) {
  const v = new DataView(buffer),
    entries = new Map();
  if (v.getUint32(0) !== 0x534b4e31) throw Error('portrait version');
  for (let j = 4; j < v.byteLength;) {
    const sig = v.getUint32(j, true),
      count = v.getUint32(j + 4, true),
      len = v.getUint32(j + 8, true);
    j += 12;
    if (entries.has(sig) || !count || len > count * 5 || j + len > v.byteLength) throw Error('portrait record');
    entries.set(sig, { count, bytes: new Uint8Array(buffer, j, len) });
    j += len;
  }
  return entries;
}

export function applySurface(g, entries) {
  if (g.userData.portrait) return true;
  const record = entries.get(surfaceSignature(g));
  if (!record || record.count !== g.attributes.position.count) return false;
  const { bytes } = record,
    { aCol, aLimb, aMask } = g.attributes;
  const mask = aMask.array,
    col = aCol.clone(),
    limb = aLimb.clone();
  let pos = 0;
  for (let i = 0; i < record.count; i++) {
    const j = i * 4;
    if (mask[j] !== 1) continue;
    for (let k = 0; k < 4; k++) col.array[j + k] = bytes[pos++];
    const role = mask[j + 1];
    if (role === 2 || role === 3) limb.array[i * 2 + 1] = bytes[pos++] / 255;
  }
  if (pos !== bytes.length) return false;
  g.setAttribute('aCol', col);
  g.setAttribute('aLimb', limb);
  g.userData.portrait = true;
  return true;
}

const packs = new Map();
export async function portraitSurface(kind, d) {
  if (!d.man.crowd || d.man.keys?.[0] !== 'skin' || (d.part && d.part !== 'head')) return d;
  if (!d.part) return { ...d, complexion: 'body' };
  const close = kind.endsWith('|c');
  const file = (kind.startsWith('crowd_f') ? 'female' : 'male') + (close ? '-close' : '') + '-v1.bin';
  if (!packs.has(file))
    packs.set(
      file,
      fetch('/assets/portraits/' + file)
        .then((r) => {
          if (!r.ok) throw Error('portrait ' + r.status);
          return r.arrayBuffer();
        })
        .then(readSurfaces)
        .catch(() => null),
    );
  const pack = await packs.get(file);
  if (!pack) return { ...d, complexion: 'body' };
  const finish = (list, complete) => {
    // Match initKind/refineKind: only fit the finest mesh once the real
    // near level is in, never the temporary mid-distance stand-in.
    if (complete) fitMouth(list[0]);
    let applied = true;
    for (const g of new Set(list)) if (!applySurface(g, pack)) applied = false;
    return applied;
  };
  const applied = finish(d.lods, !d.refine);
  const refine =
    d.refine?.then((list) => {
      finish(list, true);
      return list;
    }) ?? null;
  return { ...d, refine, complexion: applied ? (close ? 'portrait' : 'face') : 'body' };
}

let grain;
const clamp = (x) => Math.min(1, Math.max(0, x));
// Packed repeating surface: two fine normal channels, broader pigment, micro dark marks.
function detail() {
  const n = 256,
    b = new Uint8Array(n * n * 4),
    a = new Float32Array(n * n),
    d = a.slice(),
    dots = a.slice();
  let seed = 13999;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const get = (x, y) => (x & 255) + ((y & 255) << 8);
  for (let j = 0; j < a.length; j++) a[j] = rand() - 0.5;
  for (let i = 0; i < 1900; i++) {
    let u = rand() * 256,
      v = rand() * 256,
      w = rand() - 0.5,
      h = 1 + rand() ** 3 * 9;
    for (let y = Math.floor(v - 2 * h); y < v + 2 * h; y++)
      for (let x = Math.floor(u - 2 * h); x < u + 2 * h; x++)
        d[get(x, y)] += w * Math.exp(-((x - u) ** 2 + (y - v) ** 2) / (h * h));
  }
  for (let i = 0; i < 79; i++) {
    let u = rand() * 256,
      v = rand() * 256,
      h = 0.5 + rand() * 1.6,
      w = rand();
    for (let y = Math.floor(v - 2 * h); y < v + 2 * h; y++)
      for (let x = Math.floor(u - 2 * h); x < u + 2 * h; x++)
        dots[get(x, y)] += w * Math.exp(-((x - u) ** 2 + (y - v) ** 2) / (h * h));
  }
  for (let y = 0, i = 0; y < n; y++)
    for (let x = 0; x < n; x++, i++) {
      b[i * 4] = 128 + 118 * (a[get(x + 1, y)] - a[get(x - 1, y)]);
      b[i * 4 + 1] = 128 + 118 * (a[get(x, y + 1)] - a[get(x, y - 1)]);
      b[i * 4 + 2] = 255 * clamp(0.5 + 0.32 * d[i] + a[i] * 0.25);
      b[i * 4 + 3] = 255 * clamp(dots[i]);
    }
  let t = new T.DataTexture(b, n, n);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// One small mipmapped surface at conversational distance. No texture
// lookup on the reduced meshes or on non-head parts.
export function finishSkin(m, part) {
  const head = part === 'portrait',
    face = part !== 'body';
  if (head) grain ??= detail();
  const fn = m.onBeforeCompile,
    cache = m.customProgramCacheKey();
  m.customProgramCacheKey = () => cache + '-skin-1-' + part;
  m.onBeforeCompile = (sh, r) => {
    fn.call(m, sh, r);
    if (head) sh.uniforms.uGrain = { value: grain };
    sh.fragmentShader =
      (head ? 'uniform sampler2D uGrain;\n' : '') +
      sh.fragmentShader.replace(
        '#include <metalnessmap_fragment>',
        `
    #include <metalnessmap_fragment>
    bool isSkin = abs(vMask.x*255.0-1.)<.48 && vPart>=-.5;
    ${
      head
        ? `
    int fid=int(vMask.y*255.+.5);
    vec4 micro=texture2D(uGrain,(vBind.xy+vec2(.31,.16)*vBind.z)*10.0);`
        : ''
    }
    if(isSkin){
      roughnessFactor=${face ? 'vCol.a' : '.62'};
      vec3 base=chAppI(int(vApp+.5),0).rgb;
      float pale=smoothstep(.41,.86,base.g);
      diffuseColor.rgb*=mix(vec3(1.155,1.23,1.34),vec3(.937,.737,.56),pale);
      ${
        head
          ? `diffuseColor.rgb*=1.+(micro.b-.5)*vec3(.163,.196,.19)-micro.a*vec3(.38,.53,.56);
      if(fid==2||fid==3){
        float soft=smoothstep(.025,.24,diffuseColor.r);
        diffuseColor.rgb*=mix(vec3(1.4,1.30,1.45),vec3(1.),1.-(1.-soft)*vLimb.y);
      }`
          : ''
      }
    }`,
      );
    if (head)
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <clearcoat_normal_fragment_begin>',
        `
     if(isSkin)normal=normalize(normal+vec3((micro.rg-.5)*.065,0.));
     #include <clearcoat_normal_fragment_begin>`,
      );
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `
     #include <lights_fragment_end>

     if(isSkin){
      reflectedLight.indirectDiffuse*=vec3(1.24,1.15,1.065);
      #if NUM_DIR_LIGHTS > 0
        float cosSun = dot(normal,directionalLights[0].direction);
        float wash = max(.0, (cosSun+.44)*.69445) - max(.0,cosSun);
        reflectedLight.indirectDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(.075,.05,.035) * wash;
      #endif
      reflectedLight.directSpecular*=.60;
      reflectedLight.indirectSpecular*=.67;
     }`,
    );
  };

  return m;
}
