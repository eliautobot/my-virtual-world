// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Hermes Desktop's remote session wire. Only gateway.ready declares the authority; a single
// Hermes release can serve either protocol. Never probe by retrying a write on the other wire.
import { randomUUID } from 'node:crypto';

const fail = (code, message) => Object.assign(new Error(message), { code });
const version = n => Number.isSafeInteger(n) && n >= 0;
const stale = () => fail('not_connected', 'The Hermes session changed. Reopen the chat before trying again.');

export function createParams(canonical, source, profile, pick, effort) {
  const model = pick?.model ? { model: pick.model, ...(pick.provider ? { provider: pick.provider } : {}) } : {};
  return canonical
    ? { profile, source: 'gui', request_id: randomUUID(), ...model, ...(effort ? { reasoning: String(effort) } : {}) }
    : { profile, source, ...model, ...(effort ? { reasoning_effort: String(effort) } : {}) };
}

/** The event envelope carries the execution; session.info and session.updated carry the
 *  revision. A replay or late receipt must not rewind either. A todo revision isn't a session revision. */
export function adopt(live, data, generation = data.execution_generation, sessionRevision = true) {
  if (version(generation)) {
    if (generation < live.generation) return false;
    live.generation = generation;
  }
  if (sessionRevision && version(data.revision) && !(data.revision < live.revision)) live.revision = data.revision;
  return true;
}

export function control(link, live) {
  if (!live || live.gen !== link.gen || !version(live.generation)) throw stale();
  return { session_id: live.sid, profile: live.profile, execution_generation: live.generation };
}

/** Exactly one authority mutation. The gateway checks the fences under its commit lock.
 *  In particular never retry a conflict with the new revision or infer success from a timeout. */
export async function mutate(link, live, operation, payload, timeoutMs) {
  if (!live || live.gen !== link.gen || !version(live.revision)) throw stale();
  const fenced = operation !== 'rename' && operation !== 'archive';
  const params = { session_id: live.sid, profile: live.profile, operation, payload, request_id: randomUUID(),
    expected_revision: live.revision, ...(fenced ? { expected_generation: control(link, live).execution_generation } : {}) };
  let result;
  try {
    result = await link.request('session.mutate', params, { gen: live.gen, timeoutMs });
  } catch (e) {
    if (e.data?.reason === 'revision_conflict' || e.data?.reason === 'stale_generation') {
      adopt(live, e.data);
      throw fail('conflict', 'This Hermes chat changed elsewhere. Check the latest messages before trying again.');
    }
    throw e;
  }
  if (live.gen !== link.gen || result?.session_id !== live.sid || result.operation !== operation)
    throw fail('run_uncertain', 'Hermes did not confirm the change to this chat. Check its history before trying again.');
  if (result.status === 'confirmation_required')
    throw fail('confirm_required', String(result.confirm_message || 'Confirm this model in Hermes first.').slice(0, 300));
  if (operation === 'rewind' && (!version(result.execution_generation) || !version(result.revision) || result.revision <= params.expected_revision ||
      result.revision < live.revision || result.execution_generation < live.generation))
    throw fail('run_uncertain', 'The Hermes edit could not be confirmed. Check the conversation before sending again.');
  adopt(live, result);
  return result;
}

export async function submit(link, live, params, rewind) {
  if (!live || live.gen !== link.gen || live.sid !== params.session_id || live.profile !== params.profile) throw stale();
  const opts = { gen: live.gen };
  if (!link.canonical) {
    if (rewind == null) return link.request('prompt.submit', params, opts);
    const edit = { ...params, confirm_truncate: true, truncate_before_row_id: rewind };
    try { return await link.request('prompt.submit', edit, opts); }
    catch (e) {
      if (e.rpcCode !== 4028) throw e;
      return link.request('prompt.submit', { ...edit, confirm_empty_truncate: true }, opts);
    }
  }
  if (rewind != null) {
    if (!Number.isSafeInteger(rewind) || rewind <= 0) throw fail('bad_request', 'Wait for this message to be saved before editing it.');
    await mutate(link, live, 'rewind', { target_message_id: rewind });
  }
  let result;
  try {
    // A batch is one native server request. Without the capability Hermes sends one
    // generation-bound event per question and refuses an unknown clarify_batch key.
    result = await link.request('prompt.submit', { ...params, submission_id: randomUUID(),
      ...(link.clarifyBatch ? { clarify_batch: true } : {}) }, opts);
  } catch (e) {
    if (rewind != null) throw fail('run_uncertain', 'Hermes rewound the chat but did not confirm the replacement. Check its history before sending again.');
    throw e;
  }
  if (live.gen !== link.gen || result?.ref?.session_id !== live.sid || typeof result.admission_id !== 'string' ||
      !result.admission_id || !['queued', 'started'].includes(result.status))
    throw fail('run_uncertain', 'Hermes did not confirm this message. Check the conversation before sending again.');
  adopt(live, result, result.execution_generation, false);
  return result;
}

/** Only the named prompt of this execution may be answered. Do not let an old socket
 *  or a stale button answer a different request, or turn an already-resolved reply into success. */
export async function respond(link, live, ask, answer) {
  const params = control(link, live);
  if (!link.canonical || link.connected === false || live.gen !== ask.gen || ask.sid !== live.sid || ask.generation !== live.generation || ask.sending) throw stale();
  ask.sending = true;
  try {
    const result = await link.request(ask.method + '.respond', { ...params, prompt_id: ask.promptId, ...answer }, { gen: live.gen });
    if (result?.prompt_id !== ask.promptId || result.status !== 'resolved') {
      if (result?.status === 'already_resolved') ask.settled = true;
      throw fail('not_found', 'That Hermes prompt is no longer waiting.');
    }
  } finally { ask.sending = false; }
}
