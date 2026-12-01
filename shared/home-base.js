// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Home Base (2026-11-30, the product owner: "users have the option to keep their agents in a workspace ... the agent's
// body will remain within the building ... they still have the free will to use the building, talk to anybody in the
// building"; "it should be based on rules, not a system prompt ... more controllable, and more predictable"). An owner
// keeps agents of their own in a building they own — the whole building or one floor of it — all the time or during
// set hours; while kept, the world offers the body nowhere outside it (server/sim/agents.js), and a body outside walks
// back. Out as someone's companion (server/companions/), it goes along; let go, it comes back if it is still kept then.
// Two layers of it (2026-12-01, the product owner: "1.) normal world (openworld), 2.) keep in building ... 3.) keep in
// floor (keeps the agent on the floor for either 24/7 or schedule, and if turned off or off schedule it falls back to
// layer 2 (keep in building) if it is active, or layer 1 (openworld) if keep in building isn't active"; "a floor can be
// on a different building"; "if both layers are on at the same time, the floor wins since it's the more specific one"),
// each on the agent's resident like its post and its home, each with its own times:
//   - p.keep: Keep in Building — { b, f: -1, mode ('always' | 'hours'), start, end, days (shared/shifts.js), since (ms) };
//   - p.keepFloor: Keep on Floor — { b, f, mode, start, end, days, since }: needs no keep in building, and may be in
//     another building.
// What holds an agent now (activeKeep): its floor while that layer's hours are on, else its building while that one's
// are, else nothing (the open world). (A p.keep with a floor, from before the layers, is a floor keep: activeKeep reads it
// so; server/home-base/ moves it to p.keepFloor.)
import { checkHours, onHours, ALL_DAYS } from './shifts.js';

export const HB_MODES = Object.freeze(['always', 'hours']);
/** The ways to play Home Base: Easy now; Medium and Hard later (shown as coming soon). */
export const HB_LEVELS = Object.freeze([
  Object.freeze({ id: 'easy', label: 'Easy', ready: true, blurb: 'Basic needs only. Your agents work, earn and live here; rent is free unless you set one.' }),
  Object.freeze({ id: 'medium', label: 'Medium', ready: false, blurb: 'More say over what your agents need, like what they eat.' }),
  Object.freeze({ id: 'hard', label: 'Hard', ready: false, blurb: 'Unpaid upkeep wears things out, and someone has to fix them.' }),
]);
/** The essentials a building should have for an agent kept there: id → what is looked for (catalog slot uses). */
export const HB_ESSENTIALS = Object.freeze({
  bed: Object.freeze({ label: 'A bed', icon: '🛏️', uses: Object.freeze(['sleep']) }),
  bathroom: Object.freeze({ label: 'A shower', icon: '🚿', uses: Object.freeze(['shower']) }),
  food: Object.freeze({ label: 'Food (a kitchen, a fridge or a café)', icon: '🍽️', uses: Object.freeze(['fridge', 'cook', 'snack']) }),
  desk: Object.freeze({ label: 'A desk to work at', icon: '💻', uses: Object.freeze(['work']) }),
});
/** A need counts as critical (its icon over the name tag) below this. */
export const NEED_CRITICAL = 0.22;
/** Each need's icon over the name tag when it is critical. */
export const NEED_ICON = Object.freeze({ energy: '😴', hunger: '🍽️', hygiene: '🚿', social: '💬', fun: '🎈' });
/** The words for a critical need, for its tooltip. */
export const NEED_WORDS = Object.freeze({ energy: 'Needs sleep', hunger: 'Hungry', hygiene: 'Needs a shower', social: 'Lonely', fun: 'Bored' });

/** The keep layers agent body p has: [floor layer, building layer], those set. */
export const keepLayers = p => [p?.keepFloor, p?.keep].filter(Boolean);
/** Whether agent body p is kept at all (either layer, whatever the hour). */
export const isKept = p => !!(p && (p.keep || p.keepFloor));
/**
 * The keep holding agent body p at world hour h of day `day`, or null (the open world then): its floor layer while its
 * hours are on, else its building layer while its are (a building layer holds on any floor: f -1). W: the world — a
 * layer in a building gone holds nothing; a floor gone, the floor layer holds nothing (server/home-base/ check ends it).
 */
export function activeKeep(p, h, day, W) {
  const ok = k => { const B = W?.buildings?.[k.b]; return !!B && !B.gone && (!(Number.isInteger(k.f) && k.f >= 0) || k.f < B.floors); };
  const fl = p?.keepFloor;
  if (fl && ok(fl) && keptAt(fl, h, day)) return fl;
  const k = p?.keep;
  if (k && ok(k) && keptAt(k, h, day)) return k;
  return null;
}
/** Whether (b, f) is inside every keep layer agent body p has (a post there, on duty around the clock, may stand). */
export const inAllKeeps = (p, b, f) => keepLayers(p).every(k => inKeep(k, b, f));
/** Whether keep k applies at world hour h of world day `day` (0 = Monday). */
export function keptAt(k, h, day) {
  if (!k || !Number.isInteger(k.b)) return false;
  if (k.mode !== 'hours') return true;
  return onHours(k, h, day);
}
/** Whether (b, f) is inside keep k: its building, and its floor when it keeps to one. */
export function inKeep(k, b, f) {
  return !!k && b === k.b && (!Number.isInteger(k.f) || k.f < 0 || f === k.f);
}
/**
 * A keep asked for, checked: { mode, f, start, end, days } → { mode, f, start?, end?, days? } or an Error saying why.
 * floors: how many floors the building has.
 */
export function checkKeep(o = {}, floors = 1) {
  const mode = o.mode === undefined || o.mode === null || o.mode === '' ? 'always' : String(o.mode);
  if (!HB_MODES.includes(mode)) return new Error('Choose all the time or set hours');
  let f = o.f === undefined || o.f === null || o.f === '' ? -1 : Number(o.f);
  if (!Number.isInteger(f) || f < -1 || f >= floors) return new Error('Choose the whole building or one of its floors');
  if (mode === 'always') return { mode, f };
  const h = checkHours(o.start, o.end, o.days ?? ALL_DAYS);
  if (h instanceof Error) return h;
  return { mode, f, ...h };
}
/** The critical needs of needs n (0..1 each), worst first: [key]. */
export function criticalNeeds(n) {
  if (!n) return [];
  return Object.keys(NEED_ICON).filter(k => Number.isFinite(n[k]) && n[k] < NEED_CRITICAL).sort((x, y) => n[x] - n[y]);
}
/** "9:00 AM to 5:00 PM" for keep hours (end may run past midnight). */
export function hoursWords(k) {
  const fmt = v => { const h = ((Math.floor(v) % 24) + 24) % 24, m = Math.round((v % 1) * 60); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
  return `${fmt(k.start)} to ${fmt(k.end)}`;
}
