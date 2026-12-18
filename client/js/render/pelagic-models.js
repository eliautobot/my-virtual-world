// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Free-swimming fish share the fishing game's cached assets, not its single hooked fish's motion state.
import * as THREE from 'three';
import { speciesOf } from '/shared/fish-species.js';
import { fishAsset, fishGeometry, fishMaterial } from './fish-models.js';
import { skinnedPack, coatsOf, motion } from './fauna-skinned.js';
import { fitSwimmer, pelagicStroke } from './pelagic-strokes.js';
import { wetSkin } from './animal-light.js';
import { GU, uploadUsed } from './scene.js';

const CAP = 12, LOADS = 2;
const pos = new THREE.Vector3(), scale = new THREE.Vector3(), matrix = new THREE.Matrix4();
const rotation = new THREE.Quaternion(), angles = new THREE.Euler();
const nose = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2);

function usable(A) {
  if (!A?.color?.image || !A.mask?.image || !A.bones?.image || A.lods.length !== 3 || !A.man.coats?.length) return false;
  const { clips, length, refLumLinear, refLum } = A.man, ref = refLumLinear || refLum;
  // Keep both interpolated rows inside the bone texture, and the coat shader's divisors positive.
  return Number.isFinite(length) && length > 0 && A.bones.image.data.every(Number.isFinite)
    && [ref?.body, ref?.hair, ref?.points].every(v => Number.isFinite(v) && v > 0)
    && [clips.swim, clips.run].every(c => Number.isInteger(c?.start) && c.start >= 0
      && Number.isInteger(c.frames) && c.frames > 0 && c.start + c.frames <= A.bones.image.height
      && Number.isFinite(c.fps) && c.fps > 0);
}

function drawFor(id, A, parent) {
  const name = `pelagic-${id}`;
  if (usable(A)) {
    const code=pelagicStroke(id);
    const pack = skinnedPack(A, CAP, parent, name, coatsOf({}, A),code?{code,fit:fitSwimmer}:null);
    wetSkin(pack.meshes[0].material); // shared across all three LODs
    pack.end(); // a load can finish between frames, before any fish has been placed
    return { pack, meshes: pack.meshes, clips: A.man.clips, length: A.man.length, count: 0 };
  }
  // The game's built model already faces +Z. Keep its cached geometry and texture shared.
  const mesh = new THREE.InstancedMesh(fishGeometry(id), wetSkin(fishMaterial(id).clone()), CAP);
  mesh.name = name;
  mesh.count = 0;
  mesh.frustumCulled = mesh.visible = false;
  parent.add(mesh);
  return { meshes: [mesh], length: 1, count: 0 };
}

export class PelagicModels {
  constructor(parent) {
    this.parent = parent;
    this.draws = new Map();
    this.loading = 0;
  }

  async #load(id) {
    this.draws.set(id, null);
    this.loading++;
    try {
      const A = await fishAsset(id).catch(() => null);
      if (this.parent) this.draws.set(id, drawFor(id, A, this.parent));
    } catch (error) {
      // A failure building a draw must not reject into the render loop or retry on every frame.
      console.warn(`[pelagic] Could not prepare ${id}`, error);
    } finally {
      this.loading--;
    }
  }

  begin() {
    for (const draw of this.draws.values()) {
      if (!draw) continue;
      draw.count = 0;
      draw.pack?.begin();
    }
  }

  /** Heading from +Z towards +X; positive pitch dives. Returns false while streaming or if not drawn. */
  put(id, x, y, z, yaw, pitch, length, phaseSeconds, fast, fish=null) {
    if (!this.parent || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)
      || !Number.isFinite(yaw) || !Number.isFinite(pitch) || !Number.isFinite(length) || length <= 0
      || !Number.isFinite(phaseSeconds)) return false;
    if (id === 'grouper') id = 'redgrouper';
    const draw = this.draws.get(id);
    if (!draw) {
      // Only stream fish still requested by the caller; no backlog after a move to another habitat.
      if (draw === undefined && this.loading < LOADS && speciesOf(id)?.body) this.#load(id);
      return false;
    }
    if (draw.count >= CAP) return false;

    rotation.setFromEuler(angles.set(pitch, yaw, fish?.bank??0, 'YXZ'));
    if (draw.pack) rotation.multiply(nose); // the baked fish face +X
    matrix.compose(pos.set(x, y, z), rotation, scale.setScalar(length / draw.length));
    if (draw.pack) {
      const clip = fast ? draw.clips.run : draw.clips.swim;
      // The caller supplies a phase even for the first frame after streaming.
      const duration = clip.frames / clip.fps;
      const cycles = (phaseSeconds % duration) / duration;
      const distance = pos.distanceTo(GU.uCamP.value) / length;
      if(fish){
        // Keep the same point in the tailbeat on transitions. Never attach
        // animation state to a draw slot: a neighbour may take it next frame.
        const st=fish.poseState??={},now=GU.uTime.value;
        // A fade changes draw size, not the animal's stroke frequency.
        // Carry the tempo through the crossfade: switching clips changes
        // stroke amplitude, not the speed of the beat in a single frame.
        const {swim,run}=draw.clips;
        const burst=THREE.MathUtils.smoothstep(fish.effort,.38,.82);
        const rate=THREE.MathUtils.lerp(swim.fps/swim.frames,run.fps/run.frames,burst);
        const hz=fish.tempo*rate*THREE.MathUtils.clamp(1.18/(fish.span||length)**.36,.49,1.43);
        const phase=st.init?st.off+now*st.rate:cycles;
        // Freeze the actual clip, including the outgoing half of a blend.
        const dead=fish.battle?.dead;
        motion(st,dead && st.init?st.mode:fast?2:6,dead?0:hz,now,phase,.16);
        if(dead)st.prev=null;
        st.fish=fish;
        draw.pack.put(matrix,0,st.off,st.rate,st.mode,distance,st.prev,true,null,st);
        st.fish=null;
      }else draw.pack.put(matrix,0,cycles,0,fast?2:6,distance,null,true);
    } else draw.meshes[0].setMatrixAt(draw.count, matrix);
    draw.count++;
    return true;
  }

  end() {
    for (const draw of this.draws.values()) {
      if (!draw) continue;
      if (draw.pack) draw.pack.end();
      else {
        const mesh = draw.meshes[0];
        mesh.count = draw.count;
        mesh.visible = mesh.count > 0;
        if (mesh.visible) uploadUsed(mesh.instanceMatrix, mesh.count);
      }
    }
  }

  dispose() {
    this.parent = null;
    for (const draw of this.draws.values()) {
      if (!draw) continue;
      for (const mesh of draw.meshes) {
        mesh.removeFromParent();
        mesh.dispose();
        if (draw.pack) mesh.geometry.dispose(); // skinnedPack clones the LODs for its instance attributes
      }
      draw.meshes[0].material.dispose();
    }
    this.draws.clear();
  }
}
