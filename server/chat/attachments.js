// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Private content-addressed storage. MVO stores bytes, never launches or extracts an attachment.
// Upload offsets live for this office process only. Retry the most recent chunk or finish after
// a lost response; a restart requires a fresh upload. Never trust an extension as evidence of safety.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const TYPES = Object.freeze({
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  pdf: 'application/pdf', zip: 'application/zip', '7z': 'application/x-7z-compressed', rar: 'application/vnd.rar',
  glb: 'model/gltf-binary', gltf: 'model/gltf+json', obj: 'model/obj', stl: 'model/stl', blend: 'application/x-blender',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet', odp: 'application/vnd.oasis.opendocument.presentation',
  txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', tsv: 'text/tab-separated-values', json: 'application/json', xml: 'application/xml', yaml: 'text/plain', yml: 'text/plain', log: 'text/plain',
  js: 'text/plain', mjs: 'text/plain', ts: 'text/plain', tsx: 'text/plain', jsx: 'text/plain', py: 'text/plain', rb: 'text/plain', go: 'text/plain', rs: 'text/plain', java: 'text/plain',
  c: 'text/plain', h: 'text/plain', cpp: 'text/plain', cs: 'text/plain', php: 'text/plain', sh: 'text/plain', sql: 'text/plain', html: 'text/plain', css: 'text/plain', toml: 'text/plain', ini: 'text/plain',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo', '3gp': 'video/3gpp',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/opus', flac: 'audio/flac', aac: 'audio/aac',
});
/** Video and audio: kept like any file, sent only where the provider takes any file. */
export const isAv = mime => /^(video|audio)\//.test(String(mime || ''));

export const CHUNK_BYTES = 4 * 1048576;
const DISK_RESERVE = 64 * 1048576;
const UPLOAD_TTL = 60 * 60 * 1000;
const RECEIPT_TTL = 15 * 60 * 1000;
const hash = () => crypto.createHash('sha256');

export class AttachmentError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

const err = (status, code, message) => { throw new AttachmentError(status, code, message); };
const storageError = e => {
  if (e instanceof AttachmentError) throw e;
  if (['ENOSPC', 'EDQUOT'].includes(e.code)) err(507, 'disk_full', 'There is not enough free space for this file.');
  if (e.code === 'ECONNRESET' || e.code === 'ERR_STREAM_PREMATURE_CLOSE') err(400, 'aborted', 'The upload was cut off.');
  err(500, 'upload_failed', 'The world could not store the file.');
};
function safeName(name) {
  if (typeof name !== 'string') return '';
  const n = name.toWellFormed().split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069<>:"|?*]/g, '_').trim();
  return !n || /^\.+$/.test(n) || Buffer.byteLength(n) > 255 ? '' : n;
}
export function typeOf(name) {
  const ext = /\.([A-Za-z0-9]{1,8})$/.exec(name || '')?.[1].toLowerCase();
  return Object.hasOwn(TYPES, ext) ? TYPES[ext] : 'application/octet-stream';
}

// A legacy row's storage key is its SHA-256 digest. An additional name for the same bytes
// gets a suffixed key so the account+hash unique index can retain its independent name/MIME.
// Only the first 64 characters address disk content and leave this module as the digest.
const shaOf = r => r.sha256.slice(0, 64);
const ownerDir = (root, id) => path.join(root, String(id));
const drop = tmp => { try { fs.unlinkSync(tmp); } catch { /* gone, or swept at next startup */ } };
export class Attachments {
  constructor(dbs, root, { limits, now = () => Date.now() } = {}) {
    this.db = dbs.db; this.w = dbs.worldId; this.root = root; this.limits = limits; this.now = now;
    this.uploads = new Map();
    this.q = {
      byHash: this.db.prepare('SELECT * FROM attachments WHERE world_id = ? AND account_id = ? AND substr(sha256, 1, 64) = ?'),
      byId: this.db.prepare('SELECT * FROM attachments WHERE world_id = ? AND account_id = ? AND id = ?'),
      ins: this.db.prepare('INSERT INTO attachments (id, world_id, account_id, sha256, name, mime, size, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'),
      used: this.db.prepare('SELECT COALESCE(SUM(size), 0) AS n FROM (SELECT MAX(size) AS size FROM attachments WHERE world_id = ? AND account_id = ? GROUP BY substr(sha256, 1, 64))'),
      list: this.db.prepare('SELECT * FROM attachments WHERE world_id = ? AND account_id = ? ORDER BY created DESC, id DESC LIMIT 200'),
      del: this.db.prepare('DELETE FROM attachments WHERE world_id = ? AND account_id = ? AND id = ?'),
    };
    this.staging = path.join(root, '.incoming');
    fs.mkdirSync(this.staging, { recursive:true, mode:0o700 });
    // This office owns its private data directory. After a restart no old partial can resume.
    for (const f of fs.readdirSync(this.staging)) if (/^[0-9a-f]{48}\.part$/.test(f)) drop(path.join(this.staging, f));
  }
  view(r) { return r ? { id:r.id, name:r.name, mime:r.mime, size:r.size, sha256:shaOf(r), created:r.created } : null; }
  used(accountId) { return this.q.used.get(this.w, accountId).n; }
  get(accountId, id) { return this.view(this.q.byId.get(this.w, accountId, Number(id))); }
  list(accountId) { return this.q.list.all(this.w, accountId).map(r => this.view(r)); }
  pathOf(accountId, id) {
    const r = this.q.byId.get(this.w, accountId, Number(id));
    return r ? { ...this.view(r), path:path.join(ownerDir(this.root, accountId), shaOf(r)) } : null;
  }
  remove(accountId, id) {
    const r = this.q.byId.get(this.w, accountId, Number(id));
    if (!r) return null;
    this.q.del.run(this.w, accountId, r.id);
    if (!this.q.byHash.get(this.w, accountId, shaOf(r))) drop(path.join(ownerDir(this.root, accountId), shaOf(r)));
    return this.view(r);
  }

