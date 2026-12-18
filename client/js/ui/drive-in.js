// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as T from 'three';
import { S, bus } from '../core/state.js';
import { serviceBay, brakeForBay, bayPressure } from '/shared/workshop.js';
import { vehicleRig } from '/shared/vehicle-specs.js';

const clamp = T.MathUtils.clamp;
export function driverPad(app) {
  const d = app.driving,
    c = d?.driving;
  if (!d?.driveIn || !c || d.passenger || !d.id || !app.player?.active) return null;
  const record = d.builds?.get(c.id),
    rig = vehicleRig(d.rigs, c);
  const pad = serviceBay(S.world, c, rig);
  if (!pad) return null;
  return { ...pad, rig, c, id: c.id, owned: !!record?.mine, model: record?.model, mechanic: pad.m.kind === 'mechanic' };
}
export function installIntake(app, open, ready) {
  const hint = document.createElement('button');
  hint.type = 'button';
  hint.id = 'pit-hint';
  hint.hidden = true;
  document.body.append(hint);
  let queued = 0,
    seen = null,
    assist = false;
  function hintText(p) {
    const name = p.mechanic ? 'Mechanic Shop' : 'Body Shop';
    if (!p.owned) return name + ' · Bring a car from My garage';
    if (!ready()) return 'Sign in with shopping access to customize';
    if (p.ready)
      return (
        name +
        ' · ' +
        (seen === p.id ? 'Reopen or drive out' : 'Start service') +
        (matchMedia('(pointer:coarse)').matches ? '' : ' · J')
      );
    if (seen === p.id && p.along <= 2.1) return 'Exit · Follow the arrows around the building';
    if (assist) return name + ' · Braking for service';
    if (Math.abs(p.across) > 1.45) return 'Line up with the striped entrance · 01';
    if (p.centered) return 'Brake to start service';
    const range = Math.round(Math.abs(p.along));
    if (p.along < -2.1)
      return p.along > -5.2 && seen !== p.id
        ? 'Back up to the light strips'
        : 'Exit · Follow the arrows around the building';
    return range > 2 ? name + ' · Stop on the light strips · ' + range + ' m' : 'Straighten up inside the marked pad';
  }
  hint.onclick = () => open();
  bus.on('preframe', (dt) => {
    const p = driverPad(app);
    if (!p || Math.abs(p.along) > 5.2) seen = null;
    const visible =
      !!p &&
      !app.mapOpen &&
      !app.garage?.active &&
      !S.hold &&
      Math.abs(p.across) < 8.1 &&
      p.along >= -12 &&
      p.along <= 30;
    hint.hidden = !visible;
    if (visible) {
      const label = hintText(p);
      if (label !== hint.textContent) hint.textContent = label;
      hint.disabled = !p.owned || !p.ready || !ready();
    }
    const canStart = visible && p.owned && ready() && !app.carOccupants?.movingThroughDoor?.() && seen !== p.id;
    assist = canStart && brakeForBay(p, assist) ? bayPressure(p) : 0;
    queued = assist && p.ready ? queued + dt : 0;
    if (queued > 0.42) {
      seen = p.id;
      queued = 0;
      open();
    }
  });
  return {
    get brake() {
      return assist;
    },
    seen(id) {
      seen = id;
      assist = false;
      queued = 0;
    },
    hintText,
  };
}
// Use the main world camera, not a detached garage model: doors, lights,
// passengers and the player's actual ride remain on the live service pad.
export function serviceView(app, dialog, pad, leave) {
  const a = app.stage.camera,
    canvas = dialog.querySelector('canvas'),
    controls = dialog.querySelector('.cams');
  const orig = { near: a.near, fov: a.fov },
    pointers = new Map();
  let yaw = 0.75,
    lift = 0.28,
    zoom = 1,
    spin = false,
    wheel = false,
    record = null,
    span = 0;
  const hub = new T.Matrix4(), aim = new T.Vector3(),
    pos = new T.Vector3();
  const setZoom = (k) => (zoom = clamp(zoom * k, 0.57, 1.3));
  const distance = () => {
    const [p, q] = pointers.values();
    return Math.hypot(q.x - p.x, q.y - p.y) || 1;
  };
  canvas.onpointerdown = (e) => {
    if (pointers.size >= 2) return;
    canvas.setPointerCapture(e.pointerId);
    spin = false;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) span = distance();
  };
  canvas.onpointermove = (e) => {
    const pt = pointers.get(e.pointerId);
    if (!pt) return;
    if (pointers.size === 1) {
      yaw -= (e.clientX - pt.x) * 0.009;
      if (wheel) yaw = clamp(yaw, .92, 2.16);
      lift = clamp(lift + (e.clientY - pt.y) * 0.004, 0.038, 0.68);
    }
    pt.x = e.clientX;
    pt.y = e.clientY;
    if (pointers.size === 2) {
      const s = distance();
      setZoom(span / s);
      span = s;
    }
  };
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = (e) => pointers.delete(e.pointerId);
  canvas.onwheel = (e) => {
    e.preventDefault();
    setZoom(Math.exp(e.deltaY * 0.00081));
  };
  const off = bus.on('frame', (dt) => {
    const live = driverPad(app);
    if (
      !live?.owned ||
      live.m !== pad.m ||
      live.id !== pad.id ||
      !live.centered ||
      !app.garage.available ||
      Math.abs(live.c.v) > 1
    )
      return leave();
    if (spin) yaw += 0.44 * dt;
    const { c, rig, m } = live;
    const theta = c.yaw + yaw;
    // Cap the radius at the cabinet faces and lintel. Allow the user
    // to park a little off-centre without looking through the back wall.
    const side = Math.sin(m.rot - theta),
      along = Math.cos(m.rot - theta);
    const sideMax = (5.04 - Math.sign(side) * live.across) / (Math.abs(side) || 0.001);
    const endMax = (7.48 - Math.sign(along) * live.along) / (Math.abs(along) || 0.001);
    const r = Math.min(5.82, sideMax, endMax);
    aim.set(c.x, c.y + rig.height * 0.47, c.z);
    pos.set(c.x + r * Math.cos(theta), aim.y + Math.min(3.14, r * lift), c.z - r * Math.sin(theta));
    const rect = canvas.getBoundingClientRect(),
      bottom = controls.getBoundingClientRect().top;
    const cx = rect.left + rect.width * 0.5,
      cy = (rect.top + bottom) * 0.5 + Math.min(47, (bottom - rect.top) * 0.13);
    const radius = Math.hypot(rig.halfLength, rig.halfWidth);
    const dist = aim.distanceTo(pos);
    const width = Math.max(0.2, rect.width / innerWidth);
    const height = Math.max(0.16, (bottom - rect.top) / innerHeight);
    const need = (radius * 1.12) / Math.sqrt(Math.max(0.8, dist * dist - radius * radius));
    const tan = Math.max(
      need / (a.aspect * width),
      (rig.height * 0.66 + radius * lift * 0.78) / (height * Math.max(1.5, dist - 0.55 * radius))
    );
    a.fov = clamp(((Math.atan(tan) * 360) / Math.PI) * zoom, 28, 133);
    // Inspect the actual foremost outside hub, including steering, pitch and
    // suspension. Leave the camera alone until the first preview mesh exists.
    const car = wheel && app.traffic?.privateCars?.drawn?.get(pad.id);
    if (car?.wheels) {
      const index = car.asset.wheels.findIndex(w => w.centre[2] > 0 && w.centre[0] > 0);
      if (index >= 0) {
        const radius = car.asset.wheel.radius;
        car.wheels.getMatrixAt(index, hub);
        aim.setFromMatrixPosition(hub).applyMatrix4(car.wheels.matrixWorld);
        const d = Math.min(1.6, radius * 3.7);
        pos.set(aim.x + d*Math.cos(theta), aim.y + d*lift, aim.z - d*Math.sin(theta));
        const fit = radius * 1.39 / (d * Math.min(a.aspect * width, height));
        a.fov = clamp(Math.atan(fit * zoom) * 360 / Math.PI, 25, 128);
      }
    }
    a.near = 0.04;
    a.position.copy(pos);
    a.lookAt(aim);
    a.updateProjectionMatrix();
    a.projectionMatrix.elements[8] = 1 - (2 * cx) / innerWidth;
    a.projectionMatrix.elements[9] = (2 * cy) / innerHeight - 1;
    a.projectionMatrixInverse.copy(a.projectionMatrix).invert();
    a.updateMatrixWorld(true);
  });
  return {
    get record() {
      return record;
    },
    show(s, b) {
      record = { id: pad.id, model: s.model, build: b, workshop: true, key: 'service:' + JSON.stringify(b) };
    },
    camera(k) {
      wheel = k === 'wheel';
      if (k === 'spin') {
        spin = !spin;
        return;
      }
      spin = false;
      zoom = 1;
      lift = wheel ? .10 : .28;
      yaw = { wheel: 1.42, front: 0, side: Math.PI / 2, rear: Math.PI, reset: 0.75 }[k] ?? 0.75;
    },
    dispose() {
      off();
      record = null;
      a.near = orig.near;
      a.fov = orig.fov;
      a.updateProjectionMatrix();
    },
  };
}
