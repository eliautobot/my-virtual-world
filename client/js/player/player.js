// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Play mode: walk the city as your own character. WASD / arrows (relative to the camera), Q cycles pace, Shift sprints, Space to
// jump, E to talk / sit / use things / take the elevator, Z/X/C emotes. Collides with buildings, street furniture,
// subway kiosks, park hedges and furniture (the same nav grid the simulation uses); walks in and out through front
// doors and rides elevators. The character is drawn by the shared instanced renderer (agents.extra).
// Zooming on in past the nearest distance goes into first person (render/camera.js): the camera at the eyes, the body
// facing the way it looks and hidden from its own camera, inside a building full-height walls and a ceiling.
import { dockEdges, hitsDeck, exitEdge, planPull, pullFrame } from './ledge-pull.js';
import { dockContact } from '/shared/dock-layout.js';
import { moduleBoxes, aircraftSolids, moduleDecks, moduleLadders, deckUnder } from '/shared/world-modules.js';
import { S, bus, setFocus, bld, select, selectBuilding, releaseView } from '../core/state.js';
import { post } from '../core/net.js';
import { h, esc, clamp, angDiff, isTouch } from '../core/util.js';
import { icon } from '../core/icons.js';
import { GROUND_Y, WALL_T, floorAt, ctxOf } from '/shared/constants.js';
import { toWorld, toLocal, bRot, footprint, inFootprint, inItemRect } from '/shared/geom.js';
import { blockAt } from '/shared/city.js';
import { CATALOG, USES } from '/shared/catalog.js';
import { PROP } from '/shared/anims.js';
import { mayEnter } from '../ui/flats.js';
import { buildGrid, lineFree, walkable, nearestFree, cellCenter, nearWall, wallBetween, furnitureOnly } from '/shared/navgrid.js';
import { DiveHunt } from './dive-hunt.js';
import { escapeCourse } from '../render/ocean-habitat.js';
import { helm, finDrive, swimSlide } from './swim-dynamics.js';
import { AIR_TIME, correctDive, resetSwim, startDive, steerDive, stroke, cycleRate, swimHeight, swimInput } from './swim-motion.js';
import { bodyWater, braceAtRock, canStep, drift, floatLevel, rockFloor, swimDraft, swimScale } from '../render/swimmer-contact.js';
import { STEP, GRAVITY, JUMP_V, topUnder, tallUnder, PARK_EDGE, parkEdgeTop } from '/shared/standable.js';
import { bridgePiers } from '/shared/island-roads.js';
import { airPhase, landPhase, leapPhase, poseLift, LAND_T } from './jump-pose.js';
import { servedNow } from './meals.js';
import { eatClip } from '../render/char-props.js';
import { getJSON } from '../core/net.js';
import { ROOF, onRoof } from '/shared/constants.js';
import { liftStops, roofAccess, roofEntries, roofLevel, deckRise, validFloor } from '/shared/roof-access.js';
import { interiorBounds } from '/shared/edit.js';
import { WALL_H } from '../render/interiors.js';
import { bubbleClip } from '../render/charClips.js';
import { blendMotion, stepPhase, leadFoot } from '../render/motion-blend.js';
import { CLIP, CLIP_DUR, onFoot, SEATED_CLIPS } from '../render/anim.js';
import { PLAYER_APP } from '../render/agents.js';
import { GU } from '../render/scene.js';
import { loadLook, saveLook } from '../ui/customizer.js';
import { auth } from '../core/auth.js';
import { PF_OBSERVING, PF_USING } from '/shared/playerproto.js';
import { actionAt, bindings, DEFAULTS, displaced, holding, label, movementLabel, padInput } from './bindings.js';
import { BUTTON, FootPad, footIntent, nextPace, navigatePad, stick } from './foot-input.js';
import { PlayerNav, pushApart, RUN_SPEED } from '/shared/playernav.js';
import { vehicleRig } from '../../../shared/vehicle-specs.js';
import { serviceOf } from '../../../shared/robotaxi.js';
import { carSpec } from '/shared/garage.js';
import { carModelIndex } from '../render/car-variants.js';
import { updateCockpitDisplay } from '../render/cockpit-display.js';
import { Matrix4, Vector3 } from 'three';
import { vehicleChaseCamera, zoomRoadView, CHASE_VIEW } from '/shared/vehicle-camera.js';
import { OutdoorGround } from '/shared/city-edge.js';
// The car pose is already smoothed by interpolation, so the chase camera tracks it tighter than the walking camera.
const DRIVE_CAM_RATES = { follow: 18, turn: 14 };
// The driving camera is the driver's to adjust (2026-11-13: "right now the camera is fixed while driving"): the mouse or a
// finger on the world turns it round the car and tilts it, the wheel or a pinch zooms it. How far back and how high it
// is are kept on this device for the next drive; turned round, it swings back behind the car a moment after the driver
// stops looking while the car is moving (parked, it stays where it was put). C cycles through the cabin and back to the usual view.
// DV.set: the camera's goals as written last frame — whatever differs now is what the person did since.
const DRIVE_VIEW_KEY = 'mvw.driveView', DRIVE_LOOK_HOLD = 1400, DRIVE_LOOK_RETURN = 2.4;
const eyeMatrix = new Matrix4(), eyePos = new Vector3(), eyeLook = new Vector3();
function cockpitAsset() {
  const d = app.driving?.driving;
  return d && app.traffic?.assets[carModelIndex(d)]?.cockpit;
}
const DV = { yaw: 0, pitch: null, zoom: 1, set: null, lookAt: -1e9, savedAt: 0, dirty: false,
  zoomPush: 0, zoomAt: 0, cabinTilt: 0 };
function toggleCockpit() {
  if (!cockpitAsset()) return;
  cam.cockpit = !cam.cockpit;
  if (!cam.cockpit) { cam.cabinView = null; app.stage.camera.fov = 62; }
  DV.zoomPush = DV.cabinTilt = DV.yaw = 0;
  DV.set = null;
  DV.lookAt = performance.now();
  refreshVehicleHud();
}
function driveZoom(factor) {
  if (!app.driving?.id || !cockpitAsset()) return false;
  const zoom = DV.zoom, now = performance.now();
  const inside = zoomRoadView(DV, !!cam.cockpit, factor, now);
  if (zoom !== DV.zoom) DV.dirty = true;
  DV.lookAt = now;
  if (inside !== !!cam.cockpit) toggleCockpit();
  return true;
}
try {
  const v = JSON.parse(localStorage.getItem(DRIVE_VIEW_KEY) || 'null');
  if (v && Number.isFinite(v.zoom)) DV.zoom = clamp(v.zoom, CHASE_VIEW.zoomMin, CHASE_VIEW.zoomMax);
  if (v && Number.isFinite(v.pitch)) DV.pitch = clamp(v.pitch, CHASE_VIEW.pitchMin, CHASE_VIEW.pitchMax);
} catch { /* no storage, or nothing saved: the usual view */ }
function saveDriveView(force = false) {
  if (!DV.dirty || (!force && performance.now() - DV.savedAt < 1000)) return;
  DV.dirty = false; DV.savedAt = performance.now();
  try {
    if (DV.zoom === 1 && DV.pitch === null) localStorage.removeItem(DRIVE_VIEW_KEY);   // (the usual view: nothing to keep)
    else localStorage.setItem(DRIVE_VIEW_KEY, JSON.stringify({ zoom: +DV.zoom.toFixed(3), pitch: DV.pitch === null ? null : +DV.pitch.toFixed(3) }));
  } catch { /* storage full or blocked: kept for this visit */ }
}
function resetDriveView() { DV.yaw = 0; DV.pitch = null; DV.zoom = 1; DV.dirty = true; saveDriveView(true); }

const R = 0.26, SUB = 0.12, NONE = [];
const pad = new FootPad();
let keyPace = 'run', sprintFinger = null, padHeld = false;
const down = () => !!app.focus?.down();
function releaseSprint() {
  sprintFinger = null;
  E.sprint?.classList.remove('on');
}
const MOVE_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
// the seats a meal is eaten at (a table's chair, a booth, a bar stool): sitting there in a place that serves food, the
// player may order (🧾 Order: the place's menu, ui/economy.js) and what they buy is served in front of them (./meals.js)
const MEAL_SEATS = new Set(['sit_eat', 'sit_high', 'sit_drink'].map(n => CLIP[n]).filter(c => c !== undefined));
const FOOD_PLACES = new Set(['restaurant', 'cafe', 'lounge_bar', 'club']);
const EAT_CODES = new Set([...MOVE_CODES, 'PageUp', 'PageDown', 'BracketLeft', 'BracketRight', 'KeyF', 'KeyT', 'KeyG', 'KeyQ']);
const _l = {}, _eye = {};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const nowS = () => performance.now() / 1000;

let app, cam, agents, inter, g;
let hash = null, B0 = null, promptT = 0, busy = false, saved = null, driveCam = null;
// The touch screen's Brake and Handbrake while driving: on while a finger is on the button (2026-11-13: "press while
// touching", not a tap to switch on and another to switch off). The pointer holding each, so another finger lifting elsewhere
// doesn't let go of it.
const held = { brake: null, handbrake: null };
let diveRequested = false;
function releaseSwim() {
  diveRequested = false; P.diveHold = 0;
  E.btns?.querySelectorAll('[data-swim]').forEach(b => b.classList.remove('on'));
}
// The shared world (WP1.10): moves go to the server about 10 times a second; it corrects impossible ones.
const NET = { seq: 0, at: 0, last: '', beatAt: 0 };
let pnav = null;   // doorways, for the soft push (rebuilt after an edit)
const grids = new Map(), keys = new Set(), joy = { on: false, id: -1, x: 0, y: 0 }, E = {};
const P = {
  inputMode: 'keys', pace: 'idle',
  active: false, x: 0, y: GROUND_Y, z: 0, yaw: 0, tyaw: 0, ctx: -1, vx: 0, vz: 0, speed: 0, dist: 0,
  state: 'walk', slot: null, emote: null, jumpT: -9, landT: -9, vy: 0, air: false, tween: null, elev: null, target: null,
  clip: CLIP.idle, ph: 0, pclip: CLIP.idle, pph: 0, fadeT: -9, useClip: CLIP.idle, useProp: 0, look: null, extra: null,
};

class Hash {
  constructor(c) { this.c = c; this.m = new Map(); }
  key(i, j) { return (i + 2048) * 8192 + (j + 2048); }
  add(x0, z0, x1, z1, v) {
    const c = this.c;
    for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++) {
      const k = this.key(i, j); let a = this.m.get(k); if (!a) this.m.set(k, a = []); a.push(v);
    }
  }
  query(x, z) { return this.m.get(this.key(Math.floor(x / this.c), Math.floor(z / this.c))) || NONE; }
}

export function init(a) {
  app = a; cam = a.cam; agents = a.agents; inter = a.inter; g = S.grid;
  // The walkable area: the island (WP4.2) when the world has one, otherwise the city and its edge.
  B0 = app.terrain ? app.terrain.bounds() : { x0: g.minX - 40, x1: g.maxX + 40, z0: g.minZ - 40, z1: g.maxZ + 40 };
  P.look = loadLook();
  agents.setAppearance(PLAYER_APP, P.look.app);
  P.extra = { x: 0, y: 0, z: 0, yaw: 0, clip: CLIP.idle, ph: 0, pclip: CLIP.idle, pph: 0, w: 0, app: PLAYER_APP, prop: 0, flags: 0 };
  P.setLook = look => {
    P.look = look; agents.setAppearance(PLAYER_APP, look.app); if (E.pn) E.pn.textContent = look.name;
    if (networked()) app.net.send({ t: 'plook', app: look.app });   // saved with the account (I14.12)
  };
  P.warp = warp;
  P.sitAt = sitAt;
  // A driver can enter the workshop with a thumb still on the stick.
  // Don't let that throttle survive the modal or the drive-out button.
  P.releaseDriveInput = () => {
    keys.clear(); letGo(); releaseSprint(); joy.on = false; joy.x = joy.y = 0;
    const knob = E.joy?.querySelector('i');
    if (knob) knob.style.transform = '';
  };
  P.drivingInput = () => {
    const el = document.activeElement, blocked = app.mapOpen || app.custOpen || busy || ['INPUT','TEXTAREA','SELECT'].includes(el?.tagName) || el?.isContentEditable;
    if (blocked || app.carOccupants?.movingThroughDoor?.()) return { throttle: 0, steer: 0, brake: 1, handbrake: false };
    const pressure = app.garage?.brake;
    if (pressure) return { throttle: 0, steer: 0, brake: pressure, handbrake: false };
    return { throttle: clamp(Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown')) - (joy.on ? joy.y : 0), -1, 1),
      steer: clamp(Number(keys.has('KeyA') || keys.has('ArrowLeft')) - Number(keys.has('KeyD') || keys.has('ArrowRight')) - (joy.on ? joy.x : 0), -1, 1),
      brake: keys.has('ShiftLeft') || keys.has('ShiftRight') || held.brake !== null ? 1 : 0, handbrake: keys.has('Space') || held.handbrake !== null };   // Shift brakes (as does S); with the throttle from a stop: a burnout
  };
  P.onVehicleEnter = (o = {}) => {   // a car, or an aircraft (player/flight.js: o.keys, its own help)
    if (!P.active) return;
    resetWater();
    cam.cockpit=false; cam.cabinView=null; cam.setFP(false);   // first person is on foot only (its angle back before the walking camera is kept)
    driveCam ||= { dist: cam.goalDist, pitch: cam.goalPitch, yaw: cam.goalYaw, fov: cam.fovBase ?? app.stage.camera.fov, minDist: cam.minDist, minPitch: cam.minPitch, maxPitch: cam.maxPitch };
    DV.zoomPush = DV.cabinTilt = 0;
    DV.set = null; DV.yaw = 0; DV.lookAt = -1e9;   // (a fresh drive starts behind the car, at the driver's own zoom and height)
    P.pace = 'idle'; releaseSprint();
    P.state = 'drive'; P.slot = null; P.emote = null; P.tween = null; P.vx = P.vz = 0;
    if (E.prompt) { E.prompt.classList.add('hidden'); E.prompt._h = null; }   // (the prompt that offered it)
    letGo(); keys.clear(); joy.x = joy.y = 0;
    const i = agents.extra.indexOf(P.extra); if (i >= 0) agents.extra.splice(i, 1);
    app.stage.camera.fov = 62; cam.rates = DRIVE_CAM_RATES; refreshVehicleHud();
    app.toast(o.keys || ((cockpitAsset() ? (isTouch() ? 'View or pinch: cockpit / chase · ' : 'C / B or zoom: cockpit / chase · ') : '') + (isTouch() ? 'Stick: drive & steer · hold Brake / Handbrake · drag the world: look around · pinch: zoom · Exit when stopped' : 'W/S throttle, brake & reverse · A/D steer · Shift brake (with W from a stop: burnout) · Space handbrake · mouse: look around · scroll: zoom · H horn · R radio · E exit when stopped')), 'good', 6000);
  };
  P.onVehicleExit = point => {
    cam.driveZoom=null;cam.cockpit=false;cam.cabinView=null;updateCockpitDisplay(null,null);
    if (point && Number.isFinite(point.x) && Number.isFinite(point.z)) { P.x = point.x; P.y = point.y; P.z = point.z; P.ctx = point.ctx ?? -1; }
    // A release can arrive between the player update and the render.
    // Seed the on-foot slot now; it hasn't run since before boarding.
    Object.assign(P.extra, { x: P.x, y: P.y, z: P.z, yaw: P.yaw, clip: CLIP.idle, w: 0, stamp: undefined });
    P.state = 'walk'; P.vx = P.vz = 0; P.tween = null; letGo(); keys.clear(); cam.rates = null;
    DV.set = null; DV.yaw = 0; saveDriveView(true);
    if (driveCam) { Object.assign(cam, { minPitch: driveCam.minPitch ?? cam.minPitch, maxPitch: driveCam.maxPitch ?? cam.maxPitch }); cam.goalDist = driveCam.dist; cam.goalPitch = driveCam.pitch; app.stage.camera.fov = driveCam.fov; cam.minDist = driveCam.minDist; driveCam = null; }
    // Physics is already at the exit point. Follow the visible actor
    // through the door instead of jumping the camera to the pavement.
    cam.follow = playerFollow;
    if (P.active && !agents.extra.includes(P.extra)) agents.extra.push(P.extra);
    NET.last = ''; promptT = 0; if (E.prompt) E.prompt._h = null; refreshVehicleHud();
  };
  P.refreshVehicleHud = refreshVehicleHud;
  // Other players send their airborne position, not the surface under it.
  P.shadowSurface = at => at.ctx < 0 || validFloor(bld(at.ctx >> 6), at.ctx & 63) ? supportY(at.y, at) : undefined;
  P.pullPlan = pullPlan;
  app.player = P;
  app.diveHunt = new DiveHunt(app);
  buildHud(document.getElementById('ui'));
  rebuildHash();
  app.hooks.key.push(onKey);
  P.boundKey = boundKey;
  function controlsChanged() {
    keys.clear(); releaseSprint(); pad.reset();
    E.prompt._h = null;
    document.body.classList.toggle('foot-mirror',bindings.leftHand);
    for (const [name,slot] of Object.entries(bindings.touch)) {
      const b = E.btns.querySelector('[data-a="'+(name==='use'?'e':name)+'"]');
      b.style.setProperty('--foot-slot', (1+Math.floor(slot/2))+' / '+(slot%2+1));
    }
    refreshVehicleHud();
  }
  controlsChanged(); bus.on('controls',controlsChanged);
  // Bind secondary mouse buttons on the actual world only. Never intercept UI or a primary click.
  cam.dom.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button < 1 || e.altKey || e.metaKey || e.ctrlKey || cam.typing(e)) return;
    const code = 'Mouse'+e.button;
    if (actionAt(code) && boundKey(e,code)) {
      e.preventDefault(); e.stopImmediatePropagation();
      keys.add(code); P.inputMode = 'keys';
    }
  }, true);
  window.addEventListener('mouseup', e => keys.delete('Mouse'+e.button), true);
  window.addEventListener('pointercancel', () => {
    for (const key of keys) if (key.startsWith('Mouse')) keys.delete(key);
  });
  const typing = e => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); };
  // Block gameplay shortcuts (including other modules' hooks) during
  // respawn. Never capture typing or standard OS/browser shortcuts.
  window.addEventListener('keydown', e => {
    if (!P.active || !down() || e.code === 'Escape' || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (actionAt(e.code) || EAT_CODES.has(e.code) || /^(Key[EIJOXYZCB]|Space|Digit[1-9])$/.test(e.code)) {
      e.stopImmediatePropagation(); e.preventDefault();
    }
  }, true);
  window.addEventListener('gamepaddisconnected', e => {
    if (pad.index === e.gamepad.index) pad.reset();
    if (P.inputMode === 'pad') P.inputMode = isTouch() ? 'touch' : 'keys';
  });
  window.addEventListener('pointerdown', e => {
    if (P.active && !e.target?.closest?.('.modal-back')) P.inputMode = e.pointerType === 'touch' ? 'touch' : 'keys';
  }, true);
  // Driving input leaves the moment the held-key set changes, not on the next frame.
  window.addEventListener('keydown', e => {
    if (!P.active || e.repeat || e.isComposing || typing(e) || e.ctrlKey || e.metaKey || e.altKey ||
        app.mapOpen || app.custOpen || app.boating?.active || app.flight?.active ||
        document.querySelector('.modal-back:not(.floating,.hidden), #fishmarket:not(.hidden)')) return;
    P.inputMode = 'keys';
    keys.add(e.code);
    if (P.state === 'drive') app.driving?.sendInput();
  });
  window.addEventListener('keyup', e => { keys.delete(e.code); if (P.state === 'drive') app.driving?.sendInput(); }, true);
  window.addEventListener('blur', () => { keys.clear(); letGo(); releaseSwim(); releaseSprint(); joy.on = false; });
  bus.on('mode', (m, prev) => { if (m === 'play') enter(); else if (prev === 'play') leave(); });
  bus.on('world', ev => { grids.clear(); pnav = null; if (ev && ev.blds && ev.blds.size) { rebuildHash(); checkGone(ev.blds); } });
  bus.on('decor', () => rebuildHash());
  bus.on('stations', () => rebuildHash());
  bus.on('wmods', () => rebuildHash());   // a world module placed, moved or removed: its buildings and aircraft
  bus.on('aircraft', () => rebuildHash());   // an aircraft left its stand or came back (render/airport.js)
  bus.on('preframe', (dt, now) => { if (P.active) update(dt, now / 1000); });
  // The server's view of this account's player: its saved look (a brand-new player uploads the one this browser had).
  bus.on('player:you', me => {
    if (me.fresh || !me.look) { if (networked()) app.net.send({ t: 'plook', app: P.look.app }); return; }
    P.look = { name: P.look.name, app: me.look };
    agents.setAppearance(PLAYER_APP, me.look);
    saveLook(P.look);
    if (P.active) app.net.send({ t: 'pobserve', on: false });   // reconnected while playing
  });
  bus.on('msg:pcorr', m => correct(m, false));
  bus.on('msg:pmoved', m => correct(m, true));
}
/** Other players push this one apart softly (I14.10): never in a doorway or at an elevator, and never harder than a
 *  walk, so nobody can block anyone. Only the own player moves; each page pushes its own. */
