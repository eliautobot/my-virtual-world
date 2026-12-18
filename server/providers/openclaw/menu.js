// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// OpenClaw's sub-menu, the gateway side (docs/features/agent-providers.md §6): the methods its pages may call — a fixed
// list, reads and changes apart (a change is recorded by the server; the gateway checks its own scopes: operator.admin
// for its settings) — and what leaves the gateway for a page: no secret's value ever. OpenClaw marks its secret settings
// itself (the config schema's uiHints: sensitive, 204 of them in 2026.9); those, and any field named like a key, token or
// password, are shown as set or not, never their value.

// Inventory reads are for the connection manager, not the office's internal bridge.
const PANEL_READ = ['cron.status', 'cron.runs', 'approval.history', 'plugin.approval.list', 'sessions.describe',
  'sessions.search', 'usage.status', 'usage.cost', 'node.list', 'device.pair.list', 'diagnostics.capabilities', 'memory.status'];
/** What the sub-menu reads. */
export const MENU_READ = Object.freeze(['system.info', 'update.status', 'agents.list', 'models.list', 'models.authStatus', 'skills.status', 'tools.effective', 'tools.catalog',
  'plugins.list', 'plugins.inspect', 'cron.list', 'cron.get', 'channels.status', 'exec.approvals.get', 'exec.approval.list', 'exec.approval.grants.list', 'sessions.list', 'config.get', 'config.schema.lookup',
  'settings.outline', ...PANEL_READ]);
/** What it changes. */
export const MENU_WRITE = Object.freeze(['agents.create', 'agents.update', 'agents.delete', 'skills.update', 'plugins.setEnabled', 'cron.add', 'cron.update', 'cron.run', 'cron.remove',
  'exec.approvals.set', 'exec.approval.resolve', 'plugin.approval.resolve', 'exec.approval.grants.revoke', 'sessions.patch', 'sessions.delete', 'config.patch']);
// These UI operations run through validating handlers, not direct gateway RPCs.
// The World checks this entire set for recent-password and audit requirements.
export const ADAPTER_WRITE = Object.freeze([...MENU_WRITE, 'session.saveFile', 'session.stopProcess',
  'session.switchBranch', 'project.register', 'project.rename', 'project.move', 'profile.rename']);

