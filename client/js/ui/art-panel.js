// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// An art frame's panel (docs/features/art.md; render/art-frames.js opens it when a work — or, for whoever may hang art
// there, an empty frame — is tapped):
//   the work       the picture large, its title, artist (an agent marked as one), medium, size and note; the show it is
//                  in; the artist's other works; administrators hide a work that breaks the rules
//   hanging        whoever may hang art on the floor picks one of their works or their agents' (or adds one: a picture
//                  is scaled in the browser to what a work may be, its size read by the server from the picture itself),
//                  fits the frame to it if they like, or takes it down
//   shows          the floor's shows; a new one (its title, what it is about, when it opens and closes); curating one: the
//                  frames tapped next hang that show's works (a bar says so until Done)
import { h, esc } from '../core/util.js';
import { auth } from '../core/auth.js';
import { S, bld } from '../core/state.js';
import { getJSON, post } from '../core/net.js';
import { INDOOR_SIGNS, SIGN_STYLES } from '/shared/signs.js';
import { FRAME_STYLE_IDS, FRAME_COLORS } from '/shared/art.js';
import { fitPicture } from './designer.js';

const KEPT = new Set(['image/png', 'image/jpeg', 'image/webp']);
let current = null;      // the open panel
let curating = null;     // { id, title, b, f } — the show whose works the frames tapped next hang
let bar = null;          // its bar

const when = ms => new Date(ms).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
/** How long from now, in real time (a show runs on the real calendar, not the city's own clock): "in 3 h", "in 6 days". */
const inTime = ms => { const m = Math.max(0, Math.round((ms - Date.now()) / 60000)); return m < 60 ? `in ${m || 1} min` : m < 48 * 60 ? `in ${Math.round(m / 60)} h` : `in ${Math.round(m / 1440)} days`; };
const localInput = ms => { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };
const fromInput = v => { const t = new Date(v).getTime(); return Number.isFinite(t) ? t : NaN; };
const byLine = w => `${w.by?.kind === 'agent' ? '<span class="art-bot" title="An AI agent">🤖</span> ' : ''}${esc(w.artist)}`;
const itemOf = (b, f, id) => { const B = bld(b); const L = B ? S.world.levels?.[B.lv?.[f]] : null; return L?.items?.find(x => x.id === id) || null; };

/** o: { b, f, id, work (or null), from ('own' | 'show'), show (the floor's open show), can: { hang } } */
export function openArtFrame(app, o) {
  appRef = app;
  if (curating && (o.can?.hang || o.can?.book) && curating.b === o.b && curating.f === o.f) return openPanel(app, { ...o, view: 'pick' });
  return openPanel(app, { ...o, view: o.work ? 'view' : o.can?.hang ? 'pick' : 'view' });
}

