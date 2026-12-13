// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Surface finishes' codes (a furniture or a building part's emit field past 12: render/mats.js surfaceFinish draws them).
// A module of its own with nothing imported, so what builds furniture can be loaded where there is no page (node: the
// food models' and the eating tests) — mats.js reaches the scene, which needs a window.
export const SURFACE = Object.freeze({ brick: 13, ashlar: 14, slate: 15, flags: 16, lawn: 17, foliage: 18, oak: 19, gravel: 20, veneer: 21, satin: 22, enamel: 23, linen: 24 });
