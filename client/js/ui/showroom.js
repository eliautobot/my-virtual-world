// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as T from 'three';
import { S, bus, holdView, releaseView } from '../core/state.js';
import { auth } from '../core/auth.js';
import { toLocal } from '/shared/geom.js';
import { inventory, carSpec, stock } from '/shared/garage.js';
import { doorCount, COUNTER } from '/shared/showroom.js';
import { vehicleRig } from '/shared/vehicle-specs.js';
import { roadHandling } from '/shared/vehicle-tuning.js';
import { audition } from '../audio/garage-sound.js';

const money = (n) => (n / 100).toLocaleString('en', { maximumFractionDigits: 2 }) + ' VC';
const btn = (k, t, active = false, off = false) =>
  '<button data-salon="' +
  k +
  '" ' +
  (off ? 'disabled ' : '') +
  'class="' +
  (active ? 'chosen' : '') +
  '">' +
  t +
  '</button>';
const pad = (n) => String(n).padStart(2, '0');
const doorLabels = ['Driver', 'Passenger', 'Rear left', 'Rear right'];
const seatLabel = (s, i) =>
  s.role === 'driver'
    ? 'Driver'
    : s.row === 0
      ? 'Passenger'
      : s.x > 0.15
        ? 'Rear left'
        : s.x < -0.15
          ? 'Rear right'
          : 'Rear middle';
const pos = new T.Vector3(),
  aim = new T.Vector3();
