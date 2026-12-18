// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Metadata only. Do not return process output, file contents, patches or worktree roots.
import { describeTarget, safePath, validId } from './workspace.js';

export async function inspectSession(link, params) {
  const { key, agentId, section, path = '', search = '' } = params;
  const bad = () => { throw Object.assign(new Error('Choose a session and a relative folder.'), { code: 'bad_request' }); };
  if (!safePath(path,true) || typeof search !== 'string' || search.length > 100 || /[\u0000-\u001f]/.test(search)) bad();
  const info = await describeTarget(link, params);
  const target = { sessionKey:key, agentId };
  let data, list, row, notice, truncated;
  switch (section) {
    case 'processes':
      data = await link.request('sessions.processes.list', { key, agentId });
      if (data.sessionId && data.sessionId !== info.sessionId) bad();
      list = data.processes;
      row = p => ({ name:p.name, detail:[p.status, p.exitCode != null ? 'Exit ' + p.exitCode : '',
        p.startedAt ? Math.max(0, Math.floor(((p.endedAt || Date.now()) - p.startedAt) / 1000)) + ' s' : ''].filter(Boolean).join(' · '),
        ...(data.sessionId && p.canStop === true && p.status === 'running' && validId(p.processId) && validId(p.instanceId)
          ? { processId:p.processId, instanceId:p.instanceId } : {}) });
      break;
    case 'files': {
      // Even at the root, path must be supplied: top-level files are recent activity, not a directory tree.
      data = await link.request('sessions.files.list', { ...target, path, ...(search ? { search } : {}) });
      const folder = data.browser || data;
      if (folder.path != null && folder.path !== path) bad();
      const entries = Array.isArray(folder.entries) ? folder.entries : [];
      list = entries.filter(f => safePath(f?.path) && (!path || f.path.startsWith(path + '/')) && ['file','directory'].includes(f.kind));
      truncated = !!folder.truncated;
      if (!Array.isArray(folder.entries)) notice = 'This gateway did not provide a workspace directory.';
      else if (entries.length > list.length) notice = 'Hidden and protected paths are omitted.';
      row = f => ({ name:search ? f.path : f.path.split('/').at(-1), path:f.path, directory:f.kind === 'directory',
        detail:[f.kind, f.sessionKind, Number.isFinite(f.size) ? f.size.toLocaleString() + ' B' : ''].filter(Boolean).join(' · ') });
      break;
    }
    case 'changes':
      data = await link.request('sessions.diff', { ...target, summaryOnly:true });
      list = data.files?.filter(f => safePath(f.path));
      notice = data.computing ? 'Calculating changes. Select Changes again in a moment.' :
        data.unavailableReason ? 'No repository diff available.' : `+${data.additions || 0} / −${data.deletions || 0}${list?.length ? '' : ' · summary'}`;
      row = f => ({ name:f.path, path:f.path, detail:f.status || f.kind || 'Changed' });
      break;
    case 'branches':
      data = await link.request('sessions.branches.list', target);
      list = data.branches;
      row = b => ({ name:b.headline || b.label || b.title || 'Branch', detail:[b.active || b.isActive ? 'Active' : 'Branch',
        Number.isInteger(b.messageCount) ? b.messageCount + ' messages' : ''].filter(Boolean).join(' · ') });
      break;
    case 'publication': {
      data = await link.request('sessions.github.readiness', target);
      if (data?.policy?.read !== 'admitted') bad();
      const human = value => String(value || 'Unknown').replace(/[_-]/g, ' ');
      list = [
        { name:'Workspace', detail:human(data.custody?.kind) + (data.custody?.source ? ' · ' + human(data.custody.source) : '') },
        { name:'Publication target', detail:human(data.target?.kind) + (data.target?.freshness ? ' · ' + human(data.target.freshness) : '') },
        { name:'Publication request', detail:human(data.request?.receipt?.status || data.request?.kind) },
      ];
      notice = 'Read-only status. This does not verify sign-in, write access, checks or mergeability.';
      row = x => x;
      break;
    }
    default: bad();
  }
  if (!Array.isArray(list) || (data.sessionKey && data.sessionKey !== key)) throw new Error('Gateway did not return this session’s data.');
  return { rows:list.slice(0,250).map(row), notice, truncated:!!(truncated || data.truncated || list.length > 250) };
}