function softPush(dt) {
  const R = app.remote;
  if (!R || !R.byPid.size) return;
  const near = [];
  for (const r of R.byPid.values()) {
    if (r.you || r.gone || r.ctx !== P.ctx) continue;
    if (Math.abs(r.extra.x - P.x) < 1 && Math.abs(r.extra.z - P.z) < 1) near.push([r.extra.x, r.extra.z]);
  }
  if (!near.length) return;
  pnav ||= new PlayerNav(S.world);
  if (pnav.inDoorway(P.x, P.z, P.ctx)) return;
  const v = pushApart(P.x, P.z, near, dt);
  if (v.dx || v.dz) moveBy(v.dx, v.dz);
}
/** Whether this page's player is in the shared world (a signed-in account whose player the server has sent). */
function networked() { return !!(auth.account && app.remote && app.remote.me && app.net.connected); }
/** The server refused a move (or an edit moved the player): take its position. */
function correct(m, notice) {
  if (app.remote && app.remote.me) Object.assign(app.remote.me, { x: m.x, y: m.y, z: m.z, ctx: m.ctx });
  if (notice && !(m.placed && !m.text)) app.toast(m.text || 'You were moved to a free spot', m.home || m.ok ? 'good' : 'bad', 4500);
  if (m.placed && E.fade) { E.fade.classList.add('on'); setTimeout(() => E.fade.classList.remove('on'), 380); }   // (shown somewhere: a blink, not a jump)
  if (homeT) { clearTimeout(homeT); homeT = 0; setTimeout(() => { E.fade.classList.remove('on'); busy = false; }, 200); }
  if (!P.active) return;
  const wet = !notice && P.diving && m.ctx === -1 && !nearCity(m.x,m.z) && deckHere(m) === null
    ? bodyWater(app.terrain,m.x,m.y,m.z) : null;
  const submerged = wet && correctDive(P,m,wet,swimScale(P.look.app));
  if (!submerged) resetWater();
  P.x = m.x; P.z = m.z; P.ctx = m.ctx; P.vx = P.vz = 0; P.tween = null; P.air = false; P.vy = 0;
  if (!submerged) {
    P.y = groundY();
    if (Number.isFinite(m.y) && m.y > P.y) P.y = supportY(m.y + 0.05);   // standing on something
  }
  if (P.state === 'use') { P.state = 'walk'; P.slot = null; }
  if (P.ctx >= 0 && !onRoof(P.ctx)) setFocus(P.ctx >> 6, P.ctx & 63); else if (S.focus.b >= 0) setFocus(-1);
  if (m.home) { P.state = 'walk'; P.slot = null; P.emote = null; cam.target.set(P.x, P.y + 1.1, P.z); cam.goal.copy(cam.target); }
  NET.last = '';
}
/** "Go home" (the play bar): the server chooses the place (players.js homeFor: a flat this account bought or rents, a
 *  building on a lot it holds, else the starting point) and answers with pmoved; the screen fades meanwhile. */
let homeT = 0;
function goHome() {
  if (!P.active || busy || homeT || down()) return;
  if (app.driving?.id) return app.toast('Leave the vehicle first', 'bad', 2500);
  if (!networked()) return app.toast('Sign in to have a home in the world', 'bad', 3000);
  closeElevator(); busy = true; E.fade.classList.add('on');
  homeT = setTimeout(() => { homeT = 0; E.fade.classList.remove('on'); busy = false; app.toast('Could not reach the server — try again', 'bad', 3000); }, 5000);
  setTimeout(() => app.net.send({ t: 'phome' }), 280);
}
/** Puts this page's player somewhere (admins: players.warp); used by tests and to help someone in person. */
function resetWater() {
  P.pull = P.edge = null;
  if(P.extra)P.extra.diveKit=undefined;
  P.swim = P.wade = false; P.wet = null; resetSwim(P); releaseSwim();
  swimCamera(false);
  if (E.swim) refreshVehicleHud();
}
function warp(x, z, ctx = -1, yaw = null) {
  resetWater();
  P.x = x; P.z = z; P.ctx = ctx; P.y = groundY(); P.vx = P.vz = 0; P.tween = null; P.air = false; P.vy = 0;
  if (Number.isFinite(yaw)) P.yaw = P.tyaw = yaw;
  if (networked()) app.net.send({ t: 'pwarp', x, z, ctx, yaw: P.yaw, seq: ++NET.seq });
  NET.last = '';
}
/** About 10 times a second while playing: the player's compact state, when it changed (and a beat every 2 s). */
function sendState(t, force = false) {
  if (!networked() || (!force && t - NET.at < 0.1)) return;
  const flags = (P.state === 'use' || P.tween ? PF_USING : 0);
  const sprint = P.pace === 'sprint';
  const key = `${P.x.toFixed(2)},${P.y.toFixed(2)},${P.z.toFixed(2)},${P.ctx},${P.yaw.toFixed(2)},${P.clip},${flags},${+sprint}`;
  if (!force && key === NET.last && t - NET.beatAt < 2 && !app.focus?.hasContact) return;
  const injury=app.focus?.takeContact() || undefined;
  NET.at = t; NET.last = key; NET.beatAt = t;
  app.net.send({ t: 'pmove', x: +P.x.toFixed(3), y: +P.y.toFixed(3), z: +P.z.toFixed(3), yaw: +P.yaw.toFixed(4), ctx: P.ctx, clip: P.clip === CLIP.sprint ? CLIP.run : P.clip, flags, sprint, injury, shark: injury==='bite' || undefined, seq: ++NET.seq & 65535 });
}

// ------------------------------------------------------------------ collision
let decks = [], edges = [];   // the docks' decks people walk on over the water, and the ladders up to them (shared/dock-layout.js)
function rebuildHash() {
  hash = new Hash(16);
  decks = moduleDecks(S.world); edges = dockEdges(decks, moduleLadders(S.world));
  P.edge = null;
  for (const B of S.world.buildings) {
    if (!B || B.gone) continue;
    const fp = footprint(B);
    hash.add(fp.x0 - 1, fp.z0 - 1, fp.x1 + 1, fp.z1 + 1, { k: 0, B, fp });
  }
  for (const o of app.city.occ || []) {
    if (o[2] >= 2) continue;                       // subway kiosks are handled as boxes below
    const r = o[2] >= 0.95 ? 0.16 : o[2] >= 0.7 ? 0.2 : 0.24;
    hash.add(o[0] - r - 0.5, o[1] - r - 0.5, o[0] + r + 0.5, o[1] + r + 0.5, { k: 1, x: o[0], z: o[1], r });
  }
  for (const st of S.world.stations) {   // kiosks (turned ones beyond the city): their rectangles
    hash.add(st.x - 3, st.z - 3, st.x + 3, st.z + 3, { k: 3, d: { x: st.x, z: st.z, r: st.rot || 0 }, rect: [-0.66, -1.92, 0.66, 1.84] });
  }
  for (const b of moduleBoxes(S.world)) {   // world modules' buildings (an airport's terminal, tower, hangar): walls
    const e = Math.hypot(b.hw, b.hd) + 1;
    hash.add(b.x - e, b.z - e, b.x + e, b.z + e, { k: 3, dock: b.dock ? b : null, d: { x: b.x, z: b.z, r: b.rot }, rect: [-b.hw, -b.hd, b.hw, b.hd] });
  }
  for (const a of aircraftSolids(S.world, app.airports?.away)) {   // standing aircraft: their fuselages and low wings
    const e = Math.hypot(a.rect[2] - a.rect[0], a.rect[3] - a.rect[1]) / 2 + 1;
    hash.add(a.x - e, a.z - e, a.x + e, a.z + e, { k: 3, d: { x: a.x, z: a.z, r: a.rot }, rect: a.rect });
  }
  for (const d of S.world.decorations || []) {   // outdoor decorations (WP4.7): their turned rectangles
    const rect = CATALOG[d.t]?.rect; if (!rect) continue;
    const e = Math.hypot(rect[2] - rect[0], rect[3] - rect[1]) / 2 + 1;
    hash.add(d.x - e, d.z - e, d.x + e, d.z + e, { k: 3, d, rect });
  }
}
function gridFor(B, f) {
  if (f === ROOF) return roofLevel(B).grid;
  const lv = B.lv[f], key = B.idx * 64 + f + ':' + lv;
  let gr = grids.get(key);
  if (!gr) { gr = buildGrid(B, S.world.levels[lv]); grids.set(key, gr); }
  return gr;
}
function parkBlocked(B, x, z) {
  // hedges (0.97 m) are jumped onto and over, gate posts (1.35 m) are not; inside, benches, picnic tables and the
  // fountain like any furniture (shared/standable.js)
  const l = toLocal(B, x, z, _l), up = P.y - floorAt(B, 0), hw = B.w / 2, hd = B.d / 2, { e, th } = PARK_EDGE;
  if (parkEdgeTop(hw, hd, l.x, l.z, R) > up + STEP) return true;
  if (Math.abs(l.x) < hw - e - th && Math.abs(l.z) < hd - e - th) {
    const gr = gridFor(B, 0);
    if (!walkable(gr, l.x, l.z)) return !furnitureOnly(gr, l.x, l.z) || tallUnder(gr.items, l.x, l.z, R, up);
  }
  return false;
}
function outBlocked(x, z, feet = P.y) {
  if (app.driving?.ready && !app.driving.id && app.driving.blocked(P, x, z)) return true;
  if (x < B0.x0 || x > B0.x1 || z < B0.z0 || z > B0.z1) return true;
  if (inPier(x, z, feet, R)) return true;   // under a bridge: its piers
  const T = S.world.terrain;   // swimming (water no longer stops anyone): as far out as the server lets a player go
  if (T && app.terrain && !nearCity(x, z) && (Math.abs(x - T.center.x) > T.radius * 1.35 || Math.abs(z - T.center.z) > T.radius * 1.35)) return true;
  for (const o of hash.query(x, z)) {
    if (o.k === 0) {
      const B = o.B, fp = o.fp;
      if (B.gone || x < fp.x0 - R || x > fp.x1 + R || z < fp.z0 - R || z > fp.z1 + R) continue;
      if (B.type === 'park') { if (parkBlocked(B, x, z)) return true; continue; }
      const l = toLocal(B, x, z, _l);
      if (Math.abs(l.x) > B.w / 2 + R || Math.abs(l.z) > B.d / 2 + R) continue;   // outside a turned building's walls
      if (B.door && Math.abs(l.x - B.door.x) < B.door.w / 2 - R && l.z > B.d / 2 - WALL_T - 0.9) continue;   // the doorway
      return true;
    }
    if (o.k === 1) { const dx = x - o.x, dz = z - o.z; if (dx * dx + dz * dz < (o.r + R) * (o.r + R)) return true; continue; }
    if (o.k === 3) {   // decorations: ones whose top is below the feet + STEP are climbed onto (standable.js); kiosks are walls
      if (o.dock) {
        if (dockContact(o.dock, x, z, R, feet) > feet + STEP) return true;
        continue;
      }
      if (inItemRect(x, z, o.d.x, o.d.z, o.d.r || 0, o.rect, R) && (!o.d.t || tallUnder([o.d], x, z, R, feet - outdoorGround().height(x, z)))) return true;
      continue;
    }
    if (x > o.x0 - R && x < o.x1 + R && z > o.z0 - R && z < o.z1 + R) return true;
  }
  return false;
}
function inBlocked(B, f, x, z) {
  if (f === ROOF) {
    const p = toLocal(B, x, z, _l);
    return !walkable(gridFor(B, f), p.x, p.z);
  }
  const l = toLocal(B, x, z, _l), ib = interiorBounds(B);
  const door = f === 0 && B.door && Math.abs(l.x - B.door.x) < B.door.w / 2 - R && l.z > ib.z1 - 1.0 && l.z < B.d / 2 + 1.2;
  if (door) return false;
  if (l.x < ib.x0 + R || l.x > ib.x1 - R || l.z < ib.z0 + R || l.z > ib.z1 - R) return true;
  if (f === 0 && B.debate && app.debate?.roped?.(P.ctx >> 6, l.x, l.z)) return true;   // (a Debate Hall's chamber in session: the house's — render/debate-room.js)
  const units = S.world.levels[B.lv[f]]?.units;   // a locked flat's doorway is shut to a player who isn't one of its people
  if (units) for (let u = 0; u < units.length; u++) { const d = units[u].door; if (d && Math.abs(l.x - d[0]) < 0.6 && Math.abs(l.z - d[1]) < 0.4 + R && !mayEnter(B, f, u, -1)) return true; }
  const gr = gridFor(B, f);
  if (nearWall(gr, l.x, l.z, R)) return true;   // the grid alone lets a body brush through walls
  if (walkable(gr, l.x, l.z)) return false;
  return !furnitureOnly(gr, l.x, l.z) || tallUnder(gr.items, l.x, l.z, R, P.y - floorAt(B, f));   // furniture lower than feet + STEP: climbed onto
}
/** Whether moving from (x0, z0) to (x1, z1) passes through an interior wall (indoors only). */
function throughWall(x0, z0, x1, z1) {
  if (P.ctx < 0) return false;
  const B = bld(P.ctx >> 6);
  if (!B) return false;
  const a = toLocal(B, x0, z0), b = toLocal(B, x1, z1);
  if (onRoof(P.ctx)) return !lineFree(gridFor(B, ROOF), a.x, a.z, b.x, b.z);
  return wallBetween(gridFor(B, P.ctx & 63), a.x, a.z, b.x, b.z);
}
function blocked(x, z) {
  if (P.ctx >= 0) { const B = bld(P.ctx >> 6); return B ? inBlocked(B, P.ctx & 63, x, z) : false; }
  return outBlocked(x, z);
}
function stoneAt(x, z, ctx = P.ctx) {
  return ctx === -1 && !nearCity(x, z) ? rockFloor(app.terrain, x, z) : -Infinity;
}
function vaultAt(x,z,margin) {
  if (P.diving && P.wet?.kind === 'sea') return app.terrain.oceanAtlas?.section(x,z,margin);
}
function rockClear(x, z, pushing) {
  const vault = vaultAt(x,z);
  if (vault && P.y < vault.top-.14 && P.y+1.74 > vault.ceiling) {
    // Follow a sloping roof or duck a little under a varying ceiling, but never cross a wall.
    const here = vaultAt(P.x,P.z);
    if (!here || (P.y >= here.top-.14 ? vault.top > P.y+.26 :
        !Number.isFinite(vault.ceiling) || P.y+1.5 > vault.ceiling)) return false;
  }
  const top = stoneAt(x, z);
  if (P.diving) {
    const dx = Math.sin(P.yaw) * .56, dz = Math.cos(P.yaw) * .56;
    const head = stoneAt(x + dx, z + dz);
    if (head > P.y + .28 && head > stoneAt(P.x + dx, P.z + dz)) return false;
  }
  if (P.swim && P.wet) {
    // A stroke or a current may bring us alongside, never through a lip.
    // A dive still passes below the structure; a gradual beach stays walkable.
    if (!P.diving && hitsDeck(decks,P,x,z)) return false;
    if (top >= P.wet.level || (!P.diving && bankAt(x,z) >= P.wet.level+.05)) return false;
  }
  if (top <= P.y) return true;
  // Do not let the walk-out-of-a-wall exception, crowd separation, or
  // current alone carry a swimmer through a stone.
  const into = pushing && (x - P.x) * P.vx + (z - P.z) * P.vz > 0;
  return canStep(top, P.y, P.air ? 0 : STEP, !P.air && P.wet, P.swim, P.diving, into);
}
function moveBy(dx, dz, pushing = false) {
  const L = Math.hypot(dx, dz); if (L < 1e-5) return 0;
  const n = Math.ceil(L / SUB), sx = dx / n, sz = dz / n, stuck = blocked(P.x, P.z);
  let d = 0;
  for (let k = 0; k < n; k++) {
    // a player who starts inside an obstacle may walk out of it, but never through a wall
    if (((stuck && !throughWall(P.x, P.z, P.x + sx, P.z + sz)) || !blocked(P.x + sx, P.z + sz)) && rockClear(P.x + sx, P.z + sz, pushing)) { P.x += sx; P.z += sz; d += Math.hypot(sx, sz); }
    else if (sx && !blocked(P.x + sx, P.z) && rockClear(P.x + sx, P.z, pushing)) { P.x += sx; d += Math.abs(sx); P.vz *= 0.6; }
    else if (sz && !blocked(P.x, P.z + sz) && rockClear(P.x, P.z + sz, pushing)) { P.z += sz; d += Math.abs(sz); P.vx *= 0.6; }
    else { P.vx *= 0.3; P.vz *= 0.3; break; }
  }
  return d;
}
const nearCity = (x, z) => x > g.minX - 40 && x < g.maxX + 40 && z > g.minZ - 40 && z < g.maxZ + 40;
/** The ground under the player: the floor indoors, the city's streets and sidewalks, its apron, then the island's terrain
 *  (the same height function the server checks against). */
