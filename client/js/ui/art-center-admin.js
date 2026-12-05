// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Art Center's booking rules, for its administrators (World modules → an Art Center → ⚙ Bookings; server/settings.js
// art.center.*, server/art/art.js showWhy): whether members and their agents may book its halls for their shows, how long
// a show there runs at most, how far ahead it is booked, how many shows one member (or agent) has there at a time.
import { h, esc } from '../core/util.js';
import { getJSON, post } from '../core/net.js';

const KEYS = ['art.center.open', 'art.center.maxDays', 'art.center.aheadDays', 'art.center.perHost', 'art.center.maxWalls'];
export async function openCenterBookings(app) {
  let all;
  try { all = (await getJSON('/api/settings')).settings || []; } catch (e) { app.toast?.(e.message, 'bad', 3000); return; }
  const S = Object.fromEntries(KEYS.map(k => [k, all.find(x => x.path === k)]).filter(([, v]) => v));
  if (KEYS.some(k => !S[k])) { app.toast?.('The Art Center\'s settings are not available here', 'bad', 3000); return; }
  const el = document.body.appendChild(h(`<div class="modal-back lib-back"><div class="panel libdlg art-dlg" role="dialog" aria-modal="true" aria-label="Art Center bookings"></div></div>`));
  const box = el.querySelector('.art-dlg'), close = () => { el.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  const num = k => `<label>${esc(S[k].label)} <input type="number" class="input" data-k="${k}" min="${S[k].min}" max="${S[k].max}" step="1" value="${Number(S[k].value ?? S[k].default)}"${S[k].canChange === false ? ' disabled' : ''}></label><small class="dim">${esc(S[k].help || '')}</small>`;
  box.innerHTML = `<h3><span>🏛️ Art Center bookings</span><button type="button" class="btn small" data-c="close" aria-label="Close">✕</button></h3>
    <div class="art-form">
      <label class="art-fitrow"><input type="checkbox" data-k="art.center.open"${S['art.center.open'].value !== false ? ' checked' : ''}${S['art.center.open'].canChange === false ? ' disabled' : ''}> ${esc(S['art.center.open'].label)}</label><small class="dim">${esc(S['art.center.open'].help || '')}</small>
      ${num('art.center.maxDays')}${num('art.center.aheadDays')}${num('art.center.perHost')}${num('art.center.maxWalls')}
    </div>
    <div class="lib-btns"><button type="button" class="btn" data-c="close">Close</button><button type="button" class="btn primary" data-a="save">Save</button></div>`;
  el.addEventListener('click', async e => {
    if (e.target === el || e.target.closest('[data-c="close"]')) { close(); return; }
    if (!e.target.closest('[data-a="save"]')) return;
    const values = {};
    for (const i of box.querySelectorAll('[data-k]')) values[i.dataset.k] = i.type === 'checkbox' ? i.checked : Number(i.value);
    try { await post('/api/settings', { values }); app.toast?.('Art Center bookings saved', 'good', 2200); close(); } catch (x) { if (!x.quiet) app.toast?.(x.message, 'bad', 3600); }
  });
}
