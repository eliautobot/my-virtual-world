// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The world clock's two modes. Only an administrator chooses one (Settings → World clock, capability world.clock):
// - 'world': the world's own time, as before. A day lasts 90 real minutes at 1×, and the pause, speed and skip
//   buttons work.
// - 'real': the world keeps a real place's time, one world second for every real second. The place is a time zone,
//   detected from the administrator's device or picked from the list. The administrator may also set the time by hand,
//   which is kept as an offset from that zone's time. The weekday follows the zone too; the world's day count carries
//   on (it never goes back more than BACK_LIMIT_S, it goes forward to the zone's weekday instead).
// Pure code for the server (server/sim/sim.js keeps the clock on it) and the browser (the settings tab shows it).
import { mod } from './constants.js';

export const CLOCK_MODES = Object.freeze(['world', 'real']);
export const MAX_OFFSET_MIN = 12 * 60;   // a time set by hand: at most 12 hours from the zone's own
export const BACK_LIMIT_S = 12 * 3600;   // setting the clock to real time moves it back at most this far, else forward
export const REPLAN_S = 300;             // a correction bigger than this re-plans everyone's day (smaller ones are quiet)
const DAY = 86400, WEEK = 7 * DAY;
const WD = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };   // (shared/constants.js WEEKDAYS: 0 = Monday)
const fmts = new Map();

/** A time zone the runtime knows (IANA, e.g. 'America/New_York'), in its canonical spelling, or ''. */
export function cleanZone(tz) {
  const s = typeof tz === 'string' ? tz.trim() : '';
  if (!s || s.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(s)) return '';
  try { return new Intl.DateTimeFormat('en-US', { timeZone: s }).resolvedOptions().timeZone || ''; } catch { return ''; }
}
/** The zone of the computer this runs on (a server in a container often says UTC), else 'UTC'. */
export function hostZone() {
  try { return cleanZone(Intl.DateTimeFormat().resolvedOptions().timeZone) || 'UTC'; } catch { return 'UTC'; }
}
/** An offset set by hand, in whole minutes, within ±12 hours. */
export function cleanOffset(v) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(-MAX_OFFSET_MIN, Math.min(MAX_OFFSET_MIN, n)) : 0;
}
/** A clean real-time setting { tz, auto, offset }: auto = the zone came from the administrator's device. */
export function cleanReal(r, fallbackTz = '') {
  const o = r && typeof r === 'object' ? r : {};
  return { tz: cleanZone(o.tz) || cleanZone(fallbackTz) || hostZone(), auto: o.auto !== false, offset: cleanOffset(o.offset) };
}

function fmt(tz) {
  let f = fmts.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    if (fmts.size > 64) fmts.clear();
    fmts.set(tz, f);
  }
  return f;
}
/** The zone's weekday (0 = Monday) and the seconds into its day at the moment ms (epoch milliseconds). */
export function zoneNow(tz, ms) {
  const p = {};
  for (const x of fmt(tz).formatToParts(new Date(ms))) p[x.type] = x.value;
  return { wd: WD[p.weekday] ?? 0, secs: (Number(p.hour) % 24) * 3600 + Number(p.minute) * 60 + Number(p.second) + mod(ms, 1000) / 1000 };
}
/** The zone's clock at moment ms with the offset set by hand: { wd, secs } (the offset may move it to another day). */
export function realNowIn(real, ms) { return zoneNow(real.tz, ms + cleanOffset(real.offset) * 60000); }

/**
 * The world seconds the clock should read at moment ms: the zone's weekday and time of day (plus the offset), in the
 * world week nearest the clock's reading now (cur), but never more than BACK_LIMIT_S behind it: further back, a week on.
 */
export function realReading(cur, real, ms) {
  const z = realNowIn(real, ms);
  let day = Math.floor(cur / DAY) - 7;
  while (mod(day, 7) !== z.wd) day++;
  let t = day * DAY + z.secs;
  while (t < cur - BACK_LIMIT_S) t += WEEK;
  return t;
}

/** The offset in minutes (within ±12 h) that makes the zone's clock read "HH:MM" now, or null for a bad time. */
export function offsetFor(tz, hhmm, ms) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm ?? '').trim());
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  const want = +m[1] * 60 + +m[2], now = Math.floor(zoneNow(tz, ms).secs / 60);
  let d = mod(want - now, 1440);
  if (d > MAX_OFFSET_MIN) d -= 1440;
  return d;
}
/** "+1 h 30 min" for an offset set by hand ('' for none). */
export function offsetLabel(min) {
  const n = cleanOffset(min);
  if (!n) return '';
  const a = Math.abs(n), h = Math.floor(a / 60), m = a % 60;
  return `${n > 0 ? '+' : '−'}${h ? `${h} h` : ''}${h && m ? ' ' : ''}${m ? `${m} min` : ''}`;
}
