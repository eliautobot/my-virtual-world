// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Debate Hall's settings, for its administrators (World modules → a Debate Hall → ⚙ Hall settings; the porter's desk
// too — server/settings.js debate.*, docs/features/debate.md):
//   Bookings      whether members and their agents may book it, how many each, a day, at once in the city, how long
//   Its voice     the installation's voice services it speaks and hears with (its own, apart from the agents'), the
//                 moderator's voice and the usual one for typed turns, the voices debaters may choose, minutes a debate
//   Its people    the model service its moderator and three judges think with, its moderator's name
//   The scorecard the weights of the house's swing, the judges and the moderator's call; how many agents in the hall vote
// Only the installation's services are offered: the hall never speaks or thinks with someone's own.
import { h, esc } from '../core/util.js';
import { getJSON, post } from '../core/net.js';

const KEYS = ['debate.open', 'debate.perMember', 'debate.perDay', 'debate.maxLive', 'debate.maxMinutes', 'debate.voteSeconds', 'debate.agentVoters',
  'debate.speakConnection', 'debate.listenConnection', 'debate.moderatorVoice', 'debate.debaterVoice', 'debate.voices', 'debate.voiceMinutes',
  'debate.modelConnection', 'debate.model', 'debate.moderatorName', 'debate.moderatorLook', 'debate.weightAudience', 'debate.weightJudges', 'debate.weightModerator'];

