// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { auth } from '../core/auth.js';
import { controlsReady, saveControls } from '../core/prefs.js';
import { bindings, parseBindings, DEFAULTS, ACTIONS, PAD, SLOTS, assignBinding, validInput, normalizeKey, keyName } from '../player/bindings.js';

export function controlsTab(d, body) {
  const account = auth.account?.id;
  if (!controlsReady()) {
    body.innerHTML = '<p class="hint">Could not load your controls. Reopen Settings after reconnecting.</p>';
    return;
  }
  body.innerHTML = `<section id="play-controls">
    <div class="bind-heading"><div><h4>On-foot controls</h4><span class="dim">Only your account</span></div>
    <button class="btn primary" type="button" data-save-controls>Save changes</button></div>
    <div class="bind-switch" role="group" aria-label="Input device">
      <button type="button" data-device="keys" class="btn">Keys &amp; mouse</button>
      <button type="button" data-device="pad" class="btn">Gamepad</button>
      <button type="button" data-device="touch" class="btn">Touch</button>
    </div>
    <p class="hint bind-info"></p>
    <div class="bind-list"></div>
    <div class="bind-feedback"><button type="button" class="btn small" data-reset-controls>Restore defaults</button>
    <span role="status" aria-live="polite"></span></div>
  </section>`;
  const root = body.querySelector('#play-controls'), q = sel => root.querySelector(sel);
  let draft = parseBindings(JSON.stringify(bindings)), device = 'keys', capture = null, saving = false;
  const notify = message => { q('[role=status]').textContent = message; };
  const update = message => {
    const dirty = JSON.stringify(draft) !== JSON.stringify(bindings);
    q('[data-save-controls]').disabled = !dirty || saving;
    notify(message || (dirty ? 'Unsaved changes' : ''));
  };
  function render() {
    capture = null;
    for (const button of root.querySelectorAll('[data-device]')) {
      button.setAttribute('aria-pressed', String(button.dataset.device === device));
    }
    q('.bind-info').textContent = ({
      keys:'Choose a binding, then press a letter, Shift, Space, an arrow or a mouse button (except left click). Esc cancels. A used binding swaps actions. In Play, your keys take priority over shortcuts.',
      pad:'Choose buttons for a standard controller. In menus, A still confirms and B goes back. A used button swaps actions.',
      touch:'Choose the position of each action. Moving a button swaps it with the one in that spot.'
    })[device];
    const group = draft[device], options = device === 'pad' ? PAD : SLOTS;
    const rows = Object.entries(group).map(([name,code])=>{
      const title = ACTIONS[name], attr = 'data-bind="'+name+'" aria-label="'+title+'"';
      const field = device === 'keys'
        ? '<button type="button" class="btn" '+attr+'>'+keyName(code)+'</button>'
        : '<select class="input" '+attr+'>'+options.map((v,i)=>v ?
          '<option value="'+i+'"'+(i===code?' selected':'')+'>'+v+'</option>':'').join('')+'</select>';
      return '<div class="bind-row"><span>'+title+'</span>'+field+'</div>';
    });
    const option = device === 'pad' ? 'swapSticks' : 'leftHand';
    const extra = device === 'keys' ? '' : '<label class="bind-extra"><input type="checkbox" data-extra="'+option+'"'+(draft[option]?' checked':'')+'>'+
      (device === 'pad' ? 'Move with right stick, look with left' : 'Move with right thumb, actions on left')+'</label>';
    q('.bind-list').innerHTML = rows.join('') + extra;
  }
  function endCapture() {
    if (!capture) return;
    const button = capture;
    capture = null;
    button.removeAttribute('aria-pressed');
    button.textContent = keyName(draft.keys[button.dataset.bind]);
    update();
  }
  function assign(name, code) {
    const other = assignBinding(draft[device], name, code);
    render();
    q('[data-bind="'+name+'"]').focus({preventScroll:true});
    update(other ? ACTIONS[name]+' ↔ '+ACTIONS[other]+' swapped' : '');
  }
  function record(e) {
    if (!capture || !capture.isConnected || document.activeElement !== capture) return;
    if (e.type === 'mousedown' && e.button === 0) return;
    if (e.code === 'Tab') { endCapture(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) { endCapture(); return; }
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.code === 'Escape') { endCapture(); return; }
    if (e.repeat) return;
    const code = e.type === 'mousedown' ? 'Mouse'+e.button : normalizeKey(e.code);
    if (!validInput('keys',code)) { notify('That input is reserved. Choose another or press Esc.'); return; }
    assign(capture.dataset.bind,code);
  }
  // Only listen during capture. Escape cancels that binding before the parent dialog can close.
  const stop = new AbortController();
  for (const type of ['keydown','mousedown']) window.addEventListener(type,record,{capture:true,signal:stop.signal});
  d.done.then(()=>stop.abort());
  root.oncontextmenu = e => e.preventDefault();
  root.addEventListener('focusout', endCapture);
  root.onchange = e => {
    const el = e.target;
    if (el.dataset.bind) assign(el.dataset.bind,Number(el.value));
    if (el.dataset.extra) { draft[el.dataset.extra] = el.checked; update(); }
  };
  root.onclick = async e => {
    const b = e.target.closest('button');
    if (!b || saving) return;
    endCapture();
    if (b.dataset.device) { device = b.dataset.device; render(); update(); }
    else if (b.dataset.bind) {
      b.focus(); capture = b; b.textContent = 'Press…'; b.setAttribute('aria-pressed','true');
      notify('Listening · Esc cancels');
    } else if (b.hasAttribute('data-reset-controls')) {
      draft[device] = {...DEFAULTS[device]};
      if (device === 'pad') draft.swapSticks = false;
      if (device === 'touch') draft.leftHand = false;
      render(); update('Defaults for this device · Save to apply');
    } else if (b.hasAttribute('data-save-controls')) {
      saving = true; root.inert = true; update('Saving…');
      let result;
      try { await saveControls(account, draft); result = 'Saved to your account'; }
      catch { result = 'Not saved. Check your connection and try again.'; }
      finally { saving = false; root.inert = false; update(result); }
    }
  };
  render(); update();
  return () => stop.abort();
}
