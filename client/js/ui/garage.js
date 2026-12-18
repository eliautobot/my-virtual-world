// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { driverPad, installIntake, serviceView } from './drive-in.js';
import { finishFields } from '/shared/workshop.js';
import { initParts } from './parts.js';
import { initSalon } from './showroom.js';
import { Vector3 } from 'three';
import { bus, S, holdView, releaseView } from '../core/state.js';
import { auth } from '../core/auth.js';
import { toWorldAt } from '/shared/airport-layout.js';
import { partPrice } from '/shared/garage-prices.js';
import { inventory, carSpec, stock, choices, brakeColour, castingSize, caliperPaints, CUSTOM_CALIPER, order, onLot, finishes, glows, accents, roadRims, trailRims, wheelSections, raceWheels } from '/shared/garage.js';
import { changes } from '/shared/garage-tuning.js';
import { audition, workshopCue } from '../audio/garage-sound.js';
import { hasOutlet } from '../render/garage-kits.js';
import { stage } from './garage-stage.js';

const categories = {
  Body: ['nose', 'sill', 'tail', 'wing', 'hood', 'trim'],
  Finish: ['paint', 'caliperPaint', 'finish', 'glow'],
  Wheels: ['rim', 'alloy', 'caliper', 'caliperPaint'],
  Tuning: [
    'induction',
    'motor',
    'engine',
    'inverter',
    'intake',
    'battery',
    'exhaust',
    'map',
    'gearbox',
    'bias',
    'tires',
    'suspension',
    'brakes',
    'caliper',
    'caliperPaint',
    'handling',
    'diff',
    'light',
  ],
};
const swatches = [
  '#f8f4ed',
  '#a6b1bf',
  '#515768',
  '#2b3035',
  '#141820',
  '#d02d25',
  '#ff652c',
  '#efb729',
  '#c68353',
  '#885540',
  '#76bf4a',
  '#206c46',
  '#1ca89b',
  '#56e5ef',
  '#375683',
  '#235fff',
  '#493fa3',
  '#8b55db',
  '#ea3a8a',
  '#772237',
  '#ece5cd', '#c5ad88', '#a4b9b0', '#49503e', '#153530',
  '#81adcc', '#394457', '#102043', '#503155', '#bc929b',
  '#95351e', '#c88f22', '#e1ee58', '#ff962e', '#892239',
];
const labels = { dealer: 'Dealership', shop: 'Body Shop', garage: 'My garage' };
const money = (n) => new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(n / 100) + ' VC';
const tabKind = { dealer: 'dealership', shop: 'bodyshop' };
const lot = (t) => S.world?.worldModules?.find((m) => m.kind === tabKind[t]);
const at = (p) => S.world?.worldModules?.find((m) => onLot(m, p))?.kind;
const button = (k, l, on = false, disabled = false) =>
  `<button data-act="${k}" class="${on ? 'on' : ''}" ${disabled ? 'disabled' : ''}>${l}</button>`;

