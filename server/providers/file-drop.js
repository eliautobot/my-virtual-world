// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Send originals without putting arbitrary attachments in a public URL or trusting a browser path.
// A drop is an intentional copy in the recipient's storage, not an alias of an MVW library file.
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import { randomBytes, createHash } from 'node:crypto';
import path from 'node:path';

const invalid = () => Object.assign(new Error('The attachment changed or could not be verified. Upload it again.'), {code:'bad_attachment'});
const nonce = () => randomBytes(16).toString('hex');
const matches = (f,hash)=>f.sha256 == null || f.sha256 === hash;
export function dropName(f) {
  // Don't let repository control files, shell syntax or an arbitrary name become executable instructions.
  const name=path.basename(String(f.name || 'file').replaceAll('\\','/')).replace(/[^a-zA-Z0-9._-]/g,'_').replace(/^[.-]+/,'').slice(-140);
  return nonce().slice(0,10)+'-'+(name || 'file');
}

// Bounded by a transport-specific budget before any buffer is allocated. Fail on stale paths or changed bytes.
export async function nativeBytes(f,limit) {
  if (!Number.isSafeInteger(limit) || !Number.isSafeInteger(f.size) || f.size<0 || f.size>limit) throw invalid();
  // A World eye/camera frame is a private in-memory image, not a library path.
  // The provider payload has the same digest and size guarantees either way.
  if (typeof f.data === 'string') {
    if (f.path || !/^image\//.test(f.mime || '') || !f.size || f.data.length !== 4*Math.ceil(f.size/3))
      throw invalid();
    const data = Buffer.from(f.data, 'base64');
    if (data.length !== f.size || data.toString('base64') !== f.data ||
        !matches(f,createHash('sha256').update(data).digest('hex'))) throw invalid();
    return data;
  }
  let h;
  try {
    h=await fs.open(f.path,constants.O_RDONLY | constants.O_NOFOLLOW);
    const st=await h.stat();
    if (!st.isFile() || st.size!==f.size) throw invalid();
    const data=Buffer.allocUnsafe(st.size);
    let n=0;
    while(n<st.size) {
      const { bytesRead }=await h.read(data,n,st.size-n,n);
      if (!bytesRead) throw invalid();
      n+=bytesRead;
    }
    if (!matches(f,createHash('sha256').update(data).digest('hex')) || (await h.stat()).size!==n) throw invalid();
    return data;
  } catch { throw invalid(); } finally { await h?.close(); }
}

// Match an exact provider echo back to its original account-local message, without
// keeping a second copy of provider paths or guessing from a message prefix.
export const fileEcho = text => createHash('sha256').update(text).digest('hex');
