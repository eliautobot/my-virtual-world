// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Session details share a host. Old reads render only into their own detached view.
import { esc } from '../../core/util.js';
const safe = v => esc(String(v ?? ''));
const button = (text, op, cls = '') => `<button type="button" data-ws="${op}" class="btn small ${cls}">${safe(text)}</button>`;
const note = text => `<p class="hint">${safe(text)}</p>`;
const failed = e => `<p class="op-err" role="alert">${safe(e.message)}</p>`;
const sections = { files:'Workspace files', changes:'Changes', branches:'Branches', processes:'Background processes', publication:'GitHub' };

function showImage(panel, file, path, reload) {
  const { mimeType, content, size } = file;
  if (!/^image\/(png|jpeg|gif|webp|avif)$/.test(mimeType) || typeof content !== 'string' ||
      !Number.isSafeInteger(size) || size < 12 || size > 262144 || content.length !== 4 * Math.ceil(size / 3) ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(content)) throw new Error('Unsupported image preview.');
  panel.innerHTML = `<img decoding="async" style="display:block;max-width:100%;max-height:50vh;margin:8px auto;object-fit:contain">
    <div class="oc-buttons"><span class="hint" role="status">Opening image…</span>
      ${button('Download image','download')}${button('Reload','reload')}</div>`;
  const image = panel.querySelector('img'), status = panel.querySelector('[role=status]');
  const download = panel.querySelector('[data-ws=download]');
  panel.querySelector('[data-ws=reload]').onclick = reload;
  download.disabled = true;
  image.alt = path.split('/').at(-1);
  image.onerror = () => {
    image.remove();
    status.textContent = 'Your browser could not decode this image.';
    status.setAttribute('role','alert');
  };
  const uri = 'data:' + mimeType + ';base64,' + content;
  image.onload = () => {
    status.textContent = `${image.naturalWidth} × ${image.naturalHeight} · ${size.toLocaleString()} bytes · Read only`;
    download.disabled = false;
  };
  image.src = uri;
  // Save the exact bytes just viewed. Never follow a link from the provider.
  download.onclick = () => {
    const a = document.createElement('a');
    const stem = image.alt.replace(/\.[^.]+$/, '').replace(/[^\w -]/g, '_').trim().slice(0, 90) || 'image';
    a.download = stem + '.' + (mimeType === 'image/jpeg' ? 'jpg' : mimeType.slice(6));
    a.href = uri;
    a.click();
  };
}

