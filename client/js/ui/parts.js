// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makePart } from '../render/part-models.js';
import { bus, S, holdView, releaseView } from '../core/state.js';
import { auth } from '../core/auth.js';
import { toLocal } from '/shared/geom.js';
import { inventory, carSpec, stock } from '/shared/garage.js';
import { departments, partList, partState, nearCounter, openStore } from '/shared/parts.js';
import { audition, workshopCue } from '../audio/garage-sound.js';

const cash = (n) => (n / 100).toLocaleString('en', { maximumFractionDigits: 2 }) + ' VC';
const button = (act, label, disabled = false, cls = '') =>
  '<button data-shop="' + act + '" class="' + cls + '" ' + (disabled ? 'disabled' : '') + '>' + label + '</button>';

// Keep a single studio per visit. The street renderer, lighting and camera
// remain untouched. When motion stops, the canvas can idle.
function bench(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(32, 1, 0.01, 20);
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const gen = new T.PMREMGenerator(renderer),
    room = new RoomEnvironment();
  const env = gen.fromScene(room, 0.034);
  room.dispose();
  gen.dispose();
  scene.environment = env.texture;
  scene.environmentIntensity = 0.83;
  for (const [x, y, z, col, p] of [
    [-2, 4, 3, 0xfff5ed, 2.6],
    [4, 0.3, 2, 0xc8dcff, 1],
    [-2, 2, -4, 0xfefeff, 3.3],
  ]) {
    const light = new T.DirectionalLight(col, p);
    light.position.set(x, y, z);
    scene.add(light);
  }
  let item,
    spin = false,
    yaw,
    pitch,
    zoom,
    w,
    h,
    last,
    frame,
    dirty;
  const drag = new Map();
  const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
  const span = () => {
    const [a, b] = [...drag.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  canvas.onpointermove = (e) => {
    const p = drag.get(e.pointerId);
    if (!p) return;
    const dist = drag.size === 2 ? span() : 0;
    if (drag.size === 1) {
      yaw += (e.clientX - p.x) * 0.013;
      pitch = clamp(pitch + (e.clientY - p.y) * 0.012, -1.56, 1.56);
    }
    p.x = e.clientX;
    p.y = e.clientY;
    if (dist > 1) zoom = clamp((zoom * span()) / dist, 0.61, 2.84);
    dirty = true;
  };
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = (e) => drag.delete(e.pointerId);
  canvas.onwheel = (e) => {
    e.preventDefault();
    e.stopPropagation();
    zoom = clamp(zoom * Math.exp(-0.0012 * e.deltaY), 0.61, 2.84);
    dirty = true;
  };
  function draw(t) {
    frame = requestAnimationFrame(draw);
    if (!item) return;
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (!width || !height) return;
    if (w !== width || h !== height) {
      w = width;
      h = height;
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      dirty = true;
    }
    if (spin && !drag.size) {
      yaw += Math.min(66, t - last || 0) * 0.00064;
      dirty = true;
    }
    last = t;
    if (!dirty) return;
    const distance = item.userData.wide ? Math.max(1.34, 2.06 / cam.aspect) : 2.27 / Math.min(1, cam.aspect);
    const dist = distance / zoom;
    cam.position.set(0, dist * Math.sin(pitch), dist * Math.cos(pitch));
    cam.lookAt(0, 0, 0);
    item.rotation.y = yaw;
    renderer.render(scene, cam);
    dirty = false;
  }
  frame = requestAnimationFrame(draw);
  function clear() {
    if (item) {
      scene.remove(item);
      item.material.dispose();
      item.geometry.dispose();
      item = null;
    }
  }
  function reset() {
    yaw = -0.41;
    pitch = 0.277;
    zoom = 1;
    dirty = true;
  }
  return {
    show(row, spec, build) {
      clear();
      item = makePart(row, true, spec, build);
      item.geometry.center();
      item.userData.wide = ['twins', 'handling', 'glow'].includes(row.asset);
      scene.add(item);
      reset();
      if (['hood', 'nose', 'tail', 'sill', 'wing', 'trim'].includes(row.key)) pitch = 0.567;
      if (row.key === 'exhaust') yaw = -0.91;
      if (row.key === 'intake' && row.n === 2) pitch = 0.58;
      if (item.userData.wide) yaw = -0.13;
    },
    reset,
    toggle() {
      spin = !spin;
      return spin;
    },
    destroy() {
      cancelAnimationFrame(frame);
      clear();
      env.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
export function initParts(app) {
  let session,
    loading = false;
  const here = () => {
    const p = app.player;
    if (!p?.active || p.ctx < 0 || p.ctx % 64 !== 0 || app.driving?.id || !S.world) return;
    const b = p.ctx >> 6;
    if (openStore(S.world, b)) return S.world.buildings[b];
  };
  const stop = () => session?.close();
  bus.on('auth', stop);
  bus.on('net', (up) => {
    if (!up) stop();
  });
  bus.on('preframe', () => {
    if (session && session.b !== here()) stop();
  });
  (app.playerTargets ||= []).push((p) => {
    const b = here();
    if (!b || !app.garage.available || session) return;
    const pos = toLocal(b, p.x, p.z),
      target = nearCounter(pos.x, pos.z);
    if (!target) return;
    const a = target.station;
    return {
      d: target.d,
      html: a.id === 'counter' ? 'SHIFT · Shop for parts' : 'Inspect parts · ' + a.name,
      act: () => open(a.id),
    };
  });
  app.parts = {
    here,
    open,
    get active() {
      return !!session;
    },
  };
  async function open(aisle = 'counter') {
    const b = here();
    if (!b || S.hold || session || loading || !app.garage.available) return;
    app.cam.unlockMouse();
    app.taxi?.dismiss();
    let data;
    try {
      loading = true;
      const r = await fetch('/api/garage', { cache: 'no-store' });
      if (!r.ok) throw Error();
      data = await r.json();
    } catch {
      return app.toast('Unable to load your cars. Reconnect and try again.', 'warn');
    } finally {
      loading = false;
    }
    if (b !== here() || session || S.hold || !app.garage.available) return;
    let spec = carSpec(data.delivered || data.cars[0]?.model) || inventory[0],
      row,
      paint = '#ff652c',
      busy = false,
      studio,
      stopSound,
      confirming = null,
      notice = '';
    const title = () => data.cars.find((c) => c.model === spec.model);
    const dialog = document.createElement('dialog');
    dialog.id = 'parts-shop';
    dialog.setAttribute('aria-label', 'SHIFT parts store');
    dialog.innerHTML = `<header><strong><i></i> SHIFT <small>PARTS GALLERY</small></strong><select aria-label="Vehicle"></select><b></b>${button('garage', 'My garage')}${button('close', '×')}</header>
   <nav aria-label="Departments"></nav>
   <main>
    <aside aria-label="Compatible parts"></aside>
    <section><div class="ps-bench"><canvas aria-label="3D part · drag to turn, pinch or scroll to zoom"></canvas>
    <div class="ps-controls">${button('spin', '360°')}${button('reset', 'Reset view')}</div>
    <small>DRAG TO ROTATE</small></div>
    <article></article></section>
   </main>
   <footer><output aria-live="polite"></output><div></div></footer>`;
    const q = (s) => dialog.querySelector(s);
    q('[data-shop=close]').setAttribute('aria-label', 'Close parts store');
    const cars = inventory
      .slice()
      .sort(
        (a, b) =>
          Number(data.cars.some((c) => c.model === b.model)) - Number(data.cars.some((c) => c.model === a.model))
      );
    q('select').innerHTML = cars
      .map(
        (s) =>
          '<option value="' +
          s.model +
          '">' +
          s.name +
          (data.cars.some((c) => c.model === s.model) ? '' : ' · Preview') +
          '</option>'
      )
      .join('');
    q('select').value = spec.model;
    function close() {
      if (session?.close !== close) return;
      session = null;
      stopSound?.();
      studio?.destroy();
      dialog.close();
      dialog.remove();
      releaseView('Parts');
    }
    document.body.append(dialog);
    dialog.showModal();
    holdView('Parts', 'Close the parts store first');
    session = { b, close };
    dialog.onpointerdown = (e) => e.stopPropagation();
    dialog.onkeydown = (e) => e.stopPropagation();
    dialog.oncancel = (e) => {
      e.preventDefault();
      if (busy) return;
      if (confirming !== null) {
        confirming = null;
        actions();
      } else close();
    };
    try {
      studio = bench(q('canvas'));
    } catch {
      close();
      return app.toast('The parts viewer needs WebGL. Close other 3D tabs and retry.', 'warn');
    }
    const ai = () => partList(spec);
    const choices = () => ai().filter((r) => (aisle === 'owned' ? title()?.owned.includes(r.id) : r.section === aisle));
    const state = () => partState(spec, title(), row, paint);
    function populate() {
      const sections = departments.filter((d) => ai().some((r) => r.section === d.id));
      if (!sections.some((s) => s.id === aisle) && aisle !== 'owned') aisle = sections[0].id;
      q('nav').innerHTML = [...sections, { id: 'owned', name: 'My parts · ' + (title()?.owned.length || 0) }]
        .map((d) =>
          button(
            'aisle:' + d.id,
            spec.ev && d.id === 'boost' ? 'Electric' : spec.ev && d.id === 'power' ? 'Control' : d.name,
            false,
            aisle === d.id ? 'selected' : ''
          )
        )
        .join('');
      q('nav .selected')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
      q('header b').textContent = cash(data.balance);
    }
    function list() {
      const el = q('aside'),
        left = el.scrollLeft,
        top = el.scrollTop;
      const rows = choices();
      el.innerHTML =
        rows
          .map((r) => {
            const p = partState(spec, title(), r, paint);
            const id = ai().indexOf(r) + 1;
            return button(
              'part:' + r.id,
              '<small>' +
                String(id).padStart(2, '0') +
                ' &nbsp; ' +
                r.family +
                '</small><span>' +
                r.label +
                '</span><b>' +
                (p.fitted ? 'Fitted' : p.have ? 'Owned' : cash(p.price)) +
                '</b>',
              false,
              r === row ? 'selected' : ''
            );
          })
          .join('') || '<p>Parts bought for this car will appear here.</p>';
      el.scrollLeft = left;
      el.scrollTop = top;
    }
    function choose(id) {
      row = choices().find((r) => r.id === id) || choices()[0];
      confirming = null;
      stopSound?.();
      notice = '';
      list();
      const card = q('article');
      q('.ps-bench').hidden = !row;
      if (!row) {
        card.innerHTML =
          '<h2>Your parts shelf</h2><p>Browse a department and choose Buy part to store a part here, or Install now to fit it immediately.</p>';
        actions();
        return;
      }
      const p = state();
      studio.show(row, spec, p.next);
      const listen = ['induction', 'motor', 'intake', 'engine', 'exhaust', 'gearbox', 'map', 'bias', 'inverter', 'battery'].includes(row.key);
      const status = title() ? 'Fits ' + spec.name : 'Preview · ' + spec.name;
      const stats = p.stats.length ? p.stats : [p.fitted ? 'Currently fitted' : row.family];
      card.innerHTML =
        '<small>' +
        status + (p.have ? '' : ' · US reference price') +
        '</small><h2>' +
        row.label +
        '</h2><p>' +
        row.description +
        '</p><div>' +
        stats.map((s) => '<span>' + s + '</span>').join('') +
        (listen ? button('listen', 'Hear sound') : '') +
        (row.key === 'paint' ? '<label>Color <input type="color" value="' + paint + '"></label>' : '') +
        '</div>';
      q('section').scrollTop = 0;
      actions();
    }
    function actions() {
      const wallet = q('output'),
        buttons = q('footer div');
      buttons.innerHTML = '';
      q('select').disabled = busy || confirming !== null;
      q('input')?.toggleAttribute('disabled', busy || confirming !== null);
      if (!row) {
        wallet.textContent = title() ? 'Nothing stored yet.' : 'Buy a vehicle at the dealership first.';
        return;
      }
      const p = state(),
        payable = title() && data.enabled && p.price <= data.balance;
      if (confirming !== null) {
        wallet.textContent =
          (confirming ? 'Install ' : 'Store ') +
          row.label +
          ' · ' +
          spec.name +
          ' · ' +
          (p.price ? cash(p.price) : 'Free') +
          '?';
        buttons.innerHTML =
          button('back', 'Cancel', busy) +
          button('pay', busy ? 'Saving…' : p.price ? 'Pay ' + cash(p.price) : 'Confirm install', busy, 'primary');
        return;
      }
      wallet.textContent =
        notice ||
        (!title()
          ? 'Preview only. Buy this model at the dealership first.'
          : !data.enabled
            ? 'Purchases are paused.'
            : !payable
              ? 'Not enough VC.'
              : p.fitted
                ? 'Already installed on this car.'
                : !p.canFit
                  ? row.key === 'alloy'
                    ? 'Fit an aftermarket wheel first.'
                    : row.key === 'paint'
                      ? 'Choose a different color.'
                      : 'Fit a body accessory first.'
                  : p.have
                    ? 'In My parts · Free to install.'
                    : cash(p.price) + ' · Buy for later or fit it now.');
      buttons.innerHTML =
        (p.have ? '' : button('store', 'Buy part', !payable)) +
        button('install', p.fitted ? 'Installed' : 'Install now', !payable || p.fitted || !p.canFit, 'primary');
    }
    async function purchase() {
      if (busy || confirming === null || !title() || b !== here()) return;
      const install = confirming,
        request = {
          op: 'part',
          model: spec.model,
          b: b.idx,
          version: title().version,
          part: row.id,
          total: state().price,
          install,
          ...(row.key === 'paint' ? { paint } : {}),
        };
      busy = true;
      actions();
      try {
        data = await auth.call('/api/garage', request);
        if (session?.close !== close) return;
        if (install) workshopCue(app.sfx);
        populate();
        choose(row.id);
        notice = row.label + (install ? ' installed and saved.' : ' stored in My parts.');
      } catch (err) {
        notice = err.message;
      } finally {
        busy = false;
        confirming = null;
        if (session?.close === close) actions();
      }
    }
    function reload() {
      q('aside').scrollTop = 0;
      q('aside').scrollLeft = 0;
      populate();
      choose();
    }
    q('select').onchange = (e) => {
      if (busy || confirming !== null) return;
      spec = carSpec(e.target.value);
      reload();
    };
    dialog.onchange = (e) => {
      if (e.target.type === 'color' && !busy && confirming === null) {
        paint = e.target.value;
        choose(row.id);
      }
    };
    dialog.onclick = (e) => {
      const btn = e.target.closest('button');
      if (!btn || btn.disabled || busy) return;
      const cmd = btn.dataset.shop;
      if (cmd === 'close') return close();
      if (cmd === 'spin') return btn.classList.toggle('selected', studio.toggle());
      if (cmd === 'reset') return studio.reset();
      if (cmd === 'pay') return purchase();
      if (cmd === 'back') {
        confirming = null;
        return actions();
      }
      if (confirming !== null) return;
      if (cmd === 'garage') {
        close();
        return app.garage.open('garage');
      }
      if (cmd.startsWith('aisle:')) {
        aisle = cmd.slice(6);
        return reload();
      }
      if (cmd.startsWith('part:')) return choose(cmd.slice(5));
      if (cmd === 'listen') {
        stopSound?.();
        stopSound = audition(app.sfx, { model: spec.model, build: state().next });
        return;
      }
      if (cmd === 'store' || cmd === 'install') {
        confirming = cmd === 'install';
        actions();
      }
    };
    reload();
  }
}