function groundY(at = P) {
  const { x, z, ctx } = at;
  if (onRoof(ctx)) {
    const B = bld(ctx >> 6), l = toLocal(B, x, z);
    return floorAt(B, ROOF) + deckRise(roofLevel(B), l.x, l.z);
  }
  if (ctx >= 0) return floorAt(bld(ctx >> 6), ctx & 63);
  const dk = deckHere(at); if (dk !== null) return dk;   // on a dock's deck over the water
  const u = underDeck(at); if (u) return u.h;   // under a bridge: what lies beneath it, not its deck
  return outdoorGround().height(x, z);
}
/** What the feet rest on at the player's spot for feet no higher than `feet`: the ground or floor, or the top of a
 *  decoration / piece of furniture under the body (shared/standable.js) that is not above feet + STEP. */
function supportY(feet = P.y, at = P) {
  const { x, z, ctx } = at;
  if (onRoof(ctx)) return groundY(at);
  const base = groundY(at), pad = R * 0.55;
  let top = -Infinity;
  if (ctx >= 0) {
    const B = bld(ctx >> 6);
    if (B) { const l = toLocal(B, x, z, _l), gr = gridFor(B, ctx & 63); top = topUnder(gr.items, l.x, l.z, pad, feet - base + STEP); }
  } else {
    const ds = [], max = feet - base + STEP;
    for (const o of hash.query(x, z)) {
      if (o.dock) {
        const h = dockContact(o.dock, x, z, R, feet);
        if (h <= feet + STEP) top = Math.max(top, h - base);
      } else if (o.k === 3 && o.d.t) ds.push(o.d);
      else if (o.k === 0 && o.B.type === 'park' && !o.B.gone && inFootprint(o.B, x, z)) {   // a park: its hedges and things
        const B = o.B, l = toLocal(B, x, z, _l), h = parkEdgeTop(B.w / 2, B.d / 2, l.x, l.z, pad);
        if (h <= max) top = Math.max(top, h);
        top = Math.max(top, topUnder(gridFor(B, 0).items, l.x, l.z, pad, max));
      }
    }
    if (ds.length) top = Math.max(top, topUnder(ds, x, z, pad, max));
  }
  return Math.max(base + Math.max(0, top), stoneAt(x, z, ctx));
}
// Swimming (2026-10-05): deeper than SWIM_DEPTH the body floats — upright treading water when still (its neck
// at the surface), prone doing the crawl when moving (its back at the surface) — or dives under; shallower it wades.
const SWIM_DEPTH = 1.15, SWIM_OUT = 1.0;
function swimCamera(on) {
  if (!cam) return;
  cam.surfaceSwim = !!P.swim && !on;
  cam.swimWater = P.swim ? P.wet : null;
  cam.swimDepth = P.depth;
  cam.swimRise = P.subSpeed;
  if (!!cam.swimView === on) return;
  cam.swimView = on;
  const limits = cam.fp ? cam.fpSave : cam;
  if (limits) {
    limits.minPitch = on ? -1.3 : saved?.minPitch ?? .12;
    // Crossing the surface must not cancel the direction of travel.
    if (!cam.fp) cam.goalPitch = Math.max(cam.goalPitch, limits.minPitch);
    else limits.pitch = Math.max(limits.pitch, limits.minPitch);
  }
}
/** The water at the player's spot: { level, bed, kind } or null (indoors, dry, or the city). */
// The bridges' piers (shared/island-roads.js bridgePiers, where render/island-roads.js draws them): walls to anyone
// under the deck — swimmers and the camera.
let piersFor = null, piers = [];
function bridgePiersNow() {
  const I = app.terrain?.ground?.island;
  if (!I?.roads) return [];
  const layer = app.terrain.roadLayer;
  if (layer?.roads === I.roads && layer.piers) return layer.piers;
  if (piersFor !== I.roads) { piersFor = I.roads; piers = bridgePiers(I.roads, (x, z) => I.baseHeight(x, z), (x, z) => x >= g.minX && x <= g.maxX && z >= g.minZ && z <= g.maxZ); }
  return piers;
}
/** Whether a body at (x, z) with its feet at y (radius pad) is inside a pier (below its top). */
function inPier(x, z, y, pad) {
  for (const p of bridgePiersNow()) {
    if (Math.abs(x - p.x) > p.hw + 4 || Math.abs(z - p.z) > p.hw + 4) continue;
    if (y > p.top - (p.kind === 'abutment' ? .3 : 0) || y < p.bottom) continue;
    const dx = x - p.x, dz = z - p.z, u = dx * p.nx + dz * p.nz, v = -dx * p.nz + dz * p.nx;
    if (p.round ? dx * dx + dz * dz < (p.hw + pad) ** 2 : Math.abs(u) < p.hw + pad && Math.abs(v) < p.hd + pad) return true;
  }
  return false;
}
/** Under a bridge the camera comes down under its deck (lower and closer as it must), so the deck doesn't hide the
 *  player; out from under it the player's own distance and angle come back. */
function deckCamera() {
  const u = underDeck();
  if (u) {
    P.camSave ||= { dist: cam.goalDist, pitch: cam.goalPitch };
    const room = u.deck - 1.35 - (P.y + 1.1), pitch = Math.min(P.camSave.pitch, 0.32);   // the deck is ~0.95 m thick
    let d = Math.max(2.2, Math.min(P.camSave.dist, room / Math.sin(pitch)));
    const cp = Math.cos(pitch), sp = Math.sin(pitch), ty = P.y + 1.1;   // never inside a pier: closer until clear of it
    while (d > 1.2 && inPier(P.x + Math.sin(cam.yaw) * cp * d, P.z + Math.cos(cam.yaw) * cp * d, ty + sp * d - 1.1, 0.4)) d -= 0.25;
    cam.goalPitch = pitch; cam.goalDist = d;
  } else if (P.camSave) { cam.goalDist = P.camSave.dist; cam.goalPitch = P.camSave.pitch; P.camSave = null; }
}
/** Indoors in Play mode the walls are full height under a ceiling (main.js wallMode), so the camera behind the player
 *  stays in the room: under the ceiling, inside the outer walls, this side of any inner wall (camera.js distCap). */
const _cl = { x: 0, z: 0 }, _cp = { x: 0, z: 0 };
function roomCap(ox, sp, oz, dist) {
  if (P.diving && !cam.fp && P.ctx === -1) {
    const limit = Math.min(dist, 14);
    for (let d = .55; d <= limit; d += .28) {
      // Trace the actual shoulder orbit, not the old body-centred line.
      const x = cam.target.x + ox*d, z = cam.target.z + oz*d, y = cam.target.y + sp*d;
      const g = app.terrain.ground, under = g.under?.(x,z,y);
      const vault = vaultAt(x,z,.22);
      if (app.terrain.oceanAtlas?.solids?.distance(x,y,z,.19)<.19)return d-.28;
      if (vault && y < vault.top+.15 && y > vault.ceiling-.2) return d-.28;
      if (y < Math.max(under?.h ?? g.height(x,z),stoneAt(x,z)) + .24 || inPier(x,z,y,.2)) return d-.28;
    }
    return limit;
  }
  if (P.ctx < 0 || cam.fp) return dist;
  const B = bld(P.ctx >> 6), f = P.ctx & 63;
  if (!B || B.type === 'park') return dist;
  if (f === ROOF) {
    // No cutaway or ceiling. Keep the chase camera this side of the lift house.
    const c = roofAccess(B).plan.core, t = cam.target, y = floorAt(B, f);
    for (let d = .2; d < dist; d += .2) {
      const l = toLocal(B, t.x + ox * d, t.z + oz * d, _cl), h = t.y + sp * d - y;
      if (h < .28 || (h < 3.1 && Math.abs(l.x - c.x) < c.rx + .15 && Math.abs(l.z - c.z) < c.rz + .15)) return Math.max(.35, d - .25);
    }
    return dist;
  }
  const t = cam.target, ceil = floorAt(B, f) + WALL_H.fp - 0.3, ib = interiorBounds(B), gr = gridFor(B, f), m = 0.3;
  let d = sp > 0.01 ? Math.min(dist, Math.max(0.35, (ceil - t.y) / sp)) : dist;
  toLocal(B, t.x, t.z, _cp);
  for (let s = 0.2; s < d + 0.2; s += 0.2) {
    const u = Math.min(s, d), x = t.x + ox * u, z = t.z + oz * u, l = toLocal(B, x, z, _cl);
    if (l.x < ib.x0 + m || l.x > ib.x1 - m || l.z < ib.z0 + m || l.z > ib.z1 - m || !inFootprint(B, x, z) || wallBetween(gr, _cp.x, _cp.z, l.x, l.z)) return Math.max(0.35, u - 0.3);
    _cp.x = l.x; _cp.z = l.z;
  }
  return d;
}
/** Under a bridge's deck (well below it): the ground and water beneath it (GroundQuery.under), else null. */
function underDeck({ x, y, z, ctx } = P) { return ctx < 0 && app.terrain?.ground?.under && !nearCity(x, z) ? app.terrain.ground.under(x, z, y) : null; }
/** The top of a dock's deck under the player that the feet stand on (or step up to), else null. */
function deckHere({ x, y, z, ctx } = P) { return decks.length && ctx < 0 ? deckUnder(decks, x, z, y) : null; }
function waterHere() {
  if (P.ctx >= 0 || !app.terrain?.ground || nearCity(P.x, P.z)) return null;
  if (deckHere() !== null) return null;   // on a deck, over the water
  const w = bodyWater(app.terrain, P.x, P.y, P.z);
  return agents.swimmers?.water('local', P.x, P.y, P.z, w) ?? w;
}
// A short visual dip on water entry, without changing depth, oxygen or
// collision coordinates. Boat transfers already have their own landing arc.
let plungeTime=0,plungeDrop=0;
// Constrain the pose, not just the feet. This runs after buoyancy, drift
// and crowd separation so none of them can push the torso through a reef.
function reefContact(start,w,height) {
  const solids=app.terrain.oceanAtlas?.solids;
  // Let the attacking animal touch the diver. Reef and cave collision stays active.
  const marine=app.diveHunt?.player?.grapple?null:app.oceanLife?.contacts;
  if((!solids?.count && !marine?.count) || w.kind!=='sea' || P.ctx!==-1)return;
  const offset=.98*height;
  const from={x:start.x,y:start.y+offset,z:start.z};
  const to={x:P.x,y:P.y+offset,z:P.z};
  const flat=P.diving || P.swimMove>.45;
  const tilt=P.diving && !app.diveHunt.armed && stroke(P)==='swim_hover'?-.49:P.swimTilt;
  if(!swimSlide(solids,from,to,P.yaw,tilt,{height,flat,auto:P.surfacing,surface:!P.diving,marine,surfacing:P.surfacing}))return;
  if(!blocked(to.x,to.z) && rockClear(to.x,to.z,false)){
    P.x=to.x;P.z=to.z;
  }else{
    P.x=start.x;P.z=start.z;
  }
  if(P.diving){
    const vault=vaultAt(P.x,P.z);
    const ceiling=vault?.site.cave && start.y<vault.top-.14?vault.ceiling-2.03*height:w.level-offset;
    const bottom=Math.max(app.terrain.ground.height(P.x,P.z),stoneAt(P.x,P.z),w.top??-Infinity,
      vault && start.y>=vault.top-.14?vault.top:-Infinity);
    const y=Math.max(bottom,Math.min(ceiling,to.y-offset)),correction=y-P.y;
    // Do not accumulate a hidden depth target under a rock. Release the
    // control and the diver remains where the contact happened.
    if(Math.abs(correction)>.0001){
      if(P.subSpeed*correction<0){P.subY=y;P.subSpeed=0;}
      else P.subY=clamp(P.subY+correction,bottom,ceiling);
    }
    P.y=y;P.depth=Math.max(0,w.level-y-offset);
  }
}
/** One frame in the water; false when the body is not swimming (gravity and the ground take over). */
function swimStep(dt, t, vy, start) {
  plungeDrop=0;
  const w = P.wet = waterHere(), depth = w ? w.level - w.bed : 0, was = P.swim;
  P.wade = !!w && depth > 0.35;
  if (P.air && w && depth > SWIM_DEPTH && P.y > w.level - swimDraft(P.look.app, 0)) return false;   // still coming down into it
  P.swim = !!w && depth > (was ? SWIM_OUT : SWIM_DEPTH);
  if (!P.swim) {
    if (was) resetWater();
    return false;
  }
  if (!was) {
    plungeTime=P.air && P.vy < -1 && !app.boating?.transfer ? .82 : 0;
    P.air = false; P.vy = 0; resetSwim(P); refreshVehicleHud();
  }
  const kit=app.dives?.gear;
  P.kitWater=w.kind;
  if(P.kit!==kit){P.kit=kit;if(!P.diving)P.airLeft=kit?.air||AIR_TIME;}
  if(!P.diving || !kit)P.hazard=0;
  if (P.diving) P.edge = null;
  else if (!was || t >= (P.edgeAt || 0)) {
    P.edge = ledge(P,w.level);
    P.edgeAt = t+.095;
  }
  P.bracing = !P.diving && (!!P.edge || (P.speed > .22 && braceAtRock(app.terrain, P.x, P.z, P.yaw, w.level)));
  const before = P.airLeft, level = floatLevel(app.terrain, P.x, P.z, w);
  const vault = vaultAt(P.x,P.z);
  P.refilling = P.diving && w.kind === 'sea' && !P.surfacing &&
    app.terrain.oceanAtlas?.aerated(P.x,P.y+.98,P.z);
  const water = !vault ? w : !vault.site.cave || P.y >= vault.top-.32 ? { ...w, top:Math.max(w.top,vault.top) } :
    { ...w, ceiling:vault.ceiling };
  // Feed local vent lift through the normal buoyancy and headroom solver.
  // Never steer a forced ascent, nor disturb the surface or inland water.
  if(P.diving && !P.surfacing && w.kind==='sea' && depth>65)
    vy+=app.oceanLife?.updraft?.(P.x,P.y+.98,P.z)??0;
  const height=swimScale(P.look.app);
  swimHeight(P, water, level, height, vy, dt, t);
  const fight=app.diveHunt.player.pose.tow;
  if(fight?.lock && P.diving && !P.surfacing)P.swimTilt+=(fight.tilt-P.swimTilt)*fight.weight;
  if(was)reefContact(start,w,height);
  finDrive(P,dt,P.vx,P.subSpeed,P.vz,P.swimTilt);
  if (P.pressure && !P.warnedDepth) app.toast('Pressure limit · Returning to surface', '', 2500);
  P.warnedDepth=P.pressure;
  if (before > 0 && P.airLeft === 0) app.toast('Out of air · surfacing', '', 1800);
  if(P.diving || app.boating?.active)plungeTime=0;
  if(plungeTime>0){
    plungeTime=Math.max(0,plungeTime-dt);
    const u=1-plungeTime/.82;
    const drop=.81*Math.sin(Math.PI*Math.pow(u,.68))**2;
    plungeDrop=Math.min(drop,Math.max(0,P.y-Math.max(w.bed,w.top??-Infinity)));
  }
  swimCamera(P.diving);
  P.swimPhase = (P.swimPhase + dt * cycleRate(stroke(P), P.speed)) % 1;
  updateSwimHud();
  return true;
}
// Use the riverbed beneath a bridge, never the roadway above the swimmer.
function bankAt(x,z,y=P.y) {
  const g = app.terrain.ground;
  return g.under?.(x,z,y)?.h ?? g.height(x,z);
}
function ledge(at,level) {
  return exitEdge(edges,at,level,outBlocked,(x,z) => Math.max(stoneAt(x,z,-1),bankAt(x,z,at.y)));
}
function pullPlan(at,size,level) {
  level ??= app.terrain?.ground?.water(at.x,at.z)?.level;
  if (!Number.isFinite(level)) return null;
  const edge = ledge(at,level);
  return edge ? planPull(at,edge,size,level) : null;
}
function beginPull() {
  if (P.pull || P.diving || P.surfacing || !P.wet || app.boating?.transfer || app.diveHunt.player.pose.tow?.lock) return;
  const plan = pullPlan(P,agents.chars.bodyScale(P.extra.app),P.wet.level);
  if (!plan) return;
  P.pull = plan; plan.elapsed = 0; plan.modules = S.world.worldModules;
  P.vx = P.vz = P.vy = P.speed = 0; P.pace = 'idle';
  P.edge = P.emote = P.target = null; P.floating = false;
  E.prompt.classList.add('hidden'); E.prompt._h = null;
  releaseSwim();
  cam.surfaceSwim=false; cam.swimWater=null;
  E.swim.classList.add('hidden');
  E.btns.querySelector('[data-a="jump"]').classList.add('hidden');
  E.btns.querySelector('[data-swim="float"]').classList.add('hidden');
}
function cancelPull() {
  const {x,y,z,yaw} = P.pull;
  Object.assign(P,{x,y,z,yaw,tyaw:yaw,pull:null,clip:CLIP.swim_idle});
  P.extra.stamp = undefined; P.edgeAt = 0; refreshVehicleHud();
}
function pullStep(dt,t) {
  const plan=P.pull, e=plan.edge;
  if (plan.modules !== S.world.worldModules || outBlocked(e.tx,e.tz,e.ty)) {
    cancelPull(); return false;
  }
  plan.elapsed += dt;
  const q=pullFrame(plan,plan.elapsed);
  P.x=q.x; P.y=q.y; P.z=q.z; P.tyaw=P.yaw=q.yaw;
  if (plan.elapsed >= plan.duration) {
    resetWater(); P.clip=CLIP.idle;
    // The last pull frame was already this idle. A held movement key
    // should blend out of it rather than jump straight to a full stride.
    blendMotion(P.extra,CLIP.idle,(t/CLIP_DUR[CLIP.idle])%1,t,0,true);
    P.air=false; P.landT=-9; promptT=0;
    return false;
  }
  if (P.wet && q.y+.85 > P.wet.level) P.wet=null;  // no wake once the hips are out
  P.clip=CLIP.pull_up; P.ph=q.u;
  Object.assign(P.extra,{x:q.x,y:q.y,z:q.z,yaw:q.yaw,clip:CLIP.jump,ph:q.u,pclip:CLIP.idle,pph:(t/CLIP_DUR[CLIP.idle])%1,
    w:q.idle,swimTilt:q.climb,shadowY:q.u<.77?null:e.ty,flags:0,prop:0});
  app.focus?.step(dt,{pace:'idle',sprint:false});
  publishPose(dt,t);
  return true;
}
/** Gravity (2026-10-05, jumping without a physics engine): in the air the body rises and falls; on the ground it
 *  follows what it stands on, steps up to STEP and falls off anything higher. */