export function initSalon(app) {
  let session = null,
    loading = false;
  const here = () => {
    const p = app.player;
    if (!p?.active || p.ctx < 0 || p.ctx % 64 !== 0) return;
    for (const a of app.showrooms?.values() || []) if (a.B?.idx === p.ctx >> 6 && a.B.salon) return a;
  };
  const stop = () => session?.close();
  bus.on('net', (up) => {
    if (!up) stop();
  });
  bus.on('auth', stop);
  bus.on('frame', (dt) => session?.frame(dt));
  (app.playerTargets ||= []).push((p) => {
    const place = here();
    if (!place || !app.garage?.available || session) return;
    const l = toLocal(place.B, p.x, p.z);
    const desk = Math.hypot(l.x, l.z - COUNTER.z);
    if (desk < 3.2) return { d: Math.max(0.1, desk - 1.25), html: 'Aurum · Select and buy a car', act: () => open() };
    for (const d of place.rows) {
      if (!d.car) continue;
      if (d === place.centre) {
        const r = Math.hypot(l.x - d.x, l.z - d.z);
        if (r < 5.4) return { d: r - 3.39, html: 'Inspect turntable · Sit inside', act: () => open(d) };
      } else {
        const q = toLocal({ ...d, rot: (d.yaw * 180) / Math.PI }, l.x, l.z);
        const r = Math.hypot(
          Math.max(0, Math.abs(q.x) - d.car.dim.W * 0.5),
          Math.max(0, Math.abs(q.z) - d.car.dim.L * 0.5)
        );
        if (r < 1.6) return { d: r, html: 'Sit in ' + carSpec(d.model).name + ' · Display only', act: () => open(d) };
      }
    }
  });
  app.salon = {
    open,
    here,
    get active() {
      return !!session;
    },
  };
  async function open(exhibit = null, select = null) {
    const lot = here();
    if (!lot || session || loading || S.hold || !app.garage.available || app.driving.id) return;
    app.cam.unlockMouse();
    app.taxi?.dismiss();
    let data;
    loading = true;
    // A walk-up exhibit goes straight into the seat. Start its detail while
    // the account request is in flight, without waiting for the next frame.
    if (exhibit) lot.inspect(exhibit);
    try {
      const res = await fetch('/api/garage', { cache: 'no-store' });
      if (!res.ok) throw Error();
      data = await res.json();
    } catch {
      if (exhibit) lot.inspect(null);
      return app.toast('Unable to load your garage. Reconnect and try again.', 'warn');
    } finally {
      loading = false;
    }
    if (lot !== here() || S.hold || session) {
      if (exhibit) lot.inspect(null);
      return;
    }
    let row = exhibit || lot.choose(select || lot.centre.model),
      spec = carSpec(row.model),
      seat = -1,
      spin = false,
      pan = 0,
      tilt = 0,
      zoom = 1,
      tab = 'list',
      beforePayment = 'list',
      listTop = 0,
      busy = false,
      stopSound,
      activePointer = null,
      receipt = '';
    if (!exhibit) lot.inspect(row);
    const title = () => data.cars.find((t) => t.model === spec.model);
    const dialog = document.createElement('dialog');
    dialog.id = 'aurum';
    dialog.setAttribute('aria-label', 'Aurum dealership');
    dialog.innerHTML =
      '<div class="s-glass"></div><header><div class="s-brand"><i></i><div>A U R U M<small>MOTOR GALLERY</small></div></div><span></span>' +
      btn('garage', 'My garage') +
      btn('leave', 'Close ×') +
      '</header><div class="s-look" aria-label="Drag to rotate or look around"></div><section class="s-panel"></section><div class="s-dock"></div><output></output>';
    const q = (s) => dialog.querySelector(s);
    const a = app.stage.camera,
      orig = a.fov;
    document.body.append(dialog);
    dialog.showModal();
    holdView('Showroom', 'Leave the showroom preview first');
    const roomName = 'Showroom';
    const resetDoors = () => row.want.fill(0);
    function close() {
      if (session?.close !== close) return;
      resetDoors();
      stopSound?.();
      session = null;
      lot.inspect(null);
      spin = false;
      a.fov = orig;
      a.updateProjectionMatrix();
      dialog.close();
      dialog.remove();
      releaseView(roomName);
    }
    function sit(i) {
      seat = i;
      spin = false;
      pan = 0;
      tilt = 0;
      zoom = 1;
      tab = 'cabin';
      render();
    }
    function outside() {
      seat = -1;
      pan = 0;
      tilt = 0;
      zoom = 1;
      tab = row === lot.centre ? 'list' : 'cabin';
      spin = false;
      render();
    }
    function selectCar(s) {
      if (tab === 'list' && row === lot.centre && s === spec && seat < 0) return;
      resetDoors();
      stopSound?.();
      row = lot.choose(s.model);
      lot.inspect(row);
      spec = s;
      row.yaw = -0.94;
      receipt = '';
      outside();
    }
    let cabinLabel;
    function updateCabinLabel() {
      if (!cabinLabel) return;
      const status = seat >= 0 && lot.interiorStatus;
      const text = status === 'loading' ? 'Loading detailed interior…'
        : status === 'retry' ? 'Basic interior · Retrying shortly' : 'Sit inside · Display only';
      if (cabinLabel.textContent !== text) cabinLabel.textContent = text;
      if (!status) cabinLabel = null;
    }
    // Use the actual floor, car, door channels and seat transforms. This
    // camera never sets vehicleId or sends steering, entry or throttle.
    function frame(dt) {
      if (here() !== lot || !row.car || app.driving.id) return close();
      const car = row.car;
      updateCabinLabel();
      if (spin) {
        if (row === lot.centre) row.yaw += Math.min(dt, 0.08) * 0.55;
        else pan += Math.min(dt, 0.08) * 0.55;
      }
      const mobile = innerWidth < 760 && innerWidth < innerHeight;
      const ratio = a.aspect;
      if (seat >= 0) {
        const s = car.asset.seats[seat];
        if (s.role === 'driver') pos.fromArray(car.asset.cockpit.eye);
        else pos.set(s.x, Math.min(s.lining - 0.095, s.top + 0.7), s.back + 0.13);
        aim
          .set(Math.sin(pan) * Math.cos(tilt - 0.35), Math.sin(tilt - 0.35), Math.cos(pan) * Math.cos(tilt - 0.35))
          .add(pos);
        car.group.localToWorld(pos);
        car.group.localToWorld(aim);
        a.fov = (mobile ? 100 : 80) * zoom;
      } else {
        const focus = row === lot.centre;
        const d = focus ? 4.96 : 4.03;
        const angle = focus ? 0 : pan;
        const h = car.dim.H * 0.47 + row.y;
        pos.set(row.x + d * Math.sin(angle), h + d * (0.24 + tilt), row.z + d * Math.cos(angle));
        aim.set(row.x, h, row.z);
        lot.hall.localToWorld(pos);
        lot.hall.localToWorld(aim);
        const R = Math.hypot(car.dim.L, car.dim.W) * 0.5;
        const need = (1.13 * R) / Math.sqrt(Math.max(1, d * d - R * R));
        const usable = mobile ? 0.9 : Math.max(0.48, 1 - (q('.s-panel').offsetWidth + 70) / innerWidth);
        a.fov = T.MathUtils.clamp(
          ((2 * Math.atan(Math.max(0.38, need / (ratio * usable))) * 180) / Math.PI) * zoom,
          27,
          127
        );
      }
      a.near = 0.029;
      a.position.copy(pos);
      a.lookAt(aim);
      a.updateProjectionMatrix();
      const offset = mobile ? 0 : (q('.s-panel').offsetWidth + 30) / innerWidth;
      a.projectionMatrix.elements[8] = offset;
      a.projectionMatrix.elements[9] = mobile ? -0.39 : 0.025;
      a.projectionMatrixInverse.copy(a.projectionMatrix).invert();
      a.updateMatrixWorld(true);
    }
    session = { frame, close };
    const note = (t) => {
      q('output').textContent = t;
      q('output').hidden = !t;
    };
    function render() {
      note('');
      // Preserve the position of the catalogue across model changes,
      // door previews, the optional details tab and cancelled purchases.
      const previousList = q('.s-list');
      if (previousList) listTop = previousList.scrollTop;
      const restoreFocus = previousList?.contains(document.activeElement);
      const b = row.car.dim,
        own = title(),
        inside = seat >= 0;
      const rig = app.driving.rigs && vehicleRig(app.driving.rigs, { k: spec.k, id: spec.slot });
      const tuning = rig && roadHandling(rig, spec.slot);
      const info = [
        ['Drive', spec.ev ? 'Electric' : ['z32','gtr','f40','f8','rx7'].includes(spec.model) ? 'Twin turbo' : spec.model === 'p930' ? 'Turbo' : 'Petrol'],
        ['Seating', spec.seats + ' seats'],
        ['Length', b.L.toFixed(2) + ' m'],
        ['Width', b.W.toFixed(2) + ' m'],
        ['Height', b.H.toFixed(2) + ' m'],
        ['Doors', doorCount(spec.model)],
      ];
      if (tuning)
        info.push(
          ['Mass', Math.round(tuning.mass).toLocaleString('en') + ' kg'],
          ['Road limit', Math.round(tuning.maxSpeed * 3.6) + ' km/h']
        );
      q('header span').textContent = money(data.balance);
      let html =
        '<div class="s-kicker">' +
        pad(inventory.indexOf(spec) + 1) +
        ' / ' +
        inventory.length +
        ' &nbsp; · &nbsp; ' +
        spec.category +
        '</div><h2>' +
        spec.name +
        '</h2>';
      html +=
        '<nav>' +
        btn('list', 'Cars', tab === 'list') +
        btn('details', 'Details', tab === 'details') +
        btn('cabin', 'Seats & doors', tab === 'cabin') +
        '</nav>';
      if (tab === 'list') {
        html +=
          '<div class="s-list">' +
          inventory
            .map((s, i) =>
              btn(
                'choose:' + s.model,
                '<i style="background:' +
                  s.paint +
                  '"></i><span>' +
                  s.name +
                  '<small>' +
                  s.category +
                  ' · ' +
                  s.seats +
                  ' seats</small></span><b>' +
                  (data.cars.some((t) => t.model === s.model) ? 'Owned' : money(s.price)) +
                  '</b>',
                s === spec
              )
            )
            .join('') +
          '</div>';
      } else if (tab === 'confirm') {
        html +=
          '<h3>Confirm purchase</h3><p>One ' +
          spec.name +
          ' in factory trim. Your title is saved to My garage.</p><p>' +
          spec.priceBasis + ' · ' + spec.priceModel +
          '</p><dl><dt>Price</dt><dd>' +
          money(spec.price) +
          '</dd><dt>Balance after purchase</dt><dd>' +
          money(data.balance - spec.price) +
          '</dd></dl>' +
          btn('cancel', 'Cancel') +
          btn('pay', 'Pay ' + money(spec.price), true);
      } else if (tab === 'receipt') {
        html += '<h3>Your car is ready</h3><p class="s-receipt"></p>' + btn('leave', 'Back to the showroom', true);
      } else {
        if (tab === 'cabin') {
          html +=
            '<div class="s-tag" role="status"></div><div class="s-grid">' +
            row.car.asset.seats.map((s, i) => btn('seat:' + i, seatLabel(s, i), i === seat)).join('') +
            '</div>';
          html +=
            '<div class="s-tag">Doors</div><div class="s-grid">' +
            doorLabels
              .slice(0, doorCount(spec.model))
              .map((s, i) => btn('door:' + i, (row.want[i] ? 'Close ' : 'Open ') + s.toLowerCase(), row.want[i]))
              .join('') +
            '</div>';
        } else {
          html += '<dl>' + info.map(([k, v]) => '<dt>' + k + '</dt><dd>' + v + '</dd>').join('') + '</dl>';
          html += '<small><a href="/assets/vehicles/VEHICLE-REFERENCE-RECORD.txt" download style="color:inherit">Vehicle references (.txt)</a></small>';
        }
      }
      if (tab !== 'confirm' && tab !== 'receipt') {
        if (!own && spec.priceModel !== spec.name)
          html += '<small>' + spec.priceBasis + ' · ' + spec.priceModel + '</small>';
        if (row !== lot.centre) html += btn('stage', 'Show on the turntable →', true);
        else {
          html +=
            '<footer><div><small>' +
            (own ? 'In your garage' : spec.priceBasis) +
            '</small><strong>' +
            money(spec.price) +
            '</strong></div>' +
            btn(
              own ? 'collect' : 'buy',
              own ? 'Collect outside' : 'Buy car',
              true,
              !own && (!data.enabled || data.balance < spec.price)
            ) +
            '</footer>';
          if (!own && (!data.enabled || data.balance < spec.price))
            html += '<small>' + (!data.enabled ? 'Sales paused' : 'Not enough Virtual Coin') + '</small>';
        }
      }
      const panel = q('.s-panel');
      panel.innerHTML = html;
      panel.scrollTop = 0;
      if (tab === 'list') {
        const list = q('.s-list');
        list.scrollTop = listTop;
        for (const button of list.children) button.setAttribute('aria-pressed', button.classList.contains('chosen'));
        if (restoreFocus) list.querySelector('.chosen')?.focus({ preventScroll: true });
      }
      if (tab === 'confirm') q('[data-salon=cancel]').focus({ preventScroll: true });
      if (tab === 'receipt') q('.s-receipt').textContent = receipt;
      q('.s-dock').innerHTML =
        '<small>' +
        (inside ? 'Drag to look around · Display only' : 'Drag to rotate · Scroll to zoom') +
        '</small><div>' +
        (inside ? btn('out', 'Exit seat') : btn('spin', spin ? 'Pause' : '360° spin', spin)) +
        btn('seat:0', inside ? 'Driver' : 'Sit inside', seat === 0) +
        btn('doors', row.want.some(Boolean) ? 'Close doors' : 'Open doors') +
        btn('sound', spec.ev ? 'Motor' : 'Rev test') +
        '</div>';
      dialog.dataset.inside = String(inside);
      cabinLabel = q('.s-tag[role=status]');
      updateCabinLabel();
    }
    async function collect(paid) {
      let result;
      try {
        result = await app.driving.command('deliver', 0, { model: spec.model });
        app.garage.mark(result);
      } catch (e) {
        if (!paid) throw e;
        receipt = 'Purchase saved. ' + e.message + ' You can collect later from My garage.';
      }
      if (result)
        receipt =
          'Pickup bay ' +
          pad(result.bay) +
          ' · Right out front. Leave through the glass entrance and follow the pickup marker. Press E beside the car.';
      tab = 'receipt';
      render();
    }
    if (!exhibit) row.yaw = -0.94;
    if (exhibit) sit(0);
    else render();
    dialog.oncancel = (e) => {
      e.preventDefault();
      if (busy) return;
      if (tab === 'confirm') {
        tab = beforePayment;
        render();
      } else if (seat >= 0) outside();
      else close();
    };
    dialog.onkeydown = (e) => {
      e.stopPropagation();
      if (!busy && e.code === 'KeyE' && seat >= 0) outside();
    };
    dialog.onpointerdown = (e) => e.stopPropagation();
    const look = q('.s-look');
    look.onpointerdown = (e) => {
      look.setPointerCapture(e.pointerId);
      activePointer = [e.clientX, e.clientY];
      spin = false;
    };
    look.onpointermove = (e) => {
      if (!activePointer) return;
      const dx = e.clientX - activePointer[0],
        dy = e.clientY - activePointer[1];
      activePointer = [e.clientX, e.clientY];
      if (seat >= 0) pan = T.MathUtils.clamp(pan + dx * 0.008, -2.85, 2.85);
      else if (row === lot.centre) row.yaw += dx * 0.009;
      else pan -= dx * 0.009;
      tilt = T.MathUtils.clamp(tilt + dy * 0.005, seat >= 0 ? -1.04 : -0.18, seat >= 0 ? 1.2 : 0.87);
    };
    look.onpointerup = look.onlostpointercapture = () => {
      activePointer = null;
      if (q('[data-salon=spin]')) {
        q('[data-salon=spin]').textContent = '360° spin';
        q('[data-salon=spin]').classList.remove('chosen');
      }
    };
    look.onwheel = (e) => {
      e.preventDefault();
      zoom = T.MathUtils.clamp(zoom * Math.exp(e.deltaY * 0.00078), 0.59, 1.2);
    };
    dialog.onclick = async (e) => {
      const cmd = e.target.closest('button')?.dataset.salon;
      if (!cmd || busy) return;
      const [k, v] = cmd.split(':');
      stopSound?.();
      stopSound = null;
      if (k === 'leave') return close();
      if (k === 'garage') {
        close();
        return app.garage.open('garage');
      }
      if (tab === 'confirm' && !['pay', 'cancel'].includes(k)) return;
      if (k === 'out') return outside();
      if (k === 'seat') return sit(+v);
      if (k === 'choose' || k === 'stage') return selectCar(k === 'stage' ? spec : carSpec(v));
      if (k === 'sound') {
        stopSound = audition(app.sfx, { model: spec.model, build: stock(spec) });
        return;
      }
      if (k === 'pay' || k === 'collect') {
        busy = true;
        try {
          if (k === 'pay')
            data = await auth.call('/api/garage', { op: 'buy', model: spec.model, version: 0, total: spec.price });
          if (session?.close === close) await collect(k === 'pay');
        } catch (err) {
          if (tab === 'confirm') tab = beforePayment;
          render();
          note(err.message);
        } finally {
          busy = false;
        }
        return;
      }
      if (k === 'buy') {
        beforePayment = tab;
        tab = 'confirm';
      }
      if (k === 'cancel') tab = beforePayment;
      if (['list', 'details', 'cabin'].includes(k)) tab = k;
      if (k === 'door') row.want[+v] = 1 - row.want[+v];
      if (k === 'doors') {
        const on = !row.want.some(Boolean);
        row.want.fill(0);
        if (on) row.want.fill(1, 0, doorCount(spec.model));
      }
      if (k === 'spin') spin = !spin;
      render();
    };
  }
}
