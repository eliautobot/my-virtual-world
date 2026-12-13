// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Keep the contact in the correct hemisphere even in chase view: in that
// view the mixer's normal listener sits several metres behind the bumper.
// Nearby observers instead hear the real point in world coordinates.
import { hitStrength, isWalker } from '../../../shared/vehicle-impacts.js';

const levels = {
  'impact-snap': 0.33,
  'impact-fall': 1.42,
  'impact-bark': 0.5,
  'impact-pole': 2.35,
  'impact-scrape': 0.51,
  'impact-soft': 1.24,
  'impact-bin': 1.13,
  'impact-tap': 0.83,
  'crash-light': 0.94,
  'crash-heavy': 0.93,
};
export function impactSound(h) {
  if (h.fracture) return h.kind === 'tree' ? 'impact-snap' : 'impact-fall';
  if (isWalker(h.kind)) return 'impact-soft';
  if (h.kind === 'bin') return 'impact-bin';
  if (h.kind === 'tree') return 'impact-bark';
  if (h.kind === 'pole' || h.kind === 'hydrant') return 'impact-pole';
  if (h.scrape) return 'impact-scrape';
  return h.speed < 2.9 ? 'impact-tap' : h.speed < 9 ? 'crash-light' : 'crash-heavy';
}
export function sourcePoint(listener, car, h) {
  if (!car) return { x: h.x, y: h.y, z: h.z };
  return {
    x: listener.x + h.x - car.x,
    y: listener.y + Math.min(0.7, Math.max(-0.75, h.y - (car.y || 0) - 0.92)),
    z: listener.z + h.z - car.z,
  };
}
export function playImpact(app, h) {
  const fx = app.sfx,
    D = app.driving;
  if (!fx?.ready) return;
  const inside = D.id === h.id || (h.kind === 'car' && D.id === h.target);
  const car = inside && (D.id === h.id && D.simState === 'on' ? D.sim?.cur : D.driving);
  const pos = sourcePoint(fx.listener, car, h);
  if (Math.hypot(pos.x - fx.listener.x, pos.z - fx.listener.z) > 90) return;
  const power = hitStrength(h.speed);
  const name = impactSound(h);
  // The bin and bumper takes have a short initial gap. Start at the
  // recorded transient. No remix or modification to the original audio.
  const play = (name, scale = 1, delay = 0) =>
    fx.play(name, {
      pos,
      ref: inside ? 8 : 5,
      kind: 'vehicles',
      spatialHit: true,
      delay,
      offset: name === 'impact-bin' ? 0.684 : name === 'impact-tap' ? 0.133 : 0,
      gain: levels[name] * (0.115 + 0.82 * power) * scale,
      rate: 1.1 - 0.25 * power + (Math.random() - 0.5) * 0.08,
    });
  play(name);
  if (!h.fracture && power > 0.52 && !h.scrape && ['pole', 'hydrant', 'tree'].includes(h.kind))
    play(h.speed > 11 ? 'crash-heavy' : 'crash-light', 0.5, 0.025);
  return { name, pos, power };
}
