// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Input is expressed in the camera's frame. One velocity and one sprint flag,
// independent of the input device; the server still sets the speed limit.
import { RUN_SPEED } from '../../../shared/playernav.js';
import { SPRINT_SPEED } from '../../../shared/vitals.js';

const SPEED = { walk: 1.55, jog: 3.25, run: RUN_SPEED, sprint: SPRINT_SPEED };
export const nextPace = p => p === 'run' ? 'walk' : p === 'walk' ? 'jog' : 'run';

/** A radial dead zone preserves diagonals and filters slight stick drift at rest. */
export function stick(x, y, dead = .14) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { x: 0, y: 0 };
  const m = Math.hypot(x, y);
  const scale = m > dead ? (Math.min(m, 1) - dead) / ((1 - dead) * m) : 0;
  return { x: scale ? x * scale : 0, y: scale ? y * scale : 0 };
}

export function footIntent(mag, analog, selected, sprint, allowed, wading) {
  if (mag <= .08) return { pace: 'idle', speed: 0 };
  const pace = analog ? mag < .38 ? 'walk' : mag < .78 ? 'jog' : 'run' : selected;
  // Holding Sprint at an empty meter gives the existing run, not walking.
  // A small deflection still lets the player maneuver precisely.
  const fast = sprint && !wading && (!analog || mag >= .78);
  const name = fast ? allowed ? 'sprint' : 'run' : pace;
  const fraction = analog && name === 'walk' ? Math.max(.35, mag / .38) : 1;
  return { pace: name, speed: SPEED[name] * fraction * (wading ? .6 : 1) };
}

// Remote frames have no sprint bit. Ignore warps and tolerate timestamp
// jitter around the gap between a normal run and a sprint.
export function remoteSprint(a, b, already) {
  const dt = (b.t - a.t) / 1000;
  if (a.ctx !== b.ctx || !(dt > 0 && dt < 1)) return false;
  const v = Math.hypot(b.x - a.x, b.z - a.z) / dt;
  return v > RUN_SPEED + (already ? .35 : 1.05) && v < SPRINT_SPEED * 1.4;
}

const NONE = Object.freeze({ active: false, x: 0, y: 0, lookX: 0, lookY: 0, sprint: false, pressed: 0 });
const bit = i => 1 << i;
export const BUTTON = Object.freeze({ jump: bit(0), back: bit(1), use: bit(2), bag: bit(3), prev: bit(4), next: bit(5),
  menu: bit(9), sprint: bit(10), up: bit(12), down: bit(13), left: bit(14), right: bit(15) });

/** Poll exactly once per frame, even when a panel is consuming the buttons.
 * No synthetic keyboard events: they could start a second action in another UI. */
export class FootPad {
  reset() { this.previous = 0; this.index = null; }
  read(source, swapSticks = false) {
    let pads;
    try { pads = source?.getGamepads?.(); } catch { /* restricted by the browser / embedding policy */ }
    let first;
    for (const pad of pads || []) {
      if (!pad || pad.connected === false || pad.mapping !== 'standard') continue;
      const move = stick(pad.axes[swapSticks ? 2 : 0], pad.axes[swapSticks ? 3 : 1]);
      const look = stick(pad.axes[swapSticks ? 0 : 2], pad.axes[swapSticks ? 1 : 3], .16);
      let held = 0;
      for (let i = 0; i < 16; i++) if (pad.buttons[i]?.pressed) held |= bit(i);
      if (!held && !move.x && !move.y && !look.x && !look.y) continue;
      const sample = { held, move, look, index: pad.index };
      if (pad.index === this.index) { first = sample; break; }
      first ||= sample;
    }
    if (!first) { this.reset(); return NONE; }
    const { held, move, look, index } = first;
    const pressed = held & ~(this.index === index ? this.previous : 0);
    this.index = index; this.previous = held;
    return { active: true, x: move.x, y: move.y, lookX: look.x, lookY: look.y, sprint: !!(held & BUTTON.sprint), held, pressed };
  }
}

/** Nearest control in the selected direction; favor controls aligned with the
 * current row or column. Shoulder buttons also offer reliable linear traversal. */
export function nextControl(centers, index, pressed) {
  if (!centers.length) return -1;
  if (index < 0 || index >= centers.length) return 0;
  if (pressed & BUTTON.prev) return (index + centers.length - 1) % centers.length;
  if (pressed & BUTTON.next) return (index + 1) % centers.length;
  const dx = (pressed & BUTTON.left) ? -1 : (pressed & BUTTON.right) ? 1 : 0;
  const dy = (pressed & BUTTON.up) ? -1 : (pressed & BUTTON.down) ? 1 : 0;
  let best = index, score = Infinity;
  for (let i = 0; i < centers.length; i++) {
    const x = centers[i].x - centers[index].x, y = centers[i].y - centers[index].y;
    const distance = dx * x + dy * y;
    if (distance <= 3) continue;
    const rank = distance + Math.abs(dy * x - dx * y) * 2.25;
    if (rank < score) { score = rank; best = i; }
  }
  return best;
}

/** Never activate an arbitrary page button, another modal, a hidden control,
 * or the first action of a panel that has just opened or refreshed. */
export function navigatePad(panel, pressed) {
  if (!panel || !(pressed & (BUTTON.jump | BUTTON.back | BUTTON.prev | BUTTON.next | BUTTON.up | BUTTON.down | BUTTON.left | BUTTON.right))) return;
  if (pressed & BUTTON.back) {
    panel.querySelector('[data-w="close"], .rp-x, .x')?.click();
    return;
  }
  const scope = panel.querySelector('.inv-host') || panel;
  const choices = [...scope.querySelectorAll('button:enabled, input[type="radio"]:enabled')]
    .filter(el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
  const i = choices.indexOf(document.activeElement);
  if ((pressed & BUTTON.jump) && i >= 0 && choices[i].classList.contains('foot-pad-focus')) {
    choices[i].click();
    return;
  }
  const centers = choices.map(el => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width * .5, y: r.top + r.height * .5 };
  });
  // Re-rendering a selected item replaces its button. Re-anchor the
  // next directional move there, never carry a confirm across the repaint.
  const anchor = i >= 0 ? i : choices.findIndex(el => el.matches('.inv-tile.on'));
  const button = choices[nextControl(centers, anchor, pressed)];
  if (!button) return;
  if (!button.classList.contains('foot-pad-focus')) {
    button.classList.add('foot-pad-focus');
    button.addEventListener('blur', () => button.classList.remove('foot-pad-focus'), { once: true });
  }
  button.focus({ preventScroll: true });
  button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