function openPanel(app, o) {
  current?.close();
  const el = document.body.appendChild(h('<div class="modal-back lib-back art-back"><div class="panel libdlg art-dlg" role="dialog" aria-modal="true" aria-label="Art"></div></div>'));
  const box = el.querySelector('.art-dlg');
  const V = { view: o.view, work: o.work, more: null, mine: null, agents: [], limits: null, as: 'me', busy: false, edit: null, shows: null, show: null, file: null, err: '', frame: null, you: null, noteOpen: false, fb: null };
  const close = () => { el.remove(); document.removeEventListener('keydown', onKey, true); if (current?.el === el) current = null; };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); if (V.view === 'add' || V.view === 'edit' || V.view === 'plan') { V.view = V.work ? 'view' : 'pick'; paint(); } else close(); } };
  document.addEventListener('keydown', onKey, true);
  const it = itemOf(o.b, o.f, o.id), T = it ? INDOOR_SIGNS[it.t] : null;
  const toast = (m, k = 'good', ms = 2600) => app.toast?.(m, k, ms);

  async function loadMore() {
    if (!V.work) return;
    try { const r = await getJSON(`/api/art/work?id=${encodeURIComponent(V.work.id)}`); V.work = { ...V.work, ...r.work }; V.more = r.more || []; V.you = r.you || null; } catch { V.more = []; }
    if (V.view === 'view') paint();
  }
  async function loadMine() {
    try { const r = await getJSON('/api/art/works'); V.mine = r.works || []; V.agents = r.agents || []; V.limits = r.limits; } catch (e) { V.mine = []; V.err = e.message; }
    paint();
  }
  async function loadShows() {
    try { const d = await getJSON(`/api/art/floor?b=${o.b}&f=${o.f}`); V.shows = [d.show, ...(d.next || [])].filter(Boolean); V.center = d.center || null; V.canBook = !!(d.can?.hang || d.can?.book); } catch { V.shows = []; }
    paint();
  }
  const halls = () => { const B = bld(o.b); return B?.artcenter ? Array.from({ length: B.floors }, (_, f) => ({ f, name: S.world.levels?.[B.lv[f]]?.name || `Floor ${f + 1}` })) : null; };

  // ------------------------------------------------------------------ painting
  const head = title => `<h3><span>🖼️ ${esc(title)}</span><button type="button" class="btn small" data-c="close" aria-label="Close">✕</button></h3>`;
  const showLine = () => (o.show ? `<div class="art-show-line"><span class="art-dot"></span><span>On show: <b>${esc(o.show.title)}</b> <span class="dim">· ${esc(o.show.host)} · until ${when(o.show.ends)}</span></span></div>` : '');
  // a work's own frame: its style and colour (shared/art.js normalizeFrame), wherever it hangs
  const styleName = id => SIGN_STYLES.art.find(x => x.id === id)?.label || id;
  function frameHtml(cur) {
    const st = cur?.style || '', col = cur?.color || '';
    return `<div class="art-framepick"><span class="dim">Its frame (wherever it hangs)</span>
      <div class="chips">${[['', 'The frame\'s own'], ...FRAME_STYLE_IDS.map(id => [id, styleName(id)])].map(([id, n]) => `<span class="chip${st === id ? ' on' : ''}" data-fs="${id}">${esc(n)}</span>`).join('')}</div>
      <div class="art-swatches"><span class="sw none${col ? '' : ' on'}" data-fc="" title="Its style's own colour">✕</span>${FRAME_COLORS.map(c => `<span class="sw${col === c.id ? ' on' : ''}" data-fc="${c.id}" style="background:${c.id}" title="${esc(c.name)}"></span>`).join('')}<label class="sw custom" title="Any colour"><input type="color" class="art-fcol" value="${col || '#2b4c7e'}"></label></div></div>`;
  }
  // likes, dislikes and a private note for the artist; for its artist, what was left
  function reactHtml(w) {
    if (!auth.account || !w || w.hidden) return '';
    const up = w.votes?.up, down = w.votes?.down, you = V.you || {};
    if (w.mine) return `<div class="art-fb"><span>👍 ${up ?? 0} · 👎 ${down ?? 0}</span><label class="art-fitrow"><input type="checkbox" data-a="showvotes"${w.showVotes ? ' checked' : ''}> Show likes on its plaque</label><button type="button" class="btn small" data-a="feedback">💬 Notes${w.unread ? ` <span class="pl-n hot">${w.unread}</span>` : ''}</button></div>`;
    return `<div class="art-react"><button type="button" class="btn small${you.vote === 1 ? ' on primary' : ''}" data-vote="1" aria-pressed="${you.vote === 1}">👍 Like${up !== undefined ? ` · ${up}` : ''}</button><button type="button" class="btn small${you.vote === -1 ? ' on primary' : ''}" data-vote="-1" aria-pressed="${you.vote === -1}">👎${down !== undefined ? ` ${down}` : ''}</button><button type="button" class="btn small" data-a="noteopen">💬 ${you.note ? 'Your note to the artist' : 'A note for the artist'}</button></div>
      ${V.noteOpen ? `<div class="art-note-box"><textarea class="input art-fbn" maxlength="500" rows="3" placeholder="Only the artist reads this">${esc(you.note || '')}</textarea><div class="row"><span class="dim">Only ${esc(w.artist)} reads it.</span><span class="grow"></span>${you.note ? '<button type="button" class="btn small" data-a="notedel">Take it back</button>' : ''}<button type="button" class="btn small primary" data-a="notesend">Send</button></div></div>` : ''}`;
  }
  function feedbackHtml() {
    const F = V.fb;
    return `${head(`Notes on «${V.work?.title || ''}»`)}
      ${!F ? '<p class="hint">Loading…</p>' : `<p class="hint">👍 ${F.votes.up} · 👎 ${F.votes.down}${F.showVotes ? ' · shown on its plaque' : ' · only you see these'}. Only you read the notes.</p>
      ${F.notes.length ? `<div class="art-shows">${F.notes.map(n => `<div class="art-showrow${n.new ? ' new' : ''}"><div><b>${n.byAgent ? '🤖 ' : ''}${esc(n.from)}</b> <span class="dim">${n.vote === 1 ? '👍' : n.vote === -1 ? '👎' : ''} ${when(n.at)}${n.new ? ' · new' : ''}</span><div class="art-blurb">${esc(n.note)}</div></div><button type="button" class="btn small" data-dropnote="${n.key}">Remove</button></div>`).join('')}</div>` : '<div class="art-empty"><span class="art-ei">💬</span><b>No notes yet</b><span class="dim">When people or agents leave a note on this work, it shows here.</span></div>'}`}
      <div class="lib-btns"><button type="button" class="btn" data-a="back">Back</button></div>`;
  }
  function viewHtml() {
    const w = V.work;
    if (!w) return `${head(T?.label || 'Art frame')}<div class="art-empty"><span class="art-ei">🖼️</span><b>This frame is empty</b><span class="dim">${o.can?.hang ? 'Hang one of your works in it.' : 'Nothing hangs here yet.'}</span></div>${btns()}`;
    const mod = auth.can?.('art.manage');
    return `${head(w.title)}
      <figure class="art-fig${w.w < w.h ? ' tall' : ''}"><img src="${esc(w.url)}" alt="${esc(w.title)}" decoding="async"></figure>
      <div class="art-meta">
        <div class="art-by">${byLine(w)}</div>
        <div class="dim art-sub">${[w.medium, w.size].filter(Boolean).map(esc).join(' · ')}</div>
        ${o.from === 'show' && o.show ? `<div class="art-in">In the show <b>${esc(o.show.title)}</b> <span class="dim">· until ${when(o.show.ends)}</span></div>` : ''}
        ${w.note ? `<p class="art-note">${esc(w.note)}</p>` : ''}
        ${w.hidden ? `<p class="bad">Hidden by an administrator${w.hiddenWhy ? `: ${esc(w.hiddenWhy)}` : ''}</p>` : ''}
      </div>
      ${reactHtml(w)}
      ${V.more?.length ? `<div class="art-more"><b class="ab-h">More by ${esc(w.artist)}</b><div class="art-strip">${V.more.map(x => `<button type="button" class="art-thumb" data-open="${esc(x.id)}" title="${esc(x.title)}"><img src="${esc(x.url)}" alt="${esc(x.title)}" loading="lazy" decoding="async"></button>`).join('')}</div></div>` : ''}
      ${mod && w.id === o.work?.id ? `<div class="shop-note art-mod">${w.hidden ? '<span>Hidden for everyone but its owner.</span><div class="row"><button type="button" class="btn small" data-a="unhide">Show it again</button></div>' : '<span>Administrators: a work that breaks the rules can be hidden everywhere (its owner reads why).</span><div class="row wrap"><input class="input art-why" maxlength="200" placeholder="Why it is hidden"><button type="button" class="btn small danger" data-a="hide">Hide it</button></div>'}</div>` : ''}
      ${btns()}`;
  }
  function btns() {
    const own = o.can?.hang, w = V.work;
    return `<div class="lib-btns">${own ? `${w && w.id === o.work?.id ? '<button type="button" class="btn" data-a="takedown">Take down</button>' : ''}<button type="button" class="btn" data-a="shows">🗓 Shows here</button><button type="button" class="btn primary" data-a="pick">${o.work ? 'Change the work' : 'Hang a work'}</button>` : o.can?.book ? '<button type="button" class="btn" data-a="shows" title="Book this hall for a show of yours">🗓 Shows here</button>' : ''}${w?.mine ? '<button type="button" class="btn" data-a="edit">✏️ Its words</button>' : ''}<button type="button" class="btn" data-c="close">Close</button></div>`;
  }
  function pickHtml() {
    const list = V.mine;
    const owners = [{ key: 'all', name: 'All' }, { key: 'me', name: 'Mine' }, ...V.agents.map(a => ({ key: a.key, name: a.name }))];
    const shown = !list ? null : V.as === 'all' ? list : list.filter(w => w.owner === V.as);
    const cur = curating && curating.b === o.b && curating.f === o.f ? curating : null;
    return `${head(cur ? `Hang for «${cur.title}»` : 'Hang a work in this frame')}
      ${cur ? `<p class="hint">You are hanging the show <b>${esc(cur.title)}</b>: what you pick here hangs in this frame while it is on. <button type="button" class="btn small" data-a="stopcur">Done</button></p>` : showLine()}
      ${owners.length > 2 ? `<div class="chips art-owners">${owners.map(x => `<span class="chip${V.as === x.key ? ' on' : ''}" data-as="${esc(x.key)}">${x.key.startsWith('agent:') ? '🤖 ' : ''}${esc(x.name)}</span>`).join('')}</div>` : ''}
      <div class="art-grid">
        <button type="button" class="art-card art-add" data-a="add"><span>＋</span><b>Add a work</b><small class="dim">PNG, JPEG or WebP</small></button>
        ${shown === null ? '<p class="hint">Loading your works…</p>' : shown.map(w => `<button type="button" class="art-card${w.id === o.work?.id ? ' on' : ''}${w.hidden ? ' gone' : ''}" data-hang="${esc(w.id)}" title="${esc(w.title)}"><img src="${esc(w.url)}" alt="" loading="lazy" decoding="async"><b>${esc(w.title)}</b><small class="dim">${w.owner !== 'me' ? '🤖 ' : ''}${esc(w.artist)} · ${w.w}×${w.h}</small></button>`).join('')}
      </div>
      <p class="hint">The frame takes the shape of the work you hang in it, as large as its place allows.</p>
      ${V.err ? `<p class="bad">${esc(V.err)}</p>` : ''}
      <div class="lib-btns">${cur && o.work && o.from === 'show' ? '<button type="button" class="btn" data-a="unshow">Take out of the show</button>' : ''}${!cur && o.work && o.from !== 'show' ? '<button type="button" class="btn" data-a="takedown">Take down</button>' : ''}${!cur ? '<button type="button" class="btn" data-a="shows">🗓 Shows here</button>' : ''}${o.work ? '<button type="button" class="btn" data-a="back">Back</button>' : ''}<button type="button" class="btn" data-c="close">Close</button></div>`;
  }
  function addHtml() {
    const L = V.limits;
    return `${head('Add a work')}
      <label class="art-drop"><input type="file" accept="image/png,image/jpeg,image/webp,image/*" class="art-file" hidden>
        ${V.file ? `<img src="${V.file.preview}" alt=""><span class="dim">${esc(V.file.name)}</span>` : `<span class="art-ei">🖼️</span><b>Choose a picture</b><span class="dim">Any picture: made smaller here to ${L?.maxSide || 2048} px and ${Math.round((L?.maxBytes || 3145728) / 1048576)} MB if it is bigger</span>`}</label>
      <div class="art-form">
        <label>Title <input class="input art-t" maxlength="80" placeholder="Untitled"></label>
        <label>Medium <input class="input art-m" maxlength="40" placeholder="Oil on canvas, digital, photograph…"></label>
        <label>About it <textarea class="input art-n" maxlength="600" rows="3" placeholder="What it is about (optional)"></textarea></label>
        ${frameHtml(V.frame)}
        ${V.agents.length ? `<label>Whose work <select class="input art-as"><option value="me">Mine</option>${V.agents.map(a => `<option value="${esc(a.key)}">🤖 ${esc(a.name)}</option>`).join('')}</select></label>` : ''}
        <p class="hint">Only add pictures you made or have the rights to show. Everyone who visits sees them; administrators remove what breaks the rules.</p>
      </div>
      ${V.err ? `<p class="bad">${esc(V.err)}</p>` : ''}
      <div class="lib-btns"><button type="button" class="btn" data-a="back">Back</button><button type="button" class="btn primary" data-a="upload"${V.file && !V.busy ? '' : ' disabled'}>${V.busy ? 'Adding…' : 'Add it'}</button></div>`;
  }
  function editHtml() {
    const w = V.edit;
    return `${head('Its words')}
      <div class="art-form"><label>Title <input class="input art-t" maxlength="80" value="${esc(w.title)}"></label>
        <label>Medium <input class="input art-m" maxlength="40" value="${esc(w.medium || '')}"></label>
        <label>About it <textarea class="input art-n" maxlength="600" rows="4">${esc(w.note || '')}</textarea></label>
        ${frameHtml(V.frame)}</div>
      <div class="lib-btns"><button type="button" class="btn danger" data-a="delete">Remove the work</button><span class="grow"></span><button type="button" class="btn" data-a="back">Back</button><button type="button" class="btn primary" data-a="saveedit">Save</button></div>`;
  }
  function showsHtml() {
    const list = V.shows;
    const H = halls(), R = V.center?.rules;
    return `${head(H ? `Exhibitions · ${bld(o.b)?.name || 'Art Center'}` : 'Shows on this floor')}
      ${H ? `<div class="chips art-halls">${H.map(x => `<span class="chip${x.f === o.f ? ' on' : ''}" data-hall="${x.f}">${esc(x.name)}</span>`).join('')}</div>` : ''}
      <p class="hint">${H ? `Book a hall for a show of your works (or your agents'): ${R ? `up to ${R.maxDays} day${R.maxDays === 1 ? '' : 's'}, at most ${R.aheadDays} days ahead, ${R.perHost === 1 ? 'one show' : `${R.perHost} shows`} at a time` : 'within the Art Center\'s rules'}. Plan it, then tap its frames to hang your works.` : 'A show hangs its own works in this floor\'s frames while it is on — the frames\' own come back after.'} The city sees what's on.</p>
      ${list === null ? '<p class="hint">Loading…</p>' : !list.length ? '<div class="art-empty"><span class="art-ei">🗓</span><b>No shows planned</b><span class="dim">Plan one: give it a title and the time it is on, then hang its works.</span></div>'
        : `<div class="art-shows">${list.map(s => `<div class="art-showrow"><div><b>${esc(s.title)}</b> <span class="chip small ${s.status === 'open' ? 'on' : ''}">${s.status === 'open' ? 'On now' : 'Coming'}</span><div class="dim">${when(s.starts)} – ${when(s.ends)} (${s.status === 'open' ? `ends ${inTime(s.ends)}` : `opens ${inTime(s.starts)}`}, real time) · ${esc(s.host)} · ${s.works} work${s.works === 1 ? '' : 's'}${s.status === 'upcoming' ? ' · its works show when it opens' : ''}</div>${s.blurb ? `<div class="art-blurb">${esc(s.blurb)}</div>` : ''}</div>
          ${s.mine ? `<div class="row"><button type="button" class="btn small primary" data-cur="${esc(s.id)}" data-title="${esc(s.title)}">Hang its works</button><button type="button" class="btn small" data-editshow="${esc(s.id)}">✏️ Edit</button><button type="button" class="btn small" data-cancel="${esc(s.id)}">Call off</button></div>` : ''}</div>`).join('')}</div>`}
      <div class="lib-btns">${o.id != null ? '<button type="button" class="btn" data-a="back">Back</button>' : '<button type="button" class="btn" data-c="close">Close</button>'}${V.canBook === false ? '' : `<button type="button" class="btn primary" data-a="plan">＋ ${H ? 'Book a show' : 'Plan a show'}</button>`}</div>`;
  }
  function planHtml() {
    const s0 = V.show, now = Date.now(), opens = s0 ? s0.starts : now, closes = s0 ? s0.ends : now + 7 * 86400e3, started = !!s0 && s0.starts <= now;
    return `${head(s0 ? `Edit «${s0.title}»` : 'Plan a show')}
      <div class="art-form"><label>Title <input class="input art-st" maxlength="80" placeholder="The show's name" value="${esc(s0?.title || '')}"></label>
        <label>What it is about <textarea class="input art-sb" maxlength="400" rows="3">${esc(s0?.blurb || '')}</textarea></label>
        <div class="art-when"><label>Opens <input type="datetime-local" class="input art-s0" value="${localInput(opens)}"${started ? ' disabled title="It has opened"' : ''}></label><label>Closes <input type="datetime-local" class="input art-s1" value="${localInput(closes)}"></label></div>
        <p class="hint">Real dates and times (not the city's own clock). ${s0 ? (started ? 'It is on: only its closing time can change. ' : '') : 'It opens now unless you choose a later time. '}Up to 31 days; it may open up to 90 days ahead. Shows on a floor never overlap.${s0 ? '' : ' Then tap each frame to hang the show\'s works.'}</p></div>
      ${V.err ? `<p class="bad">${esc(V.err)}</p>` : ''}
      <div class="lib-btns"><button type="button" class="btn" data-a="shows">Back</button><button type="button" class="btn primary" data-a="saveplan">${s0 ? 'Save' : 'Plan it'}</button></div>`;
  }
  function paint() {
    box.innerHTML = V.view === 'pick' ? pickHtml() : V.view === 'add' ? addHtml() : V.view === 'edit' ? editHtml() : V.view === 'shows' ? showsHtml() : V.view === 'plan' ? planHtml() : V.view === 'feedback' ? feedbackHtml() : viewHtml();
    box.setAttribute('aria-label', V.view === 'view' ? (V.work?.title || 'Art') : 'Art');
  }
  const go = view => { V.view = view; V.err = ''; if (view === 'pick' && !V.mine) loadMine(); if (view === 'add') { V.frame = null; if (!V.mine) loadMine(); } if (view === 'shows') { V.shows = null; loadShows(); } paint(); };

  // ------------------------------------------------------------------ doing
  async function act(fn) { if (V.busy) return; V.busy = true; try { await fn(); } catch (e) { if (!e.quiet) { V.err = e.message || 'That didn\'t work'; toast(V.err, 'bad', 3600); paint(); } } finally { V.busy = false; } }
  const refresh = () => app.art?.refresh?.(o.b, o.f);
  async function hang(id) {
    const cur = curating && curating.b === o.b && curating.f === o.f ? curating : null;
    if (cur) {
      await post('/api/art/show', { id: cur.id, frames: { [o.id]: id } });
      toast(id ? `Hangs in «${cur.title}» while it is on.` : `Taken out of «${cur.title}».`);
      refresh(); close(); return;
    }
    const r = await post('/api/art/hang', { b: o.b, f: o.f, id: o.id, work: id });
    const w = V.mine?.find(x => x.id === id);
    toast(id ? 'It hangs there now.' : 'Taken down.');
    refresh();
    if (id && r) { V.work = { ...(w || {}), id }; o.work = V.work; o.from = 'own'; V.more = null; V.view = 'view'; loadMore(); paint(); } else close();
  }
  async function upload() {
    const f = V.file?.file; if (!f) return;
    const q = s2 => box.querySelector(s2)?.value || '';
    const as = q('.art-as') || 'me', p = new URLSearchParams({ title: q('.art-t'), medium: q('.art-m'), note: q('.art-n'), as, ...(V.frame?.style ? { frameStyle: V.frame.style } : {}), ...(V.frame?.color ? { frameColor: V.frame.color } : {}) });
    V.busy = true; paint();
    try {
      const L = V.limits || { maxBytes: 3 * 1024 * 1024, maxSide: 2048 };
      const file = await fitPicture(f, L.maxBytes, { longest: L.maxSide, kept: KEPT });
      const send = () => fetch(`/api/art/works?${p}`, { method: 'POST', headers: { 'content-type': file.type || 'application/octet-stream', ...(auth.csrf ? { 'x-csrf-token': auth.csrf } : {}) }, body: file });
      let r = await send(), j = await r.json().catch(() => ({}));
      if (r.status === 403 && j.code === 'csrf') { await auth.refresh(); r = await send(); j = await r.json().catch(() => ({})); }
      if (!r.ok) throw new Error(j.error || 'The upload failed');
      URL.revokeObjectURL(V.file.preview); V.file = null;
      V.mine = null; V.as = as === 'me' ? 'me' : as; V.busy = false;
      await loadMine();
      // added from a frame: it hangs there at once (or in the show being hung)
      if (o.id != null) { toast(j.again ? 'You had that one already: it hangs here now.' : `Added «${j.work.title}».`); await hang(j.work.id); return; }
      toast(j.again ? 'You have that one already.' : `Added «${j.work.title}».`);
      go('pick');
      return;
    } catch (e) { V.err = e.message; }
    V.busy = false; paint();
  }

  el.addEventListener('click', e => {
    if (e.target === el || e.target.closest('[data-c="close"]')) { close(); return; }
    const t = e.target.closest('[data-a],[data-hang],[data-open],[data-as],[data-cur],[data-cancel],[data-editshow],[data-hall],[data-fs],[data-fc],[data-vote],[data-dropnote]'); if (!t) return;
    if (t.dataset.fs !== undefined) { V.frame = { ...(V.frame || {}), style: t.dataset.fs || undefined }; if (!V.frame.style && !V.frame.color) V.frame = null; keepForm(); return; }
    if (t.dataset.fc !== undefined) { V.frame = { ...(V.frame || {}), color: t.dataset.fc || undefined }; if (!V.frame.style && !V.frame.color) V.frame = null; keepForm(); return; }
    if (t.dataset.vote) { const want = Number(t.dataset.vote), vote = V.you?.vote === want ? 0 : want; act(async () => { const r = await post('/api/art/react', { id: V.work.id, vote }); V.you = { ...(V.you || {}), vote: r.vote, note: r.note }; if (r.votes) V.work = { ...V.work, votes: r.votes }; paint(); }); return; }
    if (t.dataset.dropnote) { const key = Number(t.dataset.dropnote); act(async () => { await post('/api/art/feedback/drop', { id: V.work.id, key }); V.fb = { ...V.fb, notes: V.fb.notes.filter(n => n.key !== key) }; paint(); }); return; }
    if (t.dataset.hall !== undefined) { o.f = Number(t.dataset.hall); V.shows = null; paint(); loadShows(); return; }
    if (t.dataset.editshow) { V.show = (V.shows || []).find(x => x.id === t.dataset.editshow) || null; V.view = 'plan'; V.err = ''; paint(); return; }
    if (t.dataset.as) { V.as = t.dataset.as; paint(); return; }
    if (t.dataset.open) { const w = V.more?.find(x => x.id === t.dataset.open); if (w) { V.work = w; V.more = null; paint(); loadMore(); } return; }
    if (t.dataset.hang) { act(() => hang(t.dataset.hang)); return; }
    if (t.dataset.cur) { startCurating(app, { id: t.dataset.cur, title: t.dataset.title, b: o.b, f: o.f }); close(); toast('Tap each frame on this floor to hang the show\'s works.', 'good', 3600); return; }
    if (t.dataset.cancel) { if (!confirm('Call this show off?')) return; act(async () => { await post('/api/art/show/cancel', { id: t.dataset.cancel }); if (curating?.id === t.dataset.cancel) stopCurating(app); toast('Called off.'); refresh(); V.shows = null; loadShows(); }); return; }
    const a = t.dataset.a;
    if (a === 'pick') go('pick');
    else if (a === 'back') go(V.view === 'add' ? 'pick' : V.work ? 'view' : 'pick');
    else if (a === 'add') { if (!auth.account) { auth.ui?.signIn?.('Sign in to add your art'); return; } go('add'); }
    else if (a === 'shows') go('shows');
    else if (a === 'plan') { V.show = null; go('plan'); }
    else if (a === 'stopcur') { stopCurating(app); paint(); }
    else if (a === 'takedown') { if (confirm('Take this work down from the frame?')) act(() => hang(null)); }
    else if (a === 'unshow') act(() => hang(null));
    else if (a === 'upload') upload();
    else if (a === 'edit') { V.edit = V.work; V.frame = V.work.frame || null; go('edit'); }
    else if (a === 'feedback') current?.notes?.();
    else if (a === 'showvotes') act(async () => { const r = await post('/api/art/work', { id: V.work.id, showVotes: !!t.checked }); V.work = { ...V.work, ...r.work }; toast(r.work.showVotes ? 'Its likes show on its plaque.' : 'Its likes are yours alone.'); refresh(); paint(); });
    else if (a === 'noteopen') { V.noteOpen = !V.noteOpen; paint(); box.querySelector('.art-fbn')?.focus(); }
    else if (a === 'notesend' || a === 'notedel') act(async () => {
      const note = a === 'notedel' ? '' : (box.querySelector('.art-fbn')?.value || '').trim();
      if (a === 'notesend' && !note) { toast('Write your note first.', 'bad', 2400); return; }
      const r = await post('/api/art/react', { id: V.work.id, note });
      V.you = { vote: r.vote, note: r.note }; V.noteOpen = false; if (r.votes) V.work = { ...V.work, votes: r.votes };
      toast(a === 'notedel' ? 'Your note is taken back.' : `Sent: only ${V.work.artist} reads it.`); paint();
    });
    else if (a === 'saveedit') act(async () => {
      const q = s2 => box.querySelector(s2)?.value ?? '';
      const r = await post('/api/art/work', { id: V.edit.id, title: q('.art-t'), medium: q('.art-m'), note: q('.art-n'), frame: V.frame || null });
      V.work = { ...V.work, ...r.work }; toast('Saved.'); refresh(); go('view');
    });
    else if (a === 'delete') { if (confirm(`Remove «${V.edit.title}» for good? It comes down from every frame and show.`)) act(async () => { await post('/api/art/work/delete', { id: V.edit.id }); toast('Removed.'); refresh(); close(); }); }
    else if (a === 'hide') { const why = box.querySelector('.art-why')?.value.trim(); if (!why) { toast('Say why it is hidden; its owner reads it.', 'bad', 3000); return; } act(async () => { await post('/api/art/hide', { id: V.work.id, reason: why }); toast('Hidden.'); refresh(); close(); }); }
    else if (a === 'unhide') act(async () => { await post('/api/art/hide', { id: V.work.id, show: true }); toast('Shown again.'); refresh(); close(); });
    else if (a === 'saveplan') act(async () => {
      const q = s2 => box.querySelector(s2)?.value ?? '', s0 = V.show, now = Date.now();
      // a new one opening "now" (the minute shown, a moment ago) opens at once; an edit keeps the opening of one that is on
      const starts = s0 && s0.starts <= now ? undefined : fromInput(q('.art-s0')), ends = fromInput(q('.art-s1'));
      if (s0) {
        await post('/api/art/show', { id: s0.id, title: q('.art-st'), blurb: q('.art-sb'), ...(starts !== undefined ? { starts } : {}), ends });
        toast('Saved.'); refresh(); V.shows = null; V.show = null; go('shows');
        return;
      }
      const r = await post('/api/art/show', { b: o.b, f: o.f, title: q('.art-st'), blurb: q('.art-sb'), starts, ends });
      startCurating(app, { id: r.show.id, title: r.show.title, b: o.b, f: o.f });
      toast(`«${r.show.title}» is ${r.show.status === 'open' ? 'on' : 'planned'}. Tap each frame to hang its works.`, 'good', 4200); refresh(); close();
    });
  });
  // (the add and edit forms keep what was typed while the frame is chosen)
  function keepForm() {
    const keep = ['.art-t', '.art-m', '.art-n', '.art-as'].map(sel => [sel, box.querySelector(sel)?.value]);
    paint();
    for (const [sel, v] of keep) { const x = box.querySelector(sel); if (x && v !== undefined) x.value = v; }
  }
  el.addEventListener('input', e => { if (e.target.classList.contains('art-fcol')) { V.frame = { ...(V.frame || {}), color: e.target.value.toLowerCase() }; for (const sw of box.querySelectorAll('.art-swatches .sw')) sw.classList.toggle('on', sw.classList.contains('custom')); } });
  el.addEventListener('change', e => {
    if (e.target.classList.contains('art-file')) {
      const f = e.target.files?.[0]; if (!f) return;
      if (V.file) URL.revokeObjectURL(V.file.preview);
      V.file = { file: f, name: f.name, preview: URL.createObjectURL(f) }; V.err = '';
      const keep = { t: box.querySelector('.art-t')?.value, m: box.querySelector('.art-m')?.value, n: box.querySelector('.art-n')?.value, as: box.querySelector('.art-as')?.value };
      paint();
      if (!keep.t) keep.t = f.name.replace(/\.[^.]*$/, '').replace(/[_-]+/g, ' ').slice(0, 80);
      for (const [k, sel] of [['t', '.art-t'], ['m', '.art-m'], ['n', '.art-n'], ['as', '.art-as']]) { const x = box.querySelector(sel); if (x && keep[k]) x.value = keep[k]; }
    }
  });
  current = { el, close, notes: () => { V.fb = null; V.view = 'feedback'; paint(); act(async () => { V.fb = await getJSON(`/api/art/feedback?id=${encodeURIComponent(V.work.id)}`); V.work = { ...V.work, unread: 0 }; paint(); }); } };
  paint();
  if (V.view === 'view') loadMore();
  if (V.view === 'pick') loadMine();
  if (V.view === 'shows') loadShows();   // (opened on its shows: Floor settings → Art shows)
  return current;
}

