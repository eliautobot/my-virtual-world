// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { unpackStudio } from './studio-unpack.js';

self.onmessage = ({ data: { id, bytes, srgb } }) => {
  try {
    const groups = unpackStudio(bytes, srgb);
    const buffers = groups.flatMap(g => Object.values(g).filter(ArrayBuffer.isView).map(a => a.buffer));
    self.postMessage({ id, groups }, buffers);
  } catch (e) {
    self.postMessage({ id, error: e.message });
  }
};