function fall(dt, t) {
  const sup = supportY(P.y);
  if (P.air) {
    // Use the mean velocity over this frame: the lower jump must still
    // clear the same surfaces on a slow phone as on a fast desktop.
    P.y += (P.vy - .5 * GRAVITY * dt) * dt;
    P.vy -= GRAVITY * dt; P.clearance = P.y - sup;
    if (P.vy <= 0 && P.y <= sup) { P.y = sup; P.air = false; P.vy = 0; P.landT = t; }
  } else if (sup < P.y - STEP) { P.air = true; P.vy = 0; P.jumpT = t - JUMP_V / GRAVITY; P.clearance = P.y - sup; }   // walked off an edge: already falling
  else P.y += (sup - P.y) * Math.min(1, dt * 16);
  return sup;
}
let outdoor = null;
/** shared/city-edge.js for the current grid, island and roads (rebuilt when any of them changes). */
function outdoorGround() {
  const t = app.terrain || null, roads = S.world?.roads || null;
  if (!outdoor || outdoor.g !== g || outdoor.t !== t || outdoor.roads !== roads) {
    outdoor = new OutdoorGround(g, roads, t && { height: (x, z) => t.heightAt(x, z) });
    Object.assign(outdoor, { t, roads });
  }
  return outdoor;
}

// ------------------------------------------------------------------ first person
/** Where the player's eyes are, for first person (standing, sitting, lying, in the water), or null where it isn't
 *  possible (driving). A hand's width ahead of the head's centre, the way the camera looks; the body (radius R) keeps
 *  them clear of the walls, so the near plane never cuts into one. */
function eyes() {
  const buddy = app.diveHunt?.watching;
  if (buddy?.pose.tow?.lock) {
    const b=buddy.body, v=buddy.dir;
    const eye={x:b.x+.56*v.x,y:Math.min(buddy.q.level-.07,b.y+.08+.56*v.y),z:b.z+.56*v.z};
    return app.diveHunt.visible(b,eye) ? eye : b;
  }
  if (!P.active || P.state === 'drive' || app.driving?.id || app.driving?.observedDriver) return null;
  const use = P.state === 'use' ? P.useClip : -1;
  let y = P.y + (use === CLIP.lie ? 0.5 : use >= 0 && SEATED_CLIPS.has(use) ? 1.18 : P.diving ? .99 - .5 * Math.sin(P.swimTilt) : 1.62);   // (diving: lying along the water)
  if (P.swim && P.wet && !P.pull) {
    const surface = P.wet.surface ?? P.wet.level;
    // Cross the thin zone where the near plane cuts the water in half
    // in a single frame, even during a slow rebound.
    const offset=.18-plungeDrop;
    y = P.diving ? Math.min(y,surface-.045) :
      surface + (offset<0 ? Math.min(-.115,offset) : Math.max(.115,offset));
  }
  let reach=.05;
  if(canUseDiveLight()){
    // Put the viewpoint at the mask, ahead of the right chest clip.
    // Retract as we approach the floor or a low ceiling, never looking
    // into a vault through its roof or popping out above the water.
    // A hovering diver brakes with the torso tipped back. Follow the
    // crossfade into that pose without passing stroke roll on to the eyes.
    const w=P.extra.w??0;
    const hover=(P.clip===CLIP.swim_hover?1-w:0)+(P.pclip===CLIP.swim_hover?w:0);
    const tilt=P.swimTilt*(1-hover)-.49*hover;
    const [height,build]=agents.chars.bodyScale(P.extra.app);
    const extent=.60*height*build*Math.cos(tilt);
    const top=(P.wet.surface??P.wet.level)-.065;
    const rise=(Math.min(top,P.y+height*(1.06-.61*Math.sin(tilt)))-y)/3;
    const g=app.terrain.ground;
    for(let n=1;n<=3;n++){
      const r=.05+(extent-.05)*n/3;
      const x=P.x-Math.sin(cam.yaw)*r,z=P.z-Math.cos(cam.yaw)*r;
      const high=Math.min(top,y+rise);
      const vault=vaultAt(x,z,.12);
      if(app.terrain.oceanAtlas?.solids?.distance(x,high,z,.125)<.125)break;
      if(vault && high<vault.top+.1 && high>vault.ceiling-.15)break;
      if(high<Math.max(g.under?.(x,z,high)?.h??g.height(x,z),stoneAt(x,z))+.16)break;
      reach=r;y=high;
    }
  }
  _eye.x = P.x - Math.sin(cam.yaw) * reach; _eye.y = y; _eye.z = P.z - Math.cos(cam.yaw) * reach;
  return _eye;
}
function onFirstPerson(on) {
  if (onRoof(P.ctx) && S.focus.b >= 0) setFocus(-1);
  if (S.focus.b >= 0) app.applyFocus();   // (the walls: full height under a ceiling in Play mode, main.js wallMode)
  if (on && !P.swim) app.toast('First person · zoom out to step back', '', 1800);
}
// ------------------------------------------------------------------ enter / leave play mode
function spawnPoint() {
  const fb = S.focus.b, B = fb >= 0 ? bld(fb) : null;
  if (B && B.type !== 'park') {
    const f = S.focus.f, l = toLocal(B, cam.target.x, cam.target.z), gr = gridFor(B, f), c = nearestFree(gr, l.x, l.z, 24);
    if (c >= 0) { const q = cellCenter(gr, c, {}), w = toWorld(B, q.x, q.z); return { x: w.x, z: w.z, ctx: ctxOf(fb, f), yaw: cam.yaw + Math.PI }; }
  }
  // (no city: where the view is, clear of anything standing there)
  const tx = g.empty ? cam.target.x : clamp(cam.target.x, g.minX, g.maxX), tz = g.empty ? cam.target.z : clamp(cam.target.z, g.minZ, g.maxZ);
  for (let r = 0; r < 70; r += 1) {
    const n = Math.max(1, Math.round(r * 2.5));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, x = tx + Math.cos(a) * r, z = tz + Math.sin(a) * r;
      if ((g.empty || blockAt(g, x, z)) && !outBlocked(x, z)) return { x, z, ctx: -1, yaw: cam.yaw + Math.PI };
    }
  }
  const hq = app.hq;
  if (!hq) return { x: tx, z: tz, ctx: -1, yaw: cam.yaw + Math.PI };
  const d = toWorld(hq, hq.door ? hq.door.x : 0, hq.d / 2 + 2);
  return { x: d.x, z: d.z, ctx: -1, yaw: bRot(hq) };
}
// Boarding temporarily replaces follow. Always restore the full swim,
// sight and line-aware callback, not a second walking-only camera.
function playerFollow() {
  const at = !P.swim && app.carOccupants?.placed.get('me');
  if (at) return { x:at.x, y:at.y+1.1, z:at.z };
  // In portrait keep the shoulder visible while leaving the centre clear.
  const draw = P.diving && !cam.fp ? app.diveHunt?.player.pose.rack?.present||0:0;
  const shoulder = !cam.fp && canUseDiveLight();
  const aspect = Math.min(1, app.stage.camera.aspect);
  const k = (.56*draw+(shoulder ? .93*(1-draw) : 0))*aspect;
  const focus=app.diveHunt?.track(cam);
  if(focus){
    const base=app.diveHunt.watching?.body ?? {x:P.x,y:P.y+.98,z:P.z};
    // Frame the diver below and left of the fish, even on a steep dive.
    const side=Math.min(cam.dist*.46,.56+1.18*focus.weight)*aspect;
    const rise=.26+.29*focus.weight;
    const s=Math.sin(cam.goalYaw),c=Math.cos(cam.goalYaw),back=rise*Math.sin(cam.goalPitch);
    let dx=c*side-s*back,dy=rise*Math.cos(cam.goalPitch),dz=-s*side-c*back;
    // Don't put the shoulder pivot through a wall before roomCap
    // even begins tracing back toward the chase camera.
    if(cam.fpK<1){
      const steps=Math.ceil(Math.hypot(side,rise)/.22);
      for(let n=1;n<=steps;n++){
        const u=n/steps,x=base.x+dx*u,y=base.y+dy*u,z=base.z+dz*u;
        const g=app.terrain.ground,v=vaultAt(x,z,.15);
        if(app.terrain.oceanAtlas?.solids?.distance(x,y,z,.16)<.16 ||
            (v && y<v.top+.15 && y>v.ceiling-.15) ||
            y<(g.under?.(x,z,y)?.h??g.height(x,z))+.18 || inPier(x,z,y,.18)){
          const f=(n-1)/steps;
          dx*=f;dy*=f;dz*=f;break;
        }
      }
    }
    return {x:base.x+dx,y:base.y+dy,z:base.z+dz,focus};
  }
  const height=shoulder?1.17:P.diving?1:1.1;
  return {x:P.x+k*Math.cos(cam.yaw),y:P.y+height+(1.24-height)*draw,z:P.z-k*Math.sin(cam.yaw)};
}

