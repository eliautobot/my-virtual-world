// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Tripo character clips (character lab). The server and the rest of the client keep MVW's clip ids (shared/anims.js +
// anim.js CLIP_NAMES); each id is mapped to one baked Tripo clip here. Durations/strides are refreshed from the asset
// manifest once it loads (see characters.js), the defaults below match the current bake.
import { GAITS, LEAPS } from '../../../shared/foot-motion.js';
import { A } from '../../../shared/anims.js';
import { SPEECH, STANDING_SPEECH, SEATED_SPEECH, SPEECH_SECONDS } from '../../../shared/crowd-tuning.js';

export const TRIPO_CLIPS = ['idle', 'walk', 'run', 'sit', 'lie', 'jump', 'dance_01', 'dance_02', 'dance_03', 'dance_04', 'dance_05',
  'dance_06', 'cheer', 'clap', 'bow', 'agree', 'greet_02', 'wave_goodbye_01', 'make_a_call_01', 'play_mobile_game', 'look_around',
  'wait', 'fold_arms', 'laugh_01', 'warm_up', 'scratch', 'sit_work', 'sit_idle', 'sit_talk',
  'call_stand', 'wave_stand', 'wave_sit', 'wait_02', 'clap_02', 'jump_02', 'idle_male', 'greet_male', 'stand_work', 'play_arcade',
  'swim_idle', 'swim', 'swim_under',   // swimming: tools/chars/extra-clips.mjs (<kind>.extra.bin)
  // holding things (tools/chars/extra-clips.mjs, posed from the walk, the idle and the seated idle)
  'hold_walk', 'hold_walk_phone', 'hold_idle', 'hold_phone', 'hold_drink', 'hold_sit_phone', 'hold_sit_drink', 'hold_sit_read',
  // doing things with the hands (tools/chars/extra-clips.mjs, on the idle's still stance)
  'act_cook', 'act_wash', 'act_browse', 'act_use', 'act_lift', 'act_pingpong',
  // eating at a table (tools/chars/extra-clips.mjs; which one: render/char-props.js eatClip, by the dish — shared/eating.js)
  'eat_hands', 'eat_hand', 'eat_knife', 'eat_spoon',
  // with no table, and making something cold on a counter (2026-10-08)
  'eat_lap', 'eat_stand', 'eat_stand_hands', 'act_prep',
  // out in a boat (2026-10-14, the fishing game): at the wheel; the rod held, cast, reeled, a fish fought, netted, shown
  'helm', 'fish_idle', 'fish_cast', 'fish_reel', 'fish_fight', 'fish_net', 'fish_show',
  // nights out (2026-10-24, tools/chars/extra-clips.mjs --set venue: <kind>.venue.bin): a bartender shaking a cocktail and
  // pouring it, a DJ at the decks
  'act_shake', 'act_dj', 'act_bass', 'act_sing', 'act_bar_idle',
  // the arcade (2026-10-24): each machine its own (shared/arcade-motion.js moves the machine with them)
  'act_pool', 'act_hockey', 'act_foos', 'act_whack', 'act_punch', 'act_claw', 'act_pinball', 'act_drive',
  // the catch held up as anglers do (2026-11-13): a small one by the line, a middling one by its gills, a heavy one in both arms
  'fish_hold_line', 'fish_hold_gill', 'fish_hold_two',
  // in a car (2026-11-16, tools/chars/extra-clips.mjs --set venue): a passenger, the legs into the footwell and the hands on
  // the thighs; the driver, both hands on the wheel, its frames the wheel turned full left to full right (shared/car-seat.js)
  'car_ride', 'car_drive', ...SPEECH, ...Object.keys(GAITS), ...LEAPS];
