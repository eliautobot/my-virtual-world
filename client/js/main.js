// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { updatePlantings, warmPlantings } from './render/urban-plants.js';
// Boot + frame loop. Modules register here; everything else talks through core/state.js (S + bus).
import * as THREE from 'three';
import { S, bus, setWorld, setFocus, select, viewGrid } from './core/state.js';
import { AutoResolution } from './core/autores.js';
import { FramePace } from './core/framepace.js';
import { rf } from './core/render-flags.js';
import { Net } from './core/net.js';
import { auth } from './core/auth.js';
import { pref } from './core/prefs.js';
import { readEnvelope, homeEnvelope, applyFrame } from './core/home-frame.js';
import { Stage, GU } from './render/scene.js';
import { CityCamera } from './render/camera.js';
import { heights as waveHeights } from './render/sea-probe.js';
import { SwimmerWater } from './render/swimmer-water.js';
import { waterMarks } from './render/water-marks.js';
import { spray } from './render/spray.js';
import { UnderwaterFX } from './render/underwater-fx.js';
import { City } from './render/city.js';
import { configureSignalLamps } from './render/road-signals.js';
import { Buildings } from './render/buildings.js';
import { Interiors } from './render/interiors.js';
import { GOODS, DRESS } from './render/surface-items.js';
import { aboInit, aboPrefetch, dressPrefetch } from './render/abo-models.js';
import { compileStandIns } from './render/warm.js';
import { Doors } from './render/doors.js';
import { Agents } from './render/agents.js';
import { crowdPrefetch } from './render/characters.js';
import { SignAtlas } from './render/qb.js';
import { watchIcons } from './core/icons.js';
import { hourAt, dayAt, floorAt } from '/shared/constants.js';
import { installEyes } from './core/pw-eye.js';
installEyes();   // the show/hide eye on every password field, the sign-in dialog at boot included

const Q = new URLSearchParams(location.search);
/** The loading screen (js/loading.js): how far along, what is happening, and the step's figure. */
function progress(p, msg, phase) {
  if (window.__mvwLoading) window.__mvwLoading.set(p, msg, phase);
  else if (msg) { const m = document.getElementById('load-msg'); if (m) m.textContent = msg; }
}
const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));