function enter() {
  if (P.active) return;
  cam.keys.clear(); keys.clear();
  keyPace = 'run'; P.pace = 'idle'; P.inputMode = isTouch() ? 'touch' : 'keys';
  resetWater(); app.stopFollow?.(); select(-1); selectBuilding(-1);
  const me = networked() ? app.remote.me : null;
  // A signed-in player appears where it last stood (or at the spawn point), as the server says (I14.12).
  const sp = me ? { x: me.x, z: me.z, ctx: me.ctx, yaw: me.yaw || 0 } : spawnPoint();
  Object.assign(P, sp, { active: true, tyaw: sp.yaw, vx: 0, vz: 0, speed: 0, state: 'walk', slot: null, emote: null, tween: null, jumpT: -9, landT: -9, air: false, vy: 0, swim: false, diving: false, wade: false, clip: CLIP.idle, pclip: CLIP.idle, fadeT: -9 });
  // Re-enter a saved berth on the deck, not the bed below it. A saved
  // swimmer beneath the pier must still come back beneath it.
  P.y = (Number.isFinite(me?.y) ? deckHere(me) : null) ?? groundY();
  if (P.ctx >= 0 && !onRoof(P.ctx)) setFocus(P.ctx >> 6, P.ctx & 63);
  if (onRoof(P.ctx) && S.focus.b >= 0) setFocus(-1);
  if (S.focus.b >= 0) app.applyFocus();   // full walls and a ceiling in Play mode (main.js wallMode)
  saved = { minDist: cam.minDist, minPitch: cam.minPitch, maxPitch: cam.maxPitch };
  cam.follow = playerFollow;
  cam.panEnabled = false; cam.keysEnabled = false; cam.eReserved = true; cam.minDist = 3;
  cam.goalDist = me && me.cam ? me.cam.dist : 13; cam.goalPitch = me && me.cam ? me.cam.pitch : 0.62;
  cam.fpEye = eyes; cam.onFP = onFirstPerson; cam.distCap = roomCap;
  // look around: the mouse on a computer (captured now — entering Play is a click or a key), a finger on a touch screen
  cam.look = true;
  cam.lookPaused = () => !!(down() || app.focus?.menu || app.diveHunt?.selector.open || app.mapOpen || app.custOpen || document.querySelector('.modal-back, .auth-back, #fishmarket:not(.hidden)') || cam.typing({ target: document.activeElement }));
  cam.onLock = on => { if (!on && P.active && !isTouch() && !cam.lookPaused?.()) app.toast('Cursor free — click the world to look around again · Esc again leaves', '', 2600); };
  if (!isTouch()) cam.lockMouse();
  NET.at = 0; NET.beatAt = 0; NET.last = '';   // a fresh throttle for every play session
  if (me) { cam.target.set(P.x, P.y + 1.1, P.z); cam.goal.copy(cam.target); app.net.send({ t: 'pobserve', on: false }); }
  if (!agents.extra.includes(P.extra)) agents.extra.push(P.extra);
  P.extra.stamp = undefined; P.leap = null;
  pose(nowS());
  if (app.driving?.id) P.onVehicleEnter();
  document.body.classList.add('play');
  E.hud.classList.remove('hidden'); E.bar.classList.remove('hidden');
  E.pn.textContent = P.look.name;
  const touch = isTouch();
  E.joy.classList.toggle('hidden', !touch); E.btns.classList.toggle('hidden', !touch);
  app.toast(touch ? '🎮 Move the stick farther to run · hold Sprint · drag to look · Use to interact' : '🎮 '+movementLabel()+' run · '+label('pace')+' walk / jog / run · '+label('sprint')+' sprint · '+label('use')+' interact · '+label('bag')+' inventory · Esc frees the cursor', 'good', 3600);
}
function leave() {
  if (!P.active) return;
  if (P.pull) cancelPull();
  cam.driveZoom=null;cam.cockpit=false;cam.cabinView=null;updateCockpitDisplay(null,null);cam.setFP(false, true); cam.fpEye = null; cam.onFP = null; cam.distCap = null;   // out of first person before the camera is saved
  if (networked()) {
    sendState(nowS(), true);   // the last state, whatever the throttle says
    app.net.send({ t: 'pcam', dist: cam.goalDist, pitch: cam.goalPitch });
    app.net.send({ t: 'pobserve', on: true });   // the character waits here with an "observing" marker (I14.9)
  }
  resetWater(); releaseSprint(); pad.reset(); P.pace = 'idle'; P.active = false;
  closeElevator();
  E.fade.classList.remove('on'); busy = false;
  const k = agents.extra.indexOf(P.extra); if (k >= 0) agents.extra.splice(k, 1);
  cam.keys.clear();
  cam.follow = null; cam.panEnabled = true; cam.keysEnabled = true; cam.eReserved = false;
  cam.look = false; cam.onLock = null; cam.lookPaused = null; cam.unlockMouse();
  if (saved) Object.assign(cam, { minDist: saved.minDist, minPitch: saved.minPitch ?? cam.minPitch, maxPitch: saved.maxPitch ?? cam.maxPitch });   // (the driving camera's tilt range too)
  cam.goal.copy(cam.target);
  document.body.classList.remove('play');
  for (const el of [E.hud, E.bar, E.joy, E.btns]) el.classList.add('hidden');
  keys.clear(); joy.on = false; joy.x = joy.y = 0;
  app.applyFocus();
}
function checkGone(changed) {
  if (!P.active || P.ctx < 0) return;
  const B = S.world.buildings[P.ctx >> 6];
  if (!changed.has(P.ctx >> 6)) return;
  if (P.elev) closeElevator();
  P.target = null; promptT = 0;
  if (validFloor(B, P.ctx & 63)) {
    // The server follows with the authoritative point for this new deck.
    if (onRoof(P.ctx)) {
      P.state = 'walk'; P.slot = P.tween = null; P.air = false;
      P.y = groundY(); cam.goal.y = cam.target.y = P.y + 1.1;
    }
    return;
  }
  const d = B ? toWorld(B, B.door ? B.door.x : 0, B.d / 2 + 1.5) : { x: P.x, z: P.z };
  P.ctx = -1; P.x = d.x; P.z = d.z; P.state = 'walk'; P.slot = null; P.tween = null;
  P.y = groundY();
  if (S.focus.b >= 0 && (!B || S.focus.b === B.idx)) setFocus(-1);
}

