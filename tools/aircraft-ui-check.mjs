// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Pilot and observer, real WebGL in a disposable city. No changes to an
// existing island. See docs/features/airport-aircraft.md.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { startServer, ownerSession, userSession, tempDir, ROOT } from './lib/testserver.mjs';
import browserLib from './lib/browser.cjs';
import { Island } from '../shared/terrain.js';
import { RoadNetwork } from '../shared/roads.js';
import { checkWorldModule, aircraftStands } from '../shared/world-modules.js';
import { SEATS } from '../shared/aircraft-specs.js';
const data = tempDir('mvw-flight-check-'),
  errors = [];
let server, browser;
async function setup() {
  server = await startServer({ data, population: 100 });
  await server.stop();
  server = null;
  for (const tool of ['add-island', 'add-roads']) {
    const proc = spawnSync(process.execPath, [`tools/wp4/${tool}.mjs`, '--data', data, '--server-stopped'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    assert.equal(proc.status, 0, tool);
  }
  server = await startServer({ data, population: 100 });
  const owner = await ownerSession(server),
    visitor = await userSession(server, owner, { login: 'flightwatch' });
  const world = async () => (await owner.get('/api/world')).json.world;
  const w = await world(),
    T = w.terrain,
    island = new Island(T, { roads: w.roads });
  const env = {
    heightAt: (x, z) => island.height(x, z),
    isWater: (x, z) => !!island.waterAt(x, z),
    roads: RoadNetwork.fromJSON(w.roads),
  };
  let site;
  for (let k = 0; k < 3000 && !site; k++) {
    const a = k * 2.399,
      r = T.radius * (0.15 + (k % 11) * 0.06);
    const m = { kind: 'airport', x: T.center.x + Math.cos(a) * r, z: T.center.z + Math.sin(a) * r, rot: ((k % 8) * Math.PI) / 4 };
    if (!checkWorldModule(w, m, env)) site = m;
  }
  assert.ok(site, 'airport placement');
  assert.equal((await owner.post('/api/edit', { ops: [{ op: 'wmod.add', module: site }] })).status, 200);
  const stands = aircraftStands(await world());
  assert.equal(stands.length, 10);
  const { x, z, yaw } = stands[3];
  for (const a of [owner, visitor]) {
    await a.post('/api/account/settings', { values: { 'display.guide': JSON.stringify({ tour: 'done', list: 'hidden' }) } });
  }
  await owner.post('/api/settings', {
    values: { 'players.spawn': JSON.stringify({ x: x + 16 * Math.sin(yaw), z: z + 16 * Math.cos(yaw) }) },
  });
  return { owner, visitor, stands };
}
const touch = process.env.MVW_TOUCH === '1';
async function play(account, pilot) {
  const mobile = touch && pilot;
  const ctx = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : pilot ? { width: 1440, height: 900 } : { width: 950, height: 650 },
    hasTouch: mobile,
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 220)));
  page.on('console', (m) => {
    if (m.type() === 'error' && /WebGL|Shader Error|flight|airframe|airport/.test(m.text())) errors.push(m.text().slice(-255));
  });
  const res = await ctx.request.post(server.url + '/api/auth/signin', { data: { login: account.login, password: account.password } });
  assert.equal(res.status(), 200);
  await page.goto(server.url + '/?mode=play&hour=14&q=medium');
  await page.waitForFunction(
    () => window.__mvw?.ready && window.__mvw.player?.active && window.__mvw.flight && window.__mvw.airports?.stands?.length === 10,
    null,
    { timeout: 75000 }
  );
  return page;
}
try {
  const { owner, visitor, stands } = await setup();
  browser = await browserLib.launch();
  const p = await play(owner, true),
    o = await play(visitor, false);
  await p.bringToFront();
  console.log('Airport loaded on both clients.');
  const view = async () => {
    if (touch) await p.locator('#flighttouch [data-a="view"]').tap();
    else await p.keyboard.press('KeyB');
  };
  for (const type of ['prop', 'jet', 'heli']) {
    const s = stands.find((a) => a.type === type);
    await p.evaluate((s) => {
      const d = s.type === 'jet' ? 7.53 : s.type === 'prop' ? 3.35 : 2.61;
      window.__mvw.player.warp(s.x + Math.cos(s.yaw) * d, s.z - Math.sin(s.yaw) * d, -1, s.yaw);
    }, s);
    await p.waitForFunction(
      (k) => {
        const A = window.__mvw;
        return A.player.target?.html?.includes('Fly the') && A.airports.geometry(k).index.count > 20000;
      },
      type,
      { timeout: 10000 }
    );
    const model = { prop: 'MX-12', jet: 'MX-620', heli: 'MX-4' }[type];
    assert.ok(await p.evaluate((name) => window.__mvw.player.target.html.includes(name), model));
    await p.waitForTimeout(380);
    await p.keyboard.press('KeyE');
    await p.waitForFunction((k) => window.__mvw.flight.type === k, type, { timeout: 6000 });
    assert.equal(await p.evaluate(() => window.__mvw.flight.id), s.id);
    await o.waitForFunction(
      ({ type, id }) => {
        const A = window.__mvw,
          remote = A.stage.scene.getObjectByName('fleet-' + type);
        return A.airports.isAway(id) && remote?.count === 1 && (!remote.morphTexture || remote.morphTexture.image.data[0] === 1);
      },
      s,
      { timeout: 9000 }
    );
    await view();
    await p.waitForFunction(() => window.__mvw.cam.cabinView && window.__mvw.stage.camera.near < 0.05);
    const readings = await p.evaluate((k) => {
      const A = window.__mvw,
        mesh = A.stage.scene.getObjectByName('flown-' + k),
        c = A.stage.camera;
      const pos = mesh.worldToLocal(c.position.clone());
      const panel = mesh.getObjectByName('flight-panel');
      return {
        x: pos.x,
        z: pos.z,
        fov: c.fov,
        error: c.quaternion.angleTo(A.cam.cabinView.quaternion),
        visible: !!panel?.visible,
        cabinKey: panel.parent.material.customProgramCacheKey(),
        separate: panel.parent.material !== mesh.material,
        updates: panel?.material.map.version,
      };
    }, type);
    assert.ok(readings.separate && readings.cabinKey.includes('upholstery'));
    assert.ok(touch ? readings.fov > 90 : readings.fov === 72);
    const pilot = SEATS[type][0];
    assert.ok(
      Math.abs(readings.x - pilot.x) < 0.001 && Math.abs(readings.z - pilot.z) < 0.001 && readings.error < 0.001 && readings.visible
    );
    await p.waitForFunction(
      ({ type, updates }) =>
        window.__mvw.stage.scene.getObjectByName('flown-' + type).getObjectByName('flight-panel').material.map.version > updates,
      { type, updates: readings.updates }
    );
    await p.evaluate((k) => {
      const m = window.__mvw.stage.scene.getObjectByName('flown-' + k);
      window.disposedCabin = { material: 0, outer: 0, display: 0 };
      const panel = m.getObjectByName('flight-panel');
      panel.parent.material.addEventListener('dispose', () => window.disposedCabin.material++);
      panel.material.map.addEventListener('dispose', () => window.disposedCabin.display++);
      m.material.addEventListener('dispose', () => window.disposedCabin.outer++);
    }, type);
    // Leave first-person, then check cleanup on a direct exit from the deck.
    await view();
    await p.waitForFunction(
      () => !window.__mvw.cam.cabinView && window.__mvw.stage.camera.near > 0.05 && window.__mvw.stage.camera.fov < 72
    );
    await view();
    await p.waitForFunction(() => window.__mvw.cam.cabinView);
    assert.equal(await p.evaluate(() => window.disposedCabin.material), 0);
    await p.keyboard.press('KeyE');
    await p.waitForFunction((k) => {
      const A = window.__mvw;
      return !A.flight.active && !A.cam.cockpit && !A.cam.cabinView && !A.stage.scene.getObjectByName('flown-' + k);
    }, type);
    await o.waitForFunction(
      (s) => !window.__mvw.airports.isAway(s.id) && window.__mvw.stage.scene.getObjectByName('fleet-' + s.type)?.count === 0,
      s
    );
    assert.deepEqual(await p.evaluate(() => window.disposedCabin), { material: 1, outer: 0, display: 1 });
    console.log('PASS', type, 'pilot, observer, live instruments, view toggle, exit and parked copy');
  }
  assert.deepEqual(errors, []);
} finally {
  if (errors.length) console.error(errors.slice(0, 3));
  await browser?.close();
  await server?.stop();
  fs.rmSync(data, { recursive: true, force: true });
  fs.rmSync(data + '.key', { force: true });
}
