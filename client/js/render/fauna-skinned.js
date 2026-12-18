// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Modelled animals for the wildlife (2026-11-11, the product owner: "replace the current wild horse models which are
// primitives with the Tripo versions" and "change its colour to its hair and body"). A species whose catalogue entry
// names an `asset` (shared/world-config/species/<id>.json) is drawn from a baked, skinned model instead of the built
// model of render/fauna-models.js:
//   <asset>.json   the manifest: bones, three levels of detail, the clips, the textures, the recolour references
//   <asset>.bin    the meshes (position, normal, uv, 4 bone slots and weights, indices) and the clips' bone matrices
//   color / mask   the painted texture and its recolour mask (r: body coat, g: mane and tail, b: lower legs)
// Each level of detail is one instanced draw. The bones are posed in the vertex shader from a float texture of
// matrices (3 texels a bone, one row a frame), each animal at its own clip, phase and rate; its coat comes from three
// per-instance colours (body, hair, legs) that replace the painted ones by the mask, keeping the painted shading.
// Clips: rest (standing, grazing, looking up again), walk, trot, run; a bird's also fly, glide and swim (2026-11-12:
// tools/animals/bird_animal.py). Forward +x, up +y, metres at size 1.
import * as THREE from 'three';
import { GU, uploadUsed } from './scene.js';
import { ACTS as ACT_CLIPS } from '/shared/fauna-acts.js';
import { animalLod, clipRows, outgoingWeight, pounceTiming } from './fauna-motion.js';
import { alignPosture, expressionMask, expressionPivots, expressionShader, supportsExpression } from './fauna-expression.js';
import { fitStride, groundRig, tuck } from './fauna-stride.js';
import { fitJaw, fitLip, gape, jawShader, innerLip, sharks } from './shark-mouth.js';
import { trimSwimmer } from './fauna-trim.js';

const CLIP_OF_MODE = { 0: 'rest', 1: 'walk', 2: 'run', 3: 'trot', 4: 'fly', 5: 'glide', 6: 'swim' };
// (slots 7..: an animal's own acts — the fox's play, 2026-11-24, shared/fauna-acts.js; a species without one plays its
// rest clip there)
export { ACT_CLIPS };
const CLIP_NAMES = ['rest', 'walk', 'run', 'trot', 'fly', 'glide', 'swim', ...ACT_CLIPS];
export const ACT_SLOT0 = 7;

// The folders' versions (server/asset-compress.js: /assets/fauna/version.json, /assets/fish/version.json): every file of a
// model asked for at its folder's version, which the browser may keep a year (2026-11-14: each visit downloaded the
// wildlife's 50 MB again) and the server sends compressed.
const folderVer = new Map();
const versionOf = root => {
  if (!folderVer.has(root)) folderVer.set(root, fetch(`${root}version.json`, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : {})).then(j => j.v || '').catch(() => ''));
  return folderVer.get(root);
};
// Keep neighbourhood skin fitting off the render thread, even when several herds stream in
// together. Keep the original until success so worker restrictions never lose an animal.
let fitter, idle, sequence = 0, unavailable = false;
const jobs = new Map();
function prepare(man, buf) {
  if (!groundRig(man)) return buf;
  if (unavailable || typeof Worker !== 'function') return fitStride(man, buf);
  clearTimeout(idle);
  if (!fitter) {
    try { fitter = new Worker(new URL('./fauna-stride.worker.js', import.meta.url), { type: 'module' }); }
    catch { unavailable = true; return fitStride(man, buf); }
    fitter.onmessage = ({ data }) => {
      jobs.get(data.id)?.(data); jobs.delete(data.id);
      if (!jobs.size) idle = setTimeout(() => { fitter?.terminate(); fitter = null; }, 20000);
    };
    fitter.onerror = () => {
      unavailable = true; fitter.terminate(); fitter = null;
      for (const finish of jobs.values()) finish(null);
      jobs.clear();
    };
  }
  const id = ++sequence;
  return new Promise(resolve => {
    jobs.set(id, resolve);
    fitter.postMessage({ id, man, buf });
  }).then(result => {
    if (!result) return fitStride(man, buf);
    man.clips = result.clips;
    return result.buf;
  });
}

