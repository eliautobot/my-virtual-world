// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Vehicles' sounds (2026-10-26, F3 of the sound effects plan; the product owner: "all vehicles don't have sounds, like
// tire effects, revving, engine running"): recorded with ElevenLabs, played by the sound engine (audio/engine.js) from
// where each vehicle is.
// - Your car: the doors and the key as you get in, the engine as you drive: ElevenLabs recordings of an engine sweeping
//   through its revs under load and coasting down, played as grains from the moment of the sweep at the revs it has now
//   (audio/engine.js grain), so its tone changes with the revs as a real engine's does; the revs rise in each gear by its
//   ratio and drop to the next one's at an upshift (a moment off the throttle, the gearbox's clunk), the clutch slips them
//   up pulling away, the throttle revs it at a standstill; on the throttle it sounds pulling, off it coasting; the tyres rolling on what is under them (asphalt, gravel
//   and dirt, grass); a squeal whenever a wheel leaves a tyre mark (the marks' own rule), louder and higher the more wheels
//   and the harder they slip and with the speed, a slide on loose ground; a crash at the actual contact
//   point with the material and impact energy; the horn on H. A bus is a diesel and hisses its air brakes as it stops.
// - The cars around you (traffic, others' cars, residents driving): the nearest few within reach, each its engine at
//   its speed and its tyres, idling while it waits at a light.
// - Boats: your boat's outboard (small boats) or inboard (larger) by the throttle lever's revs, the water along the
//   hull by the speed, its horn on H; the ferries' deep engine while they sail and their horn as they leave the dock.
// The volume is Vehicles (Settings → Sound).
import { S, bus } from '../core/state.js';
import { driveModel, createDrive, advanceDrive } from '../player/powertrain.js';
import { extraModels } from '../render/car-variants.js';
import { TireSound } from './tyre-terrain.js';
import { surfaceAt } from './footsteps.js';
import { BOATS } from '/shared/boat-model.js';
import { boatAt } from '/shared/ferries.js';

// Electric pickups and passenger shuttles retain doors, horn, tyres and
// surface sounds without starting, idling or shifting a petrol motor.
import { garageVoice } from './garage-sound.js';
const KINDS = ['sedan', 'compact', 'suv', 'van', 'taxi', 'bus'];
const residents = ['sedan', 'compact', 'suv', ...extraModels.map(m => m.n), 'taxi'];
const MARK = 0.16;   // a wheel's slip from which it leaves a tyre mark (shared/driving-classic/vehicle-skid-marks.mjs)
/** The tyres' squeal from the wheels: whenever a wheel leaves a mark it squeals, louder and higher the more wheels and
 *  the harder they slip, and with the speed (a burnout at a standstill still screams). */
function squeal(wheels, v) {
  let n = 0, s = 0;
  for (const w of wheels || []) if (w?.contact && (w.slip || 0) >= MARK) { n++; s += Math.min(1, ((w.slip || 0) - MARK) / 0.5); }
  if (!n) return { gain: 0, rate: 1 };
  const k = Math.min(1, s / 2), speed = 0.5 + 0.5 * Math.min(1, v / 12);
  return { gain: (0.32 + 0.6 * k) * speed * Math.min(1, 0.6 + n * 0.2), rate: 0.9 + 0.22 * k + 0.06 * Math.min(1, v / 20) };
}
const NEAR = 70, MOST = 6;
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
let app = null, mine = null, others = new Map(), boat = null, ferries = new Map(), lastId = null;

export function init(a) {
  app = a;
  bus.on('frame', update);
  // Activity hooks get first refusal (e.g. flight throttle and fishing reel).
  a.hooks.key.push(e => {
    if (e.code !== 'KeyH' || !(app.driving?.id || app.boating?.active)) return false;
    if (S.mode !== 'play' || app.mapOpen || app.custOpen || document.querySelector('.modal-back:not(.hidden,.floating)')) return false;
    if (!e.repeat) horn();
    return true;
  });
  a.vehicleSound = {
    get mine() {
      const d = a.driving?.drive;
      if (!d) return null;
      return { model:d.model, kind:kindOf(a.driving.driving?.k), electric:d.m.ev, rpm:d.rpm/d.m.redline,
        revs:Math.round(d.rpm), gear:d.gear, load:d.load, shift:d.shift, squeal:mine?.squeal || 0 };
    },
    get others() { return [...others.keys()]; },
    get boat() { return boat && { rpm:boat.rpm }; },
    get ferries() { return ferries.size; },
    horn,
  };
}
const fx = () => app.sfx;
const kindOf = k => KINDS[k] || 'sedan';
const loop = (name, gain = 0) => fx().loop(name, { kind: 'vehicles', ref: 8, gain });
const shot = (name, pos, gain = 0.8, delay = 0) => fx().play(name, { pos, kind: 'vehicles', gain, ref: 6, delay });
const posOf = c => ({ x: c.x, y: (c.y ?? 0) + 0.5, z: c.z });
/** What the tyres roll on: the road, loose ground, or grass. */
function tyreSurface(c) {
  const s = surfaceAt(c.x, c.y ?? 0, c.z, -1);
  return s === 'concrete' || s === 'wood' || s === 'tile' ? 'road' : s === 'grass' || s === 'snow' ? 'grass' : 'gravel';
}