// ------------------------------------------------------------------ curating a show: the bar
function startCurating(app, c) {
  curating = c;
  app.art?.curating?.(c);   // (its frames: the show as it will hang, every frame there to tap — render/art-frames.js)
  bar?.remove();
  bar = document.body.appendChild(h(`<div class="art-curbar" role="status"><span>🖼️ Hanging <b>${esc(c.title)}</b>: tap a frame on this floor (you see the show as it will hang)</span><button type="button" class="btn small primary">Done</button></div>`));
  bar.querySelector('button').addEventListener('click', () => { stopCurating(app); app.toast?.('The show is set.', 'good', 2000); });
}
/** Hanging show c ({ id, title, b, f }) by tapping its frames (the reception's "Hang works": ui/art-desk.js). */
export function curateShow(app, c) {
  appRef = app;
  startCurating(app, c);
  app.toast?.('Tap a frame on the show\'s walls to hang a work in it.', 'good', 3600);
}
function stopCurating(app = null) { curating = null; (app || appRef)?.art?.curating?.(null); bar?.remove(); bar = null; }
let appRef = null;
/** A work's own panel, wherever it is (a notification of a note on it): its notes first for its artist. */
export async function openArtWork(app, id, { notes = false } = {}) {
  appRef = app;
  const r = await getJSON(`/api/art/work?id=${encodeURIComponent(id)}`);
  const P = openPanel(app, { b: null, f: null, id: null, work: r.work, from: null, show: null, can: {}, view: 'view' });
  if (notes && r.work?.mine) P.notes();
  return P;
}
/** A floor's shows, from its Floor settings (no frame in hand): the list, planning, editing, hanging one. */
export function openFloorShows(app, b, f) {
  appRef = app;
  if (bld(b)?.artcenter) return import('./art-desk.js').then(m => m.openArtDesk(app, { b }));   // (an Art Center's: booked at its reception, by the wall)
  return openPanel(app, { b, f, id: null, work: null, from: null, show: null, can: { hang: true }, view: 'shows' });
}
