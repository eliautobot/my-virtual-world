// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Live transport is transient. A provider history page can contain longer messages;
// it is budgeted between records and must never use the live preview as a new source of truth.
export const LIVE_BYTES = 2 * 1024 * 1024;

export function liveText(text, room = LIVE_BYTES) {
  if (Buffer.byteLength(text) <= room) return text;
  if (room <= 0) return '';
  const bytes = Buffer.allocUnsafe(room);
  const n = bytes.write(text, 'utf8'); // never split a multibyte character
  return bytes.toString('utf8', 0, n);
}

// Offset state is measured in JS string units by the browser. Budget the retained
// snapshot separately in UTF-8 bytes. A rewrite starts a new snapshot, even when empty.
export function rememberText(run, event) {
  if (event.replace) { run.partial = ''; run.partialBytes = 0; run.preview = false; }
  if (run.preview || !event.text) return '';
  const used = run.partialBytes ?? Buffer.byteLength(run.partial);
  const part = liveText(event.text, LIVE_BYTES - used);
  run.partial += part;
  run.partialBytes = used + Buffer.byteLength(part);
  run.preview = !!event.historyPreview || part.length !== event.text.length;
  return part;
}

// A literal marker can also be part of someone's answer. Call only for a gateway-marked preview.
export function extendsPreview(short, long) {
  const marker = '\n...(truncated)...';
  const prefix = short.endsWith(marker) ? short.slice(0, -marker.length) : short;
  return prefix.length > 0 && long.length > prefix.length && long.startsWith(prefix) && short !== long;
}

// Use only structured provider signals. An ellipsis or the word "truncated" in prose is not a stop reason.
export function replyNotice(m) {
  if (!m) return;
  if (['length', 'max_tokens', 'max_output_tokens'].includes(m.stopReason ?? m.stop_reason ?? m.finish_reason ?? m.finish)) return 'limit';
  if (m.truncated === true) return 'provider';
}