// ------------------------------------------------------------------ frame update
/** Lets go of the touch screen's held Brake and Handbrake (into or out of a vehicle, the page hidden). */
function letGo() {
  held.brake = held.handbrake = null;
  E.btns?.querySelector('[data-a="brake"]')?.classList.remove('on'); E.btns?.querySelector('[data-a="jump"]')?.classList.remove('on');
}
function toggleFloat() {
  if (!P.swim || P.pull) return;
  if (P.diving) { P.surfacing = true; P.floating = true; }
  else P.floating = !P.floating;
}
function canUseDiveLight() {
  return P.swim && P.diving && P.wet?.kind==='sea' && !!app.dives?.gear.lamp;
}
function updateDiveLight() {
  const visible=canUseDiveLight();
  if(E.light.hidden===visible)E.light.hidden=!visible;
  if(!visible || E.light.dataset.mode===app.dives.lamp)return;
  E.light.dataset.mode=app.dives.lamp;
  const mode=app.dives.lamp;
  E.light.querySelector('span').textContent=mode[0].toUpperCase()+mode.slice(1);
  E.light.setAttribute('aria-label','Dive light: '+mode+'. Press to change mode.');
}
function updateSwimHud() {
  updateDiveLight();
  const hunt=app.diveHunt;
  const key=isTouch()?'':' · E';
  const special=hunt.combat?.prompt;
  const action=special && (P.diving || hunt.combat.pickup)
    ? special+(hunt.combat.processing?'':key)
    : P.diving ? (hunt.handTarget?'Grab'+key:hunt.netTarget?'Net'+key:'') : app.dives?'Dive gear':'';
  E.kit.hidden=!(action && !P.surfacing);
  if(E.kit.textContent!==action)E.kit.textContent=action;
  const status = P.surfacing ? 'Surfacing' : P.diving ? P.depth.toFixed(1) + ' m' : P.floating ? 'Floating' :
    P.bracing ? 'Treading' : P.speed > 1.87 ? 'Fast swim' : P.speed > .22 ? 'Swimming' : 'Treading';
  const grab = P.edge && !P.pull && !P.diving;
  const btn = E.btns.querySelector('[data-a="jump"]');
  btn.classList.toggle('hidden',!grab);
  if (grab && btn.textContent !== 'Climb') btn.textContent = btn.title = 'Climb';
  const readout = grab ? (isTouch() ? (P.edge.ladder ? 'Ladder' : 'Ledge') : label('jump',P.inputMode)+' · Climb') :
    status;
  if (E.gauge.textContent !== readout) E.gauge.textContent = readout;
  const air = 'Air '+Math.ceil(P.airLeft)+'s';
  if(E.air.textContent!==air)E.air.textContent=air;
  E.swim.style.setProperty('--air', (100*P.airLeft/(P.kit?.air||AIR_TIME)).toFixed(1)+'%');
  E.swim.classList.toggle('low', P.airLeft < 8);
  E.swim.classList.toggle('visor', !!(P.diving && cam.fp && (app.dives?.id==='deep' || app.dives?.id==='scout')));
  E.btns.classList.toggle('submerged', P.diving);
  E.btns.classList.toggle('interact', !!P.target);
  E.swim.classList.toggle('prompting', !!P.target && !P.diving);
  const float = E.btns.querySelector('[data-swim="float"]');
  const text = P.diving ? 'Surface' : P.floating ? 'Tread' : 'Float';
  if (float.textContent !== text) float.textContent = text;
  float.classList.toggle('on', !!P.floating);
}
function refreshVehicleHud() {
  if (!E.btns || !E.hud) return;
  const driving = !!(app.driving?.id || app.driving?.observedDriver);
  document.body.classList.toggle('driving', driving);
  const jumpButton = E.btns.querySelector('[data-a="jump"]'), brakeButton = E.btns.querySelector('[data-a="brake"]');
  const observing = !!app.driving?.observedDriver;
  for (const b of E.btns.querySelectorAll('button')) b.disabled = observing;
  E.btns.querySelector('[data-a="e"]').textContent = driving ? 'Exit' : P.swim ? 'E' : 'Use';
  E.sprint.classList.toggle('hidden', driving || !!P.swim);
  if (driving || P.swim) releaseSprint();
  const wet = P.swim && !driving;
  E.swim.classList.toggle('hidden', !wet);
  E.btns.classList.toggle('swimming',wet);
  E.joy.classList.toggle('swimming',wet);
  for (const b of E.btns.querySelectorAll('[data-swim]')) b.classList.toggle('hidden',!wet);
  jumpButton.textContent = driving ? 'Handbrake' : 'Jump'; jumpButton.title = driving ? 'Handbrake' : 'Jump';
  if (!driving) letGo();
  jumpButton.classList.toggle('on', driving && held.handbrake !== null);
  // On foot the stick runs when pushed all the way, so the third button is Chat (like the sim's); driving, it is Brake.
  brakeButton.classList.toggle('hidden', !driving); E.btns.querySelector('[data-a="chat"]').classList.toggle('hidden', driving);
  brakeButton.classList.toggle('on', held.brake !== null);
  const cabin = cockpitAsset(), passenger = app.driving?.passenger && driving;
  E.btns.querySelector('[data-a="view"]').classList.toggle('hidden',!cabin);
  jumpButton.classList.toggle('hidden',!!passenger || wet);brakeButton.classList.toggle('hidden',!driving||!!passenger);
  const text = passenger ? 'Passenger · E or Exit to get out when stopped' : observing ? 'Your vehicle is controlled in another tab' : driving ? (isTouch() ? 'Stick: drive & steer · hold Brake / Handbrake · drag the world: look around · pinch: zoom' : 'W/S throttle, brake & reverse · A/D steer · Shift brake · Space handbrake · mouse: look · scroll: zoom · E exit when stopped')
    : wet ? (isTouch() ? 'Stick forward · look down to dive, up to rise · release to hover' : 'Swim forward · look down to dive, up to rise · Shift fast · F float / surface')
    : isTouch() ? 'Stick: walk / jog / run · hold Sprint · drag to look · Use to interact · keep zooming in: first person' : 'Mouse look · '+movementLabel()+' run · '+label('pace')+' walk / jog / run · '+label('sprint')+' sprint · '+label('use')+' interact · '+label('jump')+' jump · '+['wave','dance','clap'].map(a=>label(a)).join('/')+' emotes · scroll in: first person · Esc frees the cursor, again leaves';
  E.hud.querySelector('.keys').textContent = text + (cabin ? (isTouch() ? ' · View or pinch: cockpit / chase' : ' · C / B or zoom: cockpit / chase') : '');
}
function updateDriving(dt, t) {
  const d = app.driving.driving || app.driving.observedDriver; if (!d) { P.vx = P.vz = 0; return; }
  if (!driveCam) P.onVehicleEnter();
  cam.driveZoom = driveZoom;
  const cabin = cam.cockpit && cockpitAsset();
  const tRoof = cabin?.kind === 'z32' || cabin?.gt;
  P.x = d.x; P.y = d.y; P.z = d.z; P.ctx = -1; P.yaw = P.tyaw = d.yaw + Math.PI / 2; P.speed = Math.abs(d.v);
  // what the driver did to the camera since the last frame: turned or tilted it (the mouse, a finger), zoomed it (the wheel, a pinch)
  const now = performance.now();
  if (DV.set) {
    const dy = cam.goalYaw - DV.set.yaw, dp = cam.goalPitch - DV.set.pitch, dz = DV.set.dist > 0 ? cam.goalDist / DV.set.dist : 1;
    if (Math.abs(dy) > 1e-5) { DV.yaw = cam.cockpit ? DV.yaw + dy : angDiff(0, DV.yaw + dy); DV.lookAt = now; }
    if (Math.abs(dp) > 1e-5) {
      if (cam.cockpit) DV.cabinTilt = clamp(DV.cabinTilt + dp, tRoof ? -1.34 : -.2, .7);
      else { DV.pitch = clamp(DV.set.pitch + dp, CHASE_VIEW.pitchMin, CHASE_VIEW.pitchMax); DV.dirty = true; }
      DV.lookAt = now;
    }
    if (Math.abs(dz - 1) > 1e-4) { DV.zoom = clamp(DV.zoom * dz, CHASE_VIEW.zoomMin, CHASE_VIEW.zoomMax); DV.dirty = true; }
  }
  // turned round while the car is moving: back behind it a moment after the driver stops looking
  if (DV.yaw && Math.abs(d.v) > 2.5 && now - DV.lookAt > DRIVE_LOOK_HOLD) { DV.yaw *= Math.exp(-dt * DRIVE_LOOK_RETURN); if (Math.abs(DV.yaw) < 0.003) DV.yaw = 0; }
  saveDriveView();
  // Show the boarding side first; ease back to the saved chase view. No
  // persistent camera change; any deliberate look input takes over immediately.
  const r=app.carOccupants?.tracks.get('me');
  const remaining=r&&!r.exit&&r.car===d.id?r.route.duration+r.start-now/1000:0;
  const board=remaining>0&&DV.lookAt<0&&!cam.cockpit?Math.min(1,remaining/.62):0;
  const view=board?{...DV,yaw:-r.seats[r.n].side*board*1.12,zoom:(DV.zoom||1)*(1-.34*board)}:DV;
  const rig = vehicleRig(app.driving.rigs,d), chase = vehicleChaseCamera(d, rig?.halfLength || 2.3, S.world, view);
  cam.minDist = 1.5; cam.minPitch = tRoof ? -1.09 : CHASE_VIEW.pitchMin; cam.maxPitch = CHASE_VIEW.pitchMax;
  cam.goalDist = chase.dist; cam.goalPitch = cam.cockpit ? .25 + DV.cabinTilt : chase.pitch;
  cam.goalYaw = cam.yaw + angDiff(cam.yaw, chase.yaw);
  DV.set = { yaw: cam.goalYaw, pitch: cam.goalPitch, dist: cam.goalDist };
  cam.follow = () => chase.focus;
  if(cabin){
    app.traffic.carMatrix(d,eyeMatrix);eyePos.fromArray(cabin.eye);
    eyeLook.fromArray(cabin.aim).sub(eyePos);
    // Passengers keep their own view and get no driving authority.
    const occupant = app.carOccupants?.tracks.get('me');
    let offset = 0, reverse = false;
    if (app.driving.passenger) {
      // A low-floor bus has shared doors, not one boarding track per
      // seat. Its passenger view follows the server-assigned place.
      let seat = occupant?.car === d.id ? occupant.seats[occupant.n] : null;
      if (cabin.kind === 'bus' || cabin.taxi) {
        const pid = app.net.playerYou?.pid;
        const place = app.net.vseats?.get(d.id)?.find(s => s.kind === 'player' && s.id === pid);
        seat = place && app.traffic.assets[carModelIndex(d)].seats[place.seat];
      }
      if (seat) {
        eyePos.set(seat.x, Math.min(seat.lining - .09, seat.top + .72), seat.back + .125);
        if (seat.reverse) { eyePos.z*=-1; reverse=true; }
        if (seat.row && seat.x !== 0) offset = seat.side * .33;
      }
    }
    // The cabin faces +Z: screen right is -X, and looking right decreases camera yaw.
    // Limit the stored turn too, so a long drag can't wrap or leave a dead zone on return.
    // Allow a glance over the shoulder at the luggage shelf and up through
    // the T-bar. The usual forward and downward view stays at the same pitch.
    const turnLimit = tRoof ? 2.68 : 1.45;
    DV.yaw = clamp(DV.yaw, offset - turnLimit, offset + turnLimit);
    const yaw = DV.yaw - offset + (reverse ? Math.PI : 0), len = eyeLook.z;
    const tilt = tRoof && DV.cabinTilt < -.2 ? -.2 + Math.tan(DV.cabinTilt + .2) : DV.cabinTilt;
    eyeLook.set(Math.sin(yaw)*len,eyeLook.y-tilt*len,Math.cos(yaw)*len).add(eyePos);
    eyePos.applyMatrix4(eyeMatrix);eyeLook.applyMatrix4(eyeMatrix);
    cam.cabinView={eye:eyePos,look:eyeLook};
  }else cam.cabinView=null;
  updateCockpitDisplay(app.stage.scene,cabin&&!cabin.taxi?eyeMatrix:null,d,now,cabin,app.traffic?.g,app.vehicleSound);
  if (S.focus.b >= 0) setFocus(-1);
  GU.uFade.value.set(P.x, P.y + 1.0, P.z, 3.4);
  if (t - promptT > .12) { promptT = t; findTarget(); refreshVehicleHud(); }
}
async function vehicleInteract(target) {
  if (!app.driving || busy) return;
  busy = true;
  try {
    if (target.k !== 'vehicle') await app.driving.exit();
    else if (app.driving.builds?.get(target.car.id)?.forSale) {
      if (!app.garage?.available) return app.toast('Sign in with shopping access to browse lot cars.', 'warn');
      await app.garage.open('dealer', target.car.id);
    } else await app.driving.enter(target.car);
  }
  catch (e) { app.toast(e.message || 'Vehicle action was not confirmed', 'bad', 4500); }
  finally { busy = false; promptT = 0; }
}
async function leaveDriving() {
  if (busy) return;
  busy = true;
  try { await app.driving.exit(); app.setMode('explore'); }
  catch (e) { app.toast(e.message || 'Stop and exit the vehicle first', 'bad', 4000); }
  finally { busy = false; }
}
function update(dt, t) {
  P.extra.shadowY = undefined;   // other modes (swimming, vehicles, seats) place their own bodies
  if (!auth.account && (app.flight?.active || app.boating?.active || app.driving?.id)) {
    app.focus?.step(dt, { pace: 'idle', sprint: false, riding: true });
  }
  if (app.flight?.active) { app.flight.frame(P, dt, t); return; }   // flying an aircraft (player/flight.js)
  if (app.boating?.active) { app.boating.frame(P, dt, t); return; }   // out in a boat (player/boating.js)
  if (app.driving?.id || app.driving?.observedDriver) { updateDriving(dt, t); return; }
  if (P.state === 'drive' && !app.flight?.active && !app.boating?.active) P.onVehicleExit();
  // Still tick vitals while input is suspended. Nothing from a held
  // gesture should carry a player out of the safe spawn point.
  const knocked = down();
  const controller = pad.read(navigator, !P.swim && bindings.swapSticks);
  const padAction = padInput(controller,P.swim);
  if (P.swim && P.edge) {
    padAction.jump = padInput(controller).jump;
    if (padAction.jump) padAction.use = padAction.bag = false;
  }
  if (knocked && P.pull) cancelPull();
  if (knocked) {
    padHeld = controller.active;
    if (P.elev) closeElevator();
    if (joy.on || keys.size || sprintFinger !== null) P.releaseDriveInput();
    P.vx = P.vz = P.speed = 0; P.pace = 'idle';
    if (P.target) { P.target = null; E.prompt._h = null; E.prompt.classList.add('hidden'); }
    app.focus.step(dt, { pace: 'idle', sprint: false });
    return;
  }
  const modal = document.querySelector('.modal-back:not(.floating,.hidden), .auth-back:not(.hidden)');
  const market = document.getElementById('fishmarket');
  const panel = modal || (market && !market.classList.contains('hidden') ? market : null)
    || (E.elev.classList.contains('hidden') ? null : E.elev) || app.focus?.menu;
  if (panel && cam.locked) cam.unlockMouse();
  const typing = !document.activeElement?.matches('input[type="radio"].foot-pad-focus') && cam.typing({ target: document.activeElement });
  const blocked = app.custOpen || app.mapOpen || busy || app.carOccupants?.movingThroughDoor?.() ||
    app.arcade?.playing || app.machinePlay?.active || typing;
  let free = !blocked && !panel;
  if (!controller.active) padHeld = false;
  const usePad = controller.active && !padHeld && !document.hidden && document.hasFocus() && !blocked;
  if (usePad) {
    if (P.inputMode !== 'pad') {
      P.inputMode = 'pad';
      app.toast((bindings.swapSticks ? 'Right stick move · left stick look' : 'Left stick move · right stick look')+
        ' · hold '+label('sprint','pad')+' sprint · '+label('jump','pad')+' jump · '+label('use','pad')+' use · '+label('bag','pad')+' inventory', '', 3400);
    }
    // Menu / Start is reserved on standard controllers; B closes without leaving Play.
    if ((!panel || panel === app.focus?.menu) &&
        ((controller.pressed & BUTTON.menu) || (panel && (controller.pressed & BUTTON.back)))) {
      app.focus?.toggleMenu(); free = false;
    } else if (panel) {
      const choices = modal ? modal.querySelector('.inv-host')?.closest('.ecdlg') : panel;
      if (!modal || document.querySelectorAll('.modal-back:not(.floating,.hidden)').length === 1)
        navigatePad(choices, controller.pressed);
    } else {
      if (cam.enabled && !cam.pinOn) {
        cam.goalYaw -= controller.lookX * dt * 2.9;
        cam.goalPitch = clamp(cam.goalPitch + controller.lookY * dt * 1.96, cam.minPitch, cam.maxPitch);
      }
      if (padAction.bag) { cam.unlockMouse(); app.inventory?.open(); free = false; }
      else if (padAction.use) { interact(); free = false; }
      else if (padAction.jump) jump();
    }
  } else if (P.inputMode === 'pad' && !controller.active && (joy.on || keys.size)) P.inputMode = joy.on ? 'touch' : 'keys';
  if (P.pull && pullStep(dt,t)) return;
  let ix = 0, iz = 0, analog = false;
  let pace = 'idle';
  if (free) {
    if (holding(keys, 'right', P.swim)) ix += 1;
    if (holding(keys, 'left', P.swim)) ix -= 1;
    if (holding(keys, 'back', P.swim)) iz += 1;
    if (holding(keys, 'forward', P.swim)) iz -= 1;
    if (!ix && !iz && (joy.on || usePad)) {
      const axis = joy.on ? stick(joy.x, joy.y, P.swim ? .13 : .09) : controller;
      ix = axis.x; iz = axis.y; analog = true;
    }
  }
  const mag = Math.min(1, Math.hypot(ix, iz));
  const wetStart=P.swim?{x:P.x,y:P.y,z:P.z}:null;
  const sprintInput = free && (holding(keys,'sprint',P.swim) || sprintFinger !== null || (usePad && padAction.sprint));
  const running = sprintInput || (analog && mag > .93);
  if (mag > 0.08) { if (P.state === 'use') standUp(); P.emote = null; }
  let vx = 0, vz = 0, vy = 0;
  if (P.swim && P.wet && !P.tween && P.state !== 'use') {
    const up = free && keys.has('Space'), down = free && keys.has('KeyC');
    // Only intentional forward swim input counts. A current, line pull,
    // sideways scull or camera orbit alone can't take us under.
    if (diveRequested && free && !up) startDive(P,t);
    else steerDive(P,free && !up && !down && !cam.pinOn ? -iz : 0,
      Math.min(cam.pitch,cam.goalPitch),cam.fp,dt,t);
    diveRequested = false;
    if (mag > .08 || down || up) P.floating = false;
    const input = swimInput(ix,iz,cam.yaw,cam.pitch,Number(up)-Number(down),P.diving,running,analog);
    const fins=P.kit?.boost||1;
    vx = input.x*fins; vz = input.z*fins; vy = input.y*fins;
    const grapple=app.diveHunt.player.grapple,drag=app.diveHunt.player.drag;
    if(grapple && !P.surfacing){
      const resist=grapple.mode==='wrap'?.12:.34;
      vx=vx*resist+(drag?.x||0);vz=vz*resist+(drag?.z||0);vy=vy*resist+(drag?.y||0);
    }
    const towing=app.diveHunt.line.pull;
    if(towing && !P.surfacing){vx+=towing.x;vz+=towing.z;vy+=towing.y;}
    if(app.diveHunt.engaged)P.tyaw=cam.yaw+Math.PI;
    else if (mag > .08) {
      P.tyaw=Math.atan2(vx,vz);
      // Side kicks strafe the diver instead of turning the whole body
      // ninety degrees on every small adjustment of the thumb stick.
      if(Math.abs(ix)>.08 && iz<=.01){
        const side=Math.abs(ix)/Math.hypot(ix,iz);
        P.tyaw+=angDiff(P.tyaw,cam.yaw+Math.PI)*side**3;
      }
    }
  } else if (mag > 0.08 && P.state !== 'use' && !P.tween) {
    const n = Math.hypot(ix, iz), ux = ix / n, uz = iz / n, c = Math.cos(cam.yaw), s = Math.sin(cam.yaw);
    const intent = footIntent(mag, analog, keyPace, sprintInput, app.focus?.allowSprint() ?? false, P.wade);
    pace = intent.pace;
    const dx = ux * c + uz * s, dz = -ux * s + uz * c, sp = intent.speed;
    vx = dx * sp; vz = dz * sp; P.tyaw = Math.atan2(dx, dz);
  }
  if (cam.fp && P.state !== 'use' && !P.tween) P.tyaw = cam.goalYaw + Math.PI;   // first person: facing the way it looks
  const k = 1 - Math.exp(-dt * (P.swim ? 6.8 : 12));
  P.vx += (vx - P.vx) * k; P.vz += (vz - P.vz) * k;
  if (P.pace === 'sprint' && pace !== 'sprint') {
    // Do not send a final sprint-speed segment with a normal-run budget.
    const scale = RUN_SPEED / Math.max(RUN_SPEED, Math.hypot(P.vx, P.vz));
    P.vx *= scale; P.vz *= scale;
  }
  let moved = 0;
  if (P.tween) {
    const tw = P.tween, u = Math.min(1, (t - tw.t0) / tw.dur), e = u * u * (3 - 2 * u);
    P.x = tw.x0 + (tw.x1 - tw.x0) * e; P.z = tw.z0 + (tw.z1 - tw.z0) * e; P.y = tw.y0 + (tw.y1 - tw.y0) * e;
    if (u >= 1) P.tween = null;
  } else if (P.state !== 'use') {
    const flow = (P.swim || P.wade || P.wet?.kind === 'sea') && !P.air && P.ctx === -1 && P.wet ?
      drift(app.terrain, P.x, P.z, P.wet, t, P.swim, P.diving) : null;
    const route = P.surfacing && escapeCourse(vaultAt(P.x,P.z),P.y);
    if (route) {
      P.vx = route.x; P.vz = route.z;
      P.tyaw = Math.atan2(route.x,route.z);
      moved = moveBy(route.x*dt, route.z*dt);
    } else moved = moveBy((P.vx + (flow?.x || 0)) * dt, (P.vz + (flow?.z || 0)) * dt, mag > .08);
    // Strokes are relative to the water. A drifting body still treads;
    // a hard upstream stroke doesn't stop just because it barely advances.
    if (P.swim) moved = Math.hypot(P.vx, P.vz) * dt;
  }
  if (P.state !== 'use' && !P.tween) softPush(dt);
  P.dist += moved;
  P.speed += ((dt > 0 ? moved / dt : 0) - P.speed) * (1 - Math.exp(-dt * 10));
  if(P.swim && P.state!=='use'){
    if(!app.diveHunt.facePull(dt))helm(P,P.tyaw,dt,cam.fp);
  }
  else if (P.state !== 'use') P.yaw += angDiff(P.yaw, P.tyaw) * (1 - Math.exp(-dt * 13));
  transitions();
  if (P.state !== 'use' && !P.tween && !swimStep(dt, t, vy, wetStart)) {
    // Reuse gravity's surface, not the rising body or the jump clip's hip offset.
    const surface = fall(dt, t);
    P.extra.shadowY = P.air ? surface : P.y;
  }
  P.pace = !P.swim && moved > .001 ? pace : 'idle';
  app.focus?.step(dt, { pace: P.pace, sprint: P.pace === 'sprint' });
  if (!cam.fp && !P.diving) deckCamera();
  app.diveHunt.suit(dt,t);
  pose(t, moved);
  publishPose(dt,t);
}
function publishPose(dt,t) {
  // first person: the own body is hidden from its own camera once the camera is nearly in the eyes (others still see it)
  // (at an arcade cabinet the camera is at its screen, inside the player's head: the body is hidden from it too; and at a
  // game machine played for real, where the camera is in the player's eyes: play/machine-play.js)
  const showBody = (app.diveHunt.player.pose.tow?.lock || cam.sight ? cam.nextFP(dt) : cam.fpK) < .6;
  const seen = showBody && !((app.arcade?.playing || app.machinePlay?.active) && P.state === 'use'), xi = agents.extra.indexOf(P.extra);
  if (seen && xi < 0) agents.extra.push(P.extra); else if (!seen && xi >= 0) agents.extra.splice(xi, 1);
  // The street occlusion cone would punch a hole through our own paving,
  // elevator and seating. The roof camera already avoids the lift housing.
  if (S.focus.b < 0) GU.uFade.value.set(P.x, P.y + 1.0, P.z, onRoof(P.ctx) ? 0 : 3.4);
  if (!P.pull && t - promptT > 0.12) { promptT = t; findTarget(); }
  sendState(t);
}
function transitions() {
  if (P.ctx < 0) {
    for (const o of hash.query(P.x, P.z)) {
      if (o.k !== 0 || o.B.gone || o.B.type === 'park') continue;
      const B = o.B, fp = o.fp;
      if (P.x < fp.x0 || P.x > fp.x1 || P.z < fp.z0 || P.z > fp.z1 || !inFootprint(B, P.x, P.z)) continue;
      if (toLocal(B, P.x, P.z, _l).z < B.d / 2 - WALL_T - 0.3) {
        P.ctx = ctxOf(B.idx, 0);
        setFocus(B.idx, 0);
        app.toast(`${app.TYPE_ICON?.[B.type] || '🏢'} ${B.name}`, '', 1500);
      }
      return;
    }
  } else if ((P.ctx & 63) === 0) {
    const B = bld(P.ctx >> 6);
    if (!B) { P.ctx = -1; return; }
    if (toLocal(B, P.x, P.z, _l).z > B.d / 2 + 0.1) { P.ctx = -1; if (S.focus.b === B.idx) setFocus(-1); }
  }
}
function pose(t, moved = 0) {
  let clip, ph, prop = 0;
  const X = P.extra, tl = t - P.landT;
  if (P.state === 'use') { clip = P.useClip; ph = t / Math.max(0.3, CLIP_DUR[clip]); prop = P.useProp; }
  else if (P.swim) {   // Surface and submerged motion share a continuous stroke phase.
    P.emote = null;
    clip = CLIP[app.diveHunt.player.pose.rack?.swing>.5 && P.diving && !P.surfacing?'swim_kick':stroke(P)]; ph = P.swimPhase;
  }
  else if (P.air) {
    // Keep the wire's jump ID. Choose one push-off leg even if the
    // player changes pace in midair or starts moving after takeoff.
    if (P.clip !== CLIP.jump || P.leapT !== P.jumpT) {
      P.leapT = P.jumpT; P.leap = null;
    }
    if (!P.leap && (P.pace !== 'idle' || (onFoot(P.clip) && P.speed > .5))) P.leap = leadFoot(X);
    clip = CLIP.jump;
    ph = P.leap ? leapPhase(t - P.jumpT, P.vy, P.clearance) : airPhase(t - P.jumpT);
  }
  else if (P.clip === CLIP.jump && !P.leap && P.pace === 'idle' && P.landT > P.jumpT && tl < LAND_T) {
    clip = CLIP.jump; ph = landPhase(tl / LAND_T);
  }
  else if (P.emote && t - P.emote.t0 < P.emote.dur) { clip = P.emote.clip; ph = (t - P.emote.t0) / Math.max(0.3, CLIP_DUR[clip]); }
  else {
    P.emote = null;
    // The velocity and camera still coast. Don't wait for a second
    // low-pass filter on speed before the feet can start to settle.
    clip = P.pace === 'idle' ? CLIP.idle : P.wade && P.pace === 'jog' ? CLIP.walk : CLIP[P.pace];
    ph = onFoot(clip) ? stepPhase(X, clip, moved) : t / CLIP_DUR[clip];
  }
  // (its meal at its seat — ./meals.js: the plate in front of it, the dish eaten its way; a drink on the table beside it)
  const sv = P.state === 'use' && MEAL_SEATS.has(P.useClip) ? servedNow(app.remote?.me?.pid) : null;
  let food = 0, side = 0, item = 0;
  const raw = clip;
  if (sv) {
    food = sv.item; side = sv.side;
    const e = sv.sip ? clip : eatClip(clip, sv.item);
    if (e !== clip) { clip = e; item = sv.item; ph = t / Math.max(0.3, CLIP_DUR[clip]); }
  }
  if (!prop && !sv && app.remote?.me && app.remote.says?.size) {
    const line = bubbleClip(clip, app.remote.says.get(app.remote.me.pid), t);
    if (line !== clip) { clip = line; ph = t / CLIP_DUR[clip]; }
  }
  ph -= Math.floor(ph);
  blendMotion(X, P.air && clip === CLIP.jump && P.leap ? P.leap : clip, ph, t, moved);
  P.clip = clip; P.ph = ph; P.pclip = X.pclip; P.pph = X.pph; P.fadeT = X.fadeT;
  const entering=P.air && P.wet && P.wet.level-P.wet.bed>SWIM_DEPTH;
  X.diveKit=(P.swim || entering)?app.dives?.id:undefined;
  const divePose=app.diveHunt.player.pose;
  X.swimTilt = P.diving && (divePose.rack || divePose.melee) ? divePose : P.swim ? P.fins??P.swimTilt : undefined;
  X.x = P.x; X.y = P.y - poseLift(X) - (P.swim?plungeDrop:0); X.z = P.z; X.yaw = P.yaw; X.prop = prop;
  X.flags = P.ctx >= 0 && !onRoof(P.ctx) ? 4 : 0;
  X.food = food; X.food2 = side; X.raw = raw; X.item = item;
}