export const T = Object.freeze(Object.fromEntries(TRIPO_CLIPS.map((n, i) => [n, i])));
export const TRIPO_DUR = {
  ...Object.fromEntries(Object.entries(GAITS).map(([n, g]) => [n, g.dur])),
  ...Object.fromEntries(SPEECH.map(n => [n, SPEECH_SECONDS])),
  leapL: 1.2, leapR: 1.2,
  idle: 12, walk: 2.3333, run: 1.25, sit: 7.1667, lie: 4, jump: 2.2083, cheer: 12, clap: 12, bow: 6, agree: 4, greet_02: 5.5833,
  wave_goodbye_01: 6.5833, make_a_call_01: 12, play_mobile_game: 12, look_around: 12, wait: 6, fold_arms: 12, laugh_01: 5.5833,
  warm_up: 12, scratch: 12, sit_work: 6.6667, sit_idle: 6.6667, sit_talk: 6.6667, call_stand: 6.6667, wave_stand: 4.75, wave_sit: 4.75, wait_02: 6.6667, clap_02: 2.5, jump_02: 2.5, idle_male: 6.6667, greet_male: 5.0833, stand_work: 6.6667, play_arcade: 6.6667, dance_01: 12, dance_02: 12, dance_03: 12, dance_04: 12, dance_05: 12, dance_06: 12,
  swim_idle: 2.4, swim: 1.5, swim_under: 1.9,
  hold_walk: 2.3333, hold_walk_phone: 2.3333, hold_idle: 12, hold_phone: 12, hold_drink: 12, hold_sit_phone: 6.6667, hold_sit_drink: 6.6667, hold_sit_read: 6.6667,
  act_cook: 2.4, act_wash: 2, act_browse: 6, act_use: 2, act_lift: 3, act_pingpong: 1.2,
  eat_hands: 6, eat_hand: 6, eat_knife: 8, eat_spoon: 7, eat_lap: 6, eat_stand: 6, eat_stand_hands: 6, act_prep: 2,
  helm: 3, fish_idle: 4, fish_cast: 1.3, fish_reel: 0.9, fish_fight: 1.8, fish_net: 1.6, fish_show: 3, fish_hold_line: 3.2, fish_hold_gill: 3.2, fish_hold_two: 4,
  act_shake: 4, act_dj: 3.87, act_bass: 3.2, act_sing: 4, act_bar_idle: 6,
  act_pool: 5.3, act_hockey: 2, act_foos: 2.4, act_whack: 3, act_punch: 2.6, act_claw: 6, act_pinball: 2.4, act_drive: 3,
  car_ride: 8, car_drive: 1,
};
/** A clip a character may lack (its added frames missing): played as this one instead. */
export const TRIPO_FALLBACK = {
  jog: 'run', stride: 'run', sprint: 'run', leapL: 'run', leapR: 'run',
  ...Object.fromEntries(STANDING_SPEECH.map(n => [n, 'wait_02'])),
  ...Object.fromEntries(SEATED_SPEECH.map(n => [n, 'sit_idle'])),
  swim_idle: 'idle', swim: 'walk', swim_under: 'walk', hold_walk: 'walk', hold_walk_phone: 'walk', hold_idle: 'idle', hold_phone: 'play_mobile_game',
  hold_drink: 'wait_02', hold_sit_phone: 'sit', hold_sit_drink: 'sit_idle', hold_sit_read: 'sit_idle',
  act_cook: 'look_around', act_wash: 'look_around', act_browse: 'look_around', act_use: 'look_around', act_lift: 'warm_up', act_pingpong: 'warm_up',
  eat_hands: 'sit', eat_hand: 'sit', eat_knife: 'sit', eat_spoon: 'sit', eat_lap: 'sit', eat_stand: 'idle', eat_stand_hands: 'idle', act_prep: 'look_around',
  helm: 'idle', fish_idle: 'idle', fish_cast: 'idle', fish_reel: 'idle', fish_fight: 'idle', fish_net: 'idle', fish_show: 'idle', fish_hold_line: 'fish_show', fish_hold_gill: 'fish_show', fish_hold_two: 'fish_show',
  act_shake: 'hold_idle', act_dj: 'play_arcade', act_bass: 'play_arcade', act_sing: 'fold_arms', act_bar_idle: 'idle',
  act_pool: 'play_arcade', act_hockey: 'play_arcade', act_foos: 'play_arcade', act_whack: 'play_arcade', act_punch: 'play_arcade', act_claw: 'play_arcade', act_pinball: 'play_arcade', act_drive: 'sit',
  car_ride: 'sit_idle', car_drive: 'act_drive',
};
/**
 * Clips that put the hands against the body's own marks — a cup or a fork at the lips, a burger held between both hands
 * (tools/chars/extra-clips.mjs measures them on each character): the arm calibration (assets/chars/rig.json, which moves
 * the arms out from the body for the bake's own clips) is left off while they play, or it would push the cup off the
 * lips and the hands off the burger (2026-10-07).
 */
export const TRIPO_EXACT = new Set([...Object.keys(GAITS), ...LEAPS, ...SPEECH, 'hold_phone', 'hold_walk_phone', 'hold_sit_phone', 'hold_sit_read', 'hold_drink', 'hold_sit_drink', 'eat_hands', 'eat_hand', 'eat_knife', 'eat_spoon', 'eat_lap', 'eat_stand', 'eat_stand_hands',
  'act_cook', 'act_prep',   // (and the spoon in the pan on the hob, the knife on the board)
  'fish_idle', 'fish_cast', 'fish_reel', 'fish_fight', 'fish_net', 'fish_show', 'fish_hold_line', 'fish_hold_gill', 'fish_hold_two',   // (both hands on the one rod, the net's handle, the fish)
  'car_ride', 'car_drive']);   // (the hands on the thighs, on the car's wheel)
