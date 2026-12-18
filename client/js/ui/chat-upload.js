// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Upload the original to this account's private Library. The agent's receipt, if any,
// comes separately from the chat run. Never replay a run or a non-idempotent upload.
import { auth } from '../core/auth.js';
import { post } from '../core/net.js';

export const CHUNK = 4 * 1024 * 1024;
const path = '/api/chat/attachments';

function upload(url, bytes, signal, notify) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const req = new XMLHttpRequest();
    const cancel = () => req.abort();
    req.open('POST', url);
    req.setRequestHeader('Content-Type', 'application/octet-stream');
    if (auth.csrf) req.setRequestHeader('x-csrf-token', auth.csrf);
    req.timeout = 180000;
    req.upload.onprogress = e => { if (!signal.aborted && e.lengthComputable) notify(e.loaded); };
    req.onabort = () => reject(signal.reason);
    req.onerror = req.ontimeout = () => reject(Object.assign(new Error('Upload interrupted. Check your connection and retry.'), { status: 0 }));
    req.onload = () => {
      let json;
      try { json = JSON.parse(req.responseText); } catch { /* not a receipt */ }
      if (req.status >= 200 && req.status < 300 && json) resolve(json);
      else reject(Object.assign(new Error(json?.error || 'MVW did not confirm the upload.'), { status: req.status, code: json?.code }));
    };
    req.onloadend = () => signal.removeEventListener('abort', cancel);
    signal.addEventListener('abort', cancel, { once: true });
    req.send(bytes);
  });
}

// A chunk may be resent with the same offset and bytes; finish may be repeated
// for this same upload ID. Both require server-side confirmation to advance.
async function attempt(signal, report, send, repeatable = true) {
  for (let retry = 0; ; retry++) {
    signal.throwIfAborted();
    try { return await send(); }
    catch (err) {
      signal.throwIfAborted();
      if (!retry && err.code === 'csrf') { await auth.refresh(); continue; }
      if (!repeatable || retry >= 3 || !(err instanceof TypeError || err.code === 'upload_busy' ||
          [0, 408, 429, 500, 502, 503, 504].includes(err.status))) throw err;
      report('Retrying…');
      await new Promise(resolve => setTimeout(resolve, Math.max(400 * (2 ** retry), 1000 * Math.min(10, err.retryAfter || 0))));
    }
  }
}

export async function storeAttachment(file, signal, report) {
  const { size } = file, name = file.name || 'file';
  function verified(response) {
    const item = response?.attachment;
    if (!Number.isSafeInteger(item?.id) || item.id <= 0 || item.size !== size || typeof item.mime !== 'string')
      throw new Error('MVW did not verify this upload. Check your Library.');
    return item;
  }
  const progress = offset => n => report('Uploading', Math.min(1, (offset + n) / (size || 1)));
  signal.throwIfAborted();
  report('Uploading', 0);
  if (size <= CHUNK) {
    const url = path + '?name=' + encodeURIComponent(name);
    return verified(await attempt(signal, report, () => upload(url, file, signal, progress(0)), false));
  }
  const start = await post(path + '/start', { name, size });
  const uploadId = start?.uploadId;
  if (!uploadId || typeof uploadId !== 'string') throw new Error('MVW could not start the upload.');
  try {
    if (start.offset !== 0) throw new Error('Unexpected starting point. Retry this upload.');
    for (let offset = 0; offset < size; offset += CHUNK) {
      const end = Math.min(size, offset + CHUNK);
      const part = file.slice(offset, end);
      const url = path + '/chunk?' + new URLSearchParams({ uploadId, offset });
      const ack = await attempt(signal, report, () => upload(url, part, signal, progress(offset)));
      if (ack?.offset !== end) throw new Error('MVW did not confirm this part. Retry this upload.');
      report('Uploading', end / size);
    }
    report('Verifying…', 1);
    return verified(await attempt(signal, report, () => post(path + '/finish', { uploadId })));
  } catch (error) {
    post(path + '/cancel', { uploadId }).catch(() => {}); // Pending transfers also expire on the server.
    throw error;
  }
}