// ------------------------------------------------------------------ interaction
const usePrompt = () => '<kbd>' + (P.swim ? 'E' : P.inputMode === 'touch' ? 'Use' : label('use',P.inputMode)) + '</kbd> ';
function findTarget() {
  if (!P.active) return;
  if (app.carOccupants?.movingThroughDoor?.()) {
    P.target = null; E.prompt._h = null; E.prompt.classList.add('hidden'); return;
  }
  const drive = app.driving;
  if (drive?.observedDriver) { P.target = null; E.prompt._h = null; E.prompt.innerHTML = 'Your vehicle is controlled in another tab'; E.prompt.classList.remove('hidden'); return; }
  if (drive?.id || drive?.pending) {
    E.prompt._h = null;
    P.target = { k: 'vehicleExit' };
    const speed = Math.abs(drive.driving?.v || 0), text = drive.pending ? 'Confirming vehicle action…' : speed > 1 ? 'Stop to exit vehicle' : 'Exit vehicle';
    E.prompt.innerHTML = (P.inputMode === 'touch' ? '<kbd>Exit</kbd> ' : '<kbd>E</kbd> ') + text; E.prompt.classList.remove('hidden'); return;
  }
  const car = P.state === 'walk' ? drive?.nearby(P) : null;
  if (car) {
    E.prompt._h = null;
    P.target = { k: 'vehicle', car };
    const build = drive.builds?.get(car.id);
    const sale = build?.forSale && carSpec(build.model);
    const model = app.traffic?.assets[carModelIndex(car)]?.cockpit?.name || drive.rigs[car.k]?.kind || 'vehicle';
    E.prompt.innerHTML = usePrompt() + (sale
      ? 'View ' + esc(sale.name) + ' · ' + sale.price / 100 + ' VC'
      : (serviceOf(car) || car.driver ? 'Ride in ' : 'Drive ') + esc(model));
    E.prompt.classList.remove('hidden');
    return;
  }
  let best = null, bd = 1e9;
  if (P.state === 'use') { best = { k: 'stand' }; }
  else if (!P.tween) {
    const f = P.ctx & 63, list = onRoof(P.ctx) ? roofEntries(bld(P.ctx >> 6)) : P.ctx >= 0 ? inter.foc.entries : [...inter.park.entries, ...decorNear(P.x, P.z)];
    // the places people work at across a counter, a bar or up on a stage (a 'staff' slot: a bartender, the DJ, a barista,
    // a receptionist): someone there is talked to from the other side, and first when the player faces them
    const posts = [];
    for (const e of list) {
      if (Math.abs(e.x - P.x) > 6 || Math.abs(e.z - P.z) > 6) continue;
      if (P.ctx >= 0 && (e.b !== (P.ctx >> 6) || e.f !== f)) continue;
      const def = CATALOG[e.t]; if (!def?.slots) continue;
      const c = Math.cos(e.yaw), s = Math.sin(e.yaw);
      for (const sl of e.slots || def.slots) if (sl.use === 'staff') posts.push(e.x + sl.x * c + sl.z * s, e.z - sl.x * s + sl.z * c);
    }
    const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
    let faced = 0;   // how straight ahead the person at a post being looked at is (a seat must be straighter ahead to win)
    for (let n = 0; n < agents.nDrawn; n++) {
      const i = agents.drawn[n];
      if (Math.abs(agents.ry[i] - P.y) > 1.2) continue;
      const dx = agents.rx[i] - P.x, dz = agents.rz[i] - P.z, raw = Math.hypot(dx, dz);
      let d = raw + 0.25, reach = 2.2;
      for (let k = 0; k < posts.length; k += 2) if (Math.hypot(agents.rx[i] - posts[k], agents.rz[i] - posts[k + 1]) < 0.7) { reach = 3.6; break; }
      if (d >= reach) continue;
      const look = raw > 0.01 ? (dx * fx + dz * fz) / raw : 0;
      if (reach > 2.2 && look > 0.8 && look > faced) { faced = look; bd = 0.01; best = { k: 'talk', i }; continue; }   // looked at: first
      if (d < bd) { bd = d; best = { k: 'talk', i }; }
    }
    for (const r of app.remote?.byPid.values() || []) {   // other players: E opens the chat box to talk to them
      if (r.you || r.gone || r.ctx !== P.ctx || Math.abs(r.extra.y - P.y) > 1.2) continue;
      const d = Math.hypot(r.extra.x - P.x, r.extra.z - P.z) + 0.25;
      if (d < 2.6 && d < bd) { bd = d; best = { k: 'player', pid: r.pid, name: r.name }; }
    }
    for (const e of list) {
      if (Math.abs(e.x - P.x) > 4 || Math.abs(e.z - P.z) > 4) continue;
      if (P.ctx >= 0 && (e.b !== (P.ctx >> 6) || e.f !== f)) continue;
      // The outfitter's E action opens this display instead of the generic browse animation.
      if (e.outfit) continue;
      const def = CATALOG[e.t]; if (!def || !def.slots || !def.slots.length) continue;
      const c = Math.cos(e.yaw), s = Math.sin(e.yaw);
      for (const sl of e.slots || def.slots) {
        const sx = e.x + sl.x * c + sl.z * s, sz = e.z - sl.x * s + sl.z * c;
        const al = sl.ax ?? sl.x, bl = sl.az ?? sl.z, ax = e.x + al * c + bl * s, az = e.z - al * s + bl * c;
        let d = Math.min(Math.hypot(sx - P.x, sz - P.z), Math.hypot(ax - P.x, az - P.z));
        if (faced) {   // (a bar stool in front of the bartender: the one looked at more directly)
          const r = Math.hypot(sx - P.x, sz - P.z);
          if (d >= 1.15 || r < 0.01 || ((sx - P.x) * fx + (sz - P.z) * fz) / r <= faced) continue;
          d = 0;
        }
        if (d >= 1.15 || d >= bd) continue;
        let taken = false;
        for (let n = 0; n < agents.nDrawn && !taken; n++) { const i = agents.drawn[n]; taken = Math.abs(agents.ry[i] - P.y) < 1.2 && Math.hypot(agents.rx[i] - sx, agents.rz[i] - sz) < 0.4; }
        if (onRoof(P.ctx)) for (const r of app.remote?.byPid.values() || []) {
          if (!r.you && !r.gone && r.ctx === P.ctx && Math.hypot(r.extra.x - sx, r.extra.z - sz) < .42) taken = true;
        }
        if (taken) continue;
        bd = d; best = { k: 'slot', e, sl, sx, sz, ax, az };
      }
    }
    if (P.ctx >= 0) {
      const B = bld(P.ctx >> 6);
      if (B && (B.floors > 1 || canRideRoof(B))) liftStops(B, f).forEach((st, k) => {
        const w = toWorld(B, st.x, st.z), d = Math.hypot(w.x - P.x, w.z - P.z);
        if (d < 1.5 && (d < bd || d < .78)) { bd = d < .78 ? 0 : d; best = { k: 'elev', b: B.idx, stop: k }; }
      });
    }
  }
  // other things in reach (render/signs.js: a sign walked up to, or a big one looked at; promotional aircraft): each
  // provider offers { d, html, act } and the nearest wins
  if (!P.tween && P.state === 'walk') for (const fn of app.playerTargets || []) {
    let o = null;
    try { o = fn(P); } catch { o = null; }
    if (o && o.d < bd) { bd = o.d; best = { k: 'ext', html: o.html, act: o.act }; }
  }
  P.target = best;
  let html = '';
  if (best) {
    const K = usePrompt();
    if (best.k === 'ext') html = K + best.html;
    else if (best.k === 'stand') html = K + 'Stand up' + (orderPlace() ? ' · <kbd>O</kbd> 🧾 Order' : '');
    else if (best.k === 'talk') { const p = S.people[best.i]; html = K + `Talk to ${esc(p ? p.n : 'them')}${p && p.v ? ` <span data-avatar>${esc(p.e || '')}</span>` : ''}`; }
    else if (best.k === 'player') html = K + `Talk to ${esc(best.name || 'them')}`;
    else if (best.k === 'elev') html = K + 'Take the elevator';
    else {
      const def = CATALOG[best.e.t], an = CLIP[best.sl.anim];
      const verb = app.arcade?.playable(best.e.t) ? '🕹️ Play' : an === CLIP.lie ? 'Lie down' : SEATED_CLIPS.has(an) ? 'Sit down' : (USES[best.sl.use]?.label || 'Use it');
      html = K + `${esc(verb)} <span class="dim">· ${esc(best.e.name || def.name)}</span>`;
    }
  }
  if (E.prompt._h !== html) { E.prompt._h = html; E.prompt.innerHTML = html; E.prompt.classList.toggle('hidden', !html); }
  E.order?.classList.toggle('hidden', !orderPlace());
}
/** Where the player may order now — sitting at a table (or a bar stool) in a place that serves food: { b, f }, or null. */
function orderPlace() {
  if (!P.active || P.state !== 'use' || P.ctx < 0 || !MEAL_SEATS.has(P.useClip) || !app.econ) return null;
  const B = bld(P.ctx >> 6), f = P.ctx & 63, L = B && S.world?.levels?.[B.lv?.[f]];
  return L && FOOD_PLACES.has(L.venue) ? { b: B.idx, f } : null;
}
/** 🧾 Order: the place's menu (ui/economy.js) — what is bought there is served in front of the player (./meals.js). */
async function order() {
  const at = orderPlace();
  if (!at) return;
  cam.unlockMouse();   // (the menu is clicked: the mouse is the person's again)
  let j = null;
  try { j = await getJSON(`/api/economy/place?b=${at.b}&f=${at.f}`); } catch (e) { app.toast(e.message || 'The menu could not be opened', 'bad'); return; }
  const biz = j?.business;
  if (!biz?.menu?.length) { app.toast('Nothing to order here', '', 2400); return; }
  app.econ.openMenu(biz);
}
function interact() {
  if (P.pull) return;
  if (!P.active || down() || busy || app.custOpen || app.carOccupants?.movingThroughDoor?.()) return;
  if (!E.elev.classList.contains('hidden')) return;
  const t = P.target;
  if (!t) return;
  if (t.k === 'vehicle' || t.k === 'vehicleExit') { vehicleInteract(t); return; }
  if (P.air) return;   // land first
  if (t.k === 'ext') { t.act(); promptT = 0; return; }
  if (t.k === 'stand') standUp();
  else if (t.k === 'talk') talk(t.i);
  else if (t.k === 'player') { const r = app.remote?.byPid.get(t.pid); if (r) P.yaw = P.tyaw = Math.atan2(r.extra.x - P.x, r.extra.z - P.z); P.emote = { clip: CLIP.talk, t0: nowS(), dur: 2 }; app.openChat?.(); }
  else if (t.k === 'slot') {
    useSlot(t);
    // an arcade cabinet or game machine: step up to it, then its game (play/arcade.js); leaving it steps back
    if (app.arcade?.playable(t.e.t)) setTimeout(() => { if (P.active && P.state === 'use') app.arcade.playAt(t.e, { onLeave: standUp }); }, 380);
  }
  else if (t.k === 'elev') openElevator(t.b, t.stop);
  promptT = 0;
}
/**
 * The world's outdoor decorations with seats near (x, z) (2026-10-14, the product owner: a dock's benches "aren't
 * functional" — benches, picnic tables placed on the land, a dock's own: shared/dock-layout.js dockDecor): entries like a
 * park's { t, x, z, yaw, y }, from an index by 16 m cell kept while the decorations stay the same.
 */
const DECO_CELL = 16;
let decoIdx = null, decoRef = null;
function decorNear(x, z) {
  const list = S.world?.decorations;
  if (!list?.length) return [];
  if (decoRef !== list) {
    decoRef = list; decoIdx = new Map();
    for (const d of list) {
      if (!CATALOG[d.t]?.slots?.length) continue;
      const k = `${Math.floor(d.x / DECO_CELL)},${Math.floor(d.z / DECO_CELL)}`;
      (decoIdx.get(k) || decoIdx.set(k, []).get(k)).push({ t: d.t, x: d.x, z: d.z, yaw: d.r || 0, y: null, deco: d.id });
    }
  }
  const out = [], i0 = Math.floor(x / DECO_CELL), k0 = Math.floor(z / DECO_CELL);
  for (let i = i0 - 1; i <= i0 + 1; i++) for (let k = k0 - 1; k <= k0 + 1; k++) for (const e of decoIdx.get(`${i},${k}`) || []) {
    if (Math.abs(e.x - x) > 4 || Math.abs(e.z - z) > 4) continue;
    if (e.y === null) e.y = app.terrain?.pointHeight ? app.terrain.pointHeight(e.x, e.z) : GROUND_Y;   // (on the land: its height there)
    out.push(e);
  }
  return out;
}
/** Sits the player down at seat k of piece e (an entry of the floor: { t, x, z, yaw, y }) from its way in — a seat it was
 *  shown to (a Debate Hall's reception: render/debate-room.js); the server has already put it there. */
function sitAt(e, k) {
  const sl = CATALOG[e.t]?.slots?.[k]; if (!sl || !P.active) return false;
  const c = Math.cos(e.yaw), s = Math.sin(e.yaw);
  const sx = e.x + sl.x * c + sl.z * s, sz = e.z - sl.x * s + sl.z * c;
  const al = sl.ax ?? sl.x, bl = sl.az ?? sl.z, ax = e.x + al * c + bl * s, az = e.z - al * s + bl * c;
  if (E.fade) { E.fade.classList.add('on'); setTimeout(() => E.fade.classList.remove('on'), 380); }
  P.x = ax; P.z = az; P.vx = P.vz = 0; P.tween = null; P.air = false; P.vy = 0; P.y = groundY(); P.state = 'walk'; P.slot = null;
  useSlot({ k: 'slot', e, sl, sx, sz, ax, az });
  NET.last = '';
  return true;
}
function useSlot(t) {
  const sl = t.sl, now = nowS();
  P.slot = { x: P.x, z: P.z, ax: t.ax, az: t.az, outY: P.ctx < 0 ? P.y : null, use: sl.use || '',
    furniture: t.e.id, type: t.e.t, slotIndex: (t.e.slots || CATALOG[t.e.t]?.slots || []).indexOf(sl) };   // (outY: where it stood up from, outdoors)
  P.state = 'use'; P.emote = null; P.vx = P.vz = 0;
  P.useClip = CLIP[sl.anim] ?? CLIP.idle;
  // Match the specialized resident gestures, also sent in the existing player stream.
  if (sl.anim === 'use' && sl.use === 'work') P.useClip = CLIP.stand_work;
  if (sl.anim === 'use' && sl.use === 'prep') P.useClip = CLIP.prep;
  P.useProp = PROP[sl.prop || 'none'] || 0;
  P.yaw = P.tyaw = t.e.yaw + sl.yaw;
  P.tween = { x0: P.x, z0: P.z, y0: P.y, x1: t.sx, z1: t.sz, y1: t.e.y + (sl.y || 0), t0: now, dur: 0.35 };
  findTarget();
}
function standUp() {
  if (P.state !== 'use') return;
  if (app.debate?.leaveSeat?.(P)) return;   // (a seat in a Debate Hall's house while it is on: back to its entrance hall — the server shows it there)
  const s = P.slot;
  P.state = 'walk'; P.slot = null;
  let x1 = P.x, z1 = P.z;
  if (s) { if (!blocked(s.ax, s.az)) { x1 = s.ax; z1 = s.az; } else { x1 = s.x; z1 = s.z; } }
  // (outdoors, beyond the city the land has its own height: a bench on a dock stands well above the city's ground)
  const y1 = P.ctx >= 0 ? groundY({ x: x1, z: z1, ctx: P.ctx }) : s?.outY ?? GROUND_Y;
  P.tween = { x0: P.x, z0: P.z, y0: P.y, x1, z1, y1, t0: nowS(), dur: 0.3 };
}
async function talk(i) {
  P.yaw = P.tyaw = Math.atan2(agents.rx[i] - P.x, agents.rz[i] - P.z);
  P.emote = { clip: CLIP.talk, t0: nowS(), dur: 3 };
  // an AI agent: its owner's chat window, or a talk through the bar (ui/talk-bar.js — it greets when it only greets)
  if (S.people[i]?.v && app.talk) { app.talk.to(i, { x: P.x, z: P.z }); return; }
  try {
    const r = await post('/api/talk', { i, x: P.x, z: P.z });
    if (r && r.text && S.says) S.says.set(i, { text: r.text, until: S.simT + 10 });
  } catch (err) { app.toast(err.message || String(err), 'bad'); }
}
function jump() {
  if (down() || app.driving?.id) return;   // driving, the button is the Handbrake: held (buildHud), not a tap
  if (P.state === 'use' || P.tween || P.air || !E.elev.classList.contains('hidden')) return;
  if (P.swim) return beginPull();
  P.air = true; P.vy = JUMP_V; P.jumpT = nowS(); P.emote = null;
}
function emote(n) {
  if (P.state === 'use' || P.tween) return;
  if (P.emote && P.emote.name === n) { P.emote = null; return; }
  P.emote = { name: n, clip: CLIP[n], t0: nowS(), dur: n === 'dance' ? 1e9 : n === 'wave' ? 2.6 : 2.2 };
}
function canRideRoof(B) { return !!(S.world.roofAccess && roofAccess(B)); }
function openElevator(b, stop) {
  const B = bld(b); if (!B) return;
  P.elev = { b, stop, ctx: P.ctx };
  const cur = P.ctx & 63;
  E.elevT.textContent = `🛗 ${B.name}`;
  E.elevGrid.innerHTML = Array.from({ length: B.floors }, (_, f) => `<button class="btn${f === cur ? ' on' : ''}" data-f="${f}" title="Floor ${f + 1}">${f + 1}</button>`).join('');
  // Keep the final stop outside the scroller so it is visible on a phone
  // even in a 48-storey tower, without covering any numbered button.
  E.elev.querySelector('.roof-stop')?.remove();
  if (canRideRoof(B)) {
    const btn = document.createElement('button');
    btn.className = 'btn roof-stop' + (cur === ROOF ? ' on' : '');
    btn.dataset.f = ROOF; btn.title = 'Roof above floor ' + B.floors;
    btn.textContent = cur === ROOF ? 'Roof · You are here' : '↑ Roof';
    btn.onclick = () => ride(ROOF);
    E.elev.appendChild(btn);
  }
  E.elev.classList.remove('hidden');
  E.elevGrid.scrollTop = 0;
}
function closeElevator() { if (E.elev) E.elev.classList.add('hidden'); P.elev = null; }
async function ride(f2) {
  const el = P.elev; closeElevator();
  if (!el || !P.active) return;
  const B = bld(el.b);
  if (!B || f2 === (P.ctx & 63) || !validFloor(B, f2) || (f2 === ROOF && !canRideRoof(B))) return;
  const floors = B.floors;
  busy = true; E.fade.classList.add('on');
  await sleep(280);
  const src = liftStops(B, el.ctx & 63)[el.stop], stops = liftStops(B, f2), st = stops[el.stop] || stops[0];
  const l = toLocal(B, P.x, P.z);
  if (!P.active || P.ctx !== el.ctx || B !== bld(el.b) || floors !== B.floors || !src || !st ||
      !validFloor(B, f2) || Math.hypot(l.x - src.x, l.z - src.z) > 2) {
    busy = false; E.fade.classList.remove('on'); return;
  }
  const w = toWorld(B, st.x, st.z);
  P.x = w.x; P.z = w.z; P.ctx = ctxOf(B.idx, f2); P.y = floorAt(B, f2); P.air = false; P.vy = 0;
  P.yaw = P.tyaw = bRot(B) + st.yaw + Math.PI; P.vx = P.vz = 0; P.state = 'walk'; P.slot = null; P.emote = null; P.tween = null;
  if (f2 === ROOF) {
    setFocus(-1);
    cam.yaw = cam.goalYaw = P.yaw + (cam.fp ? Math.PI : .62);
    if (!cam.fp) cam.pitch = cam.goalPitch = .52;
  } else setFocus(B.idx, f2);
  sendState(nowS(), true);
  P.target = null; promptT = 0;
  cam.target.set(P.x, P.y + 1.1, P.z); cam.goal.copy(cam.target);
  await sleep(170);
  E.fade.classList.remove('on'); busy = false;
  app.toast(f2 === ROOF ? 'Roof' : `Floor ${f2 + 1}${B.floors > 1 ? ` of ${B.floors}` : ''}`, '', 1300);
}

