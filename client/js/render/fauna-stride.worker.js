// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { fitStride } from './fauna-stride.js';

self.onmessage = ({ data: { id, man, buf } }) => {
  fitStride(man, buf);
  self.postMessage({ id, buf, clips: man.clips }, [buf]);
};
