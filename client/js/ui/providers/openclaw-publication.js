// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import { esc } from '../../core/util.js';

const safe = value => esc(String(value ?? ''));
const note = text => `<p class="hint">${safe(text)}</p>`;
const error = e => `<p class="op-err" role="alert">${safe(e.message)}</p>`;
const row = (label, value) => `<div><div class="op-main"><strong>${safe(label)}</strong><small>${safe(value)}</small></div></div>`;
const messages = {
  requested:'Request accepted. Publication is not confirmed. Check this ID again instead of resubmitting.',
  publishing:'Publishing. Check this ID again instead of resubmitting.',
  published:'Published. This receipt does not verify current checks or merge status.',
  failed:'The request failed. Check GitHub for any changes before trying again in OpenClaw.',
};

function receipt(r) {
  if (r.status === 'none') return note('No shared publication found for this session.');
  if (!r.requestId || !Object.hasOwn(messages, r.status)) throw new Error('Publication status unavailable.');
  let details = row('Request ID', r.requestId);
  if (r.effect) details += row(r.effect.kind === 'push' ? 'Push' : 'Pull request', r.effect.status === 'observed' ? 'Observed by OpenClaw' : 'Dispatched, not confirmed');
  for (const [label,field] of [['Repository','repository'],['Branch','branch'],['Head commit','headCommit']])
    if (r[field]) details += row(label,r[field]);
  const pr = Number.isSafeInteger(r.number) && r.number > 0 && /^[\w-]+\/[\w.-]+$/.test(r.repository)
    ? `<a class="btn small" href="https://github.com/${safe(r.repository)}/pull/${r.number}" target="_blank" rel="noopener noreferrer">Open PR #${r.number} ↗</a>` : '';
  return note(messages[r.status]) + `<div class="oc-ws-list">${details}</div>${pr}`;
}

export async function publicationPanel(host, ctx, session) {
  const target = { key:session.key, agentId:session.agentId, sessionId:session.sessionId,
    ...(session.lifecycleRevision ? { revision:session.lifecycleRevision } : {}) };
  const full = ctx.access === 'full' && session.sessionId && session.key.startsWith('agent:' + session.agentId + ':') &&
    ctx.supports('sessions.describe') && ctx.supports('sessions.github.readiness') &&
    (!Array.isArray(ctx.gateway?.scopes) || ctx.gateway.scopes.includes('operator.admin'));
  host.innerHTML = '<section class="oc-workspace"></section>';
  const node = host.firstElementChild;
  node.onclick = e => e.stopPropagation();
  node.innerHTML = `<header><b>GitHub</b><button class="btn small" type="button" data-ws="refresh">Refresh overview</button></header>
    <div aria-live="polite" class="oc-overview"></div>
    ${full ? `<h4 class="ap-h">Shared publication</h4>
      <form class="oc-browse">
        <button type="button" class="btn small" data-ws="latest">Latest receipt</button>
        <input class="input" required name="requestId" aria-label="Publication request ID" placeholder="Request ID" maxlength="36" autocomplete="off" spellcheck="false">
        <button type="submit" class="btn small">Check ID</button>
      </form>
      <div class="oc-receipt" aria-live="polite"></div>` : ''}
    ${note('Use OpenClaw to publish or manage pull requests. This panel only reads shared status.')}`;
  const overview = node.querySelector('.oc-overview');
  const refresh = node.querySelector('[data-ws="refresh"]');
  async function readOverview() {
    refresh.disabled = true;
    overview.innerHTML = note('Reading publication readiness…');
    try {
      const data = await ctx.call('session.inspect', { ...target, section:'publication' });
      overview.innerHTML = `<div class="oc-ws-list">${data.rows.map(r => row(r.name,r.detail)).join('')}</div>` + note(data.notice);
    } catch (e) { overview.innerHTML = error(e); }
    finally { refresh.disabled = false; }
  }
  refresh.onclick = readOverview;
  if (full) {
    const form = node.querySelector('form'), result = node.querySelector('.oc-receipt'), input = form.elements.requestId;
    async function check(requestId) {
      if (input.disabled || !node.isConnected) return;
      for (const control of form.elements) control.disabled = true;
      result.innerHTML = note('Checking receipt…');
      try {
        const r = await ctx.call('session.publishStatus', { ...target, ...(requestId ? { requestId } : {}) });
        result.innerHTML = receipt(r);
        // Keep the exact request selected even if a newer publication begins.
        if (r.requestId) input.value = r.requestId;
      } catch (e) { result.innerHTML = error(e); }
      finally { for (const control of form.elements) control.disabled = false; }
    }
    form.querySelector('[data-ws="latest"]').onclick = () => check();
    form.onsubmit = e => {
      e.preventDefault(); e.stopPropagation();
      const id = input.value.trim().toLowerCase();
      if (!id) return input.focus();
      check(id);
    };
  }
  await readOverview();
}