/** Load a skinned animal asset (its manifest URL); resolves to null when it can't be loaded (the caller keeps the built model). */
export async function loadSkinned(url) {
  try {
    const base = url.replace(/[^/]*$/, ''), root = (/^\/assets\/[^/]+\//.exec(url) || [''])[0];
    const v = root ? await versionOf(root) : '', q = n => (v ? `${n}?v=${v}` : n);
    const man = await (await fetch(q(url))).json();
    if (man.v !== 1 || !Array.isArray(man.lods) || !man.anim || !man.clips?.rest) throw new Error('not a skinned animal manifest');
    const raw = await (await fetch(q(base + url.split('/').pop().replace(/\.json$/, '.bin')))).arrayBuffer();
    const buf = root === '/assets/fauna/' ? await prepare(man, raw) : raw;
    const at = (off, T, n) => new T(buf, off, n);
    const lods = man.lods.map(L => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(at(L.pos, Float32Array, L.verts * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(at(L.nrm, Float32Array, L.verts * 3), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(at(L.uv, Float32Array, L.verts * 2), 2));
      g.setAttribute('aSkin', new THREE.BufferAttribute(at(L.skin, Uint8Array, L.verts * 4), 4));
      g.setAttribute('aWeight', new THREE.BufferAttribute(at(L.weight, Uint8Array, L.verts * 4), 4, true));
      g.setIndex(new THREE.BufferAttribute(L.indexType === 'u16' ? at(L.index, Uint16Array, L.tris * 3) : at(L.index, Uint32Array, L.tris * 3), 1));
      // bounds generous enough for any pose (the instances are culled by the wildlife code, not by three)
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), man.height * 1.6);
      return g;
    });
    const nb = man.anim.bones, nf = man.anim.frames;
    const bones = new THREE.DataTexture(at(man.anim.offset, Float32Array, nf * nb * 12), nb * 3, nf, THREE.RGBAFormat, THREE.FloatType);
    bones.needsUpdate = true;
    const tl = new THREE.TextureLoader();
    // A decoded <img> can still block texSubImage2D for tens of ms at
    // first use. Resolve to full-resolution, unflipped pixels up front.
    const tex = async (n, srgb) => {
      const url = q(base + n);
      let t;
      if (typeof createImageBitmap === 'function') {
        try {
          const r = await fetch(url);
          if (r.ok) {
            const bitmap = await createImageBitmap(await r.blob(), { imageOrientation: 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
            t = new THREE.Texture(bitmap);
            t.needsUpdate = true;
          }
        } catch { /* Browser without bitmap support for this format: use the normal loader. */ }
      }
      t ??= await tl.loadAsync(url);
      t.flipY = false;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    };
    const [color, mask] = await Promise.all([tex(man.textures.color, true), tex(man.textures.mask, false)]);
    return { man, lods, bones, color, mask };
  } catch (e) {
    console.warn(`[wildlife] ${url}: the modelled animal could not load (${e.message}); the built model stands in`);
    return null;
  }
}

const VERT = /* glsl */`
invariant gl_Position;
attribute vec4 aSkin, aWeight, aAnim, aPrev;
uniform highp sampler2D uBones;
varying vec3 vBody, vHair, vLegs;
// The animation texture stores *rows*. Blend them directly rather than building, transposing
// and multiplying full 4x4 matrices in both the tiling and shading versions of the vertex shader.
vec4 skinRow(ivec4 columns, int frame) {
  return texelFetch(uBones, ivec2(columns.x, frame), 0) * aWeight.x
       + texelFetch(uBones, ivec2(columns.y, frame), 0) * aWeight.y
       + texelFetch(uBones, ivec2(columns.z, frame), 0) * aWeight.z
       + texelFetch(uBones, ivec2(columns.w, frame), 0) * aWeight.w;
}
vec4 clipRow(ivec4 columns, vec3 rows) {
  return mix(skinRow(columns, int(rows.x)), skinRow(columns, int(rows.y)), rows.z);
}
vec4 poseRow(ivec4 columns) {
  vec4 row = clipRow(columns, aAnim.xyz);
  // Uniform within each animal. Don't fetch the outgoing pose after the fade.
  if (aAnim.w > 0.0) row = mix(row, clipRow(columns, aPrev.xyz), aAnim.w);
  return row;
}`;

/** The material: the painted texture, recoloured per animal by the mask, posed by the bone texture. Shader programs
 *  are shared by gesture support and palette size, not compiled per species.
 *  Bones, hinges, masks and painting brightness are uniforms, not generated GLSL. */
// On the fishing rigs the baked tail supplies the travelling stroke. Add
// curvature about the shoulder, a trailing vertical flex and a soft jaw
// hinge in bind space. This attribute is shared by all three fish LODs.
const fishFlex=/* glsl */`
  float rear=max(0.,.235-position.x);
  float flexion=-.38*aSwim.x*rear;
  localP.z+=flexion*rear;
  localP.x+=2.*flexion*position.z+.48*flexion*flexion*rear;
  localN.x+=2.*flexion*normal.z;
  localP.y-=aSwim.w*.084*rear*rear;
  if(uFeeder.x>0.){
    float mouth=smoothstep(uFeeder.x-.117,uFeeder.x+.031,position.x);
    float jaw=1.-smoothstep(-.042,.018,position.y);
    localP.y-=aSwim.z*mouth*(jaw*.068-.013);
    float throat=smoothstep(.054,.172,position.x)*(1.-smoothstep(.21,.36,position.x));
    localP.z*=1.+throat*(.046*aSwim.z+.013*sin(uTime*6.3+aSwim.y));
  }else{
    float arms=smoothstep(.14,.46,position.x);
    localP.yz*=1.+arms*aSwim.z*.48;
    localP.x+=arms*aSwim.z*.084;
    localP.yz*=1.-(1.-arms)*.098*aSwim.y;
  }
`;
// Use the real shader builder for opaque, translucent and articulated
// marine swimmers. The rig, images and animation data stay lazy.
export function swimmerStandIns() {
  const tint = new THREE.Vector3(1, 1, 1);
  const coats = [{ body: tint, hair: tint, legs: tint }];
  const refLum = { body: 1, hair: 1, points: 1 };
  const color = new THREE.Texture();
  color.colorSpace = THREE.SRGBColorSpace;
  const make = options => material({ man: { refLum, ...options }, color }, false, coats, null);
  // A late transparent swimmer uses both faces independently until the
  // existing single-pass sweep reaches it. Warm both layouts, not the fish.
  const first = make({ opacity: 0.5 });
  first.userData.twoPass = true;
  return [make({}), first, make({ opacity: 0.5 }), make({ model: 'shark' })];
}

function material(A, expressive, coats, stroke) {
  const fish=A.man.kind==='fish', jaw=sharks[A.man.model];
  // (a fish's scales shine a little: the manifest's roughness, 2026-11-13)
  const m = new THREE.MeshStandardMaterial({ map: A.color, roughness: A.man.roughness ?? 0.85, metalness: A.man.metalness ?? 0 });
  // (a see-through animal, as a jellyfish: its manifest's opacity)
  if (A.man.opacity) { m.transparent = true; m.opacity = A.man.opacity; m.depthWrite = false; m.side = THREE.DoubleSide; }
  const ref = A.man.refLumLinear || A.man.refLum, uRef = new THREE.Vector3(ref.body, ref.hair, ref.points);
  const pivots = expressive && expressionPivots(A.man, A.lods[0]);
  // The old expressive draw required all 16 attribute locations. Keep coat colours in a
  // shared palette and carry the index in the spare component of the outgoing pose.
  const palette = coats.flatMap(c => [c.body, c.hair, c.legs]);
  const vertex = stroke ? `
    vec3 localP=position, objectNormal=normal;
    swimPose(localP,objectNormal);
    objectNormal=normalize(objectNormal);
  ` : `
    ivec4 columns = ivec4(aSkin) * 3;
    vec4 rx = poseRow(columns), ry = poseRow(columns + 1), rz = poseRow(columns + 2);
    vec3 localP = position, localN = normal;
    ${expressive ? 'poseLocal(localP, localN, -ry.x);' : ''}
    ${fish ? fishFlex : ''}
    vec3 mvwN = vec3(dot(rx.xyz, localN), dot(ry.xyz, localN), dot(rz.xyz, localN));
    vec3 objectNormal = normalize(mix(normal, mvwN, step(1e-12, dot(mvwN, mvwN))));
  `;
  const point = (stroke ? 'vec3 transformed = localP;' : `
    vec4 localPoint = vec4(localP, 1.0);
    vec3 transformed = vec3(dot(rx, localPoint), dot(ry, localPoint), dot(rz, localPoint));`) + `
    int coat = int(aPrev.w) * 3;
    vBody = uCoats[coat]; vHair = uCoats[coat + 1]; vLegs = uCoats[coat + 2];
  `;
  m.onBeforeCompile = sh => {
    if(stroke){
      sh.vertexShader='attribute vec4 aSwim;\n'+stroke.code+'\n'+sh.vertexShader;
    }else if(fish){
      const id=A.man.model;
      sh.uniforms.uTime=GU.uTime;
      sh.uniforms.uFeeder={value:new THREE.Vector2(/squid/.test(id)?0:/marlin/.test(id)?.273:.386,0)};
      sh.vertexShader='attribute vec4 aSwim; uniform vec2 uFeeder; uniform float uTime;\n'+sh.vertexShader;
    }
    sh.uniforms.uBones = { value: A.bones };
    if (expressive) sh.uniforms.uHinges = { value: pivots };
    sh.uniforms.uMask = { value: A.mask }; sh.uniforms.uRef = { value: uRef };
    sh.uniforms.uCoats = { value: palette };
    if(jaw){
      sh.uniforms.uJaw={value:new THREE.Vector2(jaw.z,jaw.y)};
      sh.fragmentShader='varying vec4 vLip;\n'+sh.fragmentShader;
    }
    const placement=jaw?point+'\narticulate(transformed,objectNormal);':'';
    sh.vertexShader = (jaw?jawShader:'') + VERT + `\nuniform vec3 uCoats[${palette.length}];\n` + (expressive ? expressionShader : '') + '\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', vertex+placement)
      .replace('#include <begin_vertex>',jaw?'':point);
    sh.fragmentShader = `uniform sampler2D uMask;\nuniform vec3 uRef;\nvarying vec3 vBody, vHair, vLegs;\n` + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      {
        // the coat: each painted region gives way to its colour, keeping the painting's light and dark
        vec3 k = texture2D(uMask, vMapUv).rgb;
        float l = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        vec3 c = diffuseColor.rgb * clamp(1.0 - k.r - k.g - k.b, 0.0, 1.0)
          + k.r * vBody * (l / uRef.x) + k.g * vHair * (l / uRef.y) + k.b * vLegs * (l / uRef.z);
        diffuseColor.rgb = min(c, vec3(1.0));
        ${jaw?innerLip:''}
      }`);
  };
  m.customProgramCacheKey = () => `fauna-skinned-7-${jaw?'jaw2':false}-${stroke?A.man.model:fish}-${expressive}-${palette.length}`;
  return m;
}

/**
 * The draws of one modelled species: an instanced mesh per level of detail, filled each frame with put() and closed
 * with end(). coats: [{ body, hair, legs }] as THREE.Colors (working colour space).
 */
export function skinnedPack(A, cap, scene, name, coats, stroke=null) {
  if (!A.conditioned) {
    if (A.man.model === 'duck' || A.man.model === 'swan') {
      tuck(A.man, A.bones.image.data, [A.man.clips.swim, A.man.clips.rest]);
      A.bones.needsUpdate = true;
    }
    if (alignPosture(A.man, A.bones.image.data)) A.bones.needsUpdate = true;
    if (trimSwimmer(A.man, A.bones.image.data, A.lods)) A.bones.needsUpdate = true;
    A.conditioned = true;
  }
  const jaw=sharks[A.man.model];
  const expressive = supportsExpression(A.man), mat = material(A, expressive, coats, stroke);
  const meshes = A.lods.map((g0, k) => {
    const g = g0.clone();
    if(stroke)stroke.fit(g,A.man.model);
    const inst = { aAnim: 4, aPrev: 4 };
    if(A.man.kind==='fish') inst.aSwim=4;
    if(jaw){
      // A bite always selects level zero. Leave the two distant skins intact.
      const weights=k===0 && fitLip(g,jaw);
      if(!weights)g.setAttribute('aLip',new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*4),4));
      g.setAttribute('aMandible',new THREE.BufferAttribute(weights||fitJaw(g,jaw),1));
      inst.aGape=2;
    }
    if (expressive) {
      g.setAttribute('aParts', new THREE.BufferAttribute(expressionMask(A.man, g), 4, true));
      inst.aGesture = 4;
    }
    for (const [n, s] of Object.entries(inst)) g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(cap * s), s));
    const mesh = new THREE.InstancedMesh(g, mat, cap);
    mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = false; mesh.userData.smallCaster = true;
    mesh.matrixAutoUpdate = false;   // (it never moves: its animals are placed by their instance matrices)
    mesh.name = `${name}-lod${k}`;
    scene.add(mesh);
    return mesh;
  });
  const n = meshes.map(() => 0), dist = A.man.lodDist || [35, 90];
  // the coat each slot holds (a slot's colours go to the GPU only when its coat changes: an animal usually keeps its slot)
  const prevDirty = meshes.map(() => false);
  const rest = A.man.clips.rest, restRate = rest.fps / rest.frames;
  const clips = CLIP_NAMES.map(k => k === 'pounce' && A.man.clips[k] ? pounceTiming(A.man, A.bones.image.data) : A.man.clips[k] || rest);
  return {
    meshes, cap, coats, restRate,
    begin() { n.fill(0); prevDirty.fill(false); },
    get count() { return n.reduce((a, b) => a + b, 0); },
    /** One animal: its matrix, coat index, cycle offset (cycles; or radians/2π if from a phase), rate (cycles/s; for
     *  walking and running), mode (0 rest, 1 walk, 2 run, 3 trot, 4 fly, 5 glide, 6 swim), distance, and optionally the clip it is leaving
     *  ([offset, rate, mode, uTime it switched] — see motion()). One-shot acts use an unwrapped cycle offset.
     *  gesture: fine pose on top of the gait, st: per-animal motion state used for LOD hysteresis. */
    put(m4, coat, phase, rate, mode, d, prev = null, cycles = false, gesture = null, st = null) {
      const closing=jaw && st?.fish?.battle?.kind==='bite';
      const k = animalLod(closing?0:d, dist, st), mesh = meshes[k], i = n[k];
      if (i >= cap) return false;
      mesh.setMatrixAt(i, m4);
      const ci = coat % coats.length, g = mesh.geometry.attributes;
      if (g.aPrev.getW(i) !== ci) {
        g.aPrev.setW(i, ci);
        prevDirty[k] = true;
      }
      const now = GU.uTime.value, w = outgoingWeight(prev, now);
      if(stroke){
        // Continuous rig: phase belongs to the animal, not its current draw slot.
        const f=st?.fish;
        const beat=f?.pulse??(now*rate+phase)*Math.PI*2;
        g.aAnim.setXYZW(i,beat%(2*Math.PI),(f?.finClock??beat)%(2*Math.PI),0,0);
      }else{
        clipRows(g.aAnim.array, i * 4, clips[mode] || rest, now * (mode ? rate : restRate) + (cycles ? phase : phase / (2 * Math.PI)));
        g.aAnim.array[i * 4 + 3] = w;
        if (w > 0) {
          clipRows(g.aPrev.array, i * 4, clips[prev[2]] || rest, now * (prev[2] ? prev[1] : restRate) + prev[0]);
          prevDirty[k] = true;
        }
      }
      if(g.aGape){
        const b=st?.fish?.battle;
        if(b?.kind==='bite'){
          // Pre-contact draw precedes the combat tick. Share exactly this
          // frame's articulation with the tooth rows. No one-frame slip.
          const pose=b.jawPose=gape(st.fish,jaw,now);
          if(!b.dead)b.lastGape=pose[1];
          g.aGape.setXY(i,pose[0],pose[1]);
        }else g.aGape.setXY(i,0,0);
      }
      if(g.aSwim){
        const f=st?.fish;
        g.aSwim.setXYZW(i,f?.bend??0,f?.effort??0,f?.bite??0,f?.pitch??0);
      }
      if (g.aGesture) {
        if (gesture) g.aGesture.setXYZW(i, gesture[0], gesture[1], gesture[2], gesture[3]);
        else g.aGesture.setXYZW(i, 0, 0, 0, 0); // this draw slot may have belonged to a different individual
      }
      n[k] = i + 1;
      return true;
    },
    end() {
      meshes.forEach((mesh, k) => {
        mesh.count = n[k];
        // an empty draw is left out of the frame altogether: three.js sets up its program, uniforms and buffers before
        // it finds there is nothing to draw (2026-11-14: 90 of them a frame, mostly empty — a slow phone's frame rate
        // went from 23.5 to 26-27 travelling over the island when they were left out)
        mesh.visible = n[k] > 0;
        if (n[k]) {
          // Upload the animals in this draw, not the whole capacity of every populated LOD.
          const g = mesh.geometry.attributes;
          uploadUsed(mesh.instanceMatrix, n[k]);
          uploadUsed(g.aAnim, n[k]);
          if (prevDirty[k]) uploadUsed(g.aPrev, n[k]);
          if(g.aSwim)uploadUsed(g.aSwim,n[k]);
          if(g.aGape)uploadUsed(g.aGape,n[k]);
          if (expressive) uploadUsed(g.aGesture, n[k]);
        }
      });
    },
  };
}

export { motion } from './fauna-motion.js';

/** The coats of a species: its catalogue `coats` ([{ name, body, hair, legs }] in '#rrggbb'), else the manifest's. */
export function coatsOf(sp, A) {
  const src = Array.isArray(sp.coats) && sp.coats.length ? sp.coats : A.man.coats.map(c => ({ body: c.body, hair: c.hair, legs: c.legs }));
  const col = v => (Array.isArray(v) ? new THREE.Color().setRGB(v[0], v[1], v[2], THREE.SRGBColorSpace) : new THREE.Color(v));
  return src.map(c => ({ body: col(c.body), hair: col(c.hair), legs: col(c.legs) }));
}

export { CLIP_OF_MODE };