export function init(app) {
  initSalon(app);
  initParts(app);
  let current = null,
    pickup,
    until,
    previous,
    carry;
  const key = document.createElement('button'),
    marker = document.createElement('div'),
    xyz = new Vector3();
  key.className = 'btn small garage';
  key.title = 'My garage · J';
  key.setAttribute('aria-label', 'My garage');
  marker.style.cssText =
    'position:fixed;z-index:4;pointer-events:none;padding:7px 12px;transform:translate(-50%,-100%);background:var(--panel-strong);color:var(--text);border:1px solid var(--line-3);box-shadow:var(--shadow);border-radius:10px;font:650 12px system-ui';
  marker.hidden = true;
  document.body.append(marker);
  key.onclick = () => open();
  const ready = () => app.driving?.garageReady && auth.account && auth.can('economy.use');
  const intake = installIntake(app, open, ready);
  let arriving = false;
  bus.on('preframe', () => {
    if (!key.isConnected) document.querySelector('#playbar .home')?.before(key);
    key.classList.toggle('hidden', !ready());
    const where = at(app.player);
    if (previous !== where || !key.innerHTML) {
      previous = where;
      key.innerHTML =
        '🔑<span class="pl"> ' +
        (where === 'bodyshop'
          ? 'Body Shop'
          : where === 'mechanic'
            ? 'Mechanic'
            : where === 'dealership'
              ? 'Dealership'
              : 'Garage') +
        '</span>';
      key.classList.toggle('primary', !!where);
    }
    if (!pickup) return;
    const p = app.player,
      c = app.driving.byId.get(pickup.id)?.latest;
    if (
      performance.now() > until ||
      app.driving.id ||
      (!app.driving.builds.has(pickup.id) && performance.now() > until - 177000)
    ) {
      pickup = null;
      marker.hidden = true;
      return;
    }
    marker.hidden = !p?.active || p.ctx !== -1 || app.mapOpen || !!current;
    if (marker.hidden) return;
    xyz.set(pickup.x, (c?.y ?? p.y) + 2.25, pickup.z).project(app.stage.camera);
    const x = xyz.z > 1 ? (xyz.x < 0 ? 1 : -1) : xyz.x;
    marker.style.left = Math.max(92, Math.min(innerWidth - 92, ((x + 1) * innerWidth) / 2)) + 'px';
    marker.style.top =
      (xyz.z > 1 ? innerHeight * 0.68 : Math.max(140, Math.min(innerHeight - 118, ((1 - xyz.y) * innerHeight) / 2))) +
      'px';
    marker.textContent =
      (x < -0.89 ? '◀ ' : '') +
      carSpec(pickup.model).name +
      ' · ' +
      Math.round(Math.hypot(p.x - pickup.x, p.z - pickup.z)) +
      ' m' +
      (x > 0.89 ? ' ▶' : '');
  });
  (app.mapMarks ||= []).push((ctx, X, Z) => {
    if (!pickup) return;
    ctx.save();
    ctx.fillStyle = getComputedStyle(marker).getPropertyValue('--primary').trim();
    ctx.strokeStyle = getComputedStyle(marker).getPropertyValue('--on-primary').trim();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(X(pickup.x), Z(pickup.z), 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  });
  bus.on('net', (up) => {
    if (!up) {
      pickup = null;
      marker.hidden = true;
      current?.close();
    }
  });
  bus.on('auth', () => {
    if (!ready()) {
      carry = null;
      current?.close();
    }
  });
  app.garage = {
    open,
    mark(result) {
      pickup = result;
      until = performance.now() + 180000;
    },
    get servicing() {
      return arriving || !!current?.bay || !!intake.brake;
    },
    get brake() {
      return arriving || current?.bay ? 1 : intake.brake;
    },
    get preview() {
      return current?.bay?.record;
    },
    get active() {
      return !!current || !!app.salon?.active || !!app.parts?.active;
    },
    get available() {
      return !!ready();
    },
    get pickup() {
      return pickup;
    },
  };

  async function open(force, stockId) {
    if (current || arriving || !ready() || S.hold || !app.player?.active) return;
    const pad = driverPad(app);
    if (app.driving.id && (!pad?.ready || !pad.owned))
      return app.toast(pad ? intake.hintText(pad) : 'Drive your car into bay 01 at a Body Shop or Mechanic Shop.');
    if (app.boating?.active) return app.toast('Park and exit first. Press J on foot.');
    if (pad) {
      intake.seen(pad.id);
      arriving = true;
    }
    if (!pad && force !== 'garage' && app.parts.here()) return app.parts.open();
    if (!pad && force !== 'garage' && app.salon.here()) {
      const requested = carry?.account === auth.account.id ? carry.model : null;
      if (carry && !carry.drafts?.size) carry = null;
      return app.salon.open(null, requested);
    }
    app.cam.unlockMouse();
    app.taxi?.dismiss();
    let data;
    try {
      const res = await fetch('/api/garage', { cache: 'no-store' });
      data = await res.json();
      if (!res.ok) throw Error(data.error);
    } catch {
      app.toast('Garage unavailable. Reconnect and try again.', 'warn');
      return;
    } finally {
      arriving = false;
    }
    if (current || !ready() || S.hold || !app.player?.active) return;
    const live = driverPad(app);
    if (
      pad &&
      (!live?.owned ||
        !live.ready ||
        live.id !== pad.id ||
        live.m !== pad.m ||
        !data.cars.some((c) => c.model === pad.model))
    )
      return app.toast('Stop inside the service bay, then press J.');
    if (!pad && app.driving.id) return;
    const listing = app.driving.builds.get(stockId);
    if (stockId !== undefined && !listing?.forSale) return app.toast('That car is no longer for sale.', 'warn');
    const where = at(app.player);
    let tab =
      where === 'bodyshop' ? 'shop' : where === 'dealership' ? 'dealer' : data.cars.length ? 'garage' : 'dealer';
    const pending = carry?.account === auth.account.id ? carry : null;
    carry = null;
    let spec = carSpec(listing?.model || pending?.model || data.delivered || data.cars[0]?.model) || inventory[0];
    let cat = 'Body',
      busy = false,
      stopSound,
      preview,
      message = '';
    const drafts = (pad ? new Map() : pending?.drafts) || new Map();
    if (pending?.target) tab = pending.target;
    if (force === 'garage') tab = 'garage';
    if (listing) tab = 'dealer';
    const mechanic = pad?.mechanic;
    if (pad) {
      tab = 'shop';
      spec = carSpec(pad.model);
      if (pending?.drafts?.has(spec.model) && !mechanic) drafts.set(spec.model, pending.drafts.get(spec.model));
      if (pending?.drafts?.size) carry = pending;
      if (mechanic) {
        cat = 'Tuning';
        // The mechanic cannot replace a previously purchased finish.
        const saved = data.cars.find((c) => c.model === spec.model).build;
        const b = pending?.drafts?.get(spec.model);
        if (b && !finishFields.some((k) => saved[k] !== b[k])) drafts.set(spec.model, b);
      }
    }
    const groups = mechanic ? ['Wheels', 'Tuning'] : Object.keys(categories);
    const atStock = () => tab === 'dealer' && listing?.model === spec.model;
    if (tab === 'garage' && !data.cars.some((c) => c.model === spec.model) && data.cars.length)
      spec = carSpec(data.cars[0].model);
    const title = () => data.cars.find((x) => x.model === spec.model);
    const build = () =>
      tab === 'dealer'
        ? stock(spec)
        : tab === 'garage'
          ? title()?.build || stock(spec)
          : drafts.get(spec.model) || title()?.build || stock(spec);
    const dialog = document.createElement('dialog');
    dialog.id = 'motor';
    if (pad) dialog.dataset.bay = pad.m.kind;
    dialog.setAttribute('aria-label', 'Vehicle workshop');
    dialog.innerHTML = `<header><div class="logo"><i></i>MOTOR CLUB</div><nav></nav><div class="flex"><span class="wallet"></span><button data-act="close" aria-label="Close">×</button></div></header>
   <main><div class="booth"><canvas aria-label="3D car · drag to turn, pinch or scroll to zoom"></canvas>
    <div class="info"></div><div class="cams">${[
      ['front', 'Front'],
      ['side', 'Side'],
      ['rear', 'Rear'],
      ['wheel', 'Wheel'],
      ['spin', '360°'],
      pad ? ['reset', 'Overview'] : ['dark', 'Day / night'],
    ]
      .map(([k, l]) => button('cam:' + k, l))
      .join('')}</div>
    <div class="stats"></div></div><aside></aside></main><footer></footer>`;
    const q = (sel) => dialog.querySelector(sel);
    if (pad) {
      q('.logo').innerHTML = '<i></i>' + (mechanic ? 'TORQUE' : 'SHIFT');
      q('header nav').textContent = mechanic ? 'Mechanic Shop  /  01' : 'Body Shop  /  01';
      q('[data-act=close]').textContent = 'Drive out';
      q('[data-act=close]').setAttribute('aria-label', 'Close controls and drive out');
    }
    function close() {
      if (current?.close !== close) return;
      current = null;
      stopSound?.();
      preview?.dispose();
      dialog.close();
      dialog.remove();
      releaseView('Garage');
      if (pad) {
        intake.seen(pad.id);
        if (app.driving?.id === pad.id)
          app.toast('Drive through the open exit · Follow the arrows back to the street.');
      }
    }
    function dismiss() {
      if (busy) return;
      if (q('.confirm')) q('.confirm').remove();
      else if (drafts.size)
        confirm(
          'Discard unsaved changes?',
          'Your saved cars and purchased parts will stay in the garage.',
          'Discard',
          'discard'
        );
      else close();
    }
    dialog.oncancel = (e) => {
      e.preventDefault();
      dismiss();
    };
    // A thumb lifting from the accelerator after automatic entry can
    // synthesize a click over the parts list. Require a fresh press here.
    let pressed;
    dialog.onpointerdown = (e) => {
      pressed = e.target.closest('button');
      e.stopPropagation();
    };
    if (pad) app.player.releaseDriveInput();
    dialog.onkeydown = (e) => e.stopPropagation();
    document.body.append(dialog);
    dialog.showModal();
    current = { close };
    holdView('Garage', 'Close the garage first');
    try {
      preview = pad ? serviceView(app, dialog, pad, close) : stage(q('canvas'));
      if (pad) current.bay = preview;
    } catch (e) {
      close();
      app.toast('The 3D booth needs WebGL. Close other 3D tabs and retry.', 'warn');
      return;
    }
    function paint() {
      const b = build(),
        t = changes(b);
      preview.show(spec, b, getComputedStyle(dialog).getPropertyValue('--primary').trim());
      q('.info').innerHTML =
        `<div class="tag">${spec.category} &nbsp; / &nbsp; ${spec.seats} seats &nbsp; / &nbsp; ${spec.ev ? 'Electric' : 'Petrol'}</div>
     <h1>${spec.name}</h1><small>Drag to orbit &nbsp; · &nbsp; Scroll or pinch to zoom</small>`;
      const pct = (x) => (x >= 0 ? '+' : '') + Math.round(x * 100) + '%';
      q('.stats').innerHTML = [
        ['Drive force', t.force - 1, 0.68],
        ['Speed limit', t.speed - 1, 0.22],
        ['Grip reserve', t.grip, 0.21],
        ['Brake assist', t.brake, 3.4],
      ]
        .map(
          ([k, n, range]) =>
            `<div><small>${k}</small><strong>${n === 0 ? 'Stock' : k === 'Brake assist' ? '+' + n.toFixed(1) + ' m/s²' : pct(n)}</strong><div class="track"><div style="width:${Math.max(0, Math.min(100, 24 + (76 * n) / range))}%"></div></div></div>`
        )
        .join('');
    }
    function options() {
      const opts = choices(spec),
        b = build(),
        own = title(),
        list = q('.options'),
        scroll = list.scrollTop;
      // Section jumps leave every choice on the page, including owned parts.
      const jumps = {
        Wheels: [['rim', 'Select'], ['race', 'Racing'], ['atelier', 'Atelier'], ['classic', 'Originals'], ['alloy', 'Rim finish'], ['caliper', 'Calipers']],
        Body: [['nose', 'Front'], ['sill', 'Sides'], ['tail', 'Rear'], ['wing', 'Deck'], ['hood', 'Hood'], ['trim', 'Trim']],
        Finish: [['paint', 'Paint'], ['caliperPaint', 'Calipers'], ['finish', 'Clear coat'], ['glow', 'Underglow']],
        Tuning: [[spec.ev ? 'motor' : 'induction', 'Power'], ['map', 'Drive'], ['tires', 'Chassis'], ['brakes', 'Brakes'], ['handling', 'Steering']],
      };
      const part = (k) => {
        if (k === 'paint')
          return `<div class="tag" data-slot="paint">Paint booth · ${own?.owned.includes('paint') ? 'unlocked' : money(partPrice(spec, 'paint')) + ' once'}</div><div class="color">${[spec.paint, ...swatches].map((c) => `<button data-act="color:${c}" class="${c === b.paint ? 'on' : ''}" style="--chip:${c}" aria-label="Paint ${c}"></button>`).join('')}</div>
     <label class="flex">Custom colour <input type="color" value="${b.paint}"><small>${b.paint}</small></label><br>`;
        const o = opts[k];
        if (!o) return '';
        const calPaint = k === 'caliperPaint';
        const mixed = brakeColour(spec.model, { ...b, caliperPaint: CUSTOM_CALIPER });
        const colors = calPaint ? [...caliperPaints, b.paint, mixed] : k === 'glow' ? glows : k === 'alloy' ? finishes : k === 'trim' ? [b.paint, ...accents.slice(1)] : [];
        const off =
          (k === 'alloy' && !b.rim) || (k === 'trim' && !['nose', 'tail', 'sill', 'wing', 'hood'].some((x) => b[x]));
        const wheel = k === 'rim', { original, atelier, racing } = wheelSections(spec);
        const slots = Array.from({ length: o.items.length + 1 }, (_, i) => i);
        if (wheel) {
          const old = slots.splice(1, original);
          const studio = slots.splice(1, atelier - original);
          const track = slots.splice(1, racing - atelier);
          slots.push(...track, ...studio, ...old);
        }
        return (
          '<div class="tag" data-slot="' + k + '">' +
          (wheel ? 'Select · ' + (o.items.length - racing) + (spec.truck ? ' design' : ' designs') : o.label) +
          (k === 'exhaust' ? (hasOutlet(spec) ? ' · fitted outlets' : ' · sound & performance only') : '') +
          (off ? (k === 'alloy' ? ' · choose wheels first' : ' · choose bodywork first') : '') +
          '</div>' +
          (k === 'caliper' ? '<small>Longer castings add braking force. The first option follows the brake kit.</small>' : '') +
          (calPaint ? '<small>Closed wheel covers can hide the colour.</small>' +
            '<label class="flex">Custom colour <input aria-label="Custom caliper colour" data-enamel type="color" value="' +
            mixed + '"><small>' + mixed + ' · ' + (own?.owned.includes('caliperPaint:' + CUSTOM_CALIPER) ?
            'unlocked' : money(partPrice(spec,k,CUSTOM_CALIPER)) + ' once') + '</small></label>' : '') +
          '<div class="picks">' +
          slots.map((n) => {
              const kitSize = castingSize({ brakes:b.brakes });
              const name = n ? o.items[n - 1] : calPaint ? 'Kit colour' :
                k === 'caliper' && kitSize ? o.items[kitSize - 1] + ' · kit' : k === 'alloy' && b.rim ? 'Original finish' : 'Factory';
              const label = !n
                ? 'Stock'
                : own?.owned.includes(k + ':' + n)
                  ? 'Owned'
                  : money(partPrice(spec, k, n));
              const chip = !n && calPaint ? brakeColour(spec.model, { brakes:b.brakes }) : colors[n - 1];
              const idx = n - 1 + (spec.truck ? roadRims.length : 0);
              const across = (roadRims.length + trailRims.length) / 2;
              const face = wheel && n ? '<i class="face" aria-hidden="true" style="--at:' +
                (100 * (idx % across) / (across - 1)) + '%;--row:' + (idx >= across ? 100 : 0) + '%"></i>' : '';
              const section = !wheel ? '' : n === 1
                ? '</div><div class="tag" data-slot="classic">Original designs</div><div class="picks">'
                : n === atelier + 1
                  ? '</div><div class="tag" data-slot="race">Racing · ' + (racing - atelier) + ' designs</div><div class="picks">'
                : n === original + 1
                  ? '</div><div class="tag" data-slot="atelier">Atelier · ' + (atelier - original) + ' designs</div><div class="picks">'
                  : '';
              const race = wheel && raceWheels[name];
              return section + button(
                'part:' + k + ':' + n,
                face +
                (chip ? '<i class="dot" style="--chip:' + chip + '"></i>' : '') +
                  '<span>' +
                  (k === 'exhaust' && n && hasOutlet(spec) ? name + ' · ' + ['', 'Steel', 'Graphite', 'Titanium', 'Rolled black', 'Bronze hex', 'Slash cut'][n] : name) +
                  (race ? '<small class="race-use">' + race.type + '</small>' : '') +
                  '<small>' +
                  label +
                  '</small></span>',
                b[k] === n,
                off
              );
            })
            .join('') +
          '</div>'
        );
      };
      q('.jumps').innerHTML = jumps[cat].map(([id, label]) => button('jump:' + id, label)).join('');
      list.innerHTML = categories[cat].map(part).join('');
      list.scrollTop = scroll;
    }
    function footer() {
      const own = title(),
        b = build(),
        quote = order(spec, b, own?.owned);
      const total = tab === 'dealer' ? spec.price : quote?.total;
      const remote = !pad && tabKind[tab] && at(app.player) !== tabKind[tab],
        placed = lot(tab);
      const action = (k, l, d = false) => `<button class="buy" data-act="${k}" ${d ? 'disabled' : ''}>${l}</button>`;
      const hint = tab === 'dealer'
        ? spec.priceBasis + ' · ' + spec.priceModel
        : 'US reference prices · Owned parts refit for free.';
      let note = hint,
        controls = '';
      if (tab === 'garage' || (tab === 'dealer' && own)) {
        note = own
          ? 'One active car at a time. Collect it at the pickup marker.'
          : 'Buy your first car at the Dealership.';
        controls = own ? action('deliver', 'Call car', app.player.ctx !== -1) : action('tab:dealer', 'Browse cars');
        if (own && app.player.ctx !== -1) note = 'Go outdoors to call your car.';
      } else if (
        tab === 'dealer' &&
        !remote &&
        !atStock() &&
        S.world?.worldModules?.some(
          (m) => m.kind === 'dealership' && onLot(m, app.player) && S.world.buildings[m.terminal]?.salon
        )
      ) {
        note = 'Visit the sales screen inside, or walk up to this model on the lot.';
        controls = app.salon.here() ? action('showroom', 'Sales screen') : '<b>Beside car · E</b>';
      } else if (!own && tab === 'shop') {
        note = 'Preview only · buy this model to save a build.';
        controls = action('tab:dealer', 'View at dealer');
      } else {
        controls = '<span class="price">' + money(total) + '</span>';
        if (remote) {
          note = placed
            ? 'Visit the ' + labels[tab] + ' to ' + (tab === 'dealer' ? 'buy.' : 'fit parts.')
            : 'Preview · an admin can place this venue in Edit → World modules.';
          if (placed) controls += button('route', 'GPS') + action('travel', 'Travel');
        } else {
          note = !data.enabled
            ? 'The city economy is off or paused.'
            : total > data.balance
              ? 'Not enough Virtual Coin.'
              : hint;
          controls += action(
            'checkout',
            atStock() ? 'Buy this car' : tab === 'dealer' ? 'Buy car' : 'Save build',
            !data.enabled || total > data.balance || !quote || (tab === 'shop' && !drafts.has(spec.model))
          );
        }
      }
      q('footer').innerHTML = '<div class="note" role="status"></div><div class="actions flex">' + controls + '</div>';
      q('.note').textContent = message || note;
    }
    function show() {
      dialog.dataset.tab = tab;
      if (!pad)
        q('nav').innerHTML = Object.entries(labels)
          .map(([k, l]) => button('tab:' + k, l, k === tab))
          .join('');
      q('.wallet').textContent = money(data.balance);
      const aside = q('aside');
      if (tab === 'shop') {
        aside.innerHTML = `<div class="flex"><select class="wide" aria-label="Vehicle" ${pad ? 'disabled' : ''}>${inventory.map((s) => `<option value="${s.model}" ${s === spec ? 'selected' : ''}>${s.name}${data.cars.some((c) => c.model === s.model) ? '' : ' · preview'}</option>`).join('')}</select>${button('reset', 'Reset')}</div>
     <div class="cats">${groups.map((k) => button('cat:' + k, k, k === cat)).join('')}</div><div class="jumps"></div><div class="options"></div>
     <div class="flex rowend">${button('listen', spec.ev ? '▶ Motor test' : '▶ Rev test')}${pad ? button('repair', 'Repair dents') : button('stock', 'Restore stock')}</div>`;
        options();
      } else {
        const garage = tab === 'garage',
          cars = garage ? data.cars.map((c) => carSpec(c.model)) : inventory;
        aside.innerHTML =
          '<div class="tag">' +
          (garage
            ? cars.length + ' owned'
            : listing
              ? 'Dealer lot · ' + carSpec(listing.model).name
              : 'Showroom · ' + cars.length + ' models') +
          '</div><div class="options vehicles">' +
          cars
            .map((s) => {
              const car = data.cars.find((x) => x.model === s.model);
              return button(
                'select:' + s.model,
                `<i class="dot" style="--chip:${garage ? car.build.paint : s.paint}"></i><span>${s.name}<small>${s.category} · ${garage ? s.seats + ' seats' : s.priceBasis}</small></span><b>${garage ? (data.delivered === s.model ? 'Out' : 'Stored') : car ? 'Owned' : money(s.price)}</b>`,
                spec === s
              );
            })
            .join('') +
          '</div>' +
          button('tab:shop', garage ? 'Modify in Body Shop →' : 'Preview upgrades →');
        q('.vehicles .on')?.scrollIntoView({ block: 'nearest' });
      }
      paint();
      footer();
    }
    function update(b) {
      if (b.caliperPaint !== CUSTOM_CALIPER) delete b.caliperHex;
      if (!b.rim) b.alloy = 0;
      if (!['nose', 'tail', 'sill', 'wing', 'hood'].some((x) => b[x])) b.trim = 0;
      if (JSON.stringify(b) === JSON.stringify(title()?.build || stock(spec))) drafts.delete(spec.model);
      else drafts.set(spec.model, b);
      paint();
      options();
      footer();
    }
    function confirm(title, details, action, k) {
      q('.confirm')?.remove();
      dialog.insertAdjacentHTML(
        'beforeend',
        '<div class="confirm"><section><div class="tag">' +
          (pad ? (mechanic ? 'Torque · Service' : 'Shift · Body Shop') : 'Motor Club') +
          '</div><h2>' +
          title +
          '</h2>' +
          details +
          '<div class="actions">' +
          button('cancel', 'Cancel') +
          '<button class="buy" data-act="' +
          k +
          '">' +
          action +
          '</button></div></section></div>'
      );
      q('.confirm button').focus();
    }
    dialog.onchange = (e) => {
      if (!pad && e.target.tagName === 'SELECT') {
        spec = carSpec(e.target.value);
        cat = 'Body';
        show();
      } else if (e.target.type === 'color') {
        if (e.target.hasAttribute('data-enamel')) {
          inspectBrakes();
          update({ ...build(), caliperPaint: CUSTOM_CALIPER, caliperHex:e.target.value });
        } else update({ ...build(), paint:e.target.value });
      }
    };
    function inspectBrakes() {
      if (q('.booth').classList.contains('wheel-close')) return;
      q('.booth').classList.add('wheel-close');
      preview.camera('wheel');
    }
    dialog.onclick = async (e) => {
      const el = e.target.closest('button');
      if (pad && e.detail > 0 && pressed !== el) return;
      pressed = undefined;
      const cmd = el?.dataset.act;
      if (!cmd || busy) return;
      if (q('.confirm') && !e.target.closest('.confirm')) return;
      const [k, x, n] = cmd.split(':');
      message = '';
      if ((k === 'jump' || k === 'part') && ['brakes','caliper','caliperPaint'].includes(x)) inspectBrakes();
      if (k === 'jump') {
        const list = q('.options'), heading = q('[data-slot="' + x + '"]');
        list.scrollTop += heading.getBoundingClientRect().top - list.getBoundingClientRect().top;
        return;
      }
      if (k === 'cam') {
        if (x !== 'dark') q('.booth').classList.toggle('wheel-close', x === 'wheel');
        preview.camera(x);
        if (x === 'dark') q('.booth').classList.toggle('night');
        return;
      }
      if (k === 'close') return dismiss();
      if (
        pad &&
        (['tab', 'select', 'stock', 'deliver', 'route', 'travel', 'showroom'].includes(k) ||
          (k === 'cat' && !groups.includes(x)))
      )
        return;
      if (k === 'repair' && pad) {
        busy = true;
        try {
          data = await auth.call('/api/garage', { op: 'repair', vehicleId: pad.id, model: spec.model, total: 0 });
          message = 'Dent repair complete · No charge';
          workshopCue(app.sfx);
        } catch (err) {
          message = err.message;
        } finally {
          busy = false;
          footer();
        }
        return;
      }
      if (k === 'showroom' || (k === 'tab' && x === 'dealer' && app.salon.here())) {
        if (drafts.size) carry = { account: auth.account.id, model: spec.model, drafts };
        close();
        return app.salon.open(null, spec.model);
      }
      if (k === 'cancel') return q('.confirm')?.remove();
      if (k === 'discard') return close();
      stopSound?.();
      stopSound = null;
      if (k === 'listen') {
        stopSound = audition(app.sfx, { model: spec.model, build: build() });
        return;
      }
      if (k === 'tab') {
        if (q('.booth').classList.contains('wheel-close')) {
          q('.booth').classList.remove('wheel-close');
          preview.camera('front');
        }
        tab = x;
        if ((tab === 'garage' || tab === 'shop') && !title() && data.cars.length)
          spec = carSpec(data.delivered || data.cars[0].model);
        show();
        return;
      }
      if (k === 'select') {
        spec = carSpec(x);
        show();
        return;
      }
      if (k === 'cat') {
        cat = x;
        show();
        return;
      }
      if (k === 'reset') {
        drafts.delete(spec.model);
        show();
        return;
      }
      if (k === 'stock') return update(stock(spec));
      if (k === 'part') return update({ ...build(), [x]: Number(n) });
      if (k === 'color') return update({ ...build(), paint: x });
      if (k === 'route' || k === 'travel') {
        const m = lot(tab);
        if (!m) return;
        const dest = toWorldAt(m, 10, -14);
        carry = { account: auth.account.id, model: spec.model, target: tab, drafts };
        if (k === 'route') app.worldmap.setWaypoint(dest.x, dest.z, labels[tab]);
        else app.net.send({ t: 'ptravel', ...dest });
        close();
        return;
      }
      const buy = tab === 'dealer',
        quote = order(spec, build(), title()?.owned),
        total = buy ? spec.price : quote?.total;
      if (k === 'checkout') {
        const lines = buy ? [{ label: 'Vehicle title', cost: total }] : quote.lines;
        const basis = buy ? spec.priceBasis + ' · ' + spec.priceModel : 'US reference prices · New parts only';
        return confirm(
          spec.name,
          '<p>' + basis + '</p>' + lines
            .map((l) => '<div class="item"><span>' + l.label + '</span><b>' + money(l.cost) + '</b></div>')
            .join('') +
            '<p>After purchase: ' +
            money(data.balance - total) +
            '</p>' +
            (atStock()
              ? '<p>Take ownership of the car beside you.' +
                (data.delivered ? ' Your current parked car will be stored.' : '') +
                '</p>'
              : ''),
          total ? 'Pay ' + money(total) : 'Save for free',
          'pay'
        );
      }
      try {
        busy = true;
        if (k === 'deliver') {
          pickup = await app.driving.command('deliver', 0, { model: spec.model });
          until = performance.now() + 180000;
          if (drafts.size) carry = { account: auth.account.id, model: spec.model, drafts };
          close();
          app.toast('Delivered · E beside the pickup marker');
          return;
        }
        if (k === 'pay') {
          data = await auth.call('/api/garage', {
            op: buy ? 'buy' : 'fit',
            ...(atStock() ? { stockId } : {}),
            ...(pad ? { vehicleId: pad.id } : {}),
            model: spec.model,
            version: title()?.version || 0,
            ...(!buy ? { build: build() } : {}),
            total,
          });
          if (buy && data.collected?.id === stockId && stockId !== undefined) {
            app.garage.mark(data.collected);
            if (drafts.size) carry = { account: auth.account.id, model: spec.model, drafts };
            close();
            app.toast('Saved to My garage · Press E beside your car to drive away.');
            return;
          }
          if (!buy) {
            drafts.delete(spec.model);
            pending?.drafts?.delete(spec.model);
          }
          message = buy ? 'Title saved. Call your car or open the Body Shop.' : 'Build saved. Your car is ready.';
          tab = pad ? 'shop' : 'garage';
          if (pad) {
            message = 'Installed and saved · Choose Drive out when ready.';
            workshopCue(app.sfx);
          }
          q('.confirm')?.remove();
          show();
        }
      } catch (err) {
        q('.confirm')?.remove();
        q('.note').textContent = err.message;
        q('.note').classList.add('error');
      } finally {
        busy = false;
      }
    };
    show();
  }
}
