// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import { esc } from '../../core/util.js';

const detail = row => [row.count + (row.count === 1 ? ' message' : ' messages'),
  row.updatedAt != null ? new Date(row.updatedAt).toLocaleString() : ''].filter(Boolean).join(' · ');

export async function branchPanel(host, ctx, session) {
  const { key, agentId, sessionId } = session;
  const target = { key, agentId, sessionId, ...(session.lifecycleRevision ? { revision:session.lifecycleRevision } : {}) };
  const canSwitch = ctx.access === 'full' && ctx.supports('sessions.branches.switch') && ctx.gateway?.scopes?.includes('operator.admin');
  host.innerHTML = '<section class="oc-workspace" aria-live="polite"><header><b>Conversation branches</b>' +
    '<button type="button" class="btn small" data-branch="refresh">Refresh</button></header>' +
    '<p class="hint" role="status"></p><div class="oc-ws-list"></div></section>';
  const node = host.firstElementChild, refresh = node.querySelector('button');
  const list = node.querySelector('.oc-ws-list'), status = node.querySelector('p');
  let busy = false;
  const mark = (message, error = false) => {
    status.className = error ? 'op-err' : 'hint';
    status.setAttribute('role', error ? 'alert' : 'status');
    status.textContent = message;
  };
  function draw(data) {
    const rows = data.rows, current = rows.find(row => row.active);
    mark(data.notice || (!rows.length ? 'No conversation branches available.' :
      rows.length === 1 ? 'Only one branch in this chat.' : 'Switching changes the history used for future replies in this chat.'));
    list.innerHTML = rows.map((row,i) => `<div><div><strong>${esc(row.name)}</strong><small>${esc(detail(row))}</small></div>
      ${row.active ? '<span class="tag">Active</span>' : canSwitch && current && row.choice ?
        `<button type="button" class="btn small" data-branch="${i}">Switch…</button>` : ''}</div>`).join('');
    list.onclick = async e => {
      const button = e.target.closest('button[data-branch]');
      const selected = button && rows[Number(button.dataset.branch)];
      if (!canSwitch || busy || !selected?.choice || selected.active || !current) return;
      busy = refresh.disabled = true;
      try {
        const label = row => row.name + ' · ' + detail(row);
        if (!await ctx.confirm({ title:'Switch conversation branch?', danger:true, yes:'Switch branch',
          rows:[{label:'Active branch', from:label(current), to:label(selected)}],
          note:'This changes the conversation in the same chat, not a Git branch. OpenClaw may cancel queued messages. Reopen the chat afterward to see the selected history.' }) || !node.isConnected) return;
        list.replaceChildren();
        mark('Switching and checking the active branch…');
        const updated = await ctx.call('session.switchBranch', { ...target, choice:selected.choice });
        if (updated.verified !== true) throw new Error('Switch not confirmed. Refresh Sessions to check the active branch.');
        if (updated.revision) session.lifecycleRevision = target.revision = updated.revision;
        if (node.isConnected) draw(updated);
        ctx.toast('Branch switched. Reopen the chat to load its history.', 'good');
      } catch (err) { mark(err.message, true); }
      finally { busy = refresh.disabled = false; }
    };
  }
  node.onclick = e => e.stopPropagation();
  refresh.onclick = async () => {
    if (busy) return;
    busy = refresh.disabled = true;
    list.replaceChildren();
    mark('Loading branches…');
    try {
      const data = await ctx.call('session.listBranches', target);
      if (node.isConnected) draw(data);
    } catch (err) { mark(err.message, true); }
    finally { busy = refresh.disabled = false; }
  };
  return refresh.onclick();
}