// ------------------------------------------------------------------ input + HUD
// Resolve on-foot shortcuts before other global hooks. Do not rewrite the event or send a second keydown.
function boundKey(e, code = e.code) {
  if (!P.active || app.focus?.menu || (P.swim && (!P.edge || actionAt(code) !== 'jump')) || P.state === 'drive' || app.driving?.id || app.boating?.active || app.flight?.active ||
      app.custOpen || app.arcade?.playing || app.machinePlay?.active || busy || down() || S.hold) return false;
  const name = actionAt(code);
  if (!name && !displaced(code)) return false;
  if (document.querySelector('.modal-back:not(.floating,.hidden), #fishmarket:not(.hidden)') || P.elev) return false;
  if (app.mapOpen) {
    if (name !== 'map') return false;
    if (!e.repeat) app.worldmap?.close();
    return true;
  }
  if (!name || e.repeat) return true;
  if (P.swim && name === 'jump') { jump(); return true; }
  if (name === 'map') app.worldmap?.open();
  else if (name === 'bag') {
    if (auth.account) { cam.unlockMouse(); app.inventory?.open(); }
  } else onKey(e, DEFAULTS.keys[name]);
  return true;
}
function onKey(e, c = e.code) {
  if (!P.active) return false;
  if (down()) {
    if (c === 'Escape') app.setMode('explore');
    return true;
  }
  const market = document.getElementById('fishmarket');
  if (market && !market.classList.contains('hidden')) {
    if (c === 'Escape' && !e.repeat) app.fishStore?.close();
    return c === 'Escape' || c === 'KeyE' || c === 'Space' || EAT_CODES.has(c);
  }
  if (document.querySelector('.modal-back:not(.floating,.hidden)')) return EAT_CODES.has(c) || c === 'Space';
  // Vehicles have already handled their controls; don't start foot actions on deck.
  if ((P.pull || app.boating?.active || app.flight?.active) && c !== 'Escape') return true;
  if (P.swim && app.diveHunt.key(e))return true;
  if (c === 'KeyJ' && app.garage?.available) { if (!e.repeat) app.garage.open(); return true; }
  if (c === 'KeyY' && !P.swim && app.taxi?.available) { if (!e.repeat) app.taxi.toggle(); return true; }
  if (c === 'Escape') {
    if (app.taxi?.dismiss()) return true;
    // the first Esc frees the captured mouse (the browser does that itself); only the next one leaves
    if (cam.locked || performance.now() - cam.lockEndedAt < 400) { cam.unlockMouse(); return true; }
    if (app.driving?.id) { if (!e.repeat) leaveDriving(); return true; }
    if (!E.elev.classList.contains('hidden')) closeElevator();
    else if (P.state === 'use') standUp();
    else app.setMode('explore');
    return true;
  }
  if (c === 'KeyE') {
    if (!e.repeat && !(P.diving && app.diveHunt.tryCatch())) interact();
    return true;
  }
  if (c === 'KeyO' && orderPlace()) { if (!e.repeat) order(); return true; }
  if (c === 'Space') {
    if (!app.driving?.id && !e.repeat && (!P.swim || actionAt(e.code) === 'jump' || bindings.keys.jump === 'Space')) jump();
    return true;
  }
  if (app.driving?.id) {
    if (c === 'KeyB' && cockpitAsset()) { if (!e.repeat) toggleCockpit(); return true; }
    if (c === 'KeyC') {
      if (!e.repeat) {
        const cabin = cockpitAsset();
        if (cam.cockpit || !cabin) resetDriveView();
        if (cabin) toggleCockpit();
        app.toast(cam.cockpit ? 'Inside · zoom out for chase view' : 'Chase camera reset', '', 1500);
      }
      return true;
    }
    return EAT_CODES.has(c) || ['KeyZ', 'KeyX'].includes(c);
  }
  if (P.swim) {
    // L is reserved for the dive light here, never the simulation label toggle.
    if (c === 'KeyL' && canUseDiveLight()) {
      if (!e.repeat) {
        if (e.shiftKey) app.dives.setLamp('auto');
        else app.dives.toggleLamp();
        updateDiveLight();
      }
      return true;
    }
    if (c === 'KeyF') { if (!e.repeat) toggleFloat(); return true; }
    if (c === 'KeyC') {
      if (!e.repeat && !P.diving) {
        if (P.wet.level - P.wet.bed < 1.65) app.toast('Too shallow to dive', '', 1300);
        else diveRequested = true;
      }
      return true;
    }
    // A failed cut-line or an unused swim key must never queue a land emote.
    return EAT_CODES.has(c) || c === 'KeyZ' || c === 'KeyX';
  }
  if (c === 'KeyQ') {
    if (!e.repeat) {
      keyPace = nextPace(keyPace);
      app.toast(({ walk: 'Walk', jog: 'Jog', run: 'Run' })[keyPace] + ' · '+label('pace')+' to change pace', '', 1200);
    }
    return true;
  }
  if (c === 'KeyZ') { if (!e.repeat) emote('wave'); return true; }
  if (c === 'KeyX') { if (!e.repeat) emote('dance'); return true; }
  if (c === 'KeyC') { if (!e.repeat) emote('clap'); return true; }
  if (/^Digit[1-9]$/.test(c) && !E.elev.classList.contains('hidden')) { ride(+c.slice(5) - 1); return true; }
  return EAT_CODES.has(c);
}
function buildHud(root) {
  const keysHtml = 'Mouse look · <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> run · <kbd>Q</kbd> walk / jog / run · <kbd>Shift</kbd> sprint · <kbd>E</kbd> interact · <kbd>Space</kbd> jump · <kbd>Z</kbd> wave · <kbd>X</kbd> dance · <kbd>C</kbd> clap · <kbd>Esc</kbd> frees the cursor, again leaves';
  E.hud = root.appendChild(h(`<div id="phud" class="hidden"><div class="prompt hidden"></div><div class="keys">${isTouch() ? 'Stick: walk / jog / run · hold Sprint · drag to look · Use to interact' : keysHtml}</div></div>`));
  E.swim=E.hud.appendChild(h(`<div class="swim-meter hidden">
    <div class="swim-depth">${icon('gaugeDepth')}<span></span></div>
    <div class="swim-air"><span></span><i></i></div>
    <div class="swim-guide"><small class="ocean-log"></small></div></div>`));
  E.gauge=E.swim.querySelector('.swim-depth span');
  E.air=E.swim.querySelector('.swim-air span');
  E.kit=E.swim.appendChild(h('<button class="dive-action" type="button" hidden></button>'));
  E.kit.onpointerdown=e=>e.stopPropagation();
  E.kit.onclick=e=>{
    e.stopPropagation();
    if(P.diving || app.diveHunt.combat?.pickup)app.diveHunt.tryCatch();
    else if(P.swim){cam.unlockMouse();app.fishStore?.open('dive');}
  };
  E.light=E.swim.appendChild(h(`<button class="dive-light" type="button" hidden
    aria-keyshortcuts="L Shift+L" title="Dive light · L on/off · Shift+L automatic">${icon('diveLamp')}<span></span></button>`));
  E.light.onpointerdown=e=>e.stopPropagation();
  E.light.onclick=e=>{
    e.stopPropagation();
    if(!canUseDiveLight())return;
    app.dives.setLamp(({off:'auto',auto:'on',on:'off'})[app.dives.lamp]);
    updateDiveLight();
  };
  E.prompt = E.hud.querySelector('.prompt');
  E.bar = root.appendChild(h('<div id="playbar" class="panel hidden"><span class="pn"></span><button class="btn small home" title="Go home: your flat, a building on your lot, or the starting point" aria-label="Go home">🏠<span class="pl"> Go home</span></button><button class="btn small primary order hidden" title="Order something to eat or drink here (O)" aria-label="Order">🧾<span class="pl"> Order</span></button><button class="btn small look" title="Change how you look" aria-label="My look">🎨<span class="pl"> My look</span></button><button class="btn small leave" title="Leave Play mode (Esc)" aria-label="Leave">✕<span class="pl"> Leave</span></button></div>'));
  E.pn = E.bar.querySelector('.pn');
  E.bar.querySelector('.look').onclick = () => app.openCustomizer?.({ kind: 'player' });
  E.order = E.bar.querySelector('.order');
  E.order.onclick = () => order();
  E.bar.querySelector('.home').onclick = goHome;
  E.bar.querySelector('.leave').onclick = () => { if (app.driving?.id) leaveDriving(); else if (app.boating?.active && app.boating.askLeave) app.boating.askLeave(); else { releaseView('Flying'); releaseView('Boat'); app.setMode('explore'); } };   // (on a boat: "Back to the dock?" first, as Esc)   // (Leave is a way out of the cockpit and off the boat: core/state.js holdView)
  E.elev = root.appendChild(h('<div id="elev" class="panel hidden"><div class="row" style="justify-content:space-between"><b class="et">🛗 Elevator</b><button class="btn small icon x" title="Close (Esc)">✕</button></div><div class="hint">Choose a floor</div><div class="grid"></div></div>'));
  E.elevT = E.elev.querySelector('.et'); E.elevGrid = E.elev.querySelector('.grid');
  E.elev.querySelector('.x').onclick = closeElevator;
  E.elevGrid.onclick = e => { const b = e.target.closest('[data-f]'); if (b) ride(+b.dataset.f); };
  E.fade = root.appendChild(h('<div id="fade"></div>'));
  E.joy = root.appendChild(h('<div id="joy" class="hidden"><i></i></div>'));
  E.btns = root.appendChild(h('<div id="pbtns" class="hidden"><button class="btn" data-a="e" title="Interact">E</button><button class="btn hidden" data-swim="float">Float</button><button class="btn" data-a="jump" title="Jump">⤒</button><button class="btn hidden" data-a="brake" title="Brake (hold; with the stick forward from a stop: burnout)">Brake</button><button class="btn hidden" data-a="view" title="Cockpit / chase camera">View</button><button class="btn chat" data-a="chat" title="Chats with your agents">💬</button></div>'));
  E.sprint = E.btns.appendChild(h('<button type="button" class="btn" data-a="sprint" aria-label="Hold to sprint">Sprint</button>'));
  const knob = E.joy.querySelector('i');
  const moveJoy = e => {
    const r = E.joy.getBoundingClientRect(), r0 = r.width / 2;
    let dx = (e.clientX - r.left - r0) / r0, dy = (e.clientY - r.top - r0) / r0;
    const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
    joy.x = dx; joy.y = dy;
    knob.style.transform = `translate(${(dx * r0 * 0.6).toFixed(1)}px, ${(dy * r0 * 0.6).toFixed(1)}px)`;
  };
  E.joy.addEventListener('pointerdown', e => { if (down()) return; joy.on = true; joy.id = e.pointerId; E.joy.setPointerCapture?.(e.pointerId); moveJoy(e); e.preventDefault(); });
  E.joy.addEventListener('pointermove', e => { if (joy.on && e.pointerId === joy.id) moveJoy(e); });
  const endJoy = e => { if (e.pointerId !== joy.id) return; joy.on = false; joy.x = joy.y = 0; knob.style.transform = ''; };
  E.joy.addEventListener('pointerup', endJoy);
  E.joy.addEventListener('pointercancel', endJoy);
  E.joy.addEventListener('lostpointercapture', endJoy);
  window.addEventListener('blur', () => { knob.style.transform = ''; });
  // Driving, Brake and Handbrake are on while a finger is on them and off the moment it lifts (the button keeps the finger
  // that pressed it, so a thumb sliding a little off it while braking still brakes).
  const hold = (k, b, e) => { held[k] = e.pointerId; try { b.setPointerCapture?.(e.pointerId); } catch { /* lifted already */ } b.classList.add('on'); app.driving?.sendInput?.(); };
  const release = e => {
    if (sprintFinger === e.pointerId) releaseSprint();
    let changed = false;
    for (const k of ['brake', 'handbrake']) if (held[k] !== null && held[k] === e.pointerId) { held[k] = null; changed = true; }
    if (!changed) return;
    E.btns.querySelector('[data-a="brake"]').classList.toggle('on', held.brake !== null);
    E.btns.querySelector('[data-a="jump"]').classList.toggle('on', !!app.driving?.id && held.handbrake !== null);
    app.driving?.sendInput?.();
  };
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) E.btns.addEventListener(ev, release);
  E.btns.addEventListener('pointerdown', e => {
    const b = e.target.closest('[data-a],[data-swim]'); if (!b) return;
    e.preventDefault();
    if (down()) return;
    if (b === E.sprint && !P.swim && P.state !== 'drive' && sprintFinger === null) {
      sprintFinger = e.pointerId;
      b.classList.add('on'); b.setPointerCapture?.(e.pointerId); return;
    }
    if (b.dataset.swim === 'float' && P.swim) { releaseSwim(); toggleFloat(); return; }
    if (b.dataset.a === 'e') interact();
    else if (b.dataset.a === 'jump') { if (app.driving?.id) hold('handbrake', b, e); else jump(); }
    else if (b.dataset.a === 'brake') { if (app.driving?.id) hold('brake', b, e); }
    else if (b.dataset.a === 'view') toggleCockpit();
    else if (b.dataset.a === 'chat') document.querySelector('#floatbtns .fb-chat .chat:not([disabled])')?.click();   // the chat window (ui/chat.js)
  });
}
