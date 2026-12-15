// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Seven GTs. Measured dimensions in metres. The simulator uses one rolling
// radius per car; keep different front and rear tracks, centred on the body.
function coupe(n, slot, L, W, H, mirrors, radius, track, rearTrack, front, rear) {
  const chassis = Object.freeze({ radius, track, rearTrack, axles: Object.freeze([front, rear]) });
  return Object.freeze({ n, slot, L, W, H, mirrors, seats: 2, chassis });
}
export const gtFleet = Object.freeze([
  coupe('nsx', 26, 4.425, 1.8, 1.146, 1.92, 0.314, 1.494, 1.494, 1.2825, -1.2475),
  coupe('gtr', 30, 4.69, 1.9, 1.376, 2.01, 0.362, 1.58, 1.58, 1.407, -1.373),
  coupe('f40', 34, 4.36, 1.97, 1.119, 1.98, 0.325, 1.59, 1.6, 1.134, -1.316),
  coupe('gt3', 38, 4.573, 1.9, 1.287, 2.04, 0.355, 1.578, 1.544, 1.242, -1.215),
  coupe('f8', 42, 4.611, 1.98, 1.2, 2.27, 0.345, 1.688, 1.628, 1.1525, -1.4975),
  coupe('p930', 46, 4.291, 1.795, 1.3, 1.85, 0.322, 1.448, 1.518, 1.2345, -1.0375),
  coupe('rx7', 50, 4.28, 1.71, 1.211, 1.89, 0.319, 1.426, 1.434, 1.3115, -1.1135),
]);
export const gtModel = Object.freeze(Object.fromEntries(gtFleet.map((m) => [m.n, m])));
// Preserve all existing garage slots. Pair even/odd traffic ids so reduced
// density still shows the same range. Network kind and ID format are unchanged.
const slots = new Map(
  gtFleet.flatMap((m) => [
    [m.slot, m],
    [m.slot + 1, m],
  ])
);
export const gtOf = (id) => slots.get(id % 80);
