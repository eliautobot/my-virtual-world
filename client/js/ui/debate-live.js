// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A debate, live (docs/features/debate.md; its room: render/debate-room.js app.debate): a panel beside the world, for
//   everyone     the motion, both sides, who has the floor and the clock, the running order, what is said (the hall's
//                voiced lines and the speaker's microphone, heard; their words as captions and a transcript), the house's
//                reactions; at the end, the result and its scorecard
//   the house    the votes before and after (For, Undecided, Against) and reactions (applause, laughter, hear hear, boos)
//   a debater    on its turn: speak by microphone (short segments over the world's socket, heard by the room at once and
//                captioned by the hall), or type and the hall reads it out in the voice chosen; done before time
//   a moderator  (a member, instead of the hall's own) the floor between the turns: the opening and the questions, by
//                microphone or typed; on to the next; the call at the end — For, Against or a tie
// What each may do is the server's to say: a turn is checked there (the floor, the clock, the words' length).
import { h, esc } from '../core/util.js';
import { auth } from '../core/auth.js';
import { bus } from '../core/state.js';
import { getJSON, post } from '../core/net.js';
import { SIDE, DEBATE, turnChars } from '/shared/debate.js';
import { bankNow } from '../render/debate-room.js';

const REACTS = [['clap', '👏', 'Applaud'], ['laugh', '😂', 'Laugh'], ['hear', '🙌', 'Hear, hear'], ['boo', '👎', 'Boo']];
const clock = s => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
let current = null;