export async function openDebateAdmin(app) {
  let all, conns = [];
  try { all = (await getJSON('/api/settings')).settings || []; } catch (e) { app.toast?.(e.message, 'bad', 3000); return; }
  try { conns = ((await getJSON('/api/connections')).connections || []).filter(c => c.scope === 'installation' && c.enabled !== false); } catch { conns = []; }
  const S = Object.fromEntries(KEYS.map(k => [k, all.find(x => x.path === k)]).filter(([, v]) => v));
  if (KEYS.some(k => !S[k])) { app.toast?.('The Debate Hall\'s settings are not available to you here', 'bad', 3000); return; }
  const val = k => S[k].value ?? S[k].default;
  const V = Object.fromEntries(KEYS.map(k => [k, val(k)]));
  const voices = new Map();   // connection id → [names]
  const el = document.body.appendChild(h('<div class="modal-back lib-back"><div class="panel libdlg db-dlg dba-dlg" role="dialog" aria-modal="true" aria-label="Debate Hall settings"></div></div>'));
  const box = el.querySelector('.dba-dlg'), close = () => { el.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  const kindOf = c => c.kind;   // ('voice', 'models': the connection's kind — connectionKind is where it runs)
  const voiceConns = conns.filter(c => kindOf(c) === 'voice'), modelConns = conns.filter(c => kindOf(c) === 'models');
  async function loadVoices(id) {
    if (!id || voices.has(id)) return;
    voices.set(id, null);
    try { const r = await getJSON(`/api/voice/voices?connection=${encodeURIComponent(id)}`); voices.set(id, (r.voices || []).map(v => (typeof v === 'string' ? v : v.id || v.name)).filter(Boolean)); } catch { voices.set(id, []); }
    paint();
  }
  const dis = k => (S[k].canChange === false ? ' disabled' : '');
  const num = k => `<label>${esc(S[k].label)} <input type="number" class="input" data-k="${k}" min="${S[k].min}" max="${S[k].max}" step="${S[k].step || 1}" value="${Number(V[k])}"${dis(k)}></label>`;
  const pick = (k, list, none) => `<label>${esc(S[k].label)} <select class="input" data-k="${k}"${dis(k)}><option value="">${esc(none)}</option>${list.map(c => `<option value="${c.id}"${String(V[k]) === String(c.id) ? ' selected' : ''}>${esc(c.label)}</option>`).join('')}</select></label>`;
  const voicePick = (k, list) => `<label>${esc(S[k].label)} <select class="input" data-k="${k}"${dis(k)}><option value="">The service's own voice</option>${(list || []).map(v => `<option value="${esc(v)}"${V[k] === v ? ' selected' : ''}>${esc(v)}</option>`).join('')}${V[k] && list && !list.includes(V[k]) ? `<option value="${esc(V[k])}" selected>${esc(V[k])}</option>` : ''}</select></label>`;
  function paint() {
    const sp = String(V['debate.speakConnection'] || ''), list = sp ? voices.get(sp) : [];
    if (sp && !voices.has(sp)) loadVoices(sp);
    const allowed = new Set(String(V['debate.voices'] || '').split(',').map(v => v.trim()).filter(Boolean));
    const W = ['debate.weightAudience', 'debate.weightJudges', 'debate.weightModerator'].map(k => Number(V[k]) || 0), sum = W.reduce((a, b) => a + b, 0) || 1;
    box.innerHTML = `<h3><span>🎙️ Debate Hall settings</span><button type="button" class="btn small" data-c="close" aria-label="Close">✕</button></h3>
      <section><h4>Bookings</h4>
        <label class="inline"><input type="checkbox" data-k="debate.open"${V['debate.open'] !== false ? ' checked' : ''}${dis('debate.open')}> ${esc(S['debate.open'].label)}</label>
        <div class="dba-grid">${num('debate.perMember')}${num('debate.perDay')}${num('debate.maxLive')}${num('debate.maxMinutes')}${num('debate.voteSeconds')}</div></section>
      <section><h4>The hall's voice <span class="dim">· its own services, apart from the agents'</span></h4>
        ${voiceConns.length ? '' : '<div class="db-warn">No voice service of the installation yet: add one in Settings → Connections (ElevenLabs, OpenAI, or any OpenAI-compatible). Until then the hall shows its words as text.</div>'}
        <div class="dba-grid">${pick('debate.speakConnection', voiceConns, 'None: text only')}${pick('debate.listenConnection', voiceConns, 'None: no live captions')}</div>
        ${sp ? `<div class="dba-grid">${voicePick('debate.moderatorVoice', list)}${voicePick('debate.debaterVoice', list)}</div>
          ${list === null ? '<div class="dim">Loading its voices…</div>' : list?.length ? `<label>${esc(S['debate.voices'].label)}</label><div class="dba-voices">${list.slice(0, 80).map(v => `<label class="inline"><input type="checkbox" data-voice="${esc(v)}"${allowed.has(v) ? ' checked' : ''}> ${esc(v)}</label>`).join('')}</div><div class="dim">None ticked: every voice of the service.</div>` : '<div class="dim">This service lists no voices: its own is used.</div>'}` : ''}
        <div class="dba-grid">${num('debate.voiceMinutes')}</div></section>
      <section><h4>Its moderator and judges</h4>
        ${modelConns.length ? '' : '<div class="db-warn">No model service of the installation yet: add one in Settings → Connections. Until then its moderator reads from a script and the judges don\'t sit.</div>'}
        <div class="dba-grid">${pick('debate.modelConnection', modelConns, 'None')}<label>${esc(S['debate.model'].label)} <input class="input" data-k="debate.model" maxlength="120" value="${esc(V['debate.model'] || '')}" placeholder="the service's own"${dis('debate.model')}></label>
          <label>${esc(S['debate.moderatorName'].label)} <input class="input" data-k="debate.moderatorName" maxlength="40" value="${esc(V['debate.moderatorName'] || '')}"${dis('debate.moderatorName')}></label>
          ${S['debate.moderatorLook'] ? `<label>${esc(S['debate.moderatorLook'].label)} <select class="input" data-k="debate.moderatorLook"${dis('debate.moderatorLook')}>${(S['debate.moderatorLook'].values || []).map(v => `<option value="${esc(v)}"${String(V['debate.moderatorLook'] || S['debate.moderatorLook'].default) === v ? ' selected' : ''}>${v === 'none' ? 'Nobody: its voice only' : `${v[0] === 'f' ? 'A woman' : 'A man'} · character ${esc(v.slice(1))}`}</option>`).join('')}</select></label>` : ''}</div></section>
      <section><h4>The scorecard</h4>
        <div class="dba-grid">${num('debate.weightAudience')}${num('debate.weightJudges')}${num('debate.weightModerator')}${num('debate.agentVoters')}</div>
        <div class="dim dba-sum">As shares: the house ${Math.round(W[0] / sum * 100)}% · the judges ${Math.round(W[1] / sum * 100)}% · the moderator ${Math.round(W[2] / sum * 100)}% (a small house counts for less).</div></section>
      <div class="lib-btns"><button type="button" class="btn" data-c="close">Close</button><button type="button" class="btn primary" data-a="save">Save</button></div>`;
  }
  const keep = () => {
    for (const i of box.querySelectorAll('[data-k]')) V[i.dataset.k] = i.type === 'checkbox' ? i.checked : i.type === 'number' ? Number(i.value) : i.value;
    const ticks = [...box.querySelectorAll('[data-voice]')];
    if (ticks.length) V['debate.voices'] = ticks.filter(i => i.checked).map(i => i.dataset.voice).join(',');
  };
  el.addEventListener('change', e => { if (e.target.matches('[data-k="debate.speakConnection"], [data-k^="debate.weight"]')) { keep(); paint(); } });
  el.addEventListener('click', async e => {
    if (e.target === el || e.target.closest('[data-c="close"]')) { close(); return; }
    if (!e.target.closest('[data-a="save"]')) return;
    keep();
    const values = {};
    for (const k of KEYS) if (S[k].canChange !== false && JSON.stringify(V[k]) !== JSON.stringify(val(k))) values[k] = V[k];
    if (!Object.keys(values).length) { close(); return; }
    try { await post('/api/settings', { values }); app.toast?.('Debate Hall settings saved', 'good', 2200); close(); } catch (x) { if (!x.quiet) app.toast?.(x.message, 'bad', 3600); }
  });
  paint();
}
