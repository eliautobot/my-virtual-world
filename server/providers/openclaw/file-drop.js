// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// This multi-user installation never uses the service user's home, a shared
// mount, or a location returned by the provider as a delivery destination.
import { nativeBytes } from '../file-drop.js';

const MiB = 1024 * 1024;
const fail = (code, message) => Object.assign(new Error(message), { code });
const disabled = () => fail('forbidden', 'OpenClaw uploads are disabled. No message was sent.');
const image = f => /^image\//.test(f.mime || '');
const limit = (v, fallback) => Number.isSafeInteger(v) && v >= 0 ? v : fallback;

function plan(list, policy, input) {
  const limits = policy?.attachments;
  if (policy?.uploadsEnabled === false || limits?.enabled === false) throw disabled();
  if (!Array.isArray(list) || list.length > 10) throw fail('bad_attachments', 'Choose up to ten attachments.');
  const native = [], shared = [];
  // Leave room for JSON, the prompt and all shared-file metadata. Never size a buffer
  // from an untrusted server's policy alone. Older gateways may omit the announcement.
  const frame = Math.min(25 * MiB, limit(policy?.maxPayload, 25 * MiB));
  let budget = frame - Math.min(256 * 1024, Math.ceil(frame / 10)) - Buffer.byteLength(JSON.stringify(input));
  for (const f of list) {
    if (!Number.isSafeInteger(f?.size) || f.size < 0 || (typeof f.path !== 'string' && typeof f.data !== 'string'))
      throw fail('bad_attachment', 'Reattach this file to verify its size.');
    const cap = limit(limits?.maxBytes, 20 * MiB);
    const max = image(f) ? Math.min(cap, limit(limits?.maxImageBytes, 6 * MiB)) : cap;
    const encoded = Math.ceil(f.size / 3) * 4;
    if (!f.size || f.size > max || encoded > budget) shared.push(f);
    else { native.push(f); budget -= encoded; }
  }
  return { native, shared };
}

async function inline(f) {
  const data = await nativeBytes(f, 25 * MiB);
  return { type:image(f) ? 'image' : 'file', origin:'file', fileName:f.name, mimeType:f.mime || 'application/octet-stream',
    content:data.toString('base64'), sizeBytes:data.length };
}

export async function prepareFiles(link, p, sessionKey, agentId) {
  const message = String(p.input || '');
  if (!p.attachments?.length) return { message, attachments:[] };
  const hello = link.hello, client = link.client;
  const current = () => link.hello === hello && link.client === client && link.connected !== false;
  const { native, shared } = plan(p.attachments, hello?.policy, message);
  if (shared.length) throw fail('too_large', 'These files exceed the OpenClaw connection’s direct attachment limits. Your originals remain in MVW. No message was sent.');
  const attachments = [];
  for (const f of native) attachments.push(await inline(f));
  if (!current()) throw fail('attachment_refused', 'The connection changed. No message was sent.');
  return { message, attachments, fileDelivery:{native:attachments.length,shared:0} };
}
