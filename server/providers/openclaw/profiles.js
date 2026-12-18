// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// OpenClaw profiles are not MVW accounts. Never expose identities, email addresses or linked credentials.
import { createHmac, randomBytes } from 'node:crypto';
const keys = new WeakMap(), pending = new WeakSet();
const fail = (code,message)=>{ throw Object.assign(new Error(message),{code}); };
const label = v=>typeof v==='string' && v.trim()===v && !!v && v.length<=128 && !/[@<>\\/\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(v);

async function list(link) {
  let result;
  try { result=await link.request('users.list',{}); } catch { /* Don't surface identity errors. */ }
  if (!Array.isArray(result?.profiles)) fail('unavailable','OpenClaw did not provide a profile list.');
  if (!keys.has(link)) keys.set(link,randomBytes(32));
  const profiles=result.profiles.filter(p=>p && !p.mergedInto && typeof p.id==='string' && p.id.length && p.id.length<=128);
  const counts = new Map(), ids = new Map();
  for (const p of profiles) {
    const name=String(p.displayName || '').toLowerCase();
    ids.set(p.id,(ids.get(p.id)||0)+1);
    counts.set(name,(counts.get(name)||0)+1);
  }
  return profiles.map(p=>{
    const name=label(p.displayName) ? p.displayName : null;
    const editable=name && counts.get(name.toLowerCase())===1 && Number.isSafeInteger(p.updatedAt) &&
      link.offers('users.setDisplayName') && ids.get(p.id)===1;
    const choice=editable ? createHmac('sha256',keys.get(link)).update(JSON.stringify([link.connectionId,link.hellos,
      p.id,name,p.updatedAt,p.role,p.effectiveRole])).digest('hex') : undefined;
    return {id:p.id,view:{name,role:label(p.effectiveRole) ? p.effectiveRole : null,
      source:['assigned','githubLogin','default'].includes(p.roleSource) ? p.roleSource : null, ...(choice ? {choice} : {})}};
  });
}
export async function profileCall(link,method,p,access) {
  if (access!=='full'||!link.grants('operator.admin')) fail('forbidden','Gateway admin access is required to view profiles.');
  if (!link.offers('users.list')) fail('unsupported','OpenClaw profiles are unavailable.');
  if (method==='profile.list') return {profiles:(await list(link)).map(x=>x.view)};
  if (method!=='profile.rename'||!link.offers('users.setDisplayName')) fail('unsupported','Profile editing is unavailable.');
  if (!label(p.name)||typeof p.choice!=='string'|| !/^[0-9a-f]{64}$/.test(p.choice)) fail('bad_request','Choose a profile and enter a display name, not an address.');
  if (pending.has(link)) fail('conflict','Another profile change is pending.');
  pending.add(link);
  try {
    const profiles=await list(link), selected=profiles.find(x=>x.view.choice===p.choice);
    if (!selected) fail('conflict','The profile changed. Refresh Profiles and review the current name.');
    if (profiles.some(x=>x.id!==selected.id && x.view.name?.toLowerCase()===p.name.toLowerCase()))
      fail('conflict','Choose a different display name. Another profile has this name.');
    if (p.name===selected.view.name) return {verified:true};
    try {
      const r=await link.request('users.setDisplayName',{profileId:selected.id,displayName:p.name},{againMs:0,timeoutMs:14000});
      if (r?.profile?.id===selected.id && r.profile.displayName===p.name &&
          (await list(link)).some(x=>x.id===selected.id && x.view.name===p.name)) return {verified:true};
    } catch { /* Never retry a profile change. */ }
    fail('unconfirmed','Name not verified. Refresh Profiles before retrying. OpenClaw may require its own signed-in administrator.');
  } finally { pending.delete(link); }
}
