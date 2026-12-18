// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Session-scoped operations for a connection manager. No local filesystem access, arbitrary RPCs,
// command execution, absolute paths, raw workspace identities or terminal output cross this interface.
import { createHash } from 'node:crypto';

export const WORKSPACE_WRITES = Object.freeze(['session.saveFile', 'session.stopProcess']);
const MAX_PREVIEW = 256 * 1024;
const digest = s => createHash('sha256').update(s, 'utf8').digest('hex');
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
export const validId = v => typeof v === 'string' && v.trim() && v.length <= 512 && !/[\u0000-\u001f]/.test(v);
const protectedName = /^(?:credentials?|secrets?|private|auth-profiles|tokens?|id_rsa|id_ed25519|passwd|shadow|openclaw\.json|vo-config\.json)(?:[._-]|$)|\.(?:key|p12|pfx|jks|pem|kdbx|env|sqlite|db)$/i;
const protectedText = /-----BEGIN [\w ]*PRIVATE KEY-----|(?:^|[\s{"'])(?:[\w-]*_)?(?:api[-_]?key|access[-_]?token|password|secret|authorization|cookie|private[-_]?key)["']?\s*[:=]\s*["']?[^\s"',}]{4,}|(?:^|\s)Bearer\s+[\w.~-]{12,}/im;
export function safePath(v, allowRoot = false) {
  if (allowRoot && v === '') return true;
  return typeof v === 'string' && v.length > 0 && v.length <= 1024 && !/[\\:\u0000-\u001f\u007f]/.test(v) &&
    v.split('/').every(part => part && part === part.trim() && !part.startsWith('.') && !protectedName.test(part));
}
export async function describeTarget(link, { key, agentId, sessionId, revision }, requireId = false) {
  if (!validId(key) || !validId(agentId) || (requireId && !validId(sessionId))) fail('bad_request', 'Select a session and try again.');
  const { session } = await link.request('sessions.describe', { key, agentId });
  if (session?.key !== key || session.agentId !== agentId || (sessionId != null && session.sessionId !== sessionId) ||
      (revision != null && session.lifecycleRevision !== revision)) fail('conflict', 'This session changed. Refresh Sessions before continuing.');
  if (session.workspaceReadDisabledReason) fail('forbidden', 'This session does not permit workspace access.');
  return session;
}
function canSave(s) {
  return !(s.archived || s.archivedAt || s.hasActiveRun || s.inFlightRun || s.activeRunIds?.length || s.status === 'running' || s.workspaceWriteDisabledReason);
}
function validateText(text) {
  if (typeof text !== 'string' || text.includes('\0') || Buffer.byteLength(text) > MAX_PREVIEW ||
      Buffer.from(text).toString('utf8') !== text) fail('bad_request','Only complete UTF-8 text files up to 256 KiB can be opened.');
  if (protectedText.test(text)) fail('forbidden', 'This file may contain credentials. Use the native workspace instead.');
}
// sessions.files.get supplies the original bytes of a small raster, not a URL.
// Never relay a Gateway download grant, filesystem metadata or an active format.
function imageView({ content, contentEncoding, size, mimeType }) {
  const unsupported = () => fail('unsupported', 'Only complete PNG, JPEG, WebP, GIF or AVIF images up to 256 KiB can be opened.');
  if (contentEncoding !== 'base64' || typeof content !== 'string' || !Number.isSafeInteger(size) ||
      size < 12 || size > MAX_PREVIEW || content.length !== 4 * Math.ceil(size / 3)) unsupported();
  const bytes = Buffer.from(content, 'base64');
  if (bytes.length !== size || bytes.toString('base64') !== content) unsupported();
  const header = bytes.toString('latin1', 0, 16);
  const detected = header.startsWith('\x89PNG\r\n\x1a\n\0\0\0\rIHDR') ? 'image/png'
    : header.startsWith('\xff\xd8\xff') ? 'image/jpeg'
    : /^GIF8[79]a/.test(header) ? 'image/gif'
    : header.startsWith('RIFF') && /^WEBPVP8[ XL]$/.test(header.slice(8)) ? 'image/webp'
    : /^ftypavi[fs]$/.test(header.slice(4, 12)) ? 'image/avif' : null;
  if (!detected || mimeType !== detected) unsupported();
  if (protectedText.test(bytes.toString('latin1'))) fail('forbidden', 'This file may contain credentials. Use the native workspace instead.');
  return { view: { previewKind:'image', mimeType, content, size, editable:false } };
}
function sourceOf(raw) {
  if (!raw || !validId(raw.workspaceId) || ![raw.root, raw.fileRoot].every(x => x === null || (typeof x === 'string' && x.length > 0))) return null;
  return { workspaceId: raw.workspaceId, root: raw.root, fileRoot: raw.fileRoot };
}
const isFile = (r, p) => r?.sessionKey === p.key && r.file?.missing === false && r.file.path === p.path &&
  (r.file.workspacePath == null || r.file.workspacePath === p.path);
async function readFile(link, p, session) {
  const { key: sessionKey, agentId, path } = p;
  if (!safePath(path)) fail('bad_request','Select an unprotected file within the workspace.');
  let data;
  try { data = await link.request('sessions.files.get', { sessionKey, agentId, path }); }
  catch { fail('unavailable','OpenClaw could not open this file. Check its availability and access.'); }
  if (!isFile(data, p)) fail('conflict', 'The gateway did not return this workspace file.');
  const { content, hash, previewKind, contentEncoding, size } = data.file;
  if (previewKind === 'image') return imageView(data.file);
  if (previewKind !== 'text' || contentEncoding !== 'utf8') fail('unsupported', 'Open a text file or supported image up to 256 KiB.');
  validateText(content);
  const source = sourceOf(data.source);
  const verified = hash && digest(content) === hash && (size == null || size === Buffer.byteLength(content));
  const editable = !!(verified && source && canSave(session) && link.offers('sessions.files.set') && link.grants('operator.admin'));
  // The browser gets a revision fingerprint, not the root. Re-read source under the same target before each write.
  const stamp = digest(JSON.stringify([link.connectionId, sessionKey, agentId, session.sessionId, path, source, hash]));
  return { source, hash, view: { content, editable, ...(editable ? { stamp } : {}) } };
}

export async function workspaceCall(link, method, p, access) {
  if (access !== 'full' || !link.grants('operator.admin')) fail('forbidden', 'Full access is required for session file and process controls.');
  const s = await describeTarget(link, p, true);
  const { key, agentId, sessionId, processId, instanceId, path, content } = p;
  if (method === 'session.stopProcess') {
    if (![processId, instanceId].every(validId) || !link.offers('sessions.processes.stop')) fail('bad_request', 'Choose a stoppable process.');
    const current = await link.request('sessions.processes.list', { key, agentId });
    const match = current.processes?.find(x => x.processId === processId && x.instanceId === instanceId);
    if (current.sessionId !== sessionId || !match?.canStop || match.status !== 'running')
      fail('conflict', 'This process is not running or is no longer stoppable. Refresh its status.');
    const r = await link.request('sessions.processes.stop', { key, agentId, sessionId, processId, instanceId }, { againMs: 0 });
    if (r?.requested !== true) fail('unconfirmed','Stop was not confirmed. Refresh the process list.');
    return { requested: true };
  }
  if (method === 'session.readFile') return (await readFile(link, p, s)).view;
  if (method !== 'session.saveFile') fail('unsupported','Unknown session action.');
  validateText(content);
  const current = await readFile(link, p, s);
  if (!current.view.editable || !p.stamp || p.stamp !== current.view.stamp)
    fail('conflict','The file, workspace or run changed. Your draft was kept. Reopen the file and compare before saving.');
  if (content === current.view.content) return { verified: true, ...current.view };
  let receipt;
  try {
    receipt = await link.request('sessions.files.set', { sessionKey:key, agentId, path, content, expectedHash:current.hash,
      expectedSource:current.source }, { againMs: 0, timeoutMs: 20000 });
  } catch {
    fail('unconfirmed','Save not confirmed. Your draft was kept. Check the latest file before trying again.');
  }
  if (!isFile(receipt,p) || receipt.file.kind !== 'modified' || receipt.file.hash !== digest(content))
    fail('unconfirmed','The gateway did not confirm the new file revision. Reload to check before retrying.');
  let fresh;
  try { fresh = await readFile(link, p, await describeTarget(link, p, true)); }
  catch { fail('unconfirmed','Save accepted, but verification was unavailable. Reload to check.'); }
  if (fresh.hash !== receipt.file.hash || fresh.view.content !== content || JSON.stringify(fresh.source) !== JSON.stringify(current.source))
    fail('unconfirmed','The file changed during verification. Compare your draft with the current file.');
  return { verified:true, ...fresh.view };
}