export function leaveFile(root) {
  const draft = root.querySelector('.oc-editor[data-dirty="true"]');
  if (!draft) return true;
  if (draft.dataset.busy === 'true') return false;
  if (!window.confirm('Discard unsaved file edits?')) return false;
  draft.dataset.dirty = 'false';
  return true;
}
export async function workspace(host, ctx, session, section) {
  const target = { key:session.key, agentId:session.agentId, sessionId:session.sessionId,
    ...(session.lifecycleRevision ? { revision:session.lifecycleRevision } : {}) };
  const full = ctx.access === 'full' && !!session.sessionId &&
    (!Array.isArray(ctx.gateway?.scopes) || ctx.gateway.scopes.includes('operator.admin'));
  const preview = full && ctx.supports('sessions.files.get');
  const files = section === 'files', processes = section === 'processes';
  const begin = () => {
    host.innerHTML = '<section class="oc-workspace" aria-live="polite"></section>';
    const node = host.firstElementChild;
    node.onclick = e => e.stopPropagation();
    return node;
  };
  async function draw(path = '', search = '') {
    const node = begin();
    node.innerHTML = note('Loading…');
    try {
      const data = await ctx.call('session.inspect', { ...target, section, ...(files ? { path, search } : {}) });
      const rows = data.rows || [];
      node.innerHTML = `<header><b>${sections[section]}</b>${button('Refresh','refresh')}</header>
        ${files ? `<form class="oc-browse"><input class="input" aria-label="Search file names" type="search" maxlength="100" placeholder="Search file names" value="${safe(search)}">
          <button type="submit" class="btn small">Find</button>${search ? button('Clear','clear') : ''}</form>
          <div class="oc-buttons">${path ? button('‹ Up','up') + button('Root','root') : ''}<code>${safe('/'+path)}</code></div>
          ${note(preview ? 'Open text files or images up to 256 KiB. Images are read-only. Saving text requires an unchanged file and workspace.' : 'Only names are available for this connection.') }` : ''}
        ${data.notice ? note(data.notice) : ''}
        <div class="oc-ws-list">${rows.map((r,i) => {
          const open = r.directory ? button('Open folder','dir') : r.path && preview ? button('View','view') : '';
          const stop = processes && full && r.processId && r.instanceId && ctx.supports('sessions.processes.stop');
          return `<div data-i="${i}"><div><strong>${safe(r.name)}</strong><small>${safe(r.detail)}</small></div>
            ${open}${stop ? button('Stop…','stop','danger') : ''}</div>`;
        }).join('') || (data.notice ? '' : note('Nothing to show.'))}</div>
        ${data.truncated ? note(files ? 'Partial results. Narrow the search to find more files.' : 'Showing a limited preview.') : ''}`;
      const searchForm = node.querySelector('form');
      if (searchForm) searchForm.onsubmit = e => { e.preventDefault(); e.stopPropagation(); draw(path, searchForm.querySelector('input').value.trim()); };
      node.onclick = async e => {
        e.stopPropagation();
        const b = e.target.closest('button[data-ws]'), op = b?.dataset.ws;
        if (!op || b.disabled) return;
        const row = rows[Number(b.closest('[data-i]')?.dataset.i)];
        if (op === 'refresh') return draw(path,search);
        if (op === 'up') return draw(path.split('/').slice(0,-1).join('/'));
        if (op === 'root' || op === 'clear') return draw(op === 'root' ? '' : path);
        if (op === 'dir' && row.directory) return draw(row.path);
        if (op === 'view' && preview) return editor(row.path, () => draw(path, search));
        if (op !== 'stop' || !full || !row.processId) return;
        if (!await ctx.confirm({ title:'Stop this process?', rows:[{label:row.name,from:row.detail,to:'Request stop'}],
          note:'This targets only the selected background process. Work in that process may be lost. The chat is not stopped.', yes:'Request stop', danger:true }) || !node.isConnected) return;
        b.disabled = true;
        try {
          const r = await ctx.call('session.stopProcess', { ...target, processId:row.processId, instanceId:row.instanceId });
          if (r.requested !== true) throw new Error('Stop not confirmed. Check process status.');
          ctx.toast('Stop requested. Refresh to confirm the process ended.');
          if (node.isConnected) await draw();
        } catch (err) { ctx.toast(err.message, 'bad'); }
        finally { b.disabled = false; }
      };
    } catch (err) { node.innerHTML = failed(err); }
  }

  async function editor(path, back) {
    const node = begin();
    node.innerHTML = `<header>${button('‹ Back','back')}<b>${safe(path)}</b></header><div class="oc-editor"></div>`;
    const panel = node.querySelector('.oc-editor'), close = node.querySelector('[data-ws=back]');
    close.onclick = () => { if (leaveFile(panel.parentElement)) back(); };
    panel.innerHTML = note('Reading file…');
    try {
      const file = await ctx.call('session.readFile', { ...target, path });
      if (file.previewKind === 'image') return showImage(panel, file, path, () => editor(path, back));
      const canEdit = file.editable && file.stamp && ctx.supports('sessions.files.set');
      panel.innerHTML = `<textarea spellcheck="false" aria-label="File contents" readonly></textarea>
        <div class="oc-buttons">${canEdit ? button('Edit text','edit') : '<span class="hint">Read only · No verified writable revision.</span>'}
        ${button('Reload','reload')}<span class="hint" role="status"></span></div>`;
      const text = panel.querySelector('textarea'), edit = panel.querySelector('[data-ws=edit]'), reload = panel.querySelector('[data-ws=reload]');
      const status = panel.querySelector('[role=status]');
      // A textarea normalizes CRLF. Preserve the original file's newline convention.
      const crlf = file.content.includes('\r\n'), mixed = /\r(?!\n)/.test(file.content) || crlf && /(^|[^\r])\n/.test(file.content);
      text.value = file.content;
      const original = text.value;
      if (mixed && edit) { edit.disabled = true; status.textContent = 'Mixed line endings · use the native editor.'; }
      reload.onclick = () => { if (leaveFile(node)) editor(path, back); };
      if (!edit) return;
      text.oninput = () => {
        const dirty = text.value !== original;
        panel.dataset.dirty = String(dirty); edit.disabled = !dirty;
        status.textContent = dirty ? 'Unsaved' : '';
      };
      edit.onclick = async () => {
        if (text.readOnly) {
          text.readOnly = false; text.focus(); edit.textContent = 'Review & save'; edit.disabled = true; return;
        }
        const content = crlf ? text.value.replace(/\n/g,'\r\n') : text.value;
        const bytes = new TextEncoder().encode(content).length;
        if (bytes > 262144) { status.textContent = 'File exceeds 256 KiB.'; return; }
        if (!await ctx.confirm({title:'Save to the session workspace?',rows:[{label:path,from:original.split('\n').length+' lines',to:text.value.split('\n').length+' lines · '+bytes+' bytes'}],
          note:'This updates the selected workspace file. It does not publish or commit changes.', yes:'Save file'}) || !node.isConnected) return;
        panel.dataset.busy = 'true'; text.readOnly = edit.disabled = reload.disabled = close.disabled = true;
        status.textContent = 'Saving…';
        try {
          const r = await ctx.call('session.saveFile',{ ...target,path,stamp:file.stamp,content });
          if (!r.verified) throw new Error('Save not confirmed. Check the current file.');
          panel.dataset.dirty = 'false';
          ctx.toast('File saved and verified','good');
          if (node.isConnected) await editor(path, back);
        } catch (err) {
          // Keep a selectable draft. Only a fresh read can arm the next write.
          status.textContent = err.message + ' Copy your draft before reloading.';
          status.setAttribute('role','alert');
        } finally {
          panel.dataset.busy = 'false'; reload.disabled = close.disabled = false;
        }
      };
    } catch (err) { panel.innerHTML = failed(err); }
  }
  return draw();
}
