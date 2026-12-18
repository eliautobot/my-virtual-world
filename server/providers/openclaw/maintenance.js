// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Read-only diagnostics. Never send stored log records, paths, namespace IDs, remote URLs or failure payloads.
const metric = v => Number.isFinite(v) && v >= 0 ? v : null;
const label = v => typeof v === 'string' && /^[a-z0-9_-]{1,50}$/i.test(v) ? v : 'unknown';
const rows = v => Array.isArray(v) ? v : [];
export async function maintenance(link, access) {
  const read = async (method, params, project) => {
    if (!link.offers(method)) return { unavailable:'Not supported by this gateway.' };
    if (method === 'update.runs.list' && (access !== 'full' || !link.grants('operator.admin')))
      return { unavailable:'Full gateway access required for update history.' };
    try {
      return project(await link.request(method, params, { timeoutMs:10000, againMs:0 }));
    } catch { return { unavailable:'Could not retrieve this report. Check access or refresh.' }; }
  };
  const [stability, backups, updates] = await Promise.all([
    read('diagnostics.stability', {limit:1}, r => {
      const s = r.summary || {};
      return { retained:metric(r.count), dropped:metric(r.dropped), maxMemory:metric(s.memory?.maxRssBytes),
        pressure:metric(s.memory?.pressureCount) ?? 0, large:metric(s.payloadLarge?.count) ?? 0,
        rejected:metric(s.payloadLarge?.rejected) ?? 0, truncated:metric(s.payloadLarge?.truncated) ?? 0 };
    }),
    read('backup.status', {}, r => {
      if (!Array.isArray(r.targets) || !Array.isArray(r.schedules)) throw new Error();
      const times = rows(r.schedules).filter(s => s.enabled && Number.isFinite(s.nextRunAtMs)).map(s=>s.nextRunAtMs);
      return { enabled:r.schedules.filter(s => s.enabled).length, total:r.schedules.length, next:times.length ? Math.min(...times) : null,
        targets:r.targets.slice(0,50).map(t => ({ kind:label(t.kind), latest:metric(t.latest?.createdAt), status:label(t.latest?.status),
          pushFailed:t.latest?.pushFailed === true, lastOK:metric(t.latestOk?.createdAt), bytes:metric(t.latest?.bytes) })) };
    }),
    read('update.runs.list', {limit:10}, r => {
      if (!Array.isArray(r.runs)) throw new Error();
      return { runs:r.runs.slice(0,10).map(x => ({ date:metric(x.updatedAtMs), status:label(x.status), phase:label(x.phase), trigger:label(x.trigger) })) };
    }),
  ]);
  return { stability, backups, updates };
}
