// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Native chat delivery. A retained input is not a receipt, and a receipt is
// not an assistant message. Never infer any of the three from transcript order.
import { textOf } from './translate.js';

const fail = (code, message) => Object.assign(new Error(message), { code });
const rows = a => Array.isArray(a) ? a : [];
const exact = s => typeof s === 'string' && !!s.trim() && s.trim() === s;
const validRun = id => exact(id) && id.length <= 256;

export function inputState(h, ids) {
  const matches = x => x && ids.includes(x.runId);
  const receipt = rows(h?.inputReceipts).find(matches);
  if (receipt?.state === 'consumed' && receipt.consumedByEventId) return 'consumed';
  if (receipt?.state === 'pending') return receipt.cancelled ? 'cancelled' : 'pending';
  if (!receipt && rows(h?.inputConsumptions).some(x => matches(x) && x.consumedByEventId)) return 'consumed';
  const item = rows(h?.pendingInputs?.items).find(matches);
  return item?.state === 'queued' ? 'pending' : item?.state;
}

export function inputView(h, link) {
  const nativeSessionId = exact(h?.sessionId) ? h.sessionId : null;
  const activeRunId = validRun(h?.inFlightRun?.runId) ? h.inFlightRun.runId : null;
  const inputs = [];
  for (const m of rows(h?.pendingInputs?.items).slice(0, 20)) {
    if (!exact(m?.id) || m.display === false || m.message?.display === false ||
        !['queued', 'cancelled', 'interrupted'].includes(m.state)) continue;
    const runId = validRun(m.runId) ? m.runId : null;
    inputs.push({
      id: m.id, runId, state: m.state, queued: m.queued === true,
      text: textOf(m.message?.content ?? m.message).slice(0, 2000),
      acceptedAt: Number.isFinite(m.acceptedAt) ? m.acceptedAt : null,
      steerNow: runId && m.state === 'queued' && ['available', 'blocked'].includes(m.steerNow?.status) ? m.steerNow.status : null,
    });
  }
  const can = method => !!nativeSessionId && link.offers(method) && (!link.grants || link.grants('operator.write') || link.grants('operator.admin'));
  const total = h?.pendingInputs?.total;
  return { nativeSessionId, activeRunId, inputs, inputTotal: Number.isSafeInteger(total) && total >= inputs.length ? total : inputs.length,
    inputCan: { steer: can('chat.steerNow'), dismiss: can('chat.pendingInputs.dismiss'), stop: can('chat.abort') && !!activeRunId } };
}

function target({ sessionKey, agentKey, nativeSessionId, runId }, needRun = true) {
  if (![agentKey, sessionKey, nativeSessionId].every(exact) || sessionKey === '@new' || (needRun && !validRun(runId))) {
    throw fail('bad_request', 'Reload the conversation to get the current session and input.');
  }
  return { sessionKey, agentId: agentKey, sessionId: nativeSessionId, ...(needRun ? { runId } : {}) };
}

export async function steerNow(link, p) {
  const r = await link.request('chat.steerNow', target(p));
  const status = ['interrupted', 'idle', 'blocked', 'unavailable', 'settled'].includes(r?.status) ? r.status : 'unavailable';
  return { status, tools: rows(r?.tools).filter(exact).slice(0, 12).map(x => x.slice(0, 120)) };
}

export async function dismissInput(link, p) {
  if (!exact(p.id)) throw fail('bad_request', 'Select a cancelled input.');
  const r = await link.request('chat.pendingInputs.dismiss', { ...target(p, false), inputIds: [p.id] });
  const dismissed = rows(r?.dismissedIds).includes(p.id);
  return { dismissed, dismissedIds: dismissed ? [p.id] : [], runIds: rows(r?.runIds).filter(validRun).slice(0, 20),
    missingIds: rows(r?.missingIds).includes(p.id) ? [p.id] : [] };
}

export async function abortExact(link, params) {
  const r = await link.request('chat.abort', params);
  if (r?.aborted !== true || (Array.isArray(r.runIds) && !r.runIds.includes(params.runId))) {
    throw fail('stale', 'OpenClaw did not confirm stopping that run. Refresh the conversation.');
  }
  return { ok: true, aborted: true };
}

export async function stopObserved(link, p) {
  const args = target(p);
  const h = await link.request('chat.history', { sessionKey: args.sessionKey, agentId: args.agentId, limit: 1 });
  if (h?.sessionId !== args.sessionId || h.inFlightRun?.runId !== args.runId) {
    throw fail('stale', 'That run is no longer active. Refresh the conversation.');
  }
  return abortExact(link, { ...args, preserveSideRuns: true });
}
