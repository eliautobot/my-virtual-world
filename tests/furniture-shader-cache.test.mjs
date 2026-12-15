// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

Object.assign(globalThis, { window: { devicePixelRatio: 1 }, localStorage: { getItem: () => null },
  matchMedia: () => ({ matches: false }), screen: { width: 1440, height: 810 } });
const { makeFurnMat } = await import('../client/js/render/mats.js');

test('static fronts never reuse a door shader with an extra texture sampler, regardless of render order', () => {
  const material = doorTex => makeFurnMat({ lit: true, withB: true, doorTex });
  for (const first of [true, false]) {
    const cache = new Map();
    for (const door of [first, !first, true]) {
      const texture = door ? new THREE.Texture() : null, mat = material(texture);
      const key = mat.customProgramCacheKey();
      const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '' };
      mat.onBeforeCompile(shader);
      if (!cache.has(key)) cache.set(key, shader.vertexShader);
      assert.equal(cache.get(key).includes('uniform sampler2D uDoorTex'), door);
      assert.equal(shader.uniforms.uDoorTex?.value ?? null, texture);
      texture?.dispose(); mat.dispose();
    }
    assert.equal(cache.size, 2, 'reuse the shader for different door textures');
  }
});
