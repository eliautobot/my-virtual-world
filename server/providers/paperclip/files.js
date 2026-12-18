// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Paperclip's chat composer uploads a file without issueLevel/issueCommentId, then
// sends its attachment ID on the comment. Never use an asset path as a chat link.
import { createHash, randomBytes } from 'node:crypto';
import { nativeBytes } from '../file-drop.js';
import { fail } from '../remote.js';

const limit = 10 * 1024 * 1024; // Paperclip's default multipart limit; multer truncates at the boundary.
const uuid = s => typeof s === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(s);
const invalid = () => fail('bad_attachment','Invalid attachment. Choose the original file again.');
const unconfirmed = () => fail('attachment_refused','Paperclip did not confirm the upload. No message sent. Uploaded files may remain in the native chat.');
const uncertain = () => fail('run_uncertain','Could not confirm the files on the Paperclip message. Check the native chat before sending again.');
const hash = b => createHash('sha256').update(b).digest('hex');

export function validateFiles(files) {
  if (!Array.isArray(files) || files.length > 10) throw fail('bad_attachment','Send at most 10 files.');
  for (const f of files) {
    if (typeof f?.name !== 'string' || !f.name.trim() || !f.name.isWellFormed() ||
        /[\\/\u0000-\u001f\u007f]/.test(f.name) || f.name==='.' || f.name==='..' ||
        Buffer.byteLength(f.name)>1024 || !Number.isSafeInteger(f.size) || f.size<0) throw invalid();
    if (!f.size) throw fail('attachment_refused','Paperclip cannot accept empty files. Nothing was sent.');
    if (f.size>=limit) throw fail('too_large','Paperclip files must be under 10 MiB each. Nothing was sent. Your originals remain in MVW.');
  }
}

function multipart(f,raw) {
  const filename=f.name.replaceAll('"','%22'); // same escape as browser FormData
  const mime=typeof f.mime==='string' && /^[a-z0-9!#$&^_.+-]{1,127}\/[a-z0-9!#$&^_.+-]{1,127}$/i.test(f.mime)
    ? f.mime : 'application/octet-stream';
  const boundary='mvo-'+randomBytes(24).toString('hex');
  const head='--'+boundary+'\r\nContent-Disposition: form-data; name="file"; filename="'+filename+
    '"\r\nContent-Type: '+mime+'\r\n\r\n';
  return {boundary,bytes:Buffer.concat([Buffer.from(head),raw,Buffer.from('\r\n--'+boundary+'--\r\n')])};
}

function matches(row,link,issueId,commentId) {
  return uuid(row?.id) && row.companyId===link.config.companyId && row.issueId===issueId &&
    row.createdByUserId===link.userId && row.createdByAgentId==null && row.issueCommentId===commentId;
}

export async function uploadFiles(link,issueId,files) {
  validateFiles(files);
  if (!files.length) return [];
  const {companyId}=link.config;
  if (!uuid(issueId) || !uuid(companyId) || typeof link.userId!=='string' || !link.userId) throw invalid();
  const ids=[];
  // Verify the entire selection before the first side effect. Bound memory to one file,
  // then check again when reading the actual bytes for a multipart request.
  const checked=[];
  for (const f of files) checked.push({...f,sha256:hash(await nativeBytes(f,limit))});
  const deadline=AbortSignal.timeout(90000);
  const signal=link.controller?.signal ? AbortSignal.any([deadline,link.controller.signal]) : deadline;
  try {
    for (const f of checked) {
      signal.throwIfAborted();
      const raw=await nativeBytes(f,limit);
      signal.throwIfAborted();
      const row=await link.request('/companies/'+companyId+'/issues/'+issueId+'/attachments',{
        method:'POST',multipart:multipart(f,raw),signal,timeoutMs:60000,
      });
      if (!matches(row,link,issueId,null) || row.byteSize!==raw.length || row.sha256!==f.sha256 ||
          ids.includes(row.id)) throw unconfirmed();
      ids.push(row.id);
    }
    return ids;
  } catch {
    // A previous upload may already be durable. No blind retries or DELETE on ambiguous responses.
    throw unconfirmed();
  }
}

// Only check after the comment has been accepted. A failed readback must not retry the POST.
export async function verifyFiles(link,issueId,commentId,ids) {
  if (!ids.length) return true;
  if (!uuid(issueId) || !uuid(commentId) || !ids.every(uuid) || new Set(ids).size!==ids.length) throw uncertain();
  try {
    const rows=await link.request('/issues/'+issueId+'/attachments',{timeoutMs:12000});
    if (Array.isArray(rows) && ids.every(id=>rows.some(r=>r?.id===id && matches(r,link,issueId,commentId)))) return true;
  } catch { /* ambiguous, even if the verification request was denied */ }
  throw uncertain();
}