function update(dt) {
  if (!fx()?.ready || !dt) return;
  myCar(dt);
  traffic(dt);
  myBoat(dt);
  ferryEngines();
}

// ------------------------------------------------------------------ your car
function myCar(dt) {
  const D = app.driving, c = D?.driving, id = D?.id || null, drive = D?.drive;
  if (mine && lastId !== id) {
    const p = mine.pos;
    if (!mine.electric) shot('car-stop',p,.6);
    shot('car-door-open',p,.6,.5);
    shot('car-door-close',p,.7,1.3);
    mine.voice.stop();
    mine.tires.stop();
    mine = null;
  }
  lastId = id;
  if (!id || !c || drive?.id !== id) {
    if (mine && !c) {
      mine.voice.stop();
      mine.tires.stop();
      mine = null;
    }
    return;
  }
  const p = posOf(c), v = Math.abs(c.v || 0);
  if (!mine) {
    const kind = kindOf(c.k), bus_ = kind === 'bus', electric = drive.m.ev;
    shot('car-door-open',p,.6);
    shot('car-door-close',p,.7,.7);
    if (!bus_ && !electric && !D.passenger && v < 1) shot('car-start',p,.58,.32);
    mine = { kind, bus:bus_, electric, tires:new TireSound(fx(),.87), v };
    for (const name of ['tyre-brush', 'tyre-stalks', 'tyre-spray', 'impact-snap', 'impact-fall', 'impact-tap', 'impact-pole', 'impact-bark', 'impact-bin', 'impact-soft', 'impact-scrape']) fx().preload(name);
  }
  if (mine.drive !== drive) {
    mine.voice?.stop();
    mine.voice = garageVoice(fx(),drive);
    mine.drive = drive;
    mine.electric = drive.m.ev;
  }
  mine.pos = p;
  const contacts = D.terrainFX?.cars.get(id)?.contacts, sk = squeal(c.wheels,v);
  mine.tires.update(c,contacts,p,v,sk,dt,contacts ? 'road' : tyreSurface(c));
  mine.squeal = +sk.gain.toFixed(2);
  mine.voice.update(drive,p,dt,!!app.cam?.cabinView);
  if (mine.bus && mine.v > 1.5 && v < .2) shot('air-brake',p,.6);
  mine.v = v;
}
function horn() {
  if (!fx()?.ready) return;
  if (mine && app.driving?.driving) return shot(mine.bus ? 'bus-horn' : 'car-horn', mine.pos, 0.9);
  const B = app.boating; if (B?.active && B.state()) { const s = B.state(); shot('boat-horn', { x: s.x, y: (s.y ?? 0) + 1.5, z: s.z }, 0.9); }
}

