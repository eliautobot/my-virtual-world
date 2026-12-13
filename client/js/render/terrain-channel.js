// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Keep ownership of the small request descriptors until the corresponding replies arrive.
// Otherwise a failed module fetch, crashed worker or lost message permanently fills the
// scheduler's two slots. Retrying must not double-attach lakes or deliver pre-edit tiles.
const localQueue = [];
function pump() {
  const job = localQueue[0];
  try { job(); } finally {
    localQueue.shift();
    if (localQueue.length) requestAnimationFrame(pump);
  }
}
function localJob(fn) {
  if (localQueue.push(fn) === 1) requestAnimationFrame(pump);
}

export function terrainChannel(slot, initial, receive) {
  const pending = new Map(), url = new URL('./terrain.worker.js', import.meta.url);
  let init = initial, port, timer, attempt = 0, announced = false, stopped = false;
  function watch() {
    clearTimeout(timer); timer = null;
    if (port && !port.local && (!port.ready || pending.size)) timer = setTimeout(recover, 8000);
  }
  function recover() {
    if (stopped || !port) return;
    clearTimeout(timer);
    port.terminate();
    port = null;
    attempt++;
    timer = setTimeout(start, attempt === 1 ? 100 : attempt === 2 ? 0 : 5000);
  }
  function accept(p, m) {
    if (p !== port || stopped) return;
    if (m.op === 'ready') {
      p.ready = true;
      if (!announced) { announced = true; receive(m); }
    } else {
      if (m.op === 'error' && m.id == null) { recover(); return; }
      const job = pending.get(m.id);
      if (!job || (job.epoch != null && (m.epoch ?? 0) !== job.epoch)) return;
      pending.delete(m.id);
      receive(m);
    }
    watch();
  }
  async function start() {
    if (stopped) return;
    try {
      if (attempt % 3 < 2) {
        const p = port = new Worker(attempt ? new URL('?retry=' + attempt, url) : url, { type: 'module' });
        p.onmessage = e => accept(p, e.data);
        p.onerror = p.onmessageerror = e => {
          if (p !== port) return;
          e.preventDefault();
          recover();
        };
      } else {
        // Worker creation may be denied entirely. Isolate each lane's height cache;
        // across all lanes admit just one local job per display frame.
        const { runTerrain } = await import(new URL('?local=' + slot + '&retry=' + attempt, url));
        if (stopped) return;
        const p = port = { local: true, terminate() {}, postMessage(m) {
          localJob(() => { if (port === p) runTerrain(m, result => accept(p, result)); });
        } };
      }
      port.postMessage(init);
      for (const job of pending.values()) port.postMessage(job);
      watch();
    } catch {
      // Includes synchronous Worker construction errors and a temporarily offline tab.
      port ??= { terminate() {} };
      recover();
    }
  }
  start();
  return {
    postMessage(m) {
      if (stopped) return;
      if (m.op === 'ground') {
        init = { ...init, ...m, op: 'init' };
        for (const [id, job] of pending) if (job.op === 'tile' || job.op === 'detail') pending.delete(id);
      } else pending.set(m.id, m);
      if (!port) return;   // replayed by start()
      try { port.postMessage(m); } catch { recover(); return; }
      if (!timer && !port.local) watch();
    },
    terminate() {
      stopped = true; clearTimeout(timer); port?.terminate(); port = null; pending.clear();
    },
  };
}