// The optional UI / feature modules, started after the core (a failure in one never blocks the world), in this order.
const MODS = ['./core/sync.js', './core/agents.js', './core/prefs.js', './core/theme.js', './render/traffic.js', './render/weather.js', './audio/mixer.js', './audio/engine.js', './audio/dive-sound.js', './audio/ambience.js', './audio/footsteps.js', './audio/vehicle-sound.js', './audio/radio.js', './audio/voices.js', './core/music.js', './audio/nightlife-music.js', './audio/score.js', './render/venue-motion.js', './render/kitchen-fx.js', './render/labels.js', './ui/docks.js', './ui/ui.js', './render/promo-aircraft.js', './render/ferries.js', './render/airport.js', './render/radio-station.js', './render/motor-lots.js', './ui/garage.js', './render/art-center.js', './render/docks.js', './render/sea-probe.js', './render/resident-cars.js', './render/car-occupants.js', './render/boats.js', './render/fountains.js', './ui/perfhud.js', './ui/chat.js', './ui/talk-bar.js', './ui/notify.js', './ui/account.js', './ui/editors.js', './ui/place-tool.js', './ui/world-menu.js', './ui/walls-tool.js', './ui/modules-tool.js', './ui/station-panel.js', './render/studio-signs.js', './ui/home.js', './ui/activity.js', './ui/customizer.js', './ui/profile.js', './ui/property.js', './ui/economy.js', './ui/inventory.js', './ui/free-will.js', './ui/mind.js', './ui/agent-studio.js', './ui/sel-feeds.js', './ui/work.js', './ui/roads.js', './ui/lot-tools.js', './ui/ferry-tools.js', './ui/world-modules.js', './ui/terrain-tools.js', './ui/coast-tools.js', './ui/decor-tools.js', './ui/marketing.js', './render/signs.js', './render/art-frames.js', './render/art-lobby.js', './render/debate-hall.js', './render/debate-room.js', './player/vehicles.js', './player/flight.js', './player/boating.js', './render/boat-crew.js', './render/motion-blur.js', './play/airport-game.js', './play/fishing-game.js', './audio/aircraft-sound.js', './player/player.js', './player/remote.js', './ui/worldmap.js', './ui/social.js', './ui/licence.js', './ui/updates.js', './ui/agent-providers.js', './ui/guide.js', './render/pc-screens.js', './play/machine-play.js', './play/order-up.js', './play/arcade.js', './ui/post-menu.js', './ui/home-base.js', './ui/floor-settings.js', './ui/companions.js', './ui/companion-trade.js', './ui/companion-voice.js', './ui/see-for-agent.js', './ui/music-panel.js', './ui/radio-stations.js', './player/focus.js'];
// Wildlife uses its own small shader group. Let its catalogue arrive during
// lighting without making the first controllable frame wait for all species.
const LATER = ['./render/wildlife.js', './render/ocean-life.js'];
// Each module's download (begun by importMods, all at once: the browser fetches them side by side) and, once the world
// stands, its start-up (initMod, one after another in the order given). app.bootTimes keeps how long each took, ms:
// { mod: [arrived, init] } — arrived: from the page's start; init: its own start-up (kept for measuring the start-up).
const modLoads = new Map();
function importMods(list) {
  for (const mod of list) {
    if (modLoads.has(mod)) continue;
    modLoads.set(mod, import(mod).then(m => ({ m, at: performance.now() }), err => ({ err, at: performance.now() })));
  }
}
const quietFail = err => /Failed to fetch|Importing a module script failed|error loading dynamically/i.test(String(err && err.message));
async function initMod(mod) {
  importMods([mod]);
  const r = await modLoads.get(mod);
  const t = (app.bootTimes ??= {})[mod] = [Math.round(r.at), 0];
  if (r.err) { if (!quietFail(r.err)) console.error('[mvw] module', mod, r.err); return; }
  const t0 = performance.now();
  try { if (r.m.init) await r.m.init(app); }
  catch (err) { if (!quietFail(err)) console.error('[mvw] module', mod, err); }
  t[1] = Math.round(performance.now() - t0);
}

export const app = { S, bus, Q, THREE, auth };
window.__mvw = app;
app.icons = watchIcons(document.body);   // the interface's emoji become the theme's line icons (core/icons.js)

/** The walls of the focused floor: in Play mode always full height with a ceiling (interiors.js 'fp'), whatever the
 *  view's cutaway / full / low (the product owner 2026-10-27: in player mode buildings, floors and ceilings are always
 *  seen, not cut away like the Sim view); otherwise the view's choice (S.walls). */
const wallMode = () => (app.player?.active ? 'fp' : S.walls);
/** Re-apply the interior view for S.focus (also used after edits / wall-mode changes). */
export function applyFocus() {
  const { b, f } = S.focus;
  const cutY = app.inter.setFocus(b, f, wallMode());
  GU.uFocusB.value = b;
  GU.uCutY.value = cutY;
  const B = b >= 0 ? S.world.buildings[b] : null;
  if (B) GU.uFade.value.set(B.x, floorAt(B, f) + 1.2, B.z, Math.max(B.w, B.d) * 0.55 + 7);
  else GU.uFade.value.set(0, 0, 0, 0);
  bus.emit('focus:applied', S.focus);
}
app.applyFocus = applyFocus;

