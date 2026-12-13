// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Settings → World clock (administrators: world.clock). The clock's two modes (shared/real-clock.js):
// - In-world time: the world's own clock, a day in 90 real minutes at 1×, with pause, speed and Skip to… on the top bar.
// - Real time: an hour in the world is an hour for you. The time zone is detected from this device or picked from the
//   list, and the time may be set by hand (kept as an offset from the zone's). The weekday follows the zone's.
// The server keeps it (POST /api/clock { mode, tz, auto, offset | time }); this tab only shows and asks.
import { auth } from '../core/auth.js';
import { post } from '../core/net.js';
import { esc } from '../core/util.js';
import { formatClock, WEEKDAYS, worldSeconds, mod } from '/shared/constants.js';
import { cleanZone, realReading, realNowIn, offsetLabel, MAX_OFFSET_MIN } from '/shared/real-clock.js';

/** This device's time zone (the browser's), or ''. */
export function deviceZone() {
  try { return cleanZone(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch { return ''; }
}
/** Every zone the browser knows (a short list where it can't say). */
function zoneList() {
  try { const z = Intl.supportedValuesOf('timeZone'); if (z && z.length) return z; } catch { /* older browsers */ }
  return ['UTC', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu',
    'America/Sao_Paulo', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Africa/Lagos', 'Africa/Johannesburg', 'Asia/Dubai', 'Asia/Kolkata',
    'Asia/Singapore', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland'];
}
const dayLine = ws => `${WEEKDAYS[mod(Math.floor(ws / 86400), 7)]} ${formatClock(mod(ws, 86400) / 3600)} · day ${Math.floor(ws / 86400) + 1}`;
const hhmm = secs => `${String(Math.floor(secs / 3600) % 24).padStart(2, '0')}:${String(Math.floor(secs / 60) % 60).padStart(2, '0')}`;

export function clockTab(d, body, { app, say = () => {} } = {}) {
  const net = app && app.net;
  const c = (net && net.clock) || { mode: 'world', real: null };
  const real = c.real || {}, dev = deviceZone();
  const st = {
    mode: c.mode === 'real' ? 'real' : 'world',
    auto: real.tz ? real.auto !== false : true,
    tz: (real.tz && real.auto === false ? real.tz : '') || dev || 'UTC',
    hand: !!real.offset,
    offset: real.offset || 0,
  };
  const zones = zoneList();
  const zoneNow = () => (st.auto ? dev || st.tz : st.tz);
  body.innerHTML = `
    <label>Time<span class="row"><select class="input ck-mode">
      <option value="world"${st.mode === 'world' ? ' selected' : ''}>In-world time</option>
      <option value="real"${st.mode === 'real' ? ' selected' : ''}>Real time</option></select></span></label>
    <p class="hint ck-about"></p>
    <div class="ck-real">
      <label>Time zone<span class="row"><select class="input ck-zone">
        <option value=""${st.auto ? ' selected' : ''}>Detect from this device${dev ? ` (${esc(dev)})` : ''}</option>
        ${zones.map(z => `<option value="${esc(z)}"${!st.auto && st.tz === z ? ' selected' : ''}>${esc(z.replace(/_/g, ' '))}</option>`).join('')}</select></span></label>
      <label>Clock<span class="row"><select class="input ck-hand">
        <option value="zone"${st.hand ? '' : ' selected'}>The zone's own time</option>
        <option value="hand"${st.hand ? ' selected' : ''}>Set the time by hand</option></select>
        <input type="time" class="input ck-time" step="60" aria-label="The world's time"></span></label>
      <p class="hint ck-hand-hint">A time set by hand stays that far from the zone's own time (at most 12 hours) and runs at real speed.</p>
    </div>
    <p class="hint ck-now" aria-live="polite"></p>
    <div class="dpad"><button type="button" class="btn primary ck-save">Save</button></div>
    <p class="hint">Only administrators can change this. Switching re-plans everyone's day. Going to real time moves the
      world's clock to the zone's weekday and time: forward, or back by at most 12 hours. The world's day count keeps going.</p>`;
  const q = s => body.querySelector(s);
  const time = q('.ck-time');
  // the time box starts at what the clock would read now (the zone's time plus the offset there is)
  const seedTime = () => { const tz = zoneNow(); try { time.value = hhmm(realNowIn({ tz, offset: st.hand ? st.offset : 0 }, Date.now()).secs); } catch { time.value = ''; } };
  /** The offset the form asks for: the time box against the zone's own time now (minutes, within ±12 h). */
  const offsetAsked = () => {
    if (!st.hand) return 0;
    const m = /^(\d{1,2}):(\d{2})/.exec(time.value || '');
    if (!m) return st.offset;
    const want = +m[1] * 60 + +m[2], now = Math.floor(realNowIn({ tz: zoneNow(), offset: 0 }, Date.now()).secs / 60);
    let dm = mod(want - now, 1440); if (dm > MAX_OFFSET_MIN) dm -= 1440;
    return dm;
  };
  const paint = () => {
    const isReal = st.mode === 'real';
    q('.ck-real').hidden = !isReal;
    time.hidden = !st.hand; q('.ck-hand-hint').hidden = !st.hand;
    q('.ck-about').textContent = isReal
      ? 'An hour in the world is an hour for you, and its weekday follows the zone. Pause, speed and Skip to… are off.'
      : 'The world\'s own clock: a day lasts 90 real minutes at 1×. Pause, speed (1× to 60×) and Skip to… are on the top bar.';
    const cur = net && net.clock ? worldSeconds(net.clock, net.simNow()) : null;
    let line = cur === null ? '' : `The world now: ${dayLine(cur)}${net.clock.mode === 'real' ? ` (real time${net.clock.real?.tz ? `, ${net.clock.real.tz}` : ''}${net.clock.real?.offset ? ` ${offsetLabel(net.clock.real.offset)}` : ''})` : ''}.`;
    if (isReal && cur !== null) {
      try {
        const off = offsetAsked(), next = realReading(cur, { tz: zoneNow(), offset: off }, Date.now());
        line += ` After saving: ${dayLine(next)} in ${zoneNow()}${off ? ` ${offsetLabel(off)}` : ''}.`;
      } catch { /* a zone this browser can't show */ }
    }
    q('.ck-now').textContent = line;
  };
  q('.ck-mode').onchange = e => { st.mode = e.target.value; paint(); };
  q('.ck-zone').onchange = e => { st.auto = !e.target.value; if (e.target.value) st.tz = e.target.value; if (st.hand) seedTime(); paint(); };
  q('.ck-hand').onchange = e => { st.hand = e.target.value === 'hand'; if (st.hand) seedTime(); paint(); };
  time.oninput = paint;
  q('.ck-save').onclick = async () => {
    if (!auth.can('world.clock')) return say('Only admins can change the world clock');
    const b = q('.ck-save'); b.disabled = true;
    try {
      const msg = st.mode === 'real'
        ? { mode: 'real', tz: zoneNow(), auto: st.auto, offset: offsetAsked() }
        : { mode: 'world' };
      const r = await post('/api/clock', msg);
      // (a server from before this setting answers without a mode: it hasn't been restarted since the update)
      if (!r || (r.mode || 'world') !== msg.mode) throw new Error('This server doesn\u2019t have the world clock setting yet: restart it after the update, then try again');
      if (r && net) net.setClock(r);
      if (r && r.real) st.offset = r.real.offset || 0;
      say(st.mode === 'real' ? `World clock: real time (${zoneNow()}) — everyone re-plans their day` : 'World clock: In-world time — everyone re-plans their day');
      const err = d && d.q && d.q('.err'); if (err) err.classList.add('hidden');
    } catch (e) {
      const err = d && d.q && d.q('.err');
      if (err) { err.textContent = e.message; err.classList.remove('hidden'); } else say(e.message);
    } finally { b.disabled = false; paint(); }
  };
  seedTime(); paint();
  // the "now" line keeps time while the tab is open
  const iv = setInterval(() => { if (!body.isConnected || !body.contains(q('.ck-now'))) clearInterval(iv); else paint(); }, 15000);
}