// ------------------------------------------------------------------ the cars around you
/** The moving cars near the listener: the vehicle stream's (traffic, others' cars) and residents driving. */
function nearCars() {
  const L = fx().listener, out = [], ownId = app.driving?.id, t = S.simT;
  for (const c of app.driving?.list?.() || []) {
    if (c.id === ownId) continue;
    const d = Math.hypot(c.x - L.x, (c.y ?? 0) - L.y, c.z - L.z); if (d > NEAR) continue;
    const record = app.driving.builds?.get(c.id);
    out.push({ id: `v${c.id}`, record, d, x: c.x, y: c.y, z: c.z, v: Math.abs(c.v || 0), signed:c.v, model:driveModel(c,record), wheels: c.mode === 0 ? null : c.wheels, contacts: app.driving.terrainFX?.cars.get(c.id)?.contacts });
  }
  for (const D of app.residentCars?.drives?.values?.() || []) {
    const a = D.at; if (!a || Math.abs(a.t - t) > 2) continue;
    const d = Math.hypot(a.x - L.x, a.y - L.y, a.z - L.z); if (d > NEAR) continue;
    const was = D.atPrev, v = was && a.t > was.t ? Math.abs(a.d - was.d) / (a.t - was.t) : 0;
    if (!was || a.t !== was.t) D.atPrev = { ...a, v };
    out.push({ id: `r${D.i}`, record:D.record, d, x: a.x, y: a.y, z: a.z, v: D.atPrev?.v ?? v, model:D.taxi?.n || D.model || residents[D.k] || 'sedan' });
  }
  return out.sort((a, b) => a.d - b.d);
}
function traffic(dt) {
  const near = nearCars(), keep = new Set(), now = performance.now();
  for (const c of near) {
    if (keep.size >= MOST) break;
    let o = others.get(c.id);
    if (o && (o.drive.model !== c.model || o.key !== c.record?.key)) {
      o.voice.stop();
      o.tires.stop();
      others.delete(c.id);
      o = null;
    }
    if (!o) {
      if (c.v < .3) continue;
      const drive = createDrive(c.model,c.record?.build);
      o = { drive, key:c.record?.key, moved:now, v:c.v,
        voice:garageVoice(fx(),drive,'traffic'), tires:new TireSound(fx(),.8) };
      others.set(c.id,o);
    }
    if (c.v > .3) o.moved = now;
    if (now-o.moved > 20000) continue;
    keep.add(c.id);
    const p = posOf(c);
    advanceDrive(o.drive,c.signed ?? c.v,null,dt);
    o.voice.update(o.drive,p,dt);
    o.tires.update(c,c.contacts,p,c.v,squeal(c.wheels,c.v),dt);
    if (c.model === 'bus' && o.v > 1.5 && c.v < .2) shot('air-brake',p,.5);
    o.v = c.v;
  }
  for (const [id,o] of others) if (!keep.has(id)) {
    o.voice.stop();
    o.tires.stop();
    others.delete(id);
  }
}

// ------------------------------------------------------------------ boats
function myBoat() {
  const B = app.boating, s = B?.active ? B.state() : null;
  if (!s) { if (boat) { for (const h of boat.loops) h.stop(1); boat = null; } return; }
  if (!boat || boat.type !== s.type) {
    if (boat) for (const h of boat.loops) h.stop(0.5);
    const big = (BOATS[s.type]?.L || 6) >= 8;
    boat = { type: s.type, big, idle: loop('outboard-idle'), run: loop(big ? 'inboard-run' : 'outboard-run'), wash: loop('boat-wash') };
    boat.loops = [boat.idle, boat.run, boat.wash];
  }
  const p = { x: s.x, y: (s.y ?? 0) + 0.8, z: s.z }, rpm = Math.min(1, Math.abs(s.rpm || 0)), u = Math.hypot(s.u || 0, s.v || 0);
  boat.rpm = +rpm.toFixed(2);
  boat.idle.set({ pos: p, gain: 0.55 * (1 - ss(0.1, 0.35, rpm)), space: 'out', rate: boat.big ? 0.8 : 1 });
  boat.run.set({ pos: p, gain: 0.7 * ss(0.05, 0.3, rpm), space: 'out', rate: 0.75 + rpm * 0.5, tone: 2500 + 7000 * rpm });
  boat.wash.set({ pos: p, gain: 0.6 * Math.min(1, u / 9), space: 'out', rate: 0.9 + Math.min(0.3, u / 30) });
}
const _f = {};
function ferryEngines() {
  const L = fx().listener, t = S.simT, keep = new Set();
  for (const line of app.ferries?.lines || []) {
    const n = line.f?.boats || 1, level = line.docks?.[0]?.level ?? 0;
    for (let k = 0; k < n; k++) {
      boatAt(line.f, k, t, _f);
      const d = Math.hypot(_f.x - L.x, level - L.y, _f.z - L.z), id = `${line.f.id ?? line.f.name ?? ''}:${k}`;
      if (d > 260) continue;
      keep.add(id);
      let o = ferries.get(id);
      if (!o) ferries.set(id, o = { eng: fx().loop('ferry-engine', { kind: 'vehicles', ref: 25 }), sailing: _f.sailing });
      const p = { x: _f.x, y: level + 3, z: _f.z };
      o.eng.set({ pos: p, gain: _f.sailing ? 0.7 : 0.25 });
      if (_f.sailing && !o.sailing) fx().play('ferry-horn', { pos: p, kind: 'vehicles', ref: 60, gain: 0.9 });
      o.sailing = _f.sailing;
    }
  }
  for (const [id, o] of ferries) if (!keep.has(id)) { o.eng.stop(1.5); ferries.delete(id); }
}