const NAMED_SECRET = /(token|secret|password|passphrase|api[_-]?key|private[_-]?key|credential|authorization|cookie)s?$/i;
const protectedValue = v => v === '__OPENCLAW_REDACTED__' || v?.secret === true;
// Match segments, not strings: a provider name can itself contain dots. [] marks an array in a hint.
const matcher = p => new RegExp('^' + p.replaceAll('[]', '.*').split('.').map(s =>
  s === '*' ? '[^.]+' : s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\.') + '$');

/** Keep all entries of an editable array. A truncated list must never become a replacement patch. */
export function redact(value, sensitive = [], path = '', full = false) {
  const key = path.split('.').pop();
  const env = /^env\.(?!shellEnv(?:\.|$)|vars$)/.test(path) || /\.env\.[^.]+$/i.test(path);
  const section = path === 'secrets' && full && value && typeof value === 'object' && !Array.isArray(value);
  const named = !section && NAMED_SECRET.test(key) && !['number', 'boolean'].includes(typeof value);
  const secret = path && (sensitive.some(r => r.test(path)) || named || env || /(?:^|\.)headers\.[^.]+$/i.test(path));
  if (protectedValue(value) || (secret && value != null)) {
    return { secret: true, set: value?.secret === true ? !!value.set : value !== '' };
  }
  const next = (k, v) => redact(v, sensitive, path ? path + '.' + k.replaceAll('.', '_') : k, full);
  if (Array.isArray(value)) return (full ? value : value.slice(0, 500)).map((v, i) => next(String(i), v));
  if (value && typeof value === 'object') {
    const entries = Object.entries(value);
    return Object.fromEntries((full ? entries : entries.slice(0, 2000)).map(([k, v]) => [k, next(k, v)]));
  }
  return value;
}

const fail = (message, code = 'invalid') => { throw Object.assign(new Error(message), { code }); };
const unsafeKey = k => !k || ['__proto__', 'prototype', 'constructor'].includes(k) || /[\u0000-\u001f]/.test(k);
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
function validatePatch(p) {
  if (typeof p.baseHash !== 'string' || !p.baseHash.trim()) fail('Read the current settings revision before saving.');
  let patch;
  try { if (typeof p.raw === 'string') patch = JSON.parse(p.raw); } catch { fail('Settings require valid JSON.'); }
  if (!record(patch) || !Object.keys(patch).length) fail('No settings to save.');
  const arrays = new Set();
  function visit(value, path, depth) {
    if (depth > 64 || protectedValue(value) || typeof value === 'number' && !Number.isFinite(value)) fail('Unsafe or masked setting in the draft.');
    if (Array.isArray(value) || value === null) arrays.add(path);
    if (!value || typeof value !== 'object') return;
    for (const [k, v] of Object.entries(value)) {
      if (unsafeKey(k)) fail('Invalid settings key.');
      visit(v, path ? path + '.' + k : k, depth + 1);
    }
  }
  visit(patch, '', 0);
  if (p.replacePaths !== undefined && (!Array.isArray(p.replacePaths) || p.replacePaths.some(k => !arrays.has(k)))) {
    fail('Array replacements must match exact edited lists.');
  }
  return { raw: JSON.stringify(patch), baseHash: p.baseHash, note: 'My Virtual World',
    ...(p.replacePaths?.length ? { replacePaths: [...new Set(p.replacePaths)] } : {}) };
}

async function patchSettings(link, params) {
  if (link.grants && !link.grants('operator.admin')) fail('Full access is required to edit settings.', 'forbidden');
  const patch = validatePatch(params);
  let out;
  try { out = await link.request('config.patch', patch, { timeoutMs: 30000 }); }
  catch (err) {
    // Gateway validation errors can echo submitted values. Return a safe, actionable category only.
    if (err.details?.persistedConfig) fail('Saved, but the gateway could not confirm application. Check the active revision.', 'persisted');
    if (/changed since|baseHash|conflict|stale/i.test(err.message)) fail('Settings changed elsewhere. Reload before saving.', 'conflict');
    if (/read.?only|nix mode/i.test(err.message)) fail('This gateway does not allow settings writes.', 'forbidden');
    if (/scope|admin|forbidden|permission/i.test(err.message)) fail('OpenClaw denied this change. Check Full access.', 'forbidden');
    if (/invalid|validation|replacePaths/i.test(err.message)) fail('OpenClaw rejected the draft. Check field types, required values and list replacements.', 'invalid');
    fail('OpenClaw did not confirm this save. Reload to check before trying again.', 'unconfirmed');
  }
  if (!out?.ok) fail('OpenClaw did not confirm this save. Reload to check before trying again.', 'unconfirmed');
  link.schemaCache = null;
  const { ok, hash, changedPaths, restartPending, billingRouteWarnings } = out;
  return { ok, hash, changedPaths, restartPending, billingRouteWarnings };
}

function inventory(out) {
  const safe = ({ deviceId, displayName, platform, clientId, role, roles, scopes, createdAtMs, approvedAtMs, ts }) =>
    ({ deviceId, displayName, platform, clientId, role, roles, scopes, createdAtMs, approvedAtMs, ts });
  return { pending: (out?.pending || []).map(safe), paired: (out?.paired || []).map(safe) };
}

/** The menu's call to the gateway: only a listed method; what it answers, without a secret's value. */
export async function menuCall(link, method, params = {}) {
  if (!MENU_READ.includes(method) && !MENU_WRITE.includes(method)) throw Object.assign(new Error(method + " is not in OpenClaw's sub-menu"), { code: 'unsupported' });
  if (method === 'settings.outline') {
    if (params?.refresh === true) link.schemaCache = null;
    return outline(link);
  }
  if (method === 'config.patch') return patchSettings(link, params);
  if (method === 'device.pair.list' && link.grants && !link.grants('operator.pairing') && !link.grants('operator.admin')) fail('Pairing access required.', 'forbidden');
  const out = await link.request(method, params || {}, { timeoutMs: 30000, ...(MENU_WRITE.includes(method) ? { againMs:0 } : {}) });
  if (method === 'device.pair.list') return inventory(out);
  if (method === 'config.schema.lookup') {
    const path = out?.path || params.path || '';
    return out?.schema ? { ...out, schema: formSchema(out.schema, {}, path, !!out.hint?.sensitive) } : out;
  }
  if (method === 'plugins.inspect') return inspected(out);
  if (method === 'plugins.setEnabled') link.schemaCache = null;
  if (method === 'config.get') {
    const { matchers } = await schema(link);
    const { hash, valid, exists, configRevisionHash, appliedConfigHash } = out || {};
    const paths = list => (Array.isArray(list) ? list : []).map(item => ({ path: String(item?.path ?? '') }));
    // Return authored paths, never raw source or the unredacted parsed snapshot.
    const configured = [];
    function mark(obj, path = []) {
      if (!record(obj)) return;
      for (const [key, value] of Object.entries(obj)) {
        const parts = [...path, key];
        configured.push(parts);
        mark(value, parts);
      }
    }
    mark(out?.sourceConfig || out?.parsed || out?.config);
    return { config: redact(out?.config, matchers, '', true), configured, hash, valid, exists, configRevisionHash, appliedConfigHash,
      issues: paths(out?.issues), warnings: paths(out?.warnings), path: out?.path };
  }
  return redact(out, []);
}

/** A plugin as switching it on needs it: what it declares (its tools, providers, channels, hooks, MCP servers…) and is
 *  granted, which credentials it needs (set or not, never their value), and OpenClaw's review token — not a credential:
 *  it names this inspection, so switching on agrees to exactly what was shown (the gateway checks it against a fresh one).
 *  Nothing else (its readme, its files). */
function inspected(out) {
  const o = out || {};
  return { plugin: redact(o.plugin), declared: redact(o.declared), grants: redact(o.grants), components: redact(o.components),
    credentials: (Array.isArray(o.credentials) ? o.credentials : []).slice(0, 50).map(c => ({ label: String(c.label || ''), status: c.status, required: !!c.requiresCredential })),
    reviewToken: typeof o.reviewToken === 'string' ? o.reviewToken.slice(0, 256) : null };
}

/** The settings' sections (OpenClaw's own: label, group, order, help, documentation), and its secret paths — read once
 *  per gateway version from its config schema. */
async function outline(link) {
  const s = await schema(link);
  const sections = Object.entries(s.hints).filter(([k]) => !k.includes('.') && (s.top.includes(k)))
    .map(([key, h]) => ({ key, label: h.label || key, group: h.group || h.label || key, order: Number.isFinite(h.order) ? h.order : 1000, help: h.help || '', docsUrl: h.docsUrl || '', advanced: !!h.advanced }));
  for (const key of s.top) if (!sections.some(x => x.key === key)) sections.push({ key, label: key.replace(/^\w/, c => c.toUpperCase()), group: 'Other', order: 2000, help: '', docsUrl: '', advanced: true });
  return { sections: sections.sort((a, b) => a.order - b.order || a.label.localeCompare(b.label)), sensitive: s.sensitive,
    schema: s.schema, hints: s.hints, version: s.version };
}

// Plugin schemas can carry examples and suggested defaults. The form needs only scalar, non-credential defaults.
function formSchema(node, hints, path = '', masked = false) {
  if (!record(node)) return node;
  const hide = masked || hints[path]?.sensitive || NAMED_SECRET.test(path.split('.').pop());
  const { examples, example, default: fallback, ...sc } = node;
  if (!hide && ['number', 'boolean', 'string'].includes(typeof fallback)) sc.default = fallback;
  if (sc.properties) sc.properties = Object.fromEntries(Object.entries(sc.properties).map(([k, child]) =>
    [k, formSchema(child, hints, path ? path + '.' + k : k, hide)]));
  if (record(sc.additionalProperties)) sc.additionalProperties = formSchema(sc.additionalProperties, hints, path + '.*', hide);
  if (record(sc.items)) sc.items = formSchema(sc.items, hints, path + '[]', hide);
  for (const key of ['anyOf', 'oneOf', 'allOf']) {
    if (Array.isArray(sc[key])) sc[key] = sc[key].map(child => formSchema(child, hints, path, hide));
  }
  return sc;
}

// One in-flight read per connection. Re-pairing or reconnecting invalidates even a same-version plugin schema.
async function schema(link) {
  if (link.schemaCache && link.schemaCache.hello === link.hello) return link.schemaCache.pending;
  const cache = { hello: link.hello };
  link.schemaCache = cache;
  cache.pending = link.request('config.schema', {}, { timeoutMs: 30000 }).then(r => {
    if (!record(r?.schema?.properties)) fail('This gateway did not provide a settings schema.', 'unsupported');
    const hints = Object.fromEntries(Object.entries(r.uiHints || {}).filter(([, h]) => record(h)));
    const sensitive = Object.entries(hints).filter(([, h]) => h?.sensitive).map(([k]) => k);
    return { hints, sensitive, matchers: sensitive.map(matcher), schema: formSchema(r.schema, hints), top: Object.keys(r.schema.properties), version: r.version };
  }).catch(err => {
    if (link.schemaCache === cache) link.schemaCache = null;
    throw err;
  });
  return cache.pending;
}
