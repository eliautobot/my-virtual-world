// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Whole-island instanced batches defeat Three's per-mesh frustum test.
// Keep one draw per prop type, but send only the union of the main and
// shadow views. No distance cut, LOD change, or edits to the road plan.
import * as THREE from 'three';

export class RoadsideBatches {
  constructor() {
    this.batches = [];
    this.view = new THREE.Frustum();
    this.light = new THREE.Frustum();
    this.matrix = new THREE.Matrix4();
    this.target = new THREE.Vector3();
    this.shadow = new THREE.OrthographicCamera();
  }
  add(mesh) {
    // These static lamps, poles and markers have no animated transforms.
    // Keep the original full bounding sphere for Three's broad phase.
    const bounds = [], slots = new Int32Array(mesh.count);
    const geo = mesh.geometry;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    for (let i = 0; i < mesh.count; ++i) {
      mesh.getMatrixAt(i, this.matrix);
      const sphere = geo.boundingSphere.clone().applyMatrix4(this.matrix);
      sphere.radius += 0.2; // conservative margin for clip-plane rounding
      bounds.push(sphere);
      slots[i] = i;
    }
    this.batches.push({ mesh, bounds, slots, matrices: mesh.instanceMatrix.array.slice(), colors: mesh.instanceColor.array.slice() });
  }
  update({ camera, sun, under }) {
    // Underwater the sky window has a separate, wider lens: restore all.
    // Inland refraction uses the main camera. Don't move the actual light
    // camera here: its last shadow map may still be in use this frame.
    const shadow = !under && sun?.castShadow;
    if (!under) camera.updateWorldMatrix(true, false);
    if (shadow) {
      const sc = sun.shadow.camera, copy = this.shadow;
      copy.projectionMatrix.copy(sc.projectionMatrix);
      copy.up.copy(sc.up);
      sun.getWorldPosition(copy.position);
      copy.lookAt(sun.target.getWorldPosition(this.target));
      copy.updateMatrixWorld();
    }
    for (const b of this.batches) {
      const { mesh, bounds, slots, matrices, colors } = b;
      if (!under) {
        mesh.updateWorldMatrix(true, false);
        this.frustum(this.view, camera, mesh);
        if (shadow) this.frustum(this.light, this.shadow, mesh);
      }
      let n = 0, changed = false;
      for (let i = 0; i < bounds.length; ++i) {
        if (!under && !this.view.intersectsSphere(bounds[i]) &&
            !(shadow && this.light.intersectsSphere(bounds[i]))) continue;
        if (slots[n] !== i) {
          slots[n] = i;
          for (let k = 0; k < 16; ++k) mesh.instanceMatrix.array[n * 16 + k] = matrices[i * 16 + k];
          for (let k = 0; k < 3; ++k) mesh.instanceColor.array[n * 3 + k] = colors[i * 3 + k];
          changed = true;
        }
        ++n;
      }
      mesh.count = n;
      if (changed) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    }
  }
  frustum(out, camera, mesh) {
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    out.setFromProjectionMatrix(this.matrix, camera.coordinateSystem, camera.reversedDepth);
  }
}