export const TRIPO_STRIDE = {
  ...Object.fromEntries(Object.entries(GAITS).map(([n, g]) => [n, g.stride])),
  walk: 2.708, run: 5.25, swim: 1.95, swim_under: 1.6, hold_walk: 2.708, hold_walk_phone: 2.708 };
/** MVW clip name -> Tripo clip name. */
export const OLD_TO_TRIPO = {
  idle: 'idle', walk: 'walk', run: 'stride', jog: 'jog', sprint: 'sprint', sit: 'sit', sit_type: 'sit_work', sit_talk: 'seated_open', sit_eat: 'sit', sit_relax: 'sit_idle',
  sit_high: 'sit', sit_play: 'sit_work', sit_phone: 'hold_sit_phone', lie: 'lie', talk: 'speak_open', drink: 'hold_drink', use: 'act_use',
  cook: 'act_cook', wash: 'act_wash', browse: 'act_browse', phone: 'call_stand', wave: 'wave_stand',
  dance: 'dance_01', cheer: 'cheer', yoga: 'warm_up', lift: 'act_lift', pingpong: 'act_pingpong', play: 'play_arcade',
  present: 'speak_open', wait: 'wait_02', staff: 'fold_arms', jump: 'jump_02', leapL: 'leapL', leapR: 'leapR', clap: 'clap_02', walk_hold: 'hold_walk', idle_hold: 'hold_idle',
  sit_read: 'hold_sit_read', stand_work: 'stand_work', swim_idle: 'swim_idle', swim: 'swim', swim_under: 'swim_under',
  walk_phone: 'hold_walk_phone', phone_look: 'hold_phone', sit_drink: 'hold_sit_drink',
  eat_hands: 'eat_hands', eat_hand: 'eat_hand', eat_knife: 'eat_knife', eat_spoon: 'eat_spoon',
  eat_lap: 'eat_lap', eat_stand: 'eat_stand', eat_stand_hands: 'eat_stand_hands', prep: 'act_prep',
  helm: 'helm', fish_idle: 'fish_idle', fish_cast: 'fish_cast', fish_reel: 'fish_reel', fish_fight: 'fish_fight', fish_net: 'fish_net', fish_show: 'fish_show',
  fish_hold_line: 'fish_hold_line', fish_hold_gill: 'fish_hold_gill', fish_hold_two: 'fish_hold_two',
  bartend: 'act_shake', dj: 'act_dj', piano: 'sit_work', bass: 'act_bass', sing: 'act_sing', bar_idle: 'act_bar_idle',
  pool: 'act_pool', hockey: 'act_hockey', foos: 'act_foos', whack: 'act_whack', punch: 'act_punch', claw: 'act_claw', pinball: 'act_pinball', drive: 'act_drive',
  // Network clip names share baked fallback tracks. Live poses use no extra shader slots.
  swim_float: 'swim_idle', swim_sprint: 'swim', swim_dive: 'swim_under', swim_rise: 'swim_under',
  swim_kick: 'swim_under', swim_hover: 'swim_under', swim_glide: 'swim_under',
  car_ride: 'car_ride', car_drive: 'car_drive',   // (the pianist plays as a typist types: the keys at a desk's height)
};
/** Fill MVW's CLIP_DUR / CLIP_STRIDE tables from the Tripo timings (called by anim.js at import and after load). */
export function applyTripoTiming(names, dur, stride, tDur = TRIPO_DUR, tStride = TRIPO_STRIDE) {
  names.forEach((n, i) => {
    const t = OLD_TO_TRIPO[n] || 'idle';
    dur[i] = tDur[t] || 6;
    stride[i] = tStride[t] || 0;
  });
}

// Some replies arrive as bubbles only. Animate a speaker at rest without
// taking over a walk, a meal, a prop, a forced pose or a pending reply.
export function bubbleClip(id, line, now) {
  if (!line || !(line.until > now) || !line.text || line.text === '…' || line.text === '...') return id;
  if (id === A.idle || id === A.wait || id === A.staff) return A.talk;
  if (id === A.sit || id === A.sit_relax) return A.sit_talk;
  return id;
}

// One small record per speaker slot, not one per frame. Change a variation
// only at a new line or a loop seam. Keep the departing one for crossfades.
export function speechTrack(states, app, a, phase) {
  const group = a === T.speak_open ? STANDING_SPEECH : a === T.seated_open ? SEATED_SPEECH : null;
  let state = states.get(app);
  if (!group) { if (state) state.active = false; return a; }
  const u = phase - Math.floor(phase);
  if (!state) {
    state = { n: (Math.imul(app + 1, 2654435761) >>> 10) % group.length };
    states.set(app, state);
  } else if (!state.active || state.base !== a || u < state.u - .12) {
    state.n = (state.n + 1) % group.length;
  }
  state.active = true;
  state.u = u;
  state.base = a;
  state.track = T[group[state.n]];
  return state.track;
}
