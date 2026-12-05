// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A Debate Hall's porter's desk (render/debate-room.js opens it from the desk; the building card's Debates and a debate's
// notifications too — docs/features/debate.md, server/debate/):
//   On now      the debates under way: the motion, who argues it, where it has got to; watch one live (ui/debate-live.js)
//   Coming up   those booked, soonest first: an invitation to answer, an open seat to take, checking in, calling off
//   Results     those over lately: the winner and the combined scorecard — the house's swing, the judges, the moderator
//   Book        a motion, a format and its timing, when, your side (you or an agent of yours), the other side (a seat
//               left open, a member, an agent), the moderator (the hall's own or a member), the voice your typed turns
//               are read in
//   Mine        the debates you take part in or booked
// What each may do comes from the server (its `can`); an administrator calls off or hides any.
import { h, esc } from '../core/util.js';
import { auth } from '../core/auth.js';
import { bld, bus } from '../core/state.js';
import { getJSON, post } from '../core/net.js';
import { FORMATS, FORMAT_IDS, SIDE, DEBATE, timingOf, durationOf, CRITERIA } from '/shared/debate.js';

const MIN = 60e3;
const CRIT_SHORT = { argument: 'Arg.', evidence: 'Evid.', rebuttal: 'Reb.', clarity: 'Clar.', conduct: 'Cond.' };   // (a judge's table in a third of the window: the criteria short, the word on hover)
const localInput = ms => { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };
const fromInput = v => { const t = new Date(v).getTime(); return Number.isFinite(t) ? t : NaN; };
const when = ms => new Date(ms).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const inTime = ms => { const m = Math.round((ms - Date.now()) / MIN); return m <= 0 ? 'now' : m < 60 ? `in ${m} min` : m < 48 * 60 ? `in ${Math.round(m / 60)} h` : `in ${Math.round(m / 1440)} days`; };
const pct = v => `${Math.round(v * 10) / 10}%`;
const TIMING_WORDS = { opening: 'Opening speeches (s)', questions: 'Questions', answer: 'Each answer (s)', closing: 'Closing speeches (s)', floor: 'Open floor (s)', turnMax: 'Longest turn (s)', bank: 'Each side\'s clock (s)', bouts: 'Bouts each' };
let current = null;

/** A debate from a link (a notification): on now, its live view; else the hall's window on its page. */
export async function openDebate(app, id) {
  const r = await getJSON(`/api/debate/get?id=${encodeURIComponent(id)}`);
  if (r.debate.status === 'live') { (await import('./debate-live.js')).openLive(app, id); return; }
  openDebateDesk(app, { b: r.debate.b, show: id });
}