/** The live view of debate id (one at a time). */
export async function openLive(app, id) {
  if (current?.id === id) { current.el.classList.remove('min'); return current; }
  current?.close();
  if (!app.debate) { app.toast?.('The Debate Hall isn\'t loaded yet', 'bad', 2600); return null; }
  const el = (document.getElementById('ui') || document.body).appendChild(h('<div class="panel dl-panel" role="dialog" aria-label="A debate, live"></div>'));
  const r = app.debate.join(id, { audio: true });
  const V = { id, vote: {}, typed: '', mic: null, busy: false, voices: null, voice: '', err: '', timer: 0, done: false };
  const serverNow = () => app.net.realNow() * 1000;
  const toast = (m, k = 'good', ms = 2600) => app.toast?.(m, k, ms);
  const close = () => { V.mic?.stop(); clearInterval(V.timer); off(); app.debate.leave(id, { audio: true }); el.remove(); if (current?.el === el) current = null; };
  const off = app.debate.on(id, (kind, room, m) => {
    if (kind === 'error') { if (m.code === 'no_debate') { toast('That debate is gone', 'bad', 3000); close(); return; } toast({ not_your_turn: 'It isn\'t your turn', slow_down: 'Your microphone is sending too fast', bad_segment: 'Your microphone\'s sound wasn\'t understood', full: 'The room is full' }[m.code] || m.code, 'bad', 2400); if (m.code === 'not_your_turn') V.mic?.stop(); return; }
    if (kind === 'state') { if (room.d?.status !== 'live' && !V.done && room.d?.status) { V.done = true; V.mic?.stop(); loadResult(); } paint(); return; }
    if (kind === 'line') { paintLines(); return; }
    if (kind === 'caption' || kind === 'mic') { paintCaption(); return; }
    if (kind === 'react') { burst(m.counts); }
  });
  // (who you are in it: the room's own state carries it from the first; a fresh look on opening, too)
  try { const g = await getJSON(`/api/debate/get?id=${encodeURIComponent(id)}`); if (!r.d) r.d = g.debate; else { r.d.you = g.debate.you; r.d.yours = g.debate.yours; r.d.can = g.debate.can; } if (!r.lines.length) r.lines = (g.lines || []).slice(-200); if (g.debate.status !== 'live') { V.done = true; V.result = g; } } catch (e) { toast(e.message, 'bad', 3000); close(); return null; }
  async function loadResult() { try { V.result = await getJSON(`/api/debate/get?id=${encodeURIComponent(id)}`); } catch { /* shown as it is */ } paint(); }

  const you = () => r.d?.you || null;
  const L = () => r.d?.live || null;
  /** Whose floor it is now, for me: 'pro' | 'con' | 'mod' when mine, else null. */
  function myFloor() {
    const l = L(), me = you(); if (!l || !me) return null;
    if (me === 'mod') return l.floor === 'mod' && !l.house ? 'mod' : null;
    const t = l.turn; return t && t.side === me && !t.said && serverNow() >= t.at - 300 && serverNow() < t.end ? me : null;
  }
  const secsLeft = () => { const l = L(); if (!l) return 0; const t = l.turn; return t ? (t.end - serverNow()) / 1000 : l.end ? (l.end - serverNow()) / 1000 : 0; };

  // ------------------------------------------------------------------ the panel
  function paint() {
    const d = r.d; if (!d) { el.innerHTML = '<div class="dl-load">Joining…</div>'; return; }
    const l = L(), me = you();
    el.innerHTML = `<div class="dl-head">
        <span class="dl-live${d.status === 'live' ? '' : ' off'}">${d.status === 'live' ? '● LIVE' : d.status === 'done' ? 'OVER' : d.status === 'booked' ? 'SOON' : 'ENDED'}</span>
        <span class="dl-motion" title="${esc(d.motion)}">«${esc(d.motion)}»</span>
        <button type="button" class="btn icon small" data-a="go" title="Go to the hall">🏛</button>
        <button type="button" class="btn icon small" data-a="mute" title="${app.debate.muted() ? 'Unmute' : 'Mute'}">${app.debate.muted() ? '🔇' : '🔊'}</button>
        <button type="button" class="btn icon small" data-a="min" title="Smaller">▁</button>
        <button type="button" class="btn icon small" data-a="close" aria-label="Close">✕</button></div>
      <div class="dl-body">
        <div class="dl-stage">${sideCard('pro')}<div class="dl-mid"><div class="dl-step">${esc(l?.step?.label || (d.status === 'live' ? 'Starting' : d.status === 'done' ? 'The result' : ''))}</div><div class="dl-clock"></div><div class="dl-floor"></div></div>${sideCard('con')}</div>
        ${l ? `<div class="dl-steps">${l.steps.map((s, k) => `<span class="dl-pip${k < l.i ? ' done' : k === l.i ? ' on' : ''}${s.side ? ` ${s.side}` : ''}" title="${esc(s.label)}"></span>`).join('')}</div>` : ''}
        <div class="dl-lines" aria-live="polite"></div>
        <div class="dl-caption"></div>
        ${d.status === 'live' ? (me ? controls(me) : house()) : V.result ? resultCard() : ''}
        <div class="dl-meta dim">${esc(d.formatLabel || '')} · ${l ? `${l.watching} watching · ` : ''}moderated by ${esc(d.mod?.name || '')}${me ? ` · you: ${me === 'mod' ? 'the moderator' : `the ${SIDE[me].name}`}` : d.yours ? ` · your agent: the ${SIDE[d.yours].name}` : ''}</div>
      </div><div class="dl-bursts" aria-hidden="true"></div>`;
    paintLines(); paintCaption(); tickClock();
  }
  function sideCard(s) {
    const p = r.d?.[s], l = L(), on = l && (l.turn?.side === s || l.floor === s);
    const speaking = r.speaking && r.speaking.role === s && performance.now() - r.speaking.at < 3500;
    return `<div class="dl-side ${s}${on ? ' on' : ''}${speaking ? ' speaking' : ''}" data-side="${s}"><div class="dl-sn">${SIDE[s].name}</div><div class="dl-who">${p?.kind === 'agent' ? '🤖 ' : ''}${esc(p?.name || 'open')}</div><div class="dl-bank"></div></div>`;
  }
  function house() {
    const l = L(), can = !!auth.account, mine = r.d?.yours;
    // (an agent of yours argues it: you watch it argue for you; the house votes)
    const vote = mine ? `<div class="dl-ctl dl-yours ${mine}"><b>🤖 ${esc(r.d[mine]?.name || 'Your agent')}</b> argues it for you — the ${SIDE[mine].name}. <span class="dim">${l?.votes ? 'The house is voting; you don\'t vote in your own agent\'s debate.' : l?.turn?.side === mine ? 'It has the floor now.' : 'It speaks on its turns, in its own words and voice.'}</span><div class="row dl-giveup">${concedeBtn(mine)}</div></div>`
      : l?.votes ? `<div class="dl-vote"><b>The house votes ${l.votes === 'before' ? 'before' : 'after'} the debate</b> <span class="dim">· ${l.voters || 0} so far</span>
      <div class="row">${['pro', 'undecided', 'con'].map(v => `<button type="button" class="btn${V.vote[l.votes] === v ? ' primary' : ''} dl-v ${v}" data-vote="${v}"${can ? '' : ' disabled'}>${v === 'pro' ? 'For' : v === 'con' ? 'Against' : 'Undecided'}</button>`).join('')}</div>${can ? '' : '<div class="dim">Sign in to vote.</div>'}</div>` : '';
    return `${vote}<div class="dl-reacts">${REACTS.map(([k, i, t]) => `<button type="button" class="btn small" data-react="${k}" title="${t}"${can ? '' : ' disabled'}>${i}</button>`).join('')}</div>`;
  }
  /** 🏳 Concede — twice to be sure (a debater, or an agent's owner for its agent): the other side wins by concession. */
  const concedeBtn = side => {
    const ask = V.concedeAsk && performance.now() - V.concedeAsk < 4000;
    return `<button type="button" class="btn small dl-concede${ask ? ' bad' : ''}" data-a="concede" title="Give the debate up: the other side wins by concession">${ask ? `🏳 Concede for the ${SIDE[side].name}? Tap again` : '🏳 Concede'}</button>`;
  };
  function controls(me) {
    if (me !== 'mod') return controlsOf(me) + `<div class="row dl-giveup">${concedeBtn(me)}</div>`;
    return controlsOf(me);
  }
  function controlsOf(me) {
    const l = L(), mine = myFloor(), left = secsLeft(), max = turnChars(Math.max(0, left));
    if (me === 'mod') {
      if (l?.house) return '<div class="dl-ctl dim">The hall\'s own moderator runs it (you weren\'t checked in).</div>';
      if (l?.step?.k === 'call') return `<div class="dl-ctl"><b>Your call, moderator</b> <span class="dim">· who made the better case?</span><div class="row">${['pro', 'tie', 'con'].map(v => `<button type="button" class="btn ${v === 'tie' ? '' : 'primary'} dl-v ${v}" data-call="${v}">${v === 'pro' ? 'The Proposition' : v === 'con' ? 'The Opposition' : 'A tie'}</button>`).join('')}</div></div>`;
      if (!mine) return '<div class="dl-ctl dim">You have the floor between the turns: the opening, the questions. Wait for it.</div>';
    } else if (!mine) {
      return `<div class="dl-ctl"><span class="dim">${l?.turn ? `The ${SIDE[l.turn.side]?.name || ''} has the floor.` : l?.floor === 'mod' ? 'The moderator has the floor.' : 'Wait for your turn.'} Your turn comes with a sound and this lights up.</span>
        ${V.voices?.voices?.length ? `<label class="dl-voice">Your typed turns' voice <select class="input" data-voice="1"><option value="">The hall's usual</option>${V.voices.voices.map(v => `<option value="${esc(v)}"${V.voice === v ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>` : ''}</div>`;
    }
    const micOn = !!V.mic?.on;
    return `<div class="dl-ctl mine"><b>${me === 'mod' ? 'You have the floor, moderator' : 'Your turn'}</b> <span class="dl-left"></span>
      <div class="row"><button type="button" class="btn ${micOn ? 'bad' : 'primary'}" data-a="mic">${micOn ? '⏹ Stop speaking' : '🎤 Speak'}</button><span class="dl-meter"><i></i></span>
        <button type="button" class="btn" data-a="yield">${me === 'mod' ? 'Next ▶' : '⏭ Done'}</button></div>
      ${micOn ? '<div class="dim">The house hears you as you speak.</div>' : `<textarea class="input dl-type" rows="3" maxlength="${max}" placeholder="${me === 'mod' ? 'Your question, or a word to the house…' : 'Or type your turn: the hall reads it out'}">${esc(V.typed)}</textarea>
      <div class="row"><span class="dim dl-count">${V.typed.length} / ${max}</span><span class="grow"></span><button type="button" class="btn primary" data-a="say"${V.busy ? ' disabled' : ''}>Send</button></div>`}</div>`;
  }
  function resultCard() {
    const d = V.result?.debate || r.d, R = d?.result;
    if (!R) return `<div class="dl-res dim">${d?.status === 'cancelled' ? `Called off${d.why ? `: ${esc(d.why)}` : ''}.` : 'The result is being counted…'}</div>`;
    const names = R.names || {}, P = R.parts || {};
    if (R.conceded) return `<div class="dl-res"><div class="db-win">🏆 ${esc(names[R.winner] || d[R.winner]?.name || SIDE[R.winner].name)} wins</div>
      <div class="dim">🏳 ${esc(names[R.conceded] || d[R.conceded]?.name || SIDE[R.conceded].name)} conceded the debate.</div>
      <button type="button" class="btn small" data-a="full">📜 The transcript</button></div>`;
    return `<div class="dl-res"><div class="db-win">${R.winner === 'tie' ? '🤝 A tie' : `🏆 ${esc(names[R.winner] || d[R.winner]?.name || SIDE[R.winner].name)} wins`}</div>
      <div class="db-bar"><span class="pro" style="width:${R.pro}%">${R.pro}%</span><span class="con" style="width:${R.con}%">${R.con}%</span></div>
      <div class="dim">The house: ${P.audience?.share === null || !P.audience ? 'too few votes' : `${Math.round(P.audience.share * 100)}% for`} · the judges: ${P.judges?.pro ?? 0}–${P.judges?.con ?? 0} · the moderator: ${P.moderator?.call ? (P.moderator.call === 'tie' ? 'a tie' : SIDE[P.moderator.call].short) : '—'}</div>
      <button type="button" class="btn small" data-a="full">📜 The full scorecard and transcript</button></div>`;
  }
  function paintLines() {
    const box = el.querySelector('.dl-lines'); if (!box) return;
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    box.innerHTML = r.lines.slice(-60).map(l => `<div class="db-line ${esc(l.role)}${l.source === 'withheld' ? ' withheld' : ''}"><span class="db-who">${esc(l.name)}</span><span class="db-said">${esc(l.text)}</span></div>`).join('') || '<div class="dim">Nothing said yet.</div>';
    if (near) box.scrollTop = box.scrollHeight;
  }
  function paintCaption() {
    const c = el.querySelector('.dl-caption'); if (!c) return;
    const k = r.caption && performance.now() - r.caption.at < 8000 ? r.caption : null;
    c.innerHTML = k ? `<span class="db-who ${esc(k.role)}">${esc(k.role === 'mod' ? (L()?.names?.mod || 'Moderator') : r.d?.[k.role]?.name || '')}</span> <i>${esc(k.text)}</i>` : '';
    for (const s of ['pro', 'con']) el.querySelector(`.dl-side.${s}`)?.classList.toggle('speaking', !!(r.speaking && r.speaking.role === s && performance.now() - r.speaking.at < 3500));
  }
  function tickClock() {
    const l = L(); if (!l) return;
    const left = secsLeft(), ce = el.querySelector('.dl-clock'), fe = el.querySelector('.dl-floor');
    if (ce) ce.textContent = left > 0 ? clock(left) : '';
    if (fe) fe.textContent = l.votes ? `Vote open · ${l.voters || 0}` : l.floor === 'mod' ? (l.names?.mod || 'The moderator') : l.turn ? SIDE[l.turn.side]?.short || '' : '';
    if (l.banks) for (const s of ['pro', 'con']) { const b = el.querySelector(`.dl-side.${s} .dl-bank`); if (b) b.textContent = `⏱ ${clock(bankNow(l, s, serverNow()))}`; }
    const le = el.querySelector('.dl-left'); if (le) le.textContent = `${clock(left)} left`;
    // (my turn just came, or just went: the controls change)
    const mine = !!myFloor();
    if (mine !== V.wasMine) { V.wasMine = mine; if (mine) ding(); else V.mic?.stop(); paint(); }
  }
  V.timer = setInterval(() => { if (!document.body.contains(el)) { close(); return; } tickClock(); paintCaption(); }, 250);

  // ------------------------------------------------------------------ the house: reactions, floating up
  function burst(counts) {
    const box = el.querySelector('.dl-bursts'); if (!box) return;
    const icon = Object.fromEntries(REACTS.map(([k, i]) => [k, i]));
    for (const [k, n] of Object.entries(counts || {})) for (let j = 0; j < Math.min(6, n); j++) {
      const s = box.appendChild(h(`<span class="dl-burst" style="left:${10 + Math.random() * 80}%;animation-delay:${j * 0.12}s">${icon[k] || ''}</span>`));
      setTimeout(() => s.remove(), 2600);
    }
  }
  function ding() { try { const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(0.12, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.5); o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + 0.5); setTimeout(() => c.close(), 800); } catch { /* no sound */ } }

  // ------------------------------------------------------------------ actions
  el.addEventListener('click', async e => {
    const t = e.target.closest('[data-a],[data-vote],[data-react],[data-call]'); if (!t) return;
    const a = t.dataset.a;
    if (a === 'close') { close(); return; }
    if (a === 'min') { el.classList.toggle('min'); return; }
    if (a === 'mute') { app.debate.mute(!app.debate.muted()); paint(); return; }
    if (a === 'go') { if (r.d) app.lookInside?.(r.d.b, 0); return; }
    if (a === 'full') { const b = r.d?.b; close(); import('./debate-desk.js').then(m => m.openDebateDesk(app, { b, show: id })); return; }
    if (t.dataset.react) { app.net.send({ t: 'dbreact', id, r: t.dataset.react }); burst({ [t.dataset.react]: 1 }); return; }
    if (t.dataset.vote) {
      const l = L(); if (!l?.votes) return;
      try { await post('/api/debate/vote', { id, side: t.dataset.vote }); V.vote[l.votes] = t.dataset.vote; toast(`Your vote: ${t.dataset.vote === 'pro' ? 'For' : t.dataset.vote === 'con' ? 'Against' : 'Undecided'}`, 'good', 1800); paint(); } catch (x) { if (!x.quiet) toast(x.message, 'bad', 3000); }
      return;
    }
    if (t.dataset.call) { try { await post('/api/debate/call', { id, side: t.dataset.call }); toast('Your call is made.', 'good', 2000); } catch (x) { if (!x.quiet) toast(x.message, 'bad', 3000); } return; }
    if (a === 'concede') {
      if (!(V.concedeAsk && performance.now() - V.concedeAsk < 4000)) { V.concedeAsk = performance.now(); paint(); setTimeout(() => { if (V.concedeAsk && performance.now() - V.concedeAsk >= 4000) { V.concedeAsk = 0; paint(); } }, 4100); return; }
      V.concedeAsk = 0; V.mic?.stop();
      try { await post('/api/debate/concede', { id }); toast('Conceded: the other side wins.', 'good', 2600); } catch (x) { if (!x.quiet) toast(x.message, 'bad', 3200); }
      paint(); return;
    }
    if (a === 'yield') { V.mic?.stop(); try { await post('/api/debate/yield', { id }); } catch (x) { if (!x.quiet) toast(x.message, 'bad', 3000); } return; }
    if (a === 'say') {
      const ta = el.querySelector('.dl-type'); const text = (ta?.value || '').trim(); if (!text || V.busy) return;
      V.busy = true;
      try { await post('/api/debate/say', { id, text }); V.typed = ''; toast('Said: the hall reads it out.', 'good', 1800); } catch (x) { if (!x.quiet) toast(x.message, 'bad', 3200); } finally { V.busy = false; paint(); }
      return;
    }
    if (a === 'mic') {
      if (V.mic?.on) { V.mic.stop(); paint(); return; }
      if (!myFloor()) { toast('It isn\'t your turn yet', 'bad', 2000); return; }
      V.mic = new Mic(app, id, lvl => { const m = el.querySelector('.dl-meter i'); if (m) m.style.width = `${Math.round(lvl * 100)}%`; }, () => paint());
      try { await V.mic.start(); } catch (x) { V.mic = null; toast(x.name === 'NotAllowedError' ? 'The browser wasn\'t allowed your microphone: type your turn instead' : `No microphone: ${x.message}`, 'bad', 4200); }
      paint();
    }
  });
  el.addEventListener('input', e => { if (e.target.matches('.dl-type')) { V.typed = e.target.value; const c = el.querySelector('.dl-count'); if (c) c.textContent = `${V.typed.length} / ${e.target.maxLength}`; } });
  el.addEventListener('change', async e => {
    if (!e.target.matches('[data-voice]')) return;
    try { await post('/api/debate/voice', { id, voice: e.target.value }); V.voice = e.target.value; toast('Your typed turns will be read in that voice.', 'good', 2200); } catch (x) { if (!x.quiet) toast(x.message, 'bad', 3000); }
  });
  el.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.matches('.dl-type')) el.querySelector('[data-a="say"]')?.click(); });
  if (r.d?.you && r.d.you !== 'mod') getJSON('/api/debate/voices').then(v => { V.voices = v; paint(); }).catch(() => {});
  current = { id, el, close };
  paint();
  bus.emit('debate:watching', id);
  return current;
}

// ------------------------------------------------------------------ a microphone in short, self-contained segments
// Each segment is a recording of its own (a new recorder every DEBATE.segmentMs, the next started before the last
// stops): any listener plays it as it comes, and the hall hears each on its own (server/debate/hall.js mic).
class Mic {
  constructor(app, id, onLevel, onEnd) { Object.assign(this, { app, id, onLevel, onEnd, on: false, seq: 0, rec: null, stream: null, timer: 0, raf: 0 }); }
  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    this.mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/mp4'].find(m => window.MediaRecorder?.isTypeSupported?.(m));
    if (!this.mime) { this.stop(); throw new Error('this browser can\'t record sound'); }
    this.on = true;
    try {
      this.ctx = new AudioContext(); const src = this.ctx.createMediaStreamSource(this.stream), an = this.ctx.createAnalyser(); an.fftSize = 512; src.connect(an);
      const buf = new Uint8Array(an.fftSize);
      const loop = () => { if (!this.on) return; an.getByteTimeDomainData(buf); let p = 0; for (const v of buf) p = Math.max(p, Math.abs(v - 128)); this.onLevel(Math.min(1, p / 64)); this.raf = requestAnimationFrame(loop); };
      loop();
    } catch { /* no meter */ }
    this.next();
  }
  next() {
    if (!this.on) return;
    const prev = this.rec, rec = new MediaRecorder(this.stream, { mimeType: this.mime, audioBitsPerSecond: 32000 }), parts = [];
    rec.ondataavailable = e => { if (e.data?.size) parts.push(e.data); };
    rec.onstop = () => this.send(new Blob(parts, { type: this.mime }));
    rec.start(); this.rec = rec;
    if (prev && prev.state !== 'inactive') prev.stop();
    this.timer = setTimeout(() => this.next(), DEBATE.segmentMs);
  }
  send(blob) {
    if (blob.size < 64 || blob.size > DEBATE.segmentBytes) return;
    const seq = this.seq++, fr = new FileReader();
    fr.onload = () => { const data = String(fr.result).split(',')[1] || ''; this.app.net.send({ t: 'dbmic', id: this.id, seq, mime: this.mime, data }); };
    fr.readAsDataURL(blob);
  }
  stop() {
    if (!this.on && !this.stream) return;
    this.on = false; clearTimeout(this.timer); cancelAnimationFrame(this.raf);
    if (this.rec && this.rec.state !== 'inactive') this.rec.stop();   // (its last words: sent as it stops)
    const stream = this.stream, ctx = this.ctx; this.stream = null; this.ctx = null;   // (once: a second stop finds nothing left to close)
    setTimeout(() => { stream?.getTracks().forEach(t => t.stop()); if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {}); }, 300);
    this.onLevel(0); this.onEnd?.();
  }
}
