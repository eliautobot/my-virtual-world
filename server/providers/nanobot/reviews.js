// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// WebUI pairing grants a channel sender access to the gateway. This is not a
// tool approval. Neither a pairing code nor a recovery ID goes to the browser.
import {createHmac, randomBytes} from 'node:crypto';
import {fail, incompatible} from './transport.js';

const keys = new WeakMap(), pending = new WeakSet();
const stale = () => fail('conflict', 'This nanobot request changed or expired. Refresh before deciding.');
const uncertain = () => fail('unconfirmed', 'Decision not confirmed. Check nanobot before trying again.');
const requireManager = link => {
  if (link.config.access !== 'full') throw fail('forbidden', 'Choose Chat and management to review requests.');
};
function ticket(link, fields) {
  // Binding to the live socket also invalidates an open confirmation on reconnect.
  const socket = link.readyFrame;
  if (!socket) throw stale();
  if (!keys.has(socket)) keys.set(socket, randomBytes(32));
  return createHmac('sha256',keys.get(socket)).update(JSON.stringify(fields)).digest('hex');
}
async function decide(link,params,fn) {
  requireManager(link);
  if (params?.confirmed !== true || typeof params.review !== 'string' || !/^[a-f0-9]{64}$/.test(params.review))
    throw fail('bad_request','Review the current request and confirm your decision.');
  if (pending.has(link)) throw fail('busy','Another decision is being verified. Refresh when it finishes.');
  pending.add(link);
  try { return await fn(); } finally { pending.delete(link); }
}
const pairingPath = '/api/settings/pairing';
const codePattern = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const identity = value => typeof value === 'string' && /^[!-~]{1,192}$/.test(value) && !codePattern.test(value);
function pairRows(link,data) {
  if (!Array.isArray(data?.requests)) throw incompatible();
  const seen = new Set();
  const rows=data.requests.map(row=>{
    const {code,channel,sender_id:sender,created_at_ms:created,expires_at_ms:expires} = row || {};
    if (typeof code !== 'string' || !codePattern.test(code) || seen.has(code) ||
        !identity(channel) || !identity(sender) ||
        !Number.isSafeInteger(created) || !Number.isSafeInteger(expires) || created<=0 || expires<=created)
      throw incompatible();
    seen.add(code);
    const review = ticket(link,['pair',code,channel,sender,created,expires]);
    return {code,view:{channel,sender,created,expires,review}};
  });
  for (const {view} of rows) {
    // Even a sender-controlled identifier must not leak a different pending code.
    for (const label of [view.channel,view.sender]) {
      for (let i=0;i+9<=label.length;i++) if (seen.has(label.slice(i,i+9))) throw incompatible();
    }
  }
  return rows;
}

export async function pairingList(link) {
  requireManager(link);
  const rows = pairRows(link,await link.read(pairingPath));
  return {requests:rows.filter(r=>r.view.expires>Date.now()).map(r=>r.view)};
}

export async function pairingResolve(link,params) {
  return decide(link,params,async()=>{
    const {action,review} = params;
    if (!['approve','deny'].includes(action)) throw fail('bad_request','Choose Approve or Deny.');
    const row = pairRows(link,await link.read(pairingPath)).find(r=>r.view.review===review);
    if (!row || row.view.expires<=Date.now()) throw stale();
    const {code,view} = row;
    try {
      const result = await link.mutate('settings.pairing.'+action,{code});
      const receipt = result?.last_action;
      if (receipt?.ok!==true || receipt.code!==code || receipt.action!==action ||
          (action==='approve' && (receipt.channel!==view.channel || receipt.sender_id!==view.sender)) ||
          pairRows(link,result).some(r=>r.code===code) ||
          pairRows(link,await link.read(pairingPath)).some(r=>r.code===code)) throw uncertain();
      return {ok:true,action};
    } catch { throw uncertain(); } // A lost receipt must not cause an automatic retry.
  });
}

// Recovery resumes the gateway's own interrupted turn, never a resubmission of the user's message.
export function recoveryView(link,row) {
  const s=row.recovery_state;
  if (!['awaiting_user','failed'].includes(s?.status) || row.archived || row.run_started_at ||
      link.config.access!=='full' || typeof s.recovery_id!=='string' || !/^[a-f0-9]{32}$/.test(s.recovery_id) ||
      !Number.isSafeInteger(s.attempts) || s.attempts<0) return null;
  const key=row.key.slice(10), panel=link.panel?.get(key);
  if (panel?.running || panel?.queued || link.chat.current.has(key)) return null;
  const review=ticket(link,['recovery',row.key,s.recovery_id,s.status,s.reason,s.attempts,s.can_continue,
    row.title,row.conversation_activity_ms,row.updated_at]);
  return {review,canContinue:s.can_continue===undefined || s.can_continue===true,attempts:s.attempts,
    uncertainTools:s.reason==='tool_state_unknown'};
}
async function chatRow(link,key) {
  const list=(await link.read('/api/sessions'))?.sessions;
  if (!Array.isArray(list)) throw incompatible();
  const rows=list.filter(row=>row?.kind!=='channel' && row?.key==='websocket:'+key && !row.archived);
  if (rows.length!==1) throw stale();
  return rows[0];
}
export async function recover(link,method,params) {
  return decide(link,params,async()=>{
    const {key,review}=params;
    if (typeof key!=='string' || !/^[\w:-]{1,64}$/.test(key)) throw stale();
    const resuming=method==='recovery.continue';
    if (!resuming && method!=='recovery.dismiss') throw stale();
    const row=await chatRow(link,key);
    const view=recoveryView(link,row);
    if (!view || review!==view.review || (resuming && !view.canContinue)) throw stale();
    const id=row.recovery_state.recovery_id, attempts=view.attempts+Number(resuming);
    try {
      const receipt=await link.mutate(method,{chat_id:key,recovery_id:id});
      if (receipt?.recovery_id!==id || receipt.attempts!==attempts ||
          receipt.status!==(resuming?'resuming':'recovered') ||
          receipt.reason!==(resuming?'user_confirmed':'dismissed')) throw uncertain();
      const after=(await chatRow(link,key)).recovery_state;
      if (after?.recovery_id!==id || after.attempts!==attempts ||
          (resuming ? !((after.status==='resuming' && after.reason==='user_confirmed') ||
            (after.status==='recovered' && ['continued','committed'].includes(after.reason)))
            : after.status!=='recovered' || after.reason!=='dismissed')) throw uncertain();
      return {ok:true,action:method};
    } catch { throw uncertain(); }
  });
}