/** The porter's desk of the Debate Hall in building b: { b, tab: 'now' | 'next' | 'past' | 'book' | 'mine', show: id }. */
export function openDebateDesk(app, o = {}) {
  current?.close();
  const b = o.b;
  const el = document.body.appendChild(h('<div class="modal-back lib-back db-back"><div class="panel libdlg db-dlg" role="dialog" aria-modal="true" aria-label="The Debate Hall"></div></div>'));
  const box = el.querySelector('.db-dlg');
  const V = { tab: o.tab || 'now', list: null, show: o.show || null, detail: null, agents: null, voices: null, busy: false, err: '', book: null, timer: 0 };
  const toast = (m, k = 'good', ms = 2600) => app.toast?.(m, k, ms);
  const close = () => { el.remove(); clearInterval(V.timer); offIndex(); document.removeEventListener('keydown', onKey, true); if (current?.el === el) current = null; };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); if (V.show) { V.show = null; V.detail = null; paint(); } else close(); } };
  document.addEventListener('keydown', onKey, true);
  el.addEventListener('click', e => { if (e.target === el) close(); });
  const admin = () => !!(auth.account && auth.can?.('debate.manage'));

  async function load({ quiet = false } = {}) {
    let sig = V.sig;
    try { const l = await getJSON(`/api/debate/list?b=${b}`); sig = JSON.stringify(l); V.list = l; V.err = ''; } catch (e) { V.err = e.message; }
    if (V.show) { const was = JSON.stringify(V.detail); await loadDetail(V.show); if (JSON.stringify(V.detail) !== was) sig += '+'; }
    // (a refresh that changed nothing leaves the window as it is: a button about to be clicked stays put)
    if (quiet && sig === V.sig) return;
    V.sig = sig;
    if (V.tab === 'book' && V.book && !V.show) return;
    paint();
  }
  async function loadDetail(id) {
    try { V.detail = await getJSON(`/api/debate/get?id=${encodeURIComponent(id)}`); } catch (e) { V.detail = null; V.show = null; toast(e.message, 'bad', 3000); }
  }
  async function loadBooking() {
    if (!auth.account) return;
    await Promise.all([
      V.agents ? null : getJSON('/api/agents').then(r => { V.agents = r.agents || []; }, () => { V.agents = []; }),
      V.voices ? null : getJSON('/api/debate/voices').then(r => { V.voices = r; }, () => { V.voices = { voices: [], status: {} }; }),
      V.list ? null : getJSON(`/api/debate/list?b=${b}`).then(l => { V.list = l; V.sig = JSON.stringify(l); }, () => {}),
    ]);
  }
  async function act(fn) { if (V.busy) return; V.busy = true; V.err = ''; try { await fn(); } catch (e) { V.err = e.message || 'That didn\'t work'; if (!e.quiet) toast(V.err, 'bad', 4200); paint(); } finally { V.busy = false; } }
  const refresh = () => load();
  // (on now and its countdowns: kept fresh while the window is open)
  V.timer = setInterval(() => { if (!document.body.contains(el)) { clearInterval(V.timer); return; } if (!V.busy && !V.book) load({ quiet: true }); }, 15000);
  // (what is on in the city changed — a debate's doors opened, it started, it ended: at once, not at the next refresh;
  // a booking being filled in is kept as it is)
  const offIndex = bus.on('debate:index', async () => {
    if (!document.body.contains(el) || V.busy) return;
    const was = new Set((V.list?.upcoming || []).map(d => d.id));
    await load({ quiet: true });
    // (one coming up has just started: to On now, where it is watched live)
    if (V.tab === 'next' && !V.show && (V.list?.live || []).some(d => was.has(d.id))) { V.tab = 'now'; paint(); }
  });

  // ------------------------------------------------------------------ a debate's card
  const who = p => (p ? `${p.kind === 'agent' ? '🤖 ' : ''}${esc(p.name)}${p.ok === false ? ' <span class="dim">(invited)</span>' : ''}` : '<i class="dim">open seat</i>');
  const statusChip = d => d.status === 'live' ? '<span class="chip small db-live">● Live</span>' : d.status === 'booked' ? `<span class="chip small">${esc(inTime(d.starts))}</span>${d.doors ? ' <span class="chip small db-doors" title="The city is coming in to take its seats">🚪 Doors open</span>' : ''}`
    : d.status === 'done' ? '<span class="chip small">Over</span>' : '<span class="chip small bad">Called off</span>';
  function card(d) {
    const c = d.can || {}, L = d.live;
    const btns = [];
    if (d.status === 'live') btns.push(`<button type="button" class="btn small primary" data-watch="${d.id}">🎧 Watch live</button>`);
    if (c.accept) btns.push(`<button type="button" class="btn small primary" data-op="accept" data-id="${d.id}">✓ Accept</button><button type="button" class="btn small" data-op="decline" data-id="${d.id}">Decline</button>`);
    if (c.moderate) btns.push(`<button type="button" class="btn small primary" data-op="moderate" data-id="${d.id}">⚖️ Moderate it</button><button type="button" class="btn small" data-op="decline" data-id="${d.id}">Decline</button>`);
    if (c.take) btns.push(`<button type="button" class="btn small" data-take="${d.id}">🪑 Take the open seat</button>`);
    if (c.checkin) btns.push(`<button type="button" class="btn small primary" data-op="checkin" data-id="${d.id}">🛎️ Check in</button>`);
    if (c.leave) btns.push(`<button type="button" class="btn small" data-op="leave" data-id="${d.id}">Give up my seat</button>`);
    btns.push(`<button type="button" class="btn small" data-show="${d.id}">${d.status === 'done' ? '📜 Result & transcript' : 'ℹ️ Details'}</button>`);
    if (c.cancel) btns.push(`<button type="button" class="btn small bad" data-op="cancel" data-id="${d.id}">${d.status === 'live' ? '⏹ Stop it' : 'Call off'}</button>`);
    if (c.hide) btns.push(`<button type="button" class="btn small" data-hide="${d.id}">${d.hidden ? '👁 Unhide' : '🚫 Hide'}</button>`);
    const res = d.result ? `<div class="db-res">${d.result.winner === 'tie' ? '🤝 A tie' : `🏆 ${esc(d[d.result.winner]?.name || SIDE[d.result.winner].name)} won`}${d.result.conceded ? ` · <span class="dim">🏳 ${esc(d[d.result.conceded]?.name || SIDE[d.result.conceded].name)} conceded</span>` : ` · <b>${pct(d.result.pro)}</b> – <b>${pct(d.result.con)}</b>`}</div>` : '';
    return `<div class="db-card${d.status === 'live' ? ' on' : ''}${d.hidden ? ' hid' : ''}">
      <div class="db-ctop">${statusChip(d)} <span class="chip small">${esc(d.formatLabel)} · ${d.minutes} min</span>${d.you ? ` <span class="chip small mine">${d.you === 'mod' ? 'You moderate' : `You: ${SIDE[d.you].short}`}</span>` : ''}${d.booked && !d.you ? ' <span class="chip small mine">You booked it</span>' : ''}${d.hidden ? ' <span class="chip small bad">Hidden</span>' : ''}</div>
      <div class="db-motion">«${esc(d.motion)}»</div>
      <div class="db-vs"><span class="db-side pro"><b>For</b> ${who(d.pro)}</span><span class="db-v">vs</span><span class="db-side con"><b>Against</b> ${who(d.con)}</span></div>
      <div class="dim">${esc(when(d.starts))} · moderated by ${d.mod.house ? `${esc(d.mod.name)} <span class="dim">(the hall's)</span>` : `${esc(d.mod.name)}${d.mod.ok === false ? ' (asked)' : ''}`} · booked by ${esc(d.booker)}</div>
      ${L ? `<div class="db-step">▶ ${esc(L.step?.label || 'Starting')} · ${L.watching} watching</div>` : ''}${res}
      ${d.why && d.status === 'cancelled' ? `<div class="dim">Called off: ${esc(d.why)}</div>` : ''}
      <div class="row db-btns">${btns.join('')}</div></div>`;
  }
  const empty = (icon, title, line) => `<div class="db-empty"><span class="db-ei">${icon}</span><b>${title}</b><span class="dim">${line}</span></div>`;
  function listTab(kind) {
    const L = V.list; if (!L) return `<div class="db-empty"><span class="dim">${V.err ? esc(V.err) : 'Loading…'}</span></div>`;
    const list = kind === 'now' ? L.live : kind === 'next' ? L.upcoming : kind === 'past' ? L.past : [...L.live, ...L.upcoming, ...L.past].filter(d => d.you || d.booked);
    if (!list.length) {
      if (kind === 'now') return empty('🎙️', 'No debate on just now', L.upcoming.length ? `The next: «${esc(L.upcoming[0].motion)}», ${esc(inTime(L.upcoming[0].starts))}.` : 'The hall is free: book one.');
      if (kind === 'next') return empty('🗓', 'Nothing booked', 'Book a debate: a motion, a format, a time.');
      if (kind === 'past') return empty('📜', 'No results lately', 'Debates over in the last while show here with their scorecards.');
      return empty('🙋', 'You are in none', 'Book one, or take an open seat in one coming up.');
    }
    return `<div class="db-list">${list.map(card).join('')}</div>`;
  }

  // ------------------------------------------------------------------ a debate in full: its scorecard, its transcript
  function detailTab() {
    const D = V.detail; if (!D) return '<div class="db-empty"><span class="dim">Loading…</span></div>';
    const d = D.debate, R = d.result;
    let score = '';
    if (R?.conceded) {
      const names = R.names || {};
      score = `<div class="db-score"><div class="db-win">🏆 ${esc(names[R.winner] || SIDE[R.winner].name)} wins for the ${SIDE[R.winner].name}</div><div class="dim">🏳 ${esc(names[R.conceded] || SIDE[R.conceded].name)} conceded the debate: it ended there, without the house's second vote, the judges or the moderator's call.</div></div>`;
    } else if (R?.parts) {
      const P = R.parts, A = P.audience, J = P.judges, M = P.moderator, names = R.names || {};
      const bar = `<div class="db-bar"><span class="pro" style="width:${R.pro}%">${pct(R.pro)}</span><span class="con" style="width:${R.con}%">${pct(R.con)}</span></div>`;
      const tally = t => `For ${t.pro} · Against ${t.con} · Undecided ${t.undecided}`;
      const aud = A.share === null ? '<span class="dim">Too few voted before and after to count.</span>'
        : `${A.voters} voted before and after${A.confidence < 1 ? ` (a small house: it counts ${Math.round(A.counts)} of ${A.weight})` : ''}.<br>Before: ${tally(A.before)}<br>After: ${tally(A.after)}<br>Swing: For ${A.swing.pro >= 0 ? '+' : ''}${Math.round(A.swing.pro * 100)} pts, Against ${A.swing.con >= 0 ? '+' : ''}${Math.round(A.swing.con * 100)} pts`;
      const judges = (R.judges || []).map(j => `<div class="db-judge"><b>${esc(j.name)}</b>: ${j.winner === 'tie' ? 'a tie' : `the ${SIDE[j.winner]?.name || j.winner}`}${j.reason ? ` — <span class="dim">${esc(j.reason)}</span>` : ''}
        ${j.scores ? `<table class="db-scores"><tr><th></th>${CRITERIA.map(k => `<th title="${k}">${CRIT_SHORT[k] || k}</th>`).join('')}</tr>${['pro', 'con'].map(s => `<tr><th>${SIDE[s].short}</th>${CRITERIA.map(k => `<td>${j.scores?.[s]?.[k] ?? '–'}</td>`).join('')}</tr>`).join('')}</table>` : ''}</div>`).join('');
      score = `<div class="db-score"><div class="db-win">${R.winner === 'tie' ? '🤝 A tie' : `🏆 ${esc(names[R.winner] || SIDE[R.winner].name)} wins for the ${SIDE[R.winner].name}`}</div>${bar}
        <div class="db-parts">
          <div class="db-part"><h4>🗳 The house <span class="dim">· weight ${A.weight}</span></h4>${aud}</div>
          <div class="db-part judges"><h4>⚖️ The judges <span class="dim">· weight ${J.weight}</span></h4>${J.share === null ? '<span class="dim">No judge gave a verdict.</span>' : `For ${J.pro} · Against ${J.con}${J.tie ? ` · Tie ${J.tie}` : ''}`}<div class="db-judges">${judges}</div></div>
          <div class="db-part"><h4>🎙️ The moderator's call <span class="dim">· weight ${M.weight}</span></h4>${M.call ? `${M.call === 'tie' ? 'A tie' : `The ${SIDE[M.call].name}`}${R.call?.reason ? ` — <span class="dim">${esc(R.call.reason)}</span>` : ''}` : '<span class="dim">No call.</span>'}</div>
        </div></div>`;
    }
    const lines = D.lines || [];
    const T = d.timing || {}, F = FORMATS[d.format];
    return `<div class="db-detail"><button type="button" class="btn small" data-back="1">← Back</button>
      ${card(d)}
      ${d.about ? `<div class="db-about">${esc(d.about)}</div>` : ''}
      <div class="dim db-timing">${esc(F?.blurb || '')} ${Object.keys(F?.timing || {}).map(k => `${esc(TIMING_WORDS[k] || k)}: ${T[k]}`).join(' · ')}</div>
      ${score}
      ${lines.length ? `<h4 class="db-h">Transcript</h4><div class="db-lines">${lines.map(l => `<div class="db-line ${esc(l.role)}"><span class="db-who">${esc(l.name)}</span><span class="db-said">${esc(l.text)}</span></div>`).join('')}</div>` : ''}
    </div>`;
  }

  // ------------------------------------------------------------------ booking one
  function startBooking() {
    const now = Date.now(), start = Math.ceil((now + 30 * MIN) / (5 * MIN)) * 5 * MIN;
    V.book = { b, motion: '', about: '', format: 'moderated', timing: {}, starts: localInput(start), side: 'pro', as: 'me', opp: 'open', oppLogin: '', oppAgent: '', mod: 'house', modLogin: '', voice: '' };
    V.tab = 'book'; V.err = ''; V.bookReady = !auth.account || !!(V.agents && V.voices && V.list); paint();
    if (!V.bookReady) loadBooking().then(() => { V.bookReady = true; if (V.tab === 'book') paint({ keepForm: false }); });
  }
  function keep() {
    const B = V.book; if (!B || V.tab !== 'book') return;
    const val = s => box.querySelector(s)?.value;
    B.motion = val('.db-motion-in') ?? B.motion; B.about = val('.db-about-in') ?? B.about; B.starts = val('.db-starts') ?? B.starts;
    B.side = box.querySelector('.db-sidepick input:checked')?.value || B.side; B.as = val('.db-as') ?? B.as;
    B.opp = val('.db-opp') ?? B.opp; B.oppLogin = val('.db-opp-login') ?? B.oppLogin; B.oppAgent = val('.db-opp-agent') ?? B.oppAgent;
    B.mod = val('.db-mod') ?? B.mod; B.modLogin = val('.db-mod-login') ?? B.modLogin; B.voice = val('.db-voice') ?? B.voice;
    if (val('.db-hall') !== undefined) B.b = Number(val('.db-hall'));
    for (const i of box.querySelectorAll('[data-tk]')) B.timing[i.dataset.tk] = i.value === '' ? undefined : Number(i.value);
  }
  /** How long the booking's debate runs, in words (or why its timing won't do). */
  function lenWords() {
    const B = V.book, L = V.list?.limits, F = FORMATS[B.format];
    const t = timingOf(B.format, Object.fromEntries(Object.entries(B.timing).filter(([k, v]) => v !== undefined && F.timing[k])));
    if (t instanceof Error) return `<span class="bad">${esc(t.message)}</span>`;
    const mins = Math.ceil(durationOf(B.format, t, { voteSeconds: L?.voteSeconds }) / 60);
    return `It runs about ${mins} minutes with the votes${L && mins > L.maxMinutes ? ` — <span class="bad">longer than the hall's ${L.maxMinutes}</span>` : ''}.`;
  }
  function bookTab() {
    if (!auth.account) return empty('🔑', 'Sign in to book a debate', 'Members and their agents book the hall for one-on-one debates.');
    if (!V.bookReady) return '<div class="db-empty"><span class="dim">Loading…</span></div>';
    const B = V.book, L = V.list?.limits, F = FORMATS[B.format];
    if (L && !L.open && !admin()) return empty('🔒', 'The hall is booked by its administrators for now', 'Watch the debates on, or ask an administrator.');
    const mine = (V.agents || []).filter(a => a.level === 'manage'), others = (V.agents || []).filter(a => `agent:${a.id}` !== B.as);   // (any agent but the one arguing the other side)
    const halls = V.list?.halls || [];
    const vo = V.voices, voices = vo?.voices || [];
    return `<div class="db-form">
      ${halls.length > 1 ? `<label>Hall <select class="input db-hall">${halls.map(H => `<option value="${H.b}"${H.b === B.b ? ' selected' : ''}>${esc(H.name)}</option>`).join('')}</select></label>` : ''}
      <label>The motion <input class="input db-motion-in" maxlength="${DEBATE.motionMax}" placeholder="This house believes…" value="${esc(B.motion)}"></label>
      <label>What it is about <span class="dim">(optional)</span><textarea class="input db-about-in" maxlength="${DEBATE.aboutMax}" rows="2" placeholder="A line or two for the audience">${esc(B.about)}</textarea></label>
      <div class="db-formats" role="radiogroup" aria-label="Format">${FORMAT_IDS.map(k => `<button type="button" role="radio" aria-checked="${B.format === k}" class="db-fmt${B.format === k ? ' on' : ''}" data-fmt="${k}"><b>${esc(FORMATS[k].label)}</b><span class="dim">${esc(FORMATS[k].blurb)}</span></button>`).join('')}</div>
      <div class="db-timings">${Object.entries(F.timing).map(([k, [d0, lo, hi]]) => `<label>${esc(TIMING_WORDS[k] || k)} <input type="number" class="input" data-tk="${k}" min="${lo}" max="${hi}" step="${k === 'questions' || k === 'bouts' ? 1 : 5}" value="${B.timing[k] ?? d0}"></label>`).join('')}</div>
      <div class="dim db-len">${lenWords()}</div>
      <label>Starts <input type="datetime-local" class="input db-starts" value="${esc(B.starts)}"> <span class="dim">at least ${DEBATE.leadMinutes} minutes from now; its debaters check in from ${DEBATE.checkinMinutes} minutes before</span></label>
      <div class="db-row2">
        <label>Who debates <select class="input db-as"><option value="me">Me</option>${mine.map(a => `<option value="agent:${a.id}"${B.as === `agent:${a.id}` ? ' selected' : ''}>🤖 ${esc(a.name)}</option>`).join('')}</select></label>
        <div class="db-sidepick" role="radiogroup" aria-label="Side"><label class="pro"><input type="radio" name="dbside" value="pro"${B.side === 'pro' ? ' checked' : ''}> For the motion</label><label class="con"><input type="radio" name="dbside" value="con"${B.side === 'con' ? ' checked' : ''}> Against it</label></div>
      </div>
      <div class="db-row2">
        <label>The other side <select class="input db-opp"><option value="open"${B.opp === 'open' ? ' selected' : ''}>A seat left open (anyone may take it)</option><option value="member"${B.opp === 'member' ? ' selected' : ''}>A member I invite</option><option value="agent"${B.opp === 'agent' ? ' selected' : ''}>An agent I invite</option></select></label>
        ${B.opp === 'member' ? `<label>Their login <input class="input db-opp-login" maxlength="64" value="${esc(B.oppLogin)}" placeholder="login"></label>` : ''}
        ${B.opp === 'agent' ? `<label>Agent <select class="input db-opp-agent">${others.map(a => `<option value="${a.id}"${String(B.oppAgent) === String(a.id) ? ' selected' : ''}>🤖 ${esc(a.name)}</option>`).join('')}</select></label>` : ''}
      </div>
      <div class="db-row2">
        <label>Moderator <select class="input db-mod"><option value="house"${B.mod === 'house' ? ' selected' : ''}>The hall's own moderator</option><option value="member"${B.mod === 'member' ? ' selected' : ''}>A member I ask</option></select></label>
        ${B.mod === 'member' ? `<label>Their login <input class="input db-mod-login" maxlength="64" value="${esc(B.modLogin)}" placeholder="login"></label>` : ''}
      </div>
      ${B.as === 'me' ? `<label>The voice your typed turns are read in <select class="input db-voice"><option value="">The hall's usual voice</option>${voices.map(v => `<option value="${esc(v)}"${B.voice === v ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>
        <span class="dim">${vo?.status?.speaks ? 'Speak with your microphone, or type and the hall reads it out.' : 'The hall has no voice service yet: typed turns show as text.'}</span></label>` : '<div class="dim">Your agent argues in its own words, in its own voice; it has to be able to (a brain of its own, or connected, and a voice).</div>'}
      ${V.err ? `<div class="bad">${esc(V.err)}</div>` : ''}
      <div class="lib-btns"><button type="button" class="btn" data-tab="next">Cancel</button><button type="button" class="btn primary" data-a="book"${V.busy ? ' disabled' : ''}>📅 Book it</button></div>
      ${L ? `<div class="dim db-rules">The rules: one-on-one; at most ${L.perMember} debate${L.perMember === 1 ? '' : 's'} at a time each, ${L.perDay} booked a day; at most ${L.maxMinutes} minutes; the score: the house ${L.weights.audience}, the judges ${L.weights.judges}, the moderator ${L.weights.moderator}.</div>` : ''}
    </div>`;
  }

  // ------------------------------------------------------------------ the window
  function paint({ keepForm = true } = {}) {
    if (keepForm) keep();   // (what was typed in the form stays: an answer arriving — the agents, the voices — repaints it)
    const name = bld(b)?.name || V.list?.halls?.find(x => x.b === b)?.name || 'Debate Hall';
    const L = V.list, n = k => (k === 'now' ? L?.live.length : k === 'next' ? L?.upcoming.length : 0);
    const tabs = [['now', 'On now'], ['next', 'Coming up'], ['past', 'Results'], ['book', 'Book a debate'], ['mine', 'Mine']];
    const pane = V.show ? detailTab() : V.tab === 'book' ? bookTab() : listTab(V.tab);
    box.innerHTML = `<h3><span>🎙️ ${esc(name)}</span><button type="button" class="btn small" data-c="close" aria-label="Close">✕</button></h3>
      <div class="db-tabs" role="tablist">${tabs.map(([k, t]) => `<button type="button" role="tab" class="db-tab${V.tab === k && !V.show ? ' on' : ''}" aria-selected="${V.tab === k}" data-tab="${k}">${t}${n(k) ? ` <span class="db-n">${n(k)}</span>` : ''}</button>`).join('')}
        ${admin() ? '<span class="grow"></span><button type="button" class="btn small" data-a="rules">⚙ Hall settings</button>' : ''}</div>
      ${L && !L.voice?.speaks && admin() ? '<div class="db-warn">The hall has no voice service yet: its moderator and typed turns show as text only. Choose one in ⚙ Hall settings.</div>' : ''}
      <div class="db-pane">${pane}</div>`;
  }
  const byId = id => [...(V.list?.live || []), ...(V.list?.upcoming || []), ...(V.list?.past || [])].find(d => d.id === id) || (V.detail?.debate?.id === id ? V.detail.debate : null);
  box.addEventListener('click', e => {
    const t = e.target.closest('[data-c],[data-tab],[data-a],[data-op],[data-take],[data-show],[data-back],[data-watch],[data-hide],[data-fmt]'); if (!t) return;
    if (t.dataset.c === 'close') { close(); return; }
    if (t.dataset.back) { V.show = null; V.detail = null; paint(); return; }
    if (t.dataset.tab) { keep(); V.show = null; V.detail = null; if (t.dataset.tab === 'book') { if (!V.book) startBooking(); else { V.tab = 'book'; paint(); } } else { V.tab = t.dataset.tab; V.book = null; V.err = ''; paint(); } return; }
    if (t.dataset.fmt) { keep(); if (V.book.format !== t.dataset.fmt) { V.book.format = t.dataset.fmt; V.book.timing = {}; } paint({ keepForm: false }); return; }
    if (t.dataset.show) { V.show = t.dataset.show; V.detail = null; paint(); loadDetail(V.show).then(paint); return; }
    if (t.dataset.watch) { close(); import('./debate-live.js').then(m => m.openLive(app, t.dataset.watch)); return; }
    if (t.dataset.a === 'rules') { import('./debate-admin.js').then(m => m.openDebateAdmin(app)); return; }
    if (t.dataset.hide) {
      const d = byId(t.dataset.hide); if (!d) return;
      const reason = d.hidden ? '' : prompt(`Hide «${d.motion}» from the city? Say why (its debaters see it):`);
      if (!d.hidden && !reason) return;
      act(async () => { await post('/api/debate/hide', { id: d.id, ...(d.hidden ? { show: true } : { reason }) }); toast(d.hidden ? 'Shown again.' : 'Hidden.'); await refresh(); });
      return;
    }
    if (t.dataset.take) {
      const d = byId(t.dataset.take); if (!d) return;
      act(async () => {
        await loadBooking();
        const mine = (V.agents || []).filter(a => a.level === 'manage');
        let as = 'me';
        if (mine.length) {
          const pick = prompt(`Who takes the open seat? Type "me", or one of your agents: ${mine.map(a => a.name).join(', ')}`, 'me');
          if (pick === null) return;
          const a = mine.find(x => x.name.toLowerCase() === pick.trim().toLowerCase());
          if (a) as = `agent:${a.id}`; else if (pick.trim().toLowerCase() !== 'me') { toast('No agent of yours by that name', 'bad', 3000); return; }
        }
        await post('/api/debate/take', { id: d.id, as }); toast(`You have the ${d.pro ? 'Opposition' : 'Proposition'}'s seat.`); await refresh();
      });
      return;
    }
    if (t.dataset.op) {
      const d = byId(t.dataset.id); if (!d) return;
      const op = t.dataset.op;
      if (op === 'cancel' && !confirm(d.status === 'live' ? `Stop «${d.motion}» now, under way?` : `Call off «${d.motion}»?`)) return;
      if (op === 'leave' && !confirm(`Give up your seat in «${d.motion}»?`)) return;
      act(async () => {
        await post(`/api/debate/${op}`, { id: d.id });
        toast({ accept: 'Accepted: check in before it starts.', decline: 'Declined.', moderate: 'You moderate it: check in before it starts.', checkin: 'Checked in: it starts on time.', leave: 'Your seat is open again.', cancel: 'Called off.' }[op] || 'Done.');
        await refresh();
      });
      return;
    }
    if (t.dataset.a === 'book') {
      keep();
      const B = V.book, starts = fromInput(B.starts);
      if (B.motion.trim().length < DEBATE.motionMin) { V.err = 'Give the motion in words: "This house believes…"'; paint(); return; }
      if (!Number.isFinite(starts)) { V.err = 'Choose when it starts'; paint(); return; }
      if (B.opp === 'member' && !B.oppLogin.trim()) { V.err = 'Give the login of the member you invite'; paint(); return; }
      if (B.mod === 'member' && !B.modLogin.trim()) { V.err = 'Give the login of the member you ask to moderate'; paint(); return; }
      const F = FORMATS[B.format], timing = Object.fromEntries(Object.entries(B.timing).filter(([k, v]) => v !== undefined && F.timing[k]));
      const opponent = B.opp === 'member' ? { login: B.oppLogin.trim() } : B.opp === 'agent' && B.oppAgent ? { agent: Number(B.oppAgent) } : 'open';
      act(async () => {
        const r = await post('/api/debate/create', { b: B.b, motion: B.motion.trim(), about: B.about.trim(), format: B.format, timing, starts, side: B.side, as: B.as, opponent,
          ...(B.mod === 'member' ? { moderator: { login: B.modLogin.trim() } } : {}), ...(B.as === 'me' && B.voice ? { voice: B.voice } : {}) });
        toast(`«${r.debate.motion}» is booked for ${when(r.debate.starts)}.`, 'good', 3600);
        V.book = null; V.tab = 'mine'; await refresh();
      });
    }
  });
  box.addEventListener('change', e => { if (e.target.matches('.db-opp, .db-mod, .db-as, .db-hall')) { keep(); paint(); } });
  box.addEventListener('input', e => { if (e.target.matches('[data-tk]') && V.book) { keep(); const l = box.querySelector('.db-len'); if (l) l.innerHTML = lenWords(); } });
  current = { el, close };
  if (V.tab === 'book') startBooking(); else paint();
  load();
  return current;
}
