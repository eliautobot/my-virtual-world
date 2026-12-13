// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The moving meshes are GPU-skinned, not posed for a depth pass. Ground the near ones with one small,
// feathered footprint batch. No extra light, texture or shadow pass. Fade away before distant LODs.
import * as THREE from 'three';
import { uploadUsed } from './scene.js';

const CAP = 96;
export function contactBatch(scene) {
  const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const weight = new THREE.InstancedBufferAttribute(new Float32Array(CAP), 1);
  quad.setAttribute('strength', weight);
  const ink = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: `
      attribute float strength;
      varying float alpha;
      varying vec2 spot;
      void main() {
        alpha = strength;
        spot = uv * 2. - 1.;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying float alpha;
      varying vec2 spot;
      void main() {
        float light = max(0., 1. - dot(spot, spot));
        gl_FragColor = vec4(0., 0., 0., light * light * alpha);
      }`,
  });
  const mesh = new THREE.InstancedMesh(quad, ink, CAP);
  mesh.visible = mesh.frustumCulled = false; mesh.name = 'fauna-footprints';
  scene.add(mesh);
  return {
    begin() { mesh.count = 0; mesh.visible = false; },
    put(matrix, span, d, fade) {
      if (mesh.count >= CAP || d >= 60) return;
      const i = mesh.count++, m = matrix.elements, out = mesh.instanceMatrix.array, j = i * 16;
      // Front/hind foot separation determines the length; keep the footprint on the animal's slope.
      const length = span ? Math.max(.6, (span[0] - span[1]) * 2.2) : .81;
      out.set(m, j);
      for (let n = 0; n < 3; n++) { out[j + n] *= length; out[j + n + 8] *= length * .57; }
      out[j + 13] += .022;
      weight.setX(i, .34 * fade * Math.min(1, (60 - d) * .05));
    },
    end() {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) { uploadUsed(mesh.instanceMatrix, mesh.count); uploadUsed(weight, mesh.count); }
    },
  };
}
