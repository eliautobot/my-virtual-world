// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// One serialized, read-only sampler per connection. It never replays a chat, creates a
// session or broadcasts the provider's run data (which may include prompts and keys).
export function observeActivity(link, monitor, schedule=setTimeout) {
  let active=new Map(), failures=0, timer;
  const signal=link.controller.signal;
  function publish(rows, unknown=false) {
    const next=new Map();
    for (const row of rows) {
      const id=row?.agentKey;
      if (!link.desks.has(id)) continue;
      const task=typeof row.task==='string' ? row.task.trim().slice(0,96) : '';
      next.set(id, task || 'Working');
    }
    for (const id of new Set([...active.keys(),...next.keys()])) {
      if (active.get(id)===next.get(id)) continue;
      link.emit({type:'agent.activity',agentKey:id,active:next.has(id),
        task:next.get(id) || '', ...(unknown ? {unknown:true} : {})});
    }
    active=next;
  }
  async function poll() {
    let delay=15000;
    try {
      if (signal.aborted) return;
      if (link.status?.state!=='connected') { publish([],true); return; }
      const rows=await monitor(link);
      if (signal.aborted) return;
      if (!Array.isArray(rows) || link.status?.state!=='connected') throw Error();
      publish(rows);
      failures=0;
    } catch (e) {
      if (signal.aborted) return;
      failures++;
      delay=[401,403,404,405].includes(e.status) ? 300000 :
        Math.min(300000,Math.max(e.status===429?60000:0,15000*2**Math.min(failures,5)));
      // A transient failure isn't a completion. Don't leave a desk busy forever either.
      if (failures>=2 || delay>=60000) publish([],true);
    } finally {
      if (!signal.aborted) timer=schedule(poll,delay).unref();
    }
  }
  signal.addEventListener('abort',()=>{clearTimeout(timer);publish([],true);},{once:true});
  timer=schedule(poll,1500).unref();
  return () => publish([],true);
}