  expire() {
    const now = this.now(), receipts = [];
    for (const u of this.uploads.values()) {
      if (!u.busy && now - u.touched >= (u.done ? RECEIPT_TTL : UPLOAD_TTL)) this.discard(u);
      else if (u.done) receipts.push(u);
    }
    // Frequent uploads of tiny or empty files must not retain unlimited replay state.
    if (receipts.length > 512)
      for (const u of receipts.sort((a,b)=>a.touched-b.touched).slice(0,-512)) this.discard(u);
  }
  discard(u) {
    this.uploads.delete(u.id);
    if (!u.done) drop(u.tmp);
  }
  lookup(accountId, uploadId) {
    this.expire();
    const u = this.uploads.get(uploadId);
    if (!u || u.accountId !== accountId || u.cancelled) err(404, 'upload_missing', 'Upload expired or unavailable. Select the file again.');
    return u;
  }
  checkLimits(accountId, size, self = null) {
    const { maxBytes, quotaBytes } = this.limits();
    if (maxBytes != null && size > maxBytes) err(413, 'file_too_large', 'File exceeds the world attachment limit.');
    let reserved = 0, unwritten = 0, count = 0;
    for (const u of this.uploads.values()) {
      if (u.done || u === self) continue;
      if (u.accountId === accountId) { reserved += u.size ?? u.pending; count++; }
      unwritten += (u.size ?? u.pending) - u.written;
    }
    if (count >= 16) err(429, 'upload_count', 'Finish or cancel another upload first.');
    if (!Number.isSafeInteger(quotaBytes) || this.used(accountId) + reserved + size > quotaBytes)
      err(413, 'quota_exceeded', 'Not enough attachment space. Remove files from your Library or cancel other uploads.');
    const disk = fs.statfsSync(this.staging);
    if (disk.bavail * disk.bsize < DISK_RESERVE + unwritten + size - (self?.written || 0))
      err(507, 'disk_full', 'There is not enough free space for this file.');
  }
  begin(accountId, name, size) {
    this.expire();
    const clean = safeName(name);
    if (!clean) err(400, 'bad_name', 'Choose a valid file name up to 255 bytes.');
    if (size !== null && (!Number.isSafeInteger(size) || size < 0)) err(400, 'bad_size', 'Choose a valid file size.');
    const id = crypto.randomBytes(24).toString('hex');
    const tmp = path.join(this.staging, id + '.part');
    try {
      this.checkLimits(accountId, size ?? 0);
      fs.closeSync(fs.openSync(tmp, 'wx', 0o600));
    } catch (e) { storageError(e); }
    const u = { id, accountId, name:clean, size, tmp, offset:0, pending:0, written:0, digest:hash(), touched:this.now(), busy:false };
    this.uploads.set(id, u);
    return u;
  }
  start(accountId, name, size) {
    if (!Number.isSafeInteger(size)) err(400, 'bad_size', 'Choose a valid file size.');
    return { uploadId:this.begin(accountId, name, size).id, offset:0 };
  }
  status(accountId, uploadId) {
    const u = this.lookup(accountId, uploadId);
    return { offset:u.offset, size:u.size };
  }
  cancel(accountId, uploadId) {
    const u = this.lookup(accountId, uploadId);
    if (u.done) err(409, 'already_uploaded', 'This file is already in your Library.');
    u.cancelled = true;
    if (!u.busy) this.discard(u);
    return { cancelled:true };
  }
  async chunk(accountId, uploadId, offset, stream, length = null) {
    const u = this.lookup(accountId, uploadId);
    if (u.done) err(409, 'already_uploaded', 'This file is already in your Library.');
    if (length !== null && (!Number.isSafeInteger(length) || length <= 0 || length > CHUNK_BYTES))
      err(413, 'bad_chunk_size', 'Send a chunk of 1 byte to 4 MiB.');
    if (!Number.isSafeInteger(offset) || (offset !== u.offset && offset !== u.previous?.offset)) err(409, 'wrong_offset', 'The upload offset changed.');
    await this.write(u, offset, stream, length, true);
    return { offset:u.offset };
  }
  // Stream directly to disk with backpressure. The hash, offset and receipt advance only
  // after the entire request succeeds. A repeated chunk must match byte for byte.
  async write(u, offset, stream, length, chunked) {
    if (u.busy) err(409, 'upload_busy', 'Wait for the previous chunk.');
    const retry = offset !== u.offset;
    const next = u.digest.copy(), part = hash();
    let handle, n = 0;
    u.busy = true;
    try {
      if (!retry) handle = await fs.promises.open(u.tmp, fs.constants.O_WRONLY | fs.constants.O_NOFOLLOW);
      for await (const raw of stream.iterator({ destroyOnReturn:false })) {
        const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
        if (u.cancelled) err(409, 'cancelled', 'Upload cancelled.');
        if (chunked && n + buf.length > CHUNK_BYTES) err(413, 'bad_chunk_size', 'Send a chunk of at most 4 MiB.');
        if (u.size !== null && offset + n + buf.length > u.size) err(409, 'wrong_size', 'More bytes than expected.');
        if (u.size === null) {
          this.checkLimits(u.accountId, n + buf.length, u);
          u.pending = n + buf.length;
        }
        if (chunked) part.update(buf);
        if (!retry) {
          next.update(buf);
          let sent = 0;
          while (sent < buf.length) {
            const { bytesWritten } = await handle.write(buf, sent, buf.length - sent, offset + n + sent);
            if (!bytesWritten) err(500, 'upload_failed', 'Could not save file.');
            sent += bytesWritten; u.written += bytesWritten;
          }
        }
        n += buf.length;
      }
      if (u.cancelled) err(409, 'cancelled', 'Upload cancelled.');
      if ((chunked && n === 0) || (length !== null && length !== n)) err(400, 'wrong_size', 'The upload was cut off.');
      const sha = part.digest('hex');
      if (retry) {
        if (!u.previous || sha !== u.previous.sha) err(409, 'wrong_chunk', 'The repeated chunk differs.');
      } else {
        await handle.close();
        handle = null;
        u.offset += n; u.previous = {offset, sha}; u.digest = next;
      }
      u.touched = this.now();
    } catch (e) {
      if (handle) {
        try { await handle.truncate(u.offset); } catch { u.cancelled = true; }
        await handle.close().catch(()=>{});
        u.written = u.offset;
      }
      storageError(e);
    } finally {
      u.busy = false;
      if (u.cancelled) this.discard(u);
    }
  }
  finish(accountId, uploadId, expected = null) {
    const u = this.lookup(accountId, uploadId);
    if (u.busy) err(409, 'upload_busy', 'Wait for the previous chunk.');
    if (u.done) {
      if (expected !== null && expected !== u.done.sha256) err(409, 'hash_mismatch', 'The uploaded file did not match its checksum.');
      const have = this.get(accountId, u.done.id);
      if (!have || have.sha256 !== u.done.sha256) err(404, 'upload_missing', 'This upload is no longer available.');
      return u.done;
    }
    if (u.size !== null && u.offset !== u.size) err(409, 'incomplete', 'The file is not fully uploaded yet.');
    const sha = u.digest.copy().digest('hex');
    if (expected !== null && expected !== sha) err(409, 'hash_mismatch', 'The uploaded file did not match its checksum.');
    try {
      if (fs.statSync(u.tmp).size !== u.offset) err(409, 'wrong_size', 'The stored file size is incorrect.');
      // Synchronous publication in the single office writer: no other upload can pass the
      // quota check, choose a digest or delete a reference before this one commits.
      const siblings = this.q.byHash.all(this.w, accountId, sha);
      const mime = typeOf(u.name);
      const have = siblings.find(r => r.name === u.name && r.mime === mime);
      const dir = ownerDir(this.root, accountId);
      const file = path.join(dir, sha);
      if (!have) {
        const { maxBytes, quotaBytes } = this.limits();
        if (maxBytes != null && u.offset > maxBytes) err(413, 'file_too_large', 'The file exceeds the current world limit.');
        if (!siblings.length && this.used(accountId) + u.offset > quotaBytes)
          err(413, 'quota_exceeded', 'Not enough attachment space. Remove some files first.');
      }
      fs.mkdirSync(dir, { recursive:true, mode:0o700 });
      fs.renameSync(u.tmp, file);
      if (have) u.done = { ...this.view(have), duplicate:true };
      else {
        const key = siblings.length ? sha + '.' + hash().update(JSON.stringify([u.name, mime])).digest('hex') : sha;
        // SQLite may reuse a deleted final rowid. Random safe integer IDs keep old transcript
        // references from silently pointing at an unrelated new attachment after deletion.
        const id = crypto.randomInt(1, 2 ** 47);
        try { this.q.ins.run(id, this.w, accountId, key, u.name, mime, u.offset, this.now()); }
        catch (e) { if (!siblings.length) drop(file); throw e; }
        u.done = this.get(accountId, id);
      }
      u.touched = this.now(); u.digest = null;
      return u.done;
    } catch (e) { this.discard(u); storageError(e); }
  }
  async store(accountId, name, stream, declared = null) {
    const u = this.begin(accountId, name, declared);
    try {
      await this.write(u, 0, stream, declared, false);
      return this.finish(accountId, u.id);
    } finally { this.discard(u); }
  }
}