async function boot() {
  const canvas = document.getElementById('gl');
  if (!canvas.getContext('webgl2')) { progress(0, 'This browser does not support WebGL2.', 'error'); return; }
  // The feature modules start downloading now, all together, while the account, the world and the city are readied —
  // they used to be fetched one after another once the city stood (2026-11-24: "Waking the city" was 12 of a phone's
  // 20 seconds). Their code only defines things when it arrives; each is started (init) in MODS order further down.
  importMods(MODS);
  progress(0.05, 'Checking your account…', 'account');
  const { accountReady, takeCity } = await import('./core/startup.js');
  await accountReady;
  // the residents' library (render/characters.js): the largest download, begun as soon as this visitor may watch
  if (!auth.me?.caps || auth.me.caps['world.view']) crowdPrefetch();
  // a website link (#register, #signin): its dialog at once, over the loading screen; the city keeps loading behind it
  // (when guests may not watch, signInToWatch below takes the link instead)
  if (/^#(?:.*&)?(?:register|signin)(?:[=&]|$)/.test(location.hash) && !auth.account && auth.me?.caps?.['world.view']) import('./ui/account.js').then(m => m.openEntryEarly()).catch(() => {});
  progress(0.08, 'Loading the city…', 'city');
  let wj, pj;
  try {
    [wj, pj] = await takeCity();
  } catch (e) {
    if (e.status !== 401 && e.status !== 403) throw e;
    progress(0.05, 'Sign in to watch this world', 'signin');   // the owner or an admin requires sign-in to watch
    const m = await import('./ui/account.js');
    await m.signInToWatch();
    return;
  }
  setWorld(wj.world);
  S.people = pj.people; S.presence = pj.presence || {};
  progress(0.3, 'Building streets…', 'streets'); await nextFrame();
  const stage = app.stage = new Stage(canvas, Q.get('q') || S.quality);
  configureSignalLamps(stage);
  stage.atmosphere.suspendMaps=true; // terrain/fog caches must not compete with the first playable view
  const cam = app.cam = new CityCamera(stage.camera, canvas);
  const uwfx = new UnderwaterFX(stage);   // under water: specks and the view's dark edge (render/underwater-fx.js)
  const g = viewGrid(S.world);   // (the city, or without one its island's plain)
  cam.bounds = { x0: g.minX - 60, x1: g.maxX + 60, z0: g.minZ - 60, z1: g.maxZ + 60 };
  // The headquarters is a normal building that admins may demolish (DECISIONS C103): app.hq is the standing one, else the
  // first standing building (the G key, the player's fallback spawn).
  Object.defineProperty(app, 'hq', {
    configurable: true,
    get: () => S.world.buildings.find(b => b && !b.gone && b.type === 'hq') || S.world.buildings.find(b => b && !b.gone) || S.world.buildings[0],
  });
  // The camera starts at this account's own home view (this device's copy of it; ui/home.js follows the account's stored
  // one when it differs), else the city's default, else a view over the whole city — not at the headquarters (2026-10-09).
  applyFrame(cam, homeEnvelope({ own: readEnvelope(pref('home')), world: S.world.home, grid: g, cam }), { jump: true });
  app.startView = { x: cam.goal.x, z: cam.goal.z, d: cam.goalDist };   // (still here: nobody has moved the camera yet)
  if (Q.get('cam')) {
    const [x, z, d, yaw, pitch] = Q.get('cam').split(',').map(Number);
    cam.jumpTo(x, 0, z, d || 120);
    if (Number.isFinite(yaw)) cam.yaw = cam.goalYaw = yaw;
    if (Number.isFinite(pitch)) cam.pitch = cam.goalPitch = pitch;
    cam.apply();
  }
  const atlas = app.atlas = new SignAtlas();
  const city = app.city = new City(S.world, atlas);
  stage.scene.add(city.group);
  // The island around the city (WP4.2): only when the world has terrain; older worlds keep their endless plain.
  if (S.world.terrain) {
    const { Terrain } = await import('./render/terrain.js');
    app.terrain = new Terrain(stage, S.world, { quality: stage.q.name });
    stage.scene.add(app.terrain.group);
    app.terrain.prime?.(stage.camera);
    stage.bigWorld = true;
    cam.bounds = app.terrain.bounds();
    bus.on('terrain', () => { cam.bounds = app.terrain.bounds(); });   // islands of the chain widen the world (WP4.15)
    cam.maxDist = 9000; cam.farBase = 7000; cam.maxFar = 26000;
  }
  progress(0.45, 'Raising buildings…', 'buildings'); await nextFrame();
  const blds = app.blds = new Buildings(S.world, g, atlas);
  stage.scene.add(blds.group);
  progress(0.6, 'Furnishing…', 'furnish'); await nextFrame();
  aboInit(stage.renderer, stage);   // (the Amazon furniture's models: render/abo-models.js)
  GOODS.lod = stage.q.name === 'high' ? 'm' : 'd';   // (things on pieces: the lean model on high, the light copy otherwise)
  DRESS.q = stage.q.name;   // (the dressing's rules and budgets at this quality: shared/dress.js DRESS_Q)
  const inter = app.inter = new Interiors(S.world, atlas);
  inter.dressTarget = () => cam.target;   // (a big store's nearest shelves are dressed: Interiors.dressShow)
  stage.scene.add(inter.group);
  const doors = app.doors = new Doors(stage.scene, app);   // the focused floor's doors, opening as people come near
  bus.on('focus:applied', () => doors.build(S.focus, wallMode()));
  // the floor being looked at changed (a theme, a re-roll, walls drawn or erased): its doors follow, none left behind
  bus.on('world', ({ levels } = {}) => { const B = S.focus.b >= 0 ? S.world.buildings[S.focus.b] : null; if (B && levels && [...levels].includes(B.lv?.[S.focus.f])) doors.build(S.focus, wallMode()); });
  bus.on('doors', () => doors.sync());
  bus.on('frame', dt => app.blds?.doorsTick?.(app, Math.min(0.1, dt)));   // the facades' entrance doors
  bus.on('frame', dt => doors.update(Math.min(0.1, dt)));
  bus.on('frame', () => inter.dressTick());
  app.hooks = app.hooks || { key: [], click: [], hover: [] };
  app.hooks.click.push(e => {   // a click or tap on a door holds it open or lets it close (exploring or playing)
    if (S.mode !== 'explore' && S.mode !== 'play') return false;
    const d = doors.pick(app.cam.rayAt(e.clientX, e.clientY));
    if (!d) return false;
    if (!doors.toggle(d)) app.toast?.('🔒 This flat is locked', 'bad', 2200);
    return true;
  });
  progress(0.72, 'Meeting the residents…', 'residents'); await nextFrame();
  const net = app.net = new Net();
  const agents = app.agents = new Agents(net, stage);
  agents.refreshWorld(S.world);
  // walkers' feet on the drawn roads beyond the city (render/agents.js feet); the city's streets keep the city's levels
  agents.swimmers = new SwimmerWater(app, () => {
    const marks = waterMarks(stage);
    return { marks, spray: spray(stage, marks) };
  }, (key,x,z,level) => waveHeights(key,[{x,z}],level)[0]);
  agents.surfaceAt = (x, z) => { const T = app.terrain, H = T?.hole; if (H && x > H.x0 && x < H.x1 && z > H.z0 && z < H.z1) return null; return T?.ground?.island.roads?.top(x, z) ?? null; };
  S.people.forEach((p, i) => agents.setAppearance(i, p.a));
  stage.scene.add(agents.group);
  // what is picked or under the pointer, outlined (render/outline.js): people, buildings, the piece being edited
  for (const src of [agents.chars, blds, inter]) stage.outline.add(draw => src.outlineDraw(draw));
  agents.chars.tableTop = (x, z, highest, far) => inter.tableTopAt(x, z, highest, far);   // (a laptop on the table's own top)
  bus.on('focus', () => applyFocus());
  net.connect();
  if (!net.synced) await new Promise(resolve => {
    const finish = () => { off(); clearTimeout(timer); resolve(); };
    const off = bus.on('synced', finish), timer = setTimeout(finish, 5000);
  });
  // optional UI / feature modules (loaded after the core so a failure there never blocks the world)
  progress(0.8, 'Waking the city…', 'waking');
  for (const [mi, mod] of MODS.entries()) {
    progress(0.8 + 0.12 * mi / MODS.length);
    await initMod(mod);
  }
  // The world and its people arrive with the live stream's first patches, which is before these modules load, so the
  // 'world' event has already fired by now. Emit both once here (after the modules exist) so the dock lists, the
  // minimap and the panels come up filled — found 2026-09-28: the Buildings list was empty at boot.
  bus.emit('world', { levels: new Set(), blds: new Set() });
  bus.emit('people');
  if (Q.get('focus')) { const [b, f] = Q.get('focus').split(',').map(Number); setFocus(b, f || 0); }
  if (Q.get('sel')) select(+Q.get('sel'), { fly: true });
  if (Q.get('mode') && app.setMode) app.setMode(Q.get('mode'));
  const hourOverride = Q.has('hour') ? +Q.get('hour') : null;
  let last = performance.now(), frames = 0, fpsT = last, cpuAcc = 0;
  app.fps = 0; app.cpuMs = 0;
  const step = (now) => {
    const t0 = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
    const sim = net.simNow();
    S.simT = sim;
    S.hour = hourOverride ?? (net.clock ? hourAt(net.clock, sim) : 12);
    S.day = net.clock ? dayAt(net.clock, sim) : 0;
    bus.emit('preframe', dt, now);
    // The camera rides on the ground over the island's hills — except while looking inside a building, where it sits at
    // the floor being looked at (riding the ground pulled it back down to the street: broken since the island arrived).
    if (app.terrain && !app.player?.active && S.focus.b < 0) app.terrain.followGround(cam, dt);
    cam.inspectFloor = S.mode === 'explore' && S.focus.b >= 0 && !cam.follow;
    cam.update(dt);
    if (app.terrain) app.terrain.keepCameraAbove(stage.camera, cam);
    // Both dive views enter the medium. A bridge deck isn't a water plane.
    { const cp = stage.camera.position, g = app.terrain?.ground;
      const immersed = cam.fpK > 0 || cam.swimView;
      const wq = immersed && g ? (g.under?.(cp.x,cp.z,cp.y)?.water ?? g.water(cp.x,cp.z)) : null;
      const level = wq?.kind === 'sea' ? app.terrain.sea.coast?.surfaceAt(cp.x,cp.z,wq.level) ?? wq.level : wq?.level;
      stage.under = wq && cp.y < level - .04 ? { kind:wq.kind, depth:level - cp.y } : null;
      uwfx.update(cp, !!stage.under); }
    GU.uCamP.value.copy(stage.camera.position);
    const inB = app.blds ? app.blds.cameraIn(stage.camera.position, stage.camera.near) : -1;
    GU.uInB.value = inB === S.focus.b ? -1 : inB;   // a building looked inside keeps its own cut
    stage.update(S.hour, cam.target, cam.dist, now / 1000);
    updatePlantings(app);
    if (stage.q.shadows) city.updateShadowSplit(stage.sun.target.position.x, stage.sun.target.position.z, stage.sun.shadow.camera.right);
    GU.uIndoor.value = 0.1 + 0.32 * stage.state.night;
    { const u = agents.chars.uniforms; u.uIndoor.value = GU.uIndoor.value; u.uNight.value = GU.uNight.value;
      u.uRoom.value = GU.uRoom.value; u.uRoomMap.value = GU.uRoomMap.value; u.uRoomXf.value = GU.uRoomXf.value; u.uRoomBox.value = GU.uRoomBox.value;
      u.uLightMap.value = GU.uLightMap.value; u.uLightRect.value = GU.uLightRect.value; u.uLightMap2.value = GU.uLightMap2.value; u.uLightRect2.value = GU.uLightRect2.value; }
    city.update(sim, net.realNow());
    if (app.terrain) app.terrain.update(stage.camera);
    blds.update(stage.state.night);
    agents.swimmers.begin(dt, now / 1000);
    agents.update(dt, now / 1000);
    bus.emit('frame', dt, now);
    // Wildlife is loaded lazily. Sample moving targets and align the final
    // view only after every school has advanced, independent of load order.
    app.diveHunt?.frame(Math.min(dt,.1),now/1000);
    agents.swimmers.finish();
    stage.render();
    bus.emit('postframe', dt, now);
    cpuAcc += performance.now() - t0;
    frames++;
    if (now - fpsT > 1000) { app.fps = frames * 1000 / (now - fpsT); app.cpuMs = cpuAcc / frames; frames = 0; cpuAcc = 0; fpsT = now; }
  };
  // One frame per display refresh. tools/perf.cjs sets app.hold and calls app.step itself, so it can time frames
  // without the display's frame-rate cap.
  // Automatic resolution (Settings → General): fewer pixels while a device's GPU falls behind in a busy view.
  const AR = app.autoRes = new AutoResolution({ set: s => stage.setResScale(s), min: stage.q.name === 'high' ? 0.7 : 0.6, on: localStorage.getItem('mvw.autoRes') !== '0' });
  // Frame pacing (core/framepace.js): phones draw 30 a second once still and untouched, never more than 60
  const pace = app.pace = new FramePace({ battery: matchMedia('(pointer: coarse)').matches });
  for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart']) addEventListener(ev, () => pace.input(performance.now()), { capture: true, passive: true });
  // (a game played on a machine counts as moving: its puck, ball and arrows want every frame up to 60, finger resting or not)
  const camBusy = () => !!(cam.follow || app.player?.active || app.drive?.active || app.machinePlay?.active || cam.drag || cam.pointers?.size
    || cam.goal.distanceToSquared(cam.target) > 0.01 || Math.abs(cam.goalDist - cam.dist) > 0.05 || Math.abs(cam.goalYaw - cam.yaw) > 0.002 || Math.abs(cam.goalPitch - cam.pitch) > 0.002);
  bus.on('postframe', (dt, now) => { if (pace.idle || pace.mode === '30' || pace.covered) AR.rest(now); else AR.frame(now); });   // (slowed on purpose: not a GPU falling behind)
  // Compile the scene's shaders and draw one frame while the loading screen still covers it, so the first visible frame
  // is not the long one. Make the sky's environment map first: a material compiled
  // without it uses a different shader from the one it draws with.
  stage.update(hourOverride ?? (net.clock ? hourAt(net.clock, net.simNow()) : 12), cam.target, cam.dist, performance.now() / 1000);
  updatePlantings(app);
  progress(0.93, 'Lighting up the world…', 'lighting');
  importMods(LATER);
  const late = Promise.all(LATER.map(initMod));
  // the residents' models that have arrived go up now, behind the loading screen, and are compiled with the rest below
  // (render/characters.js settle) — not one a frame once the world shows
  await agents.chars.settle();
  const warm = app.terrain?.warmGroup?.(); if (warm) stage.scene.add(warm);   // tiles' shaders too (render/terrain.js)
  const chWarm = agents.chars.warmGroup?.(); if (chWarm) stage.scene.add(chWarm);   // and the characters', who arrive later
  // and what the first floor looked into is drawn with, people's shadows and what they hold, food on tables (stand-ins:
  // render/warm.js), so opening the first buildings compiles nothing (it held ~1.2 s on the phone, 2026-11-06)
  const stand = { draw: [], shadow: [] }; inter.standIns(stand); agents.chars.standIns(stand); agents.food.standIns(stand);
  // Modules normally assembled on the first frame must be in the scene
  // before compileForDrawing, even if the starting camera faces away.
  warmPlantings(stand);
  bus.emit('render:prepare', stand);
  // A transparent material seen from both sides is drawn by three.js in two passes, back then front, and each pass marks it
  // changed: its program is looked up again twice an object, every frame (on a phone, a tenth of the frame's JavaScript).
  // The see-through things here are flat (water, banners, glows, beams): one pass draws them alike. A sweep every two
  // seconds catches those made since; userData.twoPass keeps a material's two passes.
  const singlePass = o => {
    const m = o.material;
    if (!m) return;
    for (const x of Array.isArray(m) ? m : [m]) {
      if (x.transparent && x.side === THREE.DoubleSide && !x.userData.twoPass) x.forceSinglePass = true;
    }
  };
  // Set the drawing policy *before* compiling, not after the expensive first
  // frame. Otherwise each flat material warms two passes we won't draw again.
  stage.scene.traverse(singlePass);
  stand.draw.forEach(singlePass);
  let passAt = performance.now();
  bus.on('postframe', (dt, now) => {
    if (now - passAt < 2000) return;
    passAt = now;
    stage.scene.traverse(singlePass);
  });
  // (compiled the way this quality draws them, render/scene.js; the phone needs ~5 s for them all, so up to 10 s here)
  const programs = [
    stage.compileForDrawing(), compileStandIns(stage, stand), stage.postCompile,
    app.terrain?.sea?.coast?.warmPrograms?.(),
  ];
  await Promise.race([Promise.all(programs), new Promise(r => setTimeout(r, 10000))]).catch(() => {});
  // Three links in compileAsync but defers reflection and driver log
  // checks until first use (e.g. the first occupied table on a drive).
  // Resolve ready programs under cover, without waiting on late compiles.
  for (const p of stage.renderer.info?.programs || []) {
    try { if (p.isReady?.()) p.getUniforms?.(); }
    catch (err) { console.warn('Shader warmup deferred to drawing', err); }
  }
  if (warm) { stage.scene.remove(warm); warm.userData.dispose(); }
  if (chWarm) stage.scene.remove(chWarm);
  stage.warmPasses();
  // Priming already ran alongside the city. Only on a late worker, allow
  // the shared base cover to arrive before the first draw, never all details.
  const coverUntil = performance.now() + 1200;
  while (app.terrain?.waitingForCover?.() && performance.now() < coverUntil) await nextFrame();
  step(performance.now());
  app.step = step;
  app.hold = false;
  // How often the sun's shadows are redrawn. Phones drawing 60 a second: every other frame (the sun barely moves; a
  // person's shadow a frame behind is not seen); at 30, every frame. Adaptive shadows (render flag 'shadows', from the
  // reference renderer's far cascade): zoomed out so far that a shadow texel is over 0.35 m, people, cars, lamps, bins,
  // signals and decor (userData.smallCaster) leave the shadow pass — their shadows would be a pixel's smudge — and what
  // is left (buildings, trees, bridges, rock) is redrawn every third frame.
  let shadowTick = 0, smallSeen = -1e9, smallOff = false;
  const smallDisabled = new Set();
  const adaptive = rf('shadows');
  if (stage.q.shadows && (pace.battery || adaptive)) bus.on('preframe', (dt, now) => {
    const r = stage.renderer, S = stage.sun.shadow.camera.right, far = adaptive && 2 * S / stage.q.shadowSize > 0.35;
    if (adaptive && (far !== smallOff || (far && now - smallSeen > 1000))) {
      smallSeen = now;
      if (far) stage.scene.traverse(o => { if (o.userData.smallCaster && o.castShadow) { o.castShadow = false; smallDisabled.add(o); } });
      else { for (const o of smallDisabled) o.castShadow = true; smallDisabled.clear(); shadowTick = 0; }
      smallOff = far;
    }
    const every = far ? 3 : pace.battery && !(pace.idle || pace.mode === '30') ? 2 : 1;
    r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = shadowTick++ % every === 0;
  });
  // (a window over the whole world: core/framepace.js cover — live lists, so the look every frame costs next to nothing)
  const modals = document.getElementsByClassName('modal-back'), chats = document.getElementsByClassName('chat-back'), arcades = document.getElementsByClassName('arc-cover');
  const covered = () => {
    if (arcades.length) return true;   // (an arcade cabinet in use: the world round its screen at the covered pace, the game at its own)
    for (const m of modals) if (!m.classList.contains('peek')) return true;   // (the Studio stepped aside shows the world)
    for (const c of chats) if (!c.classList.contains('floating') && !c.classList.contains('min')) return true;   // (a chat full screen; floating or put away, the world goes on)
    return false;   // (the Map draws on the world's frames — render/worldmap.js 'preframe' — and keeps them all)
  };
  // (whether a window covers the world, looked at ten times a second, not at every display frame: 120 a second on some phones)
  let coverAt = -1e9, coverNow = false;
  const loop = (now) => { requestAnimationFrame(loop); if (now - coverAt > 100) { coverAt = now; coverNow = covered(); } pace.cover(coverNow, now); if (!app.hold && pace.due(now, camBusy())) step(now); };
  stage.atmosphere.suspendMaps=false;
  requestAnimationFrame(loop);
  // Let the real input/render loop present a frame before starting the fade.
  // No sleep or dependency on optional downloads, shader caches or a target FPS.
  await nextFrame();
  app.ready = true;
  if (window.__mvwLoading) window.__mvwLoading.done('Welcome!');   // the art bursts, then the screen fades (class 'done')
  else setTimeout(() => document.getElementById('loading')?.classList.add('done'), 150);
  aboPrefetch(S.world, 1500, () => dressPrefetch(S.world, DRESS.q));   // (the Amazon models the world's pieces use, then the dressing's, readied in the background: render/abo-models.js)
  bus.emit('ready');   // (a link from a notification opens what it is about: ui/notify.js)
  late.then(() => { app.lateReady = true; });
}
boot().catch(err => { console.error('[mvw] boot failed', err); progress(0, 'Failed to start: ' + (err && err.message || err), 'error'); });
