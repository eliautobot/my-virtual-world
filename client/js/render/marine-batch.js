// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Partition each model by actual camera distance. Pulling up to one dock
// shouldn't put thousands of extra parts on boats across the island.
import * as T from 'three';
import { marinePaint } from './marine-paint.js';

export class MarineBatch {
  constructor(parent, name, make, range, capacity) {
    this.parent = parent;
    this.name = name;
    this.make = make;
    this.range = range;
    this.capacity = capacity;
    this.bins = [];
    this.next = [0, 0];
  }
  place(matrix, camera) {
    const m = matrix.elements;
    const k = (m[12] - camera.x) ** 2 + (m[13] - camera.y) ** 2 + (m[14] - camera.z) ** 2 > this.range ** 2 ? 1 : 0;
    const i = this.next[k]++;
    let im = this.bins[k];
    if (!im || i === im.instanceMatrix.count) {
      const old = im;
      im = this.bins[k] = new T.InstancedMesh(old?.geometry || this.make(!!k), marinePaint(), old ? i * 2 : this.capacity);
      im.count = 0;
      im.name = this.name + (k ? '-far' : '');
      im.frustumCulled = false;
      im.castShadow = !k;
      im.receiveShadow = !k;
      if (old) {
        im.instanceMatrix.array.set(old.instanceMatrix.array);
        old.removeFromParent();
        old.dispose();
      }
      this.parent.add(im);
    }
    im.setMatrixAt(i, matrix);
  }
  finish() {
    for (let k = 0; k < 2; k++) {
      const im = this.bins[k];
      if (im) {
        im.count = this.next[k];
        im.visible = im.count > 0;
        if (im.visible) im.instanceMatrix.needsUpdate = true;
      }
      this.next[k] = 0;
    }
  }
}
